import {
  allocateDiscount,
  buildInvoiceData,
  computeInvoice,
  financialYear,
  formatInvoiceNumber,
  gstRateForUnitPrice,
  type InvoiceItemInput,
} from './gst';

const item = (
  unitPrice: number,
  qty = 1,
  over: Partial<InvoiceItemInput> = {},
): InvoiceItemInput => ({
  name: 'Test garment',
  sku: 'SKU-1',
  hsn: '6204',
  qty,
  unitPrice,
  lineTotal: unitPrice * qty,
  ...over,
});

const base = {
  shippingFee: 0,
  discount: 0,
  sellerState: 'West Bengal',
  buyerState: 'West Bengal',
  gstRegistered: true,
};

describe('gstRateForUnitPrice', () => {
  it('is 5% up to Rs 2,500 per piece and 18% above', () => {
    expect(gstRateForUnitPrice(150_000)).toBe(5);
    expect(gstRateForUnitPrice(250_000)).toBe(5);
    expect(gstRateForUnitPrice(250_001)).toBe(18);
    expect(gstRateForUnitPrice(899_900)).toBe(18);
  });
});

describe('computeInvoice', () => {
  it('splits an inclusive price into taxable value, CGST and SGST within one state', () => {
    const { lines, totals, interState } = computeInvoice({
      ...base,
      items: [item(899_900)],
    });

    expect(interState).toBe(false);
    expect(lines[0]).toMatchObject({
      ratePercent: 18,
      taxable: 762_627,
      cgst: 68_636,
      sgst: 68_637,
      igst: 0,
      total: 899_900,
    });
    expect(totals).toMatchObject({
      taxable: 762_627,
      tax: 137_273,
      total: 899_900,
    });
  });

  it('uses IGST between states', () => {
    const { lines, interState } = computeInvoice({
      ...base,
      buyerState: 'Karnataka',
      items: [item(899_900)],
    });

    expect(interState).toBe(true);
    expect(lines[0]).toMatchObject({
      taxable: 762_627,
      igst: 137_273,
      cgst: 0,
      sgst: 0,
    });
  });

  it('treats state names loosely', () => {
    expect(
      computeInvoice({
        ...base,
        buyerState: '  west-bengal ',
        items: [item(100_000)],
      }).interState,
    ).toBe(false);
  });

  it('taxes each line at its own rate', () => {
    const { lines } = computeInvoice({
      ...base,
      items: [item(150_000, 2), item(899_900)],
    });

    expect(lines[0]).toMatchObject({
      ratePercent: 5,
      taxable: 285_714,
      cgst: 7_143,
      sgst: 7_143,
      total: 300_000,
    });
    expect(lines[1].ratePercent).toBe(18);
  });

  it('always adds up exactly to what was paid', () => {
    for (const unit of [
      1, 99, 100_001, 150_000, 250_000, 250_001, 333_333, 899_900, 1_234_567,
    ]) {
      for (const qty of [1, 2, 7]) {
        const { totals } = computeInvoice({
          ...base,
          shippingFee: 9_900,
          discount: 1_001,
          items: [item(unit, qty), item(150_000)],
        });
        expect(totals.taxable + totals.tax).toBe(totals.total);
        expect(totals.total).toBe(unit * qty + 150_000 + 9_900 - 1_001);
      }
    }
  });

  it('taxes shipping at the highest rate on the order', () => {
    const { shipping, totals } = computeInvoice({
      ...base,
      shippingFee: 9_900,
      items: [item(150_000), item(899_900)],
    });

    expect(shipping).toMatchObject({
      name: 'Shipping',
      ratePercent: 18,
      total: 9_900,
    });
    expect(totals.total).toBe(150_000 + 899_900 + 9_900);
  });

  it('charges no GST when the seller is not registered', () => {
    const { lines, totals } = computeInvoice({
      ...base,
      gstRegistered: false,
      items: [item(899_900)],
    });

    expect(lines[0]).toMatchObject({
      ratePercent: 0,
      taxable: 899_900,
      cgst: 0,
      sgst: 0,
      igst: 0,
    });
    expect(totals.tax).toBe(0);
  });
});

describe('allocateDiscount', () => {
  it('spreads a discount by value and never loses a paisa', () => {
    const shares = allocateDiscount([100_000, 200_000, 300_001], 7_777);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(7_777);
    expect(shares[0]).toBeLessThan(shares[1]);
  });

  it('returns zeros when there is no discount', () => {
    expect(allocateDiscount([100, 200], 0)).toEqual([0, 0]);
  });
});

describe('buildInvoiceData', () => {
  const args = {
    number: 'INV/2627/000001',
    issuedAt: new Date('2026-12-12T04:00:00Z'),
    orderNumber: 'KRT-261212-ABC234',
    seller: {
      name: 'Kirthya',
      address: '1 Park St, Kolkata',
      state: 'West Bengal',
      gstin: '19ABCDE1234F1Z5',
    },
    address: {
      receiverName: 'Riya Sen',
      house: '12B',
      city: 'Kolkata',
      state: 'West Bengal',
      pincode: '700016',
    },
    items: [item(899_900, 2)],
    shippingFee: 0,
    discount: 0,
    orderTotal: 1_799_800,
  };

  it('builds the stored invoice and marks it as a tax invoice', () => {
    const data = buildInvoiceData(args);

    expect(data).toMatchObject({
      number: 'INV/2627/000001',
      gstRegistered: true,
      interState: false,
      placeOfSupply: 'West Bengal',
      buyer: { name: 'Riya Sen', pincode: '700016' },
    });
    expect(data.totals.total).toBe(1_799_800);
  });

  it('refuses to build an invoice that does not match the order total', () => {
    expect(() => buildInvoiceData({ ...args, orderTotal: 1_799_801 })).toThrow(
      'does not match order total',
    );
  });

  it('marks it as a plain invoice when there is no GSTIN', () => {
    const data = buildInvoiceData({
      ...args,
      seller: { ...args.seller, gstin: null },
    });
    expect(data.gstRegistered).toBe(false);
    expect(data.totals.tax).toBe(0);
  });
});

describe('financial year and invoice number', () => {
  it('runs April to March in Indian time', () => {
    expect(financialYear(new Date('2026-12-13T00:00:00Z'))).toBe('2627');
    expect(financialYear(new Date('2027-03-31T10:00:00Z'))).toBe('2627');
    expect(financialYear(new Date('2027-03-31T18:45:00Z'))).toBe('2728');
    expect(financialYear(new Date('2026-04-01T00:00:00Z'))).toBe('2627');
  });

  it('numbers fit in 16 characters', () => {
    expect(formatInvoiceNumber('2627', 1)).toBe('INV/2627/000001');
    expect(formatInvoiceNumber('2627', 123456).length).toBeLessThanOrEqual(16);
  });
});

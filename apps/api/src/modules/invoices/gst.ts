import type { AddressSnapshot } from '../addresses/addresses.service';
export const GST_THRESHOLD_PAISE = 250_000;
export const GST_RATE_LOW = 5;
export const GST_RATE_HIGH = 18;

export function gstRateForUnitPrice(unitPricePaise: number): number {
  return unitPricePaise <= GST_THRESHOLD_PAISE ? GST_RATE_LOW : GST_RATE_HIGH;
}

export interface InvoiceItemInput {
  name: string;
  sku: string;
  hsn: string | null;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface InvoiceLine {
  name: string;
  hsn: string | null;
  qty: number;
  unitPrice: number;
  ratePercent: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface InvoiceTotals {
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  total: number;
}

export interface InvoiceData {
  number: string;
  date: string;
  orderNumber: string;
  gstRegistered: boolean;
  seller: {
    name: string;
    address: string;
    state: string;
    gstin: string | null;
  };
  buyer: { name: string; address: string; state: string; pincode: string };
  placeOfSupply: string;
  interState: boolean;
  lines: InvoiceLine[];
  shipping: InvoiceLine | null;
  discount: number;
  totals: InvoiceTotals;
}

export const normalizeState = (state: string): string =>
  state.toLowerCase().replace(/[^a-z]/g, '');

export function allocateDiscount(
  lineTotals: number[],
  discount: number,
): number[] {
  const sum = lineTotals.reduce((a, b) => a + b, 0);
  if (discount <= 0 || sum <= 0) return lineTotals.map(() => 0);

  const shares = lineTotals.map((t) => Math.floor((discount * t) / sum));
  shares[shares.length - 1] += discount - shares.reduce((a, b) => a + b, 0);
  return shares;
}

function splitTax(
  gross: number,
  rate: number,
  interState: boolean,
): Pick<InvoiceLine, 'taxable' | 'cgst' | 'sgst' | 'igst'> {
  if (rate === 0) return { taxable: gross, cgst: 0, sgst: 0, igst: 0 };

  const tax = Math.round((gross * rate) / (100 + rate));
  const taxable = gross - tax;
  if (interState) return { taxable, cgst: 0, sgst: 0, igst: tax };

  const cgst = Math.floor(tax / 2);
  return { taxable, cgst, sgst: tax - cgst, igst: 0 };
}

export interface ComputeInput {
  items: InvoiceItemInput[];
  shippingFee: number;
  discount: number;
  sellerState: string;
  buyerState: string;
  gstRegistered: boolean;
}

export interface ComputedInvoice {
  lines: InvoiceLine[];
  shipping: InvoiceLine | null;
  totals: InvoiceTotals;
  interState: boolean;
}

export function computeInvoice(input: ComputeInput): ComputedInvoice {
  const interState =
    normalizeState(input.sellerState) !== normalizeState(input.buyerState);
  const shares = allocateDiscount(
    input.items.map((i) => i.lineTotal),
    input.discount,
  );

  const lines: InvoiceLine[] = input.items.map((item, i) => {
    const rate = input.gstRegistered ? gstRateForUnitPrice(item.unitPrice) : 0;
    const gross = item.lineTotal - shares[i];
    return {
      name: item.name,
      hsn: item.hsn,
      qty: item.qty,
      unitPrice: item.unitPrice,
      ratePercent: rate,
      ...splitTax(gross, rate, interState),
      total: gross,
    };
  });

  const shippingRate = lines.reduce(
    (max, l) => Math.max(max, l.ratePercent),
    0,
  );
  const shipping: InvoiceLine | null =
    input.shippingFee > 0
      ? {
          name: 'Shipping',
          hsn: null,
          qty: 1,
          unitPrice: input.shippingFee,
          ratePercent: shippingRate,
          ...splitTax(input.shippingFee, shippingRate, interState),
          total: input.shippingFee,
        }
      : null;

  const all = shipping ? [...lines, shipping] : lines;
  const sum = (pick: (l: InvoiceLine) => number): number =>
    all.reduce((acc, l) => acc + pick(l), 0);
  const cgst = sum((l) => l.cgst);
  const sgst = sum((l) => l.sgst);
  const igst = sum((l) => l.igst);

  return {
    lines,
    shipping,
    interState,
    totals: {
      taxable: sum((l) => l.taxable),
      cgst,
      sgst,
      igst,
      tax: cgst + sgst + igst,
      total: sum((l) => l.total),
    },
  };
}

export interface BuildInvoiceArgs {
  number: string;
  issuedAt: Date;
  orderNumber: string;
  seller: InvoiceData['seller'];
  address: Partial<AddressSnapshot>;
  items: InvoiceItemInput[];
  shippingFee: number;
  discount: number;
  orderTotal: number;
}

export function buildInvoiceData(a: BuildInvoiceArgs): InvoiceData {
  const buyerState = a.address.state ?? '';
  const computed = computeInvoice({
    items: a.items,
    shippingFee: a.shippingFee,
    discount: a.discount,
    sellerState: a.seller.state,
    buyerState,
    gstRegistered: a.seller.gstin !== null,
  });

  if (computed.totals.total !== a.orderTotal) {
    throw new Error(
      `Invoice total ${computed.totals.total} does not match order total ${a.orderTotal}`,
    );
  }

  return {
    number: a.number,
    date: a.issuedAt.toISOString(),
    orderNumber: a.orderNumber,
    gstRegistered: a.seller.gstin !== null,
    seller: a.seller,
    buyer: {
      name: a.address.receiverName ?? 'Customer',
      address: [
        a.address.house,
        a.address.street,
        a.address.area,
        a.address.landmark,
        a.address.city,
      ]
        .filter(Boolean)
        .join(', '),
      state: buyerState,
      pincode: a.address.pincode ?? '',
    },
    placeOfSupply: buyerState,
    interState: computed.interState,
    lines: computed.lines,
    shipping: computed.shipping,
    discount: a.discount,
    totals: computed.totals,
  };
}

export function financialYear(date: Date): string {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  const start =
    ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
}

export const formatInvoiceNumber = (fy: string, sequence: number): string =>
  `INV/${fy}/${String(sequence).padStart(6, '0')}`;

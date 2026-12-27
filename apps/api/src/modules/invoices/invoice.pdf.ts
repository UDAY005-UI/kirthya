import PDFDocument from 'pdfkit';
import type { InvoiceData, InvoiceLine } from './gst';

const MARGIN = 40;
const PAGE_WIDTH = 595.28;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const RIGHT = PAGE_WIDTH - MARGIN;
const BOTTOM = 800;

const number = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const inr = (paise: number): string => `Rs. ${number.format(paise / 100)}`;
const dateFmt = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

interface Col {
  label: string;
  width: number;
  align: 'left' | 'right';
  value: (l: InvoiceLine) => string;
}

function columns(d: InvoiceData): Col[] {
  const itemName = (l: InvoiceLine): string => l.name;

  if (!d.gstRegistered) {
    const rest: Col[] = [
      { label: 'Qty', width: 40, align: 'right', value: (l) => String(l.qty) },
      {
        label: 'Unit price',
        width: 90,
        align: 'right',
        value: (l) => inr(l.unitPrice),
      },
      {
        label: 'Amount',
        width: 90,
        align: 'right',
        value: (l) => inr(l.total),
      },
    ];
    const used = rest.reduce((s, c) => s + c.width, 0);
    return [
      {
        label: 'Item',
        width: CONTENT_WIDTH - used,
        align: 'left',
        value: itemName,
      },
      ...rest,
    ];
  }

  const tax: Col[] = d.interState
    ? [{ label: 'IGST', width: 62, align: 'right', value: (l) => inr(l.igst) }]
    : [
        { label: 'CGST', width: 52, align: 'right', value: (l) => inr(l.cgst) },
        { label: 'SGST', width: 52, align: 'right', value: (l) => inr(l.sgst) },
      ];
  const rest: Col[] = [
    { label: 'HSN', width: 46, align: 'left', value: (l) => l.hsn ?? '-' },
    { label: 'Qty', width: 28, align: 'right', value: (l) => String(l.qty) },
    {
      label: 'Taxable',
      width: 64,
      align: 'right',
      value: (l) => inr(l.taxable),
    },
    {
      label: 'GST',
      width: 30,
      align: 'right',
      value: (l) => `${l.ratePercent}%`,
    },
    ...tax,
    { label: 'Total', width: 66, align: 'right', value: (l) => inr(l.total) },
  ];
  const used = rest.reduce((s, c) => s + c.width, 0);
  return [
    {
      label: 'Item',
      width: CONTENT_WIDTH - used,
      align: 'left',
      value: itemName,
    },
    ...rest,
  ];
}

function draw(doc: PDFKit.PDFDocument, d: InvoiceData): void {
  let y = MARGIN;
  const cols = columns(d);

  const rule = (at: number): void => {
    doc
      .moveTo(MARGIN, at)
      .lineTo(RIGHT, at)
      .strokeColor('#cccccc')
      .lineWidth(0.5)
      .stroke();
  };

  doc
    .fillColor('#000000')
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(d.gstRegistered ? 'TAX INVOICE' : 'INVOICE', MARGIN, y);
  y += 30;

  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .text(d.seller.name, MARGIN, y, { width: 280 });
  doc
    .font('Helvetica')
    .fontSize(9)
    .text(d.seller.address, MARGIN, doc.y, { width: 280 });
  if (d.seller.gstin)
    doc.text(`GSTIN: ${d.seller.gstin}`, MARGIN, doc.y, { width: 280 });
  const leftEnd = doc.y;

  doc
    .font('Helvetica')
    .fontSize(9)
    .text(`Invoice no: ${d.number}`, 330, y, {
      width: RIGHT - 330,
      align: 'right',
    });
  doc.text(`Invoice date: ${dateFmt.format(new Date(d.date))}`, 330, doc.y, {
    width: RIGHT - 330,
    align: 'right',
  });
  doc.text(`Order: ${d.orderNumber}`, 330, doc.y, {
    width: RIGHT - 330,
    align: 'right',
  });
  if (d.gstRegistered)
    doc.text(`Place of supply: ${d.placeOfSupply}`, 330, doc.y, {
      width: RIGHT - 330,
      align: 'right',
    });
  y = Math.max(leftEnd, doc.y) + 16;

  rule(y);
  y += 8;
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .text('Billed and shipped to', MARGIN, y);
  doc.font('Helvetica').fontSize(9).text(d.buyer.name, MARGIN, doc.y);
  doc.text(
    `${d.buyer.address}, ${d.buyer.state} ${d.buyer.pincode}`.trim(),
    MARGIN,
    doc.y,
    { width: CONTENT_WIDTH },
  );
  y = doc.y + 12;

  const header = (): void => {
    rule(y);
    y += 6;
    doc.font('Helvetica-Bold').fontSize(8);
    let x = MARGIN;
    for (const c of cols) {
      doc.text(c.label, x, y, { width: c.width - 4, align: c.align });
      x += c.width;
    }
    y += 14;
    rule(y);
    y += 6;
  };
  header();

  const rows = d.shipping ? [...d.lines, d.shipping] : d.lines;
  doc.font('Helvetica').fontSize(8);
  for (const line of rows) {
    const nameHeight = doc.heightOfString(line.name, {
      width: cols[0].width - 4,
    });
    const rowHeight = Math.max(nameHeight, 11) + 6;
    if (y + rowHeight > BOTTOM - 120) {
      doc.addPage();
      y = MARGIN;
      header();
      doc.font('Helvetica').fontSize(8);
    }
    let x = MARGIN;
    for (const c of cols) {
      doc.text(c.value(line), x, y, { width: c.width - 4, align: c.align });
      x += c.width;
    }
    y += rowHeight;
  }
  rule(y);
  y += 10;

  if (y + 110 > BOTTOM) {
    doc.addPage();
    y = MARGIN;
  }
  const label = (text: string, amount: string, bold = false): void => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9);
    doc.text(text, 300, y, { width: 130 });
    doc.text(amount, 430, y, { width: RIGHT - 430, align: 'right' });
    y += bold ? 18 : 14;
  };
  if (d.gstRegistered) {
    label('Taxable value', inr(d.totals.taxable));
    if (d.interState) label('IGST', inr(d.totals.igst));
    else {
      label('CGST', inr(d.totals.cgst));
      label('SGST', inr(d.totals.sgst));
    }
  }
  if (d.discount > 0) label('Discount (included above)', inr(d.discount));
  label('Total paid', inr(d.totals.total), true);

  doc.font('Helvetica').fontSize(8).fillColor('#666666');
  doc.text(
    'This is a computer generated invoice and needs no signature. Prices include GST where applicable.',
    MARGIN,
    y + 10,
    {
      width: CONTENT_WIDTH,
    },
  );
}

export function renderInvoicePdf(data: InvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      info: { Title: `Invoice ${data.number}` },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc, data);
      doc.end();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

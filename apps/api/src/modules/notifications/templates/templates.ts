import { formatInr } from '@repo/shared';
import { button, esc, layout } from './layout';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface Site {
  storeName: string;
  siteUrl: string;
}

const istDateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

const sizeLabel = (size: string): string =>
  size === 'FREE_SIZE' ? 'Free size' : size;

export interface OrderConfirmedData extends Site {
  orderNumber: string;
  orderUrl: string;
  items: { name: string; size: string; qty: number; lineTotal: number }[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  total: number;
  shipTo: string;
  hasMadeToOrder: boolean;
}

export function renderOrderConfirmed(d: OrderConfirmedData): RenderedEmail {
  const subject = `Order ${d.orderNumber} confirmed`;
  const shipping = d.shippingFee === 0 ? 'Free' : formatInr(d.shippingFee);
  const madeToOrder = d.hasMadeToOrder
    ? 'Some items are made to order, so they will take a little longer to reach you. Your order page shows the progress.'
    : '';

  const itemRows = d.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0;">${esc(i.name)} (${esc(sizeLabel(i.size))}) &times; ${i.qty}</td><td align="right" style="padding:6px 0;">${esc(formatInr(i.lineTotal))}</td></tr>`,
    )
    .join('');
  const totalRow = (label: string, value: string, bold = false): string =>
    `<tr><td style="padding:4px 0;${bold ? 'font-weight:700;' : ''}">${label}</td><td align="right" style="padding:4px 0;${bold ? 'font-weight:700;' : ''}">${esc(value)}</td></tr>`;

  const html = layout({
    storeName: d.storeName,
    preheader: `We received your payment for order ${d.orderNumber}.`,
    bodyHtml: `
<h2 style="margin:0 0 12px;font-size:20px;">Thank you for your order</h2>
<p style="margin:0 0 16px;">We have received your payment for order <strong>${esc(d.orderNumber)}</strong>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e5e5;border-bottom:1px solid #e5e5e5;margin:0 0 16px;">
${itemRows}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
${totalRow('Subtotal', formatInr(d.subtotal))}
${totalRow('Shipping', shipping)}
${d.discount > 0 ? totalRow('Discount', `-${formatInr(d.discount)}`) : ''}
${totalRow('Total paid', formatInr(d.total), true)}
</table>
<p style="margin:0 0 8px;"><strong>Delivering to:</strong> ${esc(d.shipTo)}</p>
${madeToOrder ? `<p style="margin:0 0 8px;">${esc(madeToOrder)}</p>` : ''}
<p style="margin:0 0 20px;">Shipping updates will appear on your order page. The courier may also message you when it ships.</p>
${button(d.orderUrl, 'View your order')}`,
  });

  const text = [
    `Thank you for your order`,
    ``,
    `We have received your payment for order ${d.orderNumber}.`,
    ``,
    ...d.items.map(
      (i) =>
        `${i.name} (${sizeLabel(i.size)}) x ${i.qty}: ${formatInr(i.lineTotal)}`,
    ),
    ``,
    `Subtotal: ${formatInr(d.subtotal)}`,
    `Shipping: ${shipping}`,
    ...(d.discount > 0 ? [`Discount: -${formatInr(d.discount)}`] : []),
    `Total paid: ${formatInr(d.total)}`,
    ``,
    `Delivering to: ${d.shipTo}`,
    ...(madeToOrder ? [``, madeToOrder] : []),
    ``,
    `Shipping updates will appear on your order page. The courier may also message you when it ships.`,
    `View your order: ${d.orderUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export interface CustomizationApprovedData extends Site {
  productName: string;
  finalPrice: number;
  leadTimeDays: number;
  expiresAt: Date;
  note: string | null;
  customizationsUrl: string;
}

export function renderCustomizationApproved(
  d: CustomizationApprovedData,
): RenderedEmail {
  const subject = `Your customization for ${d.productName} is approved`;
  const price = formatInr(d.finalPrice);
  const until = istDateTime.format(d.expiresAt);

  const html = layout({
    storeName: d.storeName,
    preheader: `Approved at ${price}. Order before ${until}.`,
    bodyHtml: `
<h2 style="margin:0 0 12px;font-size:20px;">Your customization is approved</h2>
<p style="margin:0 0 16px;">Good news. We can make your customized <strong>${esc(d.productName)}</strong>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">
<tr><td style="padding:4px 0;">Price</td><td align="right" style="padding:4px 0;font-weight:700;">${esc(price)}</td></tr>
<tr><td style="padding:4px 0;">Time to make</td><td align="right" style="padding:4px 0;">about ${d.leadTimeDays} days</td></tr>
<tr><td style="padding:4px 0;">Price valid until</td><td align="right" style="padding:4px 0;">${esc(until)} (IST)</td></tr>
</table>
${d.note ? `<p style="margin:0 0 16px;"><strong>Note from us:</strong> ${esc(d.note)}</p>` : ''}
<p style="margin:0 0 20px;">Add it to your cart and complete payment before the price expires. After that you would need to send a new request.</p>
${button(d.customizationsUrl, 'Go to my requests')}`,
  });

  const text = [
    `Your customization is approved`,
    ``,
    `We can make your customized ${d.productName}.`,
    ``,
    `Price: ${price}`,
    `Time to make: about ${d.leadTimeDays} days`,
    `Price valid until: ${until} (IST)`,
    ...(d.note ? [``, `Note from us: ${d.note}`] : []),
    ``,
    `Add it to your cart and complete payment before the price expires. After that you would need to send a new request.`,
    `Go to my requests: ${d.customizationsUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export interface CustomizationRejectedData extends Site {
  productName: string;
  reason: string | null;
  customizationsUrl: string;
}

export function renderCustomizationRejected(
  d: CustomizationRejectedData,
): RenderedEmail {
  const subject = `Update on your customization for ${d.productName}`;

  const html = layout({
    storeName: d.storeName,
    preheader: `We could not take up your customization request for ${d.productName}.`,
    bodyHtml: `
<h2 style="margin:0 0 12px;font-size:20px;">We could not take this request</h2>
<p style="margin:0 0 16px;">Unfortunately we are not able to make the customization you asked for on <strong>${esc(d.productName)}</strong>.</p>
${d.reason ? `<p style="margin:0 0 16px;"><strong>Reason:</strong> ${esc(d.reason)}</p>` : ''}
<p style="margin:0 0 20px;">You are welcome to send a new request with different details, or order the product as it is.</p>
${button(d.customizationsUrl, 'Go to my requests')}`,
  });

  const text = [
    `We could not take this request`,
    ``,
    `Unfortunately we are not able to make the customization you asked for on ${d.productName}.`,
    ...(d.reason ? [``, `Reason: ${d.reason}`] : []),
    ``,
    `You are welcome to send a new request with different details, or order the product as it is.`,
    `Go to my requests: ${d.customizationsUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export interface RefundProcessedData extends Site {
  orderNumber: string;
  amount: number;
  orderUrl: string;
}

export function renderRefundProcessed(d: RefundProcessedData): RenderedEmail {
  const amount = formatInr(d.amount);
  const subject = `Refund of ${amount} for order ${d.orderNumber}`;

  const html = layout({
    storeName: d.storeName,
    preheader: `We have refunded ${amount} for order ${d.orderNumber}.`,
    bodyHtml: `
<h2 style="margin:0 0 12px;font-size:20px;">Your refund is on its way</h2>
<p style="margin:0 0 16px;">We have processed a refund of <strong>${esc(amount)}</strong> for order <strong>${esc(d.orderNumber)}</strong>.</p>
<p style="margin:0 0 20px;">It usually shows up in your account within 5 to 7 working days, depending on your bank.</p>
${button(d.orderUrl, 'View your order')}`,
  });

  const text = [
    `Your refund is on its way`,
    ``,
    `We have processed a refund of ${amount} for order ${d.orderNumber}.`,
    ``,
    `It usually shows up in your account within 5 to 7 working days, depending on your bank.`,
    `View your order: ${d.orderUrl}`,
  ].join('\n');

  return { subject, html, text };
}

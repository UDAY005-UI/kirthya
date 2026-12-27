/** Everything that comes from the database or a customer goes through esc() before it reaches the HTML. */
export function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function button(url: string, label: string): string {
  return `<a href="${esc(url)}" style="display:inline-block;background:#1a1a1a;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:600;">${esc(label)}</a>`;
}

export function layout(opts: {
  storeName: string;
  preheader: string;
  bodyHtml: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;">
<tr><td style="padding:32px;">
<div style="font-size:20px;font-weight:700;letter-spacing:1px;padding-bottom:24px;">${esc(opts.storeName)}</div>
<div style="font-size:15px;line-height:1.6;">${opts.bodyHtml}</div>
</td></tr>
</table>
<p style="font-size:12px;color:#777777;margin:16px 0 0;">This is an automated message about your order or request at ${esc(opts.storeName)}.</p>
</td></tr>
</table>
</body>
</html>`;
}

export const WHATSAPP_NUMBER = "919163786581";

export function customizeLink(args: { productName: string; productUrl: string; size?: string }): string {
  const text = [`Hi! I would like to customize "${args.productName}"${args.size ? ` (size ${args.size})` : ""}.`, args.productUrl].join("\n");
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}
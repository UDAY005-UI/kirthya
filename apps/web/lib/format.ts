const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatInr(paise: number): string {
  return paise % 100 === 0 ? whole.format(paise / 100) : decimal.format(paise / 100);
}

export function cloudinaryImage(publicId: string, width: number, height?: number): string | null {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloud) return null;
  const size = height ? `w_${width},h_${height},c_fill` : `w_${width},c_limit`;
  return `https://res.cloudinary.com/${cloud}/image/upload/f_auto,q_auto,${size}/${publicId}`;
}

export function cloudinaryThumb(publicId: string, size = 80): string | null {
  return cloudinaryImage(publicId, size, size);
}
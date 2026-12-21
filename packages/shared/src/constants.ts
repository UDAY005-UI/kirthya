export const SIZES = ["XS", "S", "M", "L", "XL", "XXL", "FREE_SIZE"] as const;
export type Size = (typeof SIZES)[number];

export const FULFILLMENT_TYPES = ["READY_STOCK", "MADE_TO_ORDER"] as const;
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number];

export const CURRENCY = "INR";

export const QUOTE_VALIDITY_HOURS = 48;
export const MAX_QUOTE_VALIDITY_HOURS = 72;
export const STOCK_RESERVATION_TTL_SECONDS = 15 * 60;
export const PENDING_ORDER_EXPIRY_MINUTES = 30;

export const MAX_QTY_PER_LINE = 10;
export const MAX_CART_LINES = 20;
export const MAX_PENDING_ORDERS_PER_USER = 3;
export const MAX_CUSTOMIZATION_IMAGES = 5;
export const MAX_PRODUCT_IMAGES = 10;

export const INDIAN_PHONE_REGEX = /^(\+91)?[6-9][0-9]{9}$/;
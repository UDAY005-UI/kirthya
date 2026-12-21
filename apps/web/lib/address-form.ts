import { addressSchema, type AddressInput } from "@repo/shared";

export interface SavedAddress {
  id: string;
  receiverName: string;
  receiverPhone: string;
  house: string;
  street: string | null;
  area: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  formatted: string | null;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
}

export interface AddressFormValues {
  receiverName: string;
  receiverPhone: string;
  house: string;
  street: string;
  area: string;
  landmark: string;
  pincode: string;
  city: string;
  state: string;
  formatted: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
}

export type AddressErrors = Partial<Record<keyof AddressFormValues, string>>;

export type AddressValidation = { ok: true; data: AddressInput } | { ok: false; errors: AddressErrors };

export const emptyAddressValues = (): AddressFormValues => ({
  receiverName: "",
  receiverPhone: "",
  house: "",
  street: "",
  area: "",
  landmark: "",
  pincode: "",
  city: "",
  state: "",
  formatted: "",
  lat: null,
  lng: null,
  isDefault: false,
});

export const valuesFromAddress = (a: SavedAddress): AddressFormValues => ({
  receiverName: a.receiverName,
  receiverPhone: a.receiverPhone,
  house: a.house,
  street: a.street ?? "",
  area: a.area ?? "",
  landmark: a.landmark ?? "",
  pincode: a.pincode,
  city: a.city,
  state: a.state,
  formatted: a.formatted ?? "",
  lat: a.lat,
  lng: a.lng,
  isDefault: a.isDefault,
});

const REQUIRED: [keyof AddressFormValues, string][] = [
  ["receiverName", "Enter the receiver's name"],
  ["receiverPhone", "Enter a 10-digit mobile number"],
  ["house", "Enter your house or flat number"],
  ["pincode", "Enter your pincode"],
  ["city", "Enter your city"],
  ["state", "Enter your state"],
];

const friendly = (message: string): string =>
  /^String must contain at least/.test(message) ? "This is too short" : /^String must contain at most/.test(message) ? "This is too long" : message;

export function validateAddress(values: AddressFormValues): AddressValidation {
  const errors: AddressErrors = {};
  for (const [key, message] of REQUIRED) {
    if (String(values[key]).trim() === "") errors[key] = message;
  }

  const optional = (s: string): string | undefined => s.trim() || undefined;
  const parsed = addressSchema.safeParse({
    receiverName: values.receiverName.trim(),
    receiverPhone: values.receiverPhone,
    house: values.house.trim(),
    street: optional(values.street),
    area: optional(values.area),
    landmark: optional(values.landmark),
    city: values.city.trim(),
    state: values.state.trim(),
    pincode: values.pincode,
    formatted: optional(values.formatted),
    lat: values.lat ?? undefined,
    lng: values.lng ?? undefined,
    isDefault: values.isDefault,
  });

  if (parsed.success && Object.keys(errors).length === 0) return { ok: true, data: parsed.data };

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof AddressFormValues | undefined;
      if (key && !(key in errors)) errors[key] = friendly(issue.message);
    }
  }
  return { ok: false, errors };
}
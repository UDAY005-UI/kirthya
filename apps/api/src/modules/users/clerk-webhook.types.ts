export interface ClerkEmailAddress {
  id: string;
  email_address: string;
}

export interface ClerkPhoneNumber {
  id: string;
  phone_number: string;
}

export interface ClerkWebhookUser {
  id: string;
  first_name: string | null;
  last_name: string | null;
  primary_email_address_id: string | null;
  primary_phone_number_id: string | null;
  email_addresses: ClerkEmailAddress[];
  phone_numbers: ClerkPhoneNumber[];
  public_metadata?: { role?: string };
}

export interface ClerkDeletedUser {
  id?: string;
  deleted: boolean;
}

export type ClerkWebhookEvent =
  | { type: 'user.created' | 'user.updated'; data: ClerkWebhookUser }
  | { type: 'user.deleted'; data: ClerkDeletedUser }
  | { type: string; data: unknown };

export interface ClerkUserSnapshot {
  clerkId: string;
  email: string | null;
  phone: string | null;
  name: string | null;
  role: 'ADMIN' | 'CUSTOMER';
}

export type AppRole = 'ADMIN' | 'CUSTOMER';

export interface AuthUser {
  clerkId: string;
  sessionId: string | null;
  role: AppRole;
}

export interface ClerkClaims {
  sub: string;
  sid?: string;
  metadata?: { role?: string };
  [key: string]: unknown;
}

export type AuthenticatedRequest = {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthUser;
};

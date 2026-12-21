"use client";

import { useAuth } from "@clerk/nextjs";
import { phoneSchema } from "@repo/shared";
import { useQuery } from "@tanstack/react-query";
import { useApi } from "./queries";

export interface Profile {
  id: string;
  email: string;
  phone: string | null;
  name: string | null;
  role: "ADMIN" | "CUSTOMER";
  createdAt: string;
}

export const PROFILE_KEY = ["me"] as const;

export function useProfile() {
  const { isLoaded, isSignedIn } = useAuth();
  const api = useApi();
  return useQuery({
    queryKey: PROFILE_KEY,
    queryFn: () => api<Profile>("/me"),
    enabled: isLoaded && Boolean(isSignedIn),
    staleTime: 60_000,
  });
}

export type Parsed<K extends string> = ({ ok: true } & Record<K, string>) | { ok: false; error: string };

export function parsePhone(input: string): Parsed<"phone"> {
  if (input.trim() === "") return { ok: false, error: "Enter your 10-digit mobile number" };
  const result = phoneSchema.safeParse(input);
  if (!result.success) return { ok: false, error: "Enter a valid 10-digit Indian mobile number" };
  return { ok: true, phone: result.data.replace(/^\+91/, "") };
}

export function parseName(input: string): Parsed<"name"> {
  const name = input.trim();
  if (name.length < 2) return { ok: false, error: "Enter your full name" };
  if (name.length > 100) return { ok: false, error: "That name is too long" };
  return { ok: true, name };
}
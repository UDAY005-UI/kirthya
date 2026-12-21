import { auth } from "@clerk/nextjs/server";
import { apiFetch, type ApiOptions } from "./api-client";

export async function serverApi<T>(path: string, opts: Omit<ApiOptions, "token"> = {}): Promise<T> {
  const { getToken } = await auth();
  return apiFetch<T>(path, { ...opts, token: await getToken() });
}
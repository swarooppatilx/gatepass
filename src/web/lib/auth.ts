import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export const VERIFIED_PATH = "/email-verified";

/** Public runtime config; Turnstile is only shown when a site key is configured. */
export function useConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: () => api<{ turnstileSiteKey: string }>("/api/config"),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Turnstile token travels in a header so the Better Auth body stays untouched. */
export const withToken = (token: string | null): Record<string, string> => (token ? { "x-turnstile-token": token } : {});

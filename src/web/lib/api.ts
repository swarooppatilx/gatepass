export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const SESSION_EXPIRED = "gatepass:session-expired";

type Options = { method?: string; body?: unknown; headers?: Record<string, string> };

/** Same-origin fetch: the session lives in an HttpOnly cookie, so no token is ever handled in JS. */
export async function api<T>(path: string, { method = "GET", body, headers = {} }: Options = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  // A 401 outside the sign-in forms means the session ended (expired, revoked, or signed out in another tab).
  if (res.status === 401 && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event(SESSION_EXPIRED));
  if (!res.ok) {
    // Our API: { error: { code, message } }. Better Auth: { code, message }.
    const err = data?.error ?? data ?? {};
    throw new ApiError(res.status, err.code ?? "UNKNOWN", err.message ?? "Something went wrong", err.details);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verifies a Turnstile token server-side. Enforced only when a site key is configured
 * (so local dev/tests run without the widget); once configured it fails closed.
 */
export async function turnstileGuard(
  env: Pick<Env, "TURNSTILE_SITE_KEY" | "TURNSTILE_SECRET_KEY">,
  token: string | null,
  ip: string | null,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!env.TURNSTILE_SITE_KEY) return true;
  if (!token) return false;
  const form = new FormData();
  form.set("secret", env.TURNSTILE_SECRET_KEY);
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetcher(SITEVERIFY, { method: "POST", body: form });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false; // Turnstile unreachable: refuse rather than let bots through
  }
}

// Endpoints that create accounts, test credentials or make the app send email: the ones bots abuse.
const GATED = new Set([
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/sign-up/email",
  "/api/auth/sign-in/email",
  "/api/auth/request-password-reset",
  "/api/auth/forget-password",
  "/api/auth/send-verification-email",
]);
export const isTurnstileGated = (method: string, path: string) => method === "POST" && GATED.has(path);

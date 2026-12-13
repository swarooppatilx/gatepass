// Screens that must never be a post-sign-in destination: sending someone back to them would loop or leak a token.
const AUTH_SCREENS = ["/login", "/register", "/forgot-password", "/reset-password", "/email-verified"];

const hasUnsafeChar = (value: string) => [...value].some((ch) => ch === "\\" || ch.charCodeAt(0) < 0x20);

/**
 * Post-sign-in destinations come from the URL or router state, so they are untrusted. Only a same-site absolute
 * path is accepted; anything else (other origins, protocol-relative URLs, control characters) falls back to home.
 */
export function safeRedirect(input: string | null | undefined): string {
  if (!input || !input.startsWith("/") || input.startsWith("//") || hasUnsafeChar(input)) return "/";
  let decoded: string;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    return "/";
  }
  if (decoded.startsWith("//") || hasUnsafeChar(decoded)) return "/";
  const pathname = input.split(/[?#]/)[0] ?? "/";
  return AUTH_SCREENS.includes(pathname) ? "/" : input;
}

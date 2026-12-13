// Screens that must never be a post-sign-in destination: sending someone back to them would loop or leak a token.
const AUTH_SCREENS = ["/login", "/register", "/forgot-password", "/reset-password", "/email-verified"];

/**
 * Post-sign-in destinations come from the URL or router state, so they are untrusted. Only a same-site absolute
 * path is accepted; anything else (other origins, protocol-relative URLs, control characters) falls back to home.
 */
export function safeRedirect(input: string | null | undefined): string {
  if (!input || !input.startsWith("/") || input.startsWith("//") || /[\\\u0000-\u001f]/.test(input)) return "/";
  let decoded: string;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    return "/";
  }
  if (decoded.startsWith("//") || /[\\\u0000-\u001f]/.test(decoded)) return "/";
  const pathname = input.split(/[?#]/)[0] ?? "/";
  return AUTH_SCREENS.includes(pathname) ? "/" : input;
}

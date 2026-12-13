/**
 * One structured line per security-relevant event. Fields are limited to what an operator needs to spot abuse:
 * never passwords, tokens, email addresses, ticket credentials or request bodies.
 */
export function securityLog(event: string, fields: Record<string, string | number | boolean | null> = {}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), event, ...fields }));
}

/** Short, non-reversible tag so repeated activity from one address can be correlated without storing the address. */
export async function tag(value: string | null | undefined): Promise<string | null> {
  if (!value) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value.toLowerCase()));
  return [...new Uint8Array(digest).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

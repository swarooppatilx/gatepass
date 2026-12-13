const enc = new TextEncoder();

const toBase64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");

/**
 * A ticket credential is `TKT1.<ticketId>.<HMAC(ticketId)>`. The database stores only its SHA-256, so a
 * database leak cannot be turned into valid QR codes; the owner's QR is re-derived with TICKET_SECRET
 * instead of keeping raw credentials at rest.
 */
export async function deriveCredential(env: Pick<Env, "TICKET_SECRET">, ticketId: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.TICKET_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(ticketId));
  return `TKT1.${ticketId}.${toBase64Url(mac)}`;
}

export type IssueCredential = (ticketId: string) => Promise<{ hash: string }>;

export const defaultIssueCredential =
  (env: Pick<Env, "TICKET_SECRET">): IssueCredential =>
  async (ticketId) => ({ hash: await sha256Hex(await deriveCredential(env, ticketId)) });

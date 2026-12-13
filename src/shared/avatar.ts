import { z } from "zod";

/** Seeds are random lowercase alphanumerics: they can be shown to other users, so they must never derive from an id or email. */
export const avatarSeedSchema = z.string().regex(/^[a-z0-9]{8,24}$/, "Invalid avatar");
export const updateAvatarSchema = z.object({ seed: avatarSeedSchema });

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newAvatarSeed(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

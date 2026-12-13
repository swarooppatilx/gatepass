import { z } from "zod";

export const displayNameSchema = z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters");
export const updateProfileSchema = z.object({ name: displayNameSchema });

/**
 * Sign-up asks for an email and password only, so a new account's name starts as the readable part of its address
 * ("asha.rao+tickets@x.com" becomes "Asha Rao"). The client compares against this to know the person hasn't chosen a name yet.
 */
export function defaultDisplayName(email: string): string {
  const local = (email.split("@")[0] ?? "").split("+")[0] ?? "";
  const words = local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const name = words.join(" ").slice(0, 80).trim();
  return name.length >= 2 ? name : "Guest";
}

import type { z } from "zod";
import { AppError } from "./errors";

/** Parses untrusted input at the API boundary; failures become a 400 with per-field issues. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    throw new AppError(400, "VALIDATION_ERROR", issues[0]?.message ?? "Invalid input", issues);
  }
  return result.data;
}

/** Request bodies must be JSON objects; malformed JSON is a client error, not a 500. */
export async function jsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
}

/** Drizzle wraps driver errors ("Failed query"); the SQLite message lives on `cause`. */
export function isConstraintError(err: unknown, fragment: string): boolean {
  for (let e = err; e instanceof Error; e = e.cause) if (e.message.includes(fragment)) return true;
  return false;
}

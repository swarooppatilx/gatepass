import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An expected, user-facing failure. Anything else is a 500 with no detail leaked. */
export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

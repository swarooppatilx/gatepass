import { createMiddleware } from "hono/factory";
import { type Role, getAuth } from "./auth";
import { AppError } from "./errors";

export type SessionUser = { id: string; name: string; email: string; role: Role };
export type AppEnv = { Bindings: Env; Variables: { user: SessionUser } };

/** Resolves the session server-side on every request; identity never comes from the client body. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) throw new AppError(401, "UNAUTHENTICATED", "Please sign in to continue");
  const { id, name, email } = session.user;
  const role = (session.user as { role?: Role }).role ?? "user";
  c.set("user", { id, name, email, role });
  await next();
});

/** Must run after requireUser. */
export const requireRole = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!roles.includes(c.var.user.role)) throw new AppError(403, "FORBIDDEN", "You don't have permission to do that");
    await next();
  });

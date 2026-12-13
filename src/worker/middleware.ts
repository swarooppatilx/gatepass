import { createMiddleware } from "hono/factory";
import type { Role, SessionUser } from "../shared/types";
import { getAuth } from "./auth";
import { AppError } from "./errors";
import { securityLog } from "./security-log";

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser } };

/** Resolves the session server-side on every request; identity never comes from the client body. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const session = await getAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) throw new AppError(401, "UNAUTHENTICATED", "Please sign in to continue");
  const { id, name, email, emailVerified } = session.user;
  const { role = "user", avatarSeed = null } = session.user as { role?: Role; avatarSeed?: string | null };
  c.set("user", { id, name, email, emailVerified, role, avatarSeed });
  await next();
});

/** Must run after requireUser. */
export const requireRole = (...roles: Role[]) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!roles.includes(c.var.user.role)) throw new AppError(403, "FORBIDDEN", "You don't have permission to do that");
    if (c.req.method !== "GET")
      securityLog("privileged_action", { user: c.var.user.id, role: c.var.user.role, method: c.req.method, path: c.req.path });
    await next();
  });

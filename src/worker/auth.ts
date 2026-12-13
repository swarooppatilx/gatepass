import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";

export const ROLES = ["user", "staff", "admin"] as const;
export type Role = (typeof ROLES)[number];

// Better Auth is cheap to construct but env is only known per request; cache per env object.
const cache = new WeakMap<object, ReturnType<typeof build>>();

function build(env: Env) {
  return betterAuth({
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(drizzle(env.DB), {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    user: {
      // input:false → a client can never choose its own role at sign-up.
      additionalFields: { role: { type: "string", defaultValue: "user", input: false } },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    // Workers don't set X-Forwarded-For; without this every client shares one rate-limit bucket.
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  });
}

export const getAuth = (env: Env) => {
  let auth = cache.get(env);
  if (!auth) cache.set(env, (auth = build(env)));
  return auth;
};

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { waitUntil } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { newAvatarSeed } from "../shared/avatar";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "../shared/schemas";
import * as schema from "./db/schema";
import { existingAccountMail, passwordChangedMail, passwordResetMail, sendEmail, verificationMail } from "./services/email";
import { securityLog } from "./security-log";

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
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      // An explicit switch rather than "a mail key exists": a lost secret must not silently turn verification off.
      requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION === "true",
      resetPasswordTokenExpiresIn: 3600,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendEmail(env, passwordResetMail(user, url)),
      onPasswordReset: async ({ user }) => {
        securityLog("password_reset", {});
        await sendEmail(env, passwordChangedMail(user));
      },
      // Sign-up answers identically for an existing address; the owner is told by email instead.
      onExistingUserSignUp: async ({ user }) => sendEmail(env, existingAccountMail(user, `${env.APP_URL}/login`)),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }) => sendEmail(env, verificationMail(user, url)),
    },
    user: {
      // input:false → a client can never choose its own role at sign-up.
      additionalFields: {
        role: { type: "string", defaultValue: "user", input: false },
        avatarSeed: { type: "string", required: false, input: false },
      },
    },
    databaseHooks: {
      user: { create: { before: async (u) => ({ data: { ...u, avatarSeed: newAvatarSeed() } }) } },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 120,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 5 },
        "/send-verification-email": { window: 60, max: 5 },
        "/reset-password": { window: 60, max: 10 },
        "/change-password": { window: 60, max: 5 },
      },
    },
    advanced: {
      // Workers don't set X-Forwarded-For; without this every client shares one rate-limit bucket.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      // Emails go out after the response, so response time cannot reveal whether an account exists.
      backgroundTasks: { handler: waitUntil },
    },
  });
}

export const getAuth = (env: Env) => {
  const cached = cache.get(env);
  if (cached) return cached;
  const auth = build(env);
  cache.set(env, auth);
  return auth;
};

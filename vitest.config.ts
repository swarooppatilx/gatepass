import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Fixed test-only secrets; real ones live in Worker secrets / .dev.vars.
            BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
            TICKET_SECRET: "test-ticket-hmac-secret-0123456789abcdef",
            TURNSTILE_SECRET_KEY: "",
            TURNSTILE_SITE_KEY: "",
            CLOUDINARY_CLOUD_NAME: "test-cloud",
            CLOUDINARY_API_KEY: "123456789012345",
            CLOUDINARY_API_SECRET: "test-cloudinary-secret",
            RESEND_API_KEY: "re_test_key",
            REQUIRE_EMAIL_VERIFICATION: "true",
            RESEND_FROM: "Gatepass <tickets@example.test>",
            APP_URL: "https://gatepass.swarooppatil.com",
            LEGACY_HOST: "tickets.swarooppatil.com",
          },
        },
      }),
    ],
    test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/setup.ts"] },
  };
});

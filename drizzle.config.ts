import { defineConfig } from "drizzle-kit";

// Drizzle generates SQL into migrations/; Wrangler applies it to D1.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/worker/db/schema.ts",
  out: "./migrations",
});

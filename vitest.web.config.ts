import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { alias } from "./vite.config";

// Frontend component tests run in jsdom; backend tests run in the Workers runtime (vitest.config.ts).
export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: { environment: "jsdom", include: ["src/web/**/*.test.tsx"], setupFiles: ["./src/web/test/setup.ts"], css: false },
});

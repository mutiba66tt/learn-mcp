import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Tests run inside the Workers runtime, configured from cloudflare.config.ts.
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      config: true,
      // Test values only. The secret here protects nothing.
      miniflare: {
        bindings: {
          BETTER_AUTH_URL: "http://localhost",
          BETTER_AUTH_SECRET: "test-only-secret-not-used-anywhere-else-0123",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
      },
    }),
  ],
  test: { setupFiles: ["./test/setup.ts"] },
}));

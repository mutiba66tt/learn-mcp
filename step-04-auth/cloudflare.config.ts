import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-04",
    compatibilityDate: "2026-12-31",
    entrypoint,
    env: {
      // The notes. KV is shared by every copy of the Worker; memory is not.
      // The ID names the namespace and is not a secret.
      NOTES: bindings.kv({ id: "4c86cc753d6d450b8e64064b538d6ab4" }),
      // Sign-in data only (users, sessions, clients). The ID is not a secret.
      DB: bindings.d1({ name: "learn-mcp-step-04-auth", id: "77083b61-9083-471f-b7de-c7a216c91bbc" }),
      // The server's public address. It is not really secret, but only a secret
      // can be replaced by .dev.vars, and your computer needs the localhost one.
      BETTER_AUTH_URL: bindings.secret(),
      // A secret: its value is never in this file.
      BETTER_AUTH_SECRET: bindings.secret(),
    },
    // Workers Logs, so a failed request can be looked up after deploying.
    observability: { enabled: true },
  },
});

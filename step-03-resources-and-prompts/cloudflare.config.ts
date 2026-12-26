import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "learn-mcp-step-03",
    compatibilityDate: "2026-12-26",
    entrypoint,
    env: {
      // The notes. KV is shared by every copy of the Worker; memory is not.
      // The ID names the namespace and is not a secret.
      NOTES: bindings.kv({ id: "d8becba2698943a584dfd4a82d298ffd" }),
    },
    // Workers Logs, so a failed request can be looked up after deploying.
    observability: { enabled: true },
  },
});

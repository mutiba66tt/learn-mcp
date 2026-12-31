import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.ts";

// Created once, when the Worker starts. It holds no request data and serves /mcp.
// Each new server gets a way to tell listening clients that the notes changed.
// Only clients with a subscriptions/listen stream open on this copy of the
// Worker hear it.
const handler = createMcpHandler(() => createServer(() => handler.notify.resourcesChanged()));

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler;

import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { createAuth } from "./auth.ts";
import { renderPage } from "./pages.ts";
import { createServer } from "./server.ts";

// Created once, when the Worker starts. It holds no request data and serves /mcp.
// Each new server gets a way to tell listening clients that the notes changed.
// Only clients with a subscriptions/listen stream open on this copy of the
// Worker hear it.
const handler = createMcpHandler(() => createServer(() => handler.notify.resourcesChanged()));

// Also created once. Users, sessions and apps live in D1, not in memory.
const auth = createAuth({ database: env.DB, baseURL: env.BETTER_AUTH_URL, secret: env.BETTER_AUTH_SECRET });

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    // Sign-in, OAuth, and the discovery pages that tell an app where to go.
    if (pathname.startsWith("/api/auth/") || pathname.startsWith("/.well-known/")) return auth.handler(request);
    // /mcp has no token check yet. That is instruction 5.
    return renderPage(pathname) ?? handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;

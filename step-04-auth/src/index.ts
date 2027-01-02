import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "agents/mcp/server";
import { env } from "cloudflare:workers";
import { createAuth } from "./auth.ts";
import { renderPage } from "./pages.ts";
import { createServer } from "./server.ts";
import { type Caller, resolveCaller } from "./tenant.ts";

// Created once, when the Worker starts. It holds no request data and serves /mcp.
// Each request gets its own server, built for the caller that was verified.
// Each new server gets a way to tell listening clients that the notes changed.
// Only clients with a subscriptions/listen stream open on this copy of the
// Worker hear it.
const handler = createMcpHandler((context) => {
  const caller = context.authInfo?.extra?.caller as Caller | undefined;
  // Never reached through the routes below; fail closed if a new route forgets.
  if (!caller) throw new Error("No verified caller");
  return createServer(caller, () => handler.notify.resourcesChanged());
});

// Also created once. Users, sessions and apps live in D1, not in memory.
const auth = createAuth({ database: env.DB, baseURL: env.BETTER_AUTH_URL, secret: env.BETTER_AUTH_SECRET });

const RESOURCE = `${env.BETTER_AUTH_URL}/mcp`;
// What a first sign-in asks for. Other scopes are requested when a tool needs them.
const FIRST_SCOPES = ["notes:read", "notes:write"];
const NOT_A_MEMBER = `Bearer error="invalid_token", error_description="You are no longer in this company. Sign in again.", resource_metadata="${env.BETTER_AUTH_URL}/.well-known/oauth-protected-resource/mcp", scope="${FIRST_SCOPES.join(" ")}"`;

// Checks signature, issuer, audience and expiry, and answers 401 with the
// address of the discovery document when the token is missing or wrong.
const protectedMcp = requireMcpAuth(
  auth,
  async (request, claims) => {
    const caller = await resolveCaller(env.DB, claims);
    if (!caller) return new Response(null, { status: 401, headers: { "WWW-Authenticate": NOT_A_MEMBER } });

    return handler.fetch(request, {
      authInfo: {
        token: request.headers.get("Authorization")!.split(" ")[1]!,
        clientId: String(claims.azp),
        scopes: caller.scopes,
        expiresAt: claims.exp,
        resource: new URL(RESOURCE),
        extra: { caller },
      },
    });
  },
  { resource: RESOURCE, challengeScopes: FIRST_SCOPES },
);

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    // Sign-in, OAuth, and the discovery pages that tell an app where to go.
    if (pathname.startsWith("/api/auth/") || pathname.startsWith("/.well-known/")) return auth.handler(request);
    if (pathname === "/mcp") {
      // A browser's preflight carries no token and runs no tool.
      return request.method === "OPTIONS" ? handler(request, env, ctx) : protectedMcp(request);
    }
    return renderPage(pathname) ?? new Response("Not Found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

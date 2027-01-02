import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { createAuth, ORG_CLAIM } from "../src/auth.ts";
import { resolveCaller } from "../src/tenant.ts";
import { BASE, claimsOf, signedInToken } from "./helpers.ts";

// One request to /mcp, with or without a token.
function mcp(method: string, params: Record<string, unknown> = {}, token?: string) {
  const headers: Record<string, string> = {
    Host: "localhost",
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": "2026-07-28",
    "Mcp-Method": method,
  };
  if (typeof params.name === "string") headers["Mcp-Name"] = params.name;
  if (token) headers.Authorization = `Bearer ${token}`;
  return exports.default.fetch(
    new Request(`${BASE}/mcp`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  );
}

const list = (token?: string) => mcp("tools/call", { name: "list_notes", arguments: {} }, token);
const METADATA = `resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`;

it("answers 401 and says where to sign in when there is no token", async () => {
  const response = await mcp("tools/list");
  expect(response.status).toBe(401);
  const challenge = response.headers.get("www-authenticate")!;
  expect(challenge).toContain(METADATA);
  expect(challenge).toContain('scope="notes:read notes:write"');
});

it("refuses a made-up token and a changed one", async () => {
  expect((await list("not-a-token")).status).toBe(401);

  const token = await signedInToken("changed@example.com", "10.2.0.1");
  const [header, , signature] = token.split(".");
  const forged = btoa(JSON.stringify({ ...claimsOf(token), [ORG_CLAIM]: "someone-elses-company" })).replaceAll("=", "");
  expect((await list(`${header}.${forged}.${signature}`)).status).toBe(401);
  expect((await list(token)).status).toBe(200);
});

it("takes the user and company from the token and the role from the database", async () => {
  const token = await signedInToken("role@example.com", "10.2.0.2");
  const claims = claimsOf(token);
  expect(await resolveCaller(env.DB, claims)).toEqual({
    userId: claims.sub,
    orgId: claims[ORG_CLAIM],
    role: "admin",
    scopes: ["notes:read", "notes:write"],
  });

  // A demotion counts on the next request, with the same token.
  await env.DB.prepare("update member set role = 'member' where userId = ?").bind(claims.sub).run();
  expect((await resolveCaller(env.DB, claims))?.role).toBe("member");
});

it("answers 401 to a removed member on the very next call", async () => {
  const token = await signedInToken("removed@example.com", "10.2.0.3");
  expect((await list(token)).status).toBe(200);

  await env.DB.prepare("delete from member where userId = ?").bind(claimsOf(token).sub).run();
  const response = await list(token);
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
  expect(response.headers.get("www-authenticate")).toContain(METADATA);
});

it("lets a read-only app read, and answers 403 when it tries to write", async () => {
  const token = await signedInToken("reader@example.com", "10.2.0.4", "notes:read");
  expect((await list(token)).status).toBe(200);

  const response = await mcp("tools/call", { name: "create_note", arguments: { title: "x", body: "x" } }, token);
  expect(response.status).toBe(403);
  const challenge = response.headers.get("www-authenticate")!;
  expect(challenge).toContain('error="insufficient_scope"');
  expect(challenge).toContain("notes:write");
});

it("refuses a properly signed token that was made for another server", async () => {
  const claims = claimsOf(await signedInToken("audience@example.com", "10.2.0.5"));
  const auth = createAuth({ database: env.DB, baseURL: BASE, secret: env.BETTER_AUTH_SECRET });
  // Signed with this server's own key, so only the audience differs.
  const sign = async (aud: string) => (await auth.api.signJWT({ body: { payload: { ...claims, aud } } })).token;

  expect((await list(await sign(`${BASE}/mcp`))).status).toBe(200);
  expect((await list(await sign("https://another.example.com/mcp"))).status).toBe(401);
});

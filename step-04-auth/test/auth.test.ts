import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { createAuth, ORG_CLAIM } from "../src/auth.ts";
import {
  allowAndGetTokens,
  authorizeUrl,
  BASE,
  browser,
  type Browser,
  claimsOf,
  membershipsOf,
  next,
  register,
  RESOURCE,
  signUp,
} from "./helpers.ts";

async function allowAndReadToken(visit: Browser, clientId: string, consent: URL) {
  return claimsOf((await allowAndGetTokens(visit, clientId, consent)).access_token);
}

it("gives a new user one personal company, as its admin, and only once", async () => {
  const visit = browser("10.0.0.1");
  expect((await signUp(visit, "one@example.com")).status).toBe(200);
  expect(await membershipsOf("one@example.com")).toMatchObject([{ role: "admin" }]);

  await visit("/api/auth/sign-in/email", { email: "one@example.com", password: "a-test-password-1" });
  expect(await membershipsOf("one@example.com")).toHaveLength(1);

  // Users cannot create further companies themselves.
  const extra = await visit("/api/auth/organization/create", { name: "Another", slug: "another" });
  expect(extra.status).toBe(403);
});

it("issues a token for /mcp that names the user's company", async () => {
  const visit = browser("10.0.0.2");
  await signUp(visit, "two@example.com");
  const clientId = await register(visit);
  const consent = await next(await visit(await authorizeUrl(clientId)));
  const token = await allowAndReadToken(visit, clientId, consent);

  const [company] = await membershipsOf("two@example.com");
  expect(token[ORG_CLAIM]).toBe(company!.orgId);
  expect([token.aud].flat()).toContain(RESOURCE);
  expect(token.scope).toBe("notes:read notes:write");
});

it("asks a user with two companies to pick one", async () => {
  const owner = browser("10.0.0.3");
  const joiner = browser("10.0.0.4");
  await signUp(owner, "owner@example.com");
  await signUp(joiner, "joiner@example.com");
  const [team] = await membershipsOf("owner@example.com");
  const user = await env.DB.prepare("select id from user where email = ?")
    .bind("joiner@example.com")
    .first<{ id: string }>();
  const auth = createAuth({ database: env.DB, baseURL: BASE, secret: env.BETTER_AUTH_SECRET });
  await auth.api.addMember({ body: { userId: user!.id, organizationId: team!.orgId, role: "member" } });

  const clientId = await register(joiner);
  const picker = await next(await joiner(await authorizeUrl(clientId)));
  expect(picker.pathname).toBe("/select-company");

  await joiner("/api/auth/organization/set-active", { organizationId: team!.orgId });
  const consent = await next(
    await joiner("/api/auth/oauth2/continue", { postLogin: true, oauth_query: picker.search.slice(1) }),
  );
  const token = await allowAndReadToken(joiner, clientId, consent);
  expect(token[ORG_CLAIM]).toBe(team!.orgId);
});

it("tells apps where to sign in and how to identify themselves", async () => {
  const get = async (path: string) => (await browser("10.0.0.5")(path)).json() as Promise<any>;

  const resource = await get("/.well-known/oauth-protected-resource/mcp");
  expect(resource.resource).toBe(RESOURCE);
  expect(resource.authorization_servers).toEqual([`${BASE}/api/auth`]);

  const server = await get("/.well-known/oauth-authorization-server/api/auth");
  expect(server.client_id_metadata_document_supported).toBe(true);
  expect(server.token_endpoint_auth_methods_supported).toContain("none");
  expect(server.code_challenge_methods_supported).toEqual(["S256"]);
  expect(server.registration_endpoint).toBe(`${BASE}/api/auth/oauth2/register`);
});

it("serves the four pages so that they cannot be framed", async () => {
  for (const path of ["/sign-in", "/sign-up", "/select-company", "/consent"]) {
    const response = await browser("10.0.0.6")(path);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  }
});

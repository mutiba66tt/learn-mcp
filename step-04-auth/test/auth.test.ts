import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { createAuth, ORG_CLAIM } from "../src/auth.ts";

const BASE = "http://localhost";
const REDIRECT = "http://localhost:3000/callback";
const RESOURCE = `${BASE}/mcp`;
const VERIFIER = "a-test-code-verifier-that-is-long-enough-for-pkce-0123456789";

// A small browser: it keeps cookies, and has its own address for rate limits.
function browser(ip: string) {
  const cookies = new Map<string, string>();
  return async (path: string, body?: Record<string, unknown>) => {
    const headers: Record<string, string> = {
      Origin: BASE,
      "cf-connecting-ip": ip,
      Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
    };
    if (body) headers["Content-Type"] = "application/json";
    const response = await exports.default.fetch(
      new Request(new URL(path, BASE), {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
        redirect: "manual",
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [name, ...value] = cookie.split(";")[0]!.split("=");
      cookies.set(name!, value.join("="));
    }
    return response;
  };
}
type Browser = ReturnType<typeof browser>;

// Where the server sends the browser next: a redirect header, or a url in JSON.
async function next(response: Response): Promise<URL> {
  const location = response.headers.get("location");
  if (location) return new URL(location, BASE);
  const data = (await response.json()) as { url?: string };
  expect(data.url, JSON.stringify(data)).toBeDefined();
  return new URL(data.url!, BASE);
}

async function register(visit: Browser): Promise<string> {
  const response = await visit("/api/auth/oauth2/register", {
    client_name: "Test app",
    redirect_uris: [REDIRECT],
    token_endpoint_auth_method: "none",
  });
  const data = (await response.json()) as { client_id: string };
  expect(data.client_id, JSON.stringify(data)).toBeDefined();
  return data.client_id;
}

async function authorizeUrl(clientId: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(VERIFIER));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `/api/auth/oauth2/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope: "notes:read notes:write",
    state: "xyz",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  })}`;
}

// Press Allow, swap the code for a token, and return what the token says.
async function allowAndReadToken(visit: Browser, clientId: string, consent: URL) {
  expect(consent.pathname).toBe("/consent");
  const back = await next(
    await visit("/api/auth/oauth2/consent", { accept: true, oauth_query: consent.search.slice(1) }),
  );
  const code = back.searchParams.get("code");
  expect(code, back.href).toBeTruthy();

  const response = await exports.default.fetch(
    new Request(`${BASE}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code: code!,
        redirect_uri: REDIRECT,
        code_verifier: VERIFIER,
        resource: RESOURCE,
      }),
    }),
  );
  const { access_token } = (await response.json()) as { access_token: string };
  const payload = access_token.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/");
  return JSON.parse(atob(payload)) as Record<string, unknown>;
}

const signUp = (visit: Browser, email: string) =>
  visit("/api/auth/sign-up/email", { name: "Test", email, password: "a-test-password-1" });

const membershipsOf = async (email: string) =>
  (
    await env.DB.prepare(
      "select m.organizationId as orgId, m.role from member m join user u on u.id = m.userId where u.email = ?",
    )
      .bind(email)
      .all<{ orgId: string; role: string }>()
  ).results;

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

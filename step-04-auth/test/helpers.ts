// Signs a made-up user in the way an app does, for the tests.
import { env, exports } from "cloudflare:workers";
import { expect } from "vitest";

export const BASE = "http://localhost";
export const REDIRECT = "http://localhost:3000/callback";
export const RESOURCE = `${BASE}/mcp`;
const VERIFIER = "a-test-code-verifier-that-is-long-enough-for-pkce-0123456789";

// A small browser: it keeps cookies, and has its own address for rate limits.
export function browser(ip: string) {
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
export type Browser = ReturnType<typeof browser>;

// Where the server sends the browser next: a redirect header, or a url in JSON.
export async function next(response: Response): Promise<URL> {
  const location = response.headers.get("location");
  if (location) return new URL(location, BASE);
  const data = (await response.json()) as { url?: string };
  expect(data.url, JSON.stringify(data)).toBeDefined();
  return new URL(data.url!, BASE);
}

export async function register(visit: Browser): Promise<string> {
  const response = await visit("/api/auth/oauth2/register", {
    client_name: "Test app",
    redirect_uris: [REDIRECT],
    token_endpoint_auth_method: "none",
  });
  const data = (await response.json()) as { client_id: string };
  expect(data.client_id, JSON.stringify(data)).toBeDefined();
  return data.client_id;
}

export async function authorizeUrl(clientId: string, scope = "notes:read notes:write"): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(VERIFIER));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `/api/auth/oauth2/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope,
    state: "xyz",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  })}`;
}

// Press Allow and swap the code for tokens.
export async function allowAndGetTokens(visit: Browser, clientId: string, consent: URL) {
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
  const tokens = (await response.json()) as { access_token: string; refresh_token?: string };
  expect(tokens.access_token, JSON.stringify(tokens)).toBeTruthy();
  return tokens;
}

export function claimsOf(accessToken: string) {
  const payload = accessToken.split(".")[1]!.replaceAll("-", "+").replaceAll("_", "/");
  return JSON.parse(atob(payload)) as Record<string, unknown>;
}

export const signUp = (visit: Browser, email: string) =>
  visit("/api/auth/sign-up/email", { name: "Test", email, password: "a-test-password-1" });

export const membershipsOf = async (email: string) =>
  (
    await env.DB.prepare(
      "select m.organizationId as orgId, m.role from member m join user u on u.id = m.userId where u.email = ?",
    )
      .bind(email)
      .all<{ orgId: string; role: string }>()
  ).results;

// Sign up, connect an app, press Allow: returns the access token.
export async function signedInToken(email: string, ip: string, scope = "notes:read notes:write") {
  const visit = browser(ip);
  expect((await signUp(visit, email)).status).toBe(200);
  const clientId = await register(visit);
  const consent = await next(await visit(await authorizeUrl(clientId, scope)));
  return (await allowAndGetTokens(visit, clientId, consent)).access_token;
}

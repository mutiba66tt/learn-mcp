// The safe fetcher that cimd() uses to read an app's description of itself.
// Better Auth asks for one that also locks the network address it connects to.
// This one does not: it is safe only because it fetches from two named sites.

const ALLOWED_HOSTS = new Set(["claude.ai", "chatgpt.com"]);
// 304 is not here: Better Auth uses it to keep a copy it already has.
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export function isAllowedMetadataUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  // An exact host match, so claude.ai.example.com does not pass.
  return (
    url.protocol === "https:" &&
    ALLOWED_HOSTS.has(url.hostname) &&
    url.port === "" &&
    url.username === "" &&
    url.password === ""
  );
}

export function createMetadataFetch(send: typeof fetch = (input, init) => fetch(input, init)) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (!isAllowedMetadataUrl(url)) throw new Error("This metadata address is not allowed");

    const method = (init?.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") throw new Error("Only GET and HEAD are allowed");

    // "manual" hands a redirect back to us instead of following it.
    const response = await send(url, { ...init, redirect: "manual" });
    if (REDIRECTS.has(response.status)) throw new Error("Redirects are not followed");
    return response;
  };
}

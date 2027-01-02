// The four pages a person sees while connecting an app. Each is plain HTML with a
// small script that calls Better Auth. Text from outside is only ever written
// with textContent, so it cannot become HTML.

// Better Auth sends the OAuth request along in the page's address, signed. Each
// POST hands it back, so the sign-in can continue to the app.
const SHARED = `
const query = location.search.slice(1);
const params = new URLSearchParams(query);
const message = document.getElementById("message");
async function api(path, body) {
  const response = await fetch("/api/auth" + path, body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params.has("sig") ? { ...body, oauth_query: query } : body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    message.textContent = (data && (data.message || data.error_description)) || "That did not work. Try again.";
    throw new Error("request failed");
  }
  return data;
}
function follow(data, otherwise) {
  if (data && data.url) location.href = data.url;
  else message.textContent = otherwise;
}
`;

const EMAIL = `<label>Email <input name="email" type="email" autocomplete="email" required></label>`;
const password = (autocomplete: string) =>
  `<label>Password <input name="password" type="password" autocomplete="${autocomplete}" minlength="8" required></label>`;

type Page = { title: string; body: string; script: string };

const PAGES: Record<string, Page> = {
  "/sign-in": {
    title: "Sign in to Stockroom",
    body: `<form id="form">${EMAIL}${password("current-password")}<button>Sign in</button></form>
<p>No account? <a id="other" href="/sign-up">Sign up</a></p>`,
    script: `
document.getElementById("other").href = "/sign-up" + location.search;
document.getElementById("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.target));
  follow(await api("/sign-in/email", fields), "You are signed in. Now add the server in your app.");
});`,
  },
  "/sign-up": {
    title: "Create a Stockroom account",
    body: `<form id="form"><label>Name <input name="name" autocomplete="name" maxlength="80" required></label>
${EMAIL}${password("new-password")}<button>Sign up</button></form>
<p>Have an account? <a id="other" href="/sign-in">Sign in</a></p>`,
    script: `
document.getElementById("other").href = "/sign-in" + location.search;
document.getElementById("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.target));
  follow(await api("/sign-up/email", fields), "Your account is ready. Now add the server in your app.");
});`,
  },
  "/select-company": {
    title: "Choose a company",
    body: `<p>The app will work in the company you pick.</p><div id="list"></div>`,
    script: `
(async () => {
  for (const company of await api("/organization/list")) {
    const button = document.createElement("button");
    button.textContent = company.name + " (" + company.slug + ")";
    button.addEventListener("click", async () => {
      await api("/organization/set-active", { organizationId: company.id });
      follow(await api("/oauth2/continue", { postLogin: true }), "Start again from your app.");
    });
    document.getElementById("list").append(button);
  }
})();`,
  },
  "/consent": {
    title: "Allow this app?",
    body: `<p><strong id="app">An app</strong> wants to:</p><ul id="scopes"></ul>
<p>It will be sent back to <strong id="target"></strong></p>
<button id="allow">Allow</button> <button id="deny">Deny</button>`,
    script: `
const WORDS = {
  "notes:read": "Read your notes",
  "notes:write": "Create and delete your notes",
  "members:read": "See who is in your company",
  "offline_access": "Stay connected without asking you to sign in again",
};
for (const scope of (params.get("scope") || "").split(" ").filter(Boolean)) {
  const item = document.createElement("li");
  item.textContent = WORDS[scope] || scope;
  document.getElementById("scopes").append(item);
}
try {
  document.getElementById("target").textContent = new URL(params.get("redirect_uri")).host;
} catch {}
api("/oauth2/public-client?client_id=" + encodeURIComponent(params.get("client_id"))).then((client) => {
  if (client && client.client_name) document.getElementById("app").textContent = client.client_name;
});
for (const [id, accept] of [["allow", true], ["deny", false]]) {
  document.getElementById(id).addEventListener("click", async () => {
    follow(await api("/oauth2/consent", { accept }), "Start again from your app.");
  });
}`,
  },
};

export function renderPage(pathname: string): Response | undefined {
  const page = Object.hasOwn(PAGES, pathname) ? PAGES[pathname] : undefined;
  if (!page) return undefined;

  const nonce = crypto.randomUUID();
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title}</title>
<style nonce="${nonce}">
body { font: 16px/1.5 system-ui, sans-serif; max-width: 22rem; margin: 3rem auto; padding: 0 1rem; }
label { display: block; margin-bottom: .75rem; }
input { display: block; width: 100%; box-sizing: border-box; padding: .4rem; font: inherit; }
button { padding: .5rem 1rem; margin: .25rem 0; font: inherit; }
#message { color: #a00; }
</style>
<h1>${page.title}</h1>
${page.body}
<p id="message" role="alert"></p>
<script nonce="${nonce}">${SHARED}${page.script}</script>
</html>`;

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Only our own script and style run, and no other site can frame the page.
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}

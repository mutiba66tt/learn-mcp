import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { createMetadataFetch, isAllowedMetadataUrl } from "./client-metadata.ts";

// The token claim that says which company the user chose when they connected.
export const ORG_CLAIM = "https://stockroom.example/org";

const FIRST_SCOPES = ["notes:read", "notes:write"];
// offline_access lets an app renew its token without a new sign-in.
const ALL_SCOPES = [...FIRST_SCOPES, "members:read", "offline_access"];

type Settings = {
  database: BetterAuthOptions["database"];
  baseURL: string;
  secret: string | undefined;
};

// A function, so the Worker can pass D1 and the schema tool can pass a database
// in memory. This file must not import "cloudflare:workers".
export function createAuth({ database, baseURL, secret }: Settings) {
  async function companiesOf(userId: string): Promise<string[]> {
    const { adapter } = await auth.$context;
    const rows = await adapter.findMany<{ organizationId: string }>({
      model: "member",
      where: [{ field: "userId", value: userId }],
    });
    return rows.map((row) => row.organizationId);
  }

  // The company in the session, but only while the user still belongs to it.
  async function chosenCompany(userId: string, active: unknown): Promise<string | undefined> {
    const companies = await companiesOf(userId);
    if (typeof active === "string" && companies.includes(active)) return active;
    return companies.length === 1 ? companies[0] : undefined;
  }

  const auth = betterAuth({
    database,
    baseURL,
    secret,
    // Anyone may sign up. No email is sent, so nobody proves their address.
    emailAndPassword: { enabled: true },
    // Counted in the database, because a Worker's memory does not last.
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-up/email": { window: 60, max: 5 }, "/sign-in/email": { window: 60, max: 10 } },
    },
    // Cloudflare sets this header itself, so a caller cannot fake their address.
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    // The session token endpoint of jwt() is not the OAuth token endpoint.
    disabledPaths: ["/token"],
    databaseHooks: {
      session: {
        create: {
          // Runs at every sign-in. A user without a company gets a personal one.
          before: async (session) => {
            let companies = await companiesOf(session.userId);
            if (companies.length === 0) {
              // The slug is unique, so two sign-ins at once cannot make two.
              const created = await auth.api.createOrganization({
                body: { name: "Personal company", slug: `personal-${session.userId}`, userId: session.userId },
              });
              companies = [created.id];
            }
            // With several companies the user picks one on the next page.
            const activeOrganizationId = companies.length === 1 ? companies[0] : null;
            return { data: { ...session, activeOrganizationId } };
          },
        },
      },
    },
    plugins: [
      // Companies, members and roles. The creator of a company is its admin.
      // Users cannot create more companies through the web.
      organization({ creatorRole: "admin", allowUserToCreateOrganization: false }),
      // Signs access tokens, so a changed token is detected.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/sign-in",
        consentPage: "/consent",
        signup: { page: "/sign-up" },
        // Tokens are made for this address only.
        resource: `${baseURL}/mcp`,
        scopes: ALL_SCOPES,
        // DCR, the older way, kept as a fallback. Anyone can register an app,
        // but it gets nothing until a person signs in and approves it.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // Lets a desktop app that listens on http://localhost register too.
        clientRegistrationDefaultApplicationType: "infer",
        clientRegistrationDefaultScopes: FIRST_SCOPES,
        clientRegistrationAllowedScopes: ALL_SCOPES,
        postLogin: {
          page: "/select-company",
          shouldRedirect: async ({ user, session, isContinuation }) => {
            const companies = await companiesOf(user.id);
            if (companies.length <= 1) return false;
            // The app sends isContinuation, so also check that a choice exists.
            const chosen = session.activeOrganizationId;
            return !(isContinuation && typeof chosen === "string" && companies.includes(chosen));
          },
          // Stored with the consent, then copied into the token below.
          consentReferenceId: async ({ user, session }) => {
            const company = await chosenCompany(user.id, session.activeOrganizationId);
            if (!company) throw new Error("No company was chosen");
            return company;
          },
        },
        customAccessTokenClaims: ({ user, referenceId }) => {
          if (user && !referenceId) throw new Error("A user's token needs a company");
          return referenceId ? { [ORG_CLAIM]: referenceId } : {};
        },
      }),
      // Client ID Metadata Documents: the app's ID is a web address.
      cimd({
        metadataProfile: "mcp-2026-07-28",
        fetchClientMetadataResource: createMetadataFetch(),
        isMetadataDocumentUrlAllowed: isAllowedMetadataUrl,
      }),
    ],
  });

  return auth;
}

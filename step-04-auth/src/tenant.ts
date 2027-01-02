// The only place that decides who is calling. The user and the company come from
// a token that has already been verified, never from a tool's input.
import { ORG_CLAIM } from "./auth.ts";

export type Caller = {
  userId: string;
  orgId: string;
  role: "admin" | "member";
  /** What the app was allowed to do, which is not the same as the role. */
  scopes: string[];
};

// Asks the database on every request, so a removal or a demotion counts at once.
// Returns null when the user is no longer in the company the token names.
export async function resolveCaller(db: D1Database, claims: Record<string, unknown>): Promise<Caller | null> {
  const userId = claims.sub;
  const orgId = claims[ORG_CLAIM];
  if (typeof userId !== "string" || typeof orgId !== "string") return null;

  const row = await db
    .prepare("select role from member where userId = ? and organizationId = ?")
    .bind(userId, orgId)
    .first<{ role: string }>();
  if (!row) return null;

  // Better Auth can store several roles as "a,b". "owner" has an admin's rights.
  const roles = row.role.split(",");
  const role = roles.includes("admin") || roles.includes("owner") ? "admin" : "member";
  const scopes = typeof claims.scope === "string" ? claims.scope.split(" ") : [];
  return { userId, orgId, role, scopes };
}

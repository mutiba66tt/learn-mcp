// Used only to generate the tables: the schema tool cannot reach D1, so it gets
// an empty database in memory. The Worker never imports this file.
import { DatabaseSync } from "node:sqlite";
import { createAuth } from "./auth.ts";

export const auth = createAuth({
  database: new DatabaseSync(":memory:"),
  baseURL: "http://localhost:5173",
  secret: "only-for-generating-tables-0123456789abcdef",
});

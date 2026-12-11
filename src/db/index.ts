import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env.ts";
import * as schema from "./schema/index.ts";

export const pool = new Pool({
  connectionString: env.databaseUrl,
  application_name: "belpatri-backend",
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  options: "-c statement_timeout=10000",
});

pool.on("error", (err) => {
  console.error("[pg] idle client error", err);
});

export const db = drizzle({ client: pool, schema });

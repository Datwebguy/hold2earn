import "server-only";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const dbReady = Boolean(url);
export const sql = url ? neon(url) : null;

let schema: Promise<unknown> | null = null;
export function ensureSchema() {
  if (!sql) throw new Error("no database");
  schema ??= sql`CREATE TABLE IF NOT EXISTS revenue_views (
    wallet text NOT NULL,
    symbol text NOT NULL,
    quarter_end date NOT NULL,
    side text NOT NULL CHECK (side IN ('long','short')),
    consensus numeric NOT NULL,
    report_date date NOT NULL,
    saved_at timestamptz NOT NULL DEFAULT now(),
    actual numeric,
    result text CHECK (result IN ('correct','wrong')),
    settled_at timestamptz,
    PRIMARY KEY (wallet, symbol, quarter_end)
  )`;
  return schema;
}

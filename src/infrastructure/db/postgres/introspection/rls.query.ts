import type { Rls } from "../../../../domain/index.ts";
import { pool } from "../pool.ts";

export async function getRls(schema: string, dbId: string): Promise<Rls[]> {
  const result = await pool.query<Rls>(dbId, getRlsQuery(), [schema]);

  return result.rows.map((row) => ({
    schemaname: row.schemaname,
    tablename: row.tablename,
    policyname: row.policyname,
    cmd: row.cmd,
    roles: row.roles,
    qual: row.qual,
    with_check: row.with_check,
    permissive: row.permissive
  }));
}

export function getRlsQuery(): string {
  return `
    SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check, permissive
    FROM pg_catalog.pg_policies 
    WHERE schemaname = $1;
  `;
}

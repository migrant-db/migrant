import type { Trigger } from "../../../../domain/index.ts";
import { pool } from "../pool.ts";


export async function getTriggers(schema: string, dbId: string): Promise<Trigger[]> {
  const result = await pool.query(dbId, getTriggersQuery(), [schema]);

  return result.rows.map((row: any) => ({
    schemaName: schema,
    name: row.trigger_name,
    table: row.table_name,
    events: row.events ?? [],
    timing: row.action_timing,
    functionName: row.function_name,
    enabled: row.enabled,
    definition: row.definition,
  }));
}

export function getTriggersQuery(): string {
  return `
    SELECT
      t.tgname AS trigger_name,
      c.relname AS table_name,
      array_remove(ARRAY[
        CASE WHEN t.tgtype & 8 <> 0 THEN 'DELETE' END,
        CASE WHEN t.tgtype & 4 <> 0 THEN 'INSERT' END,
        CASE WHEN t.tgtype & 32 <> 0 THEN 'TRUNCATE' END,
        CASE WHEN t.tgtype & 16 <> 0 THEN 'UPDATE' END
      ], NULL) AS events,
      CASE
        WHEN t.tgtype & 2 <> 0 THEN 'BEFORE'
        WHEN t.tgtype & 64 <> 0 THEN 'INSTEAD OF'
        ELSE 'AFTER'
      END AS action_timing,
      p.proname AS function_name,
      t.tgenabled <> 'D' AS enabled,
      pg_get_triggerdef(t.oid) AS definition
    FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
    WHERE n.nspname = $1
      AND NOT t.tgisinternal
    ORDER BY t.tgname, c.relname
  `;
}

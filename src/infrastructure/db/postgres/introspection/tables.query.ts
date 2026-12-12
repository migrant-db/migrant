import type { Table } from "../../../../domain/index.ts";
import { pool } from "../pool.ts";

export async function getTables(schema: string, dbId: string): Promise<Record<string, Table>> {
  const columnsResult = await pool.query(
    dbId,
    getColumnsQuery(),
    [schema]
  );
  const fkResult = await pool.query(
    dbId,
    getFksQuery(),
    [schema]
  );
  const indexResult = await pool.query(
    dbId,
    getIdxsQuery(),
    [schema]
  );
  const pksResult = await pool.query(
    dbId,
    getPrimaryKeysQuery(),
    [schema]
  );
  const uniqueConstraintsResult = await pool.query(
    dbId,
    getUniqueConstraintsQuery(),
    [schema]
  );
  const checkConstraintsResult = await pool.query(
    dbId,
    getCheckConstraintsQuery(),
    [schema]
  );

  const tables: Record<string, Table> = {}

  for (const row of columnsResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (!tables[key]) {
      tables[key] = {
        schemaName: schema,
        name: row.table_name,
        columns: [],
        foreignKeys: [],
        indexes: [],
        checkConstraints: [],
        uniqueConstraints: [],
        primaryKey: null,
        rowSecurity: { enabled: row.rls_enabled, forced: row.rls_forced },
      }
    }
    tables[key].columns.push({
      name: row.column_name,
      type: row.data_type,
      nullable: row.is_nullable === 'YES',
      default: row.column_default,
      position: row.ordinal_position,
    });
  }

  for (const row of fkResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (tables[key]) {
      tables[key].foreignKeys.push({
        name: row.foreign_key_name,
        columns: row.columns,
        referencesTable: row.references_table,
        referencesColumns: row.references_columns,
        onDelete: row.delete_rule,
        onUpdate: row.update_rule,
      });
    }
  }

  for (const row of indexResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (tables[key]) {
      tables[key].indexes.push({
        name: row.index_name,
        columns: row.columns,
        unique: row.is_unique,
        method: row.method,
        definition: row.definition,
      });
    }
  }

  for (const row of pksResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (tables[key]) {
      tables[key].primaryKey = {
        name: row.constraint_name,
        columns: row.columns,
      };
    }
  }

  for (const row of checkConstraintsResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (tables[key]) {
      tables[key].checkConstraints.push({
        name: row.constraint_name,
        expression: row.expression,
      });
    }
  }

  for (const row of uniqueConstraintsResult.rows) {
    const key = `${schema}.${row.table_name}`;
    if (tables[key]) {
      tables[key].uniqueConstraints.push({
        name: row.constraint_name,
        columns: row.columns,
      });
    }
  }

  return tables;
}

export function getColumnsQuery(): string {
  return `
    SELECT
      c.relname AS table_name,
      a.attname AS column_name,
      pg_catalog.format_type(a.atttypid, a.atttypmod) AS data_type,
      CASE WHEN a.attnotnull OR ty.typnotnull THEN 'NO' ELSE 'YES' END AS is_nullable,
      CASE WHEN a.attgenerated = '' THEN pg_catalog.pg_get_expr(d.adbin, d.adrelid) END AS column_default,
      a.attnum AS ordinal_position,
      c.relrowsecurity AS rls_enabled,
      c.relforcerowsecurity AS rls_forced
    FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_catalog.pg_type ty ON ty.oid = a.atttypid
    LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE n.nspname = $1
      AND c.relkind IN ('r', 'p')
      AND a.attnum > 0
      AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum
  `;
}

export function getFksQuery(): string {
  const action = (column: string) => `
    CASE ${column}
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
      WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT'
    END`;
  const columnsOf = (table: string, key: string) => `
    (SELECT json_agg(a.attname ORDER BY k.n)
     FROM unnest(${key}) WITH ORDINALITY AS k(attnum, n)
     JOIN pg_catalog.pg_attribute a ON a.attrelid = ${table} AND a.attnum = k.attnum)`;
  return `
    SELECT
      c.conname AS foreign_key_name,
      cls.relname AS table_name,
      ${columnsOf("c.conrelid", "c.conkey")} AS columns,
      CASE WHEN rn.nspname = n.nspname THEN ref.relname ELSE rn.nspname || '.' || ref.relname END AS references_table,
      ${columnsOf("c.confrelid", "c.confkey")} AS references_columns,
      ${action("c.confdeltype")} AS delete_rule,
      ${action("c.confupdtype")} AS update_rule
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class cls ON cls.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = cls.relnamespace
    JOIN pg_catalog.pg_class ref ON ref.oid = c.confrelid
    JOIN pg_catalog.pg_namespace rn ON rn.oid = ref.relnamespace
    WHERE c.contype = 'f'
      AND c.conparentid = 0 -- skip the copies Postgres makes on partitions
      AND n.nspname = $1
    ORDER BY cls.relname, c.conname
  `;
}

export function getIdxsQuery(): string {
  return `
    SELECT
      t.relname AS table_name,
      i.relname AS index_name,
      ix.indisunique AS is_unique,
      am.amname AS method,
      pg_get_indexdef(ix.indexrelid) AS definition,
      json_agg(a.attname ORDER BY k.n) AS columns
    FROM pg_class t
    JOIN pg_index ix
      ON t.oid = ix.indrelid
    JOIN pg_class i
      ON i.oid = ix.indexrelid
    JOIN pg_namespace n
      ON t.relnamespace = n.oid
    JOIN pg_am am
      ON i.relam = am.oid
    JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, n)
      ON true
    JOIN pg_attribute a
      ON a.attrelid = t.oid
      AND a.attnum = k.attnum
    WHERE n.nspname = $1
      AND t.relkind = 'r'
    GROUP BY
      t.relname,
      i.relname,
      ix.indisunique,
      am.amname,
      ix.indexrelid
  `;
}

export function getPrimaryKeysQuery(): string {
  return `
    SELECT
      c.conname AS constraint_name,
      cls.relname AS table_name,
      json_agg(
        att.attname
        ORDER BY array_position(c.conkey, att.attnum)
      ) AS columns
    FROM pg_constraint c
    JOIN pg_class cls
      ON cls.oid = c.conrelid
    JOIN pg_namespace n
      ON n.oid = cls.relnamespace
    JOIN pg_attribute att
      ON att.attrelid = cls.oid
      AND att.attnum = ANY(c.conkey)
    WHERE c.contype = 'p'
      AND n.nspname = $1
    GROUP BY
      c.conname,
      cls.relname
  `;
}

export function getUniqueConstraintsQuery(): string {
  return `
    SELECT
      c.conname AS constraint_name,
      cls.relname AS table_name,
      json_agg(
        att.attname
        ORDER BY array_position(c.conkey, att.attnum)
      ) AS columns
    FROM pg_constraint c
    JOIN pg_class cls
      ON cls.oid = c.conrelid
    JOIN pg_namespace n
      ON n.oid = cls.relnamespace
    JOIN pg_attribute att
      ON att.attrelid = cls.oid
      AND att.attnum = ANY(c.conkey)
    WHERE c.contype = 'u'
      AND n.nspname = $1
    GROUP BY
      c.conname,
      cls.relname
  `;
}

export function getCheckConstraintsQuery(): string {
  return `
    SELECT
      c.conname AS constraint_name,
      cls.relname AS table_name,
      pg_get_constraintdef(c.oid) AS expression
    FROM pg_constraint c
    JOIN pg_class cls
      ON cls.oid = c.conrelid
    JOIN pg_namespace n
      ON n.oid = cls.relnamespace
    WHERE c.contype = 'c'
      AND n.nspname = $1
  `;
}
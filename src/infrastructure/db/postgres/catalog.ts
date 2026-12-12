import type { DatabaseGraph, SchemaGraph } from "../../../domain/index.ts";
import { TtlCache } from "../../../utils/cache.ts";
import { getEnums } from "./introspection/enums.query.ts";
import { getExtensions } from "./introspection/extensions.query.ts";
import { getFunctions } from "./introspection/functions.query.ts";
import { getRls } from "./introspection/rls.query.ts";
import { getSchemas } from "./introspection/schemas.query.ts";
import { getSequences } from "./introspection/sequences.query.ts";
import { getTables } from "./introspection/tables.query.ts";
import { getTriggers } from "./introspection/triggers.query.ts";
import { getViews } from "./introspection/views.query.ts";

const cache = new TtlCache<string, Promise<DatabaseGraph>>(30_000);

export function getCatalog(dbId: string): Promise<DatabaseGraph> {
  const cached = cache.get(dbId);
  if (cached) return cached;

  const catalog = readCatalog(dbId);
  cache.set(dbId, catalog);
  catalog.catch(() => cache.invalidate(dbId));
  return catalog;
}

async function readCatalog(dbId: string): Promise<DatabaseGraph> {
  const names = await getSchemas(dbId);
  const [schemas, extensions] = await Promise.all([
    Promise.all(names.map((schema) => readSchema(schema, dbId))),
    getExtensions(dbId),
  ]);
  return { schemas, extensions, generatedAt: new Date().toISOString() };
}

async function readSchema(schema: string, dbId: string): Promise<SchemaGraph> {
  const [tables, views, triggers, functions, enums, sequences, rls] = await Promise.all([
    getTables(schema, dbId),
    getViews(schema, dbId),
    getTriggers(schema, dbId),
    getFunctions(schema, dbId),
    getEnums(schema, dbId),
    getSequences(schema, dbId),
    getRls(schema, dbId),
  ]);
  return { schema, tables, views, triggers, functions, enums, sequences, rls, generatedAt: new Date().toISOString() };
}

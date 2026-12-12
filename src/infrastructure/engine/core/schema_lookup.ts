import type { DatabaseGraph, SchemaGraph } from "../../../domain/index.ts";

export const MAX_SEARCH_MATCHES = 60;

export interface SchemaMatch {
  kind: "table" | "column" | "view" | "function" | "enum" | "policy" | "trigger" | "index";
  name: string;
  detail?: string;
}

/** Names only, so that a large database still fits in the model's context. */
export function overview(catalog: DatabaseGraph) {
  return {
    schemas: catalog.schemas.map((s) => ({
      schema: s.schema,
      tables: Object.values(s.tables).map((t) => t.name),
      views: Object.values(s.views).map((v) => v.name),
      functions: [...new Set(s.functions.map((f) => f.name))],
      enums: s.enums.map((e) => e.name),
      sequences: s.sequences.map((q) => q.name),
    })),
    extensions: catalog.extensions.map((e) => `${e.name} ${e.version}`),
  };
}

/** Full detail for objects named as "name" or "schema.name". */
export function describe(catalog: DatabaseGraph, names: string[]) {
  const objects: object[] = [];
  const notFound: string[] = [];

  for (const requested of names) {
    const wanted = requested.toLowerCase();
    const found = catalog.schemas.flatMap((schema) => describeIn(schema, wanted));
    if (found.length === 0) notFound.push(requested);
    objects.push(...found);
  }

  return { objects, notFound };
}

function describeIn(s: SchemaGraph, wanted: string): object[] {
  const matches = (name: string) =>
    name.toLowerCase() === wanted || `${s.schema}.${name}`.toLowerCase() === wanted;

  return [
    ...Object.values(s.tables).filter((t) => matches(t.name)).map((t) => ({
      kind: "table",
      ...t,
      policies: s.rls.filter((p) => p.tablename === t.name),
      triggers: s.triggers.filter((tr) => tr.table === t.name),
    })),
    ...Object.values(s.views).filter((v) => matches(v.name)).map((v) => ({ kind: "view", ...v })),
    ...s.functions.filter((f) => matches(f.name)).map((f) => ({ kind: "function", ...f })),
    ...s.enums.filter((e) => matches(e.name)).map((e) => ({ kind: "enum", ...e })),
    ...s.sequences.filter((q) => matches(q.name)).map((q) => ({ kind: "sequence", ...q })),
  ];
}

/** Case-insensitive substring search; an object matches if any term does. */
export function search(catalog: DatabaseGraph, terms: string[]) {
  const needles = terms.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const matches: SchemaMatch[] = [];
  const has = (...texts: (string | null | undefined)[]) =>
    texts.some((text) => text && needles.some((n) => text.toLowerCase().includes(n)));

  for (const s of catalog.schemas) {
    for (const table of Object.values(s.tables)) {
      const name = `${s.schema}.${table.name}`;
      if (has(table.name)) matches.push({ kind: "table", name });
      for (const column of table.columns) {
        if (has(column.name, column.type)) {
          matches.push({ kind: "column", name: `${name}.${column.name}`, detail: column.type });
        }
      }
      for (const index of table.indexes) {
        if (has(index.name)) matches.push({ kind: "index", name: `${name}.${index.name}`, detail: index.definition });
      }
    }
    for (const view of Object.values(s.views)) {
      if (has(view.name, view.definition)) matches.push({ kind: "view", name: `${s.schema}.${view.name}` });
    }
    for (const fn of s.functions) {
      if (has(fn.name, fn.body)) matches.push({ kind: "function", name: `${s.schema}.${fn.name}` });
    }
    for (const item of s.enums) {
      if (has(item.name, ...item.values)) {
        matches.push({ kind: "enum", name: `${s.schema}.${item.name}`, detail: item.values.join(", ") });
      }
    }
    for (const policy of s.rls) {
      if (has(policy.policyname, policy.qual, policy.with_check)) {
        matches.push({ kind: "policy", name: policy.policyname, detail: `on ${s.schema}.${policy.tablename}` });
      }
    }
    for (const trigger of s.triggers) {
      if (has(trigger.name, trigger.functionName)) {
        matches.push({ kind: "trigger", name: trigger.name, detail: `on ${s.schema}.${trigger.table}` });
      }
    }
  }

  return {
    matches: matches.slice(0, MAX_SEARCH_MATCHES),
    totalMatches: matches.length,
  };
}

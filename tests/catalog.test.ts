import { afterAll, beforeAll, describe as group, expect, test } from "bun:test";
import { Pool } from "pg";
import { getCatalog } from "../src/infrastructure/db/postgres/catalog.ts";
import { pool } from "../src/infrastructure/db/postgres/pool.ts";
import { describe, overview, search } from "../src/infrastructure/engine/core/schema_lookup.ts";

// Runs only against the fixture database (tests/fixtures/acme).
const url = process.env.TEST_DATABASE_URL;

group.skipIf(!url)("catalog", () => {
  const dbId = "catalog-test";

  beforeAll(() => {
    pool.pools[dbId] = new Pool({ connectionString: url });
  });
  afterAll(async () => {
    await pool.pools[dbId]!.end();
    delete pool.pools[dbId];
  });

  test("overview lists names only", async () => {
    const result = overview(await getCatalog(dbId));
    expect(result.schemas.length).toBeGreaterThan(1);
    expect(JSON.stringify(result)).not.toContain("is_nullable");
    expect(result.schemas.flatMap((s) => s.tables)).toContain("users");
  });

  test("describe gives columns, row security and policy kind", async () => {
    const catalog = await getCatalog(dbId);
    const tables = catalog.schemas.flatMap((s) => Object.values(s.tables).map((t) => ({ ...t, rls: s.rls })));
    const secured = tables.find((t) => t.rowSecurity.enabled)!;

    const { objects, notFound } = describe(catalog, [`${secured.schemaName}.${secured.name}`, "no_such_thing"]);

    expect(notFound).toEqual(["no_such_thing"]);
    expect(objects[0]).toMatchObject({ kind: "table", rowSecurity: { enabled: true } });
    const policies = catalog.schemas.flatMap((s) => s.rls);
    expect(policies.length).toBeGreaterThan(0);
    expect(policies.every((p) => p.permissive === "PERMISSIVE" || p.permissive === "RESTRICTIVE")).toBe(true);
  });

  test("search matches any term across kinds", async () => {
    const result = search(await getCatalog(dbId), ["USER", "current_setting"]);
    const kinds = new Set(result.matches.map((m) => m.kind));
    expect(kinds).toContain("table");
    expect(kinds).toContain("column");
    expect(search(await getCatalog(dbId), ["zzz_nothing"]).totalMatches).toBe(0);
  });
});

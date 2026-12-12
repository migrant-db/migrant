import { afterAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { errorForModel, MAX_RESULT_ROWS, runReadOnlyQuery } from "../src/infrastructure/db/postgres/read_only.ts";

test("error text that could hold row values is not passed on", () => {
    const leaky = { code: "22P02", message: 'invalid input syntax for type integer: "Jane Doe"' };
    expect(errorForModel(leaky)).not.toContain("Jane");
    const raised = { code: "42501", routine: "exec_stmt_raise", message: "Jane Doe is not allowed" };
    expect(errorForModel(raised)).not.toContain("Jane");
    expect(errorForModel({ code: "42703", message: 'column "nope" does not exist' })).toContain("nope");
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("runReadOnlyQuery", () => {
    const pool = new Pool({ connectionString: url });
    afterAll(() => pool.end());
    const code = (sql: string, timeoutMs?: number) =>
        runReadOnlyQuery(pool, sql, timeoutMs).then(() => "ran", (error) => error.code as string);

    test("returns rows, keeping duplicate column names, and caps them", async () => {
        const result = await runReadOnlyQuery(pool, "SELECT g AS n, g AS n FROM generate_series(1, 500) g;");
        expect(result.columns).toEqual(["n", "n"]);
        expect(result.rows.length).toBe(MAX_RESULT_ROWS);
        expect(result.moreRows).toBe(true);
    });

    test("cannot write", async () => {
        expect(await code("CREATE TABLE migrant_should_not_exist (x int)")).toBe("42601");
        expect(await code("WITH d AS (DELETE FROM pg_catalog.pg_description RETURNING 1) SELECT * FROM d")).not.toBe("ran");
        expect(await code("SELECT lo_create(0)")).toBe("25006");
    });

    test("cannot run a second statement", async () => {
        expect(await code("SELECT 1; COMMIT; CREATE TABLE migrant_should_not_exist (x int)")).toBe("42601");
        const check = await pool.query("SELECT to_regclass('migrant_should_not_exist') AS t");
        expect(check.rows[0].t).toBeNull();
    });

    test("cannot switch itself to read-write", async () => {
        expect(await code("SELECT set_config('transaction_read_only', 'off', true)")).toBe("25001");
    });

    test("is stopped when it runs too long", async () => {
        expect(await code("SELECT pg_sleep(5)", 200)).toBe("57014");
    });
});

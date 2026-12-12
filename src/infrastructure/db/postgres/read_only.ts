import type { Pool, QueryArrayConfig, QueryConfig } from "pg";

export const MAX_RESULT_ROWS = 100;
const STATEMENT_TIMEOUT_MS = 15_000;

export interface ReadOnlyResult {
    columns: string[];
    rows: unknown[][];
    moreRows: boolean;
}

export async function runReadOnlyQuery(
    pool: Pool,
    sql: string,
    timeoutMs: number = STATEMENT_TIMEOUT_MS,
): Promise<ReadOnlyResult> {
    const client = await pool.connect();
    try {
        await client.query("BEGIN TRANSACTION READ ONLY");
        await client.query(`SET LOCAL statement_timeout = ${Math.floor(timeoutMs)}`);
        await client.query({
            text: `DECLARE migrant_result NO SCROLL CURSOR FOR ${sql}`,
            queryMode: "extended",
        } as QueryConfig);

        const config: QueryArrayConfig = { text: `FETCH ${MAX_RESULT_ROWS + 1} FROM migrant_result`, rowMode: "array" };
        const result = await client.query(config);

        return {
            columns: result.fields.map((field) => field.name),
            rows: result.rows.slice(0, MAX_RESULT_ROWS),
            moreRows: result.rows.length > MAX_RESULT_ROWS,
        };
    } finally {
        await client.query("ROLLBACK").catch(() => { });
        client.release(true);
    }
}

/**
 * Error codes whose message only names things from the query or the schema.
 * Other messages can quote row values (e.g. 'invalid input syntax: "Jane Doe"').
 */
const SCHEMA_ONLY_ERRORS = new Set([
    "42601", // syntax error
    "42703", // undefined column
    "42P01", // undefined table
    "42883", // undefined function or operator
    "42702", // ambiguous column
    "42803", // grouping error
    "42804", // datatype mismatch
    "42501", // insufficient privilege
]);

export function errorForModel(error: unknown): string {
    const { code, routine, message } = (error ?? {}) as { code?: string; routine?: string; message?: string };
    if (code && SCHEMA_ONLY_ERRORS.has(code) && routine !== "exec_stmt_raise" && message) {
        return `${code}: ${message}`;
    }
    if (code === "25006") return "25006: the query tried to write, but only reading is allowed.";
    if (code === "57014") return "57014: the query was cancelled because it ran too long.";
    return `The query failed${code ? ` with SQLSTATE ${code}` : ""}. The details were shown to the user only.`;
}

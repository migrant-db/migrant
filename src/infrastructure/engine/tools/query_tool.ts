import { tool } from "ai";
import z from "zod";
import { appContext } from "../../../domain/app_context.ts";
import { pool } from "../../db/index.ts";
import { errorForModel, MAX_RESULT_ROWS, runReadOnlyQuery } from "../../db/postgres/read_only.ts";

let queue: Promise<unknown> = Promise.resolve();

export const executeQueryTool = tool({
    description: `Run one read-only SELECT (or WITH) query against a connected database.
    The application shows the SQL to the user and asks for approval, so call this directly without asking in chat first.
    The rows are displayed to the user on screen. They are NOT returned to you: you only get column names and the row count.`,
    inputSchema: z.object({
        sql: z.string().describe("A single SELECT or WITH query"),
        dbId: z.string().describe("Database ID to run the query against"),
    }),
    execute: ({ sql, dbId }) => {
        const run = queue.then(() => confirmAndRun(sql.trim(), dbId));
        queue = run.catch(() => { });
        return run;
    },
});

async function confirmAndRun(sql: string, dbId: string) {
    const ctx = appContext.commandCtx;
    const database = appContext.workspace.getDb(dbId);
    if (!database) return { status: "error", error: `Database ${dbId} is not connected.` };
    if (!ctx?.confirmQuery || !ctx.output) {
        return { status: "unavailable", error: "Queries need the interactive app." };
    }

    try {
        const role = await pool.query(dbId, "SELECT current_setting('is_superuser') AS superuser");
        const approved = await ctx.confirmQuery({
            sql,
            database: database.name,
            superuser: role.rows[0]?.superuser === "on",
        });
        if (!approved) {
            return { status: "declined", message: "The user declined to run this query. Do not retry unless asked." };
        }

        const result = await runReadOnlyQuery(pool.getPool(dbId)!, sql);

        ctx.output({ type: "result", database: database.name, ...result });

        return {
            status: "success",
            columns: result.columns,
            rowCount: result.moreRows ? `more than ${MAX_RESULT_ROWS}` : result.rows.length,
            note: "The rows are on the user's screen. You cannot see them, so never state or guess any value.",
        };
    } catch (error) {
        ctx.error(`Query failed: ${(error as Error).message}`);
        return { status: "error", error: errorForModel(error) };
    }
}

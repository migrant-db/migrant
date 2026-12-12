import { tool } from "ai";
import z from "zod";
import { appContext, type DatabaseCollection } from "../../../domain/index.ts";
import { getCatalog } from "../../db/postgres/catalog.ts";
import { describe, overview, search } from "../core/schema_lookup.ts";

function findDatabase(dbId: string): DatabaseCollection {
    const database = appContext.workspace.getDb(dbId);
    if (!database) throw new Error(`Database with id ${dbId} not found.`);
    return database;
}

export const getAvailableDatabaseTool = tool({
    description: `Get list of connected databases. Use this first to get the database IDs (dbId) required by other tools.
    IMPORTANT: The returned 'id' and 'name' are internal Migrant system identifiers. Do NOT use them as actual PostgreSQL database names or schema prefixes in SQL queries.`,
    inputSchema: z.object({}),
    execute: () => {
        return appContext.workspace.databases.map(db => ({
            id: db.id,
            name: db.name,
            type: db.type,
        }));
    }
});

export const getSchemaOverviewTool = tool({
    description: `List what a database contains: every schema with the names of its tables, views, functions, enums and sequences, plus installed extensions.
    Names only. Use describeObjectsTool for details.`,
    inputSchema: z.object({ dbId: z.string() }),
    execute: async ({ dbId }) => {
        findDatabase(dbId);
        return overview(await getCatalog(dbId));
    }
});

export const describeObjectsTool = tool({
    description: `Full details of named tables, views, functions, enums or sequences.
    Tables include columns, keys, constraints, indexes, whether row level security is enabled and forced, its policies, and triggers.`,
    inputSchema: z.object({
        dbId: z.string(),
        names: z.array(z.string()).min(1).max(20).describe("Object names, as 'name' or 'schema.name'"),
    }),
    execute: async ({ dbId, names }) => {
        findDatabase(dbId);
        return describe(await getCatalog(dbId), names);
    }
});

export const searchSchemaTool = tool({
    description: `Find tables, columns, views, functions, enums, policies, triggers and indexes by text, when you do not know the exact name.
    Matching is literal, not by meaning, so pass several likely terms and word stems (e.g. ["user", "account", "member"]).`,
    inputSchema: z.object({
        terms: z.array(z.string()).min(1).max(10),
        dbId: z.string().optional().describe("Omit to search every connected database"),
    }),
    execute: async ({ terms, dbId }) => {
        const databases = dbId ? [findDatabase(dbId)] : appContext.workspace.databases;
        return Promise.all(databases.map(async (db) => ({
            database: db.name,
            dbId: db.id,
            ...search(await getCatalog(db.id), terms),
        })));
    }
});

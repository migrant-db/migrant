import {
    describeObjectsTool,
    getAvailableDatabaseTool,
    getSchemaOverviewTool,
    searchSchemaTool
} from "./database_tools.ts";
import { executeQueryTool } from "./query_tool.ts";
import { updateSessionStateTool } from "./session_state.ts";

export const tools: Record<string, any> = {
    getAvailableDatabaseTool: getAvailableDatabaseTool,
    getSchemaOverviewTool: getSchemaOverviewTool,
    describeObjectsTool: describeObjectsTool,
    searchSchemaTool: searchSchemaTool,
    executeQueryTool: executeQueryTool,
    updateSessionStateTool: updateSessionStateTool
};

export const TOOL_STATUS: Record<string, string> = {
    getAvailableDatabaseTool: "Checking databases",
    getSchemaOverviewTool: "Reading schema",
    describeObjectsTool: "Reading definitions",
    searchSchemaTool: "Searching schema",
    executeQueryTool: "Running query",
    updateSessionStateTool: "Taking notes",
};

export function toolLine(toolName: string, input: unknown, databaseName: (dbId: string) => string | undefined): string | null {
    const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const database = typeof args.dbId === "string" ? databaseName(args.dbId) : undefined;
    const list = (value: unknown) => (Array.isArray(value) ? value.join(", ") : "");
    const line = (...parts: (string | undefined)[]) =>
        parts.filter(Boolean).join(" · ").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").slice(0, 120);

    switch (toolName) {
        case "getSchemaOverviewTool": return line("Schema overview", database);
        case "describeObjectsTool": return line("Definitions", list(args.names), database);
        case "searchSchemaTool": return line("Schema search", list(args.terms), database ?? "all databases");
        case "executeQueryTool": return line("Query", database);
        default: return null;
    }
}

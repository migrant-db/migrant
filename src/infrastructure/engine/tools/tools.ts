import {
    getAvailableDatabaseTool,
    getEnumsTool,
    getFunctionsTool,
    getSchemasTool,
    getSequencesTool,
    getTablesTool,
    getTriggersTool,
    getViewsTool,
    reIndexCompleteDatabase
} from "./database_tools.ts";
import { executeQueryTool } from "./query_tool.ts";
import { semanticSearchTool } from "./search_tool.ts";
import { updateSessionStateTool } from "./session_state.ts";

export const tools: Record<string, any> = {
    getAvailableDatabaseTool: getAvailableDatabaseTool,
    semanticSearchTool: semanticSearchTool,
    reIndexCompleteDatabase: reIndexCompleteDatabase,
    getSchemasTool: getSchemasTool,
    getTablesTool: getTablesTool,
    getViewsTool: getViewsTool,
    getTriggersTool: getTriggersTool,
    getFunctionsTool: getFunctionsTool,
    getEnumsTool: getEnumsTool,
    getSequencesTool: getSequencesTool,
    executeQueryTool: executeQueryTool,
    updateSessionStateTool: updateSessionStateTool
};

export const TOOL_STATUS: Record<string, string> = {
    getAvailableDatabaseTool: "Checking databases",
    semanticSearchTool: "Searching schema",
    reIndexCompleteDatabase: "Re-indexing database",
    getSchemasTool: "Reading schemas",
    getTablesTool: "Reading tables",
    getViewsTool: "Reading views",
    getTriggersTool: "Reading triggers",
    getFunctionsTool: "Reading functions",
    getEnumsTool: "Reading enums",
    getSequencesTool: "Reading sequences",
    executeQueryTool: "Running query",
    updateSessionStateTool: "Taking notes",
};

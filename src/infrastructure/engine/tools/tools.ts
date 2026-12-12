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

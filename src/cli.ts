#!/usr/bin/env bun
import { initAppContext } from "./domain/index.ts";
import { initializeDatabase } from "./infrastructure/db/sqlite/sqlite.client.ts";
import { fetchModels } from "./infrastructure/index.ts";
import { AuthService } from "./services/auth/auth.service.ts";

const USAGE = `Usage:
  migrant          Open Migrant
  migrant login    Log in through the browser
`;

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0) {
        await initAppContext();
        await fetchModels();
        await import("./ui/index.tsx");
        return;
    }

    if (args.length === 1 && args[0] === "login") {
        initializeDatabase();
        try {
            await new AuthService().authenticateUser();
            process.exit(0);
        } catch {
            process.exit(1);
        }
    }

    process.stderr.write(USAGE);
    process.exit(1);
}

void main();

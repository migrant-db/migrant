import { createHash } from "node:crypto";
import { appContext, type DatabaseCollection } from "../../domain/index.ts";
import { tblDatabases } from "../../infrastructure/index.ts";
import { getDbName } from "../../utils/index.ts";

export class DatabaseConnectionService {
    async registerConnection(dbUrl: string): Promise<string | null> {
        const user = await appContext.services.authService.getCurrentUser();
        if (!user?.id) return null;

        const url = new URL(dbUrl);
        const identity = `${url.username}@${url.hostname}:${url.port || "5432"}${url.pathname}`;
        const dbId = createHash("sha256").update(identity).digest("hex").slice(0, 32);

        const connectionStringKey = `database-${dbId}`;
        const existingDb = appContext.workspace.databases.find((db) => db.id === dbId);
        const payLoad: DatabaseCollection = {
            id: dbId,
            name: existingDb ? existingDb.name : getDbName(dbUrl),
            type: "postgres",
            connectionString: dbUrl,
            connectionStringKey: connectionStringKey,
            userId: user.id,
        };

        appContext.workspace.removeDbFromWorkspace(dbId);
        appContext.workspace.addDbToWorkspace(payLoad);

        tblDatabases.setLocalDb(payLoad, user.id);

        return dbId;
    }
}

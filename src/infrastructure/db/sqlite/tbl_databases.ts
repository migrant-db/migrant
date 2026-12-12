import { type DatabaseCollection, type DatabaseType } from "../../../domain/index.ts";
import { withErrorHandler } from "../../../utils/exception_handler.ts";
import { credentialStore } from "../../security/credential_store.ts";
import { sqlClient } from "./sqlite.client.ts";

class TblDatabases {
    private databasesDbSelectStmt: any;
    private databasesDbInsertStmt: any;
    private databasesDbDeleteStmt: any;
    private databasesDbSelectByIdStmt: any;

    initializeTblDatabases() {
        sqlClient.run(`
            CREATE TABLE IF NOT EXISTS tbl_databases (
              id TEXT PRIMARY KEY,
              userId TEXT,
              name TEXT,
              connectionStringKey TEXT,
              type TEXT,
              createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `);

        this.databasesDbInsertStmt = sqlClient.prepare(
            'INSERT OR REPLACE INTO tbl_databases (id, userId, name, connectionStringKey, type) VALUES (?, ?, ?, ?, ?)'
        );
        this.databasesDbSelectStmt = sqlClient.prepare(
            'SELECT * FROM tbl_databases WHERE userId = ?'
        );
        this.databasesDbDeleteStmt = sqlClient.prepare(
            'DELETE FROM tbl_databases WHERE id = ?'
        );
        this.databasesDbSelectByIdStmt = sqlClient.prepare(
            'SELECT * FROM tbl_databases WHERE id = ?'
        );
    }

    async setLocalDb(db: DatabaseCollection, userId: string): Promise<void> { 
        const existingDb = await this.getLocalDbById(db.id);
        if (existingDb) {
            this.deleteLocalWorkspaceDb(db.id);   
        }
        await credentialStore.set(
          db.connectionStringKey,
          db.connectionString
        );
        this.databasesDbInsertStmt.run(
            db.id, 
            userId, 
            db.name, 
            db.connectionStringKey,
            db.type, 
        );
    }

    async getLocalDbs(user_id: string): Promise<DatabaseCollection[]> {
        const rows = this.databasesDbSelectStmt.all(user_id) as DatabaseCollection[];
        const data = await Promise.all(
            rows.map(async (row) => {
              const value = await credentialStore.get(row.connectionStringKey);
          
              if (!value) return null;
          
              return {
                id: row.id,
                userId: row.userId,
                name: row.name,
                connectionString: value,
                connectionStringKey: row.connectionStringKey,
                type: row.type as DatabaseType,
              };
            })
        );;
        return data.filter((row) => row != null);
    }

    getLocalDbById = withErrorHandler(async (id: string): Promise<DatabaseCollection | null> => {
        const row = this.databasesDbSelectByIdStmt.get(id) as DatabaseCollection;
        if (!row) return null;
        const value = await credentialStore.get(row.connectionStringKey);
        if (!value) return null;
        return {
            id: row.id,
            userId: row.userId,
            name: row.name,
            connectionString: value,
            connectionStringKey: row.connectionStringKey,
            type: row.type as DatabaseType,
        }
    });

    getLocalDbsConnectionKeys(user_id: string): string[] {
        const rows = this.databasesDbSelectStmt.all(user_id) as DatabaseCollection[];
        return rows.map((row) => row.connectionStringKey);
    }

    deleteLocalWorkspaceDb(id: string): boolean {
        const info = this.databasesDbDeleteStmt.run(id);
        return info.changes > 0;
    }
}


export const tblDatabases = new TblDatabases();
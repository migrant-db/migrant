import { appContext, type DatabaseGraph, type KnowledgeDocument, type SchemaGraph } from "../../domain/index.ts";
import { getRls } from "../../infrastructure/db/postgres/introspection/rls.query.ts";
import { getEnums, getExtensions, getFunctions, getSchemaFingerprint, getSchemas, getSequences, getTables, getTriggers, getViews } from "../../infrastructure/index.ts";
import { databaseToKnowledgeDocuments } from "../index.ts";

export async function startScan(dbId: string): Promise<boolean> {
  try {
    const startedAt = Date.now();    
    const ctx = appContext.commandCtx!;

    const schemaGraphs: SchemaGraph[] = [];
    const schemas = await getSchemas(dbId);
    if (ctx.success) {
      ctx.success(`✓ ${schemas.length} Schemas Scanned Successfully!`);
    } else {
      ctx.busy(`${schemas.length} Schemas Scanned Successfully!`);
    }
    
    setTimeout(() => {
      if (ctx.busy) {
        ctx.busy(`Scanning your database in more depth...`);
      } else {
        ctx.busy(`Scanning your database in more depth...`);
      }
    }, 2000);

    const graphs = await Promise.all(schemas.map((s) => parseSchema(s, dbId)));
    const validGraphs = graphs.filter((g): g is NonNullable<typeof g> => Boolean(g));
    if (validGraphs.length == 0) {
      if (ctx.error) {
        ctx.error("No valid graphs found. The database is either empty or not supported yet.");
      } else {
        ctx.error("No valid graphs found. The database is either empty or not supported yet. Visit https://migrant.sh for more information.");
      }
      return false; 
    }
    schemaGraphs.push(...validGraphs);

    const extensions = await getExtensions(dbId);
``
    const result: DatabaseGraph = {
      schemas: validGraphs,
      extensions,
      generatedAt: new Date().toISOString(),
    };

    const dbKnowledgeDocuments = databaseToKnowledgeDocuments(result);
    const success = await reindexDocuments(dbId, dbKnowledgeDocuments);

    if (!success) {
      ctx.error("Failed to reindex documents — scan results were not persisted.");
      return false;
    }

    const schemaFingerprint = await getSchemaFingerprint(dbId);

    const diff: number = (Date.now() - startedAt) / 1000;
    if (ctx.success) {
      ctx.success(`✓ Completed db scan in ${diff} seconds`);
    } else {
      ctx.busy(`Completed db scan in ${diff} seconds`);
    }

    await appContext.services.databaseConnectionService.updateDatabase(
      dbId,
      {
        schemaFingerprint,
        indexStatus: "ready",
        lastScannedAt: new Date(),
      }
    );

    return true;
  } catch (error) {
    console.error("Error scanning database:", error);
    await appContext.services.databaseConnectionService.updateDatabase(dbId, {
      indexStatus: "failed",
    });
    return false;
  }
}

async function parseSchema(schema: string, dbId: string): Promise<SchemaGraph | undefined> {
  try {
    const [tables, views, triggers, functions, enums, sequences, rls] = await Promise.all([
      getTables(schema, dbId),
      getViews(schema, dbId),
      getTriggers(schema, dbId),
      getFunctions(schema, dbId),
      getEnums(schema, dbId),
      getSequences(schema, dbId),
      getRls(schema, dbId)
    ]);

    return {
      schema,
      tables,
      views,
      triggers,
      functions,
      enums,
      sequences,
      rls,
      generatedAt: new Date().toISOString(),
    };
  } catch (e) {
    console.log("Error in schema parser", e);
  }
}

async function reindexDocuments(dbId: string, documents: KnowledgeDocument[]): Promise<boolean> {
  try { 
    const embeddings = await appContext.services.embeddingService.createEmbeddings(
      documents.map(d => d.content)
    );

    if (embeddings.length > 0) {
      const res = await appContext.services.embeddingService.reindexDocuments(dbId, embeddings, documents);
      return res;
    }
    return true;
  } catch (error) { 
    console.error("Error creating embeddings:", error);
    return false;
  }
}
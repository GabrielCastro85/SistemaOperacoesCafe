import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import { ZodError } from "zod";
import { existsSync } from "node:fs";
import { loadConfig } from "./config.js";
import { createPool, runCentralMigrations } from "./database.js";
import { registerAuthRoutes } from "./auth.js";
import { registerBootstrapRoutes } from "./bootstrap.js";
import { registerSqliteImportRoutes } from "./sqliteImport.js";
import { registerSyncRoutes } from "./sync.js";
import { registerViewerRoutes } from "./viewer.js";
import { registerCollectorRoutes } from "./collector.js";
import { listCollectorDocumentsForNfe, readCollectorDocument } from "./collectorDocuments.js";
import { registerMarketRoutes } from "./market.js";
import { registerAssistantRoutes } from "./assistant.js";
import { registerCommercialManagementRoutes } from "./commercialManagement.js";
import { registerOperationalManagementRoutes } from "./operationalManagement.js";
import { registerInvoiceManagementRoutes } from "./invoiceManagement.js";
import { registerSpreadsheetManagementRoutes } from "./spreadsheetManagement.js";
import { registerSpecialXmlRoutes } from "./specialXml.js";
import { registerConfirmationManagementRoutes } from "./confirmationManagement.js";
import { registerChargeManagementRoutes } from "./chargeManagement.js";
import { registerSettlementManagementRoutes } from "./settlementManagement.js";
import { registerAppEngineRoutes, type Engine } from "./appEngineRoutes.js";
import { createDiscountLetterService, type DiscountActor } from "./discountLetters.js";
import { createFinanceSheetModule, type FinanceSheetModule } from "./financeSheet/service.js";

const config = loadConfig();
const pool = createPool(config);
await runCentralMigrations(pool);

const app = Fastify({ logger: true, trustProxy: true, bodyLimit: 2 * 1024 * 1024 });
await app.register(helmet, { crossOriginResourcePolicy: { policy: "cross-origin" } });
await app.register(cors, {
  origin: Array.from(new Set([
    ...config.corsOrigins,
    "https://gabrielcastro85.github.io",
    "https://graobase.com.br",
    "https://www.graobase.com.br"
  ])),
  credentials: false
});

app.get("/health", async () => ({
  status: "ok",
  service: "operacoes-cafe-api",
  commit: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? null
}));
app.get("/ready", async (_request, reply) => {
  try {
    await pool.query("SELECT 1");
    return { status: "ready", database: "connected" };
  } catch {
    return reply.code(503).send({ status: "unavailable", database: "disconnected" });
  }
});

registerAuthRoutes(app, pool, config);
registerBootstrapRoutes(app, pool, config);
registerSqliteImportRoutes(app, pool);
registerSyncRoutes(app, pool);
registerViewerRoutes(app, pool);
registerMarketRoutes(app);
registerCollectorRoutes(app, pool, config);
registerAssistantRoutes(app, pool, config);
registerCommercialManagementRoutes(app, pool);
registerOperationalManagementRoutes(app, pool);
registerInvoiceManagementRoutes(app, pool);
registerSpreadsheetManagementRoutes(app, pool);
registerSpecialXmlRoutes(app, pool);
registerConfirmationManagementRoutes(app, pool);
registerChargeManagementRoutes(app, pool);
registerSettlementManagementRoutes(app, pool);

// Planilha Financeiro (Google Sheets, so leitura). Fica desligada sem as variaveis.
let financeSheet: FinanceSheetModule | null = null;
if (config.FINANCE_SHEET_SPREADSHEET_ID && config.FINANCE_SHEET_ORGANIZATION_ID && (config.GOOGLE_SHEETS_CREDENTIALS_B64 || config.GOOGLE_SHEETS_CREDENTIALS_FILE)) {
  try {
    financeSheet = createFinanceSheetModule(pool, {
      spreadsheetId: config.FINANCE_SHEET_SPREADSHEET_ID,
      organizationId: config.FINANCE_SHEET_ORGANIZATION_ID,
      credentialsBase64: config.GOOGLE_SHEETS_CREDENTIALS_B64,
      credentialsFile: config.GOOGLE_SHEETS_CREDENTIALS_FILE,
      syncMinutes: config.FINANCE_SHEET_SYNC_MINUTES
    }, app.log);
    financeSheet.start();
  } catch (error) {
    app.log.error({ err: (error as Error).message }, "Planilha Financeiro desligada: configuracao invalida");
  }
}

// Site completo (mesmas telas do app): o motor do app (dist-engine/host.mjs,
// montado por scripts/engine/build-engine.mjs) so e carregado no primeiro uso.
// Ele sincroniza com este proprio servidor como se fosse mais um computador.
let enginePromise: Promise<Engine> | null = null;
const loadEngine = (): Promise<Engine> => {
  enginePromise ??= (async () => {
    process.env.OPERACOES_CAFE_CENTRAL_URL ??= `http://127.0.0.1:${config.PORT}`;
    const dataDir = process.env.ENGINE_DATA_DIR ?? (existsSync("/data") ? "/data/engine" : "/tmp/operacoes-cafe-engine");
    // O substituto do Electron (chave do armazenamento seguro) usa a mesma pasta.
    process.env.ENGINE_DATA_DIR = dataDir;
    const modulePath = new URL("../../../dist-engine/host.mjs", import.meta.url).href;
    type CollectorDocumentsProvider = { list: (key: string) => Promise<unknown[]>; read: (id: string) => Promise<{ name: string; content: Buffer; nfeKeys: string[] } | null> };
    type CentralStorage = { bytes: number; largestTables: Array<{ name: string; bytes: number }> };
    const { createEngine } = await import(modulePath) as { createEngine(options: { dataDir: string; version: string; centralStorage?: () => Promise<CentralStorage>; discountLetters?: (actor: DiscountActor, payload: unknown) => Promise<unknown>; financeSheet?: (actor: { username: string }, payload: unknown) => Promise<unknown>; fiscalXml?: (accessKey: string) => Promise<Array<{ xmlType: string; content: Buffer }>>; collectorDocuments?: CollectorDocumentsProvider }): Engine };
    app.log.info({ dataDir }, "Motor do app carregado para o site");
    // Tamanho do banco central (Neon) para o aviso de armazenamento do dono.
    const centralStorage = async (): Promise<CentralStorage> => {
      const size = await pool.query<{ bytes: string }>("SELECT pg_database_size(current_database())::text AS bytes");
      const tables = await pool.query<{ name: string; bytes: string }>(
        "SELECT relname AS name, pg_total_relation_size(relid)::text AS bytes FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 5"
      );
      return { bytes: Number(size.rows[0]?.bytes ?? 0), largestTables: tables.rows.map((row) => ({ name: row.name, bytes: Number(row.bytes) })) };
    };
    return createEngine({ dataDir, version: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? "web", centralStorage, discountLetters: createDiscountLetterService(pool),
      financeSheet: async (actor, payload) => {
        if (!financeSheet) return { configured: false };
        return financeSheet.invoke(actor, payload);
      },
      // Consulta de NF-e: o XML que o coletor enviou (nota e evento de cancelamento).
      fiscalXml: async (accessKey) => {
        const result = await pool.query<{ xml_type: string; xml_content: Buffer }>(
          "SELECT xml_type, xml_content FROM collector_inbox_files WHERE access_key = $1 ORDER BY received_at DESC LIMIT 10",
          [accessKey]
        );
        return result.rows.map((row) => ({ xmlType: row.xml_type, content: row.xml_content }));
      },
      // Consulta de NF-e: PDF da nota e MDF-e enviados pelo coletor.
      collectorDocuments: {
        list: (key) => listCollectorDocumentsForNfe(pool, key),
        read: (id) => readCollectorDocument(pool, id)
      }
    });
  })().catch((error: unknown) => { enginePromise = null; throw error; });
  return enginePromise;
};
registerAppEngineRoutes(app, loadEngine);

app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ZodError) return reply.code(400).send({ error: "INVALID_REQUEST", issues: error.issues });
  app.log.error(error);
  return reply.code(500).send({ error: "INTERNAL_ERROR", message: "Falha interna no servidor." });
});

const shutdown = async () => {
  financeSheet?.stop();
  await app.close();
  await pool.end();
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

await app.listen({ port: config.PORT, host: config.HOST });

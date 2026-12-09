import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type pg from "pg";
import type { ServerConfig } from "../server/src/config.js";
import { registerCollectorRoutes } from "../server/src/collector.js";

const collectorSecret = "segredo-do-coletor-com-mais-de-trinta-e-dois-caracteres";
const config = { COLLECTOR_INGEST_SECRET: collectorSecret } as ServerConfig;

afterEach(() => vi.unstubAllGlobals());

describe("monitor remoto do coletor", () => {
  it("entrega primeiro os XMLs mais recentes da fila", async () => {
    let inboxQuery = "";
    const pool = {
      async query(sql: string) {
        if (sql.includes("FROM api_sessions")) {
          return { rows: [{ sessionId: "session", userId: "user", username: "gabriel", displayName: "Gabriel", deviceId: "device" }] };
        }
        if (sql.includes("UPDATE api_sessions")) return { rows: [] };
        if (sql.includes("FROM collector_inbox_files WHERE")) {
          inboxQuery = sql;
          return { rows: [] };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const response = await app.inject({
      method: "GET",
      url: "/v1/collector/inbox?source=GRAO_GRAO&limit=1000",
      headers: { authorization: "Bearer sessao" }
    });

    expect(response.statusCode).toBe(200);
    expect(inboxQuery).toContain("ORDER BY received_at DESC, id DESC");
    await app.close();
  });

  it("filtra a fila pelo mes de emissao da chave quando recebe um periodo", async () => {
    let inboxParams: unknown[] = [];
    const pool = {
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("FROM api_sessions")) {
          return { rows: [{ sessionId: "session", userId: "user", username: "gabriel", displayName: "Gabriel", deviceId: "device" }] };
        }
        if (sql.includes("UPDATE api_sessions")) return { rows: [] };
        if (sql.includes("FROM collector_inbox_files WHERE")) {
          inboxParams = params;
          return { rows: [] };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const response = await app.inject({
      method: "GET",
      url: "/v1/collector/inbox?source=GRAO_GRAO&limit=10000&periodStart=2026-01-01&periodEnd=2026-07-31",
      headers: { authorization: "Bearer sessao" }
    });

    expect(response.statusCode).toBe(200);
    expect(inboxParams).toEqual(["GRAO_GRAO", 10000, "2601", "2607"]);
    await app.close();
  });

  it("exige periodo no pedido de envio de notas antigas e o entrega ao coletor", async () => {
    let insertedParams: unknown[] = [];
    const pool = {
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("FROM api_sessions")) {
          return { rows: [{ sessionId: "session", userId: "11111111-1111-4111-8111-111111111111", username: "gabriel", displayName: "Gabriel", deviceId: "device" }] };
        }
        if (sql.includes("UPDATE api_sessions")) return { rows: [] };
        if (sql.includes("FROM collector_status WHERE")) return { rows: [{}], rowCount: 1 };
        if (sql.includes("INSERT INTO collector_commands")) {
          insertedParams = params;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("RETURNING id, command, payload")) {
          return { rows: [{ id: insertedParams[0], command: "BACKFILL", payload: JSON.parse(String(insertedParams[5])), requestedAt: "2026-11-06T12:00:00.000Z" }], rowCount: 1 };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const withoutPeriod = await app.inject({
      method: "POST",
      url: "/v1/collector/commands",
      headers: { authorization: "Bearer sessao" },
      payload: { sourceCode: "GRAO_GRAO", machineId: "pc-grao-principal", command: "BACKFILL" }
    });
    expect(withoutPeriod.statusCode).toBe(400);

    const created = await app.inject({
      method: "POST",
      url: "/v1/collector/commands",
      headers: { authorization: "Bearer sessao" },
      payload: { sourceCode: "GRAO_GRAO", machineId: "pc-grao-principal", command: "BACKFILL", periodStart: "2026-01-01", periodEnd: "2026-07-31" }
    });
    expect(created.statusCode).toBe(201);

    const delivered = await app.inject({
      method: "GET",
      url: "/v1/collector/commands?sourceCode=GRAO_GRAO&machineId=pc-grao-principal",
      headers: { authorization: `Bearer ${collectorSecret}` }
    });
    expect(delivered.json().command).toMatchObject({ command: "BACKFILL", payload: { periodStart: "2026-01-01", periodEnd: "2026-07-31" } });
    await app.close();
  });

  it("recebe o sinal de vida autenticado com as empresas atendidas", async () => {
    let heartbeatParams: unknown[] | null = null;
    const pool = {
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("INSERT INTO collector_status")) heartbeatParams = params;
        return { rows: [], rowCount: 1 };
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const payload = {
      sourceCode: "GRAO_GRAO",
      sourceLabel: "Grao & Grao",
      machineId: "pc-grao-principal",
      emitterCnpjs: ["16594876000224", "16594876000496"],
      collectorVersion: "1.1.33",
      scanIntervalSeconds: 60,
      status: "OK",
      inspected: 25,
      eligible: 2,
      uploaded: 1,
      pendingUpload: 0,
      error: null,
      startedAt: "2026-10-07T10:00:00.000Z",
      uptimeSeconds: 3600,
      lastUpdateCheckAt: "2026-10-07T10:30:00.000Z",
      recentLogs: "Varredura concluida",
      startupConfigured: true
    };
    const unauthorized = await app.inject({ method: "POST", url: "/v1/collector/heartbeat", payload });
    expect(unauthorized.statusCode).toBe(401);

    const response = await app.inject({
      method: "POST",
      url: "/v1/collector/heartbeat",
      headers: { authorization: `Bearer ${collectorSecret}` },
      payload
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "received" });
    expect(heartbeatParams).toEqual(expect.arrayContaining([
      "GRAO_GRAO",
      "pc-grao-principal",
      JSON.stringify(payload.emitterCnpjs),
      "1.1.33"
    ]));
    await app.close();
  });

  it("envia, entrega e conclui um comando remoto", async () => {
    const commandId = "cae8aceb-f66e-4595-9908-0c68b79b605a";
    let insertedCommand: unknown[] | null = null;
    const pool = {
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("FROM api_sessions")) {
          return { rows: [{ sessionId: "session", userId: "6456596f-2ab5-47f5-85ee-dd60fcb5fe1d", username: "gabriel", displayName: "Gabriel", deviceId: "device" }] };
        }
        if (sql.includes("UPDATE api_sessions")) return { rows: [] };
        if (sql.includes("SELECT 1 FROM collector_status")) return { rows: [{ exists: 1 }], rowCount: 1 };
        if (sql.includes("INSERT INTO collector_commands")) {
          insertedCommand = params;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("UPDATE collector_commands") && sql.includes("RETURNING id, command")) {
          return { rows: [{ id: commandId, command: "SCAN_NOW", requestedAt: new Date().toISOString() }], rowCount: 1 };
        }
        if (sql.includes("UPDATE collector_commands SET status")) return { rows: [{ id: commandId }], rowCount: 1 };
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const created = await app.inject({
      method: "POST",
      url: "/v1/collector/commands",
      headers: { authorization: "Bearer sessao" },
      payload: { sourceCode: "GRAO_GRAO", machineId: "pc-grao-principal", command: "SCAN_NOW" }
    });
    expect(created.statusCode).toBe(201);
    expect(insertedCommand).toEqual(expect.arrayContaining(["GRAO_GRAO", "pc-grao-principal", "SCAN_NOW"]));

    const polled = await app.inject({
      method: "GET",
      url: "/v1/collector/commands?sourceCode=GRAO_GRAO&machineId=pc-grao-principal",
      headers: { authorization: `Bearer ${collectorSecret}` }
    });
    expect(polled.json()).toMatchObject({ command: { id: commandId, command: "SCAN_NOW" } });

    const completed = await app.inject({
      method: "PATCH",
      url: `/v1/collector/commands/${commandId}`,
      headers: { authorization: `Bearer ${collectorSecret}` },
      payload: { status: "COMPLETED", message: "Varredura executada." }
    });
    expect(completed.statusCode).toBe(200);
    expect(completed.json()).toMatchObject({ id: commandId, status: "COMPLETED" });
    await app.close();
  });

  it("informa atividade recente, fila e ultimo erro para o aplicativo", async () => {
    const updatedAt = new Date().toISOString();
    const pool = {
      async query(sql: string) {
        if (sql.includes("FROM api_sessions")) {
          return { rows: [{ sessionId: "session", userId: "user", username: "gabriel", displayName: "Gabriel", deviceId: "device" }] };
        }
        if (sql.includes("UPDATE api_sessions")) return { rows: [] };
        if (sql.includes("FROM collector_status status")) {
          return { rows: [{
            sourceCode: "GRAO_GRAO",
            sourceLabel: "Grao & Grao",
            machineId: "pc-grao-principal",
            emitterCnpjs: ["16594876000224", "16594876000496"],
            collectorVersion: "1.1.33",
            scanIntervalSeconds: 60,
            status: "PENDING_RETRY",
            inspected: 30,
            eligible: 3,
            uploaded: 2,
            pendingUpload: 1,
            pendingFiles: 4,
            lastScanAt: updatedAt,
            lastSuccessAt: updatedAt,
            lastUploadAt: updatedAt,
            lastFileReceivedAt: updatedAt,
            lastError: "1 arquivo aguardando novo envio",
            updatedAt
          }] };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const response = await app.inject({
      method: "GET",
      url: "/v1/collector/status",
      headers: { authorization: "Bearer sessao" }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      collectors: [expect.objectContaining({
        sourceCode: "GRAO_GRAO",
        online: true,
        pendingUpload: 1,
        pendingFiles: 4,
        lastError: "1 arquivo aguardando novo envio"
      })]
    });
    await app.close();
  });

  it("entrega um manifesto autenticado e com hash para a atualizacao comandada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`${"a".repeat(64)}  ColetorGraoBase.exe\n`, { status: 200 })));
    const pool = { query: vi.fn() } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);

    const unauthorized = await app.inject({ method: "GET", url: "/v1/collector/update" });
    expect(unauthorized.statusCode).toBe(401);

    const response = await app.inject({
      method: "GET",
      url: "/v1/collector/update",
      headers: { authorization: `Bearer ${collectorSecret}` }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      available: true,
      latestVersion: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      downloadUrl: expect.stringContaining("ColetorGraoBase-"),
      sha256: "a".repeat(64)
    });
    await app.close();
  });
  it("guarda o cliente sugerido pelo bot do WhatsApp e atualiza ao reenviar", async () => {
    const { createHash } = await import("node:crypto");
    const xml = Buffer.from("<nfeProc>teste</nfeProc>");
    const fileHash = createHash("sha256").update(xml).digest("hex");
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    let stored: { id: string; status: string } | null = null;
    const pool = {
      async query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        if (sql.includes("SELECT id, status FROM collector_inbox_files")) return { rows: stored ? [stored] : [] };
        if (sql.includes("INSERT INTO collector_inbox_files")) { stored = { id: String(params[0]), status: "PENDING" }; return { rows: [{ id: stored.id }] }; }
        if (sql.includes("UPDATE collector_inbox_files SET suggested_partner_name")) return { rows: [] };
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);
    const body = (suggestedPartnerName?: string) => ({
      sourceCode: "WHATSAPP", sourceLabel: "WhatsApp (bot)", machineId: "pc-gabriel-bot-whatsapp",
      originalFileName: "nota.xml", fileHash, fileSize: xml.length, accessKey: "31261238136546000228550010000013131292917920",
      xmlType: "NFE", xmlBase64: xml.toString("base64"), ...(suggestedPartnerName ? { suggestedPartnerName } : {})
    });
    const headers = { authorization: `Bearer ${collectorSecret}` };

    const first = await app.inject({ method: "POST", url: "/v1/collector/files", headers, payload: body("IF") });
    expect(first.statusCode).toBe(201);
    const insert = calls.find((call) => call.sql.includes("INSERT INTO collector_inbox_files"));
    expect(insert?.sql).toContain("suggested_partner_name");
    expect(insert?.params.at(-1)).toBe("IF");

    const again = await app.inject({ method: "POST", url: "/v1/collector/files", headers, payload: body("DUDU") });
    expect(again.json()).toMatchObject({ reused: true });
    const update = calls.find((call) => call.sql.includes("UPDATE collector_inbox_files SET suggested_partner_name"));
    expect(update?.params).toEqual([insert?.params[0], "DUDU"]);

    // Coletor comum (sem sugestao) nao mexe no que o bot mandou.
    const before = calls.length;
    await app.inject({ method: "POST", url: "/v1/collector/files", headers, payload: body() });
    expect(calls.slice(before).some((call) => call.sql.includes("UPDATE collector_inbox_files"))).toBe(false);
    await app.close();
  });

  it("mesmo XML enviado ao mesmo tempo por dois processos nao vira erro 500", async () => {
    const { createHash } = await import("node:crypto");
    const xml = Buffer.from("<nfeProc>corrida</nfeProc>");
    const fileHash = createHash("sha256").update(xml).digest("hex");
    let selects = 0;
    const pool = {
      async query(sql: string) {
        // 1o SELECT: ainda nao existe. O outro processo grava antes do INSERT,
        // que entao cai no ON CONFLICT e nao devolve linha. 2o SELECT acha o registro.
        if (sql.includes("SELECT id, status FROM collector_inbox_files")) {
          selects += 1;
          return { rows: selects === 1 ? [] : [{ id: "gravado-pelo-outro", status: "PENDING" }] };
        }
        if (sql.includes("INSERT INTO collector_inbox_files")) {
          expect(sql).toContain("ON CONFLICT (source_code, file_hash) DO NOTHING");
          return { rows: [] };
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }
    } as unknown as pg.Pool;
    const app = Fastify();
    registerCollectorRoutes(app, pool, config);
    const response = await app.inject({
      method: "POST",
      url: "/v1/collector/files",
      headers: { authorization: `Bearer ${collectorSecret}` },
      payload: {
        sourceCode: "GRAO_GRAO", sourceLabel: "Grao e Grao", machineId: "pc-grao-principal",
        originalFileName: "nota.xml", fileHash, fileSize: xml.length, accessKey: "35260816594876000496550010000027921882801353",
        xmlType: "NFE", xmlBase64: xml.toString("base64")
      }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ id: "gravado-pelo-outro", status: "PENDING", reused: true });
    await app.close();
  });
});

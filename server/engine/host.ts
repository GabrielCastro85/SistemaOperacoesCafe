import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statfsSync, writeFileSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { initializeDatabase } from "../../electron/main/database/database.js";
import { registerIpcHandlers } from "../../electron/main/ipc/handlers.js";
import { AppRepository } from "../../electron/main/services/appRepository.js";
import { CentralSyncService } from "../../electron/main/services/centralSyncService.js";
import { CentralCredentialStore } from "../../electron/main/services/centralCredentialStore.js";
import { ensureAppDirectories, resolveAppDirectories } from "../../electron/main/services/paths.js";
import { AuthError, AuthService } from "../../electron/main/services/security.js";
import { IPC_CHANNELS } from "../../src/shared/ipc/channels.js";
import { NeedsUploadError, requestContext, type EngineRequestContext } from "./requestContext.js";
import type { DiscountActor } from "../src/discountLetters.js";
import type { CollectorDocumentsProvider } from "../../src/shared/types/domain.js";
import { canManageDiscountLetters } from "./discountLetterAccess.js";
import {
  ADMIN_NOTICE_USERNAMES, brazilDate, buildAdminNotices, completeNotice, dailyGrowthBytes, recordSample, snoozeNotice,
  type DatabaseUsage, type NoticeDismissals, type StorageSample, type VolumeUsage
} from "./adminNotices.js";

// Motor do app rodando no servidor: o mesmo AppRepository, os mesmos handlers
// de IPC e a mesma sincronizacao central de um PC. O site chama os canais por
// HTTP (server/src/appEngineRoutes.ts) e usa as mesmas telas do app.

type Listener = (event: unknown, payload?: unknown) => unknown;
export interface EngineResult {
  ok: boolean;
  result?: unknown;
  error?: { message: string; code?: string };
  needsUpload?: NeedsUploadError["dialog"];
  downloads: Array<{ name: string; base64: string }>;
  prints: string[];
  clipboardText: string | null;
  clipboardImagePng: string | null;
}

// Canais que nao fazem sentido (ou seriam perigosos) num servidor compartilhado.
const BLOCKED_CHANNELS = new Set<string>([
  IPC_CHANNELS.authBootstrapAdmin,
  IPC_CHANNELS.quitAndInstallUpdate,
  ...Object.entries(IPC_CHANNELS).filter(([name]) => /^(restore|betaReset|createBackup|deleteBackup|executeRestore|prepareRestore)/i.test(name)).map(([, channel]) => channel)
]);

// Valores binarios nao passam por JSON: vao como base64 marcado.
export function encodeForJson(value: unknown): unknown {
  if (value instanceof Uint8Array) return { __engineBytes: Buffer.from(value).toString("base64") };
  if (Array.isArray(value)) return value.map(encodeForJson);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, encodeForJson(item)]));
  }
  return value;
}

// Inverso de encodeForJson para o que o navegador envia (ex.: PDF assinado).
export function decodeFromJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeFromJson);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.__engineBytes === "string" && Object.keys(record).length === 1) return new Uint8Array(Buffer.from(record.__engineBytes, "base64"));
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, decodeFromJson(item)]));
  }
  return value;
}

// Trabalho que nao usa o SQLite do motor (ex.: Cartas de Desagio no PostgreSQL
// central). O handler confere sessao e permissao dentro da fila e devolve isto;
// o restante roda fora da fila, sem travar os outros usuarios.
class OutsideQueue {
  constructor(readonly work: () => Promise<unknown>) {}
}

export function createEngine(options: {
  dataDir: string;
  version: string;
  centralStorage?: () => Promise<DatabaseUsage>;
  discountLetters?: (actor: DiscountActor, payload: unknown) => Promise<unknown>;
  financeSheet?: (actor: { username: string }, payload: unknown) => Promise<unknown>;
  /** XML(s) que o coletor mandou ao central para uma chave de acesso (Consulta de NF-e). */
  fiscalXml?: (accessKey: string) => Promise<Array<{ xmlType: string; content: Buffer }>>;
  /** PDF da nota e MDF-e que o coletor enviou ao servidor (Consulta de NF-e). */
  collectorDocuments?: CollectorDocumentsProvider;
}) {
  const directories = resolveAppDirectories(options.dataDir);
  ensureAppDirectories(directories);
  const uploadsDir = join(options.dataDir, "web-uploads");
  const tempRoot = join(options.dataDir, "web-temp");
  mkdirSync(uploadsDir, { recursive: true });
  mkdirSync(tempRoot, { recursive: true });
  const db = initializeDatabase(directories);
  const context = { version: options.version, directories, db };
  const repository = new AppRepository(db, directories);
  if (options.fiscalXml) repository.setFiscalXmlProvider(options.fiscalXml);
  if (options.collectorDocuments) repository.setCollectorDocumentsProvider(options.collectorDocuments);
  const centralSync = new CentralSyncService(db, options.version);
  // Telas como o Resumo, o Comparativo e o Assistente esperam uma sincronizacao
  // completa com o central antes de responder. Num PC isso e o certo; aqui o
  // motor ja sincroniza sozinho a cada 30 s, e essa espera (10-30 s) rodava
  // dentro da fila unica de chamadas, travando o site de todos. Com uma
  // sincronizacao bem-sucedida ha menos de 2 min, responde na hora com o que ja
  // tem e sincroniza em segundo plano; sem isso (motor recem-iniciado), espera.
  // Chamadas lentas do site (espera na fila + execucao), sincronizacoes e
  // momentos em que o servidor ficou ocupado sem responder. Fica so' na memoria
  // (ultimos 300) e sai no log; consulta pelo canal engine:slowCalls (logado).
  const slowCalls: Array<{ at: string; channel: string; waitMs: number; runMs: number }> = [];
  const recordSlow = (channel: string, waitMs: number, runMs: number, minimumMs = 800): void => {
    if (waitMs + runMs < minimumMs) return;
    const entry = { at: new Date().toISOString(), channel, waitMs, runMs };
    slowCalls.push(entry);
    if (slowCalls.length > 300) slowCalls.splice(0, slowCalls.length - 300);
    console.log(`[lento] ${JSON.stringify(entry)}`);
  };
  let loopLast = Date.now();
  const loopTimer = setInterval(() => {
    const now = Date.now();
    const blocked = now - loopLast - 1000;
    loopLast = now;
    if (blocked >= 300) recordSlow("servidor-ocupado", 0, blocked);
  }, 1000);
  loopTimer.unref?.();
  centralSync.onTiming = (phase, ms, detail) => recordSlow(`${phase} (${detail.slice(0, 300)})`, 0, ms, 300);
  const rawSynchronize = centralSync.synchronize.bind(centralSync);
  const synchronizeAndWait = async (): Promise<void> => {
    const startedAt = Date.now();
    try { await rawSynchronize(); } finally { recordSlow("sincronizacao-central", 0, Date.now() - startedAt); }
  };
  let backgroundSync: Promise<void> | null = null;
  centralSync.synchronize = async (): Promise<void> => {
    const row = db.prepare("SELECT last_success_at AS at FROM central_sync_state WHERE singleton = 1").get() as { at: string | null } | undefined;
    const fresh = Boolean(row?.at) && Date.now() - Date.parse(String(row?.at)) < 120_000;
    if (!fresh) return synchronizeAndWait();
    backgroundSync ??= synchronizeAndWait().catch(() => undefined).finally(() => { backgroundSync = null; });
  };
  const auth = new AuthService(db);
  // A conexao com o central (token) fica so na memoria. Apos reiniciar (cada
  // atualizacao do servidor), as sessoes do site continuam valendo, mas sem
  // token o motor nao sincroniza e o monitor do coletor fica sem dados. Religa
  // sozinho com a senha do central guardada (chave no volume), sem esperar
  // alguem digitar a senha de novo. Em falha, tenta de novo apos 1 minuto.
  const centralCredentials = new CentralCredentialStore(directories.settingsDir);
  let centralLoginRunning: Promise<void> | null = null;
  let centralRetryAt = 0;
  const ensureCentralSession = (preferredUsername?: string | null): void => {
    if (centralSync.hasSession() || centralLoginRunning || Date.now() < centralRetryAt) return;
    const candidates = [...new Set([preferredUsername ?? "", ...centralCredentials.usernames()].filter(Boolean))];
    if (!candidates.length) return;
    centralLoginRunning = (async () => {
      for (const username of candidates) {
        const credential = centralCredentials.load(username);
        if (!credential) continue;
        try {
          await centralSync.login(credential.username, credential.password);
          if (centralSync.hasSession()) return;
        } catch { /* tenta o proximo usuario guardado */ }
      }
      centralRetryAt = Date.now() + 60_000;
    })().finally(() => { centralLoginRunning = null; });
  };
  ensureCentralSession();
  const handlers = new Map<string, Listener>();
  registerIpcHandlers({ handle: (channel: string, listener: Listener) => handlers.set(channel, listener) } as never, context, repository, centralSync, { auth });

  // No servidor nao existe "criar o primeiro administrador": quem entra e do
  // servidor central e o login do app provisiona o usuario local.
  handlers.set(IPC_CHANNELS.authNeedsBootstrap, () => false);
  if (options.discountLetters) {
    const discountLetters = options.discountLetters;
    handlers.set("discountLetters:invoke", (_event, payload) => {
      const session = auth.requireSession();
      const active = readScope();
      if (!active?.organizationId || !active.legalEntityId) {
        throw new AuthError("Selecione a empresa emissora.", "ACCESS_DENIED");
      }
      const allowed = canManageDiscountLetters(db, session.user.id, active.organizationId, active.legalEntityId);
      if (!allowed) throw new AuthError("Seu perfil não permite gerenciar cartas nesta empresa.", "ACCESS_DENIED");
      const actor: DiscountActor = {
        organizationId: active.organizationId,
        legalEntityId: active.legalEntityId,
        normalizedUsername: session.user.normalizedUsername,
        settingsDir: directories.settingsDir
      };
      return new OutsideQueue(() => discountLetters(actor, payload));
    });
  }
  // Planilha Financeiro: so consulta, nao depende da empresa selecionada no topo;
  // vale apenas a permissao do usuario.
  if (options.financeSheet) {
    const financeSheet = options.financeSheet;
    handlers.set("financeSheet:invoke", (_event, payload) => {
      const session = auth.requireSession();
      if (!session.permissions.includes("finance_sheet.view")) {
        throw new AuthError("Seu perfil não permite ver a Planilha Financeiro.", "ACCESS_DENIED");
      }
      return new OutsideQueue(() => financeSheet({ username: session.user.normalizedUsername }, payload));
    });
  }
  // O servidor nao e um computador para autorizar: cada usuario entra com a propria senha do central.
  handlers.set(IPC_CHANNELS.authCentralConnectionStatus, () => ({ configured: true }));

  // Avisos de administracao (lembrete de janeiro e espaco em disco/banco), so
  // para o dono. Medidas diarias do disco e os "lembrar depois" ficam num
  // arquivo da pasta de dados (volume), para valer em qualquer navegador.
  const adminFile = join(options.dataDir, "admin-notices.json");
  type AdminState = { samples: StorageSample[]; dismissals: NoticeDismissals };
  const readAdminState = (): AdminState => {
    try {
      const parsed = JSON.parse(readFileSync(adminFile, "utf8")) as Partial<AdminState>;
      return { samples: parsed.samples ?? [], dismissals: { snoozedUntil: parsed.dismissals?.snoozedUntil ?? {}, completed: parsed.dismissals?.completed ?? {} } };
    } catch { return { samples: [], dismissals: { snoozedUntil: {}, completed: {} } }; }
  };
  const writeAdminState = (state: AdminState): void => {
    try {
      writeFileSync(`${adminFile}.tmp`, JSON.stringify(state), "utf8");
      renameSync(`${adminFile}.tmp`, adminFile);
    } catch { /* sem disco gravavel: os avisos continuam, so sem historico */ }
  };
  const assertNoticeOwner = (): void => {
    const user = auth.getCurrentSession()?.user;
    if (!user || !ADMIN_NOTICE_USERNAMES.includes(user.normalizedUsername || user.username.toLowerCase())) throw new AuthError("Aviso restrito.", "FORBIDDEN");
  };
  const measureVolume = (): VolumeUsage | null => {
    try {
      const stats = statfsSync(options.dataDir);
      const totalBytes = Number(stats.blocks) * Number(stats.bsize);
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      return totalBytes > 0 ? { totalBytes, usedBytes: Math.max(0, totalBytes - freeBytes) } : null;
    } catch { return null; }
  };
  let databaseCache: { at: number; value: DatabaseUsage | null } | null = null;
  const measureDatabase = async (): Promise<DatabaseUsage | null> => {
    if (!options.centralStorage) return null;
    if (databaseCache && Date.now() - databaseCache.at < 30 * 60_000) return databaseCache.value;
    let value: DatabaseUsage | null = null;
    try { value = await options.centralStorage(); } catch { value = null; }
    databaseCache = { at: Date.now(), value };
    return value;
  };
  handlers.set("admin:listNotices", async () => {
    // Quem nao e o dono recebe lista vazia (sem erro na tela).
    try { assertNoticeOwner(); } catch { return []; }
    const today = brazilDate(new Date());
    const state = readAdminState();
    const volume = measureVolume();
    if (volume) {
      state.samples = recordSample(state.samples, today, volume.usedBytes);
      writeAdminState(state);
    }
    return buildAdminNotices({ today, volume, dailyGrowth: dailyGrowthBytes(state.samples, today), database: await measureDatabase(), dismissals: state.dismissals });
  });
  handlers.set("admin:snoozeNotice", (_event: unknown, payload?: unknown) => {
    assertNoticeOwner();
    const input = payload as { id?: unknown; days?: unknown } | undefined;
    if (typeof input?.id !== "string" || !input.id) throw new AuthError("Aviso invalido.", "INVALID_NOTICE");
    const state = readAdminState();
    state.dismissals = snoozeNotice(state.dismissals, input.id, brazilDate(new Date()), Number(input.days) || 1);
    writeAdminState(state);
    return true;
  });
  handlers.set("admin:completeNotice", (_event: unknown, payload?: unknown) => {
    assertNoticeOwner();
    const input = payload as { id?: unknown } | undefined;
    if (typeof input?.id !== "string" || !input.id) throw new AuthError("Aviso invalido.", "INVALID_NOTICE");
    const state = readAdminState();
    state.dismissals = completeNotice(state.dismissals, input.id, brazilDate(new Date()));
    writeAdminState(state);
    return true;
  });

  // Login e empresa ativa de cada navegador, gravados na pasta de dados (volume
  // da Railway): numa atualizacao do servidor ninguem precisa entrar de novo.
  // As sessoes em si ficam no banco do motor e continuam expirando normalmente.
  const sessionsFile = join(options.dataDir, "web-sessions.json");
  type Scope = { organizationId: string | null; legalEntityId: string | null };
  const saved = ((): { sessions: Record<string, string>; scopes: Record<string, Scope> } => {
    try { return JSON.parse(readFileSync(sessionsFile, "utf8")) as { sessions: Record<string, string>; scopes: Record<string, Scope> }; } catch { return { sessions: {}, scopes: {} }; }
  })();
  const sessions = new Map<string, string | null>(Object.entries(saved.sessions ?? {}));
  // Empresa ativa de cada navegador. O app guarda uma so por computador
  // (installation_profiles); o motor troca antes de cada chamada.
  const activeScopes = new Map<string, Scope>(Object.entries(saved.scopes ?? {}));
  let savedSnapshot = "";
  const persistSessions = (): void => {
    const sessionEntries = [...sessions.entries()].filter((entry): entry is [string, string] => Boolean(entry[1]));
    const snapshot = JSON.stringify({ sessions: Object.fromEntries(sessionEntries), scopes: Object.fromEntries([...activeScopes.entries()].filter(([id]) => sessions.get(id))) });
    if (snapshot === savedSnapshot) return;
    try {
      writeFileSync(`${sessionsFile}.tmp`, snapshot, { encoding: "utf8", mode: 0o600 });
      renameSync(`${sessionsFile}.tmp`, sessionsFile);
      savedSnapshot = snapshot;
    } catch { /* sem disco gravavel: segue so em memoria */ }
  };
  const readScope = () => db.prepare("SELECT id, default_organization_id AS organizationId, default_legal_entity_id AS legalEntityId FROM installation_profiles ORDER BY created_at DESC LIMIT 1").get() as { id: string; organizationId: string | null; legalEntityId: string | null } | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const allowedRoots = [resolve(uploadsDir), resolve(tempRoot), resolve(directories.documentsDir)];

  // Caminhos vindos do navegador so podem apontar para arquivos enviados pelo site ou gerados pelo motor.
  // Registros do app (ex.: a nota inteira ao trocar o responsavel) trazem de volta
  // campos gravados por um PC, como xmlFilePath = "C:\\Users\\...". Esses campos sao
  // so dados guardados: viram null em vez de barrar a acao. Qualquer outro caminho
  // fora das pastas do motor continua bloqueado.
  const isAllowedPath = (value: string): boolean => {
    const looksLikePath = /^([a-zA-Z]:[\\/]|\/)/.test(value) && !/^\/v1\//.test(value);
    return !looksLikePath || allowedRoots.some((root) => resolve(value).startsWith(root + sep));
  };
  const sanitizePaths = (value: unknown, key: string | null = null): unknown => {
    if (typeof value === "string") {
      if (isAllowedPath(value)) return value;
      if (key && /path$/i.test(key)) return null;
      throw new AuthError("Caminho de arquivo nao permitido no site.", "PATH_NOT_ALLOWED");
    }
    if (Array.isArray(value)) return value.map((item) => sanitizePaths(item));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([name, item]) => [name, sanitizePaths(item, name)]));
    }
    return value;
  };

  const run = async (webSessionId: string, channel: string, payload: unknown, uploadIds: string[] | null): Promise<EngineResult | OutsideQueue> => {
    const handler = channel === "engine:slowCalls"
      ? async () => {
        if (!auth.getCurrentSession()) throw new AuthError("Entre no sistema para ver as chamadas lentas.", "SESSION_REQUIRED");
        return slowCalls.slice();
      }
      : handlers.get(channel);
    const context: EngineRequestContext = {
      downloads: [], savedPaths: [], prints: [], clipboardText: null, clipboardImagePng: null,
      uploadedPaths: uploadIds === null ? null : uploadIds.map((id) => uploadPath(id)),
      tempDir: join(tempRoot, randomUUID())
    };
    mkdirSync(context.tempDir, { recursive: true });
    auth.useSession(sessions.get(webSessionId) ?? null);
    if (!centralSync.hasSession()) ensureCentralSession(auth.getCurrentSession()?.user.username ?? null);
    const profile = readScope();
    const scope = activeScopes.get(webSessionId);
    if (profile && scope && (scope.organizationId !== profile.organizationId || scope.legalEntityId !== profile.legalEntityId)) {
      db.prepare("UPDATE installation_profiles SET default_organization_id = ?, default_legal_entity_id = ? WHERE id = ?").run(scope.organizationId, scope.legalEntityId, profile.id);
    }
    try {
      if (!handler || BLOCKED_CHANNELS.has(channel)) throw new AuthError("Esta funcao nao esta disponivel no site.", "NOT_AVAILABLE");
      const safePayload = sanitizePaths(payload);
      const result = await requestContext.run(context, () => handler({ sender: null }, decodeFromJson(safePayload)));
      if (result instanceof OutsideQueue) return result;
      for (const path of context.savedPaths) {
        if (existsSync(path) && !context.downloads.some((item) => item.path === path)) context.downloads.push({ name: basename(path), path });
      }
      return {
        ok: true, result: encodeForJson(result),
        downloads: context.downloads.map((item) => ({ name: item.name, base64: readFileSync(item.path).toString("base64") })),
        prints: context.prints, clipboardText: context.clipboardText,
        clipboardImagePng: context.clipboardImagePng ? context.clipboardImagePng.toString("base64") : null
      };
    } catch (error) {
      if (error instanceof NeedsUploadError) return { ok: false, needsUpload: error.dialog, downloads: [], prints: [], clipboardText: null, clipboardImagePng: null };
      const message = error instanceof Error ? error.message : String(error);
      const code = error instanceof AuthError ? error.code : undefined;
      return { ok: false, error: { message, code }, downloads: [], prints: [], clipboardText: null, clipboardImagePng: null };
    } finally {
      sessions.set(webSessionId, auth.getCurrentSessionId());
      const after = readScope();
      if (after) activeScopes.set(webSessionId, { organizationId: after.organizationId, legalEntityId: after.legalEntityId });
      auth.useSession(null);
      persistSessions();
      rmSync(context.tempDir, { recursive: true, force: true });
    }
  };

  const uploadPath = (id: string): string => {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new AuthError("Arquivo enviado invalido.", "INVALID_UPLOAD");
    const directory = join(uploadsDir, id);
    const name = existsSync(join(directory, "name.txt")) ? readFileSync(join(directory, "name.txt"), "utf8") : "";
    if (!name) throw new AuthError("Arquivo enviado nao encontrado. Envie de novo.", "INVALID_UPLOAD");
    return join(directory, name);
  };

  return {
    directories,
    // Uma chamada por vez: o motor do app foi feito para um usuario por vez.
    invoke(webSessionId: string, channel: string, payload: unknown, uploadIds: string[] | null = null): Promise<EngineResult> {
      const queuedAt = Date.now();
      const next = queue.then(async () => {
        const startedAt = Date.now();
        try {
          return await run(webSessionId, channel, payload, uploadIds);
        } finally {
          recordSlow(channel, startedAt - queuedAt, Date.now() - startedAt);
        }
      });
      queue = next.catch(() => undefined);
      return next.then(async (outcome) => {
        if (!(outcome instanceof OutsideQueue)) return outcome;
        const startedAt = Date.now();
        try {
          return { ok: true, result: encodeForJson(await outcome.work()), downloads: [], prints: [], clipboardText: null, clipboardImagePng: null };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const code = error instanceof AuthError ? error.code : undefined;
          return { ok: false, error: { message, code }, downloads: [], prints: [], clipboardText: null, clipboardImagePng: null };
        } finally {
          recordSlow(`${channel} (fora da fila)`, 0, Date.now() - startedAt);
        }
      });
    },
    saveUpload(name: string, content: Buffer): { id: string; path: string; name: string } {
      const id = randomUUID();
      const safe = basename(name.replace(/\\/g, "/")).replace(/[^\p{Letter}\p{Number} ._()-]+/gu, "-").trim() || "arquivo";
      const directory = join(uploadsDir, id);
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, safe), content);
      writeFileSync(join(directory, "name.txt"), safe);
      return { id, path: join(directory, safe), name: safe };
    },
    channels(): string[] { return [...handlers.keys()]; },
    sync: centralSync,
    db
  };
}

export type Engine = ReturnType<typeof createEngine>;

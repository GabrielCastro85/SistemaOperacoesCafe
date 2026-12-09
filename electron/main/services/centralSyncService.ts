import { createHash, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import log from "electron-log/main.js";

// O motor do site (server/engine) aponta para o proprio servidor por variavel de ambiente.
const API_URL = process.env.OPERACOES_CAFE_CENTRAL_URL ?? "https://mindful-peace-production.up.railway.app";
const SYNC_INTERVAL_MS = 30_000;
const MUTATION_SYNC_DELAY_MS = 750;
// A sincronizacao incremental consulta o servidor a cada 30 segundos, mas
// varrer todas as tabelas locais e recalcular seus hashes e' caro e bloqueia
// o processo principal. Gatilhos no SQLite anotam as linhas alteradas e o envio
// confere so elas; a varredura completa fica como rede de seguranca a cada hora.
const LOCAL_SAFETY_SCAN_INTERVAL_MS = 60 * 60_000;
const MAX_SYNC_BACKOFF_MS = 5 * 60_000;
// Cada nota fiscal carrega muitos campos. Migracoes que acrescentam colunas
// podem tornar milhares de notas "alteradas" de uma vez; lotes menores evitam
// ultrapassar o limite de corpo da API central e permitem retomar gradualmente.
const MAX_PUSH_CHANGES_PER_BATCH = 300;
export const CENTRAL_SYNCED_TABLES = [
  "organizations", "legal_entities", "locations", "document_sequences",
  "business_partners", "business_partner_roles", "business_partner_merges", "partner_legal_entities",
  "partner_company_links", "partner_contacts", "partner_aliases", "client_billing_profiles",
  "products", "product_aliases", "service_rate_rules", "purchase_rate_rules", "operation_rate_history",
  "operation_classification_rules", "fiscal_documents", "fiscal_document_items", "fiscal_document_events",
  "fiscal_document_returns", "fiscal_document_invoice_daes", "fiscal_document_merge_history", "warehouse_movements", "operations", "third_party_operations",
  "client_charges", "client_charge_operations", "client_charge_adjustments", "charge_status_history", "cte_sheets", "cte_sheet_notes",
  "billing_alert_ignores",
  "client_ledger_entries", "client_credit_allocations", "client_payments", "client_payment_allocations",
  "transfer_reconciliations", "transfer_reconciliation_invoices", "transfer_reconciliation_payments",
  "expense_categories", "cost_centers", "financial_accounts", "accounts_payable", "account_payable_operations",
  "account_payable_allocations", "payable_recurring_templates", "payable_installment_groups", "payable_payments",
  "payable_payment_allocations", "payable_status_history", "deal_clause_templates", "deal_confirmation_templates",
  "deal_confirmations", "deal_confirmation_parties", "deal_confirmation_signers", "deal_confirmation_items",
  "deal_confirmation_clauses", "deal_confirmation_operations", "deal_confirmation_fiscal_documents",
  "deal_confirmation_status_history", "deal_payment_terms", "spreadsheet_mapping_templates"
] as const;
const centralSyncedTableSet = new Set<string>(CENTRAL_SYNCED_TABLES);
const localOnlyRelationshipSet = new Set([
  "xml_import_files\u0000xml_import_jobs",
  "xml_import_files\u0000fiscal_documents",
  "xml_import_files\u0000fiscal_document_events",
  "deal_confirmation_document_versions\u0000deal_confirmations",
  "charge_document_versions\u0000client_charges",
  "fiscal_document_merge_history\u0000xml_import_jobs"
]);

type JsonRecord = Record<string, unknown>;
type CentralRecord = { table: string; key: string; data: JsonRecord; sha256: string; revision: number };
type CentralChange = { revision: number; sequence: number; table: string; key: string; operation: "UPSERT" | "DELETE"; data: JsonRecord | null; sha256: string | null };
type LocalRow = { table: string; key: string; data: JsonRecord; sha256: string };
export interface CentralDesktopProfile {
  localUserId: string;
  displayName: string;
  username: string;
  email: string | null;
  status: "ACTIVE" | "INACTIVE" | "LOCKED";
  mustChangePassword: boolean;
  roleAssignments: Array<{ roleId: string; organizationId: string | null; legalEntityId: string | null; assignedAt: string; expiresAt: string | null; isActive: boolean }>;
  legalEntityAccess: Array<{ organizationId: string; legalEntityId: string | null; accessMode: "ALL" | "SPECIFIC" }>;
}

export interface CollectorInboxFile {
  id: string;
  sourceCode: string;
  sourceLabel: string;
  originalFileName: string;
  fileHash: string;
  fileSize: number;
  accessKey: string | null;
  xmlType: "NFE" | "CANCELLATION";
  receivedAt: string;
  /** Cliente/fornecedor sugerido (bot do WhatsApp); servidor antigo nao manda. */
  suggestedPartnerName?: string | null;
}

export interface CollectorMonitorStatus {
  sourceCode: string;
  sourceLabel: string;
  machineId: string;
  emitterCnpjs: string[];
  collectorVersion: string | null;
  scanIntervalSeconds: number;
  status: "OK" | "PENDING_RETRY" | "ERROR";
  online: boolean;
  inspected: number;
  eligible: number;
  uploaded: number;
  pendingUpload: number;
  pendingFiles: number;
  lastScanAt: string;
  lastSuccessAt: string | null;
  lastUploadAt: string | null;
  lastFileReceivedAt: string | null;
  lastError: string | null;
  updatedAt: string;
  startedAt: string | null;
  uptimeSeconds: number | null;
  lastUpdateCheckAt: string | null;
  recentLogs: string | null;
  startupConfigured: boolean;
  lastCommand: "SCAN_NOW" | "UPDATE_NOW" | "RESTART" | "BACKFILL" | null;
  lastCommandStatus: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | null;
  lastCommandRequestedAt: string | null;
  lastCommandResult: string | null;
}

export interface AssistantChatResponse {
  answer: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    monthInputTokens: number;
    monthOutputTokens: number;
  };
}

function jsonValue(value: unknown): unknown {
  if (Buffer.isBuffer(value)) return { $binaryBase64: value.toString("base64") };
  if (typeof value === "bigint") return value.toString();
  return value;
}

function sqliteValue(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value) && "$binaryBase64" in value) {
    return Buffer.from(String((value as { $binaryBase64: unknown }).$binaryBase64), "base64");
  }
  return value;
}

function normalizedRow(row: JsonRecord): JsonRecord {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, jsonValue(value)]));
}

function centralDataForTable(table: string, row: JsonRecord): JsonRecord {
  const data = normalizedRow(row);
  // O job de importacao existe apenas no computador que leu o XML. O historico
  // da mesclagem e' central, mas nao pode carregar uma chave estrangeira local.
  if (table === "fiscal_document_merge_history" && data.xml_import_job_id != null) {
    return { ...data, xml_import_job_id: null };
  }
  return data;
}

function stableJson(value: JsonRecord): string {
  return JSON.stringify(value, Object.keys(value).sort());
}

function hashRow(value: JsonRecord): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function rowKey(value: JsonRecord): string {
  if (typeof value.id === "string" && value.id) return value.id;
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function quoteIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(value)) throw new Error(`Identificador SQLite invalido: ${value}`);
  return `"${value}"`;
}

export class CentralSyncService {
  private token: string | null = null;
  private loginCredentials: { username: string; password: string } | null = null;
  private reauthentication: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private mutationTimer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private rerunRequested = false;
  private initialized = false;
  private consecutiveFailures = 0;
  private nextAllowedSyncAt = 0;
  private localScanPending = true;
  private lastLocalScanAt = 0;
  private dirtyTrackingReady = false;
  private readonly tableColumns = new Map<string, Set<string>>();
  private readonly primaryKeys = new Map<string, string[]>();

  // Medicao opcional das etapas lentas (o servidor do site registra em engine:slowCalls).
  onTiming: ((phase: string, ms: number, detail: string) => void) | null = null;

  constructor(private readonly db: Database.Database, private readonly appVersion: string) {}

  getStatus(): { status: "ONLINE" | "OFFLINE" | "ERROR"; revision: number; lastSuccessAt: string | null; error: string | null } {
    const row = this.db.prepare(`
      SELECT server_revision AS revision, last_success_at AS lastSuccessAt, last_error AS error
      FROM central_sync_state WHERE singleton = 1
    `).get() as { revision: number; lastSuccessAt: string | null; error: string | null };
    return {
      status: row.error ? "ERROR" : this.token ? "ONLINE" : "OFFLINE",
      revision: Number(row.revision),
      lastSuccessAt: row.lastSuccessAt,
      error: row.error
    };
  }

  // Uma falha momentanea de rede marca o status como ERROR ate a proxima
  // sincronizacao; para recursos sob demanda basta existir uma sessao.
  hasSession(): boolean {
    return this.token !== null;
  }

  async listCollectorInbox(sourceCode: string, periodStart?: string, periodEnd?: string): Promise<CollectorInboxFile[]> {
    const query = new URLSearchParams({ source: sourceCode, limit: periodStart ? "10000" : "1000" });
    if (periodStart) query.set("periodStart", periodStart);
    if (periodEnd) query.set("periodEnd", periodEnd);
    const response = await this.request<{ files: CollectorInboxFile[] }>(`/v1/collector/inbox?${query}`);
    return response.files;
  }

  async listCollectorStatuses(): Promise<CollectorMonitorStatus[]> {
    const response = await this.request<{ collectors: CollectorMonitorStatus[] }>("/v1/collector/status");
    return response.collectors;
  }

  async sendCollectorCommand(sourceCode: string, machineId: string, command: "SCAN_NOW" | "UPDATE_NOW" | "RESTART" | "BACKFILL", period: { periodStart: string; periodEnd: string } | null = null): Promise<{ id: string; status: "PENDING"; command: string }> {
    return this.request("/v1/collector/commands", {
      method: "POST",
      body: JSON.stringify({ sourceCode, machineId, command, ...(period ?? {}) })
    });
  }

  async askAssistant(input: {
    question: string;
    history: Array<{ role: "user" | "assistant"; content: string }>;
    context: Record<string, unknown>;
  }): Promise<AssistantChatResponse> {
    return this.request("/v1/assistant/chat", {
      method: "POST",
      body: JSON.stringify(input)
    });
  }

  async downloadCollectorInboxFile(id: string): Promise<Buffer> {
    const response = await this.request<{ xmlBase64: string }>(`/v1/collector/inbox/${encodeURIComponent(id)}/content`);
    return Buffer.from(response.xmlBase64, "base64");
  }

  // Devolve para a fila (PENDING) os XMLs desta chave marcados como IGNORED.
  async reopenCollectorInboxFiles(accessKey: string): Promise<{ reopened: number }> {
    return this.request("/v1/collector/inbox/reopen", {
      method: "PATCH",
      body: JSON.stringify({ accessKey })
    });
  }

  async resolveCollectorInboxFile(id: string, status: "IMPORTED" | "IGNORED", note: string | null = null): Promise<void> {
    await this.request(`/v1/collector/inbox/${encodeURIComponent(id)}/resolve`, {
      method: "PATCH",
      body: JSON.stringify({ status, note })
    });
  }

  async login(username: string, password: string): Promise<CentralDesktopProfile | null> {
    const installationId = this.getInstallationId() ?? `unconfigured-${randomUUID()}`;
    const response = await this.request<{ token: string; user: { desktopProfile?: CentralDesktopProfile | null } }>("/v1/session/login", {
      method: "POST",
      body: JSON.stringify({
        username,
        password,
        device: { installationId, displayName: "Operacoes Cafe Desktop", platform: process.platform, appVersion: this.appVersion }
      })
    }, false);
    this.token = response.token;
    this.loginCredentials = { username, password };
    try {
      await this.synchronize();
    } catch (error) {
      log.warn("Central sync during login failed", error instanceof Error ? error.message : String(error));
      if (this.hasUsableLocalSnapshot()) {
        // Uma oscilacao curta do servidor nao deve bloquear um computador que
        // ja concluiu ao menos uma sincronizacao. O erro continua registrado no
        // rodape e o ciclo automatico tenta atualizar os dados novamente.
        this.start();
        return response.user?.desktopProfile ?? null;
      }
      this.stop();
      throw new Error(`Nao foi possivel carregar os dados do servidor central. Tente entrar novamente. Detalhe: ${error instanceof Error ? error.message : String(error)}`);
    }
    this.start();
    return response.user?.desktopProfile ?? null;
  }

  async publishLocalUsers(): Promise<void> {
    if (!this.token || !this.tableExists("app_users")) return;
    const users = this.db.prepare("SELECT * FROM app_users ORDER BY created_at").all() as JsonRecord[];
    const payload = users.flatMap((user) => {
      const credential = this.db.prepare("SELECT * FROM user_credentials WHERE user_id = ?").get(user.id) as JsonRecord | undefined;
      if (!credential) return [];
      const roles = this.db.prepare("SELECT * FROM user_role_assignments WHERE user_id = ?").all(user.id) as JsonRecord[];
      const access = this.db.prepare("SELECT * FROM user_role_legal_entity_access WHERE user_id = ?").all(user.id) as JsonRecord[];
      return [{
        localUserId: String(user.id), displayName: String(user.display_name), username: String(user.username),
        email: user.email ? String(user.email) : null, status: String(user.status), mustChangePassword: Boolean(user.must_change_password),
        roleAssignments: roles.map((role) => ({ roleId: String(role.role_id), organizationId: role.organization_id ? String(role.organization_id) : null, legalEntityId: role.legal_entity_id ? String(role.legal_entity_id) : null, assignedAt: String(role.assigned_at), expiresAt: role.expires_at ? String(role.expires_at) : null, isActive: Boolean(role.is_active) })),
        legalEntityAccess: access.map((item) => ({ organizationId: String(item.organization_id), legalEntityId: item.legal_entity_id ? String(item.legal_entity_id) : null, accessMode: String(item.access_mode) })),
        credential: { format: String(credential.credential_format), passwordHash: String(credential.password_hash), passwordChangedAt: String(credential.password_changed_at) }
      }];
    });
    await this.request("/v1/users/synchronize", { method: "POST", body: JSON.stringify({ users: payload }) });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.request("/v1/session/change-password", {
      method: "POST",
      body: JSON.stringify({ currentPassword, newPassword })
    });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.mutationTimer) clearTimeout(this.mutationTimer);
    this.timer = null;
    this.mutationTimer = null;
    this.token = null;
    this.loginCredentials = null;
    this.reauthentication = null;
    this.initialized = false;
    this.consecutiveFailures = 0;
    this.nextAllowedSyncAt = 0;
    this.localScanPending = true;
    this.lastLocalScanAt = 0;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.synchronize().catch((error) => {
      log.warn("Central sync interval failed", error instanceof Error ? error.message : String(error));
    }), SYNC_INTERVAL_MS);
    this.timer.unref();
  }

  scheduleSynchronization(): void {
    if (!this.token) return;
    this.localScanPending = true;
    if (this.running) this.rerunRequested = true;
    if (this.mutationTimer) clearTimeout(this.mutationTimer);
    this.mutationTimer = setTimeout(() => {
      this.mutationTimer = null;
      void this.synchronize().catch((error) => {
        log.warn("Central sync after mutation failed", error instanceof Error ? error.message : String(error));
      });
    }, MUTATION_SYNC_DELAY_MS);
    this.mutationTimer.unref();
  }

  async synchronize(): Promise<void> {
    if (!this.token) return;
    if (!this.running && Date.now() < this.nextAllowedSyncAt) return;
    if (this.running) {
      this.rerunRequested = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.rerunRequested = false;
        await this.runSynchronization();
      } while (this.rerunRequested);
    })().finally(() => { this.running = null; });
    return this.running;
  }

  private async runSynchronization(): Promise<void> {
    try {
      if (!this.initialized) await this.initializeFromServer();
      await this.pullRemoteChanges();
      this.ensureDirtyTracking();
      // Com os gatilhos de linhas alteradas, o envio confere so o que mudou. A
      // varredura completa fica para a primeira vez, para quando os gatilhos
      // nao puderam ser criados e como rede de seguranca a cada hora.
      const fullScanDue = !this.dirtyTrackingReady || Date.now() - this.lastLocalScanAt >= LOCAL_SAFETY_SCAN_INTERVAL_MS;
      const shouldScanLocal = fullScanDue || (this.dirtyTrackingReady ? this.hasDirtyRows() : this.localScanPending);
      if (shouldScanLocal) {
        // Limpa antes do envio: se outra mutacao acontecer enquanto a rede esta
        // ocupada, scheduleSynchronization marca novamente e pede outro ciclo.
        this.localScanPending = false;
        try {
          await this.pushLocalChanges(fullScanDue);
          if (fullScanDue) this.lastLocalScanAt = Date.now();
        } catch (error) {
          this.localScanPending = true;
          throw error;
        }
      }
      await this.pullRemoteChanges();
      this.db.prepare("UPDATE central_sync_state SET last_success_at = ?, last_error = NULL WHERE singleton = 1").run(new Date().toISOString());
      this.consecutiveFailures = 0;
      this.nextAllowedSyncAt = 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.db.prepare("UPDATE central_sync_state SET last_error = ? WHERE singleton = 1").run(message.slice(0, 2000));
      this.consecutiveFailures += 1;
      this.nextAllowedSyncAt = Date.now() + Math.min(MAX_SYNC_BACKOFF_MS, 15_000 * (2 ** Math.min(5, this.consecutiveFailures - 1)));
      throw error;
    }
  }

  private async initializeFromServer(): Promise<void> {
    const status = await this.request<{ revision: number; sourceInstallationId: string | null; recordCount: number }>("/v1/sync/status");
    if (!status.recordCount) throw new Error("A base central ainda nao foi inicializada.");
    const localState = this.db.prepare("SELECT server_revision AS serverRevision, source_installation_id AS sourceInstallationId FROM central_sync_state WHERE singleton = 1").get() as { serverRevision: number; sourceInstallationId: string | null };
    if (localState.sourceInstallationId && localState.serverRevision > 0) {
      this.initialized = true;
      return;
    }

    const records: CentralRecord[] = [];
    let cursor: number | null = 0;
    let snapshotRevision = status.revision;
    while (cursor !== null) {
      const page: { revision: number; records: CentralRecord[]; nextCursor: number | null } = await this.request(`/v1/sync/bootstrap?cursor=${cursor}&limit=1000`);
      snapshotRevision = page.revision;
      records.push(...page.records);
      cursor = page.nextCursor;
    }

    const installationId = this.getInstallationId();
    const isSourceInstallation = Boolean(installationId && installationId === status.sourceInstallationId);
    if (!isSourceInstallation) this.replaceLocalBusinessData(records);
    this.replaceBaseline(records);
    this.db.prepare(`
      UPDATE central_sync_state SET server_revision = ?, source_installation_id = ?, last_success_at = ?, last_error = NULL WHERE singleton = 1
    `).run(snapshotRevision, status.sourceInstallationId, new Date().toISOString());
    this.initialized = true;
  }

  private async pullRemoteChanges(): Promise<void> {
    let revision = this.getServerRevision();
    let sequence = 0;
    const changes: CentralChange[] = [];
    let currentRevision = revision;
    while (true) {
      const page: { currentRevision: number; changes: CentralChange[]; next: { revision: number; sequence: number } | null } =
        await this.request(`/v1/sync/changes?after=${revision}&sequence=${sequence}&limit=1000`);
      changes.push(...page.changes);
      currentRevision = page.currentRevision;
      if (!page.next) {
        break;
      }
      revision = page.next.revision;
      sequence = page.next.sequence;
    }
    // Uma revisao pode ocupar varias paginas. Validar as chaves estrangeiras
    // por pagina rejeita temporariamente filhos cujo pai chega na pagina
    // seguinte, deixando computadores diferentes presos em revisoes distintas.
    if (changes.length) {
      const startedAt = Date.now();
      this.applyRemoteChanges(changes);
      const tables = [...new Set(changes.map((change) => change.table))].join(",");
      this.onTiming?.("aplicar-alteracoes-do-central", Date.now() - startedAt, `${changes.length} alteracao(oes): ${tables}`);
    }
    this.setServerRevision(currentRevision);
  }

  // Gatilhos do SQLite anotam cada linha inserida, alterada ou apagada nas
  // tabelas sincronizadas. Sao recriados a cada inicio porque uma migracao que
  // reconstroi a tabela apaga os gatilhos dela.
  private ensureDirtyTracking(): void {
    if (this.dirtyTrackingReady) return;
    try {
      this.db.exec(`CREATE TABLE IF NOT EXISTS central_sync_dirty_rows (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL
      )`);
      const create = this.db.transaction(() => {
        for (const table of CENTRAL_SYNCED_TABLES) {
          if (!this.tableExists(table)) continue;
          const hasId = this.columnsFor(table).has("id");
          const name = (suffix: string) => quoteIdentifier(`csd_${table}_${suffix}`.slice(0, 63));
          const target = quoteIdentifier(table);
          const mark = (ref: "NEW" | "OLD") => `INSERT INTO central_sync_dirty_rows(table_name, row_id) VALUES ('${table}', ${hasId ? `COALESCE(CAST(${ref}.id AS TEXT), '*')` : "'*'"});`;
          this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${name("i")} AFTER INSERT ON ${target} BEGIN ${mark("NEW")} END`);
          this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${name("u")} AFTER UPDATE ON ${target} BEGIN ${mark("OLD")} ${mark("NEW")} END`);
          this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${name("d")} AFTER DELETE ON ${target} BEGIN ${mark("OLD")} END`);
        }
      });
      create();
      this.dirtyTrackingReady = true;
    } catch (error) {
      log.warn("Central sync dirty tracking unavailable", error instanceof Error ? error.message : String(error));
    }
  }

  private hasDirtyRows(): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM central_sync_dirty_rows LIMIT 1").get());
  }

  private dirtyMaxSeq(): number {
    return Number((this.db.prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM central_sync_dirty_rows").get() as { seq: number }).seq);
  }

  private dirtyRowsSnapshot(): { maxSeq: number; rows: Array<{ table: string; rowId: string }> } {
    const maxSeq = this.dirtyMaxSeq();
    const rows = this.db.prepare("SELECT DISTINCT table_name AS \"table\", row_id AS rowId FROM central_sync_dirty_rows WHERE seq <= ?").all(maxSeq) as Array<{ table: string; rowId: string }>;
    return { maxSeq, rows };
  }

  private localChangesSinceBaseline(full: boolean): Array<{ table: string; key: string; operation: "UPSERT" | "DELETE"; data?: JsonRecord }> {
    const changes: Array<{ table: string; key: string; operation: "UPSERT" | "DELETE"; data?: JsonRecord }> = [];
    const compareTables = (tables?: Set<string>) => {
      const local = this.scanLocalRows(tables);
      const baselineRows = this.db.prepare("SELECT table_name AS tableName, row_key AS rowKey, row_sha256 AS sha256 FROM central_sync_baseline").all() as Array<{ tableName: string; rowKey: string; sha256: string }>;
      // Versoes anteriores sincronizavam o historico local de importacao de XML,
      // incluindo caminhos de arquivo especificos do computador. Ignore qualquer
      // baseline legado dessas tabelas para nao transforma-lo em DELETE remoto.
      const baseline = new Map(baselineRows
        .filter((row) => centralSyncedTableSet.has(row.tableName) && (!tables || tables.has(row.tableName)))
        .map((row) => [`${row.tableName}\u0000${row.rowKey}`, row.sha256]));
      for (const row of local.values()) {
        const identity = `${row.table}\u0000${row.key}`;
        if (baseline.get(identity) !== row.sha256) changes.push({ table: row.table, key: row.key, operation: "UPSERT", data: row.data });
        baseline.delete(identity);
      }
      for (const identity of baseline.keys()) {
        const separator = identity.indexOf("\u0000");
        changes.push({ table: identity.slice(0, separator), key: identity.slice(separator + 1), operation: "DELETE" });
      }
      return local.size;
    };
    if (full) {
      const startedAt = Date.now();
      const size = compareTables();
      this.onTiming?.("varredura-local-para-envio", Date.now() - startedAt, `${size} linhas`);
      return changes;
    }

    const startedAt = Date.now();
    const { rows } = this.dirtyRowsSnapshot();
    const tablesToScan = new Set<string>();
    const baselineStatement = this.db.prepare("SELECT row_sha256 AS sha256 FROM central_sync_baseline WHERE table_name = ? AND row_key = ?");
    const seen = new Set<string>();
    for (const { table, rowId } of rows) {
      if (!centralSyncedTableSet.has(table) || !this.tableExists(table)) continue;
      if (rowId === "*" || !this.columnsFor(table).has("id")) {
        tablesToScan.add(table);
        continue;
      }
      if (tablesToScan.has(table) || seen.has(`${table}\u0000${rowId}`)) continue;
      seen.add(`${table}\u0000${rowId}`);
      const raw = this.db.prepare(`SELECT * FROM ${quoteIdentifier(table)} WHERE id = ?`).get(rowId) as JsonRecord | undefined;
      const baselineHash = (baselineStatement.get(table, rowId) as { sha256: string } | undefined)?.sha256;
      if (!raw) {
        if (baselineHash !== undefined) changes.push({ table, key: rowId, operation: "DELETE" });
        continue;
      }
      const data = centralDataForTable(table, raw);
      if (rowKey(data) !== rowId) {
        tablesToScan.add(table);
        continue;
      }
      const sha256 = hashRow(data);
      if (baselineHash !== sha256) changes.push({ table, key: rowId, operation: "UPSERT", data });
    }
    if (tablesToScan.size) {
      // Mudancas de linha ja anotadas destas tabelas saem da comparacao completa.
      for (let index = changes.length - 1; index >= 0; index -= 1) if (tablesToScan.has(changes[index].table)) changes.splice(index, 1);
      compareTables(tablesToScan);
    }
    this.onTiming?.("conferencia-de-linhas-alteradas", Date.now() - startedAt, `${rows.length} anotacao(oes), ${changes.length} para enviar${tablesToScan.size ? `, tabelas varridas: ${[...tablesToScan].join(",")}` : ""}`);
    return changes;
  }

  private async pushLocalChanges(full = true): Promise<void> {
    const trackedUpTo = this.dirtyTrackingReady ? this.dirtyMaxSeq() : 0;
    const changes = this.localChangesSinceBaseline(full || !this.dirtyTrackingReady);

    for (let index = 0; index < changes.length; index += MAX_PUSH_CHANGES_PER_BATCH) {
      const batch = changes.slice(index, index + MAX_PUSH_CHANGES_PER_BATCH);
      try {
        await this.request<{ revision: number }>("/v1/sync/push", {
          method: "POST",
          body: JSON.stringify({ idempotencyKey: randomUUID(), baseRevision: this.getServerRevision(), changes: batch })
        });
      } catch (error) {
        const first = batch[0];
        throw new Error(`Falha ao enviar ${first?.table ?? "registro"}/${first?.key ?? "desconhecido"}: ${error instanceof Error ? error.message : String(error)}`);
      }
      this.updateBaselineForLocalBatch(batch);
    }
    // So apaga as anotacoes ja conferidas; o que foi alterado durante o envio
    // fica para o proximo ciclo.
    if (this.dirtyTrackingReady) this.db.prepare("DELETE FROM central_sync_dirty_rows WHERE seq <= ?").run(trackedUpTo);
  }

  private replaceLocalBusinessData(records: CentralRecord[]): void {
    this.withForeignKeysSuspended(() => {
      for (const table of [...CENTRAL_SYNCED_TABLES].reverse()) {
        if (this.tableExists(table)) this.db.prepare(`DELETE FROM ${quoteIdentifier(table)}`).run();
      }
      for (const record of records) {
        if (centralSyncedTableSet.has(record.table)) this.upsertRow(record.table, centralDataForTable(record.table, record.data));
      }
    });
  }

  private applyRemoteChanges(changes: CentralChange[]): void {
    // Uma alteracao feita neste PC ainda pode nao ter sido enviada quando o
    // pull encontra uma versao anterior da mesma linha no servidor. Aplicar
    // essa versao cegamente apaga o que o usuario acabou de salvar (por
    // exemplo, a observacao digitada antes de gerar uma confirmacao). Compara
    // o estado local com o ultimo baseline conhecido e preserva linhas sujas;
    // o push seguinte as envia usando a revisao central recem-atualizada.
    // So as linhas que chegaram precisam ser conferidas. Varrer e recalcular o
    // hash de todas as tabelas a cada alteracao remota travava o servidor do
    // site por 2-3 segundos a cada sincronizacao.
    const localRows = this.localRowsForChanges(changes);
    const baselineStatement = this.db.prepare("SELECT row_sha256 AS sha256 FROM central_sync_baseline WHERE table_name = ? AND row_key = ?");
    const locallyDirty = new Set<string>();
    for (const change of changes) {
      const identity = `${change.table}\u0000${change.key}`;
      const local = localRows.get(identity);
      const baselineHash = (baselineStatement.get(change.table, change.key) as { sha256: string } | undefined)?.sha256;
      if ((local && local.sha256 !== baselineHash) || (!local && baselineHash !== undefined)) locallyDirty.add(identity);
    }

    this.withForeignKeysSuspended(() => {
      for (const change of changes) {
        if (!centralSyncedTableSet.has(change.table)) continue;
        if (locallyDirty.has(`${change.table}\u0000${change.key}`)) continue;
        if (change.operation === "UPSERT" && change.data) this.upsertRow(change.table, centralDataForTable(change.table, change.data));
        else this.deleteRow(change.table, change.key);
      }
    });
    const statement = this.db.prepare(`
      INSERT INTO central_sync_baseline(table_name, row_key, row_sha256) VALUES (?, ?, ?)
      ON CONFLICT(table_name, row_key) DO UPDATE SET row_sha256 = excluded.row_sha256
    `);
    const remove = this.db.prepare("DELETE FROM central_sync_baseline WHERE table_name = ? AND row_key = ?");
    const update = this.db.transaction(() => {
      for (const change of changes) {
        if (!centralSyncedTableSet.has(change.table)) continue;
        if (change.operation === "DELETE") remove.run(change.table, change.key);
        else statement.run(change.table, change.key, hashRow(centralDataForTable(change.table, change.data ?? {})));
      }
    });
    update();
  }

  private withForeignKeysSuspended(callback: () => void): void {
    this.db.pragma("foreign_keys = OFF");
    try {
      const transaction = this.db.transaction(() => {
        callback();
        const violations = (this.db.pragma("foreign_key_check") as Array<{ table: string; parent: string }>)
          .filter((item) => !localOnlyRelationshipSet.has(`${item.table}\u0000${item.parent}`));
        if (violations.length) {
          const relationships = [...new Set(violations.map((item) => `${item.table} -> ${item.parent}`))].join(", ");
          throw new Error(`A sincronizacao produziria ${violations.length} violacao(oes) de relacionamento: ${relationships}.`);
        }
      });
      transaction();
    } finally {
      this.db.pragma("foreign_keys = ON");
    }
  }

  private upsertRow(table: string, data: JsonRecord): void {
    if (!this.tableExists(table)) return;
    const allowed = this.columnsFor(table);
    const entries = Object.entries(data).filter(([column]) => allowed.has(column));
    if (!entries.length) return;
    const columns = entries.map(([column]) => quoteIdentifier(column));
    const placeholders = entries.map(() => "?");
    this.db.prepare(`INSERT OR REPLACE INTO ${quoteIdentifier(table)} (${columns.join(",")}) VALUES (${placeholders.join(",")})`)
      .run(...entries.map(([, value]) => sqliteValue(value)));
  }

  private deleteRow(table: string, key: string): void {
    if (!this.tableExists(table)) return;
    const columns = this.columnsFor(table);
    if (columns.has("id")) {
      this.db.prepare(`DELETE FROM ${quoteIdentifier(table)} WHERE id = ?`).run(key);
      return;
    }
    const match = (this.db.prepare(`SELECT * FROM ${quoteIdentifier(table)}`).all() as JsonRecord[])
      .find((row) => rowKey(normalizedRow(row)) === key);
    if (!match) return;
    const primaryKeys = this.primaryKeysFor(table);
    if (!primaryKeys.length) throw new Error(`Tabela ${table} sem chave primaria sincronizavel.`);
    this.db.prepare(`DELETE FROM ${quoteIdentifier(table)} WHERE ${primaryKeys.map((column) => `${quoteIdentifier(column)} = ?`).join(" AND ")}`)
      .run(...primaryKeys.map((column) => match[column]));
  }

  private localRowsForChanges(changes: CentralChange[]): Map<string, LocalRow> {
    const result = new Map<string, LocalRow>();
    const tablesToScan = new Set<string>();
    for (const change of changes) {
      if (!centralSyncedTableSet.has(change.table) || !this.tableExists(change.table)) continue;
      if (!this.columnsFor(change.table).has("id")) {
        tablesToScan.add(change.table);
        continue;
      }
      const raw = this.db.prepare(`SELECT * FROM ${quoteIdentifier(change.table)} WHERE id = ?`).get(change.key) as JsonRecord | undefined;
      if (!raw) continue;
      const data = centralDataForTable(change.table, raw);
      const key = rowKey(data);
      if (key !== change.key) {
        tablesToScan.add(change.table);
        continue;
      }
      result.set(`${change.table}\u0000${key}`, { table: change.table, key, data, sha256: hashRow(data) });
    }
    if (tablesToScan.size) {
      for (const [identity, row] of this.scanLocalRows(tablesToScan)) result.set(identity, row);
    }
    return result;
  }

  private scanLocalRows(only?: Set<string>): Map<string, LocalRow> {
    const result = new Map<string, LocalRow>();
    for (const table of CENTRAL_SYNCED_TABLES) {
      if (only && !only.has(table)) continue;
      if (!this.tableExists(table)) continue;
      for (const raw of this.db.prepare(`SELECT * FROM ${quoteIdentifier(table)}`).all() as JsonRecord[]) {
        const data = centralDataForTable(table, raw);
        const key = rowKey(data);
        result.set(`${table}\u0000${key}`, { table, key, data, sha256: hashRow(data) });
      }
    }
    return result;
  }

  private replaceBaseline(records: CentralRecord[]): void {
    const insert = this.db.prepare("INSERT INTO central_sync_baseline(table_name, row_key, row_sha256) VALUES (?, ?, ?)");
    const transaction = this.db.transaction(() => {
      this.db.prepare("DELETE FROM central_sync_baseline").run();
      for (const record of records) {
        if (centralSyncedTableSet.has(record.table)) {
          insert.run(record.table, record.key, hashRow(centralDataForTable(record.table, record.data)));
        }
      }
    });
    transaction();
  }

  private updateBaselineForLocalBatch(changes: Array<{ table: string; key: string; operation: "UPSERT" | "DELETE"; data?: JsonRecord }>): void {
    const upsert = this.db.prepare(`INSERT INTO central_sync_baseline(table_name, row_key, row_sha256) VALUES (?, ?, ?)
      ON CONFLICT(table_name, row_key) DO UPDATE SET row_sha256 = excluded.row_sha256`);
    const remove = this.db.prepare("DELETE FROM central_sync_baseline WHERE table_name = ? AND row_key = ?");
    const transaction = this.db.transaction(() => {
      for (const change of changes) {
        if (change.operation === "DELETE") remove.run(change.table, change.key);
        else upsert.run(change.table, change.key, hashRow(change.data ?? {}));
      }
    });
    transaction();
  }

  private columnsFor(table: string): Set<string> {
    const cached = this.tableColumns.get(table);
    if (cached) return cached;
    const columns = new Set((this.db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all() as Array<{ name: string }>).map((column) => column.name));
    this.tableColumns.set(table, columns);
    return columns;
  }

  private primaryKeysFor(table: string): string[] {
    const cached = this.primaryKeys.get(table);
    if (cached) return cached;
    const keys = (this.db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all() as Array<{ name: string; pk: number }>)
      .filter((column) => column.pk > 0).sort((left, right) => left.pk - right.pk).map((column) => column.name);
    this.primaryKeys.set(table, keys);
    return keys;
  }

  private tableExists(table: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
  }

  private getInstallationId(): string | null {
    if (!this.tableExists("installation_profiles")) return null;
    const row = this.db.prepare("SELECT id FROM installation_profiles ORDER BY created_at LIMIT 1").get() as { id: string } | undefined;
    return row?.id ?? null;
  }

  private getServerRevision(): number {
    const row = this.db.prepare("SELECT server_revision AS revision FROM central_sync_state WHERE singleton = 1").get() as { revision: number };
    return Number(row.revision);
  }

  private hasUsableLocalSnapshot(): boolean {
    const row = this.db.prepare(`
      SELECT server_revision AS revision, last_success_at AS lastSuccessAt
      FROM central_sync_state WHERE singleton = 1
    `).get() as { revision: number; lastSuccessAt: string | null };
    return Number(row.revision) > 0 && Boolean(row.lastSuccessAt);
  }

  private setServerRevision(revision: number): void {
    this.db.prepare("UPDATE central_sync_state SET server_revision = ? WHERE singleton = 1").run(revision);
  }

  private async request<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
    const send = async (): Promise<Response> => {
      const headers = new Headers(init.headers);
      headers.set("content-type", "application/json");
      if (authenticated) {
        if (!this.token) throw new Error("Sessao central ausente.");
        headers.set("authorization", `Bearer ${this.token}`);
      }
      const requestInit = { ...init, headers };
      if (requestInit.method && requestInit.method !== "GET" && requestInit.body === undefined) requestInit.body = "{}";
      try {
        return await fetch(`${API_URL}${path}`, requestInit);
      } catch (error) {
        // Leituras sao seguras para repetir; a conexao deste computador com o
        // servidor apresenta quedas curtas e uma nova tentativa costuma bastar.
        if (requestInit.method && requestInit.method !== "GET") throw error;
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        return fetch(`${API_URL}${path}`, requestInit);
      }
    };
    let response = await send();
    if (authenticated && response.status === 401 && this.loginCredentials) {
      await this.reauthenticate();
      response = await send();
    }
    const text = await response.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; }
    catch { body = { message: text }; }
    if (!response.ok) {
      const detail = body && typeof body === "object" && "message" in body ? String((body as { message: unknown }).message) : text;
      throw new Error(`Servidor central (${response.status}) em ${path}: ${detail || "falha na requisicao"}`);
    }
    return body as T;
  }

  private async reauthenticate(): Promise<void> {
    if (this.reauthentication) return this.reauthentication;
    const credentials = this.loginCredentials;
    if (!credentials) throw new Error("Sessao central expirada. Entre novamente.");
    const attempt = (async () => {
      const installationId = this.getInstallationId() ?? `unconfigured-${randomUUID()}`;
      const response = await this.request<{ token: string }>("/v1/session/login", {
        method: "POST",
        body: JSON.stringify({
          username: credentials.username,
          password: credentials.password,
          device: { installationId, displayName: "Operacoes Cafe Desktop", platform: process.platform, appVersion: this.appVersion }
        })
      }, false);
      // Se o usuario saiu ou iniciou outra sessao durante a requisicao, a
      // resposta antiga nao pode reabrir silenciosamente a sessao encerrada.
      if (this.loginCredentials === credentials) {
        this.token = response.token;
        log.info("Central session renewed automatically");
      }
    })();
    this.reauthentication = attempt;
    try {
      await attempt;
    } finally {
      if (this.reauthentication === attempt) this.reauthentication = null;
    }
  }
}

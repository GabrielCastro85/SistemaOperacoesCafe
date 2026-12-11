import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import type pg from "pg";
import { z } from "zod";
import { diffModels, type FinanceEvent } from "./diff.js";
import { brazilDay, clientMovements, DATE_LOOKAHEAD_DAYS, DATE_LOOKBACK_DAYS, eventDays } from "./eventDates.js";
import { GoogleSheetsReader, loadServiceAccountKey, type SheetGrid } from "./googleClient.js";
import { parseFinanceSheet, type FinanceSheetModel, type SheetIssue } from "./parser.js";

// Planilha Financeiro: le a planilha do financeiro (Google Sheets) a cada
// poucos minutos, guarda o historico e responde as consultas da tela. So'
// consulta: nao escreve na planilha nem em nenhuma tabela do resto do sistema.

export interface FinanceSheetSettings {
  spreadsheetId: string;
  organizationId: string;
  credentialsBase64?: string;
  credentialsFile?: string;
  syncMinutes: number;
}

export interface FinanceSheetActor { username: string }

type Logger = { info: (data: object, message?: string) => void; warn: (data: object, message?: string) => void; error: (data: object, message?: string) => void };
type Trigger = "SCHEDULE" | "MANUAL" | "STARTUP";
type SyncOutcome = { status: "UNCHANGED" | "PUBLISHED" | "REJECTED" | "FAILED" | "BUSY"; message?: string };
type Balances = {
  at: string;
  bankCents: number;
  pendingCents: number;
  daeCents: number;
  companyCents: number;
  accounts: Record<string, { name: string; cents: number }>;
};

// Datas da tela sao do horario de Brasilia (sem horario de verao desde 2019).
const BRT_OFFSET = "-03:00";
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
const MANUAL_COOLDOWN_MS = 20_000;
const EVENT_BATCH = 400;

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("overview"), date: dateSchema.optional() }),
  z.object({ action: z.literal("refresh") }),
  z.object({ action: z.literal("account"), key: z.string().min(1).max(40) }),
  z.object({ action: z.literal("period"), from: dateSchema, to: dateSchema, accountKey: z.string().max(40).optional() }),
  z.object({ action: z.literal("runs") })
]);

export class FinanceSheetAccessError extends Error {}

function balancesOf(model: FinanceSheetModel, at: string): Balances {
  return {
    at,
    bankCents: model.totals.bankCents,
    pendingCents: model.totals.pendingCents,
    daeCents: model.totals.daeCents,
    companyCents: model.totals.companyCents,
    accounts: Object.fromEntries(model.accounts.map((account) => [account.key, { name: account.displayName, cents: account.balanceCents }]))
  };
}

function snapshotOf(grid: SheetGrid): { sha256: string; gzip: Buffer } {
  const json = JSON.stringify({ title: grid.title, hidden: grid.hidden, values: grid.values, formulas: grid.formulas });
  return { sha256: createHash("sha256").update(json).digest("hex"), gzip: gzipSync(json) };
}

function entryCount(model: FinanceSheetModel): number {
  return model.accounts.reduce((total, account) => total + account.entries.length, 0);
}

export function createFinanceSheetModule(pool: pg.Pool, settings: FinanceSheetSettings, log: Logger) {
  const key = loadServiceAccountKey({ base64: settings.credentialsBase64, file: settings.credentialsFile });
  if (!key) throw new Error("Planilha Financeiro: credencial do Google ausente.");
  const reader = new GoogleSheetsReader(key);
  const sourceId = `${settings.organizationId}:${settings.spreadsheetId}`;
  let running: Promise<SyncOutcome> | null = null;
  let timer: NodeJS.Timeout | null = null;
  let lastManualAt = 0;

  async function publishedModel(client: pg.PoolClient | pg.Pool): Promise<{ model: FinanceSheetModel; runId: number; publishedAt: string } | null> {
    const row = (await client.query<{ model: FinanceSheetModel; run_id: string; published_at: Date }>(
      "SELECT model, run_id, published_at FROM finance_sheet_published WHERE source_id = $1", [sourceId]
    )).rows[0];
    return row ? { model: row.model, runId: Number(row.run_id), publishedAt: row.published_at.toISOString() } : null;
  }

  async function markCheck(ok: boolean, error: string | null, file: { version: string | null; modifiedAt: string | null }, success: boolean): Promise<void> {
    await pool.query(`
      INSERT INTO finance_sheet_state (source_id, organization_id, last_checked_at, last_check_ok, last_error, last_success_at, file_version, file_modified_at)
      VALUES ($1, $2, now(), $3, $4, CASE WHEN $5 THEN now() END, $6, $7)
      ON CONFLICT (source_id) DO UPDATE SET
        last_checked_at = now(),
        last_check_ok = EXCLUDED.last_check_ok,
        last_error = EXCLUDED.last_error,
        last_success_at = CASE WHEN $5 THEN now() ELSE finance_sheet_state.last_success_at END,
        file_version = COALESCE(EXCLUDED.file_version, finance_sheet_state.file_version),
        file_modified_at = COALESCE(EXCLUDED.file_modified_at, finance_sheet_state.file_modified_at)
    `, [sourceId, settings.organizationId, ok, error, success, file.version, file.modifiedAt]);
  }

  async function insertEvents(client: pg.PoolClient, runId: number, observedAt: string, previousObservedAt: string | null, events: FinanceEvent[]): Promise<void> {
    for (let start = 0; start < events.length; start += EVENT_BATCH) {
      const slice = events.slice(start, start + EVENT_BATCH);
      const params: unknown[] = [];
      const rows = slice.map((event) => {
        const values = [sourceId, settings.organizationId, runId, observedAt, previousObservedAt, event.kind, event.category, event.sheetGid ?? null, event.sheetTitle ?? null,
          event.row ?? null, event.accountKey ?? null, event.accountName ?? null, event.amountCents ?? null, event.previousAmountCents ?? null, event.description ?? null,
          event.details ? JSON.stringify(event.details) : null];
        const placeholders = values.map((value) => { params.push(value); return `$${params.length}`; });
        return `(${placeholders.join(",")})`;
      });
      await client.query(`INSERT INTO finance_sheet_events (source_id, organization_id, run_id, observed_at, previous_observed_at, kind, category, sheet_gid, sheet_title,
        row_number, account_key, account_name, amount_cents, previous_amount_cents, description, details) VALUES ${rows.join(",")}`, params);
    }
  }

  async function syncOnce(trigger: Trigger): Promise<SyncOutcome> {
    const lockClient = await pool.connect();
    let locked = false;
    try {
      locked = Boolean((await lockClient.query<{ locked: boolean }>("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [`finance_sheet:${sourceId}`])).rows[0]?.locked);
      if (!locked) return { status: "BUSY" };
      let file: { version: string | null; modifiedAt: string | null } = { version: null, modifiedAt: null };
      const extraIssues: SheetIssue[] = [];
      try {
        const info = await reader.fileInfo(settings.spreadsheetId);
        file = { version: info.version, modifiedAt: info.modifiedTime };
        if (info.canEdit) extraIssues.push({ severity: "WARN", code: "ROBOT_CAN_EDIT", message: "A conta de leitura tem permissão de edição na planilha; o certo é compartilhar como Leitor." });
      } catch (error) {
        // Sem a data de modificacao, le a planilha inteira mesmo.
        log.warn({ err: (error as Error).message }, "Planilha Financeiro: sem dados do arquivo no Drive");
      }
      const state = (await pool.query<{ file_version: string | null; last_success_at: Date | null }>(
        "SELECT file_version, last_success_at FROM finance_sheet_state WHERE source_id = $1", [sourceId]
      )).rows[0];
      const published = await publishedModel(pool);
      if (trigger === "SCHEDULE" && published && file.version && state?.file_version === file.version && state.last_success_at) {
        await markCheck(true, null, file, true);
        return { status: "UNCHANGED" };
      }

      const runId = Number((await pool.query<{ id: string }>(
        "INSERT INTO finance_sheet_sync_runs (source_id, organization_id, trigger, status, file_version, file_modified_at) VALUES ($1, $2, $3, 'RUNNING', $4, $5) RETURNING id",
        [sourceId, settings.organizationId, trigger, file.version, file.modifiedAt]
      )).rows[0].id);
      try {
        const grids = await reader.readAll(settings.spreadsheetId);
        const model = parseFinanceSheet(grids);
        model.issues.unshift(...extraIssues);
        if (published) {
          const before = entryCount(published.model);
          const after = entryCount(model);
          if (before >= 200 && after < before * 0.5) {
            model.issues.unshift({ severity: "BLOCK", code: "SUDDEN_DROP", message: `Os lançamentos caíram de ${before} para ${after} de uma leitura para outra; a leitura foi segurada até alguém conferir.` });
          }
        }
        const blocking = model.issues.filter((issue) => issue.severity === "BLOCK");
        if (blocking.length) {
          await pool.query("UPDATE finance_sheet_sync_runs SET status = 'REJECTED', finished_at = now(), issues = $2 WHERE id = $1", [runId, JSON.stringify(model.issues)]);
          await markCheck(false, blocking.map((issue) => issue.message).join(" "), file, false);
          log.warn({ runId, issues: blocking.map((issue) => issue.code) }, "Planilha Financeiro: leitura recusada pelas validacoes");
          return { status: "REJECTED", message: blocking[0].message };
        }
        const observedAt = new Date().toISOString();
        const events = diffModels(published?.model ?? null, model, observedAt);
        const manifest: Record<string, string> = {};
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          for (const grid of grids) {
            const snapshot = snapshotOf(grid);
            manifest[String(grid.gid)] = snapshot.sha256;
            await client.query(
              "INSERT INTO finance_sheet_snapshots (source_id, sheet_gid, sha256, first_run_id, content_gzip) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
              [sourceId, grid.gid, snapshot.sha256, runId, snapshot.gzip]
            );
          }
          await insertEvents(client, runId, observedAt, state?.last_success_at?.toISOString() ?? null, events);
          await client.query(`UPDATE finance_sheet_sync_runs SET status = 'PUBLISHED', finished_at = now(), manifest = $2, balances = $3, issues = $4,
            event_count = $5, is_baseline = $6 WHERE id = $1`,
          [runId, JSON.stringify(manifest), JSON.stringify(balancesOf(model, observedAt)), JSON.stringify(model.issues), events.length, !published]);
          await client.query(`
            INSERT INTO finance_sheet_published (source_id, organization_id, run_id, published_at, file_modified_at, model)
            VALUES ($1, $2, $3, now(), $4, $5)
            ON CONFLICT (source_id) DO UPDATE SET run_id = EXCLUDED.run_id, published_at = now(), file_modified_at = EXCLUDED.file_modified_at, model = EXCLUDED.model
          `, [sourceId, settings.organizationId, runId, file.modifiedAt, JSON.stringify(model)]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {
          client.release();
        }
        await markCheck(true, null, file, true);
        log.info({ runId, events: events.length, baseline: !published }, "Planilha Financeiro: leitura publicada");
        return { status: "PUBLISHED" };
      } catch (error) {
        const message = (error as Error).message.slice(0, 500);
        await pool.query("UPDATE finance_sheet_sync_runs SET status = 'FAILED', finished_at = now(), error = $2 WHERE id = $1", [runId, message]);
        await markCheck(false, message, file, false);
        log.error({ runId, err: message }, "Planilha Financeiro: falha na leitura (a ultima versao valida continua valendo)");
        return { status: "FAILED", message };
      }
    } catch (error) {
      const message = (error as Error).message.slice(0, 500);
      await markCheck(false, message, { version: null, modifiedAt: null }, false).catch(() => undefined);
      log.error({ err: message }, "Planilha Financeiro: falha ao verificar a planilha");
      return { status: "FAILED", message };
    } finally {
      if (locked) await lockClient.query("SELECT pg_advisory_unlock(hashtext($1))", [`finance_sheet:${sourceId}`]).catch(() => undefined);
      lockClient.release();
    }
  }

  function sync(trigger: Trigger): Promise<SyncOutcome> {
    running ??= syncOnce(trigger).finally(() => { running = null; });
    return running;
  }

  async function overview() {
    const [published, stateRow, baselineRow] = await Promise.all([
      publishedModel(pool),
      pool.query<{ last_checked_at: Date | null; last_check_ok: boolean | null; last_error: string | null; last_success_at: Date | null; file_modified_at: Date | null }>(
        "SELECT last_checked_at, last_check_ok, last_error, last_success_at, file_modified_at FROM finance_sheet_state WHERE source_id = $1", [sourceId]
      ),
      pool.query<{ at: Date | null }>("SELECT min(finished_at) AS at FROM finance_sheet_sync_runs WHERE source_id = $1 AND status = 'PUBLISHED'", [sourceId])
    ]);
    const state = stateRow.rows[0];
    const lastSuccess = state?.last_success_at?.getTime() ?? 0;
    const status = {
      lastCheckedAt: state?.last_checked_at?.toISOString() ?? null,
      lastCheckOk: state?.last_check_ok ?? null,
      lastError: state?.last_error ?? null,
      lastSuccessAt: state?.last_success_at?.toISOString() ?? null,
      fileModifiedAt: state?.file_modified_at?.toISOString() ?? null,
      publishedAt: published?.publishedAt ?? null,
      historyStartsAt: baselineRow.rows[0]?.at?.toISOString() ?? null,
      stale: !lastSuccess || Date.now() - lastSuccess > STALE_AFTER_MS,
      syncMinutes: settings.syncMinutes
    };
    if (!published) return { configured: true, status, data: null };
    return { configured: true, status, data: overviewData(published.model) };
  }

  function overviewData(model: FinanceSheetModel) {
    const lastActivity = (entries: Array<{ firstSeenAt?: string | null }>) =>
      entries.reduce<string | null>((latest, entry) => (entry.firstSeenAt && (!latest || entry.firstSeenAt > latest) ? entry.firstSeenAt : latest), null);
    return {
        totals: model.totals,
        bankLines: model.bankLines,
        pendingReceipts: model.pendingReceipts,
        daeLines: model.daeLines,
        accounts: model.accounts.map((account) => ({
          key: account.key,
          title: account.title,
          displayName: account.displayName,
          hidden: account.hidden,
          balanceCents: account.balanceCents,
          sheetBalanceCents: account.sheetBalanceCents,
          balanceMatchesSheet: account.balanceMatchesSheet,
          referencedInSummary: account.referencedInSummary,
          creditCount: account.creditCount,
          debitCount: account.debitCount,
          lastRow: account.lastRow,
          lastActivityAt: lastActivity(account.entries)
        })),
        sheets: model.sheets,
        issues: model.issues
    };
  }

  // Planilha como estava no fim de um dia: remonta a ultima leitura publicada
  // daquele dia a partir das copias das abas guardadas em cada leitura.
  const rebuilt = new Map<number, FinanceSheetModel>();
  async function overviewAt(date: string) {
    const base = await overview();
    const endExclusive = new Date(new Date(`${date}T00:00:00${BRT_OFFSET}`).getTime() + 86_400_000).toISOString();
    const run = (await pool.query<{ id: string; finished_at: Date; manifest: Record<string, string> }>(
      `SELECT id, finished_at, manifest FROM finance_sheet_sync_runs WHERE source_id = $1 AND status = 'PUBLISHED' AND finished_at < $2 ORDER BY finished_at DESC LIMIT 1`,
      [sourceId, endExclusive]
    )).rows[0];
    if (!run) return { ...base, asOf: { date, runAt: null }, data: null };
    const runId = Number(run.id);
    const runAt = run.finished_at.toISOString();
    let model = rebuilt.get(runId);
    if (!model) {
      const hashes = Object.values(run.manifest);
      const rows = (await pool.query<{ sheet_gid: string | number; sha256: string; content_gzip: Buffer }>(
        "SELECT sheet_gid, sha256, content_gzip FROM finance_sheet_snapshots WHERE source_id = $1 AND sha256 = ANY($2::text[])", [sourceId, hashes]
      )).rows;
      const byKey = new Map(rows.map((row) => [`${row.sheet_gid}:${row.sha256}`, row.content_gzip]));
      const published = await publishedModel(pool);
      const order = new Map((published?.model.sheets ?? []).map((sheet, index) => [String(sheet.gid), index]));
      const gids = Object.keys(run.manifest).sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6));
      const grids: SheetGrid[] = gids.map((gid) => {
        const gzip = byKey.get(`${gid}:${run.manifest[gid]}`);
        if (!gzip) throw new FinanceSheetAccessError("A cópia da planilha daquele dia está incompleta.");
        const content = JSON.parse(gunzipSync(gzip).toString("utf8")) as { title: string; hidden: boolean; values: unknown[][]; formulas: unknown[][] };
        return { gid: Number(gid), title: content.title, hidden: content.hidden, rowCount: content.values.length, values: content.values, formulas: content.formulas };
      });
      model = parseFinanceSheet(grids, { today: brazilDay(runAt) });
      // "Mexeu em": aproveita quando cada lancamento foi visto pela primeira vez.
      if (published) diffModels(published.model, model, runAt);
      for (const account of model.accounts) for (const entry of account.entries) if (entry.firstSeenAt && entry.firstSeenAt > runAt) entry.firstSeenAt = null;
      rebuilt.set(runId, model);
      if (rebuilt.size > 20) rebuilt.delete(rebuilt.keys().next().value as number);
    }
    return { ...base, asOf: { date, runAt }, data: overviewData(model) };
  }

  async function account(keyValue: string) {
    const published = await publishedModel(pool);
    const found = published?.model.accounts.find((item) => item.key === keyValue);
    if (!found) throw new FinanceSheetAccessError("Cliente não encontrado na planilha.");
    return { account: found, spreadsheetId: settings.spreadsheetId };
  }

  async function balancesAt(instant: string): Promise<Balances | null> {
    const row = (await pool.query<{ balances: Balances }>(
      `SELECT balances FROM finance_sheet_sync_runs WHERE source_id = $1 AND status = 'PUBLISHED' AND finished_at <= $2 ORDER BY finished_at DESC LIMIT 1`,
      [sourceId, instant]
    )).rows[0];
    return row?.balances ?? null;
  }

  async function period(from: string, to: string, accountKey?: string) {
    if (from > to) throw new FinanceSheetAccessError("A data inicial é depois da final.");
    const start = new Date(`${from}T00:00:00${BRT_OFFSET}`).toISOString();
    const endExclusive = new Date(new Date(`${to}T00:00:00${BRT_OFFSET}`).getTime() + 86_400_000).toISOString();
    // Lancamento novo pode ter data digitada de outro dia: busca uma janela maior e filtra pelo dia certo abaixo.
    const wideStart = new Date(Date.parse(start) - DATE_LOOKAHEAD_DAYS * 86_400_000).toISOString();
    const wideEnd = new Date(Date.parse(endExclusive) + DATE_LOOKBACK_DAYS * 86_400_000).toISOString();
    const params: unknown[] = [sourceId, start, endExclusive, wideStart, wideEnd];
    const accountFilter = accountKey ? (params.push(accountKey), ` AND account_key = ${params.length}`) : "";
    const [events, opening, closing, baselineRow, published] = await Promise.all([
      pool.query(`SELECT id, observed_at, previous_observed_at, kind, category, sheet_title, row_number, account_key, account_name, amount_cents, previous_amount_cents, description, details
        FROM finance_sheet_events WHERE source_id = $1
          AND ((observed_at >= $2 AND observed_at < $3) OR (kind = 'ENTRY_ADDED' AND observed_at >= $4 AND observed_at < $5))${accountFilter}
        ORDER BY observed_at, id`, params),
      balancesAt(start),
      balancesAt(endExclusive),
      pool.query<{ at: Date | null }>("SELECT min(finished_at) AS at FROM finance_sheet_sync_runs WHERE source_id = $1 AND status = 'PUBLISHED'", [sourceId]),
      publishedModel(pool)
    ]);
    const allRows = events.rows.map((row: Record<string, unknown>) => ({
      id: Number(row.id),
      observedAt: (row.observed_at as Date).toISOString(),
      previousObservedAt: row.previous_observed_at ? (row.previous_observed_at as Date).toISOString() : null,
      kind: row.kind as string,
      category: row.category as string,
      sheetTitle: row.sheet_title as string | null,
      row: row.row_number as number | null,
      accountKey: row.account_key as string | null,
      accountName: row.account_name as string | null,
      amountCents: row.amount_cents === null ? null : Number(row.amount_cents),
      previousAmountCents: row.previous_amount_cents === null ? null : Number(row.previous_amount_cents),
      description: row.description as string | null,
      details: row.details as Record<string, unknown> | null
    }));
    const days = eventDays(allRows, published?.model ?? null);
    const rows = allRows
      .map((event, index) => ({ ...event, ...days[index] }))
      .filter((event) => event.day >= from && event.day <= to)
      .sort((a, b) => (a.day === b.day ? a.observedAt.localeCompare(b.observedAt) || a.id - b.id : a.day.localeCompare(b.day)));
    const pick = (predicate: (event: typeof rows[number]) => boolean) => {
      const selected = rows.filter(predicate);
      return { count: selected.length, cents: selected.reduce((total, event) => total + (event.amountCents ?? 0), 0) };
    };
    const added = (category: string) => (event: typeof rows[number]) => event.kind === "ENTRY_ADDED" && event.category === category;
    const historyStartsAt = baselineRow.rows[0]?.at?.toISOString() ?? null;
    return {
      from,
      to,
      historyStartsAt,
      partial: !historyStartsAt || historyStartsAt > start,
      summary: {
        payments: pick(added("PAYMENT")),
        receipts: pick((event) => (event.kind === "PENDING_ADDED") || (event.kind === "ENTRY_ADDED" && event.category === "RECEIPT")),
        allocations: pick(added("RECEIPT_ALLOCATED")),
        companyCharges: pick(added("COMPANY_CHARGE")),
        daes: pick((event) => event.kind === "DAE_ADDED"),
        daesSettled: pick((event) => event.kind === "DAE_REMOVED"),
        corrections: pick((event) => event.kind === "ENTRY_REMOVED" || event.kind === "ENTRY_CHANGED"),
        bankUpdates: pick((event) => event.kind === "BANK_BALANCE"),
        undated: pick((event) => event.kind === "ENTRY_ADDED" && event.undated)
      },
      opening,
      closing,
      // Saldo de cada cliente no fim do periodo (leitura daquele momento).
      clients: clientMovements(published?.model ?? null, from, to, accountKey).map((item) => ({ ...item, balanceCents: closing ? closing.accounts[item.key]?.cents ?? null : item.balanceCents })),
      events: rows
    };
  }

  async function runs() {
    const result = await pool.query(`SELECT id, started_at, finished_at, trigger, status, event_count, is_baseline, error,
      (SELECT count(*) FROM jsonb_array_elements(issues) issue WHERE issue->>'severity' <> 'INFO')::int AS warnings
      FROM finance_sheet_sync_runs WHERE source_id = $1 ORDER BY started_at DESC LIMIT 40`, [sourceId]);
    return result.rows.map((row: Record<string, unknown>) => ({
      id: Number(row.id),
      startedAt: (row.started_at as Date).toISOString(),
      finishedAt: row.finished_at ? (row.finished_at as Date).toISOString() : null,
      trigger: row.trigger,
      status: row.status,
      eventCount: row.event_count,
      isBaseline: row.is_baseline,
      warnings: row.warnings,
      error: row.error
    }));
  }

  async function invoke(actor: FinanceSheetActor, payload: unknown): Promise<unknown> {
    const input = actions.parse(payload);
    switch (input.action) {
      case "overview": return input.date ? overviewAt(input.date) : overview();
      case "account": return account(input.key);
      case "period": return period(input.from, input.to, input.accountKey);
      case "runs": return runs();
      case "refresh": {
        if (Date.now() - lastManualAt >= MANUAL_COOLDOWN_MS) {
          lastManualAt = Date.now();
          log.info({ user: actor.username }, "Planilha Financeiro: atualizacao pedida na tela");
          const outcome = await sync("MANUAL");
          return { outcome, overview: await overview() };
        }
        return { outcome: { status: "BUSY", message: "Atualizada agora há pouco. Tente de novo em alguns segundos." }, overview: await overview() };
      }
    }
  }

  return {
    sourceId,
    invoke,
    sync,
    start(): void {
      if (timer) return;
      const first = setTimeout(() => { void sync("STARTUP"); }, 15_000);
      first.unref?.();
      timer = setInterval(() => { void sync("SCHEDULE"); }, settings.syncMinutes * 60_000);
      timer.unref?.();
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    }
  };
}

export type FinanceSheetModule = ReturnType<typeof createFinanceSheetModule>;

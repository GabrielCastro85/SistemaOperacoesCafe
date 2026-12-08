import type { ClientAccount, FinanceSheetModel, LedgerEntry, SummaryLine } from "./parser.js";

// Compara duas leituras da planilha e diz o que mudou. Como os lancamentos nao
// tem identificador nem data, cada aba e' comparada como uma sequencia
// (alinhamento pelo maior trecho em comum): linhas novas, removidas ou
// alteradas, mesmo quando o financeiro insere uma linha no meio.

export type FinanceEventKind =
  | "ENTRY_ADDED" | "ENTRY_REMOVED" | "ENTRY_CHANGED"
  | "ACCOUNT_ADDED" | "ACCOUNT_REMOVED"
  | "BANK_BALANCE"
  | "PENDING_ADDED" | "PENDING_REMOVED"
  | "DAE_ADDED" | "DAE_REMOVED";

export interface FinanceEvent {
  kind: FinanceEventKind;
  category: string;
  sheetGid?: number | null;
  sheetTitle?: string | null;
  row?: number | null;
  accountKey?: string | null;
  accountName?: string | null;
  amountCents?: number | null;
  previousAmountCents?: number | null;
  description?: string | null;
  details?: Record<string, unknown>;
}

const MAX_LCS_CELLS = 6_000_000;

const normalize = (value: unknown): string => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
export const signature = (entry: LedgerEntry): string => `${entry.kind}|${entry.amountCents}|${normalize(entry.description)}`;

type Step = { type: "same"; oldIndex: number; newIndex: number } | { type: "hunk"; removed: number[]; added: number[] };

// Alinha duas sequencias: prefixo e sufixo iguais saem direto; o meio usa LCS.
export function alignSequences(oldKeys: string[], newKeys: string[]): Step[] {
  let start = 0;
  while (start < oldKeys.length && start < newKeys.length && oldKeys[start] === newKeys[start]) start += 1;
  let oldEnd = oldKeys.length;
  let newEnd = newKeys.length;
  while (oldEnd > start && newEnd > start && oldKeys[oldEnd - 1] === newKeys[newEnd - 1]) { oldEnd -= 1; newEnd -= 1; }
  const steps: Step[] = [];
  for (let index = 0; index < start; index += 1) steps.push({ type: "same", oldIndex: index, newIndex: index });
  const n = oldEnd - start;
  const m = newEnd - start;
  const middle: Step[] = [];
  if (n && m && (n + 1) * (m + 1) <= MAX_LCS_CELLS) {
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        table[i * width + j] = oldKeys[start + i] === newKeys[start + j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    let hunk: { type: "hunk"; removed: number[]; added: number[] } | null = null;
    const flush = () => { if (hunk) { middle.push(hunk); hunk = null; } };
    while (i < n || j < m) {
      if (i < n && j < m && oldKeys[start + i] === newKeys[start + j]) {
        flush();
        middle.push({ type: "same", oldIndex: start + i, newIndex: start + j });
        i += 1; j += 1;
      } else if (j < m && (i === n || table[i * width + j + 1] >= table[(i + 1) * width + j])) {
        hunk ??= { type: "hunk", removed: [], added: [] };
        hunk.added.push(start + j); j += 1;
      } else {
        hunk ??= { type: "hunk", removed: [], added: [] };
        hunk.removed.push(start + i); i += 1;
      }
    }
    flush();
  } else if (n || m) {
    middle.push({ type: "hunk", removed: Array.from({ length: n }, (_, k) => start + k), added: Array.from({ length: m }, (_, k) => start + k) });
  }
  steps.push(...middle);
  for (let k = 0; k < oldKeys.length - oldEnd; k += 1) steps.push({ type: "same", oldIndex: oldEnd + k, newIndex: newEnd + k });
  return steps;
}

function entryEvent(kind: FinanceEventKind, account: ClientAccount, entry: LedgerEntry, previous?: LedgerEntry): FinanceEvent {
  return {
    kind,
    category: entry.category,
    sheetGid: account.gid,
    sheetTitle: account.title,
    row: entry.row,
    accountKey: account.key,
    accountName: account.displayName,
    amountCents: entry.amountCents,
    previousAmountCents: previous?.amountCents ?? null,
    description: entry.description,
    details: { entryKind: entry.kind, entryDate: entry.date, ...(previous && previous.description !== entry.description ? { previousDescription: previous.description } : {}) }
  };
}

function diffAccount(previous: ClientAccount, next: ClientAccount, observedAt: string, events: FinanceEvent[]): void {
  const steps = alignSequences(previous.entries.map(signature), next.entries.map(signature));
  for (const step of steps) {
    if (step.type === "same") {
      next.entries[step.newIndex].firstSeenAt = previous.entries[step.oldIndex].firstSeenAt ?? null;
      continue;
    }
    const removed = [...step.removed];
    for (const newIndex of step.added) {
      const entry = next.entries[newIndex];
      const pairIndex = removed.findIndex((oldIndex) => previous.entries[oldIndex].kind === entry.kind);
      if (pairIndex >= 0) {
        const [oldIndex] = removed.splice(pairIndex, 1);
        const old = previous.entries[oldIndex];
        entry.firstSeenAt = old.firstSeenAt ?? null;
        events.push(entryEvent("ENTRY_CHANGED", next, entry, old));
      } else {
        entry.firstSeenAt = observedAt;
        events.push(entryEvent("ENTRY_ADDED", next, entry));
      }
    }
    for (const oldIndex of removed) events.push(entryEvent("ENTRY_REMOVED", previous, previous.entries[oldIndex]));
  }
}

function diffLines(
  previous: SummaryLine[],
  next: SummaryLine[],
  observedAt: string,
  added: FinanceEventKind,
  removedKind: FinanceEventKind,
  category: string,
  sheetTitle: string | null,
  events: FinanceEvent[]
): void {
  const key = (line: SummaryLine) => `${normalize(line.label)}|${line.amountCents}`;
  const pool = new Map<string, SummaryLine[]>();
  for (const line of previous) pool.set(key(line), [...(pool.get(key(line)) ?? []), line]);
  for (const line of next) {
    const candidates = pool.get(key(line));
    const match = candidates?.shift();
    if (match) { line.firstSeenAt = match.firstSeenAt ?? null; continue; }
    line.firstSeenAt = observedAt;
    events.push({ kind: added, category, sheetTitle, row: line.row, amountCents: line.amountCents, description: line.label, details: line.clientHint ? { clientHint: line.clientHint } : undefined });
  }
  for (const lines of pool.values()) {
    for (const line of lines) {
      events.push({ kind: removedKind, category, sheetTitle, row: line.row, amountCents: line.amountCents, description: line.label, details: line.clientHint ? { clientHint: line.clientHint } : undefined });
    }
  }
}

function markBaseline(model: FinanceSheetModel): void {
  for (const account of model.accounts) for (const entry of account.entries) entry.firstSeenAt = null;
  for (const line of [...model.pendingReceipts, ...model.daeLines, ...model.bankLines]) line.firstSeenAt = null;
}

export function diffModels(previous: FinanceSheetModel | null, next: FinanceSheetModel, observedAt: string): FinanceEvent[] {
  if (!previous) { markBaseline(next); return []; }
  const events: FinanceEvent[] = [];
  const summaryTitle = next.sheets.find((sheet) => sheet.type === "SUMMARY_MAIN")?.title ?? null;
  const previousAccounts = new Map(previous.accounts.map((account) => [account.key, account]));
  for (const account of next.accounts) {
    const before = previousAccounts.get(account.key);
    previousAccounts.delete(account.key);
    if (!before) {
      events.push({ kind: "ACCOUNT_ADDED", category: "ACCOUNT", sheetGid: account.gid, sheetTitle: account.title, accountKey: account.key, accountName: account.displayName, amountCents: account.balanceCents });
      for (const entry of account.entries) { entry.firstSeenAt = observedAt; events.push(entryEvent("ENTRY_ADDED", account, entry)); }
      continue;
    }
    diffAccount(before, account, observedAt, events);
  }
  for (const account of previousAccounts.values()) {
    events.push({ kind: "ACCOUNT_REMOVED", category: "ACCOUNT", sheetGid: account.gid, sheetTitle: account.title, accountKey: account.key, accountName: account.displayName, amountCents: account.balanceCents });
  }

  const banks = new Map(previous.bankLines.map((line) => [normalize(line.label), line]));
  for (const line of next.bankLines) {
    const before = banks.get(normalize(line.label));
    banks.delete(normalize(line.label));
    line.firstSeenAt = before && before.amountCents === line.amountCents ? before.firstSeenAt ?? null : observedAt;
    if (!before || before.amountCents !== line.amountCents) {
      events.push({ kind: "BANK_BALANCE", category: "BANK", sheetTitle: summaryTitle, row: line.row, amountCents: line.amountCents, previousAmountCents: before?.amountCents ?? null, description: line.label });
    }
  }
  for (const line of banks.values()) {
    events.push({ kind: "BANK_BALANCE", category: "BANK", sheetTitle: summaryTitle, row: line.row, amountCents: null, previousAmountCents: line.amountCents, description: line.label });
  }

  diffLines(previous.pendingReceipts, next.pendingReceipts, observedAt, "PENDING_ADDED", "PENDING_REMOVED", "PENDING_RECEIPT", summaryTitle, events);
  diffLines(previous.daeLines, next.daeLines, observedAt, "DAE_ADDED", "DAE_REMOVED", "DAE", summaryTitle, events);

  // Valor que estava "aguardando lista" e foi lancado na aba do cliente: e' a
  // atribuicao do mesmo dinheiro, nao um recebimento novo.
  const releasedPending = events.filter((event) => event.kind === "PENDING_REMOVED");
  for (const event of events) {
    if (event.kind !== "ENTRY_ADDED" || event.category !== "RECEIPT") continue;
    const index = releasedPending.findIndex((pending) => pending.amountCents === event.amountCents);
    if (index < 0) continue;
    const [pending] = releasedPending.splice(index, 1);
    event.category = "RECEIPT_ALLOCATED";
    event.details = { ...event.details, fromPending: pending.description };
    pending.category = "PENDING_ALLOCATED";
    pending.details = { ...pending.details, toAccount: event.accountName };
  }
  return events;
}

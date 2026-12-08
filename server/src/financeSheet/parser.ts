import type { SheetGrid } from "./googleClient.js";

// Interpreta a planilha do financeiro exatamente como ela e' usada hoje:
// - abas de cliente/corretor: A data, B sacas, C OC, D fech, E historico,
//   F credito, G debito, H saldo (cabecalho na linha 2, dados da linha 4);
// - aba de resumo principal (PLANILHA): saldos bancarios digitados (credito com
//   "SALDO ..."), valores que cairam e aguardam a lista do cliente (debito
//   digitado, ex. "MASSIMO ZANETTI (BRUNO)"), saldos dos clientes puxados por
//   formula das abas e DAEs/despesas a acertar com o patrao (credito);
// - outras abas de resumo (SALDOS) so' servem para conferencia.
// Tudo em centavos inteiros. Nada aqui escreve em lugar nenhum.

export type IssueSeverity = "BLOCK" | "WARN" | "INFO";
export interface SheetIssue { severity: IssueSeverity; code: string; message: string; sheet?: string; cell?: string }

export type EntryKind = "CREDIT" | "DEBIT";
export type EntryCategory = "RECEIPT" | "PAYMENT" | "COMPANY_CHARGE";
export interface LedgerEntry {
  row: number;
  kind: EntryKind;
  amountCents: number;
  category: EntryCategory;
  description: string | null;
  date: string | null;
  sacks: string | null;
  order: string | null;
  /** Quando o GrãoBase viu o lancamento pela primeira vez (nulo = ja existia antes do inicio). */
  firstSeenAt?: string | null;
}

export interface ClientAccount {
  key: string;
  gid: number;
  title: string;
  displayName: string;
  hidden: boolean;
  balanceCents: number;
  sheetBalanceCents: number | null;
  balanceMatchesSheet: boolean;
  lastRow: number;
  creditCount: number;
  debitCount: number;
  referencedInSummary: boolean;
  entries: LedgerEntry[];
}

export interface SummaryLine {
  row: number;
  label: string;
  amountCents: number;
  clientHint?: string | null;
  firstSeenAt?: string | null;
}

export interface ClientReference {
  sheet: string;
  row: number;
  label: string;
  targetTitle: string;
  targetColumn: string;
  targetRow: number;
  valueCents: number;
  status: "OK" | "MISSING_SHEET" | "WRONG_COLUMN" | "ROW_EXCEEDED" | "LOW_MARGIN";
}

export interface SheetInfo { gid: number; title: string; hidden: boolean; type: "CLIENT" | "SUMMARY_MAIN" | "SUMMARY" | "IGNORED"; reason?: string }

export interface FinanceSheetModel {
  version: 1;
  sheets: SheetInfo[];
  accounts: ClientAccount[];
  bankLines: SummaryLine[];
  pendingReceipts: SummaryLine[];
  daeLines: SummaryLine[];
  notes: SummaryLine[];
  references: ClientReference[];
  totals: {
    bankCents: number;
    clientsNetCents: number;
    clientsPositiveCents: number;
    clientsNegativeCents: number;
    pendingCents: number;
    daeCents: number;
    companyCents: number;
    reportedResultCents: number | null;
    computedResultCents: number;
  };
  issues: SheetIssue[];
}

const COLUMN = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7 } as const;
const FIRST_DATA_ROW_INDEX = 3;
const LOW_MARGIN_ROWS = 100;

const normalize = (value: unknown): string => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
const textOf = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
};
const cell = (column: number, rowIndex: number): string => `${String.fromCharCode(65 + column)}${rowIndex + 1}`;

export function toCents(value: number): number {
  return Math.round(value * 100);
}

// Datas do Sheets chegam como numero serial (dias desde 30/12/1899).
export function serialToIsoDate(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 36526 || value > 73051) return null;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000);
  return date.toISOString().slice(0, 10);
}

// Data digitada como texto ("08/12", "08/12/2026", "8/12/26"). Sem ano, vale o
// ano de hoje, a nao ser que caia mais de um mes no futuro (ai' e' o ano anterior).
export function textToIsoDate(value: unknown, today: string): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(value.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const todayYear = Number(today.slice(0, 4));
  let year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : todayYear;
  const build = (y: number) => {
    const date = new Date(Date.UTC(y, month - 1, day));
    return date.getUTCMonth() === month - 1 ? date.toISOString().slice(0, 10) : null;
  };
  let iso = build(year);
  if (!match[3] && iso && Date.parse(iso) - Date.parse(today) > 31 * 86_400_000) { year -= 1; iso = build(year); }
  return iso;
}

const todayInBrazil = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

function isLedgerLayout(grid: SheetGrid): boolean {
  const header = grid.values[1] ?? [];
  return normalize(header[COLUMN.F]) === "CREDITO" && normalize(header[COLUMN.G]) === "DEBITO" && normalize(header[COLUMN.H]) === "SALDO";
}

const REFERENCE = /^=\s*\(?\s*(?:'((?:[^']|'')+)'|([^'!()\s]+))!\$?([A-Z]+)\$?(\d+)\s*\)?\s*$/;

function parseReference(formula: unknown): { title: string; column: string; row: number } | null {
  if (typeof formula !== "string") return null;
  const match = REFERENCE.exec(formula.trim());
  if (!match) return null;
  return { title: (match[1] ?? match[2]).replace(/''/g, "'"), column: match[3], row: Number(match[4]) };
}

function referencesOtherSheets(grid: SheetGrid): boolean {
  return grid.formulas.slice(FIRST_DATA_ROW_INDEX).some((row) => typeof row?.[COLUMN.G] === "string" && String(row[COLUMN.G]).includes("!"));
}

function numericCell(grid: SheetGrid, rowIndex: number, column: number, issues: SheetIssue[]): number | null {
  const value = grid.values[rowIndex]?.[column];
  const formula = grid.formulas[rowIndex]?.[column];
  if (typeof formula === "string" && /(^|[^A-Z])AI\s*\(/i.test(formula)) {
    if (value !== "" && value !== null && value !== undefined) {
      issues.push({ severity: "WARN", code: "AI_FORMULA", message: "Célula com fórmula de IA do Sheets foi ignorada.", sheet: grid.title, cell: cell(column, rowIndex) });
    }
    return null;
  }
  if (value === "" || value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  issues.push({ severity: "WARN", code: "NOT_A_NUMBER", message: `Valor não numérico ignorado: "${String(value).slice(0, 40)}".`, sheet: grid.title, cell: cell(column, rowIndex) });
  return null;
}

function categoryOf(kind: EntryKind, description: string | null): EntryCategory {
  if (kind === "CREDIT") return "RECEIPT";
  // Debito com historico "PLANILHA" = o cliente pagou a cobranca da empresa.
  return description && /PLANILHA/.test(normalize(description)) ? "COMPANY_CHARGE" : "PAYMENT";
}

function parseAccount(grid: SheetGrid, issues: SheetIssue[], today: string): ClientAccount {
  const entries: LedgerEntry[] = [];
  let balance = 0;
  let lastRowIndex = -1;
  for (let index = FIRST_DATA_ROW_INDEX; index < grid.values.length; index += 1) {
    const row = grid.values[index] ?? [];
    const credit = numericCell(grid, index, COLUMN.F, issues);
    const debit = numericCell(grid, index, COLUMN.G, issues);
    const rawDescription = row[COLUMN.E];
    const description = typeof rawDescription === "number" ? (serialToIsoDate(rawDescription) ?? String(rawDescription)) : textOf(rawDescription);
    const date = serialToIsoDate(row[COLUMN.A]) ?? textToIsoDate(row[COLUMN.A], today) ?? serialToIsoDate(row[COLUMN.D]) ?? (typeof rawDescription === "number" ? serialToIsoDate(rawDescription) : null);
    const base = { row: index + 1, description, date, sacks: textOf(row[COLUMN.B]), order: textOf(row[COLUMN.C]) };
    for (const [kind, value] of [["CREDIT", credit], ["DEBIT", debit]] as Array<[EntryKind, number | null]>) {
      const cents = value === null ? 0 : toCents(value);
      if (!cents) continue;
      entries.push({ ...base, kind, amountCents: cents, category: categoryOf(kind, description) });
      balance += kind === "CREDIT" ? cents : -cents;
      lastRowIndex = index;
    }
  }
  let sheetBalance: number | null = null;
  if (lastRowIndex >= 0) {
    const shown = grid.values[lastRowIndex]?.[COLUMN.H];
    if (typeof shown === "number") sheetBalance = toCents(shown);
    else if (shown === "" || shown === undefined || shown === null) sheetBalance = 0;
    else issues.push({ severity: "WARN", code: "BALANCE_ERROR", message: `Saldo da planilha com erro: ${String(shown).slice(0, 20)}.`, sheet: grid.title, cell: cell(COLUMN.H, lastRowIndex) });
  }
  const matches = sheetBalance === null ? lastRowIndex < 0 : sheetBalance === balance;
  if (!matches && sheetBalance !== null) {
    issues.push({ severity: "WARN", code: "BALANCE_MISMATCH", message: "O saldo recalculado não bate com a coluna SALDO.", sheet: grid.title, cell: cell(COLUMN.H, lastRowIndex) });
  }
  return {
    key: String(grid.gid),
    gid: grid.gid,
    title: grid.title,
    displayName: grid.title,
    hidden: grid.hidden,
    balanceCents: balance,
    sheetBalanceCents: sheetBalance,
    balanceMatchesSheet: matches,
    lastRow: lastRowIndex + 1,
    creditCount: entries.filter((entry) => entry.kind === "CREDIT").length,
    debitCount: entries.filter((entry) => entry.kind === "DEBIT").length,
    referencedInSummary: false,
    entries
  };
}

function clientHintOf(label: string): string | null {
  const match = /\(([^)]+)\)\s*$/.exec(label);
  return match ? match[1].trim() : null;
}

function parseSummary(
  grid: SheetGrid,
  main: boolean,
  accountsByTitle: Map<string, ClientAccount>,
  issues: SheetIssue[],
  out: Pick<FinanceSheetModel, "bankLines" | "pendingReceipts" | "daeLines" | "notes" | "references">
): number | null {
  let reported: number | null = null;
  for (let index = FIRST_DATA_ROW_INDEX; index < grid.values.length; index += 1) {
    const row = grid.values[index] ?? [];
    const label = textOf(row[COLUMN.E]) ?? "";
    const reference = parseReference(grid.formulas[index]?.[COLUMN.G]);
    if (reference) {
      const target = accountsByTitle.get(normalize(reference.title));
      const value = typeof row[COLUMN.G] === "number" ? toCents(row[COLUMN.G] as number) : 0;
      let status: ClientReference["status"] = "OK";
      if (!target) status = "MISSING_SHEET";
      else if (reference.column !== "H") status = "WRONG_COLUMN";
      else if (reference.row < target.lastRow) status = "ROW_EXCEEDED";
      else if (reference.row - target.lastRow < LOW_MARGIN_ROWS) status = "LOW_MARGIN";
      if (target && main && reference.column === "H") {
        target.referencedInSummary = true;
        if (label) target.displayName = label;
      }
      out.references.push({ sheet: grid.title, row: index + 1, label, targetTitle: reference.title, targetColumn: reference.column, targetRow: reference.row, valueCents: value, status });
      const where = cell(COLUMN.G, index);
      if (status === "MISSING_SHEET") issues.push({ severity: "WARN", code: "REF_MISSING_SHEET", message: `"${label}" aponta para uma aba que não existe (${reference.title}).`, sheet: grid.title, cell: where });
      if (status === "WRONG_COLUMN") issues.push({ severity: "WARN", code: "REF_WRONG_COLUMN", message: `"${label || reference.title}" aponta para ${reference.title}!${reference.column}${reference.row}, fora da coluna SALDO (vale zero).`, sheet: grid.title, cell: where });
      if (status === "ROW_EXCEEDED") issues.push({ severity: "WARN", code: "REF_ROW_EXCEEDED", message: `"${label}" lê a linha ${reference.row} de ${reference.title}, mas os lançamentos já vão até a linha ${target?.lastRow}: o saldo mostrado está desatualizado.`, sheet: grid.title, cell: where });
      if (status === "LOW_MARGIN") issues.push({ severity: "INFO", code: "REF_LOW_MARGIN", message: `"${label}" lê a linha ${reference.row} de ${reference.title}; faltam ${reference.row - (target?.lastRow ?? 0)} linhas para os lançamentos passarem dela.`, sheet: grid.title, cell: where });
    }
    if (!main) continue;
    // Uma linha pode ter o saldo digitado (F) e, ao lado, uma formula em G
    // (ex.: "SALDO ARAPONGA"): o credito vale; o debito por formula ja foi tratado.
    const credit = numericCell(grid, index, COLUMN.F, issues);
    const debit = reference ? null : numericCell(grid, index, COLUMN.G, issues);
    if (reference && !credit) continue;
    if (credit) {
      const line = { row: index + 1, label: label || "(sem descrição)", amountCents: toCents(credit) };
      if (/^SALDO\b/.test(normalize(label))) out.bankLines.push(line);
      else out.daeLines.push(line);
    }
    if (debit) out.pendingReceipts.push({ row: index + 1, label: label || "(sem descrição)", amountCents: toCents(debit), clientHint: clientHintOf(label) });
    if (!credit && !debit && label) out.notes.push({ row: index + 1, label, amountCents: 0 });
  }
  if (main) {
    for (let index = grid.values.length - 1; index >= FIRST_DATA_ROW_INDEX; index -= 1) {
      const row = grid.values[index] ?? [];
      const hasContent = [COLUMN.E, COLUMN.F, COLUMN.G].some((column) => row[column] !== undefined && row[column] !== "");
      if (hasContent && typeof row[COLUMN.H] === "number") { reported = toCents(row[COLUMN.H] as number); break; }
    }
  }
  return reported;
}

export function parseFinanceSheet(grids: SheetGrid[], options: { today?: string } = {}): FinanceSheetModel {
  const today = options.today ?? todayInBrazil();
  const issues: SheetIssue[] = [];
  const sheets: SheetInfo[] = [];
  const accounts: ClientAccount[] = [];
  const summaries: SheetGrid[] = [];
  for (const grid of grids) {
    if (!isLedgerLayout(grid)) {
      sheets.push({ gid: grid.gid, title: grid.title, hidden: grid.hidden, type: "IGNORED", reason: "Estrutura diferente das abas de cliente" });
      continue;
    }
    if (referencesOtherSheets(grid)) { summaries.push(grid); continue; }
    accounts.push(parseAccount(grid, issues, today));
    sheets.push({ gid: grid.gid, title: grid.title, hidden: grid.hidden, type: "CLIENT" });
  }
  // O resumo principal e' o que tem lancamentos proprios (saldos bancarios).
  const ownLines = (grid: SheetGrid) => grid.values.slice(FIRST_DATA_ROW_INDEX).filter((row) => typeof row?.[COLUMN.F] === "number").length;
  const main = [...summaries].sort((left, right) => ownLines(right) - ownLines(left))[0];
  const accountsByTitle = new Map(accounts.map((account) => [normalize(account.title), account]));
  const out = { bankLines: [], pendingReceipts: [], daeLines: [], notes: [], references: [] } as Pick<FinanceSheetModel, "bankLines" | "pendingReceipts" | "daeLines" | "notes" | "references">;
  let reported: number | null = null;
  for (const grid of summaries) {
    const isMain = grid === main;
    sheets.push({ gid: grid.gid, title: grid.title, hidden: grid.hidden, type: isMain ? "SUMMARY_MAIN" : "SUMMARY", reason: isMain ? "Resumo principal (saldos bancários e pendências)" : "Resumo usado só para conferência" });
    const value = parseSummary(grid, isMain, accountsByTitle, issues, out);
    if (isMain) reported = value;
  }
  if (!main) issues.push({ severity: "BLOCK", code: "NO_SUMMARY", message: "Não encontrei a aba de resumo (PLANILHA) com os saldos bancários." });
  if (!accounts.length) issues.push({ severity: "BLOCK", code: "NO_ACCOUNTS", message: "Nenhuma aba de cliente foi reconhecida." });
  for (const account of accounts) {
    if (main && !account.referencedInSummary && account.balanceCents !== 0) {
      issues.push({ severity: "WARN", code: "ACCOUNT_NOT_IN_SUMMARY", message: `A aba ${account.title} tem saldo e não aparece no resumo ${main.title}.`, sheet: account.title });
    }
  }
  const sum = (lines: Array<{ amountCents: number }>) => lines.reduce((total, line) => total + line.amountCents, 0);
  const bankCents = sum(out.bankLines);
  const clientsNetCents = accounts.reduce((total, account) => total + account.balanceCents, 0);
  const clientsPositiveCents = accounts.reduce((total, account) => total + Math.max(account.balanceCents, 0), 0);
  const pendingCents = sum(out.pendingReceipts);
  const daeCents = sum(out.daeLines);
  const companyCents = bankCents - clientsNetCents - pendingCents;
  const computedResultCents = companyCents + daeCents;
  if (reported !== null && reported !== computedResultCents) {
    const difference = (computedResultCents - reported) / 100;
    const amount = Math.abs(difference).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    issues.push({ severity: "INFO", code: "RESULT_DIFFERS", message: `Recalculado pelas abas, o resultado fica ${amount} ${difference < 0 ? "abaixo" : "acima"} do resultado da planilha (veja os avisos de referências e de abas fora do resumo).`, sheet: main?.title });
  }
  return {
    version: 1,
    sheets,
    accounts,
    ...out,
    totals: {
      bankCents,
      clientsNetCents,
      clientsPositiveCents,
      clientsNegativeCents: clientsNetCents - clientsPositiveCents,
      pendingCents,
      daeCents,
      companyCents,
      reportedResultCents: reported,
      computedResultCents
    },
    issues
  };
}

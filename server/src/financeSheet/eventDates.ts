import { signature } from "./diff.js";
import type { FinanceSheetModel } from "./parser.js";

// Em que dia cada movimento entra no relatorio. Lancamento novo com data na
// coluna DATA da planilha vai para o dia digitado; sem data (ou com data
// absurda, longe demais de quando apareceu), vai para o dia em que o GrãoBase
// percebeu. A data e' relida da versao atual da planilha: se o financeiro
// digitou a data depois do valor, ou corrigiu a data, vale a atual.

export const DATE_LOOKBACK_DAYS = 60;
export const DATE_LOOKAHEAD_DAYS = 31;
const DAY_MS = 86_400_000;

export interface DatableEvent {
  observedAt: string;
  kind: string;
  accountKey: string | null;
  amountCents: number | null;
  description: string | null;
  details: Record<string, unknown> | null;
}

export interface EventDay { day: string; entryDate: string | null; usesEntryDate: boolean; undated: boolean }

export const brazilDay = (iso: string): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export function eventDays(events: DatableEvent[], model: FinanceSheetModel | null): EventDay[] {
  const current = new Map<string, Array<string | null>>();
  for (const account of model?.accounts ?? []) {
    for (const entry of account.entries) {
      if (!entry.firstSeenAt) continue;
      const key = `${account.key}|${entry.firstSeenAt}|${signature(entry)}`;
      current.set(key, [...(current.get(key) ?? []), entry.date]);
    }
  }
  return events.map((event) => {
    const observedDay = brazilDay(event.observedAt);
    if (event.kind !== "ENTRY_ADDED") return { day: observedDay, entryDate: null, usesEntryDate: false, undated: false };
    const entryKind = String(event.details?.entryKind ?? "");
    const key = `${event.accountKey}|${event.observedAt}|${entryKind}|${event.amountCents}|${String(event.description ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase()}`;
    const queue = current.get(key);
    const stored = typeof event.details?.entryDate === "string" ? event.details.entryDate : null;
    const entryDate = queue && queue.length ? queue.shift() ?? null : stored;
    const gap = entryDate ? (Date.parse(entryDate) - Date.parse(observedDay)) / DAY_MS : null;
    const plausible = gap !== null && gap >= -DATE_LOOKBACK_DAYS && gap <= DATE_LOOKAHEAD_DAYS;
    return { day: plausible ? entryDate! : observedDay, entryDate, usesEntryDate: plausible, undated: !entryDate };
  });
}

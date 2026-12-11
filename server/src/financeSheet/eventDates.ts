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

// Dia de cada linha da planilha como esta agora: a data digitada (se for
// plausivel perto de quando o GrãoBase viu a linha) ou o dia em que foi vista.
export function entryDay(entry: { date: string | null; firstSeenAt?: string | null }): string | null {
  const seen = entry.firstSeenAt ? brazilDay(entry.firstSeenAt) : null;
  if (entry.date) {
    if (!seen) return entry.date;
    const gap = (Date.parse(entry.date) - Date.parse(seen)) / DAY_MS;
    if (gap >= -DATE_LOOKBACK_DAYS && gap <= DATE_LOOKAHEAD_DAYS) return entry.date;
  }
  return seen;
}

export interface ClientMovement { key: string; name: string; inCents: number; inCount: number; paidCents: number; paidCount: number; balanceCents: number | null }

// Movimento de cada cliente no periodo lido da planilha atual: o que entrou
// (creditos), o que pagou e em quantos pagamentos. Valor corrigido conta pelo
// valor atual; linha apagada nao conta. Bate com o que se ve na aba do cliente.
export function clientMovements(model: FinanceSheetModel | null, from: string, to: string, accountKey?: string): ClientMovement[] {
  const result: ClientMovement[] = [];
  for (const account of model?.accounts ?? []) {
    if (accountKey && account.key !== accountKey) continue;
    const item: ClientMovement = { key: account.key, name: account.displayName, inCents: 0, inCount: 0, paidCents: 0, paidCount: 0, balanceCents: account.balanceCents };
    for (const entry of account.entries) {
      const isIn = entry.category === "RECEIPT";
      const isPaid = entry.category === "PAYMENT";
      // So o que entrou depois do inicio do acompanhamento (como o resto do relatorio).
      if ((!isIn && !isPaid) || !entry.firstSeenAt) continue;
      const day = entryDay(entry);
      if (!day || day < from || day > to) continue;
      if (isIn) { item.inCents += entry.amountCents; item.inCount += 1; } else { item.paidCents += entry.amountCents; item.paidCount += 1; }
    }
    if (item.inCount || item.paidCount) result.push(item);
  }
  return result.sort((a, b) => (b.inCents + b.paidCents) - (a.inCents + a.paidCents));
}

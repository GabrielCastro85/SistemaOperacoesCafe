export type ConsultationKind = "client" | "supplier" | "closing";

export type ConsultationRequest = {
  kind: ConsultationKind;
  name?: string;
  month?: string;
  asksForOrders?: boolean;
};

const months = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function normalizeName(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export function currentMonth(): string {
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts();
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

export function previousMonth(month = currentMonth()): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 2, 1)).toISOString().slice(0, 7);
}

export function monthRange(month: string): { periodStart: string; periodEnd: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { periodStart: `${month}-01`, periodEnd: `${month}-${lastDay}` };
}

export function consultationFromQuestion(question: string): ConsultationRequest | null {
  const text = normalizeName(question).replace(/[?.!]+$/, "");
  const monthNames = months.map(normalizeName).join("|");
  const namedPeriod = new RegExp(`\\s+(?:em|de|durante)(?: o mes de)? (${monthNames})(?: (?:de )?(\\d{4}))?$`);
  const period = text.match(namedPeriod);
  const relative = text.match(/\s+(?:neste mes|no mes passado|durante o mes|no mes atual)$/);
  const thisMonth = currentMonth();
  const year = thisMonth.slice(0, 4);
  const month = period
    ? `${period[2] ?? year}-${String(months.map(normalizeName).indexOf(period[1]) + 1).padStart(2, "0")}`
    : relative?.[0].includes("passado") ? previousMonth(thisMonth) : thisMonth;
  const subject = text.slice(0, period?.index ?? relative?.index ?? text.length);
  if (/^(?:conferir fechamento|(?:o que |ficou |tem |quais notas ).*sem cobrar)/.test(subject)) return { kind: "closing", month: period || relative ? month : previousMonth(thisMonth) };
  const supplier = subject.match(/^quantas sacas (?:(?:pedimos|compramos) (?:de|do|da)|(?:(?:tem|constam) )?nas notas (?:de|do|da))\s+(.+)$/);
  if (supplier) return { kind: "supplier", name: supplier[1].replace(/^fornecedor\s+/, ""), month, asksForOrders: /^quantas sacas pedimos/.test(subject) };
  const client = subject.match(/^quantas sacas (?:fizemos|vendemos|processamos) (?:para|pra|pro)\s+(.+)$/);
  if (client) return { kind: "client", name: client[1].replace(/^(?:(?:a|o)\s+)?cliente\s+|^[ao]\s+/, ""), month };
  return null;
}

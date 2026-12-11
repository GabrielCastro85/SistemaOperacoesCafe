// Imagem (PNG) com o resumo do periodo escolhido em "O que foi feito", para
// baixar e mandar no WhatsApp. Desenhada no navegador a partir do que a tela
// ja recebeu do servidor: nada novo e' consultado nem gravado.

interface Bucket { count: number; cents: number }
interface Balances { bankCents: number; pendingCents: number; accounts: Record<string, { name: string; cents: number }> }
interface ImageEvent { kind: string; category: string; accountKey: string | null; accountName: string | null; amountCents: number | null; previousAmountCents: number | null }
export interface ClientMovement { key: string; name: string; inCents: number; inCount: number; paidCents: number; paidCount: number; balanceCents: number | null }

// Movimento de cada cliente no periodo: o que entrou (credito novo ou valor
// identificado), o que pagou e em quantos pagamentos. Lancamento apagado ou
// alterado no mesmo periodo e' descontado, para nao contar pagamento desfeito.
export function clientMovements(events: ImageEvent[], closing: Balances | null): ClientMovement[] {
  const byKey = new Map<string, ClientMovement>();
  const of = (event: ImageEvent) => {
    const key = event.accountKey as string;
    let item = byKey.get(key);
    if (!item) {
      item = { key, name: closing?.accounts[key]?.name ?? event.accountName ?? key, inCents: 0, inCount: 0, paidCents: 0, paidCount: 0, balanceCents: closing?.accounts[key]?.cents ?? null };
      byKey.set(key, item);
    }
    return item;
  };
  for (const event of events) {
    if (!event.accountKey || !event.kind.startsWith("ENTRY_")) continue;
    const isIn = event.category === "RECEIPT" || event.category === "RECEIPT_ALLOCATED";
    const isPaid = event.category === "PAYMENT";
    if (!isIn && !isPaid) continue;
    const item = of(event);
    const amount = event.amountCents ?? 0;
    const sign = event.kind === "ENTRY_ADDED" ? 1 : event.kind === "ENTRY_REMOVED" ? -1 : 0;
    const delta = event.kind === "ENTRY_CHANGED" ? amount - (event.previousAmountCents ?? amount) : sign * amount;
    if (isIn) { item.inCents += delta; item.inCount += sign; } else { item.paidCents += delta; item.paidCount += sign; }
  }
  return [...byKey.values()]
    .filter((item) => item.inCents !== 0 || item.paidCents !== 0 || item.inCount > 0 || item.paidCount > 0)
    .sort((a, b) => (b.inCents + b.paidCents) - (a.inCents + a.paidCents));
}

export interface SummaryImageInput {
  events: ImageEvent[];
  from: string;
  to: string;
  historyStartsAt: string | null;
  partial: boolean;
  summary: { payments: Bucket; receipts: Bucket; undated?: Bucket };
  closing: Balances | null;
  pendingCount: number | null;
  accountKey: string;
  accountName: string | null;
}

const WIDTH = 1080;
const PAD = 64;
const FOREST = "#1f4d36";
const INK = "#1c1a17";
const MUTED = "#7a7366";
const LINE = "#e3ddd2";
const SOFT = "#f6f3ee";
const GREEN = "#237a4b";
const TIME_ZONE = "America/Sao_Paulo";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formatMoney = (cents: number) => money.format(cents / 100);
const brDay = (iso: string) => iso.split("-").reverse().join("/");
const longDay = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, weekday: "long", day: "2-digit", month: "long", year: "numeric" });
const stamp = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function periodTitle(from: string, to: string): string {
  if (from === to) return capitalize(longDay.format(new Date(`${from}T12:00:00-03:00`)));
  return `${brDay(from)} a ${brDay(to)}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

export function summaryImageFileName(input: Pick<SummaryImageInput, "from" | "to">): string {
  return input.from === input.to ? `resumo-financeiro-${input.from}.png` : `resumo-financeiro-${input.from}-a-${input.to}.png`;
}

export async function renderSummaryImage(input: SummaryImageInput): Promise<Blob> {
  const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const { payments, receipts, undated } = input.summary;
  const clients = Object.entries(input.closing?.accounts ?? {})
    .filter(([key, account]) => account.cents > 0 && (!input.accountKey || key === input.accountKey))
    .map(([, account]) => account)
    .sort((a, b) => b.cents - a.cents);
  const clientsTotal = clients.reduce((total, account) => total + account.cents, 0);
  const movements = clientMovements(input.events, input.closing);

  const cards: Array<{ label: string; value: string; hint: string; tone?: string }> = [
    { label: "Total movimentado", value: formatMoney(payments.cents + receipts.cents), hint: "pagamentos + entradas" },
    { label: "Pagamentos feitos", value: String(payments.count), hint: `${formatMoney(payments.cents)} pagos` },
    { label: "Entrou", value: formatMoney(receipts.cents), hint: `${receipts.count} ${receipts.count === 1 ? "recebimento" : "recebimentos"}`, tone: GREEN },
    { label: input.accountKey ? "Saldo do cliente" : "Clientes com saldo", value: input.closing ? formatMoney(clientsTotal) : "—", hint: input.closing ? `${clients.length} ${clients.length === 1 ? "cliente" : "clientes"} no fim do período` : "antes do acompanhamento" }
  ];
  if (!input.accountKey && input.closing) {
    cards.push({ label: "Saldo nos bancos", value: formatMoney(input.closing.bankCents), hint: "no fim do período" });
    cards.push({ label: "Caiu e falta a lista", value: formatMoney(input.closing.pendingCents), hint: input.pendingCount === null ? "a identificar" : `${input.pendingCount} ${input.pendingCount === 1 ? "valor" : "valores"} a identificar` });
  }

  const notes: string[] = [];
  if (input.partial && input.historyStartsAt) notes.push(`Números a partir de ${stamp.format(new Date(input.historyStartsAt))} (início do acompanhamento).`);
  if (undated && undated.count > 0) notes.push(`${undated.count} sem data na planilha: usado o dia em que o GrãoBase ${undated.count === 1 ? "o viu" : "os viu"}.`);
  notes.push(`Gerado em ${stamp.format(new Date())} · fonte: planilha do financeiro.`);

  const headerH = input.accountName ? 250 : 210;
  const cardH = 170;
  const gap = 24;
  const cardRows = Math.ceil(cards.length / 2);
  const twoColumns = clients.length > 12;
  const rowH = 52;
  const listRows = twoColumns ? Math.ceil(clients.length / 2) : Math.max(clients.length, 1);
  const listH = input.closing ? 90 + listRows * rowH : 0;
  const blockH = 104;
  const movementH = movements.length ? 90 + movements.length * blockH : 0;
  const notesH = 40 + notes.length * 40;
  const height = headerH + 48 + cardRows * (cardH + gap) + movementH + listH + notesH + 40;

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não conseguiu gerar a imagem.");
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = FOREST;
  ctx.fillRect(0, 0, WIDTH, headerH);
  ctx.fillStyle = "#cfe3d6";
  ctx.font = `600 26px ${font}`;
  ctx.fillText("GRÃONEX · PLANILHA FINANCEIRO", PAD, 78);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 52px ${font}`;
  ctx.fillText(fit(ctx, periodTitle(input.from, input.to), WIDTH - PAD * 2), PAD, 150);
  if (input.accountName) {
    ctx.fillStyle = "#cfe3d6";
    ctx.font = `500 32px ${font}`;
    ctx.fillText(fit(ctx, `Cliente: ${input.accountName}`, WIDTH - PAD * 2), PAD, 205);
  }

  let y = headerH + 48;
  const cardW = (WIDTH - PAD * 2 - gap) / 2;
  cards.forEach((card, index) => {
    const x = PAD + (index % 2) * (cardW + gap);
    const top = y + Math.floor(index / 2) * (cardH + gap);
    ctx.fillStyle = SOFT;
    roundRect(ctx, x, top, cardW, cardH, 20);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.font = `600 24px ${font}`;
    ctx.fillText(card.label.toUpperCase(), x + 28, top + 48);
    ctx.fillStyle = card.tone ?? INK;
    ctx.font = `700 46px ${font}`;
    ctx.fillText(fit(ctx, card.value, cardW - 56), x + 28, top + 108);
    ctx.fillStyle = MUTED;
    ctx.font = `400 24px ${font}`;
    ctx.fillText(fit(ctx, card.hint, cardW - 56), x + 28, top + 146);
  });
  y += cardRows * (cardH + gap);

  if (movements.length) {
    y += 20;
    ctx.fillStyle = INK;
    ctx.font = `700 34px ${font}`;
    ctx.fillText("Movimento por cliente", PAD, y + 30);
    y += 60;
    for (const item of movements) {
      ctx.fillStyle = SOFT;
      roundRect(ctx, PAD, y, WIDTH - PAD * 2, blockH - 14, 16);
      ctx.fill();
      const balance = item.balanceCents === null ? "saldo —" : `saldo ${formatMoney(item.balanceCents)}`;
      ctx.font = `700 28px ${font}`;
      const balanceW = ctx.measureText(balance).width;
      ctx.fillStyle = item.balanceCents !== null && item.balanceCents < 0 ? "#b3362d" : GREEN;
      ctx.fillText(balance, WIDTH - PAD - 24 - balanceW, y + 40);
      ctx.fillStyle = INK;
      ctx.fillText(fit(ctx, item.name, WIDTH - PAD * 2 - balanceW - 72), PAD + 24, y + 40);
      const parts = [`entrou ${formatMoney(item.inCents)}`, `pagou ${formatMoney(item.paidCents)} em ${item.paidCount} ${item.paidCount === 1 ? "pagamento" : "pagamentos"}`];
      ctx.fillStyle = MUTED;
      ctx.font = `400 25px ${font}`;
      ctx.fillText(fit(ctx, parts.join(" · "), WIDTH - PAD * 2 - 48), PAD + 24, y + 76);
      y += blockH;
    }
  }

  if (input.closing) {
    y += 20;
    ctx.fillStyle = INK;
    ctx.font = `700 34px ${font}`;
    ctx.fillText(input.accountKey ? "Saldo no fim do período" : "Clientes que ainda têm saldo", PAD, y + 30);
    y += 60;
    if (!clients.length) {
      ctx.fillStyle = MUTED;
      ctx.font = `400 28px ${font}`;
      ctx.fillText("Nenhum cliente com saldo positivo.", PAD, y + 36);
    }
    const columnW = twoColumns ? (WIDTH - PAD * 2 - gap) / 2 : WIDTH - PAD * 2;
    clients.forEach((account, index) => {
      const column = twoColumns ? Math.floor(index / listRows) : 0;
      const row = twoColumns ? index % listRows : index;
      const x = PAD + column * (columnW + gap);
      const top = y + row * rowH;
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, top + rowH);
      ctx.lineTo(x + columnW, top + rowH);
      ctx.stroke();
      ctx.font = `700 28px ${font}`;
      const value = formatMoney(account.cents);
      const valueW = ctx.measureText(value).width;
      ctx.fillStyle = GREEN;
      ctx.fillText(value, x + columnW - valueW, top + 36);
      ctx.fillStyle = INK;
      ctx.font = `500 28px ${font}`;
      ctx.fillText(fit(ctx, account.name, columnW - valueW - 24), x, top + 36);
    });
    y += listRows * rowH + 10;
  }

  y += 30;
  ctx.fillStyle = MUTED;
  ctx.font = `400 22px ${font}`;
  for (const note of notes) {
    ctx.fillText(fit(ctx, note, WIDTH - PAD * 2), PAD, y + 24);
    y += 40;
  }

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("O navegador não conseguiu gerar a imagem."))), "image/png"));
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, EmptyState, PageHeader } from "../../design-system";
import type { StatusTone } from "../../types/ui";
import { downloadBlob, renderSummaryImage, summaryImageFileName, type ClientMovement } from "./summaryImage";

// Planilha Financeiro: consulta da planilha do financeiro (Google Sheets).
// Somente leitura: nada aqui altera a planilha nem os numeros do resto do site.

type WebWindow = Window & { graobaseFinanceSheet?: (payload: unknown) => Promise<unknown> };
function queryFinanceSheet<T>(payload: object): Promise<T> {
  const invoke = (window as WebWindow).graobaseFinanceSheet;
  return invoke ? invoke(payload) as Promise<T> : Promise.reject(new Error("Disponível no site do GrãoBase."));
}

interface Issue { severity: "BLOCK" | "WARN" | "INFO"; code: string; message: string; sheet?: string; cell?: string }
interface SummaryLine { row: number; label: string; amountCents: number; clientHint?: string | null; firstSeenAt?: string | null }
interface AccountSummary {
  key: string;
  title: string;
  displayName: string;
  hidden: boolean;
  balanceCents: number;
  sheetBalanceCents: number | null;
  balanceMatchesSheet: boolean;
  referencedInSummary: boolean;
  creditCount: number;
  debitCount: number;
  lastRow: number;
  lastActivityAt: string | null;
}
interface Totals {
  bankCents: number;
  clientsNetCents: number;
  clientsPositiveCents: number;
  clientsNegativeCents: number;
  pendingCents: number;
  daeCents: number;
  companyCents: number;
  reportedResultCents: number | null;
  computedResultCents: number;
}
interface Status {
  lastCheckedAt: string | null;
  lastCheckOk: boolean | null;
  lastError: string | null;
  lastSuccessAt: string | null;
  fileModifiedAt: string | null;
  publishedAt: string | null;
  historyStartsAt: string | null;
  stale: boolean;
  syncMinutes: number;
}
interface Overview {
  configured: boolean;
  status?: Status;
  asOf?: { date: string; runAt: string | null };
  data: null | {
    totals: Totals;
    bankLines: SummaryLine[];
    pendingReceipts: SummaryLine[];
    daeLines: SummaryLine[];
    accounts: AccountSummary[];
    issues: Issue[];
  };
}
interface Entry { row: number; kind: "CREDIT" | "DEBIT"; amountCents: number; category: "RECEIPT" | "PAYMENT" | "COMPANY_CHARGE"; description: string | null; date: string | null; sacks: string | null; order: string | null; firstSeenAt?: string | null }
interface AccountDetail { account: AccountSummary & { entries: Entry[] }; spreadsheetId: string }
interface FinanceEvent {
  id: number;
  observedAt: string;
  previousObservedAt: string | null;
  kind: string;
  category: string;
  sheetTitle: string | null;
  row: number | null;
  accountKey: string | null;
  accountName: string | null;
  amountCents: number | null;
  previousAmountCents: number | null;
  description: string | null;
  details: Record<string, unknown> | null;
  /** Dia em que o movimento entra no relatorio (data digitada ou, sem ela, o dia em que foi percebido). */
  day?: string;
  entryDate?: string | null;
  usesEntryDate?: boolean;
  undated?: boolean;
}
interface Bucket { count: number; cents: number }
interface Balances { at: string; bankCents: number; pendingCents: number; daeCents: number; companyCents: number; accounts: Record<string, { name: string; cents: number }> }
interface Period {
  clients?: ClientMovement[];
  from: string;
  to: string;
  historyStartsAt: string | null;
  partial: boolean;
  summary: Record<"payments" | "receipts" | "allocations" | "companyCharges" | "daes" | "daesSettled" | "corrections" | "bankUpdates", Bucket> & { undated?: Bucket };
  opening: Balances | null;
  closing: Balances | null;
  events: FinanceEvent[];
}
interface Run { id: number; startedAt: string; finishedAt: string | null; trigger: string; status: string; eventCount: number | null; isBaseline: boolean; warnings: number; error: string | null }

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formatMoney = (cents: number | null | undefined) => (cents === null || cents === undefined ? "—" : money.format(cents / 100));
const TIME_ZONE = "America/Sao_Paulo";
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const timeOnly = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const dayLabel = new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, weekday: "long", day: "2-digit", month: "long" });
const formatWhen = (iso: string | null | undefined) => (iso ? dateTime.format(new Date(iso)) : "—");
const isoDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
const brDay = (iso: string) => iso.split("-").reverse().join("/");
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function presetRange(preset: "today" | "yesterday" | "week" | "month"): { from: string; to: string } {
  const today = isoDay(new Date());
  const base = new Date(`${today}T12:00:00-03:00`);
  const shift = (days: number) => isoDay(new Date(base.getTime() + days * 86_400_000));
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") return { from: shift(-1), to: shift(-1) };
  if (preset === "week") return { from: shift(-((base.getUTCDay() + 6) % 7)), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

const EVENT_LABEL: Record<string, string> = {
  "ENTRY_ADDED:PAYMENT": "Pagamento",
  "ENTRY_ADDED:RECEIPT": "Recebimento",
  "ENTRY_ADDED:RECEIPT_ALLOCATED": "Valor identificado lançado na conta",
  "ENTRY_ADDED:COMPANY_CHARGE": "Desconto da cobrança (planilha)",
  "ENTRY_REMOVED": "Lançamento apagado",
  "ENTRY_CHANGED": "Lançamento alterado",
  "ACCOUNT_ADDED": "Aba de cliente nova",
  "ACCOUNT_REMOVED": "Aba de cliente removida",
  "BANK_BALANCE": "Saldo do banco digitado",
  "PENDING_ADDED": "Dinheiro caiu sem lista de pagamento",
  "PENDING_REMOVED:PENDING_ALLOCATED": "Valor identificado (saiu de “a identificar”)",
  "PENDING_REMOVED": "Saiu de “a identificar”",
  "DAE_ADDED": "DAE / despesa anotada",
  "DAE_REMOVED": "DAE / despesa acertada (linha apagada)"
};
const eventLabel = (event: FinanceEvent) => EVENT_LABEL[`${event.kind}:${event.category}`] ?? EVENT_LABEL[event.kind] ?? event.kind;
function eventTone(event: FinanceEvent): StatusTone {
  if (event.kind === "ENTRY_REMOVED" || event.kind === "ENTRY_CHANGED" || event.kind === "ACCOUNT_REMOVED") return "warning";
  if (event.category === "PAYMENT") return "info";
  if (event.kind === "PENDING_ADDED" || event.category === "RECEIPT" || event.category === "RECEIPT_ALLOCATED") return "success";
  if (event.kind.startsWith("DAE")) return "accent";
  return "neutral";
}
function signedEventCents(event: FinanceEvent): number | null {
  if (event.amountCents === null) return null;
  if (event.kind.startsWith("ENTRY") && event.details?.entryKind === "DEBIT") return -event.amountCents;
  return event.amountCents;
}

function Amount({ cents, signed = false }: { cents: number | null; signed?: boolean }) {
  if (cents === null) return <span className="fs-amount">—</span>;
  const tone = !signed || cents === 0 ? "" : cents > 0 ? " fs-amount--in" : " fs-amount--out";
  return <span className={`fs-amount${tone}`}>{signed && cents > 0 ? "+" : ""}{formatMoney(cents)}</span>;
}

type Tab = "balances" | "movements" | "check";

export function FinanceSheetPage(): JSX.Element {
  const [tab, setTab] = useState<Tab>("balances");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showZero, setShowZero] = useState(false);
  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [range, setRange] = useState(() => presetRange("today"));
  const [period, setPeriod] = useState<Period | null>(null);
  const [periodAccount, setPeriodAccount] = useState("");
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [today, setToday] = useState<Period | null>(null);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [asOfDate, setAsOfDate] = useState("");
  const [asOf, setAsOf] = useState<Overview | null>(null);
  const [loadingAsOf, setLoadingAsOf] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await queryFinanceSheet<Overview>({ action: "overview" }));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void loadOverview(); }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadOverview]);

  useEffect(() => {
    if (tab !== "movements") return;
    let active = true;
    setLoadingPeriod(true);
    queryFinanceSheet<Period>({ action: "period", from: range.from, to: range.to, ...(periodAccount ? { accountKey: periodAccount } : {}) })
      .then((result) => { if (active) { setPeriod(result); setError(""); } })
      .catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setLoadingPeriod(false); });
    return () => { active = false; };
  }, [tab, range, periodAccount, overview?.status?.publishedAt]);

  useEffect(() => {
    if (tab !== "balances" || !overview?.data) return;
    let active = true;
    const day = asOfDate || presetRange("today").from;
    queryFinanceSheet<Period>({ action: "period", from: day, to: day })
      .then((result) => { if (active) setToday(result); })
      .catch(() => { if (active) setToday(null); });
    return () => { active = false; };
  }, [tab, asOfDate, overview?.status?.publishedAt, Boolean(overview?.data)]);

  // "Ver como estava em": saldos no fim do dia escolhido.
  useEffect(() => {
    if (!asOfDate) { setAsOf(null); return; }
    let active = true;
    setLoadingAsOf(true);
    queryFinanceSheet<Overview>({ action: "overview", date: asOfDate })
      .then((result) => { if (active) { setAsOf(result); setError(""); } })
      .catch((cause: Error) => { if (active) { setAsOf(null); setError(cause.message); } })
      .finally(() => { if (active) setLoadingAsOf(false); });
    return () => { active = false; };
  }, [asOfDate, overview?.status?.publishedAt]);

  useEffect(() => {
    if (tab !== "check") return;
    queryFinanceSheet<Run[]>({ action: "runs" }).then(setRuns).catch((cause: Error) => setError(cause.message));
  }, [tab, overview?.status?.lastCheckedAt]);

  async function refreshNow() {
    setRefreshing(true);
    setNotice("");
    try {
      const result = await queryFinanceSheet<{ outcome: { status: string; message?: string }; overview: Overview }>({ action: "refresh" });
      setOverview(result.overview);
      setError("");
      const messages: Record<string, string> = {
        PUBLISHED: "Planilha lida agora.",
        UNCHANGED: "A planilha não mudou desde a última leitura.",
        BUSY: result.outcome.message ?? "Já existe uma leitura em andamento.",
        REJECTED: `Leitura segurada: ${result.outcome.message ?? "a planilha não passou nas conferências"}. Os números abaixo são da última leitura válida.`,
        FAILED: `Não foi possível ler a planilha agora (${result.outcome.message ?? "erro"}). Os números abaixo são da última leitura válida.`
      };
      setNotice(messages[result.outcome.status] ?? result.outcome.status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRefreshing(false);
    }
  }

  async function generateImage() {
    if (!period || generatingImage) return;
    setGeneratingImage(true);
    try {
      const accountName = periodAccount ? overview?.data?.accounts.find((account) => account.key === periodAccount)?.displayName ?? null : null;
      const blob = await renderSummaryImage({
        clients: period.clients ?? [],
        from: period.from,
        to: period.to,
        historyStartsAt: period.historyStartsAt,
        partial: period.partial,
        summary: period.summary,
        closing: period.closing,
        pendingCount: period.to >= presetRange("today").to ? overview?.data?.pendingReceipts.length ?? null : null,
        accountKey: periodAccount,
        accountName
      });
      downloadBlob(blob, summaryImageFileName(period));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setGeneratingImage(false);
    }
  }

  function openToday() {
    setRange(asOfDate ? { from: asOfDate, to: asOfDate } : presetRange("today"));
    setPeriodAccount("");
    setTab("movements");
  }

  async function openAccount(key: string) {
    try {
      setDetail(await queryFinanceSheet<AccountDetail>({ action: "account", key }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const data = overview?.data ?? null;
  const status = overview?.status;
  const todayIso = presetRange("today").from;
  const historyStart = status?.historyStartsAt ? isoDay(new Date(status.historyStartsAt)) : undefined;
  // Na aba de saldos, com uma data escolhida, os numeros sao daquele dia.
  const view = asOfDate ? (asOf?.asOf?.date === asOfDate ? asOf.data : null) : data;
  const accounts = useMemo(() => {
    const term = normalize(search.trim());
    return (view?.accounts ?? [])
      .filter((account) => showZero || account.balanceCents !== 0)
      .filter((account) => !term || normalize(`${account.displayName} ${account.title}`).includes(term))
      .sort((a, b) => b.balanceCents - a.balanceCents);
  }, [view, search, showZero]);
  const zeroCount = (view?.accounts ?? []).filter((account) => account.balanceCents === 0).length;
  const blocking = (data?.issues ?? []).filter((issue) => issue.severity !== "INFO");

  const header = (
    <PageHeader eyebrow="Financeiro" title="Planilha Financeiro"
      description="Consulta da planilha do financeiro: quem tem saldo, de quem é o dinheiro na conta e o que foi feito no período. Só leitura."
      actions={overview?.configured !== false ? <Button variant="secondary" loading={refreshing} disabled={refreshing} onClick={() => void refreshNow()}>Atualizar agora</Button> : undefined} />
  );

  if (overview && !overview.configured) {
    return <section className="content-section finance-sheet">{header}
      <EmptyState title="Planilha ainda não conectada" description="A leitura da planilha do financeiro não está configurada neste servidor." />
    </section>;
  }

  return <section className="content-section finance-sheet">
    {header}

    {status && <div className={`fs-status${status.stale || status.lastCheckOk === false ? " fs-status--warn" : ""}`} role="status">
      <span><strong>Números de:</strong> {formatWhen(status.publishedAt)}</span>
      <span>Planilha alterada pela última vez: {formatWhen(status.fileModifiedAt)}</span>
      <span>Última verificação: {formatWhen(status.lastCheckedAt)}{status.lastCheckOk === false ? " (falhou)" : ""}</span>
      {status.stale && <span className="fs-status__alert">A planilha não é lida com sucesso há mais de 3 horas: confira antes de usar os números.</span>}
      {status.lastCheckOk === false && status.lastError && <span className="fs-status__alert">Última tentativa: {status.lastError}. Os números são da última leitura válida.</span>}
    </div>}
    {notice && <p className="fs-notice" role="status">{notice}</p>}
    {error && <p className="fs-error" role="alert">{error}</p>}

    {!overview && !error && <p className="fs-muted">Carregando…</p>}
    {overview && !data && <EmptyState title="Ainda sem leitura" description="A primeira leitura da planilha ainda não terminou. Clique em “Atualizar agora” ou aguarde alguns minutos." />}

    {data && <>
      <div className="fs-tabs" role="tablist" aria-label="Partes da Planilha Financeiro">
        {([["balances", "Quem tem saldo"], ["movements", "O que foi feito"], ["check", `Conferência${blocking.length ? ` (${blocking.length})` : ""}`]] as Array<[Tab, string]>).map(([id, label]) =>
          <button key={id} type="button" role="tab" aria-selected={tab === id} className="fs-tab" onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "balances" && detail && <AccountStatement detail={detail} onClose={() => setDetail(null)} onPeriod={() => { setPeriodAccount(detail.account.key); setTab("movements"); }} />}

      {tab === "balances" && !detail && <div className="fs-asof" role="group" aria-label="Data dos saldos">
        <label className="fs-date">Ver como estava em <input type="date" value={asOfDate} min={historyStart} max={todayIso}
          onChange={(event) => setAsOfDate(event.target.value && event.target.value < todayIso ? event.target.value : "")} /></label>
        {asOfDate && <button type="button" className="fs-chip" onClick={() => setAsOfDate("")}>Voltar para agora</button>}
        <span className="fs-muted">{asOfDate
          ? loadingAsOf ? "Carregando…" : asOf?.asOf?.runAt ? `Fim do dia ${asOfDate.split("-").reverse().join("/")} · última leitura do dia: ${formatWhen(asOf.asOf.runAt)}` : asOf ? `Antes do acompanhamento (começou em ${formatWhen(status?.historyStartsAt ?? null)}).` : ""
          : "Mostrando como está agora."}</span>
      </div>}

      {tab === "balances" && !detail && view && <>
        <section className="fs-composition" aria-label="De quem é o dinheiro na conta">
          <div className="fs-kpi fs-kpi--main">
            <span>Saldo nos bancos</span>
            <strong>{formatMoney(view.totals.bankCents)}</strong>
            <ul>{view.bankLines.map((line) => <li key={`${line.row}-${line.label}`}>{line.label}: {formatMoney(line.amountCents)}</li>)}</ul>
          </div>
          <div className="fs-kpi">
            <span>É de clientes</span>
            <strong>{formatMoney(view.totals.clientsNetCents)}</strong>
            <small>{formatMoney(view.totals.clientsPositiveCents)} com saldo{view.totals.clientsNegativeCents ? `, ${formatMoney(Math.abs(view.totals.clientsNegativeCents))} devendo` : ""}</small>
          </div>
          <div className="fs-kpi">
            <span>Caiu e falta a lista</span>
            <strong>{formatMoney(view.totals.pendingCents)}</strong>
            <small>{view.pendingReceipts.length} {view.pendingReceipts.length === 1 ? "valor" : "valores"} a identificar</small>
          </div>
          {view.totals.daeCents !== 0 && <div className="fs-kpi">
            <span>DAEs / despesas anotadas</span>
            <strong>{formatMoney(view.totals.daeCents)}</strong>
            <small>{view.daeLines.length} {view.daeLines.length === 1 ? "linha" : "linhas"} ainda não acertadas</small>
          </div>}
          {today && <>
            <button type="button" className="fs-kpi fs-kpi--link" onClick={openToday} title="Ver o que foi feito no dia">
              <span>{asOfDate ? "Pagamentos do dia" : "Pagamentos hoje"}</span>
              <strong>{formatMoney(today.summary.payments.cents)}</strong>
              <small>{formatMoney(today.summary.receipts.cents)} entrou · ver o dia →</small>
            </button>
            <button type="button" className="fs-kpi fs-kpi--link" onClick={openToday} title="Ver o que foi feito no dia">
              <span>{asOfDate ? "Pagamentos registrados no dia" : "Pagamentos registrados hoje"}</span>
              <strong>{today.summary.payments.count}</strong>
              <small>{today.summary.payments.count === 1 ? "lançamento" : "lançamentos"} de pagamento · ver o dia →</small>
            </button>
          </>}
        </section>

        {view.pendingReceipts.length > 0 && <section className="fs-card" aria-label="Valores a identificar">
          <h2>Caiu na conta e ainda falta a lista de pagamento</h2>
          <ul className="fs-lines">
            {view.pendingReceipts.map((line) => <li key={`${line.row}-${line.label}`}>
              <span>{line.label}{line.firstSeenAt ? <small> · desde {formatWhen(line.firstSeenAt)}</small> : null}</span>
              <Amount cents={line.amountCents} />
            </li>)}
          </ul>
        </section>}

        <section className="fs-card" aria-label="Saldo por cliente">
          <div className="fs-toolbar">
            <h2>Saldo por cliente</h2>
            <label className="fs-search"><span className="fs-visually-hidden">Pesquisar cliente</span>
              <input type="search" placeholder="Pesquisar cliente" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            {zeroCount > 0 && <label className="fs-check"><input type="checkbox" checked={showZero} onChange={(event) => setShowZero(event.target.checked)} /> Mostrar zerados ({zeroCount})</label>}
          </div>
          {accounts.length === 0 ? <p className="fs-muted">Nenhum cliente encontrado.</p> : <ul className="fs-accounts">
            {accounts.map((account) => <li key={account.key}>
              <button type="button" className="fs-account" onClick={() => void openAccount(account.key)}>
                <span className="fs-account__name">{account.displayName}
                  {account.displayName !== account.title && <small>aba {account.title}</small>}
                  {!account.referencedInSummary && <Badge tone="warning">fora do resumo</Badge>}
                  {!account.balanceMatchesSheet && <Badge tone="warning">saldo da aba difere</Badge>}
                  {account.hidden && <Badge tone="neutral">aba oculta</Badge>}
                </span>
                <span className="fs-account__meta">{account.lastActivityAt ? `Mexeu em ${formatWhen(account.lastActivityAt)}` : `${account.creditCount + account.debitCount} lançamentos`}</span>
                <Amount cents={account.balanceCents} signed />
              </button>
            </li>)}
          </ul>}
        </section>
      </>}

      {tab === "movements" && <section className="fs-card" aria-label="Movimentos do período">
        <div className="fs-toolbar">
          <div className="fs-presets" role="group" aria-label="Período">
            {([["today", "Hoje"], ["yesterday", "Ontem"], ["week", "Esta semana"], ["month", "Este mês"]] as const).map(([id, label]) => {
              const preset = presetRange(id);
              return <button key={id} type="button" className="fs-chip" aria-pressed={preset.from === range.from && preset.to === range.to} onClick={() => setRange(preset)}>{label}</button>;
            })}
          </div>
          <label className="fs-date">De <input type="date" value={range.from} max={range.to} onChange={(event) => event.target.value && setRange({ ...range, from: event.target.value })} /></label>
          <label className="fs-date">até <input type="date" value={range.to} min={range.from} onChange={(event) => event.target.value && setRange({ ...range, to: event.target.value })} /></label>
          <label className="fs-date">Cliente <select value={periodAccount} onChange={(event) => setPeriodAccount(event.target.value)}>
            <option value="">Todos</option>
            {[...data.accounts].sort((a, b) => a.displayName.localeCompare(b.displayName, "pt-BR")).map((account) => <option key={account.key} value={account.key}>{account.displayName}</option>)}
          </select></label>
          <Button variant="secondary" onClick={() => void generateImage()} disabled={!period || loadingPeriod || generatingImage}>{generatingImage ? "Gerando…" : "Gerar imagem"}</Button>
        </div>
        {loadingPeriod && !period && <p className="fs-muted">Carregando…</p>}
        {period && <PeriodView period={period} accountKey={periodAccount} />}
      </section>}

      {tab === "check" && <CheckView issues={data.issues} runs={runs} totals={data.totals} status={status} />}
    </>}
  </section>;
}

function AccountStatement({ detail, onClose, onPeriod }: { detail: AccountDetail; onClose: () => void; onPeriod: () => void }) {
  const { account } = detail;
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => { ref.current?.closest(".finance-sheet")?.scrollIntoView({ block: "start" }); }, [account.key]);
  let running = 0;
  const rows = account.entries.map((entry) => {
    running += entry.kind === "CREDIT" ? entry.amountCents : -entry.amountCents;
    return { entry, balance: running };
  }).reverse();
  return <section ref={ref} className="fs-card fs-statement" aria-label={`Extrato de ${account.displayName}`}>
    <div className="fs-toolbar">
      <h2>{account.displayName} <Amount cents={account.balanceCents} signed /></h2>
      <Button variant="secondary" onClick={onPeriod}>Ver movimentos</Button>
      <Button variant="ghost" onClick={onClose}>← Voltar para a lista</Button>
    </div>
    <p className="fs-muted">Aba “{account.title}” da planilha, do lançamento mais recente para o mais antigo. “Visto em” é quando o GrãoBase percebeu o lançamento. Sem data digitada, a data é a do dia em que ele foi visto (marcada “auto”).</p>
    {rows.length === 0 ? <p className="fs-muted">Sem lançamentos.</p> : <div className="fs-table-wrap"><table className="fs-table">
      <thead><tr><th>Linha</th><th>Data</th><th>Histórico</th><th className="fs-num">Crédito</th><th className="fs-num">Débito</th><th className="fs-num">Saldo</th><th>Visto em</th></tr></thead>
      <tbody>{rows.map(({ entry, balance }) => <tr key={entry.row} className={entry.category === "COMPANY_CHARGE" ? "fs-row--company" : undefined}>
        <td>{entry.row}</td>
        <td>{entry.date ? brDay(entry.date) : entry.firstSeenAt ? <span className="fs-auto-date" title="Sem data na planilha: dia em que o GrãoBase viu o lançamento">{brDay(isoDay(new Date(entry.firstSeenAt)))} <small>auto</small></span> : ""}</td>
        <td>{entry.description ?? ""}{entry.category === "COMPANY_CHARGE" && <> <Badge tone="accent">cobrança</Badge></>}{entry.sacks ? <small> · {entry.sacks} sc</small> : null}</td>
        <td className="fs-num">{entry.kind === "CREDIT" ? formatMoney(entry.amountCents) : ""}</td>
        <td className="fs-num">{entry.kind === "DEBIT" ? formatMoney(entry.amountCents) : ""}</td>
        <td className="fs-num"><Amount cents={balance} /></td>
        <td>{entry.firstSeenAt ? formatWhen(entry.firstSeenAt) : <span className="fs-muted">antes do início</span>}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}

function PeriodView({ period, accountKey }: { period: Period; accountKey: string }) {
  const { summary } = period;
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const cards: Array<[string, string, string]> = [
    ["Pagamentos feitos", formatMoney(summary.payments.cents), `${plural(summary.payments.count, "lançamento", "lançamentos")} · Débitos novos nas abas dos clientes`],
    ["Quantidade de pagamentos", String(summary.payments.count), `${plural(summary.payments.count, "pagamento registrado", "pagamentos registrados")} no período`],
    ["Dinheiro que entrou", formatMoney(summary.receipts.cents), `${plural(summary.receipts.count, "lançamento", "lançamentos")} · Créditos novos e valores que caíram sem lista`],
    ["Cobranças descontadas", formatMoney(summary.companyCharges.cents), `${plural(summary.companyCharges.count, "lançamento", "lançamentos")} · Débitos “planilha” (serviço da empresa)`],
    ["DAEs / despesas anotadas", formatMoney(summary.daes.cents), `${plural(summary.daes.count, "lançamento", "lançamentos")} · ${summary.daesSettled.count} acertadas no período`]
  ];
  const opening = accountKey ? period.opening?.accounts[accountKey]?.cents ?? null : period.opening?.bankCents ?? null;
  const closing = accountKey ? period.closing?.accounts[accountKey]?.cents ?? null : period.closing?.bankCents ?? null;
  const byDay = new Map<string, FinanceEvent[]>();
  for (const event of [...period.events].reverse()) {
    const day = event.day ?? isoDay(new Date(event.observedAt));
    byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  return <>
    {period.partial && <p className="fs-notice">O GrãoBase acompanha a planilha desde {formatWhen(period.historyStartsAt)}. O que foi lançado antes disso não aparece como movimento.</p>}
    {summary.undated && summary.undated.count > 0 && <p className="fs-muted">{summary.undated.count === 1 ? "1 lançamento novo veio" : `${summary.undated.count} lançamentos novos vieram`} sem data na planilha; o GrãoBase usou o dia em que viu cada um (marcados “data auto”). Se algum for de outro dia, basta digitar a data na coluna DATA.</p>}
    <div className="fs-period-balance">
      <span>{accountKey ? "Saldo do cliente" : "Saldo nos bancos"} no início: <strong>{opening === null ? "antes do acompanhamento" : formatMoney(opening)}</strong></span>
      <span>no fim: <strong>{formatMoney(closing)}</strong></span>
    </div>
    <div className="fs-summary">
      {cards.map(([label, value, hint]) => <div key={label} className="fs-kpi">
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{hint}</small>
      </div>)}
    </div>
    {period.events.length === 0 ? <p className="fs-muted">{period.partial
      ? `Nada mudou na planilha desde que o acompanhamento começou (${formatWhen(period.historyStartsAt)}). Cada lançamento novo, pagamento, recebimento, DAE ou saldo do banco, passa a aparecer aqui alguns minutos depois de digitado.`
      : "Nada mudou na planilha neste período."}</p> : [...byDay.entries()].map(([day, events]) => <section key={day} className="fs-day">
      <h3>{capitalize(dayLabel.format(new Date(`${day}T12:00:00-03:00`)))}</h3>
      <ul className="fs-events">
        {events.map((event) => <li key={event.id}>
          <span className="fs-events__time" title={`Percebido pelo GrãoBase em ${formatWhen(event.observedAt)}`}>{event.usesEntryDate && event.entryDate ? brDay(event.entryDate).slice(0, 5) : timeOnly.format(new Date(event.observedAt))}</span>
          <span className="fs-events__what">
            <Badge tone={eventTone(event)}>{eventLabel(event)}</Badge>
            <strong>{event.accountName ?? event.description ?? ""}</strong>
            {event.accountName && event.description ? <small>{event.description}</small> : null}
            {event.kind === "ENTRY_CHANGED" || event.kind === "BANK_BALANCE" ? <small>antes: {formatMoney(event.previousAmountCents)}</small> : null}
            {event.kind === "ENTRY_ADDED" && event.undated ? <Badge tone="neutral">data auto</Badge> : null}
            {event.usesEntryDate && isoDay(new Date(event.observedAt)) !== event.entryDate ? <small>lançado na planilha em {formatWhen(event.observedAt)}</small> : null}
          </span>
          <Amount cents={signedEventCents(event)} signed={event.kind.startsWith("ENTRY")} />
        </li>)}
      </ul>
    </section>)}
    <p className="fs-muted">Lançamentos com data na coluna DATA da planilha entram no dia digitado. Os sem data recebem automaticamente o dia em que o GrãoBase os viu. As demais mudanças (saldo do banco, DAEs, correções), entram no dia e na hora em que o GrãoBase percebeu a mudança (leitura a cada poucos minutos).</p>
  </>;
}

function CheckView({ issues, runs, totals, status }: { issues: Issue[]; runs: Run[] | null; totals: Totals; status?: Status }) {
  const tone: Record<Issue["severity"], StatusTone> = { BLOCK: "danger", WARN: "warning", INFO: "info" };
  const runStatus: Record<string, [string, StatusTone]> = {
    PUBLISHED: ["Lida", "success"], REJECTED: ["Segurada", "warning"], FAILED: ["Falhou", "danger"], RUNNING: ["Lendo", "info"]
  };
  return <>
    <section className="fs-card" aria-label="Pontos de atenção na planilha">
      <h2>Pontos de atenção na planilha</h2>
      <p className="fs-muted">O GrãoBase não corrige nada na planilha; estes avisos são para o financeiro conferir.</p>
      {totals.reportedResultCents !== null && <p>Resultado na planilha: <strong>{formatMoney(totals.reportedResultCents)}</strong> · calculado pelo GrãoBase: <strong>{formatMoney(totals.computedResultCents)}</strong></p>}
      {issues.length === 0 ? <p className="fs-muted">Nenhum ponto de atenção.</p> : <ul className="fs-issues">
        {issues.map((issue, index) => <li key={`${issue.code}-${index}`}>
          <Badge tone={tone[issue.severity]}>{issue.severity === "INFO" ? "Info" : "Atenção"}</Badge>
          <span>{issue.message}{issue.sheet ? <small> · aba {issue.sheet}{issue.cell ? ` ${issue.cell}` : ""}</small> : null}</span>
        </li>)}
      </ul>}
    </section>
    <section className="fs-card" aria-label="Leituras da planilha">
      <h2>Leituras da planilha</h2>
      <p className="fs-muted">Verificação a cada {status?.syncMinutes ?? 5} minutos; a planilha só é lida de novo quando muda. Uma leitura que falha ou é segurada não apaga os números da última leitura válida.</p>
      {!runs ? <p className="fs-muted">Carregando…</p> : <div className="fs-table-wrap"><table className="fs-table">
        <thead><tr><th>Início</th><th>Origem</th><th>Situação</th><th className="fs-num">Mudanças</th><th className="fs-num">Avisos</th><th>Detalhe</th></tr></thead>
        <tbody>{runs.map((run) => {
          const [label, runTone] = runStatus[run.status] ?? [run.status, "neutral" as StatusTone];
          return <tr key={run.id}>
            <td>{formatWhen(run.startedAt)}</td>
            <td>{run.trigger === "MANUAL" ? "Botão" : run.trigger === "STARTUP" ? "Início do servidor" : "Automática"}</td>
            <td><Badge tone={runTone}>{label}</Badge>{run.isBaseline ? <small> · primeira leitura</small> : null}</td>
            <td className="fs-num">{run.eventCount ?? ""}</td>
            <td className="fs-num">{run.warnings || ""}</td>
            <td>{run.error ?? ""}</td>
          </tr>;
        })}</tbody>
      </table></div>}
    </section>
  </>;
}

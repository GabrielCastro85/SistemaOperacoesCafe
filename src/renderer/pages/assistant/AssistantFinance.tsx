import { useEffect, useState } from "react";
import type { AccountPayable, BusinessPartner, ClientCharge } from "../../../shared/types/domain";
import { formatCurrencyFromCents, formatDateBr } from "../../../shared/utils/format";
import { formatStatusLabel } from "../../../shared/utils/statusLabels";
import { Alert, Button, Card, Input, Select } from "../../design-system";
import { normalizeName } from "./consultationPeriod";

export type FinanceRequest = { kind: "due"; nextWeek?: boolean; name?: never } | { kind: "balance"; name?: string; nextWeek?: never };

export function financeQuestion(question: string): FinanceRequest | null {
  const text = normalizeName(question).replace(/[?.!]+$/, "");
  if (/^(?:(?:o que|quais contas|quais cobrancas) )?(?:vence|vencem) (?:esta|nesta|na proxima) semana$/.test(text)) {
    return { kind: "due", nextWeek: text.includes("proxima") };
  }
  const balance = text.match(/^quanto (?:o cliente |a cliente |o |a )?(.+?) (?:ainda )?(?:tem em aberto|deve)$/)
    ?? text.match(/^(?:quanto (?:ainda )?tem em aberto|qual (?:e )?o saldo em aberto) (?:do|da|de|para) (?:cliente )?(.+)$/);
  return balance ? { kind: "balance", name: /^(?:esse|este|essa|esta) cliente$/.test(balance[1]) ? "" : balance[1] } : null;
}

export function weekRange(today: string, next = false): { start: string; end: string } {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7 + (next ? 7 : 0));
  const start = date.toISOString().slice(0, 10);
  date.setUTCDate(date.getUTCDate() + 6);
  return { start, end: date.toISOString().slice(0, 10) };
}

const openChargeStatuses = new Set(["ISSUED", "PARTIALLY_PAID", "OVERDUE"]);
const openPayableStatuses = new Set(["OPEN", "SCHEDULED", "OVERDUE", "PARTIALLY_PAID", "CONTESTED"]);

type FinancialRow = { id: string; label: string; due: string | null; amount: number | null; href: string; status: string };

function chargeRow(charge: ClientCharge, name: string): FinancialRow {
  return { id: charge.id, label: [name, charge.chargeNumber ?? charge.referenceCode ?? "Cobrança"].join(" · "), due: charge.dueDate,
    amount: charge.openAmountCents, href: `#/charges?tab=history&cobranca=${encodeURIComponent(charge.id)}`, status: formatStatusLabel(charge.status) };
}

function payableRow(payable: AccountPayable): FinancialRow {
  return { id: payable.id, label: `${payable.payeeNameSnapshot} · ${payable.description}`, due: payable.dueDate, amount: payable.openAmountCents,
    href: `#/finance/payables/${encodeURIComponent(payable.id)}`, status: formatStatusLabel(payable.status) };
}

function FinancialRows({ title, rows }: { title: string; rows: FinancialRow[] }): JSX.Element {
  const sorted = [...rows].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const unknown = rows.filter((row) => row.amount === null).length;
  return (
    <section>
      <h4>{title}</h4>
      <p><strong>{formatCurrencyFromCents(rows.reduce((total, row) => total + (row.amount ?? 0), 0))}</strong> · {rows.length} lançamento(s)</p>
      {unknown > 0 && <p>{unknown} lançamento(s) com valor a definir.</p>}
      {sorted.length > 0 ? (
        <ul>{sorted.map((row) => (
          <li key={row.id}>
            <a href={row.href}>{row.label}</a> · {row.due ? formatDateBr(row.due) : "Sem vencimento"} · {row.amount === null ? "Valor a definir" : formatCurrencyFromCents(row.amount)} · {row.status}
          </li>
        ))}</ul>
      ) : <p>Nenhum lançamento encontrado.</p>}
    </section>
  );
}

export function AssistantFinance({ request, organizationId, ownLegalEntityId, companyName }: {
  request: FinanceRequest; organizationId: string; ownLegalEntityId: string | null; companyName: string;
}): JSX.Element {
  const balance = request.kind === "balance";
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  const week = weekRange(today, request.nextWeek);
  const [start, setStart] = useState(week.start);
  const [end, setEnd] = useState(week.end);
  const [name, setName] = useState(request.name ?? "");
  const [clientId, setClientId] = useState("");
  const [clients, setClients] = useState<BusinessPartner[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingClients, setLoadingClients] = useState(balance);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ label: string; receivable: FinancialRow[]; payable: FinancialRow[] } | null>(null);

  useEffect(() => {
    if (!balance) return;
    let active = true;
    void window.operationsCafe.listBusinessPartners({ organizationId, status: "all" }).then((partners) => {
      if (!active) return;
      const listed = partners.filter((partner) => partner.roles.includes("CLIENT"));
      setClients(listed);
      const matches = listed.filter((partner) => request.name && normalizeName(partner.displayName).includes(normalizeName(request.name)));
      if (matches.length === 1) setClientId(matches[0].id);
    }).catch(() => { if (active) setError("Não foi possível carregar os clientes."); })
      .finally(() => { if (active) setLoadingClients(false); });
    return () => { active = false; };
  }, [balance, organizationId, request.name]);

  async function consult(): Promise<void> {
    if (loading || !organizationId || (balance ? !clientId : !start || !end || start > end)) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const [charges, payables, partners] = await Promise.all([
        window.operationsCafe.listClientCharges({ organizationId, clientPartnerId: balance ? clientId : undefined, readOnly: true }),
        balance ? Promise.resolve([]) : window.operationsCafe.listAccountsPayable({ organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined, readOnly: true }),
        balance ? Promise.resolve(clients) : window.operationsCafe.listBusinessPartners({ organizationId, status: "all" })
      ]);
      const names = new Map(partners.map((partner) => [partner.id, partner.displayName]));
      const inRange = (date: string | null): boolean => Boolean(date && date >= start && date <= end);
      const receivable = charges.filter((charge) => (!ownLegalEntityId || charge.ownLegalEntityId === ownLegalEntityId)
        && (!balance || charge.clientPartnerId === clientId) && openChargeStatuses.has(charge.status) && charge.openAmountCents > 0 && (balance || inRange(charge.dueDate)))
        .map((charge) => chargeRow(charge, names.get(charge.clientPartnerId) ?? "Cliente"));
      const payable = payables.filter((item) => (!ownLegalEntityId || item.ownLegalEntityId === ownLegalEntityId) && !item.isPersonal && openPayableStatuses.has(item.status)
        && (item.openAmountCents === null || item.openAmountCents > 0) && inRange(item.dueDate)).map(payableRow);
      setResult({ label: `${companyName} · ${balance ? names.get(clientId) ?? "Cliente" : `${formatDateBr(start)} a ${formatDateBr(end)}`}`, receivable, payable });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir a consulta.");
    } finally { setLoading(false); }
  }

  return (
    <Card title={balance ? "Cobranças em aberto por cliente" : "Vencimentos da semana"}>
      <form onSubmit={(event) => { event.preventDefault(); void consult(); }}>
        <div className="form-grid">
          {balance ? (
            <>
              <Input label="Buscar cliente" value={name} onChange={(event) => { setName(event.target.value); setClientId(""); }} disabled={loading} />
              <Select label="Cliente" required value={clientId} onChange={(event) => setClientId(event.target.value)} disabled={loading || loadingClients}>
                <option value="">{loadingClients ? "Carregando…" : "Escolha o cliente"}</option>
                {clients.filter((item) => normalizeName(item.displayName).includes(normalizeName(name))).map((item) => (
                  <option key={item.id} value={item.id}>{item.displayName}{item.documentNumber ? ` · ${item.documentNumber}` : ""}</option>
                ))}
              </Select>
            </>
          ) : (
            <>
              <Input label="De" type="date" required value={start} onChange={(event) => setStart(event.target.value)} disabled={loading} />
              <Input label="Até" type="date" required min={start} value={end} onChange={(event) => setEnd(event.target.value)} disabled={loading} />
            </>
          )}
        </div>
        <Button type="submit" variant="primary" loading={loading} disabled={!organizationId || (balance ? !clientId : !start || !end || start > end)}>Consultar</Button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      {result && (
        <div className="assistant-consultation-result" aria-live="polite">
          <p><strong>{result.label}</strong></p>
          {!balance && <FinancialRows title="Contas a pagar" rows={result.payable} />}
          <FinancialRows title={balance ? "Saldo de cobranças emitidas" : "Cobranças a receber"} rows={result.receivable} />
        </div>
      )}
    </Card>
  );
}

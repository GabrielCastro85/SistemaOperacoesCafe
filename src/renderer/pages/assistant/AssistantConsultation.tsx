import { useEffect, useMemo, useState } from "react";
import type { BusinessPartner, ClientBillingProfile, CompanyPeriodNotesResult, FiscalDocument, Operation } from "../../../shared/types/domain";
import { billingPeriodicityLabels } from "../../../shared/utils/billingPeriodicityLabels";
import { sumDecimalTexts } from "../../../shared/utils/decimal";
import { formatCnpj, formatCurrencyFromCents, formatDateOnlyBr, formatSacks } from "../../../shared/utils/format";
import { FormGrid } from "../../components/layout/SectionPrimitives";
import { Alert, Button, Card, Input, Select } from "../../design-system";
import { currentMonth, monthRange, normalizeName, previousMonth, type ConsultationRequest } from "./consultationPeriod";

const titles = {
  client: "Sacas por cliente",
  supplier: "Sacas por fornecedor",
  closing: "Conferir fechamento"
};

type OperationRow = { operation: Operation; document: FiscalDocument };
type SalesResult = { rows: OperationRow[]; partnerNames: Map<string, string>; closing: boolean; billingProfiles: Map<string, ClientBillingProfile>; billingProfilesIncomplete: boolean };
type Result = { label: string } & ({ supplier: CompanyPeriodNotesResult; sourceHref: string } | { sales: SalesResult });

function sumSacks(values: string[]): string {
  return formatSacks(values.length ? sumDecimalTexts(values) : "0");
}

function SupplierResult({ result, sourceHref }: { result: CompanyPeriodNotesResult; sourceHref: string }): JSX.Element {
  const [unit, setUnit] = useState("");
  const rows = unit ? result.rows.filter((row) => row.issuerCnpj === unit) : result.rows;
  return (
    <>
      <p className="muted">Total das notas emitidas pelo fornecedor e registradas no período.</p>
      {result.issuers.length > 0 && (
        <Select label="Unidade do fornecedor" value={unit} onChange={(event) => setUnit(event.target.value)}>
          <option value="">Todas as unidades encontradas</option>
          {result.issuers.map((issuer) => <option key={issuer.cnpj} value={issuer.cnpj}>{issuer.label} · {formatCnpj(issuer.cnpj)}</option>)}
        </Select>
      )}
      {rows.length ? (
        <>
          <p><strong>{sumSacks(rows.map((row) => row.sacksDecimal))} sacas</strong> em {rows.length} nota(s)</p>
          <details>
            <summary>Ver notas do total</summary>
            <ul>{rows.map((row) => <li key={row.documentId}>NF {row.documentNumber} · {formatDateOnlyBr(row.issueDate)} · {row.issuerLabel ?? row.issuerName} · {formatSacks(row.sacksDecimal)} sacas</li>)}</ul>
          </details>
        </>
      ) : <p>Nenhuma nota encontrada para esse fornecedor no período.</p>}
      <a href={sourceHref}>Abrir Notas por fornecedor</a>
    </>
  );
}

function SalesRows({ rows }: { rows: OperationRow[] }): JSX.Element {
  return (
    <ul>
      {rows.map(({ operation, document }) => (
        <li key={operation.id}>
          <a href={`#/operations?nota=${encodeURIComponent(document.accessKey ?? document.documentNumber)}`}>NF {document.documentNumber}{document.series ? ` / série ${document.series}` : ""}</a> · {formatDateOnlyBr(operation.operationDate)} · {formatSacks(operation.quantitySacks)} sacas · {formatCurrencyFromCents(operation.serviceAmountCents)}
        </li>
      ))}
    </ul>
  );
}

function ClosingResult({ result }: { result: SalesResult }): JSX.Element {
  const [perNote, setPerNote] = useState(() => new Set([...result.billingProfiles].filter(([, profile]) => profile.settlesPerNote).map(([id]) => id)));
  const groups = new Map<string, OperationRow[]>();
  for (const row of result.rows) {
    const id = row.operation.responsiblePartnerId;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  const toReview = result.rows.filter(({ operation }) => !perNote.has(operation.responsiblePartnerId));
  return (
    <>
      <p><strong>{toReview.length} operação(ões) a conferir</strong> · {formatCurrencyFromCents(toReview.reduce((sum, { operation }) => sum + operation.serviceAmountCents, 0))} em serviços</p>
      {result.rows.length === 0 && <p>Nenhuma venda sem cobrança vinculada neste período.</p>}
      <p className="muted">Vendas sem cobrança vinculada. O Assistente aplica a forma de cobrança cadastrada. Você pode ajustar a separação para esta conferência.</p>
      {result.billingProfilesIncomplete && <Alert tone="warning">Algumas formas de cobrança não puderam ser carregadas. Confira esses clientes antes de usar o total.</Alert>}
      {perNote.size > 0 && <p>{result.rows.length - toReview.length} operação(ões) separada(s) para acerto nota por nota.</p>}
      {Array.from(groups, ([id, rows]) => {
        const label = result.partnerNames.get(id) ?? "Cliente sem nome";
        const profile = result.billingProfiles.get(id);
        const cadence = profile ? profile.settlesPerNote ? "Nota por nota" : billingPeriodicityLabels[profile.periodicity] : "Forma de cobrança não definida";
        const missingRates = rows.filter(({ operation }) => operation.appliedRateValueCents === 0 && !operation.rateWasManuallyOverridden).length;
        const pending = rows.filter(({ operation, document }) => document.hasPendingIssues || document.status === "PENDING" || operation.status === "PENDING").length;
        return (
          <div key={id} className="assistant-closing-group">
            <label>
              <input type="checkbox" checked={perNote.has(id)} onChange={(event) => {
                const checked = event.target.checked;
                setPerNote((current) => {
                  const next = new Set(current);
                  if (checked) next.add(id);
                  else next.delete(id);
                  return next;
                });
              }} />
              {" "} {label} acerta nota por nota
            </label>
            <details>
              <summary>{label} · {cadence} · {new Set(rows.map(({ document }) => document.id)).size} nota(s){missingRates ? ` · ${missingRates} sem tarifa` : ""}{pending ? ` · ${pending} com pendência` : ""}</summary>
              <SalesRows rows={rows} />
              <a href={`#/charges?tab=history&search=${encodeURIComponent(label)}`}>Ver histórico de cobranças</a>
            </details>
          </div>
        );
      })}
    </>
  );
}

export function AssistantConsultation({ request, organizationId, ownLegalEntityId, companyName }: {
  request: ConsultationRequest;
  organizationId: string;
  ownLegalEntityId: string | null;
  companyName: string;
}): JSX.Element {
  const [month, setMonth] = useState(request.month ?? (request.kind === "closing" ? previousMonth() : currentMonth()));
  const [name, setName] = useState(request.name ?? "");
  const [partnerId, setPartnerId] = useState("");
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [partnersLoading, setPartnersLoading] = useState(request.kind === "client");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const isClient = request.kind === "client";
  const isSupplier = request.kind === "supplier";

  useEffect(() => {
    if (!isClient) return;
    let active = true;
    window.operationsCafe.listBusinessPartners({ organizationId, status: "all" })
      .then((items) => {
        if (!active) return;
        const clients = items.filter((item) => item.roles.includes("CLIENT") || item.roles.includes("BUYER"));
        setPartners(clients);
        const matches = request.name ? clients.filter((item) => normalizeName(item.displayName).includes(normalizeName(request.name ?? ""))) : [];
        if (matches.length === 1) setPartnerId(matches[0].id);
      })
      .catch(() => { if (active) setError("Não foi possível carregar os clientes."); })
      .finally(() => { if (active) setPartnersLoading(false); });
    return () => { active = false; };
  }, [isClient, organizationId, request.name]);

  const visiblePartners = useMemo(() => partners.filter((partner) => normalizeName(partner.displayName).includes(normalizeName(name))), [partners, name]);

  async function consult(): Promise<void> {
    if (loading || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
    setError("");
    setResult(null);
    setLoading(true);
    const period = monthRange(month);
    const scope = { organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined };
    const label = `${companyName} · ${formatDateOnlyBr(period.periodStart)} a ${formatDateOnlyBr(period.periodEnd)}`;
    try {
      if (isSupplier) {
        const supplier = await window.operationsCafe.listCompanyPeriodNotes({ ...scope, ...period, search: name.trim() });
        const query = new URLSearchParams({ fornecedor: name.trim(), inicio: period.periodStart, fim: period.periodEnd });
        setResult({ supplier, sourceHref: `#/company-notes?${query}`, label: `${label} · ${name.trim()}` });
        return;
      }
      const closing = request.kind === "closing";
      const [operations, documents, clients] = await Promise.all([
        window.operationsCafe.listOperations({ ...scope, ...period, responsiblePartnerId: isClient ? partnerId : undefined, billingStatus: closing ? "UNBILLED" : "all" }),
        window.operationsCafe.listFiscalDocuments(scope),
        closing ? window.operationsCafe.listBusinessPartners({ organizationId, status: "all" }) : Promise.resolve(partners)
      ]);
      const documentsById = new Map(documents.map((document) => [document.id, document]));
      const rows: OperationRow[] = [];
      for (const operation of operations) {
        const document = documentsById.get(operation.fiscalDocumentId);
        if (!document || document.status === "CANCELED" || operation.status === "CANCELED" || operation.operationType !== "SALE") continue;
        if (closing && operation.clientChargeId) continue;
        rows.push({ operation, document });
      }
      const partnerNames = new Map(clients.map((client) => [client.id, client.displayName]));
      const billingProfiles = new Map<string, ClientBillingProfile>();
      let billingProfilesIncomplete = false;
      if (closing) {
        const partnerIds = [...new Set(rows.map(({ operation }) => operation.responsiblePartnerId))];
        const profiles = await Promise.allSettled(partnerIds.map((id) => window.operationsCafe.getBillingProfile(id)));
        for (const outcome of profiles) {
          if (outcome.status === "rejected") {
            billingProfilesIncomplete = true;
            continue;
          }
          const profile = outcome.value;
          if (profile?.isActive && profile.organizationId === organizationId && (!profile.ownLegalEntityId || profile.ownLegalEntityId === ownLegalEntityId)) {
            billingProfiles.set(profile.businessPartnerId, profile);
          }
        }
      }
      setResult({ label: isClient ? `${label} · ${partnerNames.get(partnerId) ?? ""}` : label, sales: { rows, partnerNames, closing, billingProfiles, billingProfilesIncomplete } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir a consulta.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card title={titles[request.kind]}>
      <form onSubmit={(event) => { event.preventDefault(); void consult(); }}>
        {request.asksForOrders && <Alert tone="info">O Assistente ainda não tem uma fonte de pedidos de fornecedores. Você pode consultar as sacas das notas registradas para esse fornecedor.</Alert>}
        <FormGrid>
          <Input type="month" label="Mês" value={month} onChange={(event) => setMonth(event.target.value)} required disabled={loading} />
          {isSupplier && <Input label="Fornecedor" placeholder="Nome ou CNPJ do emitente" value={name} onChange={(event) => setName(event.target.value)} required minLength={3} disabled={loading} />}
          {isClient && (
            <>
              <Input label="Buscar cliente" value={name} onChange={(event) => { setName(event.target.value); setPartnerId(""); }} disabled={loading} />
              <Select label="Cliente" value={partnerId} onChange={(event) => setPartnerId(event.target.value)} disabled={partnersLoading || loading} required>
                <option value="">{partnersLoading ? "Carregando clientes…" : visiblePartners.length ? "Escolha o cliente" : "Nenhum cliente encontrado"}</option>
                {visiblePartners.map((partner) => <option key={partner.id} value={partner.id}>{partner.displayName}{partner.documentNumber ? ` · ${partner.documentNumber}` : ""}</option>)}
              </Select>
            </>
          )}
        </FormGrid>
        <Button type="submit" variant="primary" loading={loading} disabled={!organizationId || !month || (isClient && !partnerId) || (isSupplier && name.trim().length < 3)}>Consultar</Button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      {result && (
        <div aria-live="polite" className="assistant-consultation-result">
          <p><strong>{result.label}</strong></p>
          {"supplier" in result ? <SupplierResult result={result.supplier} sourceHref={result.sourceHref} /> : result.sales.closing ? <ClosingResult result={result.sales} /> : (
            <>
              <p><strong>{sumSacks(result.sales.rows.map(({ operation }) => operation.quantitySacks))} sacas</strong> em {new Set(result.sales.rows.map(({ document }) => document.id)).size} nota(s) de venda</p>
              {result.sales.rows.length > 0 && <details><summary>Ver notas do total</summary><SalesRows rows={result.sales.rows} /></details>}
              <a href="#/operations">Abrir Notas e operações</a>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

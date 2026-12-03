import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BootstrapData, BusinessPartner, TransferReconciliation, TransferReconciliationAvailableInvoice, TransferReconciliationClientBalance, TransferReconciliationInvoice } from "../../../shared/types/domain";
import { formatCnpj, formatCurrencyFromCents, formatDateOnlyBr, parseCurrencyToCents } from "../../../shared/utils/format";
import { transferOverLimitMessage, transferUsageLabel, transferUsageSummary } from "../../../shared/utils/transferReconciliationUsage";
import { PageHeader } from "../../design-system";
import { requestDecision } from "../../utils/dialogs";

type PaymentDraft = { id?: string; beneficiaryName: string; beneficiaryDocument: string; description: string; paymentDate: string; amount: string; notes: string };

const today = (): string => new Date().toISOString().slice(0, 10);
const emptyPayment = (): PaymentDraft => ({ beneficiaryName: "", beneficiaryDocument: "", description: "", paymentDate: today(), amount: "", notes: "" });

export function paymentHasUserInput(payment: PaymentDraft): boolean {
  return Boolean(
    payment.beneficiaryName.trim()
    || payment.beneficiaryDocument.trim()
    || payment.description.trim()
    || payment.amount.trim()
    || payment.notes.trim()
  );
}

function searchText(value: string): string {
  // 09/11, 09-11 e 09.11 valem igual (datas e valores aparecem de jeitos diferentes).
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/(\d)[-./](?=\d)/g, "$1/");
}
// "A, B +3": as duas primeiras empresas e quantas mais (todas no title).
function companyList(names: string[]): string {
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ");
}
function searchWords(value: string): string[] {
  return searchText(value).split(/\s+/).filter(Boolean);
}

export function TransferReconciliationsPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  // Empresa/CNPJ em operacao: a lista de notas mostra so as faturadas por ela.
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? "";
  const ownLegalEntityName = data.legalEntities.find((entity) => entity.id === ownLegalEntityId)?.tradeName ?? "";
  const [tab, setTab] = useState<"LIST" | "BALANCES">("LIST");
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [history, setHistory] = useState<TransferReconciliation[]>([]);
  const [balances, setBalances] = useState<TransferReconciliationClientBalance[]>([]);
  const [editing, setEditing] = useState(false);
  const [editorStep, setEditorStep] = useState<"INVOICES" | "PAYMENTS">("INVOICES");
  const [id, setId] = useState<string>();
  const [counterpartyRole, setCounterpartyRole] = useState<"CLIENT" | "SUPPLIER">("CLIENT");
  const [sourceMode, setSourceMode] = useState<"INVOICES" | "MANUAL">("INVOICES");
  const [manualSourceAmount, setManualSourceAmount] = useState("");
  const [clientId, setClientId] = useState("");
  const [referenceDate, setReferenceDate] = useState(today());
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [invoices, setInvoices] = useState<TransferReconciliationAvailableInvoice[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  // Filtro por empresa/CNPJ da nota (destinatario na venda, emitente na compra),
  // independente do cliente em que a nota foi lancada.
  const [partyFilter, setPartyFilter] = useState("");
  const [invoiceLimit, setInvoiceLimit] = useState(10);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  // Enquanto a primeira busca nao volta, a lista mostra "Carregando" (antes
  // aparecia "Nenhuma conferencia registrada" por alguns segundos).
  const [historyLoaded, setHistoryLoaded] = useState(false);
  // Busca na lista de conferencias (nome, titulo, data, valores, situacao).
  const [historySearch, setHistorySearch] = useState("");
  const [selected, setSelected] = useState<Record<string, string>>({});
  // Notas gravadas no repasse ao abrir (para achar as que foram canceladas depois).
  const [savedInvoices, setSavedInvoices] = useState<TransferReconciliationInvoice[]>([]);
  const [payments, setPayments] = useState<PaymentDraft[]>([emptyPayment()]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paymentListRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!organizationId) return;
    // A lista de clientes e' essencial para iniciar uma conferencia. Ela deve
    // continuar disponivel mesmo se o historico ou o resumo ainda estiverem
    // aguardando a primeira sincronizacao/migracao neste computador.
    // Clientes, conferencias e saldos ao mesmo tempo (antes: clientes primeiro).
    const [partnersResult, rowsResult, balancesResult] = await Promise.allSettled([
      window.operationsCafe.listBusinessPartners({ role: counterpartyRole, status: "active" }),
      window.operationsCafe.listTransferReconciliations({ organizationId, status: "ALL" }),
      window.operationsCafe.listTransferReconciliationClientBalances(organizationId)
    ]);
    if (partnersResult.status === "fulfilled") setPartners(partnersResult.value);
    else {
      setPartners([]);
      setMessage(`Não foi possível carregar ${counterpartyRole === "SUPPLIER" ? "os fornecedores" : "os clientes"}: ${partnersResult.reason instanceof Error ? partnersResult.reason.message : "falha inesperada"}`);
    }
    if (rowsResult.status === "fulfilled") setHistory(rowsResult.value);
    setHistoryLoaded(true);
    if (balancesResult.status === "fulfilled") setBalances(balancesResult.value);
    const failure = rowsResult.status === "rejected" ? rowsResult.reason : balancesResult.status === "rejected" ? balancesResult.reason : null;
    if (failure) setMessage(`Clientes carregados, mas parte das conferências ainda não pôde ser consultada: ${failure instanceof Error ? failure.message : "falha inesperada"}`);
  }, [counterpartyRole, organizationId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!clientId || !editing || sourceMode !== "INVOICES") { setInvoices([]); return; }
    let active = true;
    setLoadingInvoices(true);
    setMessage(null);
    void window.operationsCafe.listTransferReconciliationInvoices({ organizationId, clientPartnerId: clientId, counterpartyRole, reconciliationId: id, partyDocuments: partyFilter ? [partyFilter] : undefined })
      .then((rows) => {
        if (!active) return;
        setInvoices((Array.isArray(rows) ? rows : []).filter((row) => row && typeof row.fiscalDocumentId === "string").map((row) => ({
          ...row,
          organizationId: String(row.organizationId ?? ""), organizationName: String(row.organizationName ?? "Empresa não informada"),
          documentNumber: String(row.documentNumber ?? ""), issueDate: String(row.issueDate ?? ""),
          invoiceTotalCents: Number.isFinite(Number(row.invoiceTotalCents)) ? Number(row.invoiceTotalCents) : 0,
          previouslyUsedCents: Number.isFinite(Number(row.previouslyUsedCents)) ? Number(row.previouslyUsedCents) : 0,
          availableCents: Number.isFinite(Number(row.availableCents)) ? Number(row.availableCents) : 0,
          usedIn: Array.isArray(row.usedIn) ? row.usedIn : []
        })));
      })
      .catch((error: unknown) => { if (active) { setInvoices([]); setMessage(`Não foi possível carregar as notas: ${error instanceof Error ? error.message : "falha inesperada"}`); } })
      .finally(() => { if (active) setLoadingInvoices(false); });
    return () => { active = false; };
  }, [clientId, counterpartyRole, editing, id, organizationId, partyFilter, sourceMode]);

  const totalSource = useMemo(() => sourceMode === "MANUAL"
    ? Math.max(0, parseCurrencyToCents(manualSourceAmount || "0"))
    : Object.values(selected).reduce((sum, value) => sum + Math.max(0, parseCurrencyToCents(value || "0")), 0), [manualSourceAmount, selected, sourceMode]);
  const totalPayments = useMemo(() => payments.reduce((sum, item) => sum + Math.max(0, parseCurrencyToCents(item.amount || "0")), 0), [payments]);
  const balance = totalSource - totalPayments;
  // Todas as notas que batem com a pesquisa (inclusive as que ainda nao aparecem
  // por causa do "Mostrar mais notas"); a lista mostra so as primeiras.
  // Notas da empresa em operacao. Nota ja marcada nesta conferencia (de outra
  // empresa, feita antes desta regra) continua aparecendo para poder desmarcar.
  const companyInvoices = useMemo(() => ownLegalEntityId
    ? invoices.filter((invoice) => !invoice.ownLegalEntityId || invoice.ownLegalEntityId === ownLegalEntityId || invoice.fiscalDocumentId in selected)
    : invoices, [invoices, ownLegalEntityId, selected]);
  const partyOptions = useMemo(() => {
    const byDocument = new Map<string, string>();
    for (const invoice of companyInvoices) {
      const document = invoice.partyDocument ?? "";
      if (!document || byDocument.has(document)) continue;
      byDocument.set(document, (counterpartyRole === "SUPPLIER" ? invoice.issuerName : invoice.recipientName) ?? document);
    }
    return [...byDocument.entries()].sort((left, right) => left[1].localeCompare(right[1], "pt-BR"));
  }, [counterpartyRole, companyInvoices]);
  const matchingInvoices = useMemo(() => {
    const term = invoiceSearch.trim().toLocaleLowerCase("pt-BR");
    const byParty = partyFilter ? companyInvoices.filter((invoice) => invoice.partyDocument === partyFilter) : companyInvoices;
    return term ? byParty.filter((invoice) => [invoice.organizationName, invoice.documentNumber, invoice.issuerName, invoice.recipientName, invoice.issueDate].some((value) => String(value ?? "").toLocaleLowerCase("pt-BR").includes(term))) : byParty;
  }, [invoiceSearch, companyInvoices, partyFilter]);
  const filteredInvoices = useMemo(() => matchingInvoices.slice(0, invoiceLimit), [invoiceLimit, matchingInvoices]);
  // "Marcar todas": so notas com saldo disponivel, usando o saldo inteiro de cada uma.
  const selectableInvoices = useMemo(() => matchingInvoices.filter((invoice) => invoice.availableCents > 0), [matchingInvoices]);
  const allSelectableChecked = selectableInvoices.length > 0 && selectableInvoices.every((invoice) => invoice.fiscalDocumentId in selected);
  const someSelectableChecked = selectableInvoices.some((invoice) => invoice.fiscalDocumentId in selected);
  const toggleAllInvoices = (checked: boolean): void => setSelected((current) => {
    const next = { ...current };
    for (const invoice of selectableInvoices) {
      if (checked) next[invoice.fiscalDocumentId] ??= (invoice.availableCents / 100).toFixed(2).replace(".", ",");
      else delete next[invoice.fiscalDocumentId];
    }
    return next;
  });
  const filteredHistory = useMemo(() => {
    const words = searchWords(historySearch);
    if (!words.length) return history;
    return history.filter((row) => {
      const haystack = searchText([
        row.clientName, row.title, row.counterpartyRole === "SUPPLIER" ? "fornecedor" : "cliente",
        ...(row.ownCompanyNames ?? []), ...(row.partyCompanyNames ?? []),
        row.sourceMode === "MANUAL" ? "valor manual" : "notas fiscais",
        row.status === "DRAFT" ? "rascunho" : row.status === "COMPLETED" ? "concluida" : "cancelada",
        row.referenceDate, formatDateOnlyBr(row.referenceDate),
        formatCurrencyFromCents(row.totalSourceCents), formatCurrencyFromCents(row.totalPaymentsCents), formatCurrencyFromCents(row.balanceCents)
      ].join(" "));
      return words.every((word) => haystack.includes(word));
    });
  }, [history, historySearch]);
  const selectedInvoices = useMemo(() => invoices.filter((invoice) => invoice.fiscalDocumentId in selected), [invoices, selected]);
  // Notas que estao no repasse mas nao podem mais entrar (canceladas ou
  // excluidas depois). Elas nao aparecem na lista de notas, entao sem este aviso
  // nao havia como tira-las e o repasse nao salvava ("Nota indisponivel").
  const blockedInvoices = useMemo(() => sourceMode !== "INVOICES" || loadingInvoices ? [] : savedInvoices.filter((invoice) => invoice.fiscalDocumentId in selected
    && (invoice.fiscalStatus === "CANCELED" || invoice.fiscalStatus === null || (invoices.length > 0 && !invoices.some((item) => item.fiscalDocumentId === invoice.fiscalDocumentId)))),
  [invoices, loadingInvoices, savedInvoices, selected, sourceMode]);
  const removeFromSelection = (ids: string[]): void => setSelected((current) => {
    const next = { ...current };
    for (const fiscalDocumentId of ids) delete next[fiscalDocumentId];
    return next;
  });

  function startNew(): void {
    setId(undefined); setSavedInvoices([]); setCounterpartyRole("CLIENT"); setSourceMode("INVOICES"); setManualSourceAmount(""); setClientId(""); setReferenceDate(today()); setTitle(""); setNotes(""); setSelected({}); setPayments([emptyPayment()]); setInvoiceSearch(""); setInvoiceLimit(10); setMessage(null); setEditorStep("INVOICES"); setEditing(true);
  }

  async function open(row: TransferReconciliation): Promise<void> {
    setBusy(true);
    try {
      const detail = await window.operationsCafe.getTransferReconciliation(row.id);
      setId(row.id); setCounterpartyRole(row.counterpartyRole); setSourceMode(row.sourceMode); setManualSourceAmount(row.manualSourceCents == null ? "" : (row.manualSourceCents / 100).toFixed(2).replace(".", ",")); setClientId(row.clientPartnerId); setReferenceDate(row.referenceDate); setTitle(row.title ?? ""); setNotes(row.notes ?? "");
      setSelected(Object.fromEntries(detail.invoices.map((item) => [item.fiscalDocumentId, (item.sourceAmountCents / 100).toFixed(2).replace(".", ",")])));
      setSavedInvoices(detail.invoices);
      setPayments(detail.payments.length ? detail.payments.map((item) => ({ id: item.id, beneficiaryName: item.beneficiaryName, beneficiaryDocument: item.beneficiaryDocument ?? "", description: item.description ?? "", paymentDate: item.paymentDate ?? "", amount: (item.amountCents / 100).toFixed(2).replace(".", ","), notes: item.notes ?? "" })) : [emptyPayment()]);
      setEditorStep("PAYMENTS"); setEditing(true);
    } finally { setBusy(false); }
  }

  async function save(status: "DRAFT" | "COMPLETED"): Promise<void> {
    setMessage(null);
    const invoiceRows = sourceMode === "MANUAL" ? [] : Object.entries(selected).filter(([, value]) => parseCurrencyToCents(value || "0") > 0).map(([fiscalDocumentId, value]) => ({ fiscalDocumentId, sourceAmountCents: parseCurrencyToCents(value) }));
    const paymentRows = payments.filter((item) => parseCurrencyToCents(item.amount || "0") > 0).map((item) => ({ ...item, amountCents: parseCurrencyToCents(item.amount), beneficiaryDocument: item.beneficiaryDocument || null, description: item.description || null, paymentDate: item.paymentDate || null, notes: item.notes || null }));
    if (!clientId) { setMessage(`Selecione ${counterpartyRole === "SUPPLIER" ? "o fornecedor" : "o cliente"}.`); return; }
    if (sourceMode === "INVOICES" && !invoiceRows.length) { setMessage("Selecione pelo menos uma nota e informe o valor usado."); return; }
    if (sourceMode === "MANUAL" && totalSource <= 0) { setMessage("Informe um valor inicial maior que zero."); return; }
    setBusy(true);
    try {
      await window.operationsCafe.saveTransferReconciliation({ id, organizationId, clientPartnerId: clientId, counterpartyRole, sourceMode, manualSourceCents: sourceMode === "MANUAL" ? totalSource : null, referenceDate, title: title || null, notes: notes || null, status, invoices: invoiceRows, payments: paymentRows });
      await refresh(); setEditing(false); setMessage(status === "COMPLETED" ? "Conferência concluída." : "Rascunho salvo.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  function continueToPayments(): void {
    setMessage(null);
    if (!clientId) { setMessage(`Selecione ${counterpartyRole === "SUPPLIER" ? "o fornecedor" : "o cliente"}.`); return; }
    if (sourceMode === "MANUAL") {
      if (totalSource <= 0) { setMessage("Informe um valor inicial maior que zero."); return; }
      setEditorStep("PAYMENTS");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (!selectedInvoices.length || totalSource <= 0) { setMessage("Selecione pelo menos uma nota e informe o valor usado."); return; }
    const invalid = selectedInvoices.find((invoice) => {
      const used = parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0");
      return used <= 0 || used > invoice.availableCents;
    });
    const overLimit = selectedInvoices.filter((invoice) => parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0") > invoice.availableCents);
    if (overLimit.length) { setMessage(transferOverLimitMessage(overLimit.map((invoice) => ({ documentNumber: invoice.documentNumber, sourceAmountCents: parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0"), availableCents: invoice.availableCents, usedIn: invoice.usedIn ?? [] })))); return; }
    if (invalid) { setMessage(`Confira o valor usado na nota ${invalid.documentNumber}. Ele deve ser maior que zero.`); return; }
    setEditorStep("PAYMENTS");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function appendPaymentFromTab(event: React.KeyboardEvent<HTMLInputElement>, index: number): void {
    if (event.key !== "Tab" || event.shiftKey || index !== payments.length - 1 || !paymentHasUserInput(payments[index])) return;
    event.preventDefault();
    const nextIndex = payments.length;
    setPayments((rows) => [...rows, emptyPayment()]);
    window.requestAnimationFrame(() => {
      paymentListRef.current
        ?.querySelector<HTMLInputElement>(`[data-payment-index="${nextIndex}"] input`)
        ?.focus();
    });
  }

  async function cancel(rowId: string): Promise<void> {
    if (!(await requestDecision({ title: "Cancelar conferência", message: "Cancelar esta conferência? Ela deixará de compor o saldo do cliente." }))) return;
    await window.operationsCafe.cancelTransferReconciliation(rowId); await refresh();
  }

  async function remove(row: TransferReconciliation): Promise<void> {
    const consequence = row.sourceMode === "MANUAL" ? "O histórico de pagamentos e o saldo serão removidos." : "Os valores usados voltarão a ficar disponíveis nas respectivas notas.";
    if (!(await requestDecision({ title: "Excluir conferência", message: `Excluir definitivamente esta conferência de ${row.clientName}? ${consequence}` }))) return;
    setBusy(true);
    setMessage(null);
    try {
      await window.operationsCafe.deleteTransferReconciliation(row.id);
      await refresh();
      setMessage(row.sourceMode === "MANUAL" ? "Conferência manual excluída." : "Conferência excluída. Os valores das notas voltaram a ficar disponíveis.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível excluir a conferência."); }
    finally { setBusy(false); }
  }

  if (editing) return <main className="content-section transfer-page">
    <PageHeader eyebrow="Recebimentos" title={id ? "Editar conferência de repasse" : "Nova conferência de repasse"} description="Ferramenta de conferência. Este lançamento não altera cobranças, contas a receber ou o financeiro." actions={<button onClick={() => setEditing(false)}>Voltar</button>} />
    {message && <div className="transfer-message">{message}</div>}
    {blockedInvoices.length > 0 && <div className="transfer-blocked-invoices" role="alert">
      <div className="transfer-blocked-head">
        <div><strong>{blockedInvoices.length === 1 ? "Uma nota deste repasse não pode mais entrar nele" : `${blockedInvoices.length} notas deste repasse não podem mais entrar nele`}</strong><small>Enquanto {blockedInvoices.length === 1 ? "ela estiver" : "elas estiverem"} no repasse, ele não salva. Ao tirar, o valor das notas diminui.</small></div>
        {blockedInvoices.length > 1 && <button className="danger-action" onClick={() => removeFromSelection(blockedInvoices.map((invoice) => invoice.fiscalDocumentId))}>Tirar todas do repasse</button>}
      </div>
      {blockedInvoices.map((invoice) => <article key={invoice.fiscalDocumentId}>
        <div><strong>NF {invoice.documentNumber} <span className="transfer-blocked-tag">{invoice.fiscalStatus === "CANCELED" ? "Cancelada" : invoice.fiscalStatus === null ? "Excluída" : "Indisponível"}</span></strong><small>{formatDateOnlyBr(invoice.issueDate)} · {invoice.issuerName ?? "—"} → {invoice.recipientName ?? "—"}</small></div>
        <strong>{formatCurrencyFromCents(parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0"))}</strong>
        <button className="danger-action" onClick={() => removeFromSelection([invoice.fiscalDocumentId])}>Tirar do repasse</button>
      </article>)}
    </div>}
    <div className="transfer-steps" aria-label="Etapas da conferência">
      <button className={editorStep === "INVOICES" ? "active" : "complete"} onClick={() => setEditorStep("INVOICES")}><span>1</span> {sourceMode === "MANUAL" ? "Informar valor" : "Selecionar notas"}</button>
      <button className={editorStep === "PAYMENTS" ? "active" : ""} disabled={editorStep === "INVOICES"} onClick={() => setEditorStep("PAYMENTS")}><span>2</span> Informar pagamentos</button>
    </div>
    <div className="transfer-editor">
      <section className="transfer-form">
        <div className="transfer-fields">
          <label>Exibir notas de<select value={counterpartyRole} disabled={Boolean(id)} onChange={(event) => { setCounterpartyRole(event.target.value as "CLIENT" | "SUPPLIER"); setClientId(""); setSelected({}); setInvoices([]); setInvoiceSearch(""); setInvoiceLimit(10); }}><option value="CLIENT">Clientes (notas de saída)</option><option value="SUPPLIER">Fornecedores (notas de entrada)</option></select></label>
          <label>{counterpartyRole === "SUPPLIER" ? "Fornecedor" : "Cliente"}<select value={clientId} disabled={Boolean(id)} onChange={(event) => { setClientId(event.target.value); setSelected({}); setInvoices([]); setInvoiceSearch(""); setPartyFilter(""); setInvoiceLimit(10); }}><option value="">Selecione</option>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.displayName}</option>)}</select></label>
          {sourceMode === "INVOICES" && partyOptions.length > 0 ? <label>Empresa/CNPJ da nota<select value={partyFilter} onChange={(event) => { setPartyFilter(event.target.value); setInvoiceLimit(10); }}><option value="">Todas ({partyOptions.length})</option>{partyOptions.map(([document, name]) => <option key={document} value={document}>{name} - {formatCnpj(document)}</option>)}</select></label> : null}
          <label>Data de referência<input type="date" value={referenceDate} onChange={(event) => setReferenceDate(event.target.value)} /></label>
          <label>Título<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex.: Repasse de setembro" /></label>
        </div>
        <div className="transfer-source-fields">
          <label>Origem do valor<select value={sourceMode} disabled={Boolean(id)} onChange={(event) => { const mode = event.target.value as "INVOICES" | "MANUAL"; setSourceMode(mode); setSelected({}); setInvoices([]); setManualSourceAmount(""); setEditorStep("INVOICES"); setMessage(null); }}><option value="INVOICES">Selecionar notas fiscais</option><option value="MANUAL">Informar valor manual (sem notas)</option></select></label>
          {sourceMode === "MANUAL" && <label>Valor inicial<input inputMode="decimal" value={manualSourceAmount} onChange={(event) => setManualSourceAmount(event.target.value)} placeholder="R$ 0,00" /></label>}
        </div>
        {editorStep === "INVOICES" ? <>
        {sourceMode === "MANUAL" ? <div className="transfer-manual-source">
          <div><h2>Informe o valor inicial</h2><p className="muted">Crie a conferência sem notas vinculadas. Depois, registre cada pagamento para abater o saldo restante.</p></div>
          <div className="transfer-manual-source-actions"><strong>{formatCurrencyFromCents(totalSource)}</strong><button className="primary" disabled={!clientId || totalSource <= 0} onClick={continueToPayments}>Continuar para pagamentos</button></div>
        </div> : <>
        <div className="transfer-section-title transfer-invoice-title"><div><h2>Selecione as notas fiscais</h2><p className="muted">Marque as notas que fazem parte deste repasse. Na próxima etapa você informará os pagamentos.</p></div><div className="transfer-invoice-title-actions">{selectedInvoices.length > 0 && <strong>{selectedInvoices.length} nota(s) selecionada(s)</strong>}{selectedInvoices.some((invoice) => invoice.usedIn?.length) && <span className="transfer-used-in-count">{selectedInvoices.filter((invoice) => invoice.usedIn?.length).length} já em outro repasse</span>}<button className="primary" disabled={!selectedInvoices.length || loadingInvoices} onClick={continueToPayments}>Continuar para pagamentos</button></div></div>
        {!clientId ? <p className="muted">Selecione {counterpartyRole === "SUPPLIER" ? "um fornecedor" : "um cliente"} para listar as notas.</p> : loadingInvoices ? <div className="transfer-inline-loading">Carregando notas {counterpartyRole === "SUPPLIER" ? "do fornecedor" : "do cliente"}…</div> : invoices.length === 0 ? <div className="transfer-empty">Nenhuma nota de {counterpartyRole === "SUPPLIER" ? "entrada" : "saída"} foi encontrada para este {counterpartyRole === "SUPPLIER" ? "fornecedor" : "cliente"}.</div> : <>
          <div className="transfer-invoice-toolbar"><input type="search" value={invoiceSearch} onChange={(event) => { setInvoiceSearch(event.target.value); setInvoiceLimit(10); }} placeholder="Pesquisar por número, emitente, destinatário ou data" /><span>{matchingInvoices.length} nota(s){ownLegalEntityName ? ` de ${ownLegalEntityName}` : ""}</span></div>
          <div className="transfer-table">
          <div className="transfer-row transfer-head"><span><input type="checkbox" aria-label="Marcar todas as notas" title={allSelectableChecked ? "Desmarcar todas" : `Marcar todas (${selectableInvoices.length} nota(s)${invoiceSearch.trim() ? " da pesquisa" : ""})`} disabled={!selectableInvoices.length} checked={allSelectableChecked} ref={(element) => { if (element) element.indeterminate = someSelectableChecked && !allSelectableChecked; }} onChange={(event) => toggleAllInvoices(event.target.checked)} /></span><span>Origem</span><span>Nota</span><span>Emissão</span><span>{counterpartyRole === "SUPPLIER" ? "Emitente" : "Destinatário"}</span><span>Valor da nota</span><span>Disponível</span><span>Valor nesta conferência</span></div>
          {filteredInvoices.map((invoice) => { const checked = invoice.fiscalDocumentId in selected; const used = parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0"); return <div className={`transfer-row ${used > invoice.availableCents ? "transfer-warning" : ""}`} key={invoice.fiscalDocumentId}>
            <span><input type="checkbox" checked={checked} onChange={(event) => setSelected((current) => { const next = { ...current }; if (event.target.checked) next[invoice.fiscalDocumentId] = (Math.max(0, invoice.availableCents) / 100).toFixed(2).replace(".", ","); else delete next[invoice.fiscalDocumentId]; return next; })} /></span>
            <span data-label="Origem"><span className="transfer-origin-badge">{invoice.organizationName}</span>{invoice.launchedUnderName ? <small className="transfer-launched-under" title="Nota com o CNPJ deste cliente, lançada em outro cliente/corretor">Lançada em {invoice.launchedUnderName}</small> : null}</span><span data-label="Nota">{invoice.documentNumber}{invoice.usedIn?.length ? <small className="transfer-used-in" title={invoice.usedIn.map((usage) => `${transferUsageLabel(usage)}: ${formatCurrencyFromCents(usage.sourceAmountCents)}`).join(" | ")}>{transferUsageSummary(invoice.usedIn)}</small> : null}</span><span data-label="Emissão">{formatDateOnlyBr(invoice.issueDate)}</span><span data-label={counterpartyRole === "SUPPLIER" ? "Emitente" : "Destinatário"}>{(counterpartyRole === "SUPPLIER" ? invoice.issuerName : invoice.recipientName) ?? "—"}</span><span data-label="Valor da nota">{formatCurrencyFromCents(invoice.invoiceTotalCents)}</span><span data-label="Disponível">{formatCurrencyFromCents(invoice.availableCents)}</span>
            <span data-label="Valor nesta conferência">{checked ? <input value={selected[invoice.fiscalDocumentId]} onChange={(event) => setSelected((current) => ({ ...current, [invoice.fiscalDocumentId]: event.target.value }))} /> : "—"}{used > invoice.availableCents && <small> Acima do saldo disponível ({formatCurrencyFromCents(Math.max(0, invoice.availableCents))})</small>}</span>
          </div>; })}
          </div>
          {filteredInvoices.length < matchingInvoices.length && <button onClick={() => setInvoiceLimit((value) => value + 10)}>Mostrar mais notas</button>}
        </>}
        </>}
        </> : <>
        <div className="transfer-selected-summary">
          <div className="transfer-section-title"><div><h2>{sourceMode === "MANUAL" ? "Valor inicial" : "Notas selecionadas"}</h2><p className="muted">{sourceMode === "MANUAL" ? "Os pagamentos informados abaixo serão abatidos deste valor." : "A lista completa ficou recolhida para facilitar o lançamento dos pagamentos."}</p></div><button onClick={() => setEditorStep("INVOICES")}>{sourceMode === "MANUAL" ? "Alterar valor" : "Alterar notas"}</button></div>
          {sourceMode === "MANUAL" ? <div className="transfer-manual-value"><span>Valor definido para esta conferência</span><strong>{formatCurrencyFromCents(totalSource)}</strong></div> : <div className="transfer-selected-list">{selectedInvoices.map((invoice) => <article key={invoice.fiscalDocumentId}><div><strong>Nota {invoice.documentNumber} <span className="transfer-origin-badge">{invoice.organizationName}</span></strong><small>{formatDateOnlyBr(invoice.issueDate)} · {(counterpartyRole === "SUPPLIER" ? invoice.issuerName : invoice.recipientName) ?? (counterpartyRole === "SUPPLIER" ? "Emitente não informado" : "Destinatário não informado")}</small></div><strong>{formatCurrencyFromCents(parseCurrencyToCents(selected[invoice.fiscalDocumentId] || "0"))}</strong></article>)}</div>}
        </div>
        <div className="transfer-section-title"><h2>{sourceMode === "MANUAL" ? "Pagamentos para abatimento" : "Pagamentos da lista"}</h2><button onClick={() => setPayments((rows) => [...rows, emptyPayment()])}>Adicionar pagamento</button></div>
        <div className="transfer-payments" ref={paymentListRef}>{payments.map((payment, index) => <div className="transfer-payment" data-payment-index={index} key={payment.id ?? index}>
          <label>Favorecido<input value={payment.beneficiaryName} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, beneficiaryName: event.target.value } : row))} /></label>
          <label>CPF/CNPJ<input value={payment.beneficiaryDocument} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, beneficiaryDocument: event.target.value } : row))} /></label>
          <label>Descrição<input value={payment.description} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} /></label>
          <label>Data<input type="date" value={payment.paymentDate} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, paymentDate: event.target.value } : row))} /></label>
          <label className={`transfer-payment-amount ${parseCurrencyToCents(payment.amount || "0") <= 0 ? "is-empty" : ""}`}>Valor<input inputMode="decimal" value={payment.amount} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, amount: event.target.value } : row))} /></label>
          <label>Observação<input value={payment.notes} onChange={(event) => setPayments((rows) => rows.map((row, i) => i === index ? { ...row, notes: event.target.value } : row))} onKeyDown={(event) => appendPaymentFromTab(event, index)} /></label>
          <button className="danger-action" onClick={() => setPayments((rows) => rows.length === 1 ? [emptyPayment()] : rows.filter((_, i) => i !== index))}>Remover</button>
        </div>)}</div>
        <label className="transfer-notes">Observações gerais (opcional)<textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Inclua alguma observação se desejar." /></label>
        </>}
      </section>
      <aside className={`transfer-summary ${balance > 0 ? "is-credit" : balance < 0 ? "is-debit" : "is-balanced"}`}>
        <small>{sourceMode === "MANUAL" ? "VALOR INICIAL" : "VALOR DAS NOTAS"}</small><strong>{formatCurrencyFromCents(totalSource)}</strong>
        <small>PAGAMENTOS INFORMADOS</small><strong>{formatCurrencyFromCents(totalPayments)}</strong>
        <small>{balance > 0 ? `CRÉDITO ${counterpartyRole === "SUPPLIER" ? "DO FORNECEDOR" : "DO CLIENTE"}` : balance < 0 ? `DÉBITO ${counterpartyRole === "SUPPLIER" ? "DO FORNECEDOR" : "DO CLIENTE"}` : "SALDO"}</small><strong>{formatCurrencyFromCents(balance)}</strong>
        {editorStep === "PAYMENTS" && <div className="transfer-actions"><button disabled={busy} onClick={() => void save("DRAFT")}>Salvar rascunho</button><button className="primary" disabled={busy} onClick={() => void save("COMPLETED")}>Concluir conferência</button></div>}
      </aside>
    </div>
  </main>;

  return <main className="content-section transfer-page">
    <PageHeader eyebrow="Recebimentos" title="Conferência de repasses" description="Confira listas de pagamentos contra o valor das notas sem gerar cobrança ou movimentação financeira." actions={<button className="primary" onClick={startNew}>Nova conferência</button>} />
    {message && <div className="transfer-message">{message}</div>}
    <div className="settings-tabs"><button className={tab === "LIST" ? "active" : ""} onClick={() => setTab("LIST")}>Conferências</button><button className={tab === "BALANCES" ? "active" : ""} onClick={() => setTab("BALANCES")}>Saldos por cliente</button></div>
    {tab === "LIST" ? <div className="transfer-history">
      {historyLoaded && history.length > 0 && <div className="transfer-history-search">
        <input type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Buscar conferência por nome, empresa, título, data (ex.: 09/11) ou valor" aria-label="Buscar conferência" />
        <span>{historySearch.trim() ? `${filteredHistory.length} de ${history.length} conferência(s)` : `${history.length} conferência(s)`}</span>
      </div>}
      {!historyLoaded ? <div className="transfer-inline-loading">Carregando conferências…</div> : history.length === 0 ? <p>Nenhuma conferência registrada.</p> : filteredHistory.length === 0 ? <p className="muted">Nenhuma conferência encontrada para "{historySearch.trim()}".</p> : filteredHistory.map((row) => <article key={row.id}>
        <div><strong>{row.clientName}</strong><small>{row.counterpartyRole === "SUPPLIER" ? "Fornecedor" : "Cliente"} · {row.sourceMode === "MANUAL" ? "Valor manual" : "Notas fiscais"} · {row.title || `Conferência de ${formatDateOnlyBr(row.referenceDate)}`}</small></div>
        <span>{row.status === "DRAFT" ? "Rascunho" : row.status === "COMPLETED" ? "Concluída" : "Cancelada"}</span>
        <span>{row.sourceMode === "MANUAL" ? "Valor inicial" : "Notas"}: <b>{formatCurrencyFromCents(row.totalSourceCents)}</b></span><span>Pagamentos: <b>{formatCurrencyFromCents(row.totalPaymentsCents)}</b></span>
        <span className={row.balanceCents > 0 ? "credit" : row.balanceCents < 0 ? "debit" : ""}>Saldo: <b>{formatCurrencyFromCents(row.balanceCents)}</b></span>
        {(row.ownCompanyNames?.length || row.partyCompanyNames?.length) ? <span className="transfer-history-companies">
          {row.ownCompanyNames?.length ? <span title={row.ownCompanyNames.join("\n")}><b>Empresa:</b> {companyList(row.ownCompanyNames)}</span> : null}
          {row.partyCompanyNames?.length ? <span title={row.partyCompanyNames.join("\n")}><b>{row.counterpartyRole === "SUPPLIER" ? "Emitente" : "Destinatário"}:</b> {companyList(row.partyCompanyNames)}</span> : null}
        </span> : null}
        <div><button disabled={busy || row.status === "CANCELLED"} onClick={() => void open(row)}>{row.status === "CANCELLED" ? "Cancelada" : "Editar"}</button>{row.status !== "CANCELLED" && <button className="danger-action" disabled={busy} onClick={() => void cancel(row.id)}>Cancelar</button>}<button className="danger-action" disabled={busy} onClick={() => void remove(row)}>Excluir</button></div>
      </article>)}
    </div> : <div className="transfer-balances"><div className="transfer-balance-row head"><span>Cliente</span><span>Crédito</span><span>Débito</span><span>Saldo líquido</span><span>Rascunhos</span></div>{balances.map((row) => <div className="transfer-balance-row" key={row.clientPartnerId}><strong>{row.clientName}</strong><span className="credit">{formatCurrencyFromCents(row.creditCents)}</span><span className="debit">{formatCurrencyFromCents(row.debitCents)}</span><strong className={row.netBalanceCents >= 0 ? "credit" : "debit"}>{formatCurrencyFromCents(row.netBalanceCents)}</strong><span>{row.openReconciliations}</span></div>)}</div>}
  </main>;
}

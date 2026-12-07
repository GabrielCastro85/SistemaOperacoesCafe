import { chargePeriodLabel } from "../../../shared/utils/chargeLabel";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BillingPeriodicity, BillingSummary, BootstrapData, BusinessPartner, BusinessPartnerLegalEntity, ClientCharge, ClientChargeDetail, ClientChargeOperation, ClientLedgerEntry, ClientPayment, FiscalDocument, LegalEntity, Operation, PartnerRateSummaryRow } from "../../../shared/types/domain";
import { formatCurrencyFromCents, formatCurrencyInput, formatDateOnlyBr, formatDateTimeBr, parseCurrencyToCents } from "../../../shared/utils/format";
import { DateInput, EmptyState, FilterBar, Input, LoadingState, PageHeader, Select, Tabs } from "../../design-system";
import { WorkProgress } from "../../components/layout/WorkProgress";
import { isWebSite } from "../../layouts/CompanySwitcher";
import { Feedback } from "../../components/feedback/Feedback";
import { PartnerQuickSearch } from "../../components/forms/PartnerQuickSearch";
import { AdminBlock, FormGrid } from "../../components/layout/SectionPrimitives";
import { requestChoice, requestDecision, requestTextInput } from "../../utils/dialogs";
import { useAutoScroll } from "../../hooks/useAutoScroll";
import { formatOperationScope, IGNORED_IN_CHARGE_REASON } from "../../../shared/utils/operationLabels";
import { fiscalDocumentCounterpartyNameFromSnapshot, fiscalDocumentIssuerNameFromSnapshot, fiscalDocumentRecipientNameFromSnapshot } from "../../../shared/utils/fiscalDocumentLabels";
import { formatCombinedStatusLabel, formatStatusLabel } from "../../../shared/utils/statusLabels";
import { sumDecimalTexts } from "../../../shared/utils/decimal";
import { adjustedChargeTotal } from "../../../shared/utils/chargePeriodTotal";
import { calculateChargeCte, defaultsToCte, isCteReceivableCharge, type ChargeCteNote } from "../../../shared/utils/chargeCte";
import { chargeCompanyClass } from "../../../shared/utils/chargeCompanyClass";
import { isPackagingChargeLine, packagingUnits } from "../../../shared/utils/packagingBilling";
import { CHARGE_BANK_FIELD_LABELS, chargeBankFormValues } from "../../../shared/utils/chargeBankDetails";
import { ChargePartnerVersionModal } from "./ChargePartnerVersionModal";
import { canSettleCharge, ChargeSettlementModal } from "./ChargeSettlementModal";

// Sacaria (big bag vazio) entra por unidade e nao soma sacas.
function chargeQuantityLabel(quantitySacks: string, rateCents: number, amountCents: number): string {
  return isPackagingChargeLine({ quantitySacks, amountCents, rateCents })
    ? `${packagingUnits(amountCents, rateCents)} big bags · ${formatCurrencyFromCents(rateCents)}/un`
    : `${decimalTextBr(quantitySacks)} sacas · ${formatCurrencyFromCents(rateCents)}/saca`;
}

function decimalTextBr(value: string | null | undefined): string {
  return value ? value.replace(".", ",") : "0";
}

// Sacas do resumo com no maximo duas casas: "1502.533334" -> "1.502,53".
function formatSackAmount(value: string | number | null | undefined): string {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "0";
}

// Data curta para o historico: "17/11 16:59".
function shortDateTime(value: string): string {
  return formatDateTimeBr(value).replace(/\/\d{4}, /, " ").replace(/:\d{2}$/, "");
}

// Duas cobrancas do mesmo cliente e periodo criadas com menos de 10 minutos de diferenca.
function isLikelyDuplicateCharge(
  charge: { id: string; clientPartnerId: string; periodStart: string; periodEnd: string; createdAt: string },
  others: Array<{ id: string; clientPartnerId: string; periodStart: string; periodEnd: string; createdAt: string }>
): boolean {
  const time = Date.parse(charge.createdAt);
  return others.some((other) => other.id !== charge.id
    && other.clientPartnerId === charge.clientPartnerId
    && other.periodStart === charge.periodStart
    && other.periodEnd === charge.periodEnd
    && Math.abs(Date.parse(other.createdAt) - time) < 10 * 60 * 1000);
}

function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

const PERIODICITY_ITEMS: Array<{ id: BillingPeriodicity; label: string }> = [
  { id: "WEEKLY", label: "Semanal" },
  { id: "MONTHLY", label: "Mensal" },
  { id: "BIWEEKLY", label: "Quinzenal" }
];

const INCLUDE_ALL_COMPANIES_IN_CHARGES = true;
const HISTORY_PAGE_SIZE = 10;

// Soma do saldo disponivel dos lancamentos para pre-preencher a cobranca ("" quando nao ha).
function totalAutofill(entries: ClientLedgerEntry[]): string {
  const total = entries.reduce((sum, entry) => sum + (entry.availableAmountCents ?? 0), 0);
  return total > 0 ? formatCurrencyFromCents(total) : "";
}

interface AdjustmentReasons { advance: string; discount: string; surcharge: string }
const EMPTY_ADJUSTMENT_REASONS: AdjustmentReasons = { advance: "", discount: "", surcharge: "" };

function chargeHashParam(name: string): string {
  const query = window.location.hash.split("?")[1] ?? "";
  return new URLSearchParams(query).get(name) ?? "";
}

function localDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// "2026-11-28" -> "2026-11-27" (conta em UTC so para nao depender do fuso).
function dayBefore(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function currentBillingRange(periodicity: BillingPeriodicity): { periodStart: string; periodEnd: string; label: string } {
  const today = new Date();
  const start = new Date(today);
  if (periodicity === "WEEKLY") {
    // Semana de cobranca: sabado a sexta, para nao deixar de fora nota emitida no fim de semana.
    const daysSinceSaturday = (today.getDay() + 1) % 7;
    start.setDate(today.getDate() - daysSinceSaturday);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { periodStart: localDateInputValue(start), periodEnd: localDateInputValue(end), label: "semana atual" };
  }
  if (periodicity === "BIWEEKLY") {
    start.setDate(today.getDate() <= 15 ? 1 : 16);
    return { periodStart: localDateInputValue(start), periodEnd: localDateInputValue(today), label: "quinzena atual" };
  }
  start.setDate(1);
  return { periodStart: localDateInputValue(start), periodEnd: localDateInputValue(today), label: "mes atual" };
}

export function ChargesPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? data.legalEntities.find((item) => item.organizationId === organizationId)?.id ?? "";
  const includeAllCompanies = INCLUDE_ALL_COMPANIES_IN_CHARGES;
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [partnerLegalEntities, setPartnerLegalEntities] = useState<BusinessPartnerLegalEntity[]>([]);
  const [legalEntities, setLegalEntities] = useState<LegalEntity[]>(data.legalEntities);
  const [charges, setCharges] = useState<ClientCharge[]>([]);
  const [historySearch, setHistorySearch] = useState(() => chargeHashParam("tab") === "history" ? chargeHashParam("search") : "");
  const [historyChargeId, setHistoryChargeId] = useState(() => chargeHashParam("tab") === "history" ? chargeHashParam("cobranca") : "");
  const [historyStatus, setHistoryStatus] = useState(() => chargeHashParam("tab") === "history" && chargeHashParam("status") === "OVERDUE" ? "OVERDUE" : "all");
  const [historyLegalEntityId, setHistoryLegalEntityId] = useState("all");
  const [historyMonth, setHistoryMonth] = useState("");
  const [historyVisibleCount, setHistoryVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [exportingChargeControl, setExportingChargeControl] = useState(false);
  const [printingChargeControl, setPrintingChargeControl] = useState(false);
  const [controlIncludeAllOpen, setControlIncludeAllOpen] = useState(false);
  const [bankEditor, setBankEditor] = useState<LegalEntity | null>(null);
  const [settleCharge, setSettleCharge] = useState<ClientCharge | null>(null);
  const [savingBank, setSavingBank] = useState(false);
  useEffect(() => { setBankEditor(null); }, [ownLegalEntityId]);
  async function saveBankDetails(): Promise<void> {
    if (!bankEditor) return;
    setSavingBank(true);
    try {
      await window.operationsCafe.updateLegalEntity(bankEditor.id, bankEditor);
      setLegalEntities(await window.operationsCafe.listLegalEntities({ status: "all" }));
      setBankEditor(null);
      setMessage("Conta das cobrancas salva para esta empresa. Sera usada nos proximos PDFs gerados; a conta dos fechamentos nao mudou.");
    } catch (error) { setMessage(`Erro ao salvar dados bancarios: ${error instanceof Error ? error.message : "Falha inesperada"}`); }
    finally { setSavingBank(false); }
  }
  const [eligible, setEligible] = useState<Operation[]>([]);
  // Filtro da lista de notas elegiveis: numero da nota, cliente, empresa ou emitente.
  const [noteSearch, setNoteSearch] = useState("");
  const [exportingPartnerId, setExportingPartnerId] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [leftoverOperationIds, setLeftoverOperationIds] = useState<Set<string>>(new Set());
  const selectedOperations = eligible.filter((operation) => selectedNoteIds.has(operation.fiscalDocumentId));
  const availableNoteIds = Array.from(new Set(eligible.map((operation) => operation.fiscalDocumentId)));
  const selectedNoteCount = new Set(selectedOperations.map((operation) => operation.fiscalDocumentId)).size;
  function toggleNote(documentId: string): void {
    setSelectedNoteIds((current) => {
      const next = new Set(current);
      if (next.has(documentId)) next.delete(documentId); else next.add(documentId);
      return next;
    });
  }

  const [clientPeriodOperations, setClientPeriodOperations] = useState<Operation[]>([]);
  const [operationDocuments, setOperationDocuments] = useState<Record<string, FiscalDocument>>({});
  const [detail, setDetail] = useState<ClientChargeDetail | null>(null);
  const [selectedPaymentOperationIds, setSelectedPaymentOperationIds] = useState<Set<string>>(new Set());
  const [selectedPaymentAdjustmentIds, setSelectedPaymentAdjustmentIds] = useState<Set<string>>(new Set());
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [partnerSummary, setPartnerSummary] = useState<PartnerRateSummaryRow[]>([]);
  const [partnerSummaryLoaded, setPartnerSummaryLoaded] = useState(false);
  const [partnerSummarySearch, setPartnerSummarySearch] = useState("");
  const [includeAlreadyBilled, setIncludeAlreadyBilled] = useState(false);
  const [showEmptyPartners, setShowEmptyPartners] = useState(false);
  const [clientId, setClientId] = useState(() => chargeHashParam("clientId"));
  const [periodicity, setPeriodicity] = useState<BillingPeriodicity>("MONTHLY");
  const [periodStart, setPeriodStart] = useState(() => chargeHashParam("periodStart") || currentBillingRange("MONTHLY").periodStart);
  const [periodEnd, setPeriodEnd] = useState(() => chargeHashParam("periodEnd") || localDateInputValue(new Date()));
  const [dueDate, setDueDate] = useState(() => localDateInputValue(new Date()));
  const [advanceInput, setAdvanceInput] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [surchargeInput, setSurchargeInput] = useState("");
  const [cteNoteSelection, setCteNoteSelection] = useState<Record<string, boolean>>({});
  const [cteUnitValueInput, setCteUnitValueInput] = useState("1,50");
  // Uma observacao para cada ajuste (sai no PDF ao lado de cada linha). Antes
  // era um campo so, e o desconto e o acrescimo saiam com o mesmo texto.
  const [adjustmentReasons, setAdjustmentReasons] = useState<AdjustmentReasons>(EMPTY_ADJUSTMENT_REASONS);
  const reasonFor = (kind: keyof AdjustmentReasons): string => adjustmentReasons[kind].trim();
  const setReason = (kind: keyof AdjustmentReasons, value: string): void => setAdjustmentReasons((current) => ({ ...current, [kind]: value }));
  const [clientCredits, setClientCredits] = useState<ClientLedgerEntry[]>([]);
  const [clientSurcharges, setClientSurcharges] = useState<ClientLedgerEntry[]>([]);
  const ledgerAutofillChargeIdRef = useRef<string | null>(null);
  const ledgerAutofillClientIdRef = useRef<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [generatingPreview, setGeneratingPreview] = useState<"pdf" | "image" | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ClientPayment | null>(null);
  const [chargeReceipts, setChargeReceipts] = useState<ClientPayment[]>([]);
  const [searchedOperations, setSearchedOperations] = useState(false);
  const [chargesTab, setChargesTab] = useState<"gerar" | "resumo" | "historico">(() => chargeHashParam("tab") === "history" ? "historico" : "gerar");
  const [historyLoadState, setHistoryLoadState] = useState<"loading" | "ready" | "error">("loading");
  const scrollTo = useAutoScroll();
  const operationsRef = useRef<HTMLDivElement | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);
  const historyRef = useRef<HTMLDivElement | null>(null);

  const filteredHistoryCharges = useMemo(() => {
    const query = normalizeSearchText(historySearch);
    const monthStart = historyMonth ? `${historyMonth}-01` : "";
    const monthEnd = historyMonth ? `${historyMonth}-31` : "";
    return charges.filter((charge) => {
      const partnerName = partners.find((item) => item.id === charge.clientPartnerId)?.displayName ?? "";
      const matchesSearch = !query || normalizeSearchText([
        partnerName,
        charge.chargeNumber ?? "",
        charge.referenceCode ?? "",
        formatStatusLabel(charge.status)
      ].join(" ")).includes(query);
      const matchesStatus = historyStatus === "all"
        || (historyStatus === "open" && charge.openAmountCents > 0 && charge.status !== "CANCELLED")
        || charge.status === historyStatus;
      const matchesCompany = historyLegalEntityId === "all" || charge.ownLegalEntityId === historyLegalEntityId;
      const matchesMonth = !historyMonth || (charge.periodStart <= monthEnd && charge.periodEnd >= monthStart);
      return (!historyChargeId || charge.id === historyChargeId) && matchesSearch && matchesStatus && matchesCompany && matchesMonth;
    });
  }, [charges, historyChargeId, historyLegalEntityId, historyMonth, historySearch, historyStatus, partners]);

  const historyFilterCount = [historySearch.trim(), historyStatus !== "all", historyLegalEntityId !== "all", historyMonth]
    .filter(Boolean).length;
  const visibleHistoryCharges = filteredHistoryCharges.slice(0, historyVisibleCount);
  const hiddenHistoryCharges = Math.max(0, filteredHistoryCharges.length - visibleHistoryCharges.length);
  const printableCharges = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) || periodStart > periodEnd) return [];
    return charges
      .filter((charge) => {
        if (["DRAFT", "CANCELLED", "REPLACED"].includes(charge.status)) return false;
        const isInPeriod = charge.periodStart <= periodEnd && charge.periodEnd >= periodStart;
        const isOpen = charge.openAmountCents > 0;
        return isOpen && (isInPeriod || controlIncludeAllOpen);
      })
      .sort((left, right) => {
        const leftName = partners.find((item) => item.id === left.clientPartnerId)?.displayName ?? "";
        const rightName = partners.find((item) => item.id === right.clientPartnerId)?.displayName ?? "";
        return leftName.localeCompare(rightName, "pt-BR") || left.periodStart.localeCompare(right.periodStart);
      });
  }, [charges, controlIncludeAllOpen, periodEnd, periodStart, partners]);
  // Atalho na aba Gerar: cobrancas ja geradas do cliente escolhido que tocam o periodo,
  // para abrir e salvar o PDF de novo sem ir ao Historico.
  const existingClientCharges = useMemo(() => {
    if (!clientId || !/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) return [];
    return charges
      .filter((charge) => charge.clientPartnerId === clientId
        && !["CANCELLED", "REPLACED"].includes(charge.status)
        && charge.periodStart <= periodEnd && charge.periodEnd >= periodStart)
      .sort((left, right) => right.periodStart.localeCompare(left.periodStart) || right.createdAt.localeCompare(left.createdAt));
  }, [charges, clientId, periodEnd, periodStart]);

  useEffect(() => {
    setHistoryVisibleCount(HISTORY_PAGE_SIZE);
  }, [historySearch, historyStatus, historyLegalEntityId, historyMonth]);

  function clearHistoryFilters(): void {
    setHistorySearch("");
    setHistoryStatus("all");
    setHistoryLegalEntityId("all");
    setHistoryMonth("");
  }

  const load = useCallback(async () => {
    const [clients, allPartners, ownLegalEntities, chargeList] = await Promise.all([
      window.operationsCafe.listBusinessPartners({ role: "CLIENT", status: "active" }),
      window.operationsCafe.listBusinessPartners({ status: "active" }),
      window.operationsCafe.listLegalEntities({ status: "all" }),
      window.operationsCafe.listClientCharges({ status: "all" })
    ]);
    setPartners(clients);
    setLegalEntities(ownLegalEntities);
    setCharges(chargeList);
    // Empresas/CNPJs sem cliente/corretor dono (cadastradas direto em
    // "Empresas e CNPJs") nao aparecem percorrendo os parceiros -- precisa
    // buscar as soltas separadamente e juntar, senao a coluna "Empresa" desta
    // tela mostra "Nao identificado" mesmo pra nota ja vinculada a uma dessas
    // empresas (ver mesmo padrao em PartnersPage/OperationsPage).
    // Tudo junto (antes: uma consulta por cliente e o resto em fila).
    // As empresas vem de TODOS os parceiros, nao so' dos clientes: o
    // destinatario de uma nota pode ser empresa de um cadastro que e' so'
    // fornecedor (ex.: NF 8 Agroforte -> Rodrigues, cobrada do SAMUEL), e sem
    // ela a coluna "Empresa" mostrava "Nao identificado". A lista de clientes
    // da busca continua so' com clientes (setPartners acima).
    const [linkedLegalEntities, unlinkedLegalEntities] = await Promise.all([
      window.operationsCafe.listPartnerLegalEntitiesForPartners(allPartners.map((partner) => partner.id)),
      organizationId ? window.operationsCafe.listUnlinkedPartnerLegalEntities(organizationId) : Promise.resolve([])
    ]);
    setPartnerLegalEntities([...linkedLegalEntities, ...unlinkedLegalEntities]);
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    setHistoryLoadState("loading");
    void load().then(
      () => { if (active) setHistoryLoadState("ready"); },
      () => { if (active) setHistoryLoadState("error"); }
    );
    return () => { active = false; };
  }, [load]);
  const summaryRequestRef = useRef(0);
  useEffect(() => {
    const request = ++summaryRequestRef.current;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) || periodStart > periodEnd) {
      setSummary(null);
      return;
    }
    setSummary(null);
    void window.operationsCafe.getBillingSummary({ organizationId, includeAllCompanies, periodStart, periodEnd })
      .then((nextSummary) => { if (request === summaryRequestRef.current) setSummary(nextSummary); })
      .catch((error) => { if (request === summaryRequestRef.current) setMessage(`Erro ao calcular os totais do periodo: ${error instanceof Error ? error.message : "Falha inesperada"}`); });
  }, [organizationId, includeAllCompanies, periodStart, periodEnd]);
  useEffect(() => {
    // Uma cobranca aberta exige uma escolha explicita das notas que estao
    // sendo recebidas e dos acrescimos que entram na baixa. Evita reaproveitar
    // a selecao de outra cobranca.
    setSelectedPaymentOperationIds(new Set());
    setSelectedPaymentAdjustmentIds(new Set());
  }, [detail?.charge.id]);
  useEffect(() => {
    if (detail?.charge.clientPartnerId === clientId) return;
    setEligible([]); setSelectedNoteIds(new Set()); setLeftoverOperationIds(new Set());
    setClientPeriodOperations([]);
    setSearchedOperations(false);
    setDetail(null);
    setClientCredits([]);
    setClientSurcharges([]);
    setAdvanceInput("");
    setDiscountInput("");
    setSurchargeInput("");
    setCteNoteSelection({});
    setCteUnitValueInput("1,50");
    setAdjustmentReasons(EMPTY_ADJUSTMENT_REASONS);
    ledgerAutofillChargeIdRef.current = null;
    ledgerAutofillClientIdRef.current = null;
  }, [clientId, detail?.charge.clientPartnerId]);

  // So entram lancamentos da conta-corrente com data ate o fim do periodo da
  // cobranca. Lancamentos programados para depois (repeticoes mensais/semanais)
  // ficam para a cobranca do periodo deles; os antigos ainda nao cobrados entram.
  const refreshClientLedgerAvailability = useCallback(async (clientPartnerId: string, untilDate?: string | null) => {
    const entries = await window.operationsCafe.listLedgerEntries({ organizationId, ownLegalEntityId, clientPartnerId, periodEnd: untilDate || null });
    const available = entries
      .filter((entry) => entry.status === "CONFIRMED" && (entry.availableAmountCents ?? 0) > 0)
      .sort((left, right) => left.entryDate.localeCompare(right.entryDate) || left.createdAt.localeCompare(right.createdAt));
    const credits = available.filter((entry) => entry.effect === "REDUCE_RECEIVABLE");
    const surcharges = available.filter((entry) => entry.effect === "INCREASE_RECEIVABLE");
    setClientCredits(credits);
    setClientSurcharges(surcharges);
    return { credits, surcharges };
  }, [organizationId, ownLegalEntityId]);

  // Antes mesmo de gerar o rascunho, mostra na tela de cobranca os
  // adiantamentos e acrescimos ja confirmados na conta-corrente do
  // cliente/corretor selecionado. Assim a previa do valor final bate com o
  // saldo que o usuario ja enxerga na aba Conta-corrente.
  useEffect(() => {
    if (!clientId || detail) return;
    const autofillKey = `${clientId}|${periodEnd}`;
    if (ledgerAutofillClientIdRef.current === autofillKey) return;
    ledgerAutofillClientIdRef.current = autofillKey;
    void (async () => {
      const { credits, surcharges } = await refreshClientLedgerAvailability(clientId, periodEnd);
      setAdvanceInput(totalAutofill(credits));
      setSurchargeInput(totalAutofill(surcharges));
    })();
  }, [clientId, detail, periodEnd, refreshClientLedgerAvailability]);

  // Assim que um rascunho de cobranca e' aberto, pre-preenche Adiantamento e
  // Acrescimos com o que ja esta registrado (e confirmado, nao usado) na
  // conta-corrente do cliente -- o dono nao precisa mais digitar de novo o
  // que ja lancou la'. So' roda uma vez por rascunho (clientPartnerId nao
  // muda durante a visualizacao do mesmo rascunho), entao nao atropela edicao
  // manual depois de aplicar ajustes.
  useEffect(() => {
    if (!detail) {
      ledgerAutofillChargeIdRef.current = null;
      return;
    }
    if (ledgerAutofillChargeIdRef.current === detail.charge.id) return;
    ledgerAutofillChargeIdRef.current = detail.charge.id;
    void (async () => {
      const { credits, surcharges } = await refreshClientLedgerAvailability(detail.charge.clientPartnerId, detail.charge.periodEnd);
      const totalCreditCents = credits.reduce((sum, entry) => sum + (entry.availableAmountCents ?? 0), 0);
      const totalSurchargeCents = surcharges.reduce((sum, entry) => sum + (entry.availableAmountCents ?? 0), 0);
      if (totalCreditCents > 0) setAdvanceInput(formatCurrencyFromCents(Math.min(totalCreditCents, detail.charge.openAmountCents)));
      if (totalSurchargeCents > 0) setSurchargeInput(formatCurrencyFromCents(totalSurchargeCents));
    })();
  }, [detail, refreshClientLedgerAvailability]);

  const loadPartnerSummary = useCallback(async () => {
    setPartnerSummary(await window.operationsCafe.getPartnerRateSummary({ organizationId, ownLegalEntityId, periodStart, periodEnd, includeAlreadyBilled, includeAllCompanies }));
    setPartnerSummaryLoaded(true);
  }, [organizationId, ownLegalEntityId, periodStart, periodEnd, includeAlreadyBilled, includeAllCompanies]);

  useEffect(() => { void loadPartnerSummary().finally(() => setPartnerSummaryLoaded(true)); }, [loadPartnerSummary]);

  async function suggestPeriod(): Promise<void> {
    if (!clientId) { setMessage("Selecione um cliente/corretor antes de sugerir o periodo."); return; }
    const [period] = await window.operationsCafe.suggestChargePeriods({ organizationId, ownLegalEntityId, clientPartnerId: clientId, periodicity, referenceDate: periodEnd });
    if (period) { setPeriodStart(period.periodStart); setPeriodEnd(period.periodEnd); setMessage(`Periodo sugerido: ${period.label}`); }
    else setMessage("Nao foi possivel sugerir um periodo para esse cliente/corretor.");
  }

  async function findOperations(): Promise<void> {
    await findOperationsForRange(periodStart, periodEnd);
  }

  const periodRequestRef = useRef(0);
  const dashboardPrefillHandledRef = useRef(false);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  async function exportCteSheet(format: "pdf" | "xlsx"): Promise<void> {
    if (!detail) return;
    try {
      const saved = await window.operationsCafe.exportChargeCteSheet({ chargeId: detail.charge.id, format });
      if (saved) setMessage(format === "pdf" ? "PDF PHT salvo." : "Planilha PHT salva.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Nao foi possivel gerar o PHT.");
    }
  }

  // Planilha PHT (CT-e) vira uma cobranca separada, em aberto, para dar baixa.
  async function generateCteReceivable(): Promise<void> {
    if (!detail?.cteSheet) return;
    const amount = formatCurrencyFromCents(detail.cteSheet.amountCents);
    const confirmed = await requestDecision({
      title: "Gerar cobrança PHT (CT-e)",
      message: `Gerar uma cobrança separada de ${amount} (${decimalTextBr(detail.cteSheet.sacks)} sacas x ${formatCurrencyFromCents(detail.cteSheet.unitValueCents)}) para este cliente e período? Ela fica em aberto até dar baixa.`
    });
    if (!confirmed) return;
    try {
      const created = await window.operationsCafe.createChargeCteReceivable(detail.charge.id);
      await load();
      await openCharge(created.charge);
      setMessage(`Cobrança PHT (CT-e) gerada: ${formatCurrencyFromCents(created.charge.openAmountCents)} em aberto. Para dar baixa, registre o recebimento nela.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Nao foi possivel gerar a cobranca PHT.");
    }
  }

  async function openChargeById(chargeId: string): Promise<void> {
    try {
      const target = await window.operationsCafe.getClientCharge(chargeId);
      await openCharge(target.charge);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Nao foi possivel abrir a cobranca.");
    }
  }

  async function findOperationsForRange(nextPeriodStart: string, nextPeriodEnd: string, selectedClientId = clientId): Promise<void> {
    const request = ++periodRequestRef.current;
    setDetail(null);
    setEligible([]); setSelectedNoteIds(new Set()); setLeftoverOperationIds(new Set()); setClientPeriodOperations([]); setSearchedOperations(false);
    setLoadingPeriod(false);
    if (!selectedClientId || !/^\d{4}-\d{2}-\d{2}$/.test(nextPeriodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(nextPeriodEnd) || nextPeriodStart > nextPeriodEnd) return;
    setLoadingPeriod(true);
    try {
    const [periodFound, currentCharges] = await Promise.all([
      window.operationsCafe.findEligibleChargeOperations({ organizationId, ownLegalEntityId, clientPartnerId: selectedClientId, periodStart: nextPeriodStart, periodEnd: nextPeriodEnd, includeAllCompanies }),
      window.operationsCafe.listClientCharges({ status: "all" })
    ]);
    // Notas que ficaram para tras: emitidas depois de fechar a cobranca anterior,
    // com data dentro do periodo dela (ex.: UNI GRAO ES, cobranca de 21/11 a 27/11
    // gerada na sexta e nota do dia 27 emitida depois). Busca as notas sem cobranca
    // entre o inicio da ultima cobranca do cliente e a vespera do periodo novo, e
    // ja deixa marcadas, com a etiqueta "Ficou da cobrança anterior".
    const previousCharge = currentCharges
      .filter((charge) => charge.clientPartnerId === selectedClientId && !["CANCELLED", "REPLACED"].includes(charge.status) && charge.periodStart < nextPeriodStart)
      .sort((left, right) => right.periodStart.localeCompare(left.periodStart))[0];
    const leftoverEnd = previousCharge ? dayBefore(nextPeriodStart) : "";
    const leftovers = previousCharge && previousCharge.periodStart <= leftoverEnd
      ? (await window.operationsCafe.findEligibleChargeOperations({ organizationId, ownLegalEntityId, clientPartnerId: selectedClientId, periodStart: previousCharge.periodStart, periodEnd: leftoverEnd, includeAllCompanies }))
        .filter((operation) => !periodFound.some((item) => item.id === operation.id))
        // "Ignorar" deixa a nota com valor manual R$ 0: ela nao volta como sobra.
        .filter((operation) => !(operation.rateWasManuallyOverridden && operation.serviceAmountCents === 0 && operation.manualOverrideReason === IGNORED_IN_CHARGE_REASON))
      : [];
    const found = [...leftovers, ...periodFound];
    const related = await window.operationsCafe.listOperations({ responsiblePartnerId: selectedClientId, periodStart: nextPeriodStart, periodEnd: nextPeriodEnd, status: "all", billingStatus: "all" });
    const [documents, entities, billingSummary, partnerRates] = await Promise.all([
      loadOperationDocuments([...found, ...related]),
      window.operationsCafe.listLegalEntities({ status: "all" }),
      window.operationsCafe.getBillingSummary({ organizationId, includeAllCompanies, periodStart: nextPeriodStart, periodEnd: nextPeriodEnd }),
      window.operationsCafe.getPartnerRateSummary({ organizationId, ownLegalEntityId, periodStart: nextPeriodStart, periodEnd: nextPeriodEnd, includeAlreadyBilled, includeAllCompanies })
    ]);
    if (request !== periodRequestRef.current) return;
    setOperationDocuments(documents);
    setLegalEntities(entities);
    setCharges(currentCharges);
    setEligible(found);
    setLeftoverOperationIds(new Set(leftovers.map((operation) => operation.id)));
    setSelectedNoteIds(new Set(leftovers.map((operation) => operation.fiscalDocumentId)));
    setClientPeriodOperations(related);
    setSummary(billingSummary);
    setPartnerSummary(partnerRates);
    setPartnerSummaryLoaded(true);
    setSearchedOperations(true);
    setMessage(leftovers.length
      ? `${new Set(leftovers.map((operation) => operation.fiscalDocumentId)).size} nota(s) que ficaram sem cobrança desde ${formatDateOnlyBr(previousCharge!.periodStart)} já vieram marcadas. Marque as outras notas ou use Selecionar todos.`
      : "Marque as notas que deseja incluir na cobranca ou use Selecionar todos.");
    } catch (error) {
      if (request === periodRequestRef.current) setMessage(`Erro ao calcular o periodo: ${error instanceof Error ? error.message : "Falha inesperada"}`);
    } finally {
      if (request === periodRequestRef.current) setLoadingPeriod(false);
    }
  }

  useEffect(() => {
    if (dashboardPrefillHandledRef.current || chargeHashParam("from") !== "dashboard" || !clientId) return;
    dashboardPrefillHandledRef.current = true;
    void findOperationsForRange(periodStart, periodEnd, clientId);
  }, [clientId, periodEnd, periodStart]);

  async function applyPeriodicityFilter(nextPeriodicity: BillingPeriodicity): Promise<void> {
    const range = currentBillingRange(nextPeriodicity);
    const today = localDateInputValue(new Date());
    setPeriodicity(nextPeriodicity);
    setPeriodStart(range.periodStart);
    setPeriodEnd(range.periodEnd);
    setDueDate(today);
    setDetail(null);
    setEligible([]); setSelectedNoteIds(new Set()); setLeftoverOperationIds(new Set());
    setClientPeriodOperations([]);
    setSearchedOperations(false);
    setMessage(`Filtro ajustado para ${range.label}: ${formatDateOnlyBr(range.periodStart)} a ${formatDateOnlyBr(range.periodEnd)}.`);
    if (clientId) {
      await findOperationsForRange(range.periodStart, range.periodEnd);
    }
  }

  async function loadOperationDocuments(operations: Operation[]): Promise<Record<string, FiscalDocument>> {
    const fiscalDocumentIds = Array.from(new Set(operations.map((operation) => operation.fiscalDocumentId).filter(Boolean)));
    const entries = await Promise.all(fiscalDocumentIds.map(async (id) => {
      const detailDoc = await window.operationsCafe.getFiscalDocument(id);
      return [id, detailDoc.document] as const;
    }));
    return Object.fromEntries(entries);
  }

  function legalEntityLabel(id: string): string {
    const entity = legalEntities.find((item) => item.id === id) ?? data.legalEntities.find((item) => item.id === id);
    return entity?.legalName || entity?.tradeName || id;
  }

  function visibleChargeLabel(charge: ClientCharge): string {
    const clientName = partners.find((item) => item.id === charge.clientPartnerId)?.displayName ?? "Cliente";
    return `${clientName} - ${chargePeriodLabel(charge)}${isCteReceivableCharge(charge) ? " · PHT (CT-e)" : ""}`;
  }

  function operationBillingReason(operation: Operation): string {
    if (operation.status === "CANCELED") return "Nota cancelada";
    if (operationDocument(operation)?.hasPendingIssues) return "Nota com pendencias de cadastro";
    if (isOperationInOpenCharge(operation)) return "Ja esta em cobranca aberta";
    if (operation.billingStatus !== "UNBILLED") return operation.billingStatus === "RESERVED" ? "Ja reservada em rascunho" : "Ja cobrada";
    if (!operation.rateWasManuallyOverridden && (operation.appliedRateValueCents === 0 || operation.serviceAmountCents === 0)) return `Falta regra por saca para ${formatOperationScope(operation.operationScope)}`;
    return "Elegivel";
  }

  function operationDocument(operation: Operation): FiscalDocument | null {
    return operationDocuments[operation.fiscalDocumentId] ?? null;
  }

  // A coluna "Empresa" das tabelas de cobranca mostra a CONTRAPARTE da nota
  // (a empresa do outro lado -- pra quem/de quem a nota foi emitida), nao a
  // nossa propria empresa (isso o dono ja sabe, ja que esta operando naquele
  // contexto). A propria entidade continua aparecendo, so que menor/em
  // segundo plano.
  function counterpartyLabel(operation: Operation): string {
    const document = operationDocument(operation);
    // Nas operacoes trianguladas/terceirizadas, o cliente/corretor continua
    // responsavel pela cobranca, mas a coluna Empresa deve identificar quem
    // recebeu a NF de venda conforme a razao social gravada no XML.
    if (document?.secondaryResponsiblePartnerId && operation.operationType === "SALE") {
      const recipientName = fiscalDocumentRecipientNameFromSnapshot(document);
      if (recipientName) return recipientName;
    }
    const entityId = document?.partnerLegalEntityId;
    if (entityId) {
      const entity = partnerLegalEntities.find((item) => item.id === entityId);
      if (entity) return entity.legalName || entity.tradeName;
    }
    if (document) {
      const ownCnpj = legalEntities.find((item) => item.id === operation.ownLegalEntityId)?.cnpj ?? null;
      const snapshotName = fiscalDocumentCounterpartyNameFromSnapshot(document, ownCnpj);
      if (snapshotName) return snapshotName;
    }
    return "Nao identificado";
  }

  // Numa nota triangulada de verdade (secondaryResponsiblePartnerId
  // preenchido), tanto a ponta de compra quanto a de venda pertencem mesmo a
  // empresa ativa pra fins de cobranca -- isso e' proposital, e' assim que a
  // gente intermedia o negocio. Mas o papel fisico da NF nunca passou pelo
  // nosso CNPJ, entao aqui indica quem emitiu de verdade (o fornecedor do
  // lado da compra), do mesmo jeito que a lista de Notas e operacoes ja
  // mostra, sem mudar a quem a cobranca pertence.
  function triangulatedIssuerLabel(operation: Operation): string | null {
    const document = operationDocument(operation);
    if (!document?.secondaryResponsiblePartnerId) return null;
    // Quem emitiu de verdade e' o emitente do XML. O partnerLegalEntityId da
    // ponta de venda aponta para o destinatario (ex.: NF 149 Rodrigues ->
    // Primavera mostrava "Primavera" como emitente), entao ele so' vale como
    // fallback para notas sem XML gravado.
    const xmlIssuerName = fiscalDocumentIssuerNameFromSnapshot(document);
    if (xmlIssuerName) return xmlIssuerName;
    // partnerLegalEntities aqui so' cobre empresas ligadas a parceiros com
    // papel CLIENTE (ver load() acima) -- o emissor real de uma triangulada
    // costuma ser o lado FORNECEDOR, que nao esta nessa lista. Por isso cai
    // pro mesmo fallback via snapshot do XML que counterpartyLabel ja usa,
    // em vez de so' desistir quando o id nao bate com essa lista restrita.
    const entityId = document.partnerLegalEntityId;
    if (entityId) {
      const entity = partnerLegalEntities.find((item) => item.id === entityId);
      if (entity) return entity.legalName || entity.tradeName;
    }
    const ownCnpj = legalEntities.find((item) => item.id === operation.ownLegalEntityId)?.cnpj ?? null;
    return fiscalDocumentCounterpartyNameFromSnapshot(document, ownCnpj);
  }

  function chargeDetailCompanyLabel(operation: ClientChargeOperation): string {
    return operation.destinationNameSnapshot?.trim()
      || operation.issuerNameSnapshot?.trim()
      || operation.ownLegalEntityNameSnapshot?.trim()
      || "Nao identificado";
  }

  function operationNoteLabel(operation: Operation): string {
    const document = operationDocument(operation);
    return document?.documentNumber ? `NF ${document.documentNumber}` : "NF nao localizada";
  }

  function operationValueByNote(operation: Operation): string {
    return `${formatCurrencyFromCents(operation.serviceAmountCents)} x ${operationNoteLabel(operation)}`;
  }

  function isOperationInOpenCharge(operation: Operation): boolean {
    if (!operation.clientChargeId || operation.billingStatus === "UNBILLED") return false;
    const charge = charges.find((item) => item.id === operation.clientChargeId);
    return Boolean(charge && charge.openAmountCents > 0 && !["PAID", "CANCELLED", "REPLACED"].includes(charge.status));
  }

  function openChargeLabel(operation: Operation): string {
    if (!operation.clientChargeId) return "";
    const charge = charges.find((item) => item.id === operation.clientChargeId);
    if (!charge) return "Cobranca aberta";
    return `${visibleChargeLabel(charge)} em aberto: ${formatCurrencyFromCents(charge.openAmountCents)}`;
  }

  const diagnosticOperations = clientPeriodOperations.filter((operation) => !eligible.some((item) => item.id === operation.id));
  const openBilledOperations = diagnosticOperations.filter((operation) => isOperationInOpenCharge(operation));
  const openBilledChargeIds = Array.from(new Set(openBilledOperations.map((operation) => operation.clientChargeId).filter(Boolean)));
  const openBilledChargesCents = openBilledChargeIds.reduce((total, chargeId) => {
    const charge = charges.find((item) => item.id === chargeId);
    return total + (charge?.openAmountCents ?? 0);
  }, 0);
  // Ordem pedida pelo Gabriel: dia de emissao crescente (dia 1, dia 2...) e,
  // dentro do mesmo dia, numero da nota crescente.
  const noteNumberOf = (operation: Operation): number => {
    const parsed = Number.parseInt(operationDocument(operation)?.documentNumber ?? "", 10);
    return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
  };
  const paidOperations = diagnosticOperations
    .filter((operation) => {
      const charge = charges.find((item) => item.id === operation.clientChargeId);
      return Boolean(charge && charge.status === "PAID" && charge.openAmountCents === 0);
    })
    .sort((left, right) => left.operationDate.localeCompare(right.operationDate) || noteNumberOf(left) - noteNumberOf(right));
  const paidChargeIds = Array.from(new Set(paidOperations.map((operation) => operation.clientChargeId).filter(Boolean)));
  const paidReceivedCents = paidChargeIds.reduce((total, chargeId) => {
    const charge = charges.find((item) => item.id === chargeId);
    return total + (charge?.paidAmountCents ?? 0);
  }, 0);
  const advanceCents = parseCurrencyToCents(advanceInput);
  const discountCents = parseCurrencyToCents(discountInput);
  const surchargeCents = parseCurrencyToCents(surchargeInput);
  const cteNoteGroups = new Map<string, ChargeCteNote>();
  const cteRows = detail ? detail.operations.map((operation) => ({
    id: JSON.stringify([operation.fiscalDocumentNumberSnapshot, operation.fiscalDocumentSeriesSnapshot, chargeDetailCompanyLabel(operation), operation.operationDateSnapshot]),
    number: operation.fiscalDocumentNumberSnapshot ?? "sem numero",
    company: chargeDetailCompanyLabel(operation),
    sacks: operation.quantitySacksDecimalSnapshot
  })) : selectedOperations.map((operation) => ({
    id: operation.fiscalDocumentId,
    number: operationDocument(operation)?.documentNumber ?? "sem numero",
    company: counterpartyLabel(operation),
    sacks: operation.quantitySacks
  }));
  for (const row of cteRows) {
    const previous = cteNoteGroups.get(row.id);
    cteNoteGroups.set(row.id, previous ? { ...row, sacks: sumDecimalTexts([previous.sacks, row.sacks]) } : row);
  }
  const cteNotes = [...cteNoteGroups.values()];
  const cteAlreadyApplied = Boolean(detail?.adjustments.some((adjustment) => adjustment.description.startsWith("CT-e (")));
  const canDefaultCte = !cteAlreadyApplied && (!detail || ["DRAFT", "PENDING_REVIEW"].includes(detail.charge.status));
  const isCteNoteSelected = (note: ChargeCteNote) => cteNoteSelection[note.id] ?? (canDefaultCte && defaultsToCte(note.company));
  const selectedCteNotes = cteNotes.filter(isCteNoteSelected);
  const cteUnitValueCents = parseCurrencyToCents(cteUnitValueInput);
  const cteCalculation = calculateChargeCte(selectedCteNotes, cteUnitValueCents);
  const cteQuantity = decimalTextBr(cteCalculation.sacks);
  const cteTotalCents = cteCalculation.amountCents;
  // Notas marcadas para o CT-e continuam na cobranca da ABC e tambem entram na planilha PHT.
  const cteOperations = detail ? [] : selectedOperations.filter((operation) => {
    const note = cteNotes.find((item) => item.id === operation.fiscalDocumentId);
    return note ? isCteNoteSelected(note) : false;
  });
  const eligibleSubtotalCents = selectedOperations.reduce((total, operation) => total + operation.serviceAmountCents, 0);
  // DAE de frete e DAE da nota fiscal: cada um vira uma linha na previa.
  const selectedFreightDaes = Array.from(new Set(selectedOperations.map((operation) => operation.fiscalDocumentId))).flatMap((documentId) => {
    const document = operationDocuments[documentId];
    if (!document) return [];
    const rows: Array<{ key: string; title: string; documentNumber: string; reference: string | null; amountCents: number; fallback: string }> = [];
    if ((document.freightDaeAmountCents ?? 0) > 0) rows.push({ key: `frete-${document.id}`, title: "DAE de frete", documentNumber: document.documentNumber, reference: document.freightDaeReference ?? null, amountCents: document.freightDaeAmountCents ?? 0, fallback: "Frete" });
    if ((document.invoiceDaeAmountCents ?? 0) > 0) rows.push({ key: `nota-${document.id}`, title: "DAE da nota fiscal", documentNumber: document.documentNumber, reference: document.invoiceDaeReference ?? null, amountCents: document.invoiceDaeAmountCents ?? 0, fallback: "Nota fiscal" });
    return rows;
  });
  const selectedFreightDaeCents = selectedFreightDaes.reduce((total, row) => total + row.amountCents, 0);
  const clientPeriodSacks = clientPeriodOperations.length ? sumDecimalTexts(clientPeriodOperations.map((operation) => operation.quantitySacks)) : "0";
  const eligibleSacks = selectedOperations.length ? sumDecimalTexts(selectedOperations.map((operation) => operation.quantitySacks)) : "0";
  const openBilledSacks = openBilledOperations.length ? sumDecimalTexts(openBilledOperations.map((operation) => operation.quantitySacks)) : "0";
  const paidSacks = paidOperations.length ? sumDecimalTexts(paidOperations.map((operation) => operation.quantitySacks)) : "0";
  const chargeBaseCents = detail?.charge.finalAmountCents ?? eligibleSubtotalCents + selectedFreightDaeCents;
  const previewFinalCents = adjustedChargeTotal(chargeBaseCents, surchargeCents, discountCents, advanceCents);
  const hasPendingManualAdjustments = advanceCents > 0 || discountCents > 0 || surchargeCents > 0;
  // O que vem da conta-corrente ja tem a observacao do lancamento (sai no PDF);
  // so a parte digitada alem disso precisa de observacao propria.
  const ledgerCreditCents = clientCredits.reduce((sum, entry) => sum + (entry.availableAmountCents ?? 0), 0);
  const ledgerSurchargeCents = clientSurcharges.reduce((sum, entry) => sum + (entry.availableAmountCents ?? 0), 0);
  const advanceNeedsReason = advanceCents > ledgerCreditCents;
  const surchargeNeedsReason = surchargeCents > ledgerSurchargeCents;
  const missingAdjustmentReason = (advanceNeedsReason && !reasonFor("advance")) || (discountCents > 0 && !reasonFor("discount")) || (surchargeNeedsReason && !reasonFor("surcharge"));
  const hasPendingAdjustments = hasPendingManualAdjustments;
  const visibleFinalCents = previewFinalCents;
  const draftDisabledReason = draftGenerationBlockedReason();
  const previewDisabledReason = !clientId
    ? "Selecione um cliente/corretor."
    : !periodStart || !periodEnd || !dueDate
      ? "Informe inicio, fim e vencimento."
      : !searchedOperations
        ? "Clique em 'Buscar operacoes' para carregar as notas do periodo."
        : null;
  const missingRateOperations = diagnosticOperations.filter((operation) => operation.status === "CONFIRMED" && operation.billingStatus === "UNBILLED" && !isOperationInOpenCharge(operation) && !operation.rateWasManuallyOverridden && (operation.appliedRateValueCents === 0 || operation.serviceAmountCents === 0));
  const missingRateScopes = Array.from(new Set(missingRateOperations.map((operation) => formatOperationScope(operation.operationScope))));
  const detailSacks = detail?.operations.length ? sumDecimalTexts(detail.operations.map((operation) => operation.quantitySacksDecimalSnapshot)) : "0";
  const normalizedPartnerSummarySearch = partnerSummarySearch
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
  const visiblePartnerSummary = partnerSummary
    .filter((row) => showEmptyPartners || row.totalAmountCents !== 0 || Number(row.internalSacks) > 0 || Number(row.externalSacks) > 0)
    .filter((row) => row.partnerDisplayName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR")
      .includes(normalizedPartnerSummarySearch))
    .sort((left, right) => left.partnerDisplayName.localeCompare(right.partnerDisplayName, "pt-BR", { sensitivity: "base", numeric: true }));

  function draftGenerationBlockedReason(): string | null {
    if (detail) return null;
    if (!clientId) return "Selecione um cliente/corretor antes de gerar a cobranca.";
    if (!periodStart || !periodEnd || !dueDate) return "Informe inicio, fim e vencimento para gerar a cobranca.";
    if (!searchedOperations) return "Clique em 'Buscar operacoes' para localizar as notas elegiveis desse periodo.";
    if (selectedOperations.length > 0) return null;
    if (eligible.length > 0) return "Marque pelo menos uma nota para gerar a cobranca.";
    if (openBilledChargesCents > 0) {
      return "Nao ha operacoes novas para gerar outro rascunho. As notas desse periodo ja estao em uma cobranca aberta; abra essa cobranca existente para salvar PDF ou imagem.";
    }
    return "Nenhuma nota elegivel foi encontrada. Confira o cliente, a tarifa, o contrato exigido e se as notas ja foram cobradas.";
  }

  function summaryDraftBlockedReason(row: PartnerRateSummaryRow): string | null {
    if (row.operationCount > 0) return null;
    return `Nenhuma nota encontrada para ${row.partnerDisplayName} nesse periodo com os filtros selecionados.`;
  }

  function deleteChargeBlockedReason(charge: ClientCharge): string | null {
    if (charge.status === "CANCELLED") return "Essa cobranca ja foi cancelada.";
    // Cobranca de valor zero fica "Paga" sozinha; sem valor recebido, pode ser excluida.
    if (charge.paidAmountCents > 0) return "Cobranca com pagamento registrado nao pode ser excluida diretamente.";
    return null;
  }

  function formatMoneyState(value: string, setter: (next: string) => void): void {
    setter(formatCurrencyInput(value));
  }

  async function createDraft(): Promise<void> {
    if (!selectedOperations.length) { setMessage("Marque pelo menos uma nota para gerar a cobranca."); return; }
    try {
      const draft = await window.operationsCafe.createClientChargeDraft({ organizationId, ownLegalEntityId, clientPartnerId: clientId, billingProfileId: null, periodicity, periodStart, periodEnd, dueDate, notes: null, internalNotes: null, operationIds: selectedOperations.map((item) => item.id), cteOperationIds: cteOperations.map((item) => item.id), cteUnitValueCents: cteOperations.length ? cteUnitValueCents : null });

      setCteNoteSelection({});
      setDetail(draft);
      setMessage("Rascunho gerado e operacoes reservadas.");
      await load();
      await loadPartnerSummary();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao gerar cobranca."}`);
    }
  }

  async function exportReportForPartner(row: PartnerRateSummaryRow): Promise<void> {
    if (exportingPartnerId) return;
    setExportingPartnerId(row.partnerId);
    try {
      const saved = await window.operationsCafe.exportPartnerPeriodReport({ organizationId, ownLegalEntityId, clientPartnerId: row.partnerId, periodStart, periodEnd, includeAllCompanies, includeAlreadyBilled });
      setMessage(saved ? `Relatorio PDF de ${row.partnerDisplayName} salvo. Nenhuma cobranca foi criada.` : "Exportacao cancelada.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao gerar relatorio."}`);
    } finally {
      setExportingPartnerId(null);
    }
  }

  async function issue(): Promise<void> {
    if (!detail) return;

    if (missingAdjustmentReason) {
      setMessage("Informe a observação de cada ajuste preenchido (adiantamento, desconto ou acréscimo).");
      return;
    }

    try {
      const adjusted = hasPendingAdjustments
        ? await applyPendingAdjustmentsToCharge(detail, false)
        : detail;

      const issued = await window.operationsCafe.issueClientCharge(
        adjusted.charge.id
      );

      setDetail(issued);

      if (hasPendingAdjustments) {
        await refreshClientLedgerAvailability(
          issued.charge.clientPartnerId,
          issued.charge.periodEnd
        );

        setAdvanceInput("");
        setDiscountInput("");
        setSurchargeInput("");
        setCteNoteSelection({});
        setCteUnitValueInput("1,50");
        setAdjustmentReasons(EMPTY_ADJUSTMENT_REASONS);
      }

      setMessage(
        issued.cteSheet?.receivableChargeId
          ? `Cobranca emitida. A planilha PHT (CT-e) virou uma cobranca separada de ${formatCurrencyFromCents(issued.cteSheet.amountCents)}, em aberto. Agora escolha PDF ou Imagem para salvar onde preferir.`
          : "Cobranca emitida. Agora escolha PDF ou Imagem para salvar onde preferir."
      );

      await load();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(
        `Erro: ${
          errorValue instanceof Error
            ? errorValue.message
            : "falha ao gerar cobranca."
        }`
      );
    }
  }

  // Consome o saldo disponivel dos lancamentos da conta-corrente (adiantamentos
  // ou acrescimos/emprestimos, conforme a lista passada) ate cobrir o valor
  // pedido, mais antigo primeiro. O que sobrar sem lancamento correspondente
  // vira um ajuste manual solto (ledgerEntryId null), igual sempre foi.
  async function consumeLedgerEntries(entries: ClientLedgerEntry[], amountCentsRequested: number, chargeId: string, current: ClientChargeDetail): Promise<{ current: ClientChargeDetail; remainingCents: number }> {
    let remaining = amountCentsRequested;
    let latest = current;
    for (const entry of entries) {
      if (remaining <= 0) break;
      const take = Math.min(entry.availableAmountCents ?? 0, remaining);
      if (take <= 0) continue;
      latest = await window.operationsCafe.applyChargeCredit({ ledgerEntryId: entry.id, clientChargeId: chargeId, amountCents: take });
      remaining -= take;
    }
    return { current: latest, remainingCents: remaining };
  }

  async function applyPendingAdjustmentsToCharge(baseDetail: ClientChargeDetail, shouldRegenerateDocuments: boolean): Promise<ClientChargeDetail> {
    let current = baseDetail;
    if (advanceCents > 0) {
      const consumed = await consumeLedgerEntries(clientCredits, advanceCents, current.charge.id, current);
      current = consumed.current;
      if (consumed.remainingCents > 0) {
        current = await window.operationsCafe.addChargeAdjustment({ clientChargeId: current.charge.id, ledgerEntryId: null, adjustmentType: "ADVANCE", effect: "REDUCE_RECEIVABLE", description: "Adiantamento", amountCents: consumed.remainingCents, sortOrder: 10, reason: reasonFor("advance") || "Ajuste manual" });
      }
    }
    if (discountCents > 0) {
      current = await window.operationsCafe.addChargeAdjustment({ clientChargeId: current.charge.id, ledgerEntryId: null, adjustmentType: "DISCOUNT", effect: "REDUCE_RECEIVABLE", description: "Desconto", amountCents: discountCents, sortOrder: 20, reason: reasonFor("discount") || "Ajuste manual" });
    }
    if (surchargeCents > 0) {
      const consumed = await consumeLedgerEntries(clientSurcharges, surchargeCents, current.charge.id, current);
      current = consumed.current;
      if (consumed.remainingCents > 0) {
        current = await window.operationsCafe.addChargeAdjustment({ clientChargeId: current.charge.id, ledgerEntryId: null, adjustmentType: "SURCHARGE", effect: "INCREASE_RECEIVABLE", description: "Acrescimo", amountCents: consumed.remainingCents, sortOrder: 30, reason: reasonFor("surcharge") || "Ajuste manual" });
      }
    }
    return shouldRegenerateDocuments && hasPendingAdjustments ? window.operationsCafe.regenerateChargeDocuments(current.charge.id) : current;
  }

  async function applyAdjustments(): Promise<void> {
    if (!detail) {
      if (!hasPendingAdjustments) {
        setMessage("Informe ao menos um adiantamento, desconto, acrescimo ou CT-e.");
        return;
      }
      if (missingAdjustmentReason) {
        setMessage("Informe a observação de cada ajuste preenchido (adiantamento, desconto ou acréscimo).");
        return;
      }
      setMessage("Ajustes aplicados na previa. O valor final e os documentos internos ja consideram esses valores.");
      return;
    }
    if (missingAdjustmentReason) {
      setMessage("Informe a observação de cada ajuste preenchido (adiantamento, desconto ou acréscimo).");
      return;
    }
    try {
      const shouldRegenerateDocuments = !["DRAFT", "PENDING_REVIEW"].includes(detail.charge.status);
      const current = await applyPendingAdjustmentsToCharge(detail, shouldRegenerateDocuments);
      setDetail(current);
      await refreshClientLedgerAvailability(current.charge.clientPartnerId, current.charge.periodEnd);
      setAdvanceInput("");
      setDiscountInput("");
      setSurchargeInput("");
      setCteNoteSelection({});
      setCteUnitValueInput("1,50");
      setAdjustmentReasons(EMPTY_ADJUSTMENT_REASONS);
      setMessage(shouldRegenerateDocuments ? "Ajustes aplicados. Escolha PDF ou Imagem para salvar uma nova copia." : "Ajustes aplicados.");
      await load();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao aplicar ajustes."}`);
    }
  }

  async function registerPayment(): Promise<void> {
    if (!detail) return;

    const selectedForPayment = detail.operations.filter((operation) => selectedPaymentOperationIds.has(operation.id));
    const selectedAdjustmentsForPayment = detail.adjustments.filter((adjustment) =>
      adjustment.effect === "INCREASE_RECEIVABLE" && selectedPaymentAdjustmentIds.has(adjustment.id)
    );
    if (selectedForPayment.length === 0 && selectedAdjustmentsForPayment.length === 0) {
      setMessage("Marque pelo menos uma nota ou acrescimo da cobranca para registrar o pagamento.");
      return;
    }
    const selectedAmountCents = selectedForPayment.reduce((total, operation) => total + operation.serviceAmountCentsSnapshot, 0)
      + selectedAdjustmentsForPayment.reduce((total, adjustment) => total + adjustment.amountCents, 0);
    const suggestedAmountCents = Math.min(selectedAmountCents, detail.charge.openAmountCents);

    const value = await requestTextInput({
      title: "Registrar recebimento",
      label: "Valor recebido (R$)",
      initialValue: formatCurrencyFromCents(suggestedAmountCents)
    });

    if (!value) return;

    const amountCents = parseCurrencyToCents(value);
    if (amountCents <= 0 || amountCents > suggestedAmountCents) {
      setMessage(`Informe um valor entre R$ 0,01 e ${formatCurrencyFromCents(suggestedAmountCents)} para os itens selecionados.`);
      return;
    }

    // Recebeu menos que o selecionado: a diferenca pode ser desconto (quita)
    // ou continuar em aberto (pagamento parcial).
    let discountCents = 0;
    let discountReason = "";
    if (amountCents < suggestedAmountCents) {
      const difference = suggestedAmountCents - amountCents;
      const choice = await requestChoice({
        title: "Recebido menos que o valor",
        message: `Os itens selecionados somam ${formatCurrencyFromCents(suggestedAmountCents)} e foi recebido ${formatCurrencyFromCents(amountCents)}. O que fazer com a diferença de ${formatCurrencyFromCents(difference)}?`,
        options: [
          { value: "OPEN", label: `Deixar ${formatCurrencyFromCents(difference)} em aberto` },
          { value: "DISCOUNT", label: `Dar ${formatCurrencyFromCents(difference)} de desconto e quitar`, primary: true }
        ]
      });
      if (!choice) return;
      if (choice === "DISCOUNT") {
        const reason = await requestTextInput({ title: "Desconto na baixa", label: "Motivo do desconto (aparece na cobrança)", initialValue: "Desconto concedido" });
        if (!reason) return;
        discountCents = difference;
        discountReason = reason.trim();
      }
    }

    // Pagamentos precisam ser vinculados a uma cobranca emitida. Versoes
    // anteriores aceitavam pagamento no rascunho, cujo status ficava preso em
    // DRAFT e aparecia como parcial mesmo quando o saldo chegava a zero.
    let payableDetail = detail;
    if (["DRAFT", "PENDING_REVIEW"].includes(payableDetail.charge.status)) {
      payableDetail = await window.operationsCafe.issueClientCharge(payableDetail.charge.id);
      setDetail(payableDetail);
    }
    if (discountCents > 0) {
      payableDetail = await window.operationsCafe.addChargeAdjustment({ clientChargeId: payableDetail.charge.id, ledgerEntryId: null, adjustmentType: "DISCOUNT", effect: "REDUCE_RECEIVABLE", description: "Desconto na baixa", amountCents: discountCents, sortOrder: 25, reason: discountReason });
      setDetail(payableDetail);
    }

    const paymentReferences = [
      ...selectedForPayment.map((operation) => `NF ${operation.fiscalDocumentNumberSnapshot ?? "-"}`),
      ...selectedAdjustmentsForPayment.map((adjustment) => `Acrescimo: ${adjustment.description}`)
    ];
    const payment = await window.operationsCafe.createClientPayment({
      organizationId,
      ownLegalEntityId,
      clientPartnerId: payableDetail.charge.clientPartnerId,
      paymentDate: new Date().toISOString().slice(0, 10),
      amountCents,
      paymentMethod: "PIX",
      bankAccountDescription: null,
      transactionReference: paymentReferences.join(", "),
      notes: `Recebimento referente a ${selectedForPayment.length} nota(s) e ${selectedAdjustmentsForPayment.length} acrescimo(s) selecionado(s).`,
      attachmentPath: null
    });

    const updatedDetail = await window.operationsCafe.allocateClientPayment({
        clientPaymentId: payment.id,
        clientChargeId: payableDetail.charge.id,
        amountCents
      });
    const receipt = await window.operationsCafe.generateClientPaymentReceipt(payment.id);
    setLastReceipt(receipt);
    setChargeReceipts((current) => [...current.filter((item) => item.id !== receipt.id), receipt]);
    setDetail(updatedDetail);
    setSelectedPaymentOperationIds(new Set());
    setSelectedPaymentAdjustmentIds(new Set());
    setMessage(discountCents > 0
      ? `Pagamento de ${formatCurrencyFromCents(amountCents)} registrado com desconto de ${formatCurrencyFromCents(discountCents)}. O recibo em PDF e imagem esta pronto.`
      : `Pagamento de ${formatCurrencyFromCents(amountCents)} registrado. O recibo em PDF e imagem esta pronto.`);

    await load();
    scrollTo(detailRef);
  }

  async function openCharge(charge: ClientCharge): Promise<void> {
    let opened = await window.operationsCafe.getClientCharge(charge.id);
    // Recupera automaticamente rascunhos que receberam pagamento em versoes
    // antigas. A emissao cria o numero/registro financeiro e o recálculo os
    // classifica como pagos quando não existe saldo aberto.
    if (["DRAFT", "PENDING_REVIEW"].includes(opened.charge.status) && opened.charge.paidAmountCents > 0) {
      opened = await window.operationsCafe.issueClientCharge(charge.id);
      await load();
    }
    setClientId(opened.charge.clientPartnerId);
    setPeriodStart(opened.charge.periodStart);
    setPeriodEnd(opened.charge.periodEnd);
    setDueDate(opened.charge.dueDate ?? opened.charge.periodEnd);
    setPeriodicity(opened.charge.periodicity);
    setCteNoteSelection({});
    setDetail(opened);
    const paymentIds = Array.from(new Set(opened.payments.filter((item) => !item.cancelledAt).map((item) => item.clientPaymentId)));
    const generated = await Promise.allSettled(paymentIds.map((id) => window.operationsCafe.generateClientPaymentReceipt(id)));
    const receipts = generated
      .filter((result): result is PromiseFulfilledResult<ClientPayment> => result.status === "fulfilled")
      .map((result) => result.value);
    setChargeReceipts(receipts);
    setLastReceipt(receipts.at(-1) ?? null);
    setChargesTab("gerar");
    if (generated.some((result) => result.status === "rejected")) {
      setMessage("Cobranca aberta. Nao foi possivel recuperar um dos recibos antigos.");
    }
    window.setTimeout(() => scrollTo(detailRef, 120), 0);
  }

  async function reversePayment(paymentId: string): Promise<void> {
    if (!detail) return;
    const confirmed = await requestDecision({
      title: "Estornar baixa",
      message: "Estornar este pagamento? O valor voltara para o saldo em aberto da cobranca e o estorno ficara registrado no historico."
    });
    if (!confirmed) return;
    const reason = await requestTextInput({
      title: "Motivo do estorno",
      label: "Informe por que esta baixa esta sendo estornada",
      required: true
    });
    if (!reason?.trim()) return;
    try {
      await window.operationsCafe.cancelClientPayment(paymentId, reason.trim());
      const refreshed = await window.operationsCafe.getClientCharge(detail.charge.id);
      setDetail(refreshed);
      setChargeReceipts((current) => current.filter((item) => item.id !== paymentId));
      setLastReceipt((current) => current?.id === paymentId ? null : current);
      await load();
      setSummary(await window.operationsCafe.getBillingSummary({ organizationId, includeAllCompanies, periodStart, periodEnd }));
      setMessage("Baixa estornada. O valor voltou para o saldo em aberto da cobranca.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao estornar a baixa."}`);
    }
  }

  async function settleSingleOperation(operation: Operation): Promise<void> {
    if (operation.serviceAmountCents <= 0) {
      setMessage("Essa nota nao tem valor de servico calculado para receber.");
      return;
    }
    const confirmed = await requestDecision({
      title: "Receber nota fiscal",
      message: `Registrar pagamento de ${formatCurrencyFromCents(operation.serviceAmountCents)} referente a ${operationNoteLabel(operation)}? Essa nota ficara como paga e as outras continuam em aberto.`
    });
    if (!confirmed) return;

    try {
      const draft = await window.operationsCafe.createClientChargeDraft({
        organizationId: operation.organizationId,
        ownLegalEntityId: operation.ownLegalEntityId,
        clientPartnerId: clientId,
        billingProfileId: null,
        periodicity,
        periodStart: operation.operationDate,
        periodEnd: operation.operationDate,
        dueDate,
        notes: `Baixa individual da ${operationNoteLabel(operation)}`,
        internalNotes: "Cobranca gerada automaticamente pela baixa individual de nota.",
        operationIds: [operation.id]
      });
      const issued = await window.operationsCafe.issueClientCharge(draft.charge.id);
      const payment = await window.operationsCafe.createClientPayment({
        organizationId: operation.organizationId,
        ownLegalEntityId: operation.ownLegalEntityId,
        clientPartnerId: clientId,
        paymentDate: new Date().toISOString().slice(0, 10),
        amountCents: operation.serviceAmountCents,
        paymentMethod: "PIX",
        bankAccountDescription: null,
        transactionReference: operationNoteLabel(operation),
        notes: `Pagamento individual referente a ${operationNoteLabel(operation)}`,
        attachmentPath: null
      });
      const paid = await window.operationsCafe.allocateClientPayment({ clientPaymentId: payment.id, clientChargeId: issued.charge.id, amountCents: operation.serviceAmountCents });
      const receipt = await window.operationsCafe.generateClientPaymentReceipt(payment.id);
      setLastReceipt(receipt);
      setChargeReceipts((current) => [...current.filter((item) => item.id !== receipt.id), receipt]);
      setDetail(paid);
      setMessage(`${operationNoteLabel(operation)} recebida como paga. O recibo em PDF e imagem esta pronto.`);
      await load();
      await findOperations();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao baixar a nota."}`);
    }
  }

  async function generateInternalPreview(kind: "pdf" | "image"): Promise<void> {
    if (generatingPreview) return;
    // A previa e' o PDF de controle interno: pode sair sem nota em aberto
    // marcada (cliente que paga nota por nota), mostrando so' as notas pagas,
    // as cobrancas abertas e a conta-corrente do periodo. Nao fica cobranca.
    if (previewDisabledReason) {
      setMessage(previewDisabledReason);
      return;
    }
    if (missingAdjustmentReason) {
      setMessage("Informe a observação de cada ajuste preenchido (adiantamento, desconto ou acréscimo).");
      return;
    }

    let temporaryChargeId: string | null = null;
    setGeneratingPreview(kind);
    setMessage(`Gerando a previa em ${kind === "pdf" ? "PDF" : "imagem"}. Aguarde a janela para escolher onde salvar.`);
    try {
      const draft = await window.operationsCafe.createClientChargeDraft({
        organizationId,
        ownLegalEntityId,
        clientPartnerId: clientId,
        billingProfileId: null,
        periodicity,
        periodStart,
        periodEnd,
        dueDate,
        notes: "PREVIA INTERNA",
        internalNotes: "Rascunho temporario criado apenas para exportacao de previa interna.",
        operationIds: selectedOperations.map((item) => item.id)
      });
      temporaryChargeId = draft.charge.id;

      const adjusted = hasPendingAdjustments
        ? await applyPendingAdjustmentsToCharge(draft, false)
        : draft;

      const exported = await window.operationsCafe.openChargeDocument({
        chargeId: adjusted.charge.id,
        kind
      });

      setMessage(exported
        ? `${kind === "pdf" ? "PDF" : "Imagem"} de previa interna salvo. Nenhuma cobranca definitiva foi criada.`
        : "Exportacao cancelada. Nenhuma cobranca definitiva foi criada.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao gerar previa interna."}`);
    } finally {
      if (temporaryChargeId) {
        try {
          await window.operationsCafe.deleteClientCharge(temporaryChargeId);
        } catch (cleanupError) {
          setMessage(`A previa foi processada, mas o rascunho temporario nao pôde ser removido: ${cleanupError instanceof Error ? cleanupError.message : "erro desconhecido"}.`);
        }
      }
      try {
        await load();
        await findOperations();
      } finally {
        setGeneratingPreview(null);
      }
    }
  }

  // Versao para o parceiro (precos dele, sem as notas que ele tirou); nao grava nada.
  const [partnerVersionOpen, setPartnerVersionOpen] = useState(false);

  async function openDocument(kind: "pdf" | "image"): Promise<void> {
    if (!detail) return;
    try {
      if (missingAdjustmentReason) {
        setMessage("Informe a observação de cada ajuste preenchido (adiantamento, desconto ou acréscimo) antes de gerar o documento.");
        return;
      }
      const current = hasPendingAdjustments ? await applyPendingAdjustmentsToCharge(detail, true) : detail;
      if (hasPendingAdjustments) {
        setDetail(current);
        setAdvanceInput("");
        setDiscountInput("");
        setSurchargeInput("");
        setCteNoteSelection({});
        setAdjustmentReasons(EMPTY_ADJUSTMENT_REASONS);
        await refreshClientLedgerAvailability(current.charge.clientPartnerId, current.charge.periodEnd);
      }
      const exported = await window.operationsCafe.openChargeDocument({ chargeId: current.charge.id, kind });
      setMessage(exported ? `${kind === "pdf" ? "PDF" : "Imagem"} da cobranca salvo na pasta escolhida.` : "Exportacao cancelada. Nenhuma pasta foi escolhida.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao abrir documento."}`);
    }
  }

  async function exportChargeControl(): Promise<void> {
    if (printableCharges.length === 0 || exportingChargeControl) return;
    setExportingChargeControl(true);
    try {
      const exported = await window.operationsCafe.exportChargeControlWorkbook({
        chargeIds: printableCharges.map((charge) => charge.id),
        filterDescription: chargeControlFilterDescription()
      });
      setMessage(exported
        ? "Planilha de controle interno salva e aberta, pronta para preencher ou imprimir."
        : "Exportacao cancelada. Nenhuma pasta foi escolhida.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao gerar o controle interno."}`);
    } finally {
      setExportingChargeControl(false);
    }
  }

  function chargeControlFilterDescription(): string {
    const period = `Período das cobranças: ${formatDateOnlyBr(periodStart)} a ${formatDateOnlyBr(periodEnd)}`;
    return controlIncludeAllOpen ? `${period} | Inclui todas as cobranças em aberto` : period;
  }

  async function printChargeControl(): Promise<void> {
    if (printableCharges.length === 0 || printingChargeControl) return;
    setPrintingChargeControl(true);
    try {
      const printed = await window.operationsCafe.printChargeControl({
        chargeIds: printableCharges.map((charge) => charge.id),
        filterDescription: chargeControlFilterDescription()
      });
      setMessage(printed ? "Controle enviado para a impressora." : "Impressão cancelada.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao imprimir o controle."}`);
    } finally {
      setPrintingChargeControl(false);
    }
  }

  // Nota que ficou da cobranca anterior e nao deve ser cobrada: valor manual
  // R$ 0,00 (da para desfazer pondo um valor por saca na nota). Nao volta como sobra.
  async function ignoreLeftoverOperation(operation: Operation): Promise<void> {
    const label = operationNoteLabel(operation);
    const confirmed = await requestDecision({
      title: "Ignorar nota",
      message: `Não cobrar a ${label}? Ela fica com valor R$ 0,00 e não volta nas próximas cobranças. Para cobrar depois, é só colocar o valor por saca na nota de novo.`
    });
    if (!confirmed) return;
    try {
      await window.operationsCafe.updateOperationManualRate(operation.id, 0, IGNORED_IN_CHARGE_REASON);
      setMessage(`${label} ignorada: não será cobrada.`);
      await findOperationsForRange(periodStart, periodEnd);
    } catch (errorValue) {
      setMessage(`Erro ao ignorar a nota: ${errorValue instanceof Error ? errorValue.message : "falha inesperada"}`);
    }
  }

  async function deleteLeftoverNote(operation: Operation): Promise<void> {
    const label = operationNoteLabel(operation);
    const confirmed = await requestDecision({
      title: "Excluir nota",
      message: `Excluir a ${label} do sistema? Ela some das notas e das cobranças e não dá para desfazer (só lançando o XML de novo).`
    });
    if (!confirmed) return;
    try {
      await window.operationsCafe.deleteFiscalDocument(operation.fiscalDocumentId);
      setMessage(`${label} excluída do sistema.`);
      await findOperationsForRange(periodStart, periodEnd);
    } catch (errorValue) {
      setMessage(`Erro ao excluir a nota: ${errorValue instanceof Error ? errorValue.message : "falha inesperada"}`);
    }
  }

  async function deleteCharge(charge: ClientCharge): Promise<void> {
    const blockedReason = deleteChargeBlockedReason(charge);
    if (blockedReason) {
      setMessage(blockedReason);
      return;
    }
    const confirmed = await requestDecision({
      title: "Excluir cobranca definitivamente",
      message: `Excluir a cobranca ${visibleChargeLabel(charge)} para sempre? Ela some do historico e nao pode ser recuperada. As notas vinculadas voltarao a ficar disponiveis para nova cobranca.`
    });
    if (!confirmed) return;
    try {
      await window.operationsCafe.deleteClientCharge(charge.id);
      if (detail?.charge.id === charge.id) setDetail(null);
      await load();
      if (clientId) await findOperations();
      setSummary(await window.operationsCafe.getBillingSummary({ organizationId, includeAllCompanies, periodStart, periodEnd }));
      setMessage("Cobranca excluida definitivamente. As notas foram liberadas para nova cobranca.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao excluir cobranca."}`);
    }
  }

  const payableAdjustments = detail?.adjustments.filter((adjustment) => adjustment.effect === "INCREASE_RECEIVABLE") ?? [];

  // Fica aqui (e nao junto do estado das notas) porque as funcoes de rotulo leem
  // operationDocuments e outros estados declarados mais abaixo; calcular antes deles
  // quebrava a tela ao digitar na busca ("Cannot access ... before initialization").
  const visibleEligible = eligible.filter((operation) => {
    const term = noteSearch.trim().toUpperCase();
    if (!term) return true;
    const haystack = [operationDocument(operation)?.documentNumber ?? "", counterpartyLabel(operation), legalEntityLabel(operation.ownLegalEntityId), triangulatedIssuerLabel(operation) ?? ""].join(" ").toUpperCase();
    return haystack.includes(term);
  });

  return (
    <section className="content-section settings web-charges-page">
      {detail?.canceledInvoices?.length ? <div className="operation-warning-card" role="alert">
        <strong>Cobranca com nota cancelada: revise os ajustes</strong>
        <span>{detail.canceledInvoices.map((invoice) => `NF ${invoice.documentNumber}: ${formatCurrencyFromCents(invoice.amountCents)}`).join("; ")}. Os valores e pagamentos foram preservados. Confira os ajustes ja registrados; em rascunho, remova as notas canceladas. Se a cobranca foi emitida, registre o ajuste correspondente na conta-corrente.</span>
      </div> : null}
      <PageHeader eyebrow="Cobrancas" title="Cobranca por periodo" description="Fechamentos semanais, quinzenais e mensais por cliente/corretor, com ajustes e documentos prontos." actions={<a className="ui-button ui-button--secondary" href="#/assistant?consulta=fechamento">Conferir fechamento</a>} />
      <div className="settings-tabs charge-page-tabs work-tabs" role="group" aria-label="Seções de cobranças">
        <button type="button" aria-pressed={chargesTab === "gerar"} className={chargesTab === "gerar" ? "active" : ""} onClick={() => setChargesTab("gerar")}>Gerar</button>
        <button type="button" aria-pressed={chargesTab === "historico"} className={chargesTab === "historico" ? "active" : ""} onClick={() => setChargesTab("historico")}>Histórico</button>
        <button type="button" aria-pressed={chargesTab === "resumo"} className={chargesTab === "resumo" ? "active" : ""} onClick={() => setChargesTab("resumo")}>Resumo do período</button>
      </div>
      <div className="cards charge-period-cards">
        <article><span>Total a receber no periodo</span><strong>{summary ? formatCurrencyFromCents(summary.openCents) : "Calculando..."}</strong></article>
        <article><span>Recebido referente ao periodo</span><strong>{summary ? formatCurrencyFromCents(summary.receivedForOperationsPeriodCents) : "Calculando..."}</strong><small>Total recebido nas datas: {summary ? formatCurrencyFromCents(summary.cashReceivedCents) : "Calculando..."}</small></article>
        <article><span>Creditos</span><strong>{formatCurrencyFromCents(summary?.availableCreditsCents ?? 0)}</strong></article>
        <article><span>Operacoes nao cobradas</span><strong>{summary?.unbilledOperations ?? 0}</strong></article>
      </div>

      {chargesTab === "gerar" && (
      <AdminBlock title="Gerar cobranca">
        {isWebSite() ? <WorkProgress label="Etapas da cobrança" steps={[
          { label: "Cliente", state: clientId ? "complete" : "current", target: "charge-period-fields" },
          { label: "Período", state: searchedOperations ? "complete" : clientId ? "current" : undefined, target: "charge-period-fields" },
          { label: "Notas", state: selectedNoteCount ? "complete" : searchedOperations ? "current" : undefined, target: "charge-notes" },
          { label: "Revisão", state: selectedNoteCount ? "current" : undefined, target: "charge-review-total" }
        ]} summary={searchedOperations ? <><span>{selectedNoteCount} nota(s) selecionada(s)</span><strong>{loadingPeriod ? "Calculando…" : formatCurrencyFromCents(visibleFinalCents)}</strong></> : undefined} /> : null}
        <div className="charge-context-note">
          <span>Escopo da cobranca</span>
          <strong>Todas as empresas do sistema</strong>
          <small>Villa MG, Villa ES, Grao & Grao MG e Grao & Grao SP entram na mesma consulta. Cada nota mostra a empresa de origem.</small>
        </div>
        <div id="charge-period-fields" className="work-anchor" tabIndex={-1}><FormGrid>
          <PartnerQuickSearch label="Cliente/corretor" value={clientId} onChange={(value) => { setClientId(value); void findOperationsForRange(periodStart, periodEnd, value); }} partners={partners} legalEntities={partnerLegalEntities} />
          <DateInput label="Inicio" value={periodStart} onChange={(event) => { setPeriodStart(event.target.value); void findOperationsForRange(event.target.value, periodEnd); }} />
          <DateInput label="Fim" value={periodEnd} onChange={(event) => { setPeriodEnd(event.target.value); void findOperationsForRange(periodStart, event.target.value); }} />
          <DateInput label="Vencimento" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </FormGrid>
        {!detail && existingClientCharges.length ? (() => {
          // Lista compacta: em aberto primeiro (sempre visiveis), pagas recolhidas
          // quando passam de 3 (ALCA tinha 17 cobrancas em novembro).
          const isPaid = (charge: ClientCharge) => charge.status === "PAID";
          const openCharges = existingClientCharges.filter((charge) => !isPaid(charge));
          const paidCharges = existingClientCharges.filter(isPaid);
          const visiblePaid = paidCharges.length > 3 ? [] : paidCharges;
          const row = (charge: ClientCharge) => (
            <li key={charge.id} className="charge-existing-row">
              <span className="charge-existing-period">{formatDateOnlyBr(charge.periodStart)}{charge.periodEnd !== charge.periodStart ? ` a ${formatDateOnlyBr(charge.periodEnd)}` : ""}</span>
              <span className="charge-existing-amount">{formatCurrencyFromCents(charge.finalAmountCents)}{charge.openAmountCents > 0 && charge.paidAmountCents > 0 ? <small>aberto {formatCurrencyFromCents(charge.openAmountCents)}</small> : null}</span>
              <span className={`charge-existing-status charge-existing-status--${isPaid(charge) ? "paid" : charge.status === "OVERDUE" ? "overdue" : "open"}`}>{charge.finalAmountCents < 0 ? "Saldo a favor" : formatStatusLabel(charge.status)}</span>
              <button type="button" onClick={() => void openCharge(charge)}>Abrir</button>
            </li>
          );
          return (
            <div className="charge-existing-panel">
              <div className="charge-existing-head">
                <strong>Cobranças já geradas deste cliente no período</strong>
                <small>{openCharges.length} em aberto · {paidCharges.length} paga(s)</small>
              </div>
              {openCharges.length || visiblePaid.length ? <ul className="charge-existing-list">{openCharges.map(row)}{visiblePaid.map(row)}</ul> : null}
              {paidCharges.length > 3 ? (
                <details className="charge-existing-more">
                  <summary>Ver as {paidCharges.length} cobranças pagas</summary>
                  <ul className="charge-existing-list">{paidCharges.map(row)}</ul>
                </details>
              ) : null}
            </div>
          );
        })() : null}
        <div className="inline-actions" style={{ marginBottom: "var(--space-4)" }}>
          <span className="muted">Periodicidade:</span>
          <Tabs items={PERIODICITY_ITEMS} active={periodicity} onChange={(next) => void applyPeriodicityFilter(next as BillingPeriodicity)} />
        </div>
        <div className="toolbar">
          <button onClick={() => void suggestPeriod()}>Sugerir periodo</button>
          <button onClick={() => void findOperations()}>Buscar operacoes</button>
        </div>
        </div>

        {searchedOperations ? (
          <div className="charge-review-panel">
            <div className="section-title-row">
              <div>
                <h3>Conferencia da cobranca</h3>
                <p className="muted">Resumo do que foi encontrado para o cliente/corretor no periodo selecionado.</p>
              </div>
              <span className="summary-pill">{formatCurrencyFromCents(previewFinalCents)}</span>
            </div>
            <div className="charge-review-cards">
              <article>
                <span>Sacas no periodo</span>
                <strong>{decimalTextBr(clientPeriodSacks)}</strong>
                <small>Todas as operacoes encontradas</small>
              </article>
              <article>
                <span>Notas novas para cobrar</span>
                <strong>{selectedNoteCount} nota(s) selecionada(s)</strong>
                <small>{decimalTextBr(eligibleSacks)} sacas · {formatCurrencyFromCents(eligibleSubtotalCents)}{selectedFreightDaeCents > 0 ? ` + ${formatCurrencyFromCents(selectedFreightDaeCents)} em DAE` : ""}</small>
              </article>
              <article>
                <span>Ja em cobranca aberta</span>
                <strong>{openBilledOperations.length}</strong>
                <small>{decimalTextBr(openBilledSacks)} sacas · {formatCurrencyFromCents(openBilledChargesCents)}</small>
              </article>
              <article>
                <span>Notas pagas</span>
                <strong>{paidOperations.length}</strong>
                <small>{decimalTextBr(paidSacks)} sacas · {formatCurrencyFromCents(paidReceivedCents)} recebido</small>
              </article>
            </div>
            {paidOperations.length > 0 ? (
              <div className="charge-diagnostics">
                <h4>Notas pagas no periodo</h4>
                <p className="muted">Total recebido: {formatCurrencyFromCents(paidReceivedCents)} · Total de sacas pagas: {decimalTextBr(paidSacks)}</p>
                <div className="table">
                  <div className="table-head charge-diagnostic-grid"><span>Nota</span><span>Cliente/empresa</span><span>Operacao</span><span>Valor</span><span>Sacas</span><span>Status</span></div>
                  {paidOperations.map((op) => {
                    const companyLabel = legalEntityLabel(op.ownLegalEntityId);
                    const issuerLabel = triangulatedIssuerLabel(op);
                    return (
                      <div key={`paid-${op.id}`} className={`table-row charge-diagnostic-grid ${chargeCompanyClass(companyLabel, Boolean(issuerLabel))}`}>
                        <span><strong>{operationNoteLabel(op)}</strong><small>{formatDateOnlyBr(op.operationDate)}</small></span>
                        <span><strong>{counterpartyLabel(op)}</strong><small>{issuerLabel ?? companyLabel}</small></span>
                        <span>{formatOperationScope(op.operationScope)}</span>
                        <span><strong>{formatCurrencyFromCents(op.serviceAmountCents)}</strong><small>{operationValueByNote(op)}</small></span>
                        <span><strong>{decimalTextBr(op.quantitySacks)}</strong></span>
                        <span>Paga</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {draftDisabledReason ? <p className="charge-blocked-note">{draftDisabledReason}</p> : null}
            {diagnosticOperations.some((op) => op.status === "DRAFT" && op.billingStatus === "UNBILLED" && op.operationType === "SALE") ? (
              <p className="charge-rate-alert" role="status">
                Incluido no total, em rascunho: {formatCurrencyFromCents(diagnosticOperations.filter((op) => op.status === "DRAFT" && op.billingStatus === "UNBILLED" && op.operationType === "SALE").reduce((sum, op) => sum + op.serviceAmountCents, 0))} em notas de venda em rascunho. Esse valor ja esta incluido no Valor final. Notas sem pendencias podem ser cobradas diretamente.
              </p>
            ) : null}
            {missingRateOperations.length > 0 ? (
              <p className="charge-rate-alert">
                {missingRateOperations.length} nota(s) ficaram fora da cobranca porque falta regra por saca para {missingRateScopes.join(" e ")} desse cliente/corretor. Cadastre a regra e clique em "Buscar operacoes" novamente.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="charge-diagnostics">
          <h3>Dados para pagamento</h3>
          <p>Conta usada so nas cobrancas desta empresa. Alterar aqui nao muda a conta dos fechamentos. As alteracoes valem para os proximos documentos gerados.</p>
          <button onClick={() => { const entity = legalEntities.find((item) => item.id === ownLegalEntityId); setBankEditor(entity ? { ...entity, ...chargeBankFormValues(entity) } : null); }}>Editar dados bancarios</button>
          {bankEditor ? <div>
            <strong>{bankEditor.tradeName}</strong>
            <FormGrid>
              {CHARGE_BANK_FIELD_LABELS.map(([field, label]) => <label key={field}>{label}<input value={bankEditor[field] ?? ""} onChange={(event) => setBankEditor({ ...bankEditor, [field]: event.target.value || null })} /></label>)}
            </FormGrid>
            <button disabled={savingBank} onClick={() => void saveBankDetails()}>Salvar dados para pagamento</button>
            <button disabled={savingBank} onClick={() => setBankEditor(null)}>Cancelar</button>
          </div> : null}
        </div>

        <div className="charges-columns work-anchor" id="charge-notes" ref={operationsRef} tabIndex={-1}>
          <div className="charges-column">
            <h3>Selecione as notas da cobranca</h3>
            {eligible.length > 0 ? <div className="row-actions">
              <label><input type="checkbox" disabled={Boolean(detail) || loadingPeriod} checked={availableNoteIds.length > 0 && selectedNoteCount === availableNoteIds.length} onChange={(event) => setSelectedNoteIds(event.target.checked ? new Set(availableNoteIds) : new Set())} /> Selecionar todos</label>
              <span>{selectedNoteCount} de {availableNoteIds.length} nota(s) selecionada(s)</span>
            </div> : null}
            {eligible.length > 0 ? (
              <label className="charge-note-search">
                Buscar nota
                <input type="search" value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} placeholder="Número da nota, cliente ou empresa" />
              </label>
            ) : null}
            {eligible.length ? (
              <div className="charge-legend" aria-label="Legenda das cores por empresa">
                <span><i style={{ background: "#2a8f5a" }} />Grão & Grão</span>
                <span><i style={{ background: "#9b6b3c" }} />Villa Coffee</span>
                <span><i style={{ background: "#476f9f" }} />Terceiros</span>
              </div>
            ) : null}
            {eligible.length ? (
              <div className="table">
                <div className="table-head charge-operation-grid"><span>Nota</span><span>Empresa</span><span>Operacao</span><span>Valor</span><span>Status</span><span>Acoes</span></div>
                {visibleEligible.length === 0 ? <p className="muted">Nenhuma nota encontrada com "{noteSearch.trim()}".</p> : null}
                {visibleEligible.map((op) => {
                  const companyLabel = legalEntityLabel(op.ownLegalEntityId);
                  const issuerLabel = triangulatedIssuerLabel(op);
                  const companyContextLabel = issuerLabel ?? companyLabel;
                  return (
                    <div key={op.id} className={`table-row charge-operation-grid ${chargeCompanyClass(companyLabel, Boolean(issuerLabel))}`}>
                      <span><label><input type="checkbox" disabled={Boolean(detail) || loadingPeriod} checked={selectedNoteIds.has(op.fiscalDocumentId)} onChange={() => toggleNote(op.fiscalDocumentId)} aria-label={`Selecionar ${operationNoteLabel(op)}`} /> <strong>{operationNoteLabel(op)}</strong></label><small>{formatDateOnlyBr(op.operationDate)}</small>{leftoverOperationIds.has(op.id) ? <small className="charge-leftover-tag" title="Nota com data de um período já cobrado, emitida depois de fechar a cobrança anterior">Ficou da cobrança anterior</small> : null}{leftoverOperationIds.has(op.id) && !detail ? <span className="charge-leftover-actions"><button type="button" disabled={loadingPeriod} title="Não cobrar esta nota: ela fica com valor R$ 0,00 e não volta nas próximas cobranças" onClick={() => void ignoreLeftoverOperation(op)}>Ignorar</button><button type="button" className="danger-action" disabled={loadingPeriod} title="Excluir a nota do sistema" onClick={() => void deleteLeftoverNote(op)}>Excluir nota</button></span> : null}</span>
                      <span><strong>{counterpartyLabel(op)}</strong><small>{companyContextLabel}</small></span>
                      <span><strong>{formatOperationScope(op.operationScope)}</strong><small>{chargeQuantityLabel(op.quantitySacks, op.appliedRateValueCents, op.serviceAmountCents)}</small></span>
                      <span><strong>{formatCurrencyFromCents(op.serviceAmountCents)}</strong><small>{operationValueByNote(op)}</small></span>
                      <span>{formatStatusLabel(op.billingStatus)}</span>
                      <span className="row-actions"><button className="charge-receive-button" onClick={() => void settleSingleOperation(op)}>Receber NF</button></span>
                    </div>
                  );
                })}
                {!detail ? selectedFreightDaes.map((row) => (
                  <div key={`dae-${row.key}`} className="table-row charge-operation-grid charge-row--adjustment">
                    <span><strong>{row.title}</strong><small>Referente à NF {row.documentNumber}</small></span>
                    <span>DAE</span>
                    <span>{row.reference ? `Referência ${row.reference}` : row.fallback}</span>
                    <span><strong>+ {formatCurrencyFromCents(row.amountCents)}</strong></span>
                    <span>Automático</span>
                    <span>Entra na cobrança</span>
                  </div>
                )) : null}
              </div>
            ) : (
              <EmptyState
                title={searchedOperations ? "Nenhuma operacao elegivel" : "Nenhuma operacao carregada"}
                description={searchedOperations ? "Nao ha notas sem pendencias disponiveis para cobrar nesse periodo. Confira cliente, tarifa e contrato exigido em Notas e operacoes." : "Clique em 'Buscar operacoes' para listar as operacoes elegiveis do cliente/corretor no periodo."}
              />
            )}
            {searchedOperations && diagnosticOperations.length > 0 ? (
              <div className="charge-diagnostics">
                <h4>Operacoes encontradas fora da cobranca atual</h4>
                <p className="muted">Notas em cobrancas abertas entram no total a receber do cliente/corretor. Notas pagas ou canceladas aparecem apenas como referencia do periodo.</p>
                <div className="table charge-diagnostic-table">
                  <div className="table-head charge-diagnostic-grid"><span>Nota</span><span>Empresa</span><span>Operacao</span><span>Valor</span><span>Status e motivo</span></div>
                  {diagnosticOperations.map((op) => {
                    const companyLabel = legalEntityLabel(op.ownLegalEntityId);
                    const issuerLabel = triangulatedIssuerLabel(op);
                    const companyContextLabel = issuerLabel ?? companyLabel;
                    return (
                      <div key={op.id} className={`table-row charge-diagnostic-grid ${chargeCompanyClass(companyLabel, Boolean(issuerLabel))}`}>
                        <span><strong>{operationNoteLabel(op)}</strong><small>{formatDateOnlyBr(op.operationDate)}</small></span>
                        <span><strong>{counterpartyLabel(op)}</strong><small>{companyContextLabel}</small></span>
                        <span><strong>{formatOperationScope(op.operationScope)}</strong><small>{chargeQuantityLabel(op.quantitySacks, op.appliedRateValueCents, op.serviceAmountCents)}</small></span>
                        <span>
                          <strong>{formatCurrencyFromCents(op.serviceAmountCents)}</strong>
                          <small>{op.serviceAmountCents <= 0 ? "Nao entra no total ate ter regra" : isOperationInOpenCharge(op) ? openChargeLabel(op) : operationValueByNote(op)}</small>
                        </span>
                        <span><strong>{operationBillingReason(op)}</strong><small>{formatCombinedStatusLabel(op.status, op.billingStatus)}</small></span>
                      </div>
                    );
                  })}
                  {!detail && advanceCents > 0 ? (
                    <div className="table-row charge-operation-grid charge-row--adjustment">
                      <span><strong>Adiantamento</strong><small>{reasonFor("advance") || "Motivo nao informado"}</small></span>
                      <span>AJUSTE</span><span>Abatimento</span>
                      <span>- {formatCurrencyFromCents(advanceCents)}</span>
                      <span>Previa</span><span>Reduz o valor final</span>
                    </div>
                  ) : null}
                  {!detail && discountCents > 0 ? (
                    <div className="table-row charge-operation-grid charge-row--adjustment">
                      <span><strong>Desconto</strong><small>{reasonFor("discount") || "Motivo nao informado"}</small></span>
                      <span>AJUSTE</span><span>Desconto</span>
                      <span>- {formatCurrencyFromCents(discountCents)}</span>
                      <span>Previa</span><span>Reduz o valor final</span>
                    </div>
                  ) : null}
                  {!detail && surchargeCents > 0 ? (
                    <div className="table-row charge-operation-grid charge-row--adjustment">
                      <span><strong>Acrescimo</strong><small>{reasonFor("surcharge") || "Motivo nao informado"}</small></span>
                      <span>AJUSTE</span><span>Acrescimo</span>
                      <span>+ {formatCurrencyFromCents(surchargeCents)}</span>
                      <span>Previa</span><span>Aumenta o valor final</span>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="charges-column">
            <h3>Ajustes e valores</h3>
            {(clientCredits.length > 0 || clientSurcharges.length > 0) ? (
              <p className="muted">Vieram da conta-corrente deste cliente/corretor e já entram na prévia.</p>
            ) : null}
            <section className="charge-panel">
            <h4 className="charge-panel__title">Ajustes</h4>
            <div className="kv-list">
              <div><dt>Adiantamento (R$)</dt><dd><input value={advanceInput} onChange={(event) => setAdvanceInput(event.target.value)} onBlur={() => formatMoneyState(advanceInput, setAdvanceInput)} placeholder="R$ 0,00" /></dd></div>
              {advanceCents > 0 && ledgerCreditCents > 0 ? <p className="muted charge-ledger-origin" title={clientCredits.map((entry) => `${formatDateOnlyBr(entry.entryDate)} ${entry.notes || entry.description} ${formatCurrencyFromCents(entry.availableAmountCents ?? 0)}`).join(" · ")}>Da conta-corrente: {clientCredits.length} lançamento(s), {formatCurrencyFromCents(ledgerCreditCents)}</p> : null}
              {advanceNeedsReason ? <div className="charge-adjustment-reason"><dt>Observação do adiantamento</dt><dd><input value={adjustmentReasons.advance} onChange={(event) => setReason("advance", event.target.value)} placeholder="Sai no PDF ao lado do adiantamento" aria-label="Observação do adiantamento" /></dd></div> : null}
              <div><dt>Descontos (R$)</dt><dd><input value={discountInput} onChange={(event) => setDiscountInput(event.target.value)} onBlur={() => formatMoneyState(discountInput, setDiscountInput)} placeholder="R$ 0,00" /></dd></div>
              {discountCents > 0 ? <div className="charge-adjustment-reason"><dt>Observação do desconto</dt><dd><input value={adjustmentReasons.discount} onChange={(event) => setReason("discount", event.target.value)} placeholder="Ex.: pago ao advogado" aria-label="Observação do desconto" /></dd></div> : null}
              <div><dt>Acrescimos (R$)</dt><dd><input value={surchargeInput} onChange={(event) => setSurchargeInput(event.target.value)} onBlur={() => formatMoneyState(surchargeInput, setSurchargeInput)} placeholder="R$ 0,00" /></dd></div>
              {surchargeCents > 0 && ledgerSurchargeCents > 0 ? <p className="muted charge-ledger-origin" title={clientSurcharges.map((entry) => `${formatDateOnlyBr(entry.entryDate)} ${entry.notes || entry.description} ${formatCurrencyFromCents(entry.availableAmountCents ?? 0)}`).join(" · ")}>Da conta-corrente: {clientSurcharges.length} lançamento(s), {formatCurrencyFromCents(ledgerSurchargeCents)}</p> : null}
              {surchargeNeedsReason ? <div className="charge-adjustment-reason"><dt>Observação do acréscimo</dt><dd><input value={adjustmentReasons.surcharge} onChange={(event) => setReason("surcharge", event.target.value)} placeholder="Ex.: salário Gustavo" aria-label="Observação do acréscimo" /></dd></div> : null}
            </div>
            </section>
            {!detail ? <>
            <section className="charge-panel">
            <h4 className="charge-panel__title">CT-e por saca</h4>
            <div className="charge-cte-card">
              <div>
                <strong>CT-e por saca</strong>
                <small>Marque as notas com CT-e. As sacas sao somadas automaticamente; Vassuler vem selecionada nas novas cobrancas.</small>
              </div>
              <label>
                <span>Total de sacas com CT-e</span>
                <input value={cteQuantity} readOnly aria-label="Total de sacas com CT-e" />
              </label>
              <label>
                <span>Valor por saca</span>
                <input value={cteUnitValueInput} onChange={(event) => setCteUnitValueInput(event.target.value)} onBlur={() => formatMoneyState(cteUnitValueInput, setCteUnitValueInput)} placeholder="R$ 1,50" />
              </label>
              <div className="charge-cte-total">
                <span>Total de CT-e</span>
                <strong>{formatCurrencyFromCents(cteTotalCents)}</strong>
              </div>
            </div>
            <div style={{ display: "grid", gap: "6px", maxHeight: "240px", overflowY: "auto", marginTop: "8px" }}>
              {cteNotes.map((note) => (
                <label key={note.id} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <input type="checkbox" checked={isCteNoteSelected(note)} onChange={(event) => setCteNoteSelection((previous) => ({ ...previous, [note.id]: event.target.checked }))} />
                  <span>NF {note.number} - {note.company} - {decimalTextBr(note.sacks)} sacas</span>
                </label>
              ))}
              {cteNotes.length === 0 ? <small>Nenhuma nota selecionada.</small> : null}
              {cteAlreadyApplied ? <small>Esta cobranca ja possui ajuste de CT-e (cobranca antiga).</small> : null}
            </div>
            </section>
            </> : null}
            <div className="toolbar">
              <button onClick={() => void applyAdjustments()}>Aplicar ajustes</button>
            </div>
            <section className="charge-panel charge-panel--total work-anchor" id="charge-review-total" tabIndex={-1}>
            <h4 className="charge-panel__title">Total e documentos</h4>
            <div className="charges-final-card">
              <span>Valor final a cobrar</span>
              <strong aria-live="polite">{loadingPeriod ? "Calculando..." : formatCurrencyFromCents(visibleFinalCents)}</strong>
              {!loadingPeriod && visibleFinalCents < 0 ? <small>Saldo a favor do cliente: ao emitir, vira crédito na conta-corrente e desconta na próxima cobrança.</small> : null}
              {!detail && clientPeriodOperations.length > 0 && hasPendingAdjustments ? <small>Notas lancadas no periodo e acrescimos - descontos - adiantamentos.</small> : null}
              {!detail && clientPeriodOperations.length > 0 && !hasPendingAdjustments ? <small>Soma das notas lancadas no periodo, incluindo rascunhos.</small> : null}
              {!detail ? <small>Somente notas selecionadas, com os ajustes informados.</small> : null}
              {detail && hasPendingAdjustments ? <small>Apos ajustes digitados: {formatCurrencyFromCents(previewFinalCents)}</small> : null}
              {!detail ? (
                <>
                  <div className="inline-actions">
                    <button onClick={() => void generateInternalPreview("pdf")} disabled={Boolean(previewDisabledReason) || Boolean(generatingPreview)}>{generatingPreview === "pdf" ? "Gerando PDF..." : "Previa interna PDF"}</button>
                    <button onClick={() => void generateInternalPreview("image")} disabled={Boolean(previewDisabledReason) || Boolean(generatingPreview)}>{generatingPreview === "image" ? "Gerando imagem..." : "Previa interna imagem"}</button>
                  </div>
                  {previewDisabledReason ? <small className="charge-disabled-reason">Previas indisponiveis: {previewDisabledReason}</small> : <small>Prévia = PDF de controle interno: notas do período, notas já pagas, sacas e lançamentos do cliente. Não cria cobrança.</small>}
                  {generatingPreview ? <small role="status">Preparando o arquivo. A janela para escolher onde salvar aparecera em seguida.</small> : null}
                  <span className="disabled-action-tip" tabIndex={draftDisabledReason ? 0 : -1}>
                    <button className="primary" onClick={() => void createDraft()} disabled={Boolean(draftDisabledReason)}>Preparar cobranca definitiva</button>
                    {draftDisabledReason ? <span className="disabled-action-tip__card" role="tooltip">{draftDisabledReason}</span> : null}
                  </span>
                </>
              ) : ["DRAFT", "PENDING_REVIEW"].includes(detail.charge.status) ? (
                <button className="primary" onClick={() => void issue()}>Gerar cobranca</button>
              ) : (
                <div className="inline-actions">
                  <button onClick={() => void openDocument("pdf")}>Salvar PDF</button>
                  <button onClick={() => void openDocument("image")}>Salvar imagem</button>
                </div>
              )}
              {detail ? <button type="button" className="charge-partner-open" onClick={() => void exportCteSheet("xlsx")} title="Planilha PHT: so as notas do CT-e, no padrao do site">Planilha PHT (CT-e)</button> : null}
              {detail ? <button type="button" className="charge-partner-open" onClick={() => void exportCteSheet("pdf")} title="PDF PHT: notas do CT-e para enviar ao cliente">PDF PHT (CT-e)</button> : null}
              {detail?.cteSheet ? (() => {
                const sheet = detail.cteSheet;
                const amount = formatCurrencyFromCents(sheet.amountCents);
                if (detail.charge.id !== sheet.sourceChargeId) {
                  return <><small className="charge-cte-receivable">Cobrança da planilha PHT (CT-e): {decimalTextBr(sheet.sacks)} sacas x {formatCurrencyFromCents(sheet.unitValueCents)} = {amount}.</small><button type="button" className="charge-partner-open" onClick={() => void openChargeById(sheet.sourceChargeId)}>Abrir cobrança de origem</button></>;
                }
                if (sheet.receivableChargeId) {
                  const situation = sheet.receivableStatus === "PAID" ? "paga" : `${formatCurrencyFromCents(sheet.receivableOpenAmountCents ?? 0)} em aberto`;
                  return <><small className="charge-cte-receivable">Cobrança PHT (CT-e) de {amount}: {situation}.</small><button type="button" className="charge-partner-open" onClick={() => void openChargeById(sheet.receivableChargeId!)}>Abrir cobrança PHT</button></>;
                }
                if (["DRAFT", "PENDING_REVIEW"].includes(detail.charge.status)) {
                  return <small className="charge-cte-receivable">Ao gerar esta cobrança, a planilha PHT (CT-e) de {amount} vira uma cobrança separada, em aberto.</small>;
                }
                if (["CANCELLED", "REPLACED"].includes(detail.charge.status)) return null;
                return <button type="button" className="charge-partner-open" onClick={() => void generateCteReceivable()} title="Cria a cobrança da planilha PHT (CT-e), em aberto, para dar baixa quando pagarem">Gerar cobrança PHT ({amount})</button>;
              })() : null}
              {detail ? <button type="button" className="charge-partner-open" onClick={() => setPartnerVersionOpen(true)} title="PDF ou planilha com os preços do parceiro, sem mudar esta cobrança">Versão para o parceiro</button> : null}
              {detail && partnerVersionOpen ? <ChargePartnerVersionModal detail={detail} registeredClientName={partners.find((item) => item.id === detail.charge.clientPartnerId)?.displayName ?? ""} onClose={() => setPartnerVersionOpen(false)} /> : null}
            </div>
            </section>
          </div>
        </div>
      </AdminBlock>
      )}

      {chargesTab === "resumo" && (
        <AdminBlock title="Resumo do periodo por cliente/corretor">
          <FormGrid>
            <DateInput label="Inicio do periodo" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
            <DateInput label="Fim do periodo" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
          </FormGrid>
        <p className="muted">Sacas e valor de servico por cliente/corretor, separado entre vendas internas e externas. Clientes sem movimento no periodo aparecem zerados.</p>
        <Input
          label="Pesquisar cliente/corretor"
          value={partnerSummarySearch}
          placeholder="Digite o nome do cliente ou corretor"
          onChange={(event) => setPartnerSummarySearch(event.target.value)}
        />
        <label className="inline-check"><input type="checkbox" checked={includeAlreadyBilled} onChange={(event) => setIncludeAlreadyBilled(event.target.checked)} /> Incluir operacoes ja cobradas</label>
        <label className="inline-check"><input type="checkbox" checked={showEmptyPartners} onChange={(event) => setShowEmptyPartners(event.target.checked)} /> Mostrar clientes sem movimento</label>
        <div className="table">
          <div className="table-head partner-summary-grid"><span>Cliente/corretor</span><span>Sacas internas</span><span>Sacas externas</span><span>Valor interno</span><span>Valor externo</span><span>Total</span><span>Acoes</span></div>
          {visiblePartnerSummary.map((row) => (
            <div key={row.partnerId} className="table-row partner-summary-grid">
              <span>{row.partnerDisplayName}</span>
              <span>{formatSackAmount(row.internalSacks)}</span>
              <span>{formatSackAmount(row.externalSacks)}</span>
              <span>{formatCurrencyFromCents(row.internalAmountCents)}</span>
              <span>{formatCurrencyFromCents(row.externalAmountCents)}</span>
              <span>{formatCurrencyFromCents(row.totalAmountCents)}</span>
              <span>
                <span className="disabled-action-tip" tabIndex={summaryDraftBlockedReason(row) ? 0 : -1}>
                  <button className="charge-row-action" title="Gerar relatorio PDF" disabled={Boolean(summaryDraftBlockedReason(row)) || exportingPartnerId !== null} onClick={() => void exportReportForPartner(row)}>{exportingPartnerId === row.partnerId ? "Gerando..." : "PDF"}</button>
                  {summaryDraftBlockedReason(row) ? <span className="disabled-action-tip__card" role="tooltip">{summaryDraftBlockedReason(row)}</span> : null}
                </span>
              </span>
            </div>
          ))}
          {!partnerSummaryLoaded ? <p className="muted" role="status">Carregando clientes…</p> : visiblePartnerSummary.length === 0 ? <EmptyState title="Nenhum cliente encontrado" description="Tente pesquisar por outro nome." /> : null}
        </div>
      </AdminBlock>
      )}

      {chargesTab === "gerar" && detail ? <div ref={detailRef}><AdminBlock title={visibleChargeLabel(detail.charge)}>
        <div className="cards">
          <article><span>Subtotal</span><strong>{formatCurrencyFromCents(detail.charge.subtotalServicesCents)}</strong></article>
          <article><span>Ajustes +</span><strong>{formatCurrencyFromCents(detail.charge.additionsCents)}</strong></article>
          <article><span>Ajustes -</span><strong>{formatCurrencyFromCents(detail.charge.deductionsCents)}</strong></article>
          <article><span>Sacas cobradas</span><strong>{decimalTextBr(detailSacks)}</strong></article>
          <article><span>Total</span><strong>{formatCurrencyFromCents(detail.charge.finalAmountCents)}</strong></article>
          <article><span>Aberto</span><strong>{formatCurrencyFromCents(detail.charge.openAmountCents)}</strong></article>
        </div>
        <div className="row-actions charge-payment-selection">
          <label><input
            type="checkbox"
            disabled={detail.charge.openAmountCents <= 0}
            checked={detail.operations.length > 0 && selectedPaymentOperationIds.size === detail.operations.length}
            onChange={(event) => setSelectedPaymentOperationIds(event.target.checked ? new Set(detail.operations.map((operation) => operation.id)) : new Set())}
          /> Selecionar todas as notas</label>
          <span>{selectedPaymentOperationIds.size} de {detail.operations.length} nota(s) e {selectedPaymentAdjustmentIds.size} de {payableAdjustments.length} acrescimo(s) selecionado(s)</span>
        </div>
        <div className="table">
          <div className="table-head charge-detail-operation-grid"><span>Nota fiscal</span><span>Empresa</span><span>Data</span><span>Produto</span><span>Sacas</span><span>Servico</span><span>Situação</span></div>
          {detail.operations.map((operation) => {
            const companyLabel = operation.ownLegalEntityNameSnapshot ?? "Empresa nao registrada";
            const noteCompanyLabel = chargeDetailCompanyLabel(operation);
            return (
              <div key={operation.id} className={`table-row charge-detail-operation-grid ${chargeCompanyClass(operation.issuerNameSnapshot || operation.ownLegalEntityNameSnapshot)}`}>
                <span><label><input
                  type="checkbox"
                  disabled={detail.charge.openAmountCents <= 0}
                  checked={selectedPaymentOperationIds.has(operation.id)}
                  onChange={() => setSelectedPaymentOperationIds((current) => {
                    const next = new Set(current);
                    if (next.has(operation.id)) next.delete(operation.id); else next.add(operation.id);
                    return next;
                  })}
                  aria-label={`Selecionar NF ${operation.fiscalDocumentNumberSnapshot ?? "-"} para pagamento`}
                /> {operation.fiscalDocumentNumberSnapshot ? `NF ${operation.fiscalDocumentNumberSnapshot}` : "NF -"}</label></span>
                <span><strong>{noteCompanyLabel}</strong><small>{companyLabel}</small></span>
                <span>{formatDateOnlyBr(operation.operationDateSnapshot)}</span>
                <span>{operation.productNameSnapshot ?? "-"}</span>
                <span>{isPackagingChargeLine({ quantitySacks: operation.quantitySacksDecimalSnapshot, amountCents: operation.serviceAmountCentsSnapshot, rateCents: operation.serviceRateCentsSnapshot })
                  ? <><strong>{packagingUnits(operation.serviceAmountCentsSnapshot, operation.serviceRateCentsSnapshot)} un</strong><small>{formatCurrencyFromCents(operation.serviceRateCentsSnapshot)}/un · big bag</small></>
                  : <><strong>{decimalTextBr(operation.quantitySacksDecimalSnapshot)}</strong><small>{formatCurrencyFromCents(operation.serviceRateCentsSnapshot)}/saca</small></>}</span>
                <span>{formatCurrencyFromCents(operation.serviceAmountCentsSnapshot)} x NF {operation.fiscalDocumentNumberSnapshot ?? "-"}</span>
                <span>{detail.charge.finalAmountCents < 0 ? `Saldo a favor do cliente: ${formatCurrencyFromCents(-detail.charge.finalAmountCents)} (vira crédito na próxima cobrança)` : detail.charge.status === "PAID" ? "Paga" : detail.charge.paidAmountCents > 0 ? "Pagamento parcial" : "Em aberto"}</span>
              </div>
            );
          })}
        </div>
        {detail.adjustments.length > 0 ? (
          <div className="charge-adjustments-detail">
            <h4>Valores adicionais e descontos</h4>
            {payableAdjustments.length > 0 && detail.charge.openAmountCents > 0 ? <p className="muted">Marque o acrescimo abaixo para inclui-lo na baixa. Ele pode ser recebido sozinho ou junto com as notas.</p> : null}
            <div className="table">
              <div className="table-head charge-adjustment-detail-grid"><span>Descricao</span><span>Detalhe</span><span>Tipo</span><span>Valor</span></div>
              {detail.adjustments.map((adjustment) => (
                <div key={adjustment.id} className="table-row charge-adjustment-detail-grid">
                  <span><label>{adjustment.effect === "INCREASE_RECEIVABLE" ? <input
                    type="checkbox"
                    disabled={detail.charge.openAmountCents <= 0}
                    checked={selectedPaymentAdjustmentIds.has(adjustment.id)}
                    onChange={() => setSelectedPaymentAdjustmentIds((current) => {
                      const next = new Set(current);
                      if (next.has(adjustment.id)) next.delete(adjustment.id); else next.add(adjustment.id);
                      return next;
                    })}
                    aria-label={`Selecionar acrescimo ${adjustment.description} para pagamento`}
                  /> : null} <strong>{adjustment.description}</strong></label></span>
                  <span>{adjustment.reason ?? "-"}</span>
                  <span>{adjustment.effect === "INCREASE_RECEIVABLE" ? "Acrescimo" : "Desconto"}</span>
                  <span>{adjustment.effect === "INCREASE_RECEIVABLE" ? "+" : "-"} {formatCurrencyFromCents(adjustment.amountCents)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        {detail.payments.some((allocation) => !allocation.cancelledAt) ? (
          <div className="charge-payment-history">
            <h4>Pagamentos e recibos</h4>
            <div className="table">
              <div className="table-head payment-receipt-grid"><span>Data</span><span>Valor nesta cobranca</span><span>Valor recebido</span><span>Recibo</span></div>
              {Array.from(new Set(detail.payments.filter((allocation) => !allocation.cancelledAt).map((allocation) => allocation.clientPaymentId))).map((paymentId) => {
                const receipt = chargeReceipts.find((item) => item.id === paymentId);
                const allocatedCents = detail.payments
                  .filter((allocation) => allocation.clientPaymentId === paymentId && !allocation.cancelledAt)
                  .reduce((total, allocation) => total + allocation.amountCents, 0);
                return (
                  <div key={paymentId} className="table-row payment-receipt-grid">
                    <span>{receipt ? formatDateOnlyBr(receipt.paymentDate) : "-"}</span>
                    <span>{formatCurrencyFromCents(allocatedCents)}</span>
                    <span>{receipt ? formatCurrencyFromCents(receipt.amountCents) : "-"}</span>
                    <span className="row-actions">
                      <button disabled={!receipt?.receiptPdfFilePath} onClick={() => receipt && void window.operationsCafe.openClientPaymentReceipt({ paymentId: receipt.id, kind: "pdf" })}>Salvar PDF</button>
                      <button disabled={!receipt?.receiptImageFilePath} onClick={() => receipt && void window.operationsCafe.openClientPaymentReceipt({ paymentId: receipt.id, kind: "image" })}>Salvar imagem</button>
                      <button className="danger" onClick={() => void reversePayment(paymentId)}>Estornar baixa</button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
        <div className="toolbar">
          <button disabled={(selectedPaymentOperationIds.size === 0 && selectedPaymentAdjustmentIds.size === 0) || detail.charge.openAmountCents <= 0} onClick={() => void registerPayment()}>Registrar pagamento dos itens selecionados</button>
          {lastReceipt ? <><button onClick={() => void window.operationsCafe.openClientPaymentReceipt({ paymentId: lastReceipt.id, kind: "pdf" })}>Salvar recibo PDF</button><button onClick={() => void window.operationsCafe.openClientPaymentReceipt({ paymentId: lastReceipt.id, kind: "image" })}>Salvar recibo em imagem</button></> : null}
        </div>
      </AdminBlock></div> : null}

      {chargesTab === "historico" && (
      <div ref={historyRef} className="charge-history"><AdminBlock title="Histórico de cobranças">
        <FilterBar activeCount={historyFilterCount} onClear={clearHistoryFilters}>
          {historyChargeId && <button type="button" onClick={() => setHistoryChargeId("")}>Mostrar todas as cobranças</button>}
          <button type="button" className={`charge-open-only${historyStatus === "open" ? " is-active" : ""}`} aria-pressed={historyStatus === "open"} onClick={() => setHistoryStatus(historyStatus === "open" ? "all" : "open")}>Só em aberto</button>
          <Input label="Pesquisar" type="search" value={historySearch} placeholder="Cliente, número ou referência" onChange={(event) => setHistorySearch(event.target.value)} />
          <Select label="Situação" value={historyStatus} onChange={(event) => setHistoryStatus(event.target.value)}>
            <option value="all">Todas</option>
            <option value="open">Em aberto</option>
            <option value="PAID">Pagas</option>
            <option value="PARTIALLY_PAID">Parcialmente pagas</option>
            <option value="OVERDUE">Vencidas</option>
            <option value="DRAFT">Rascunhos</option>
            <option value="CANCELLED">Canceladas</option>
          </Select>
          <Select label="Empresa" value={historyLegalEntityId} onChange={(event) => setHistoryLegalEntityId(event.target.value)}>
            <option value="all">Todas as empresas</option>
            {legalEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.tradeName}</option>)}
          </Select>
          <Input label="Mês do período" type="month" value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)} />
        </FilterBar>
        <div className="charge-control-print-panel">
          <div>
            <h3>Controle para impressão</h3>
            <p className="muted">O arquivo inclui somente cobranças com saldo em aberto dentro do período escolhido.</p>
          </div>
          <FormGrid>
            <DateInput label="Período inicial" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
            <DateInput label="Período final" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
            <label className="checkbox"><input type="checkbox" checked={controlIncludeAllOpen} onChange={(event) => setControlIncludeAllOpen(event.target.checked)} /> Incluir também cobranças em aberto fora do período</label>
          </FormGrid>
          <div className="toolbar charge-control-export">
            <button className="primary" disabled={printableCharges.length === 0 || printingChargeControl || exportingChargeControl} onClick={() => void printChargeControl()}>
              {printingChargeControl ? "Abrindo impressão..." : "Imprimir controle"}
            </button>
            <button disabled={printableCharges.length === 0 || exportingChargeControl || printingChargeControl} onClick={() => void exportChargeControl()}>
              {exportingChargeControl ? "Gerando planilha..." : "Exportar Excel"}
            </button>
            <span className="muted">{printableCharges.length} cobrança(s) incluída(s).</span>
          </div>
        </div>
        <div className="table charge-history-table" aria-busy={historyLoadState === "loading"}>
          <div className="table-head charge-grid"><span>Criada em</span><span>Cliente/corretor</span><span>Período</span><span>Total</span><span>Pago</span><span>Aberto</span><span>Situação</span><span>Ações</span></div>
          {visibleHistoryCharges.map((charge) => {
            const deleteBlockedReason = deleteChargeBlockedReason(charge);
            return (
              <div key={charge.id} className="table-row charge-grid">
                <span data-label="Criada em">{shortDateTime(charge.createdAt)}</span>
                <span className="charge-history-customer" data-label="Cliente/corretor">{partners.find((item) => item.id === charge.clientPartnerId)?.displayName ?? charge.clientPartnerId}</span>
                <span data-label="Período">{formatDateOnlyBr(charge.periodStart)} a {formatDateOnlyBr(charge.periodEnd)}</span>
                <span data-label="Total">{formatCurrencyFromCents(charge.finalAmountCents)}</span>
                <span data-label="Pago">{formatCurrencyFromCents(charge.paidAmountCents)}</span>
                <span data-label="Aberto">{formatCurrencyFromCents(charge.openAmountCents)}</span>
                <span data-label="Situação">{charge.finalAmountCents < 0 ? "Saldo a favor do cliente" : formatStatusLabel(charge.status)}{isLikelyDuplicateCharge(charge, filteredHistoryCharges) ? <small className="charge-dup-tag">Possível duplicada</small> : null}</span>
                <span className="row-actions">
                  <span className="charge-row-main">
                    <button onClick={() => void openCharge(charge)}>Abrir</button>
                    {canSettleCharge(charge) && charge.finalAmountCents > 0 ? <button className="charge-settle-button" onClick={() => setSettleCharge(charge)}>Dar baixa</button> : null}
                  </span>
                  <span className="disabled-action-tip" tabIndex={deleteBlockedReason ? 0 : -1}>
                    <button className="danger-action" disabled={Boolean(deleteBlockedReason)} onClick={() => void deleteCharge(charge)}>Excluir</button>
                    {deleteBlockedReason ? <span className="disabled-action-tip__card" role="tooltip">{deleteBlockedReason}</span> : null}
                  </span>
                </span>
              </div>
            );
          })}
          {historyLoadState === "loading" ? <LoadingState label="Carregando histórico de cobranças..." /> : null}
          {historyLoadState === "error" ? <p className="charge-history-message" role="alert">Não foi possível carregar todos os dados das cobranças.</p> : null}
          {historyLoadState === "ready" && filteredHistoryCharges.length === 0 ? <p className="charge-history-message">Nenhuma cobrança encontrada com os filtros selecionados.</p> : null}
        </div>
        {filteredHistoryCharges.length > HISTORY_PAGE_SIZE ? (
          <div className="charge-history-more">
            <span>Exibindo {visibleHistoryCharges.length} de {filteredHistoryCharges.length} cobranças</span>
            {hiddenHistoryCharges > 0 ? <button onClick={() => setHistoryVisibleCount((current) => current + HISTORY_PAGE_SIZE)}>Mostrar mais ({Math.min(HISTORY_PAGE_SIZE, hiddenHistoryCharges)})</button> : null}
            {historyVisibleCount > HISTORY_PAGE_SIZE ? <button onClick={() => setHistoryVisibleCount(HISTORY_PAGE_SIZE)}>Mostrar menos</button> : null}
          </div>
        ) : null}
      </AdminBlock>
      </div>
      )}
      {settleCharge ? (
        <ChargeSettlementModal
          charge={settleCharge}
          clientName={partners.find((item) => item.id === settleCharge.clientPartnerId)?.displayName ?? "Cliente"}
          onClose={() => setSettleCharge(null)}
          onSettled={async (result) => {
            setCharges((current) => current.map((item) => item.id === result.detail.charge.id ? result.detail.charge : item));
            if (detail?.charge.id === result.detail.charge.id) setDetail(result.detail);
            if (result.receipt) setLastReceipt(result.receipt);
            setMessage(`Pagamento de ${formatCurrencyFromCents(result.amountCents)} registrado${result.discountCents > 0 ? ` com desconto de ${formatCurrencyFromCents(result.discountCents)}` : ""}.${result.receipt ? " O recibo em PDF e imagem esta pronto." : ""}`);
            await load().catch(() => undefined);
          }}
        />
      ) : null}
      <Feedback message={message} />
    </section>
  );
}

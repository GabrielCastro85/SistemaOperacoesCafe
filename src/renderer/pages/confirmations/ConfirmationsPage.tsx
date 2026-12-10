import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LinkedDiscountLetters } from "../discountLetters/LinkedDiscountLetters";
import type { BootstrapData, BusinessPartner, BusinessPartnerLegalEntity, DealClauseTemplate, DealConfirmation, DealConfirmationDetail, DealConfirmationSummary, DealConfirmationTemplate, FiscalDocument, Product } from "../../../shared/types/domain";
import { formatCurrencyFromCents, formatDateBr, formatSacks, onlyDigits } from "../../../shared/utils/format";
import { sumDecimalTexts } from "../../../shared/utils/decimal";
import { formatStatusLabel } from "../../../shared/utils/statusLabels";
import { fiscalDocumentCounterpartyNameFromSnapshot, resolveFiscalDocumentCounterpartyLegalEntityId } from "../../../shared/utils/fiscalDocumentLabels";
import { inferConfirmationDealDirection, type ConfirmationDealDirection, type ConfirmationDealDirectionChoice } from "../../../shared/utils/dealDirection";
import { DateInput, EmptyState, FilterBar, HandshakeIcon, PageHeader, StatusBadge, Stepper, Textarea } from "../../design-system";
import { SelectField, TextField } from "../../components/forms/LegacyFields";
import { PartnerQuickSearch } from "../../components/forms/PartnerQuickSearch";
import { LegalEntityQuickSearch } from "../../components/forms/LegalEntityQuickSearch";
import { AdminBlock, FormGrid } from "../../components/layout/SectionPrimitives";
import { Feedback } from "../../components/feedback/Feedback";
import { requestDecision, requestTextInput } from "../../utils/dialogs";
import { ConfirmationPartyCard } from "./components/ConfirmationPartyCard";
import { ConfirmationItemsTable } from "./components/ConfirmationItemsTable";
import { resolveDealLocation, type DealLocationRole } from "../../../shared/utils/dealLocations";
import { ReceivedContractsPanel } from "./components/ReceivedContractsPanel";
import { useAutoScroll } from "../../hooks/useAutoScroll";
import { useCentralDataRefresh } from "../../hooks/useCentralDataRefresh";

interface SourceDocumentRow {
  document: FiscalDocument;
  sacks: string;
  // Produtos dos itens da nota (ex.: Cafe Arabica, Cafe Conilon).
  productNames: string[];
}

const MAX_NOTES_PER_CONFIRMATION = 6;
// Mesmo limite do PDF de uma pagina (dealConfirmationFiles: ate 6 itens negociados).
const MAX_MANUAL_ITEMS = 6;
const CONFIRMATIONS_PAGE_SIZE = 50;

function todayDate(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function firstDayOfCurrentMonth(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

type ConfirmationListOrder = "number-desc" | "number-asc" | "date-desc" | "date-asc";

const confirmationNumberCollator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

// Rotulos curtos na lista (o texto completo cabe no title): os longos invadiam a coluna do lado.
const SHORT_STATUS_LABELS: Record<string, string> = { SENT_FOR_SIGNATURE: "Enviada", WAITING_SIGNATURE: "Aguardando" };

function confirmationDisplayNumber(confirmation: DealConfirmation): string {
  return confirmation.confirmationNumber ?? confirmation.temporaryReference;
}

function compareConfirmations(left: DealConfirmation, right: DealConfirmation, order: ConfirmationListOrder): number {
  if (order === "date-desc" || order === "date-asc") {
    const dateComparison = left.confirmationDate.localeCompare(right.confirmationDate);
    if (dateComparison !== 0) return order === "date-asc" ? dateComparison : -dateComparison;
  }

  const numberComparison = confirmationNumberCollator.compare(confirmationDisplayNumber(left), confirmationDisplayNumber(right));
  if (numberComparison !== 0) return order === "number-asc" || order === "date-asc" ? numberComparison : -numberComparison;
  return right.createdAt.localeCompare(left.createdAt);
}

interface DealPartyTarget {
  businessPartnerId: string | null;
  partnerLegalEntityId: string | null;
  manualName: string | null;
  displayName: string;
}

function legalEntityDisplayName(entity: BusinessPartnerLegalEntity): string {
  return entity.legalName || entity.tradeName || "Empresa da NF";
}

function legalEntitySearchLabel(entity: BusinessPartnerLegalEntity): string {
  const mainName = legalEntityDisplayName(entity);
  const fantasyName = entity.tradeName && entity.tradeName !== mainName ? ` (${entity.tradeName})` : "";
  return `${mainName}${fantasyName} - ${entity.cnpj ?? "CNPJ nao informado"}`;
}

function fiscalDocumentHasCompanyCnpj(document: FiscalDocument, cnpj: string | null | undefined): boolean {
  const selectedCnpj = onlyDigits(cnpj ?? "");
  if (!selectedCnpj) return false;
  try {
    const snapshot = document.fiscalSnapshotJson ? JSON.parse(document.fiscalSnapshotJson) as Record<string, unknown> : null;
    const issuer = snapshot?.issuer && typeof snapshot.issuer === "object" ? snapshot.issuer as Record<string, unknown> : null;
    const recipient = snapshot?.recipient && typeof snapshot.recipient === "object" ? snapshot.recipient as Record<string, unknown> : null;
    const issuerCnpj = onlyDigits(String(issuer?.cnpjCpf ?? ""));
    const recipientCnpj = onlyDigits(String(recipient?.cnpjCpf ?? ""));
    return issuerCnpj === selectedCnpj || recipientCnpj === selectedCnpj;
  } catch {
    return false;
  }
}

export function ConfirmationsPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? data.legalEntities.find((item) => item.organizationId === organizationId)?.id ?? "";
  const [tab, setTab] = useState("Confirmacoes");
  const [confirmations, setConfirmations] = useState<DealConfirmation[]>([]);
  const [confirmationsLoaded, setConfirmationsLoaded] = useState(false);
  const [detail, setDetail] = useState<DealConfirmationDetail | null>(null);
  // Empresas com certificado A1: so' para elas aparece a escolha de assinar ao emitir.
  const [certifiedEntityIds, setCertifiedEntityIds] = useState<Set<string>>(new Set());
  const [signDigitally, setSignDigitally] = useState(true);
  useEffect(() => {
    let alive = true;
    window.operationsCafe.listLegalEntityCertificates()
      .then((rows) => { if (alive) setCertifiedEntityIds(new Set(rows.filter((row) => row.certificate).map((row) => row.legalEntityId))); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const [previewBase64, setPreviewBase64] = useState<string | null>(null);
  const [summary, setSummary] = useState<DealConfirmationSummary | null>(null);
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [partnerLegalEntities, setPartnerLegalEntities] = useState<BusinessPartnerLegalEntity[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [templates, setTemplates] = useState<DealConfirmationTemplate[]>([]);
  const [clauses, setClauses] = useState<DealClauseTemplate[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [markingSentForSignature, setMarkingSentForSignature] = useState(false);
  const [buyerId, setBuyerId] = useState("");
  const [manualDealDirection, setManualDealDirection] = useState<ConfirmationDealDirection>("SALE");
  const [manualCounterpartyLegalEntityId, setManualCounterpartyLegalEntityId] = useState("");
  // Fechamento sem nota: um ou mais produtos, cada um com sacas e preco proprios
  // (ex.: 2000 sc de arabica e 1000 sc de conilon). O PDF compacto aceita ate 6 itens.
  const [manualItems, setManualItems] = useState<Array<{ key: string; productId: string; quantity: string; price: string }>>(
    () => [{ key: crypto.randomUUID(), productId: "", quantity: "", price: "" }]
  );
  const [sourceDealDirection, setSourceDealDirection] = useState<ConfirmationDealDirectionChoice>("AUTO");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("685");
  const [price, setPrice] = useState("1000.0000");
  const [sourceClientId, setSourceClientId] = useState("");
  const [sourceSearchMode, setSourceSearchMode] = useState<"corretor" | "empresa" | "numero">("empresa");
  const [sourceLegalEntityId, setSourceLegalEntityId] = useState("");
  const [companySearchTerm, setCompanySearchTerm] = useState("");
  const [showCompanyResults, setShowCompanyResults] = useState(false);
  const [sourceDateStart, setSourceDateStart] = useState(() => firstDayOfCurrentMonth());
  const [sourceDateEnd, setSourceDateEnd] = useState(() => todayDate());
  const [sourceDocumentNumberFilter, setSourceDocumentNumberFilter] = useState("");
  const [sourceDocuments, setSourceDocuments] = useState<SourceDocumentRow[]>([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<Record<string, boolean>>({});
  const [brokerageInput, setBrokerageInput] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [bankAgency, setBankAgency] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankAccountType, setBankAccountType] = useState("");
  const [bankHolderName, setBankHolderName] = useState("");
  const [bankHolderDocument, setBankHolderDocument] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [pixKeyType, setPixKeyType] = useState("");
  const [deliveryText, setDeliveryText] = useState("");
  // Data do fechamento (emissao e negociacao no PDF); aceita data retroativa.
  const [documentDate, setDocumentDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [qualityTerms, setQualityTerms] = useState("");
  const [generalTerms, setGeneralTerms] = useState("");
  const [publicNotes, setPublicNotes] = useState("");
  const [deliveryRecipientId, setDeliveryRecipientId] = useState("");
  const [pickupLocationId, setPickupLocationId] = useState("");
  const [clauseTemplateId, setClauseTemplateId] = useState("");
  const [view, setView] = useState<"list" | "new" | "detail">("list");
  const [creationMode, setCreationMode] = useState<"notes" | "manual">("notes");
  const [listLegalEntityId, setListLegalEntityId] = useState(() => ownLegalEntityId || "all");
  const [listDateStart, setListDateStart] = useState("");
  const [listDateEnd, setListDateEnd] = useState("");
  const [listOrder, setListOrder] = useState<ConfirmationListOrder>("number-desc");
  // A lista mostra em blocos: com centenas de linhas a tela fica lenta para
  // redesenhar (filtros, menus, mudar o tamanho da janela).
  const [listLimit, setListLimit] = useState(CONFIRMATIONS_PAGE_SIZE);
  const scrollTo = useAutoScroll();
  const detailRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!organizationId) return;
    const [dealList, partnerList, productList, templateList, clauseList, dealSummary] = await Promise.all([
      window.operationsCafe.listDealConfirmations({ organizationId }),
      window.operationsCafe.listBusinessPartners({ status: "active" }),
      window.operationsCafe.listProducts({ organizationId, status: "active" }),
      window.operationsCafe.listDealConfirmationTemplates({ organizationId, status: "all" }),
      window.operationsCafe.listDealClauseTemplates(organizationId),
      window.operationsCafe.getDealConfirmationSummary({ organizationId, ownLegalEntityId: ownLegalEntityId || null, dateStart: null, dateEnd: null, sellerPartnerId: null, buyerPartnerId: null, productId: null, status: null, signatureStatus: null })
    ]);
    setConfirmations(dealList);
    setConfirmationsLoaded(true);
    setPartners(partnerList);
    // Empresas vinculadas a um corretor + empresas ainda soltas (sem dono) --
    // a busca por empresa/CNPJ precisa achar as duas, ja que uma nota pode
    // chegar de uma empresa que ainda nao tem corretor vinculado.
    const [linkedEntityGroups, unlinkedEntities] = await Promise.all([
      window.operationsCafe.listPartnerLegalEntitiesForPartners(partnerList.map((partner) => partner.id)).then((rows) => [rows]),
      window.operationsCafe.listUnlinkedPartnerLegalEntities(organizationId)
    ]);
    setPartnerLegalEntities([...linkedEntityGroups.flat(), ...unlinkedEntities]);
    setProducts(productList);
    setTemplates(templateList);
    setClauses(clauseList);
    setSummary(dealSummary);
    const clientPartners = partnerList.filter((item) => item.roles.includes("CLIENT"));
    setBuyerId((current) => current || clientPartners[0]?.id || "");
    setProductId((current) => current || productList[0]?.id || "");
    setSourceClientId((current) => current || clientPartners[0]?.id || "");
    setDeliveryRecipientId((current) => current || partnerList[0]?.id || "");
    setClauseTemplateId((current) => current || clauseList.find((item) => item.isActive)?.id || "");
  }, [organizationId, ownLegalEntityId]);

  useEffect(() => {
    void load();
  }, [load]);

  useCentralDataRefresh(load, view === "list");

  useEffect(() => {
    setListLegalEntityId(ownLegalEntityId || "all");
  }, [ownLegalEntityId]);

  const confirmationLegalEntities = useMemo(
    () => data.legalEntities.filter((entity) => entity.organizationId === organizationId && entity.isActive),
    [data.legalEntities, organizationId]
  );


  const visibleConfirmations = useMemo(() => confirmations
    .filter((confirmation) => listLegalEntityId === "all" || confirmation.ownLegalEntityId === listLegalEntityId)
    .filter((confirmation) => !listDateStart || confirmation.confirmationDate >= listDateStart)
    .filter((confirmation) => !listDateEnd || confirmation.confirmationDate <= listDateEnd)
    .sort((left, right) => compareConfirmations(left, right, listOrder)), [confirmations, listDateEnd, listDateStart, listLegalEntityId, listOrder]);

  useEffect(() => {
    setListLimit(CONFIRMATIONS_PAGE_SIZE);
  }, [listDateEnd, listDateStart, listLegalEntityId, listOrder]);

  const shownConfirmations = visibleConfirmations.slice(0, listLimit);
  const hiddenConfirmations = visibleConfirmations.length - shownConfirmations.length;

  const confirmationListFilterCount = [
    listLegalEntityId !== "all",
    Boolean(listDateStart),
    Boolean(listDateEnd)
  ].filter(Boolean).length;

  const detailIsPurchaseForOwnCompany = Boolean(detail?.parties.some((party) => (
    party.partyRole === "BUYER" && party.ownLegalEntityId === detail.confirmation.ownLegalEntityId
  )));

  const loadSourceDocuments = useCallback(async () => {
    // Busca por corretor: mesmo comportamento de sempre (nota atribuida a
    // esse cliente/corretor, sem olhar qual empresa emitiu). Busca por
    // empresa/CNPJ: pedido do dono -- pesquisa a empresa e traz TODAS as
    // notas emitidas por aquele CNPJ, independente de qual corretor ficou
    // responsavel. Busca por numero: independente de empresa/cliente -- digita
    // um pedaco do numero (ex: "79" acha 790/791/792/793) e ve' a lista com o
    // destinatario de cada uma, pra selecionar so' as que forem do mesmo
    // negocio sem precisar saber de qual empresa/cliente sao antes.
    const numberFilter = sourceDocumentNumberFilter.trim();
    if (sourceSearchMode === "corretor") {
      if (!sourceClientId) { setSourceDocuments([]); return; }
    } else if (sourceSearchMode === "empresa") {
      if (!sourceLegalEntityId) { setSourceDocuments([]); return; }
    } else if (!numberFilter) {
      setSourceDocuments([]);
      return;
    }
    const selectedCompany = sourceLegalEntityId ? partnerLegalEntities.find((entity) => entity.id === sourceLegalEntityId) : null;
    const allDocuments = await window.operationsCafe.listFiscalDocuments({
      organizationId,
      ownLegalEntityId: sourceSearchMode === "corretor" ? ownLegalEntityId : undefined,
      status: "CONFIRMED",
      // Notas emitidas por esta empresa e lancadas em outra (ex.: Prime lancada na Villa).
      includeIssuedElsewhere: true
    });
    const documents = (sourceSearchMode === "corretor"
      ? allDocuments.filter((item) => item.responsiblePartnerId === sourceClientId)
      : sourceSearchMode === "empresa"
        ? allDocuments
          .filter((item) => item.partnerLegalEntityId === sourceLegalEntityId || fiscalDocumentHasCompanyCnpj(item, selectedCompany?.cnpj))
          // So' pra nao vir a pilha inteira de notas antigas da empresa: por
          // padrao mostra so' o periodo escolhido no filtro (hoje ate' hoje por
          // padrao), o dono alarga a data quando quiser incluir uma nota de
          // outro dia na mesma confirmacao.
          .filter((item) => (!sourceDateStart || item.issueDate >= sourceDateStart) && (!sourceDateEnd || item.issueDate <= sourceDateEnd))
        : allDocuments
    ).filter((item) => !numberFilter || item.documentNumber.toUpperCase().includes(numberFilter.toUpperCase()));
    const rows = await Promise.all(documents.map(async (document): Promise<SourceDocumentRow> => {
      const detailDoc = await window.operationsCafe.getFiscalDocument(document.id);
      const sacks = detailDoc.items.map((item) => item.sacksQuantity).filter((value): value is string => Boolean(value));
      // Produto cadastrado no item; sem cadastro, a descricao que veio no XML.
      const productNames = [...new Set(detailDoc.items
        .map((item) => (item.productId ? products.find((product) => product.id === item.productId)?.name : null) ?? item.description)
        .filter((name): name is string => Boolean(name && name.trim())))];
      return { document, sacks: sacks.length ? sumDecimalTexts(sacks) : "0", productNames };
    }));
    setSourceDocuments(rows);
    setSelectedDocumentIds({});
  }, [organizationId, ownLegalEntityId, partnerLegalEntities, products, sourceClientId, sourceSearchMode, sourceLegalEntityId, sourceDateStart, sourceDateEnd, sourceDocumentNumberFilter]);

  useEffect(() => { void loadSourceDocuments(); }, [loadSourceDocuments]);

  async function refreshPreview(current: DealConfirmationDetail): Promise<void> {
    const latest = [...current.documents].sort((a, b) => b.versionNumber - a.versionNumber)[0];
    if (!latest) { setPreviewBase64(null); return; }
    try {
      setPreviewBase64(await window.operationsCafe.getDealDocumentBytes(latest.id));
    } catch (errorValue) {
      // Antes isso ficava mudo -- "sem previa gerada" sem explicacao nenhuma,
      // mesmo quando o motivo real era "o arquivo nao existe mais neste
      // computador" (ver ensureDealDocumentLocalPath em appRepository.ts).
      // Mostra o motivo de verdade -- "gerar nova previa" (botao ja existente
      // nesta tela) resolve.
      setPreviewBase64(null);
      setMessage(errorValue instanceof Error ? errorValue.message : "Nao foi possivel carregar a previa deste documento.");
    }
  }

  function loadBankFieldsFromDetail(current: DealConfirmationDetail): void {
    setBrokerageInput(current.confirmation.brokeragePercentageBasisPoints != null ? (current.confirmation.brokeragePercentageBasisPoints / 100).toString().replace(".", ",") : "");
    setBankName(current.confirmation.bankName ?? "");
    setBankCode(current.confirmation.bankCode ?? "");
    setBankAgency(current.confirmation.bankAgency ?? "");
    setBankAccount(current.confirmation.bankAccount ?? "");
    setBankAccountType(current.confirmation.bankAccountType ?? "");
    setBankHolderName(current.confirmation.bankHolderName ?? "");
    setBankHolderDocument(current.confirmation.bankHolderDocument ?? "");
    setPixKey(current.confirmation.pixKey ?? "");
    setPixKeyType(current.confirmation.pixKeyType ?? "");
    setDeliveryText(current.confirmation.deliveryLocationSnapshot ?? "");
    setDocumentDate(current.confirmation.confirmationDate ?? "");
    setPaymentTerms(current.confirmation.paymentTermsSnapshot ?? "");
    setQualityTerms(current.confirmation.qualityTermsSnapshot ?? "");
    setGeneralTerms(current.confirmation.generalTermsSnapshot ?? "");
    setPublicNotes(current.confirmation.publicNotes ?? "");
  }

  async function createManual(): Promise<void> {
    const counterparty = partnerTargetFromLegalEntityId(manualCounterpartyLegalEntityId);
    // "1.234,56" ou "1234.56" -> "1234.56"
    const normalizeDecimal = (value: string) => {
      const trimmed = value.trim();
      return trimmed.includes(",") ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed;
    };
    const lines = manualItems
      .map((item) => ({ productId: item.productId, quantity: normalizeDecimal(item.quantity), price: normalizeDecimal(item.price) }))
      .filter((item) => item.productId || item.quantity || item.price);
    if (!ownLegalEntityId) {
      setMessage("Erro: selecione a empresa própria que participa do fechamento.");
      return;
    }
    if (!counterparty) {
      setMessage(`Erro: selecione a empresa ${manualDealDirection === "PURCHASE" ? "vendedora" : "compradora"} na base de dados.`);
      return;
    }
    if (lines.length === 0) {
      setMessage("Erro: selecione o produto do fechamento.");
      return;
    }
    if (lines.length > MAX_MANUAL_ITEMS) {
      setMessage(`Erro: o fechamento aceita no máximo ${MAX_MANUAL_ITEMS} produtos.`);
      return;
    }
    for (const [index, line] of lines.entries()) {
      const label = lines.length > 1 ? ` (produto ${index + 1})` : "";
      if (!line.productId) {
        setMessage(`Erro: selecione o produto${label}.`);
        return;
      }
      if (!Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0) {
        setMessage(`Erro: informe uma quantidade de sacas maior que zero${label}.`);
        return;
      }
      if (!Number.isFinite(Number(line.price)) || Number(line.price) <= 0) {
        setMessage(`Erro: informe um preço por saca maior que zero${label}.`);
        return;
      }
    }
    try {
      const draft = await window.operationsCafe.createDealConfirmationDraft({
        organizationId,
        ownLegalEntityId,
        templateId: templates.find((item) => item.isDefault)?.id ?? null,
        confirmationDate: new Date().toISOString().slice(0, 10),
        negotiationDate: new Date().toISOString().slice(0, 10),
        // Dados manuais em branco: so' sai no PDF o que for preenchido na hora.
        deliveryStartDate: null,
        deliveryEndDate: null,
        publicNotes: null,
        internalNotes: null
      });
      await addPartiesItemsAndSigners(
        draft.confirmation.id,
        true,
        draft.confirmation.ownLegalEntityId,
        counterparty,
        counterparty,
        manualDealDirection
      );
      for (const [index, line] of lines.entries()) {
        await window.operationsCafe.addDealConfirmationItem(manualItemInput(draft.confirmation.id, index, line.productId, line.quantity, line.price));
      }
      const refreshed = await window.operationsCafe.getDealConfirmation(draft.confirmation.id);
      setDetail(refreshed);
      loadBankFieldsFromDetail(refreshed);
      setPreviewBase64(null);
      setView("detail");
      setManualItems([{ key: crypto.randomUUID(), productId: "", quantity: "", price: "" }]);
      setMessage("Fechamento manual criado.");
      await load();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao criar fechamento."}`);
    }
  }

  function manualItemInput(confirmationId: string, sortOrder: number, itemProductId: string, itemQuantity: string, itemPrice: string) {
    return {
      dealConfirmationId: confirmationId,
      sortOrder,
      productId: itemProductId,
      productNameSnapshot: products.find((item) => item.id === itemProductId)?.name ?? "Cafe",
      productDescriptionSnapshot: null,
      cropSnapshot: null,
      qualitySnapshot: "Bebida dura",
      packagingSnapshot: "Sacas",
      originSnapshot: null,
      destinationSnapshot: null,
      quantitySacksDecimal: itemQuantity,
      sackWeightKgDecimal: "60",
      unitPriceDecimal: itemPrice,
      totalAmountCents: null,
      totalOverrideReason: null,
      deliveryStartDate: null,
      deliveryEndDate: null,
      deliveryLocationSnapshot: null,
      notes: null
    };
  }

  async function addPartiesItemsAndSigners(
    confirmationId: string,
    skipItem = false,
    confirmationOwnLegalEntityId = ownLegalEntityId,
    confirmationBuyer: DealPartyTarget | null = buyerId ? partnerTargetFromPartnerId(buyerId) : null,
    confirmationDeliveryRecipient: DealPartyTarget | null = confirmationBuyer,
    dealDirection: ConfirmationDealDirection = "SALE",
    itemQuantity = quantity,
    itemPrice = price
  ): Promise<void> {
    const ownPartyRole = dealDirection === "PURCHASE" ? "BUYER" : "SELLER";
    const counterpartyRole = dealDirection === "PURCHASE" ? "SELLER" : "BUYER";
    if (confirmationOwnLegalEntityId) await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: confirmationId, partyRole: ownPartyRole, businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId: confirmationOwnLegalEntityId, manualName: null, representativeName: null, sortOrder: dealDirection === "PURCHASE" ? 2 : 1 });
    if (confirmationBuyer) await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: confirmationId, partyRole: counterpartyRole, businessPartnerId: confirmationBuyer.businessPartnerId, partnerLegalEntityId: confirmationBuyer.partnerLegalEntityId, ownLegalEntityId: null, manualName: confirmationBuyer.manualName, representativeName: null, sortOrder: dealDirection === "PURCHASE" ? 1 : 2 });
    if (dealDirection === "PURCHASE" && confirmationOwnLegalEntityId) {
      await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: confirmationId, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId: confirmationOwnLegalEntityId, manualName: null, representativeName: null, sortOrder: 3 });
    } else if (confirmationDeliveryRecipient) {
      await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: confirmationId, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: confirmationDeliveryRecipient.businessPartnerId, partnerLegalEntityId: confirmationDeliveryRecipient.partnerLegalEntityId, ownLegalEntityId: null, manualName: confirmationDeliveryRecipient.manualName, representativeName: null, sortOrder: 3 });
    }
    if (!skipItem && productId) await window.operationsCafe.addDealConfirmationItem(manualItemInput(confirmationId, 0, productId, itemQuantity, itemPrice));
    const ownSignerName = data.legalEntities.find((item) => item.id === confirmationOwnLegalEntityId)?.legalName ?? (dealDirection === "PURCHASE" ? "Comprador" : "Vendedor");
    const counterpartySignerName = confirmationBuyer?.displayName ?? (dealDirection === "PURCHASE" ? "Vendedor" : "Comprador");
    await window.operationsCafe.addDealSigner({ dealConfirmationId: confirmationId, partyRole: "SELLER", name: dealDirection === "PURCHASE" ? counterpartySignerName : ownSignerName, documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 1, signatureStatus: "PENDING", signedAt: null, notes: null });
    await window.operationsCafe.addDealSigner({ dealConfirmationId: confirmationId, partyRole: "BUYER", name: dealDirection === "PURCHASE" ? ownSignerName : counterpartySignerName, documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 2, signatureStatus: "PENDING", signedAt: null, notes: null });
  }

  const clientPartners = partners.filter((item) => item.roles.includes("CLIENT"));
  const companySearchResults = (() => {
    const term = normalizeSearchText(companySearchTerm.trim());
    const digitsTerm = onlyDigits(companySearchTerm) ?? "";
    const orderedEntities = [...partnerLegalEntities].sort((first, second) =>
      legalEntityDisplayName(first).localeCompare(legalEntityDisplayName(second), "pt-BR")
    );
    const results = term || digitsTerm
      ? orderedEntities.filter((entity) =>
        normalizeSearchText(entity.tradeName).includes(term) ||
        normalizeSearchText(entity.legalName).includes(term) ||
        (digitsTerm ? (onlyDigits(entity.cnpj ?? "") ?? "").includes(digitsTerm) : false)
      )
      : orderedEntities;
    return results.slice(0, 50);
  })();
  const selectedSourceCompany = sourceLegalEntityId ? partnerLegalEntities.find((entity) => entity.id === sourceLegalEntityId) : null;
  const ownEntityName = data.legalEntities.find((item) => item.id === ownLegalEntityId)?.legalName ?? "Empresa propria";
  const selectedCount = Object.values(selectedDocumentIds).filter(Boolean).length;
  const selectedRows = sourceDocuments.filter((row) => selectedDocumentIds[row.document.id]);
  const inferredSourceDealDirection = inferConfirmationDealDirection(selectedRows.map((row) => row.document.direction));
  const selectedTotalSacks = selectedRows.length ? sumDecimalTexts(selectedRows.map((row) => row.sacks)) : "0";
  const selectedTotalCents = selectedRows.reduce((sum, row) => sum + row.document.totalAmountCents, 0);
  const selectedAvgPricePerSack = Number(selectedTotalSacks) > 0 ? selectedTotalCents / 100 / Number(selectedTotalSacks) : 0;

  async function createFromNotes(): Promise<void> {
    const fiscalDocumentIds = selectedRows.map((row) => row.document.id);
    if (fiscalDocumentIds.length === 0) return;
    if (fiscalDocumentIds.length > MAX_NOTES_PER_CONFIRMATION) {
      setMessage(`Erro: cada fechamento aceita no máximo ${MAX_NOTES_PER_CONFIRMATION} notas fiscais.`);
      return;
    }
    const dealDirection = sourceDealDirection === "AUTO" ? inferredSourceDealDirection : sourceDealDirection;
    if (!dealDirection) {
      setMessage("Erro: não foi possível identificar se as notas são de compra ou venda. Escolha o tipo do fechamento antes de continuar.");
      return;
    }
    const selectedBuyerIds = [...new Set(selectedRows.map((row) => row.document.responsiblePartnerId))];
    if (sourceSearchMode === "corretor" && selectedBuyerIds.length > 1) {
      setMessage("Erro: selecione notas do mesmo cliente para gerar um fechamento.");
      return;
    }
    const selectedBuyerId = selectedBuyerIds[0] ?? buyerId;
    const selectedOwnCnpj = data.legalEntities.find((item) => item.id === selectedRows[0]?.document.ownLegalEntityId)?.cnpj ?? null;
    const nfCompanyEntityIds = sourceSearchMode === "empresa" && sourceLegalEntityId
      ? [sourceLegalEntityId]
      : [...new Set(selectedRows
        .map((row) => resolveFiscalDocumentCounterpartyLegalEntityId(row.document, selectedOwnCnpj, partnerLegalEntities))
        .filter((id): id is string => Boolean(id)))];
    if (nfCompanyEntityIds.length === 0) {
      setMessage("Erro: a nota selecionada nao tem empresa da NF vinculada. Abra a nota, vincule a empresa e tente novamente.");
      return;
    }
    if (sourceSearchMode !== "empresa" && nfCompanyEntityIds.length > 1) {
      setMessage("Erro: selecione notas da mesma empresa da NF para gerar um unico fechamento.");
      return;
    }
    const nfCompanyTarget = partnerTargetFromLegalEntityId(nfCompanyEntityIds[0]);
    if (!nfCompanyTarget) {
      setMessage("Erro: a empresa da NF nao foi encontrada no cadastro. Cadastre/atualize a empresa da nota e tente novamente.");
      return;
    }
    try {
      const created = await window.operationsCafe.createDealConfirmationFromFiscalDocuments({ organizationId, ownLegalEntityId, operationIds: [], fiscalDocumentIds });
      await addPartiesItemsAndSigners(created.confirmation.id, true, created.confirmation.ownLegalEntityId, nfCompanyTarget, nfCompanyTarget, dealDirection);
      if (sourceSearchMode === "corretor" && selectedBuyerId) {
        setSourceClientId(selectedBuyerId);
      }
      if (nfCompanyTarget.businessPartnerId) {
        setBuyerId(nfCompanyTarget.businessPartnerId);
      }
      if (nfCompanyTarget.partnerLegalEntityId) {
        setDeliveryRecipientId(nfCompanyTarget.partnerLegalEntityId);
      }
      const refreshed = await window.operationsCafe.getDealConfirmation(created.confirmation.id);
      setDetail(refreshed);
      loadBankFieldsFromDetail(refreshed);
      setPreviewBase64(null);
      setView("detail");
      setMessage(`${dealDirection === "PURCHASE" ? "Compra" : "Venda"} criada a partir de ${fiscalDocumentIds.length} nota(s).`);
      await load();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao criar a partir de notas."}`);
    }
  }

  function partnerTargetFromPartnerId(partnerId: string): DealPartyTarget | null {
    const partner = partners.find((item) => item.id === partnerId);
    if (!partner) return null;
    const primaryEntity = partnerLegalEntities.find((item) => item.businessPartnerId === partnerId && item.isPrimary) ?? null;
    return {
      businessPartnerId: partner.id,
      partnerLegalEntityId: primaryEntity?.id ?? null,
      manualName: null,
      displayName: primaryEntity ? legalEntityDisplayName(primaryEntity) : partner.displayName
    };
  }

  function partnerTargetFromLegalEntityId(legalEntityId: string): DealPartyTarget | null {
    const entity = partnerLegalEntities.find((item) => item.id === legalEntityId);
    if (!entity) return null;
    const partner = entity.businessPartnerId ? partners.find((item) => item.id === entity.businessPartnerId) ?? null : null;
    return {
      businessPartnerId: partner?.id ?? null,
      partnerLegalEntityId: entity.id,
      manualName: partner ? null : legalEntityDisplayName(entity),
      displayName: legalEntityDisplayName(entity) || partner?.displayName || "Empresa da NF"
    };
  }

  async function openConfirmation(id: string): Promise<void> {
    const opened = await window.operationsCafe.getDealConfirmation(id);
    setDetail(opened);
    loadBankFieldsFromDetail(opened);
    await refreshPreview(opened);
    setView("detail");
    scrollTo(detailRef);
  }

  async function generatePreview(): Promise<void> {
    if (!detail) return;
    // Sem try/catch aqui, uma falha (ex: nota ja reivindicada por outra
    // confirmacao) virava uma promise rejeitada sem tratamento nenhum -- o
    // dialogo de "salvar como" fechava normalmente e depois NADA acontecia,
    // sem nenhum erro visivel (bug real reportado em producao: "clico em
    // salvar e nao acontece nada").
    try {
      const updated = await window.operationsCafe.generateDealConfirmationPreview(detail.confirmation.id, currentDraftFields());
      if (!updated) {
        setMessage("Geracao cancelada. Nenhuma pasta foi escolhida.");
        return;
      }
      setDetail(updated);
      await refreshPreview(updated);
      setMessage("Previa gerada e salva na pasta escolhida.");
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao gerar a previa."}`);
    }
  }

  async function issue(): Promise<void> {
    if (!detail) return;
    try {
      const skipDigitalSignature = certifiedEntityIds.has(detail.confirmation.ownLegalEntityId) && !signDigitally;
      const updated = await window.operationsCafe.issueDealConfirmation(detail.confirmation.id, currentDraftFields(), { skipDigitalSignature });
      if (!updated) {
        setMessage("Emissao cancelada. Nenhuma pasta foi escolhida.");
        return;
      }
      setDetail(updated);
      await refreshPreview(updated);
      setMessage(skipDigitalSignature ? "Fechamento emitido sem assinatura digital e salvo na pasta escolhida." : "Fechamento emitido e salvo na pasta escolhida.");
      await load();
      scrollTo(detailRef);
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao emitir o fechamento."}`);
    }
  }

  async function saveBankDetails(): Promise<void> {
    if (!detail) return;
    try {
      await saveCurrentDraftFields();
      setMessage("Dados de corretagem e banco atualizados.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao salvar dados bancarios."}`);
    }
  }

  async function saveDocumentDetails(): Promise<void> {
    if (!detail) return;
    try {
      await saveCurrentDraftFields();
      setMessage("Dados manuais do fechamento atualizados.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao salvar dados do documento."}`);
    }
  }

  async function saveCurrentDraftFields(): Promise<DealConfirmationDetail> {
    if (!detail) throw new Error("Fechamento nao carregado.");
    const updated = await window.operationsCafe.updateDealConfirmationDraft(detail.confirmation.id, currentDraftFields());
    setDetail(updated);
    loadBankFieldsFromDetail(updated);
    return updated;
  }

  function currentDraftFields() {
    const basisPoints = brokerageInput.trim() ? Math.round(Number(brokerageInput.replace(",", ".")) * 100) : null;
    if (basisPoints !== null && !Number.isFinite(basisPoints)) throw new Error("Percentual de corretagem invalido.");
    if (documentDate && !/^\d{4}-\d{2}-\d{2}$/.test(documentDate)) throw new Error("Data do fechamento invalida.");
    return {
      ...(documentDate ? { confirmationDate: documentDate, negotiationDate: documentDate } : {}),
      deliveryLocationSnapshot: deliveryText.trim() || null,
      paymentTermsSnapshot: paymentTerms.trim() || null,
      qualityTermsSnapshot: qualityTerms.trim() || null,
      generalTermsSnapshot: generalTerms.trim() || null,
      publicNotes: publicNotes.trim() || null,
      brokeragePercentageBasisPoints: basisPoints,
      bankName: bankName.trim() || null,
      bankCode: bankCode.trim() || null,
      bankAgency: bankAgency.trim() || null,
      bankAccount: bankAccount.trim() || null,
      bankAccountType: bankAccountType.trim() || null,
      bankHolderName: bankHolderName.trim() || null,
      bankHolderDocument: bankHolderDocument.trim() || null,
      pixKey: pixKey.trim() || null,
      pixKeyType: pixKeyType.trim() || null
    };
  }

  async function setDeliveryRecipient(): Promise<void> {
    if (!detail || !deliveryRecipientId) return;
    const target = partnerTargetFromLegalEntityId(deliveryRecipientId);
    if (!target) return;
    try {
      const existing = detail.parties.filter((party) => party.partyRole === "DELIVERY_RECIPIENT");
      await Promise.all(existing.map((party) => window.operationsCafe.removeDealConfirmationParty(party.id)));
      const updated = await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: detail.confirmation.id, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: target.businessPartnerId, partnerLegalEntityId: target.partnerLegalEntityId, ownLegalEntityId: null, manualName: target.manualName, representativeName: null, sortOrder: 3 }).then(() => window.operationsCafe.getDealConfirmation(detail.confirmation.id));
      setDetail(updated);
      setMessage("Local de descarga definido.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao definir local de descarga."}`);
    }
  }

  async function setPickupLocation(): Promise<void> {
    if (!detail || !pickupLocationId) return;
    const target = partnerTargetFromLegalEntityId(pickupLocationId);
    if (!target) return;
    try {
      const existing = detail.parties.filter((party) => party.partyRole === "PICKUP_LOCATION");
      await Promise.all(existing.map((party) => window.operationsCafe.removeDealConfirmationParty(party.id)));
      await window.operationsCafe.addDealConfirmationParty({ dealConfirmationId: detail.confirmation.id, partyRole: "PICKUP_LOCATION", businessPartnerId: target.businessPartnerId, partnerLegalEntityId: target.partnerLegalEntityId, ownLegalEntityId: null, manualName: target.manualName, representativeName: null, sortOrder: 4 });
      setDetail(await window.operationsCafe.getDealConfirmation(detail.confirmation.id));
      setPickupLocationId("");
      setMessage("Local de coleta definido.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao definir local de coleta."}`);
    }
  }

  // Volta o local para "O mesmo do vendedor/comprador" (tira a empresa escolhida).
  async function resetDealLocation(role: DealLocationRole): Promise<void> {
    if (!detail) return;
    try {
      const existing = detail.parties.filter((party) => party.partyRole === role);
      for (const party of existing) await window.operationsCafe.removeDealConfirmationParty(party.id);
      setDetail(await window.operationsCafe.getDealConfirmation(detail.confirmation.id));
      setMessage(role === "PICKUP_LOCATION" ? "Local de coleta: o mesmo do vendedor." : "Local de descarga: o mesmo do comprador.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao alterar o local."}`);
    }
  }

  async function addClauseFromTemplate(): Promise<void> {
    if (!detail || !clauseTemplateId) return;
    const template = clauses.find((item) => item.id === clauseTemplateId);
    if (!template) return;
    try {
      const nextSortOrder = detail.clauses.length;
      const updated = await window.operationsCafe.addDealConfirmationClause({ dealConfirmationId: detail.confirmation.id, clauseNumber: String(nextSortOrder + 1), title: template.title, clauseText: template.clauseText, sortOrder: nextSortOrder, isVisible: true }).then(() => window.operationsCafe.getDealConfirmation(detail.confirmation.id));
      setDetail(updated);
      setMessage("Clausula adicionada.");
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao adicionar clausula."}`);
    }
  }

  // "Enviada para assinatura": antes o clique so atualizava o detalhe, sem
  // aviso nem recarregar a lista (parecia que nao tinha funcionado e o usuario
  // clicava de novo). Agora mostra "Marcando...", avisa e atualiza a lista.
  async function markSentForSignature(): Promise<void> {
    if (!detail || markingSentForSignature) return;
    setMarkingSentForSignature(true);
    try {
      const updated = await window.operationsCafe.markDealConfirmationSentForSignature(detail.confirmation.id);
      setDetail(updated);
      setMessage(`${confirmationDisplayNumber(updated.confirmation)} marcada como enviada para assinatura.`);
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao marcar como enviada para assinatura."}`);
    } finally {
      setMarkingSentForSignature(false);
    }
  }

  async function importSigned(): Promise<void> {
    if (!detail) return;
    try {
      const selected = await window.operationsCafe.selectSignedDealPdf();
      if (!selected) return;
      setDetail(await window.operationsCafe.importSignedDealConfirmationDocument(detail.confirmation.id, { token: selected.token, notes: "Assinatura externa registrada pelo usuario" }));
      setMessage("PDF assinado importado. O sistema nao valida criptograficamente a assinatura nesta etapa.");
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao importar PDF assinado."}`);
    }
  }

  async function cancelDeal(): Promise<void> {
    if (!detail) return;
    const reason = await requestTextInput({ title: "Cancelar fechamento", label: "Motivo formal do cancelamento" }) ?? "";
    if (!reason) return;
    try {
      setDetail(await window.operationsCafe.cancelDealConfirmation(detail.confirmation.id, reason));
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cancelar fechamento."}`);
    }
  }

  async function replaceDeal(): Promise<void> {
    if (!detail) return;
    const reason = await requestTextInput({ title: "Substituir fechamento", label: "Motivo formal da substituição" }) ?? "";
    if (!reason) return;
    try {
      setDetail(await window.operationsCafe.replaceDealConfirmation(detail.confirmation.id, reason));
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao substituir fechamento."}`);
    }
  }

  async function deleteDeal(id = detail?.confirmation.id): Promise<void> {
    if (!id) return;
    const target = confirmations.find((item) => item.id === id) ?? detail?.confirmation;
    const label = target?.confirmationNumber ?? target?.temporaryReference ?? "este fechamento";
    const confirmed = await requestDecision({
      title: "Excluir fechamento definitivamente",
      message: `Deseja excluir ${label}? Documentos, participantes, itens, clausulas, assinantes e historico deste fechamento tambem serao removidos.`
    });
    if (!confirmed) return;
    try {
      await window.operationsCafe.deleteDealConfirmation(id);
      if (detail?.confirmation.id === id) {
        setDetail(null);
        setPreviewBase64(null);
        setView("list");
      }
      setMessage("Fechamento excluido definitivamente.");
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao excluir fechamento."}`);
    }
  }

  async function createClauseTemplate(): Promise<void> {
    const name = await requestTextInput({ title: "Nova clausula", label: "Nome da clausula (uso interno)" });
    if (!name) return;
    const clauseText = await requestTextInput({ title: "Nova clausula", label: "Texto da clausula (aparece no PDF)" });
    if (!clauseText) return;
    try {
      await window.operationsCafe.createDealClauseTemplate({ organizationId, name, title: null, clauseText, category: "GENERAL", isActive: true });
      setMessage("Clausula cadastrada na biblioteca.");
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cadastrar clausula."}`);
    }
  }

  // O que sai no PDF para o local de coleta/descarga.
  function dealLocationLabel(role: DealLocationRole): string {
    if (!detail) return "-";
    return resolveDealLocation(detail.parties, role).sameAsText ?? dealPartyName(role);
  }

  function dealPartyName(role: string): string {
    const party = detail?.parties.find((item) => item.partyRole === role);
    if (!party) return "-";
    try {
      const snapshot = JSON.parse(party.snapshotJson) as { name?: string; legalName?: string; taxId?: string };
      const taxId = snapshot.taxId ? ` - ${snapshot.taxId}` : "";
      return `${snapshot.name ?? snapshot.legalName ?? party.manualName ?? "Participante"}${taxId}`;
    } catch {
      return party.manualName ?? "Participante";
    }
  }

  const detailStatus = detail?.confirmation.status ?? null;
  const detailIsEditable = detailStatus === "DRAFT" || detailStatus === "PENDING_REVIEW";
  const detailCanImportSigned = detailStatus === "ISSUED" || detailStatus === "SENT_FOR_SIGNATURE" || detailStatus === "SIGNED";
  const detailCanCancel = detailStatus !== null && detailStatus !== "CANCELLED" && (detailStatus !== "REPLACED" || detail?.replacementStatus === "CANCELLED" || detail?.replacementStatus === null);
  const detailCanReplace = detailStatus !== null && ["ISSUED", "SENT_FOR_SIGNATURE", "SIGNED"].includes(detailStatus);
  const detailCanDelete = detailStatus === "DRAFT" && !detail?.confirmation.confirmationNumber;

  return (
    <section className="content-section settings">
      <PageHeader
        eyebrow="Comercial"
        title="Fechamentos"
        description="Crie fechamentos, controle documentos, assinaturas externas, cláusulas e relatórios comerciais."
      />
      {tab === "Confirmacoes" && view !== "list" && (
        <Stepper
          activeId="origin"
          steps={[
            { id: "origin", label: "Origem", status: "current" },
            { id: "parties", label: "Participantes", status: detail?.parties.length ? "complete" : "pending" },
            { id: "items", label: "Itens", status: detail?.items.length ? "complete" : "pending" },
            { id: "documents", label: "Documentos", status: detail?.documents.length ? "complete" : "pending" }
          ]}
        />
      )}
      <div className="settings-tabs">{["Confirmacoes", "Contratos recebidos", "Clausulas"].map((item) => <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item === "Confirmacoes" ? "Fechamentos" : item}</button>)}</div>
      {tab === "Contratos recebidos" && <ReceivedContractsPanel data={data} />}
      {tab === "Confirmacoes" && view !== "detail" && (
        <div className="cards cards--six">{/* 6 resumos: 3 por linha evita a linha com um card sobrando */}
          <article><span>Fechamentos</span><strong>{summary?.confirmations ?? 0}</strong></article>
          <article><span>Sacas confirmadas</span><strong>{formatSacks(summary?.totalSacksDecimal)}</strong></article>
          <article><span>Valor comercial</span><strong>{formatCurrencyFromCents(summary?.totalCommercialAmountCents ?? 0)}</strong></article>
          <article><span>Aguardando assinatura</span><strong>{summary?.waitingSignature ?? 0}</strong></article>
          <article><span>Assinadas</span><strong>{summary?.signed ?? 0}</strong></article>
          <article><span>Sem NF</span><strong>{summary?.withoutFiscalDocument ?? 0}</strong></article>
        </div>
      )}
      {tab === "Confirmacoes" && view === "list" && (
        <>
          <div className="page-title-row">
            <p className="muted">Fechamentos já criados. Use os filtros para consultar por empresa ou período.</p>
            <div className="actions">
              <button className="primary" onClick={() => { setCreationMode("notes"); setView("new"); }}>+ Criar com notas fiscais</button>
              <button onClick={() => { setCreationMode("manual"); setView("new"); }}>+ Criar sem nota fiscal</button>
            </div>
          </div>
          <FilterBar
            activeCount={confirmationListFilterCount}
            onClear={() => {
              setListLegalEntityId("all");
              setListDateStart("");
              setListDateEnd("");
              setListOrder("number-desc");
            }}
          >
            <SelectField
              label="Empresa/CNPJ"
              value={listLegalEntityId}
              onChange={setListLegalEntityId}
              options={[
                ["all", "Todas as empresas"],
                ...confirmationLegalEntities.map((entity) => [entity.id, `${entity.tradeName || entity.legalName}${entity.cnpj ? ` - ${entity.cnpj}` : ""}`] as [string, string])
              ]}
            />
            <DateInput label="Data inicial" value={listDateStart} onChange={(event) => setListDateStart(event.target.value)} />
            <DateInput label="Data final" value={listDateEnd} onChange={(event) => setListDateEnd(event.target.value)} />
            <SelectField
              label="Ordenar por"
              value={listOrder}
              onChange={(value) => setListOrder(value as ConfirmationListOrder)}
              options={[
                ["number-desc", "Número: maior para menor"],
                ["number-asc", "Número: menor para maior"],
                ["date-desc", "Data: mais recente"],
                ["date-asc", "Data: mais antiga"]
              ]}
            />
          </FilterBar>
          <div className="table">
            <div className="table-head confirmation-grid"><span>Numero</span><span>Comprador / vendedor</span><span>Data</span><span>Sacas</span><span>Valor</span><span>Status</span><span>Assinatura</span><span>Acoes</span></div>
            {shownConfirmations.map((item) => {
              const canDelete = item.status === "DRAFT" && !item.confirmationNumber;
              const partyLabel = item.counterpartyRole === "SELLER" ? "Vendedor" : item.counterpartyRole === "BUYER" ? "Comprador" : "Comprador / vendedor";
              return <div key={item.id} className="table-row confirmation-grid">
                <span data-label="Fechamento">{confirmationDisplayNumber(item)}</span>
                <span data-label={partyLabel} title={partyLabel}>{item.counterpartyName ?? "Contraparte não identificada"}</span>
                <span data-label="Data">{formatDateBr(item.confirmationDate)}</span>
                <span data-label="Sacas">{formatSacks(item.totalQuantitySacksDecimal)}</span>
                <span data-label="Valor">{formatCurrencyFromCents(item.totalCommercialAmountCents)}</span>
                <span data-label="Situação" title={formatStatusLabel(item.status)}><StatusBadge status={item.status} label={SHORT_STATUS_LABELS[item.status]} /></span>
                <span data-label="Assinatura" title={formatStatusLabel(item.signatureStatus)}><StatusBadge status={item.signatureStatus} label={SHORT_STATUS_LABELS[item.signatureStatus]} /></span>
                <span className="actions"><button onClick={() => void openConfirmation(item.id)}>Abrir</button>{canDelete ? <button className="danger-action" onClick={() => void deleteDeal(item.id)}>Excluir</button> : null}</span>
              </div>;
            })}
            {!confirmationsLoaded ? <p className="muted" role="status">Carregando fechamentos…</p> : visibleConfirmations.length === 0 ? <EmptyState title="Nenhum fechamento encontrado" description="Ajuste os filtros de empresa ou período para consultar outros fechamentos." /> : null}
          </div>
          {hiddenConfirmations > 0 ? (
            <div className="toolbar list-show-more">
              <span className="muted">Mostrando {shownConfirmations.length} de {visibleConfirmations.length} fechamentos.</span>
              <button type="button" onClick={() => setListLimit((current) => current + CONFIRMATIONS_PAGE_SIZE)}>Mostrar mais ({Math.min(CONFIRMATIONS_PAGE_SIZE, hiddenConfirmations)})</button>
              <button type="button" onClick={() => setListLimit(visibleConfirmations.length)}>Mostrar todas</button>
            </div>
          ) : null}
        </>
      )}
      {tab === "Confirmacoes" && view === "new" && (
        <>
          <div className="page-title-row">
            <button onClick={() => setView("list")}>&larr; Voltar para a lista</button>
          </div>
          <div className="settings-tabs">
            <button className={creationMode === "notes" ? "active" : ""} onClick={() => setCreationMode("notes")}>A partir de notas fiscais</button>
            <button className={creationMode === "manual" ? "active" : ""} onClick={() => setCreationMode("manual")}>Sem nota fiscal</button>
          </div>
          {creationMode === "notes" && (
            <AdminBlock title="Criar a partir de notas fiscais">
              <p className="muted">Fluxo recomendado: busque por cliente/corretor, por empresa/CNPJ ou direto pelo número da nota e marque as notas já emitidas para gerar o fechamento automaticamente.</p>
              <FormGrid>
                <SelectField
                  label="Tipo do fechamento"
                  value={sourceDealDirection}
                  onChange={(value) => setSourceDealDirection(value as ConfirmationDealDirectionChoice)}
                  options={[["AUTO", "Identificar automaticamente pelo XML"], ["SALE", "Venda da nossa empresa"], ["PURCHASE", "Compra para nossa empresa"]]}
                />
                <div className="confirmation-company-selected">
                  <span>Identificação das notas selecionadas</span>
                  <strong>{selectedRows.length === 0
                    ? "Selecione uma ou mais notas"
                    : sourceDealDirection !== "AUTO"
                      ? (sourceDealDirection === "PURCHASE" ? "Compra escolhida manualmente" : "Venda escolhida manualmente")
                      : inferredSourceDealDirection === "PURCHASE"
                        ? "Compra — nossa empresa é a destinatária"
                        : inferredSourceDealDirection === "SALE"
                          ? "Venda — nossa empresa é a emitente"
                          : "Não identificado — escolha Compra ou Venda"}</strong>
                </div>
              </FormGrid>
              <div className="settings-tabs">
                <button className={sourceSearchMode === "corretor" ? "active" : ""} onClick={() => { setSourceSearchMode("corretor"); setSourceLegalEntityId(""); setCompanySearchTerm(""); setSourceDocumentNumberFilter(""); }}>Buscar por cliente/corretor</button>
                <button className={sourceSearchMode === "empresa" ? "active" : ""} onClick={() => { setSourceSearchMode("empresa"); setSourceClientId(""); setShowCompanyResults(false); setSourceDocumentNumberFilter(""); }}>Buscar por empresa/CNPJ</button>
                <button className={sourceSearchMode === "numero" ? "active" : ""} onClick={() => { setSourceSearchMode("numero"); setSourceClientId(""); setSourceLegalEntityId(""); setCompanySearchTerm(""); setShowCompanyResults(false); }}>Buscar por numero da nota</button>
              </div>
              {sourceSearchMode === "corretor" ? (
                <FormGrid>
                  <PartnerQuickSearch label="Cliente (comprador)" value={sourceClientId} onChange={setSourceClientId} partners={clientPartners} legalEntities={partnerLegalEntities} />
                </FormGrid>
              ) : sourceSearchMode === "numero" ? (
                <FormGrid>
                  <TextField label="Numero da nota (parte do numero ja filtra, ex: 79 acha 790, 791...)" value={sourceDocumentNumberFilter} onChange={setSourceDocumentNumberFilter} />
                  <DateInput label="Notas emitidas de (opcional)" value={sourceDateStart} onChange={(event) => setSourceDateStart(event.target.value)} />
                  <DateInput label="ate (opcional)" value={sourceDateEnd} onChange={(event) => setSourceDateEnd(event.target.value)} />
                  {sourceDateStart !== firstDayOfCurrentMonth() || sourceDateEnd !== todayDate() ? (
                    <button type="button" onClick={() => { setSourceDateStart(firstDayOfCurrentMonth()); setSourceDateEnd(todayDate()); }}>Mes atual</button>
                  ) : null}
                </FormGrid>
              ) : (
                <FormGrid>
                  <TextField label="Buscar empresa por nome ou CNPJ" value={companySearchTerm} onChange={(value) => { setCompanySearchTerm(value); setSourceLegalEntityId(""); setShowCompanyResults(true); }} />
                  <TextField label="Numero da nota" value={sourceDocumentNumberFilter} onChange={setSourceDocumentNumberFilter} />
                  <DateInput label="Notas emitidas de" value={sourceDateStart} onChange={(event) => setSourceDateStart(event.target.value)} />
                  <DateInput label="ate" value={sourceDateEnd} onChange={(event) => setSourceDateEnd(event.target.value)} />
                  {sourceDateStart !== firstDayOfCurrentMonth() || sourceDateEnd !== todayDate() ? (
                    <button type="button" onClick={() => { setSourceDateStart(firstDayOfCurrentMonth()); setSourceDateEnd(todayDate()); }}>Mes atual</button>
                  ) : null}
                  <button type="button" onClick={() => setShowCompanyResults((current) => !current)}>{showCompanyResults ? "Ocultar empresas" : "Listar empresas"}</button>
                  {showCompanyResults || companySearchTerm.trim() ? (
                    <div className="confirmation-company-results">
                      {companySearchResults.length ? companySearchResults.map((entity) => (
                        <div key={entity.id} className="confirmation-company-result-row">
                          <button
                            type="button"
                            className={entity.id === sourceLegalEntityId ? "partner-action-button partner-action-button--primary" : "partner-action-button"}
                            onClick={() => {
                              setSourceLegalEntityId(entity.id);
                              setCompanySearchTerm(legalEntityDisplayName(entity));
                              setShowCompanyResults(false);
                            }}
                          >
                            {legalEntitySearchLabel(entity)}
                          </button>
                        </div>
                      )) : <div className="confirmation-company-result-row"><span>Nenhuma empresa encontrada.</span></div>}
                    </div>
                  ) : null}
                  {selectedSourceCompany ? (
                    <div className="confirmation-company-selected">
                      <span>Empresa selecionada</span>
                      <strong>{legalEntityDisplayName(selectedSourceCompany)}</strong>
                      {selectedSourceCompany.tradeName !== legalEntityDisplayName(selectedSourceCompany) ? <small>Fantasia: {selectedSourceCompany.tradeName}</small> : null}
                      <small>{selectedSourceCompany.cnpj ?? "CNPJ nao informado"}</small>
                    </div>
                  ) : null}
                </FormGrid>
              )}
              {sourceDocuments.length ? (
                <div className="table">
                  <div className="table-head confirmation-source-grid"><span></span><span>NF</span><span>Empresa/Destinatario</span><span>Produto</span><span>Emissao</span><span>Sacas</span><span>Valor total</span></div>
                  {sourceDocuments.map((row) => {
                    const company = partnerLegalEntities.find((entity) => entity.id === row.document.partnerLegalEntityId);
                    return (
                      <div key={row.document.id} className="table-row confirmation-source-grid">
                        <span>
                          <input
                            type="checkbox"
                            checked={Boolean(selectedDocumentIds[row.document.id])}
                            disabled={!selectedDocumentIds[row.document.id] && selectedCount >= MAX_NOTES_PER_CONFIRMATION}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setSelectedDocumentIds((current) => {
                                const currentCount = Object.values(current).filter(Boolean).length;
                                if (checked && currentCount >= MAX_NOTES_PER_CONFIRMATION) {
                                  setMessage(`Limite atingido: selecione no máximo ${MAX_NOTES_PER_CONFIRMATION} notas por fechamento.`);
                                  return current;
                                }
                                return { ...current, [row.document.id]: checked };
                              });
                            }}
                            title={!selectedDocumentIds[row.document.id] && selectedCount >= MAX_NOTES_PER_CONFIRMATION
                              ? `Limite de ${MAX_NOTES_PER_CONFIRMATION} notas atingido`
                              : undefined}
                          />
                        </span>
                        <span>{row.document.documentNumber}</span>
                        <span>{company ? legalEntityDisplayName(company) : (fiscalDocumentCounterpartyNameFromSnapshot(row.document) ?? "Empresa nao vinculada")}</span>
                        <span>{row.productNames.join(", ") || "-"}</span>
                        <span>{formatDateBr(row.document.issueDate)}</span>
                        <span>{row.sacks.replace(".", ",")}</span>
                        <span>{formatCurrencyFromCents(row.document.totalAmountCents)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="Nenhuma nota encontrada"
                  description={sourceSearchMode === "corretor"
                    ? "Este cliente/corretor nao possui notas fiscais confirmadas dentro do periodo selecionado."
                    : sourceSearchMode === "numero"
                      ? "Digite parte do numero da nota pra buscar (independente de empresa ou cliente)."
                      : "Essa empresa/CNPJ nao possui notas fiscais confirmadas dentro do periodo selecionado. Confira o intervalo de datas ou clique em Mes atual."}
                />
              )}
              <div
                role="alert"
                style={{
                  marginTop: 12,
                  marginBottom: 10,
                  padding: "10px 12px",
                  border: "1px solid #d7a33d",
                  borderRadius: 8,
                  background: "#fff7df",
                  color: "#6b4a00",
                  fontWeight: 600
                }}
              >
                Atenção: cada fechamento aceita no máximo {MAX_NOTES_PER_CONFIRMATION} notas fiscais.
                Ao atingir o limite, as demais notas ficam bloqueadas até que uma nota seja desmarcada.
              </div>
              <div className="confirmation-source-stats">
                <span>{selectedCount}/{MAX_NOTES_PER_CONFIRMATION} nota(s) selecionada(s)</span>
                <span>Total de sacas: {selectedTotalSacks.replace(".", ",")}</span>
                <span>Valor medio: {formatCurrencyFromCents(Math.round(selectedAvgPricePerSack * 100))}/saca</span>
                <span>Valor total: {formatCurrencyFromCents(selectedTotalCents)}</span>
              </div>
              <div className="toolbar">
                <button
                  className="primary"
                  onClick={() => void createFromNotes()}
                  disabled={selectedCount === 0 || selectedCount > MAX_NOTES_PER_CONFIRMATION}
                >
                  Gerar fechamento das notas selecionadas
                </button>
              </div>
            </AdminBlock>
          )}
          {creationMode === "manual" && (
            <AdminBlock title="Criar fechamento sem nota fiscal">
              <p className="muted">Use quando o fechamento precisa ser assinado antes da emissão da nota fiscal. Informe quem está vendendo, os dados do negócio e gere o PDF normalmente.</p>
              <FormGrid>
                <SelectField
                  label="Tipo do negócio"
                  value={manualDealDirection}
                  onChange={(value) => {
                    setManualDealDirection(value as ConfirmationDealDirection);
                    setManualCounterpartyLegalEntityId("");
                  }}
                  options={[["SALE", "Venda da nossa empresa"], ["PURCHASE", "Compra para nossa empresa"]]}
                />
                <div className="confirmation-company-selected">
                  <span>{manualDealDirection === "PURCHASE" ? "Comprador" : "Vendedor"}</span>
                  <strong>{ownEntityName}</strong>
                  <small>Empresa/CNPJ próprio selecionado no topo</small>
                </div>
                <LegalEntityQuickSearch
                  label={manualDealDirection === "PURCHASE" ? "Empresa vendedora" : "Empresa compradora"}
                  value={manualCounterpartyLegalEntityId}
                  onChange={setManualCounterpartyLegalEntityId}
                  legalEntities={partnerLegalEntities}
                  placeholder="Digite o nome, fantasia ou CNPJ da empresa"
                />
              </FormGrid>
              <div className="manual-deal-items">
                <strong>Produtos do fechamento</strong>
                {manualItems.map((item, index) => {
                  const updateItem = (patch: Partial<typeof item>) => setManualItems((current) => current.map((row) => row.key === item.key ? { ...row, ...patch } : row));
                  const sacks = Number(item.quantity.trim().includes(",") ? item.quantity.trim().replace(/\./g, "").replace(",", ".") : item.quantity.trim());
                  const unit = Number(item.price.trim().includes(",") ? item.price.trim().replace(/\./g, "").replace(",", ".") : item.price.trim());
                  const lineTotal = Number.isFinite(sacks) && Number.isFinite(unit) && sacks > 0 && unit > 0 ? sacks * unit : null;
                  return (
                    <div className="manual-deal-items__row" key={item.key}>
                      <SelectField label={manualItems.length > 1 ? `Produto ${index + 1}` : "Produto"} value={item.productId} onChange={(value) => updateItem({ productId: value })} options={[["", "Selecione o produto"], ...products.map((product): [string, string] => [product.id, product.name])]} />
                      <TextField label="Sacas" value={item.quantity} onChange={(value) => updateItem({ quantity: value })} />
                      <TextField label="Preço por saca" value={item.price} onChange={(value) => updateItem({ price: value })} />
                      <span className="manual-deal-items__total">{lineTotal !== null ? lineTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"}</span>
                      {manualItems.length > 1 ? (
                        <button type="button" className="manual-deal-items__remove" aria-label={`Remover produto ${index + 1}`} onClick={() => setManualItems((current) => current.filter((row) => row.key !== item.key))}>Remover</button>
                      ) : <span />}
                    </div>
                  );
                })}
                <div className="manual-deal-items__actions">
                  {manualItems.length < MAX_MANUAL_ITEMS ? (
                    <button type="button" onClick={() => setManualItems((current) => [...current, { key: crypto.randomUUID(), productId: "", quantity: "", price: "" }])}>+ Adicionar produto</button>
                  ) : <span className="muted">Máximo de {MAX_MANUAL_ITEMS} produtos por fechamento.</span>}
                  <button className="primary" onClick={() => void createManual()}>Continuar para o fechamento</button>
                </div>
              </div>
            </AdminBlock>
          )}
        </>
      )}
      {tab === "Confirmacoes" && view === "detail" && detail && (
        <>
          <div className="page-title-row">
            <button onClick={() => { setView("list"); setDetail(null); setPreviewBase64(null); }}>&larr; Voltar para a lista</button>
          </div>
          <div ref={detailRef}>
          <AdminBlock title={`Detalhe ${detail.confirmation.confirmationNumber ?? detail.confirmation.temporaryReference}`}>
            <div className="confirmation-detail-columns">
              <div className="confirmation-detail-column">
                <div className="confirmation-parties-row">
                  {detail.parties.filter((party) => party.partyRole !== "ISSUER").map((party) => <ConfirmationPartyCard key={party.id} party={party} />)}
                </div>
                <FormGrid>
                  <LegalEntityQuickSearch label="Definir/alterar local de descarga" value={deliveryRecipientId} onChange={setDeliveryRecipientId} legalEntities={partnerLegalEntities} />
                  <button onClick={() => void setDeliveryRecipient()} disabled={!deliveryRecipientId}>Salvar local</button>
                  {resolveDealLocation(detail.parties, "DELIVERY_RECIPIENT").party ? <button onClick={() => void resetDealLocation("DELIVERY_RECIPIENT")}>Usar o mesmo do comprador</button> : null}
                </FormGrid>
                <p className="muted">No PDF, local de descarga: <strong>{dealLocationLabel("DELIVERY_RECIPIENT")}</strong></p>
                <FormGrid>
                  <LegalEntityQuickSearch label="Definir/alterar local de coleta" value={pickupLocationId} onChange={setPickupLocationId} legalEntities={partnerLegalEntities} />
                  <button onClick={() => void setPickupLocation()} disabled={!pickupLocationId}>Salvar local</button>
                  {resolveDealLocation(detail.parties, "PICKUP_LOCATION").party ? <button onClick={() => void resetDealLocation("PICKUP_LOCATION")}>Usar o mesmo do vendedor</button> : null}
                </FormGrid>
                <p className="muted">No PDF, local de coleta: <strong>{dealLocationLabel("PICKUP_LOCATION")}</strong></p>

                <h3>Dados manuais do documento</h3>
                <p className="muted">As alterações destes campos são salvas automaticamente ao gerar a prévia ou emitir o fechamento. A data do fechamento pode ser retroativa: ela sai no PDF como data de emissão e de negociação.</p>
                <FormGrid>
                  <DateInput label="Data do fechamento" value={documentDate} onChange={(event) => setDocumentDate(event.target.value)} />
                  <Textarea label="Local de descarga no PDF" rows={3} value={deliveryText} onChange={(event) => setDeliveryText(event.target.value)} />
                  <Textarea label="Condicao de pagamento" rows={3} value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} />
                  <Textarea label="Qualidade" rows={3} value={qualityTerms} onChange={(event) => setQualityTerms(event.target.value)} />
                  <Textarea label="Condicoes gerais" rows={3} value={generalTerms} onChange={(event) => setGeneralTerms(event.target.value)} />
                  <Textarea label="Observacoes" rows={3} value={publicNotes} onChange={(event) => setPublicNotes(event.target.value)} />
                  <button className="primary" onClick={() => void saveDocumentDetails()}>Salvar dados do documento</button>
                </FormGrid>

                <h3><HandshakeIcon /> Itens</h3>
                <ConfirmationItemsTable items={detail.items} />

                <h3>Corretagem e dados bancarios</h3>
                <p className="muted">{detailIsPurchaseForOwnCompany
                  ? "Neste fechamento de compra, os dados para deposito pertencem ao vendedor e serao exibidos como A combinar."
                  : "Preenchidos automaticamente pelo CNPJ proprio. Altere aqui quando este fechamento precisar de dados diferentes."}</p>
                <FormGrid>
                  <TextField label="Corretagem (%)" value={brokerageInput} onChange={setBrokerageInput} />
                  {!detailIsPurchaseForOwnCompany ? <>
                    <TextField label="Banco" value={bankName} onChange={setBankName} />
                    <TextField label="Codigo do banco" value={bankCode} onChange={setBankCode} />
                    <TextField label="Agencia" value={bankAgency} onChange={setBankAgency} />
                    <TextField label="Conta" value={bankAccount} onChange={setBankAccount} />
                    <TextField label="Tipo da conta" value={bankAccountType} onChange={setBankAccountType} />
                    <TextField label="Titular da conta" value={bankHolderName} onChange={setBankHolderName} />
                    <TextField label="CPF/CNPJ do titular" value={bankHolderDocument} onChange={setBankHolderDocument} />
                    <TextField label="Chave PIX" value={pixKey} onChange={setPixKey} />
                    <TextField label="Tipo da chave PIX" value={pixKeyType} onChange={setPixKeyType} />
                  </> : null}
                  <button onClick={() => void saveBankDetails()}>Salvar dados</button>
                </FormGrid>

                <h3>Clausulas</h3>
                {detail.clauses.length > 0 ? <ul>{detail.clauses.map((clause) => <li key={clause.id}>{clause.title ? `${clause.title} - ` : ""}{clause.clauseText}</li>)}</ul> : <p className="muted">Nenhuma clausula adicionada ainda.</p>}
                {clauses.length > 0 ? (
                  <div className="inline-actions">
                    <SelectField label="Adicionar clausula da biblioteca" value={clauseTemplateId} onChange={setClauseTemplateId} options={clauses.filter((item) => item.isActive).map((item) => [item.id, item.name])} />
                    <button disabled={!clauseTemplateId} onClick={() => void addClauseFromTemplate()}>Adicionar</button>
                  </div>
                ) : <p className="muted">Cadastre clausulas na aba "Clausulas" para poder anexa-las aqui.</p>}

                <div className="cards">
                  <article><span>Itens</span><strong>{detail.items.length}</strong></article>
                  <article><span>Notas</span><strong>{detail.fiscalDocuments.length}</strong></article>
                  <article><span>Operacoes</span><strong>{detail.operations.length}</strong></article>
                  <article><span>Versoes</span><strong>{detail.documents.length}</strong></article>
                  <article><span>Pendencias</span><strong>{detail.pendingIssues.length}</strong></article>
                </div>
                <LinkedDiscountLetters key={detail.confirmation.id} confirmationId={detail.confirmation.id} originalCents={detail.confirmation.totalCommercialAmountCents} />
                <div className="confirmation-issue-review">
                  <div className="section-title-row">
                    <div>
                      <h3>Revisao antes de emitir</h3>
                      <p className="muted">Confira os principais dados que vao para a previa e para o PDF definitivo.</p>
                    </div>
                    <span className="summary-pill">{detail.confirmation.confirmationNumber ?? detail.confirmation.temporaryReference}</span>
                  </div>
                  <div className="confirmation-review-grid">
                    <article><span>Vendedor</span><strong>{dealPartyName("SELLER")}</strong></article>
                    <article><span>Comprador</span><strong>{dealPartyName("BUYER")}</strong></article>
                    <article><span>Local de coleta</span><strong>{dealLocationLabel("PICKUP_LOCATION")}</strong></article>
                    <article><span>Local de descarga</span><strong>{dealLocationLabel("DELIVERY_RECIPIENT")}</strong></article>
                    <article><span>Notas selecionadas</span><strong>{detail.fiscalDocuments.map((doc) => `NF ${doc.documentNumber}`).join(", ") || "-"}</strong></article>
                    <article><span>Observacoes</span><strong>{publicNotes || "Sem observacoes"}</strong></article>
                    <article><span>Dados bancarios</span><strong>{detailIsPurchaseForOwnCompany ? "A combinar" : ([bankName, bankAgency ? `Ag. ${bankAgency}` : "", bankAccount ? `Conta ${bankAccount}` : "", bankHolderName ? `Titular ${bankHolderName}` : "", pixKey ? `PIX ${pixKey}` : ""].filter(Boolean).join(" · ") || "Nao informado")}</strong></article>
                  </div>
                  {detail.pendingIssues.length ? <p className="charge-blocked-note">Existem pendencias neste fechamento. Revise antes de emitir definitivamente.</p> : null}
                </div>
                <div className="actions">
                  {detailIsEditable ? <button onClick={() => void generatePreview()}>Salvar e gerar prévia</button> : null}
                  {detailIsEditable && certifiedEntityIds.has(detail.confirmation.ownLegalEntityId) ? <label className="inline-check confirmation-sign-check" title="Desmarque para emitir este fechamento sem a assinatura do certificado A1 da empresa"><input type="checkbox" checked={signDigitally} onChange={(event) => setSignDigitally(event.target.checked)} /> Assinar com o certificado digital</label> : null}
                  {detailIsEditable ? <button className="primary" onClick={() => void issue()}>{certifiedEntityIds.has(detail.confirmation.ownLegalEntityId) && !signDigitally ? "Salvar e emitir sem assinatura" : "Salvar e emitir fechamento"}</button> : null}
                  {detailStatus === "ISSUED" ? <button onClick={() => void markSentForSignature()} disabled={markingSentForSignature}>{markingSentForSignature ? "Marcando..." : "Enviada para assinatura"}</button> : null}
                  {detailStatus === "SENT_FOR_SIGNATURE" ? <span className="confirmation-sent-note">✓ Enviada para assinatura{detail.confirmation.sentForSignatureAt ? ` em ${formatDateBr(detail.confirmation.sentForSignatureAt.slice(0, 10))}` : ""}</span> : null}
                  {detailCanImportSigned ? <button onClick={() => void importSigned()}>Importar assinada</button> : null}
                  {detailCanCancel ? <button onClick={() => void cancelDeal()}>Cancelar</button> : null}
                  {detailCanReplace ? <button onClick={() => void replaceDeal()}>Substituir</button> : null}
                  {detailCanDelete ? <button className="danger-action" onClick={() => void deleteDeal()}>Excluir definitivamente</button> : null}
                </div>
                <div className="table">
                  <div className="table-head document-grid"><span>Versao</span><span>Tipo</span><span>Hash</span><span>Arquivo</span><span>Acoes</span></div>
                  {detail.documents.map((item) => <div key={item.id} className="table-row document-grid"><span>{item.versionNumber}</span><span>{item.documentType}</span><span>{item.fileHash.slice(0, 12)}</span><span>{item.originalFileName}</span><span><button onClick={() => void window.operationsCafe.openDealDocument(item.id)}>Abrir</button><button onClick={() => void window.operationsCafe.revealDealDocumentFolder(item.id)}>Pasta</button></span></div>)}
                </div>
              </div>
              <div className="confirmation-detail-column confirmation-preview-column">
                <h3>Previa do documento</h3>
                {previewBase64 ? (
                  <embed src={`data:application/pdf;base64,${previewBase64}`} type="application/pdf" className="confirmation-pdf-embed" />
                ) : (
                  <EmptyState title="Sem previa gerada" description="Clique em 'Salvar e gerar prévia' ou 'Salvar e emitir fechamento' para ver o documento aqui." />
                )}
              </div>
            </div>
          </AdminBlock>
          </div>
        </>
      )}
      {tab === "Clausulas" && <AdminBlock title="Biblioteca de Clausulas"><div className="actions"><button className="primary" onClick={() => void createClauseTemplate()}>Criar clausula</button></div><div className="table"><div className="table-head clause-grid"><span>Nome</span><span>Categoria</span><span>Titulo</span><span>Status</span><span>Acoes</span></div>{clauses.map((item) => <div key={item.id} className="table-row clause-grid"><span>{item.name}</span><span>{item.category}</span><span>{item.title ?? "-"}</span><span>{item.isActive ? "Ativa" : "Inativa"}</span><span><button onClick={() => void window.operationsCafe.duplicateDealClauseTemplate(item.id).then(() => load())}>Duplicar</button></span></div>)}</div></AdminBlock>}
      <Feedback message={message} />
    </section>
  );
}

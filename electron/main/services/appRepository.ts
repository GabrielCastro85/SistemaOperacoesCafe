import { IGNORED_IN_CHARGE_REASON } from "../../../src/shared/utils/operationLabels.js";
import { chargePeriodLabel } from "../../../src/shared/utils/chargeLabel.js";
import { chargeIssuerLabelFromNames, isOwnBrandName, ownEntityShortLabel, thirdPartyShortName } from "../../../src/shared/utils/chargeIssuerLabel.js";
import { companyGroupOf, PRINCIPAL_COMPANY_GROUP } from "../../../src/shared/utils/companyGroups.js";
import { transferOverLimitMessage, transferUnavailableMessage } from "../../../src/shared/utils/transferReconciliationUsage.js";
import type Database from "better-sqlite3";
import log from "electron-log/main.js";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join as joinPath } from "node:path";
import { deterministicUuid } from "./deterministicId.js";
import { buildZip, safeFileName, storeFiscalDocumentAttachment } from "./fiscalDocumentFiles.js";
import { buildDanfePdf } from "./danfePdf.js";
import { isPackagingDocument, isPackagingXmlItem, PACKAGING_OVERRIDE_PREFIX, PACKAGING_PENDING_NOTE, packagingOverrideReason, removePendingNote } from "../../../src/shared/utils/packagingBilling.js";
import { buildPeriodComparisonReport, periodComparisonInputSchema, type ComparisonSaleRow } from "./periodComparison.js";
import type { PeriodComparisonReport } from "../../../src/shared/utils/periodComparison.js";
import {
  legalEntityInputSchema,
  locationInputSchema,
  organizationInputSchema,
  businessPartnerInputSchema,
  mergeBusinessPartnerDuplicateInputSchema,
  partnerLegalEntityInputSchema,
  partnerContactInputSchema,
  productInputSchema,
  billingProfileInputSchema,
  serviceRateRuleInputSchema,
  resolveRateInputSchema,
  purchaseRateRuleInputSchema,
  resolvePurchaseRateInputSchema,
  fiscalDocumentInputSchema,
  fiscalDocumentReturnInputSchema,
  fiscalDocumentTriangulationInputSchema,
  fiscalDocumentItemInputSchema,
  operationInputSchema,
  spreadsheetMappingTemplateInputSchema,
  spreadsheetImportJobInputSchema,
  spreadsheetImportRowInputSchema,
  partnerAliasInputSchema,
  xmlImportJobInputSchema,
  xmlImportFileInputSchema,
  xmlImportResolutionSchema,
  productAliasInputSchema,
  operationClassificationRuleInputSchema,
  suggestChargePeriodsInputSchema,
  eligibleOperationsInputSchema,
  partnerRateSummaryInputSchema,
  clientChargeDraftInputSchema,
  clientChargeAdjustmentInputSchema,
  clientLedgerEntryInputSchema,
  creditAllocationInputSchema,
  clientPaymentInputSchema,
  paymentAllocationInputSchema,
  expenseCategoryInputSchema,
  costCenterInputSchema,
  financialAccountInputSchema,
  accountPayableInputSchema,
  accountPayableAllocationInputSchema,
  eligiblePurchaseOperationsInputSchema,
  supplierPurchaseSummaryInputSchema,
  generatePurchaseSettlementInputSchema,
  payableRecurringTemplateInputSchema,
  payableInstallmentGroupInputSchema,
  payablePaymentInputSchema,
  payablePaymentAllocationInputSchema,
  addPayableAttachmentInputSchema,
  addPayablePaymentAttachmentInputSchema,
  financialReportInputSchema,
  financialReportFiltersSchema,
  confirmationReportInputSchema,
  dealClauseTemplateInputSchema,
  dealConfirmationClauseInputSchema,
  dealConfirmationDraftInputSchema,
  dealConfirmationItemInputSchema,
  dealConfirmationListFiltersSchema,
  dealConfirmationPartyInputSchema,
  dealConfirmationSignerInputSchema,
  dealConfirmationSourceInputSchema,
  dealConfirmationTemplateInputSchema,
  dealConfirmationUpdateSchema,
  dealPaymentTermInputSchema,
  dealSignatureStatusSchema,
  signedDealDocumentInputSchema,
  saveInstallationProfileSchema,
  updateInstallationProfileSchema
} from "../../../src/shared/schemas/domainSchemas.js";
import type {
  ActiveContext,
  BootstrapData,
  BusinessPartner,
  BusinessPartnerLegalEntity,
  BusinessPartnerRole,
  ClientBillingProfile,
  InstallationProfile,
  LegalEntity,
  Location,
  PartnerContact,
  Product,
  ResolveRateResult,
  ServiceRateRule,
  PurchaseRateRule,
  AccountPayableOperation,
  OperationScope,
  FiscalDocument,
  FiscalDocumentDetail,
  FiscalDocumentStatus,
  FiscalDocumentItem,
  Operation,
  SpreadsheetImportJob,
  SpreadsheetImportRow,
  SpreadsheetMappingTemplate,
  PartnerAlias,
  XmlImportJob,
  XmlImportFile,
  FiscalDocumentEvent,
  WarehouseMovement,
  WarehouseSummary,
  ProductAlias,
  OperationClassificationRule,
  FiscalDocumentMergeHistory,
  ClientCharge,
  ClientChargeDetail,
  ClientLedgerEntry,
  ClientPayment,
  BillingSummary,
  TransferReconciliation,
  TransferReconciliationDetail,
  TransferReconciliationAvailableInvoice,
  TransferReconciliationInvoiceUsage,
  InvoiceReceiptDraft,
  InvoiceReceiptInvoice,
  InvoiceReceiptMode,
  InvoiceReceiptParty,
  TransferReconciliationClientBalance,
  TransferReconciliationInvoice,
  TransferReconciliationPayment,
  DashboardAlerts,
  PartnerRateSummaryRow,
  ExpenseCategory,
  CostCenter,
  FinancialAccount,
  AccountPayable,
  AccountPayableDetail,
  PayableRecurringTemplate,
  PayableInstallmentGroup,
  PayablePayment,
  PayableDocumentAttachment,
  FinancialReportGeneration,
  FinancialReportPreview,
  FinancialReportFilters,
  FinancialSummary,
  ConfirmationReportGeneration,
  ConfirmationReportFilters,
  DealClauseTemplate,
  DealConfirmation,
  DealConfirmationClause,
  DealConfirmationDetail,
  DealConfirmationDocumentVersion,
  DealConfirmationItem,
  DealConfirmationParty,
  DealConfirmationSigner,
  DealConfirmationStatus,
  DealConfirmationSummary,
  DealConfirmationTemplate,
  DealPaymentTerm,
  DealPartyRole,
  DealPartySnapshot,
  Organization,
  OrganizationListItem,
  CompanyPeriodNoteRow,
  CompanyPeriodNotesResult,
  ReceivedContract,
  ReceivedContractDetail,
  SkippedXmlNote, FiscalDocumentAttachment, FiscalDocumentAttachmentKind, NfeConsultRow, NfeConsultSearchResult, NfeDossier, NfeDossierDeal, CollectorDocumentInfo, CollectorDocumentsProvider, NfeDossierMdfe } from "../../../src/shared/types/domain.js";
import { formatCurrencyFromCents, isValidCnpj } from "../../../src/shared/utils/format.js";
import { CHARGE_BANK_FIELD_LABELS } from "../../../src/shared/utils/chargeBankDetails.js";
import {
  mapBusinessPartner,
  mapBusinessPartnerLegalEntity,
  mapClientBillingProfile,
  mapInstallationProfile,
  mapLegalEntity,
  mapLocation,
  mapOrganization,
  mapPartnerContact,
  mapProduct,
  mapServiceRateRule,
  mapPurchaseRateRule,
  mapAccountPayableOperation,
  mapOperationRateHistory,
  mapFiscalDocument,
  mapFiscalDocumentItem,
  mapOperation,
  mapSpreadsheetMappingTemplate,
  mapSpreadsheetImportJob,
  mapSpreadsheetImportRow,
  mapPartnerAlias,
  mapXmlImportJob,
  mapXmlImportFile,
  mapFiscalDocumentEvent,
  mapProductAlias,
  mapOperationClassificationRule,
  mapFiscalDocumentMergeHistory,
  mapFiscalDocumentReturn,
  mapClientCharge,
  mapClientChargeOperation,
  mapClientChargeAdjustment,
  mapClientLedgerEntry,
  mapClientCreditAllocation,
  mapClientPayment,
  mapClientPaymentAllocation,
  mapChargeDocumentVersion,
  mapExpenseCategory,
  mapCostCenter,
  mapFinancialAccount,
  mapAccountPayable,
  mapAccountPayableAllocation,
  mapPayableRecurringTemplate,
  mapPayableInstallmentGroup,
  mapPayablePayment,
  mapPayablePaymentAllocation,
  mapPayableStatusHistory,
  mapPayableDocumentAttachment,
  mapFinancialReportGeneration,
  mapDealClauseTemplate,
  mapDealConfirmation,
  mapDealConfirmationClause,
  mapDealConfirmationDocumentVersion,
  mapDealConfirmationItem,
  mapDealConfirmationParty,
  mapDealConfirmationSigner,
  mapDealConfirmationStatusHistory,
  mapDealConfirmationTemplate,
  mapDealPaymentTerm
} from "../database/mappers.js";
import { decimalTextToScaled, divideDecimalText, multiplyDecimalByCents, multiplyDecimalText, normalizeDecimalText, sumDecimalTexts } from "../../../src/shared/utils/decimal.js";
import { buildChargeCtePdf, buildChargeCteWorkbook, buildChargePdf, buildChargeWorkbook, generateChargeDocuments } from "./chargeDocuments.js";
import { CTE_SHEET_EMPTY_MESSAGE, groupCteNotes, type ChargeCteData } from "./chargeCteSheet.js";
import { generatePaymentReceiptDocuments } from "./paymentReceiptDocuments.js";
import { generateFinancialReportFile, storePayableAttachment } from "./financialFiles.js";
import { generateDealConfirmationPdf, generateDealConfirmationReportFile, storeSignedDealConfirmationPdf } from "./dealConfirmationFiles.js";
import { certificateStampLines, getCertificate, listCertificates, loadCertificateSigner, removeCertificate, saveCertificate, signPdfWithCertificate, type CertificateInfo } from "./certificateSigning.js";
import { countExistingSignatures, signPdfIncrementally } from "./incrementalPdfSigning.js";
import type { AppDirectories, ChargeCteSheetInfo, DealConfirmationSequenceStatus } from "../../../src/shared/types/domain.js";
import { CTE_RECEIVABLE_CHARGE_NOTE } from "../../../src/shared/utils/chargeCte.js";

const LEGAL_ENTITY_CHARGE_BANK_COLUMNS = CHARGE_BANK_FIELD_LABELS.map(([field]) => [field, field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)] as const);

type DbRecord = Record<string, unknown>;

// Codigo IBGE da UF (2 primeiros numeros da chave de acesso da NF-e).
const UF_BY_IBGE_CODE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE", "24": "RN",
  "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC",
  "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF"
};
type DealItemInput = ReturnType<typeof dealConfirmationItemInputSchema.parse> & { totalAmountCents?: number | null };

type DealPartySnapshotBase = Omit<DealPartySnapshot, "representativeName" | "role">;

// "ICMS ... RECOLHIDO INTEGRALMENTE" nas informacoes complementares da NF-e.
export function isIcmsFullyCollectedText(value: string): boolean {
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ");
  return /ICMS[^.]{0,120}RECOLHID[OA] INTEGRALMENTE/.test(normalized);
}

export class AppRepository {
  constructor(private readonly db: Database.Database, private readonly directories?: AppDirectories) {
    this.repairLegacyReferencedCoffeeProducts();
  }


  /** Descobre, via PRAGMA foreign_key_list, toda tabela/coluna que referencia `referencedTable(id)` (inclui auto-referencia, ex: expense_categories.parent_category_id). */
  private findColumnsReferencing(referencedTable: string): Array<{ table: string; column: string }> {
    const tables = (this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((row) => row.name);
    const result: Array<{ table: string; column: string }> = [];
    for (const table of tables) {
      const foreignKeys = this.db.prepare(`PRAGMA foreign_key_list(${table})`).all() as Array<{ table: string; from: string }>;
      for (const fk of foreignKeys) {
        if (fk.table === referencedTable) result.push({ table, column: fk.from });
      }
    }
    return result;
  }

  getBootstrapData(version: string): BootstrapData {
    return {
      version,
      profile: this.getInstallationProfile(),
      organizations: this.listOrganizations({ status: "active" }),
      legalEntities: this.listLegalEntities({ status: "active" }),
      locations: this.listLocations({ status: "active" })
    };
  }

  listOrganizations(filters: { search?: string; status?: "active" | "inactive" | "all" } = {}): OrganizationListItem[] {
    const rows = this.db
      .prepare(
        `SELECT o.*,
          (SELECT COUNT(*) FROM legal_entities le WHERE le.organization_id = o.id) AS legal_entity_count,
          (SELECT COUNT(*) FROM locations l WHERE l.organization_id = o.id) AS location_count
         FROM organizations o
         ORDER BY o.name`
      )
      .all() as DbRecord[];
    return rows
      .map((row) => ({
        ...mapOrganization(row),
        legalEntityCount: Number(row.legal_entity_count ?? 0),
        locationCount: Number(row.location_count ?? 0)
      }))
      .filter((item) => this.matchesStatus(item.isActive, filters.status))
      .filter((item) => this.matchesSearch([item.name, item.displayName, item.slug], filters.search))
      .filter((item) => this.isOrganizationAllowed(item.id));
  }

  getOrganization(id: string): Organization {
    const row = this.db.prepare("SELECT * FROM organizations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) {
      throw new Error("Organizacao nao encontrada.");
    }
    const organization = mapOrganization(row);
    if (!this.isOrganizationAllowed(organization.id)) {
      throw new Error("Organizacao nao autorizada para esta instalacao.");
    }
    return organization;
  }

  async createOrganization(input: unknown): Promise<Organization> {
    const data = organizationInputSchema.parse(input);
    this.assertUniqueSlug(data.slug);
    const now = new Date().toISOString();
    const id = randomUUID();
    const row: DbRecord = {
      id, name: data.name, slug: data.slug, display_name: data.displayName, app_display_name: data.appDisplayName,
      description: data.description ?? null, logo_path: data.logoPath ?? null, compact_logo_path: data.compactLogoPath ?? null,
      icon_path: data.iconPath ?? null, primary_color: data.primaryColor, secondary_color: data.secondaryColor,
      accent_color: data.accentColor, theme_mode: data.themeMode, is_active: data.isActive, created_at: now, updated_at: now
    };
    this.upsertLocalRow("organizations", row);
    return this.getOrganization(id);
  }

  async updateOrganization(id: string, input: unknown): Promise<Organization> {
    this.getOrganization(id);
    const data = organizationInputSchema.parse(input);
    this.assertUniqueSlug(data.slug, id);
    const row: DbRecord = {
      id, name: data.name, slug: data.slug, display_name: data.displayName, app_display_name: data.appDisplayName,
      description: data.description ?? null, logo_path: data.logoPath ?? null, compact_logo_path: data.compactLogoPath ?? null,
      icon_path: data.iconPath ?? null, primary_color: data.primaryColor, secondary_color: data.secondaryColor,
      accent_color: data.accentColor, theme_mode: data.themeMode, is_active: data.isActive, updated_at: new Date().toISOString()
    };
    this.patchLocalRow("organizations", id, row);
    return this.getOrganization(id);
  }

  async updateOrganizationBranding(id: string, paths: Partial<Pick<Organization, "logoPath" | "compactLogoPath" | "iconPath">>): Promise<Organization> {
    const organization = this.getOrganization(id);
    const patch: DbRecord = {
      logo_path: paths.logoPath ?? organization.logoPath,
      compact_logo_path: paths.compactLogoPath ?? organization.compactLogoPath,
      icon_path: paths.iconPath ?? organization.iconPath,
      updated_at: new Date().toISOString()
    };
    this.patchLocalRow("organizations", id, patch);
    return this.getOrganization(id);
  }

  async updateOrganizationColors(id: string, colors: Partial<Pick<Organization, "primaryColor" | "secondaryColor" | "accentColor">>): Promise<Organization> {
    const organization = this.getOrganization(id);
    const hex = /^#[0-9A-Fa-f]{6}$/;
    for (const [key, value] of Object.entries(colors)) {
      if (value !== undefined && !hex.test(value)) throw new Error(`Cor invalida em ${key}: use o formato #RRGGBB.`);
    }
    const patch: DbRecord = {
      primary_color: colors.primaryColor ?? organization.primaryColor,
      secondary_color: colors.secondaryColor ?? organization.secondaryColor,
      accent_color: colors.accentColor ?? organization.accentColor,
      updated_at: new Date().toISOString()
    };
    this.patchLocalRow("organizations", id, patch);
    return this.getOrganization(id);
  }

  async activateOrganization(id: string): Promise<Organization> {
    this.getOrganization(id);
    const patch: DbRecord = { is_active: true, updated_at: new Date().toISOString() };
    this.patchLocalRow("organizations", id, patch);
    return this.getOrganization(id);
  }

  async deactivateOrganization(id: string, replacementOrganizationId?: string): Promise<Organization> {
    const profile = this.getInstallationProfile();
    const organization = this.getOrganization(id);
    const activeAllowed = this.listOrganizations({ status: "active" }).filter((item) => item.id !== id);
    if (activeAllowed.length === 0) {
      throw new Error("Nao e permitido deixar todas as organizacoes autorizadas inativas.");
    }
    if (profile?.defaultOrganizationId === id) {
      if (!replacementOrganizationId) {
        throw new Error("Selecione uma organizacao substituta antes de desativar a organizacao ativa.");
      }
      this.updateInstallationProfile({
        ...profile,
        defaultOrganizationId: replacementOrganizationId,
        defaultLegalEntityId: null,
        confirmVariantChange: false
      });
    }
    const patch: DbRecord = { is_active: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("organizations", organization.id, patch);
    return this.getOrganization(id);
  }

  /**
   * Exclusao DE VERDADE (nao arquivamento) -- diferente de deleteBusinessPartner
   * (que arquiva por decisao consciente, ver comentario la'), esta existe
   * especificamente pra remover cadastro de teste/erro que nunca teve
   * nenhuma nota, operacao ou cobranca de verdade vinculada. So' funciona
   * quando a organizacao esta 100% vazia (sem nenhum CNPJ, local, parceiro ou
   * produto) -- qualquer coisa vinculada bloqueia a exclusao com erro claro,
   * pra nunca arriscar apagar dado real por engano.
   */
  async deleteOrganization(id: string): Promise<void> {
    this.getOrganization(id);
    const profile = this.getInstallationProfile();
    if (profile?.defaultOrganizationId === id) {
      throw new Error("Esta organizacao esta ativa nesta instalacao. Troque para outra organizacao antes de excluir.");
    }
    this.assertEmptyFor([
      ["legal_entities", "organization_id"],
      ["locations", "organization_id"],
      ["business_partners", "organization_id"],
      ["products", "organization_id"],
      ["xml_import_jobs", "organization_id"],
      ["service_rate_rules", "organization_id"],
      ["fiscal_documents", "organization_id"],
      ["operations", "organization_id"],
      ["client_charges", "organization_id"],
      ["deal_confirmations", "organization_id"]
    ], id, "esta organizacao");
    this.db.prepare("DELETE FROM organizations WHERE id = ?").run(id);
  }

  /**
   * Lanca erro se QUALQUER uma das tabelas/colunas informadas tiver ao menos
   * uma linha apontando pro id -- guarda comum das exclusoes reais (ver
   * deleteOrganization/deleteLegalEntity/permanentlyDeleteBusinessPartner).
   */
  private assertEmptyFor(checks: Array<[string, string]>, id: string, subject: string): void {
    for (const [table, column] of checks) {
      const row = this.db.prepare(`SELECT COUNT(*) c FROM ${table} WHERE ${column} = ?`).get(id) as { c: number };
      if (row.c > 0) {
        throw new Error(`Nao e possivel excluir ${subject}: ainda existem registros em "${table}" vinculados. Remova ou desative-os primeiro.`);
      }
    }
  }

  /**
   * Grava uma linha COMPLETA na copia local (SQLite) de uma tabela de
   * referencia compartilhada -- upsert de verdade (insere se novo, ex: sync
   * puxando uma linha criada em outro PC; substitui se ja existe). So' aceita
   * linha completa porque o INSERT do upsert precisa satisfazer as colunas
   * NOT NULL da tabela mesmo quando cai no ramo de UPDATE.
   */
  // app_users e' a unica tabela onde exclusao precisa mesmo propagar pros
  // outros PCs (ver AuthService.deleteUser/pushUserDeletionToShared em
  // security.ts) -- como um pull incremental por updated_at nao tem como
  // detectar "essa linha sumiu do Postgres", a exclusao marca deleted_at em
  // vez de apagar de verdade la'. Quando essa linha marcada chega aqui pelo
  // pull, replica a mesma exclusao em cascata que o PC de origem fez
  // localmente, em vez de reviver o usuario com um upsert comum.
  private cascadeDeleteUserLocally(userId: string): void {
    // Mesmo motivo do AuthService.deleteUser (audit_events referencia
    // local_sessions/app_users sem CASCADE) -- desvincula antes de apagar.
    this.db.prepare("UPDATE audit_events SET session_id = NULL WHERE session_id IN (SELECT id FROM local_sessions WHERE user_id = ?)").run(userId);
    this.db.prepare("UPDATE audit_events SET actor_user_id = NULL WHERE actor_user_id = ?").run(userId);
    this.db.prepare("UPDATE backup_jobs SET created_by_user_id = NULL WHERE created_by_user_id = ?").run(userId);
    this.db.prepare("UPDATE restore_jobs SET executed_by_user_id = NULL WHERE executed_by_user_id = ?").run(userId);
    this.db.prepare("UPDATE integrity_check_runs SET created_by_user_id = NULL WHERE created_by_user_id = ?").run(userId);
    this.db.prepare("DELETE FROM user_role_legal_entity_access WHERE user_id = ?").run(userId);
    this.db.prepare("DELETE FROM local_sessions WHERE user_id = ?").run(userId);
    this.db.prepare("DELETE FROM user_password_history WHERE user_id = ?").run(userId);
    this.db.prepare("DELETE FROM user_credentials WHERE user_id = ?").run(userId);
    this.db.prepare("DELETE FROM user_role_assignments WHERE user_id = ?").run(userId);
    this.db.prepare("DELETE FROM app_users WHERE id = ?").run(userId);
  }

  private upsertLocalRow(table: string, row: DbRecord): void {
    if (table === "app_users" && row.deleted_at) {
      this.cascadeDeleteUserLocally(String(row.id));
      return;
    }
    const normalized: DbRecord = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key] = typeof value === "boolean" ? (value ? 1 : 0) : value;
    }
    const columns = Object.keys(normalized);
    const placeholders = columns.map((c) => `@${c}`).join(", ");
    // business_partner_roles e' a unica tabela onde o Postgres gera seu proprio
    // id (ver comentario em pushAllLocalReferenceDataToShared/insertRow) --
    // isso significa que o id que chega aqui puxando do Supabase pode ser
    // DIFERENTE do id que este PC (ou outro) usou quando criou a mesma role
    // localmente antes dela sincronizar. Mirar o upsert em `id` nesse caso faz
    // um INSERT novo em vez de atualizar a linha existente, violando o indice
    // unico (business_partner_id, role) -- precisa mirar a chave natural, igual
    // ja e' feito no lado de empurrar (push) pra essa mesma tabela.
    const conflictTarget = table === "business_partner_roles" ? "business_partner_id, role" : "id";
    const updates = columns.filter((c) => !conflictTarget.split(", ").includes(c)).map((c) => `${c} = excluded.${c}`).join(", ");
    this.db.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ON CONFLICT(${conflictTarget}) DO UPDATE SET ${updates}`).run(normalized);
  }

  /**
   * Atualiza so' os campos informados numa linha que ja sabemos existir
   * localmente (ex: activate/deactivate, branding) -- UPDATE simples, sem as
   * exigencias de NOT NULL de um INSERT.
   */
  private patchLocalRow(table: string, id: string, patch: DbRecord): void {
    const normalized: DbRecord = {};
    for (const [key, value] of Object.entries(patch)) {
      normalized[key] = typeof value === "boolean" ? (value ? 1 : 0) : value;
    }
    const columns = Object.keys(normalized);
    const assignments = columns.map((c) => `${c} = @${c}`).join(", ");
    this.db.prepare(`UPDATE ${table} SET ${assignments} WHERE id = @id`).run({ ...normalized, id });
  }


  listLegalEntities(filters: { search?: string; organizationId?: string; state?: string; status?: "active" | "inactive" | "all" } = {}): LegalEntity[] {
    return (this.db.prepare("SELECT * FROM legal_entities ORDER BY trade_name").all() as DbRecord[])
      .map(mapLegalEntity)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.state || item.state === filters.state)
      .filter((item) => this.matchesStatus(item.isActive, filters.status))
      .filter((item) => this.matchesSearch([item.tradeName, item.legalName, item.cnpj ?? ""], filters.search));
  }

  getLegalEntity(id: string): LegalEntity {
    const row = this.db.prepare("SELECT * FROM legal_entities WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) {
      throw new Error("CNPJ nao encontrado.");
    }
    const entity = mapLegalEntity(row);
    if (!this.isOrganizationAllowed(entity.organizationId)) {
      throw new Error("CNPJ nao autorizado para esta instalacao.");
    }
    return entity;
  }

  async createLegalEntity(input: unknown): Promise<LegalEntity> {
    const data = legalEntityInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    this.assertValidLegalEntity(data);
    const row = this.buildLegalEntityRow(data);
    this.upsertLocalRow("legal_entities", row);
    return this.getLegalEntity(String(row.id));
  }

  private buildLegalEntityRow(data: ReturnType<typeof legalEntityInputSchema.parse>, id: string = randomUUID()): DbRecord {
    const now = new Date().toISOString();
    return {
      id, organization_id: data.organizationId, legal_name: data.legalName, trade_name: data.tradeName, cnpj: data.cnpj,
      state_registration: data.stateRegistration, municipal_registration: data.municipalRegistration, email: data.email,
      phone: data.phone, address_line: data.addressLine, address_number: data.addressNumber, address_complement: data.addressComplement,
      district: data.district, city: data.city, state: data.state, postal_code: data.postalCode, document_prefix: data.documentPrefix,
      default_bank_name: data.defaultBankName, default_bank_code: data.defaultBankCode, default_bank_agency: data.defaultBankAgency,
      default_bank_account: data.defaultBankAccount, default_bank_account_type: data.defaultBankAccountType,
      default_bank_holder_name: data.defaultBankHolderName, default_bank_holder_document: data.defaultBankHolderDocument,
      default_pix_key: data.defaultPixKey, default_pix_key_type: data.defaultPixKeyType,
      default_payment_terms: data.defaultPaymentTerms, default_delivery_terms: data.defaultDeliveryTerms,
      default_confirmation_notes: data.defaultConfirmationNotes,
      charge_bank_name: data.chargeBankName ?? null,
      charge_bank_code: data.chargeBankCode ?? null,
      charge_bank_agency: data.chargeBankAgency ?? null,
      charge_bank_account: data.chargeBankAccount ?? null,
      charge_bank_account_type: data.chargeBankAccountType ?? null,
      charge_bank_holder_name: data.chargeBankHolderName ?? null,
      charge_bank_holder_document: data.chargeBankHolderDocument ?? null,
      charge_pix_key: data.chargePixKey ?? null,
      charge_pix_key_type: data.chargePixKeyType ?? null,
      is_draft: data.isDraft, is_active: data.isActive, created_at: now, updated_at: now
    };
  }

  /**
   * Cria um CNPJ so' localmente, sem empurrar pro Supabase -- usado apenas
   * pela criacao automatica de CNPJ "terceirizado" durante importacao de XML
   * (getOrCreateThirdPartyLegalEntityFromXml), que roda dentro de uma
   * transacao SQLite sincrona (this.db.transaction) e por isso nao pode
   * conter nenhum await. Fica local ate' a importacao de XML virar RPC do
   * Postgres (nesse ponto o insert de CNPJ terceirizado passa a ser so' mais
   * uma linha de SQL dentro da propria RPC, sem essa tensao sync/async).
   */
  private createLegalEntityLocalOnly(input: unknown, id?: string): LegalEntity {
    const data = legalEntityInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    this.assertValidLegalEntity(data);
    const row = id ? this.buildLegalEntityRow(data, id) : this.buildLegalEntityRow(data);
    this.upsertLocalRow("legal_entities", row);
    return this.getLegalEntity(String(row.id));
  }

  async updateLegalEntity(id: string, input: unknown): Promise<LegalEntity> {
    this.getLegalEntity(id);
    const data = legalEntityInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    this.assertValidLegalEntity(data, id);
    const row: DbRecord = {
      id, organization_id: data.organizationId, legal_name: data.legalName, trade_name: data.tradeName, cnpj: data.cnpj,
      state_registration: data.stateRegistration, municipal_registration: data.municipalRegistration, email: data.email,
      phone: data.phone, address_line: data.addressLine, address_number: data.addressNumber, address_complement: data.addressComplement,
      district: data.district, city: data.city, state: data.state, postal_code: data.postalCode, document_prefix: data.documentPrefix,
      default_bank_name: data.defaultBankName, default_bank_code: data.defaultBankCode, default_bank_agency: data.defaultBankAgency,
      default_bank_account: data.defaultBankAccount, default_bank_account_type: data.defaultBankAccountType,
      default_bank_holder_name: data.defaultBankHolderName, default_bank_holder_document: data.defaultBankHolderDocument,
      default_pix_key: data.defaultPixKey, default_pix_key_type: data.defaultPixKeyType,
      default_payment_terms: data.defaultPaymentTerms, default_delivery_terms: data.defaultDeliveryTerms,
      default_confirmation_notes: data.defaultConfirmationNotes,
      is_draft: data.isDraft, is_active: data.isActive, updated_at: new Date().toISOString()
    };
    for (const [field, column] of LEGAL_ENTITY_CHARGE_BANK_COLUMNS) if (data[field] !== undefined) row[column] = data[field];
    this.patchLocalRow("legal_entities", id, row);
    return this.getLegalEntity(id);
  }

  async activateLegalEntity(id: string): Promise<LegalEntity> {
    const entity = this.getLegalEntity(id);
    if (!entity.cnpj || !isValidCnpj(entity.cnpj)) {
      throw new Error("CNPJ valido e obrigatorio para ativar o cadastro.");
    }
    const patch: DbRecord = { is_active: true, is_draft: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("legal_entities", id, patch);
    return this.getLegalEntity(id);
  }

  async deactivateLegalEntity(id: string, replacementLegalEntityId?: string): Promise<LegalEntity> {
    const entity = this.getLegalEntity(id);
    const profile = this.getInstallationProfile();
    if (profile?.defaultLegalEntityId === id) {
      if (!replacementLegalEntityId) {
        throw new Error("Selecione outro CNPJ ativo antes de desativar o CNPJ ativo.");
      }
      const replacement = this.getLegalEntity(replacementLegalEntityId);
      if (!replacement.isActive || replacement.organizationId !== entity.organizationId) {
        throw new Error("CNPJ substituto invalido.");
      }
      this.updateInstallationProfile({ ...profile, defaultLegalEntityId: replacementLegalEntityId });
    }
    const patch: DbRecord = { is_active: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("legal_entities", id, patch);
    return this.getLegalEntity(id);
  }

  /** Exclusao de verdade -- mesma logica/motivo de deleteOrganization, ver comentario la'. */
  async deleteLegalEntity(id: string): Promise<void> {
    this.getLegalEntity(id);
    const profile = this.getInstallationProfile();
    if (profile?.defaultLegalEntityId === id) {
      throw new Error("Este CNPJ esta ativo nesta instalacao. Troque para outro CNPJ antes de excluir.");
    }
    this.assertEmptyFor([
      ["fiscal_documents", "own_legal_entity_id"],
      ["fiscal_documents", "partner_legal_entity_id"],
      ["operations", "own_legal_entity_id"],
      ["client_charges", "own_legal_entity_id"],
      ["document_sequences", "own_legal_entity_id"],
      ["service_rate_rules", "own_legal_entity_id"],
      ["service_rate_rules", "counterparty_partner_legal_entity_id"],
      ["deal_confirmations", "own_legal_entity_id"],
      ["deal_confirmation_parties", "own_legal_entity_id"]
    ], id, "este CNPJ");
    this.db.prepare("DELETE FROM legal_entities WHERE id = ?").run(id);
  }

  listLocations(filters: { search?: string; organizationId?: string; legalEntityId?: string; type?: string; status?: "active" | "inactive" | "all" } = {}): Location[] {
    return (this.db.prepare("SELECT * FROM locations ORDER BY name").all() as DbRecord[])
      .map(mapLocation)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.legalEntityId || item.legalEntityId === filters.legalEntityId)
      .filter((item) => !filters.type || item.type === filters.type)
      .filter((item) => this.matchesStatus(item.isActive, filters.status))
      .filter((item) => this.matchesSearch([item.name, item.city ?? ""], filters.search));
  }

  getLocation(id: string): Location {
    const row = this.db.prepare("SELECT * FROM locations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) {
      throw new Error("Local nao encontrado.");
    }
    const location = mapLocation(row);
    if (!this.isOrganizationAllowed(location.organizationId)) {
      throw new Error("Local nao autorizado para esta instalacao.");
    }
    return location;
  }

  async createLocation(input: unknown): Promise<Location> {
    const data = locationInputSchema.parse(input);
    this.assertValidLocation(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, legal_entity_id: data.legalEntityId, name: data.name, type: data.type,
      description: data.description, address_line: data.addressLine, address_number: data.addressNumber,
      address_complement: data.addressComplement, district: data.district, city: data.city, state: data.state,
      postal_code: data.postalCode, is_active: data.isActive, created_at: now, updated_at: now
    };
    this.upsertLocalRow("locations", row);
    return this.getLocation(id);
  }

  async updateLocation(id: string, input: unknown): Promise<Location> {
    this.getLocation(id);
    const data = locationInputSchema.parse(input);
    this.assertValidLocation(data);
    const row: DbRecord = {
      id, organization_id: data.organizationId, legal_entity_id: data.legalEntityId, name: data.name, type: data.type,
      description: data.description, address_line: data.addressLine, address_number: data.addressNumber,
      address_complement: data.addressComplement, district: data.district, city: data.city, state: data.state,
      postal_code: data.postalCode, is_active: data.isActive, updated_at: new Date().toISOString()
    };
    this.patchLocalRow("locations", id, row);
    return this.getLocation(id);
  }

  async activateLocation(id: string): Promise<Location> {
    this.getLocation(id);
    const patch: DbRecord = { is_active: true, updated_at: new Date().toISOString() };
    this.patchLocalRow("locations", id, patch);
    return this.getLocation(id);
  }

  async deactivateLocation(id: string): Promise<Location> {
    this.getLocation(id);
    const patch: DbRecord = { is_active: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("locations", id, patch);
    return this.getLocation(id);
  }

  listBusinessPartners(filters: { search?: string; role?: BusinessPartnerRole; organizationId?: string; status?: "active" | "inactive" | "all" } = {}): BusinessPartner[] {
    return (this.db.prepare("SELECT * FROM business_partners ORDER BY display_name").all() as DbRecord[])
      .map((row) => mapBusinessPartner(row, this.getPartnerRoles(String(row.id))))
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.role || item.roles.includes(filters.role))
      .filter((item) => this.matchesStatus(item.isActive, filters.status))
      .filter((item) => this.matchesSearch([item.displayName, item.documentNumber ?? "", item.email ?? "", item.phone ?? "", item.mobile ?? "", item.city ?? ""], filters.search));
  }

  getBusinessPartner(id: string): BusinessPartner {
    const row = this.db.prepare("SELECT * FROM business_partners WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Parceiro nao encontrado.");
    const partner = mapBusinessPartner(row, this.getPartnerRoles(id));
    if (!this.isOrganizationAllowed(partner.organizationId)) throw new Error("Parceiro nao autorizado para esta instalacao.");
    return partner;
  }

  async createBusinessPartner(input: unknown): Promise<BusinessPartner> {
    const data = businessPartnerInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, display_name: data.displayName, notes: data.notes, is_active: data.isActive,
      credit_limit_cents: data.creditLimitCents ?? null, document_number: data.documentNumber ?? null, email: data.email ?? null,
      phone: data.phone ?? null, mobile: data.mobile ?? null, postal_code: data.postalCode ?? null, address_line: data.addressLine,
      address_number: data.addressNumber, address_complement: data.addressComplement, district: data.district, city: data.city,
      state: data.state, requires_contract: data.requiresContract ? 1 : 0, icms_full_internal_since: data.icmsFullInternalSince ?? null, created_at: now, updated_at: now
    };
    // business_partners + business_partner_roles precisam ser gravados
    // atomicamente -- o REST do Supabase nao abrange 2 tabelas numa
    // transacao do lado do client, por isso vira RPC (migration 0007).
    const transaction = this.db.transaction(() => {
      this.upsertLocalRow("business_partners", row);
      data.roles.forEach((role) => this.addBusinessPartnerRoleLocal(id, role, now));
    });
    transaction();
    return this.getBusinessPartner(id);
  }

  async updateBusinessPartner(id: string, input: unknown): Promise<BusinessPartner> {
    this.getBusinessPartner(id);
    const data = businessPartnerInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.roles.length === 0) throw new Error("Parceiro deve possuir pelo menos um papel.");
    const row: DbRecord = {
      id, organization_id: data.organizationId, display_name: data.displayName, notes: data.notes, is_active: data.isActive,
      credit_limit_cents: data.creditLimitCents ?? null, document_number: data.documentNumber ?? null, email: data.email ?? null,
      phone: data.phone ?? null, mobile: data.mobile ?? null, postal_code: data.postalCode ?? null, address_line: data.addressLine,
      address_number: data.addressNumber, address_complement: data.addressComplement, district: data.district, city: data.city,
      state: data.state, requires_contract: (data.requiresContract ?? this.getBusinessPartner(id).requiresContract) ? 1 : 0,
      icms_full_internal_since: data.icmsFullInternalSince !== undefined ? data.icmsFullInternalSince : this.getBusinessPartner(id).icmsFullInternalSince ?? null,
      updated_at: new Date().toISOString()
    };
    const transaction = this.db.transaction(() => {
      this.patchLocalRow("business_partners", id, row);
      this.db.prepare("DELETE FROM business_partner_roles WHERE business_partner_id = ?").run(id);
      data.roles.forEach((role) => this.addBusinessPartnerRoleLocal(id, role, row.updated_at as string));
    });
    transaction();
    return this.getBusinessPartner(id);
  }

  async addBusinessPartnerRole(id: string, role: BusinessPartnerRole, createdAt = new Date().toISOString()): Promise<BusinessPartner> {
    if (this.getPartnerRoles(id).includes(role)) throw new Error("Papel ja cadastrado para este parceiro.");
    this.addBusinessPartnerRoleLocal(id, role, createdAt);
    return this.getBusinessPartner(id);
  }

  private addBusinessPartnerRoleLocal(id: string, role: BusinessPartnerRole, createdAt: string): void {
    this.db.prepare("INSERT INTO business_partner_roles (id, business_partner_id, role, created_at) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), id, role, createdAt);
  }

  async removeBusinessPartnerRole(id: string, role: BusinessPartnerRole): Promise<BusinessPartner> {
    const roles = this.getPartnerRoles(id);
    if (roles.length <= 1 && roles.includes(role)) throw new Error("Parceiro deve possuir pelo menos um papel.");
    this.db.prepare("DELETE FROM business_partner_roles WHERE business_partner_id = ? AND role = ?").run(id, role);
    return this.getBusinessPartner(id);
  }

  async activateBusinessPartner(id: string): Promise<BusinessPartner> {
    this.getBusinessPartner(id);
    const patch: DbRecord = { is_active: true, updated_at: new Date().toISOString() };
    this.patchLocalRow("business_partners", id, patch);
    return this.getBusinessPartner(id);
  }

  async deactivateBusinessPartner(id: string): Promise<BusinessPartner> {
    this.getBusinessPartner(id);
    const patch: DbRecord = { is_active: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("business_partners", id, patch);
    return this.getBusinessPartner(id);
  }

  /**
   * Arquiva o parceiro em vez de apagar em cascata (decisao consciente, ver
   * plano de migracao Supabase) -- um hard-delete cascateando por ~34
   * tabelas nao pode mais ser atomico quando parte fica em SQLite local e
   * parte no Postgres compartilhado (sem transacao unica cobrindo os dois
   * bancos). Arquivar em vez de apagar tambem tem o efeito colateral bom de
   * preservar o historico de notas/cobrancas/pagamentos do parceiro, que o
   * hard-delete antigo destruia por completo.
   */
  async deleteBusinessPartner(id: string): Promise<void> {
    this.getBusinessPartner(id);
    const now = new Date().toISOString();

    const partnerPatch: DbRecord = { is_active: false, updated_at: now };
    this.patchLocalRow("business_partners", id, partnerPatch);

    for (const entity of this.listPartnerLegalEntities(id)) {
      if (!entity.isActive || this.linkedPartnersForCompany(entity.id).some((partner) => partner.id !== id && partner.isActive)) continue;
      const patch: DbRecord = { is_active: false, updated_at: now };
      this.patchLocalRow("partner_legal_entities", entity.id, patch);
    }

    for (const contact of this.listPartnerContacts(id)) {
      if (!contact.isActive) continue;
      const patch: DbRecord = { is_active: false, updated_at: now };
      this.patchLocalRow("partner_contacts", contact.id, patch);
    }

    for (const rule of this.listServiceRateRules({ businessPartnerId: id, status: "active" })) {
      const patch: DbRecord = { is_active: false, updated_at: now };
      this.patchLocalRow("service_rate_rules", rule.id, patch);
    }

    const billingProfile = this.getBillingProfile(id);
    if (billingProfile?.isActive) {
      const patch: DbRecord = { is_active: false, updated_at: now };
      this.patchLocalRow("client_billing_profiles", billingProfile.id, patch);
    }
  }

  /**
   * Exclusao de verdade -- mesma logica/motivo de deleteOrganization, ver
   * comentario la'. So' remove o parceiro quando ele nunca teve nenhuma nota,
   * operacao ou cobranca de verdade; caso contrario use deleteBusinessPartner
   * (arquivar), que preserva o historico.
   */
  async permanentlyDeleteBusinessPartner(id: string): Promise<void> {
    this.getBusinessPartner(id);
    this.assertEmptyFor([
      ["fiscal_documents", "responsible_partner_id"],
      ["operations", "responsible_partner_id"],
      ["client_charges", "client_partner_id"],
      ["service_rate_rules", "business_partner_id"],
      ["deal_confirmation_parties", "business_partner_id"]
    ], id, "este parceiro");

    for (const entity of this.listPartnerLegalEntities(id)) {
      if (this.linkedPartnersForCompany(entity.id).some((partner) => partner.id !== id)) throw new Error("Desvincule as empresas compartilhadas antes de excluir o parceiro.");
      this.assertEmptyFor([
        ["fiscal_documents", "partner_legal_entity_id"],
        ["service_rate_rules", "counterparty_partner_legal_entity_id"],
        ["deal_confirmation_parties", "partner_legal_entity_id"]
      ], entity.id, "um CNPJ deste parceiro");
    }

    this.db.prepare("DELETE FROM partner_contacts WHERE business_partner_id = ?").run(id);

    for (const entity of this.listPartnerLegalEntities(id)) {
      this.db.prepare("DELETE FROM partner_legal_entities WHERE id = ?").run(entity.id);
    }

    const billingProfile = this.getBillingProfile(id);
    if (billingProfile) {
      this.db.prepare("DELETE FROM client_billing_profiles WHERE id = ?").run(billingProfile.id);
    }

    this.db.prepare("DELETE FROM business_partner_roles WHERE business_partner_id = ?").run(id);

    this.db.prepare("DELETE FROM business_partners WHERE id = ?").run(id);
  }

  /**
   * Sobra de quando cada PC gerava seu proprio id ao cadastrar o mesmo
   * parceiro antes da sincronizacao entre PCs existir de verdade -- todas as
   * copias acabaram indo pro Supabase e voltando pra todo mundo. Agrupa por
   * nome (normalizado) porque, na pratica, so' UMA copia por CNPJ real
   * consegue existir localmente (o indice UNIQUE de partner_legal_entities.cnpj
   * bloqueia as outras de sincronizar) -- as demais copias do mesmo nome ficam
   * sem nenhum CNPJ vinculado ("cascas vazias"). Cada grupo so' entra no
   * relatorio como fundivel quando o padrao e' inequivoco:
   *   - no maximo 1 membro tem CNPJ de verdade (os outros sao cascas vazias
   *     do mesmo nome) -- canonico = quem tem o CNPJ (ou, se ninguem tiver,
   *     quem tem mais notas/operacoes/cobrancas vinculadas); OU
   * Grupos com 2+ CNPJs DIFERENTES sob o mesmo nome (matriz/filial -- comum
   * em empresas de cafe com mais de um endereco) NAO entram: sao entidades
   * legais realmente distintas, fundir errado arriscaria atribuir uma nota
   * fiscal ao CNPJ errado. Esses ficam de fora do relatorio, pra revisao manual.
   */
  getBusinessPartnerDuplicateReport(organizationId?: string): Array<{
    displayNameKey: string;
    organizationId: string;
    suggestedCanonicalPartnerId: string;
    matchedCnpj: string | null;
    partners: Array<{ id: string; displayName: string; cnpj: string | null; linkedRecords: number; createdAt: string }>;
  }> {
    const rows = this.db.prepare(`
      SELECT bp.id AS partner_id, bp.organization_id AS organization_id, bp.display_name AS display_name, bp.created_at AS created_at,
        (SELECT ple.cnpj FROM partner_legal_entities ple WHERE ple.business_partner_id = bp.id AND ple.cnpj IS NOT NULL LIMIT 1) AS cnpj
      FROM business_partners bp
      WHERE bp.is_active = 1
    `).all() as Array<{ partner_id: string; organization_id: string; display_name: string; created_at: string; cnpj: string | null }>;
    const byName = new Map<string, { organizationId: string; partners: Array<{ id: string; displayName: string; createdAt: string; cnpj: string | null }> }>();
    for (const row of rows) {
      if (organizationId && row.organization_id !== organizationId) continue;
      if (!this.isOrganizationAllowed(row.organization_id)) continue;
      const key = `${row.organization_id}::${row.display_name.trim().toLowerCase()}`;
      const entry = byName.get(key) ?? { organizationId: row.organization_id, partners: [] };
      entry.partners.push({ id: row.partner_id, displayName: row.display_name, createdAt: row.created_at, cnpj: row.cnpj });
      byName.set(key, entry);
    }
    const report: Array<{
      displayNameKey: string;
      organizationId: string;
      suggestedCanonicalPartnerId: string;
      matchedCnpj: string | null;
      partners: Array<{ id: string; displayName: string; cnpj: string | null; linkedRecords: number; createdAt: string }>;
    }> = [];
    for (const [key, entry] of byName) {
      if (entry.partners.length < 2) continue;
      const distinctCnpjs = new Set(entry.partners.map((partner) => partner.cnpj).filter((cnpj): cnpj is string => cnpj !== null));
      if (distinctCnpjs.size > 1) continue; // matriz/filial (ou qualquer coisa com 2+ CNPJs reais) -- nao mexe.
      const partners = entry.partners
        .map((partner) => ({ ...partner, linkedRecords: this.countLinkedBusinessPartnerRecords(partner.id) }))
        .sort((a, b) => (b.cnpj !== null ? 1 : 0) - (a.cnpj !== null ? 1 : 0) || b.linkedRecords - a.linkedRecords || a.createdAt.localeCompare(b.createdAt));
      report.push({ displayNameKey: key, organizationId: entry.organizationId, suggestedCanonicalPartnerId: partners[0].id, matchedCnpj: partners[0].cnpj, partners });
    }
    return report;
  }

  private countLinkedBusinessPartnerRecords(partnerId: string): number {
    const count = (table: string, column: string): number =>
      (this.db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${column} = ?`).get(partnerId) as { c: number }).c;
    return (
      count("fiscal_documents", "responsible_partner_id") +
      count("operations", "responsible_partner_id") +
      count("client_charges", "client_partner_id") +
      count("accounts_payable", "supplier_partner_id")
    );
  }

  /**
   * Funde um cadastro de parceiro duplicado (mesmo CNPJ, id diferente) num
   * canonico. Segue o MESMO principio de deleteBusinessPartner (arquivar,
   * nao apagar): o duplicado e' desativado e o nome marcado como mesclado,
   * preservando o historico, em vez de apagado -- apagar arriscaria
   * orfanizar qualquer tabela que referencie o id dele. So' os campos que
   * representam trabalho operacional/futuro (notas, cobrancas, regras de
   * preco, contas a pagar) sao redirecionados pro canonico, e os papeis
   * (Cliente/Fornecedor/etc) do duplicado migram pro canonico (uniao dos
   * dois, senao a fusao perderia uma capacidade); contatos e o proprio
   * cadastro de CNPJ ficam no duplicado arquivado, como historico. Idempotente:
   * rodar de novo pro mesmo par nao faz nada (as linhas ja foram movidas).
   */
  async mergeBusinessPartnerDuplicate(input: unknown): Promise<void> {
    const data = mergeBusinessPartnerDuplicateInputSchema.parse(input);
    const canonical = this.getBusinessPartner(data.canonicalPartnerId);
    const duplicate = this.getBusinessPartner(data.duplicatePartnerId);
    if (canonical.id === duplicate.id) throw new Error("Nao e possivel mesclar um cadastro com ele mesmo.");
    if (canonical.organizationId !== duplicate.organizationId) throw new Error("Nao e possivel mesclar cadastros de organizacoes diferentes.");
    const now = new Date().toISOString();

    await this.applyBusinessPartnerMerge(canonical, duplicate, data.matchedCnpj, now);

    // Registra a fusao -- sincroniza como qualquer outra tabela, entao autocorrige os outros PCs
    // sozinha quando eles baixarem esta linha (ver syncTableDown, que chama applyBusinessPartnerMerge
    // de novo do lado deles, sem reempurrar pro Supabase).
    const mergeRow: DbRecord = {
      id: deterministicUuid("businessPartnerMerge", duplicate.id),
      organization_id: canonical.organizationId,
      duplicate_partner_id: duplicate.id,
      canonical_partner_id: canonical.id,
      matched_cnpj: data.matchedCnpj,
      reason: data.reason,
      applied_at: now,
      created_at: now
    };
    this.db.prepare(`
      INSERT OR REPLACE INTO business_partner_merges (id, organization_id, duplicate_partner_id, canonical_partner_id, matched_cnpj, reason, applied_at, created_at)
      VALUES (@id, @organization_id, @duplicate_partner_id, @canonical_partner_id, @matched_cnpj, @reason, @applied_at, @created_at)
    `).run(mergeRow);
  }

  private async applyBusinessPartnerMerge(canonical: BusinessPartner, duplicate: BusinessPartner, matchedCnpj: string | null, now: string): Promise<void> {
    const unconditionalRedirects: Array<[string, string]> = [
      ["fiscal_documents", "responsible_partner_id"],
      ["operations", "responsible_partner_id"],
      ["client_charges", "client_partner_id"],
      ["client_ledger_entries", "client_partner_id"],
      ["client_payments", "client_partner_id"],
      ["accounts_payable", "supplier_partner_id"],
      ["payable_installment_groups", "supplier_partner_id"],
      ["payable_recurring_templates", "supplier_partner_id"],
      ["deal_confirmation_parties", "business_partner_id"],
      ["operation_classification_rules", "client_partner_id"],
      ["operation_classification_rules", "destination_partner_id"],
      ["service_rate_rules", "business_partner_id"],
      ["purchase_rate_rules", "business_partner_id"]
    ];
    for (const [table, column] of unconditionalRedirects) {
      const rows = this.db.prepare(`SELECT id FROM ${table} WHERE ${column} = ?`).all(duplicate.id) as Array<{ id: string }>;
      for (const row of rows) {
        const patch: DbRecord = { [column]: canonical.id, updated_at: now };
        this.patchLocalRow(table, row.id, patch);
      }
    }

    // Papeis (Cliente/Fornecedor/etc): uniao dos dois -- um papel que so' o duplicado tinha migra pro
    // canonico, senao o cadastro final perderia uma capacidade que o duplicado tinha (ex: duplicado
    // criado so' como Fornecedor, canonico so' como Cliente -- depois da fusao precisa continuar
    // podendo ser usado como fornecedor).
    const canonicalRoles = new Set(this.getPartnerRoles(canonical.id));
    for (const role of this.getPartnerRoles(duplicate.id)) {
      if (canonicalRoles.has(role)) continue;
      this.addBusinessPartnerRoleLocal(canonical.id, role, now);
    }

    // client_billing_profiles e' 1:1 por parceiro (UNIQUE) -- so' redireciona se o canonico ainda nao tiver.
    const duplicateBilling = this.getBillingProfile(duplicate.id);
    if (duplicateBilling && !this.getBillingProfile(canonical.id)) {
      const patch: DbRecord = { business_partner_id: canonical.id, updated_at: now };
      this.patchLocalRow("client_billing_profiles", duplicateBilling.id, patch);
    }

    // partner_aliases mantem unicidade (organization_id, normalized_alias) enquanto ativo -- redireciona
    // o que nao colide; o que colide e' desativado (nao apagado), pra um import futuro nunca resolver
    // pro id arquivado.
    {
      const rows = this.db.prepare(`SELECT id, normalized_alias FROM partner_aliases WHERE business_partner_id = ? AND is_active = 1`).all(duplicate.id) as Array<{ id: string; normalized_alias: string }>;
      for (const row of rows) {
        const conflict = this.db.prepare(`SELECT id FROM partner_aliases WHERE organization_id = ? AND normalized_alias = ? AND is_active = 1 AND id != ?`).get(canonical.organizationId, row.normalized_alias, row.id);
        const patch: DbRecord = conflict ? { is_active: false, updated_at: now } : { business_partner_id: canonical.id, updated_at: now };
        this.patchLocalRow("partner_aliases", row.id, patch);
      }
    }

    // O CNPJ compartilhado (motivo da fusao) precisa ficar unico -- zera o cnpj do lado duplicado
    // (preserva a linha e o id, so' libera a constraint pro canonico manter o dele).
    if (matchedCnpj) {
      const conflicting = this.db.prepare(`SELECT id FROM partner_legal_entities WHERE business_partner_id = ? AND cnpj = ?`).all(duplicate.id, matchedCnpj) as Array<{ id: string }>;
      for (const row of conflicting) {
        const patch: DbRecord = { cnpj: null, updated_at: now };
        this.patchLocalRow("partner_legal_entities", row.id, patch);
      }
    }

    // Arquiva o cadastro duplicado (mesmo padrao de deleteBusinessPartner) -- preserva papeis/contatos
    // como historico, so' marca como inativo e mescla o nome.
    const archivedPatch: DbRecord = { is_active: false, display_name: `[Mesclado em ${canonical.displayName}] ${duplicate.displayName}`, updated_at: now };
    this.patchLocalRow("business_partners", duplicate.id, archivedPatch);
  }

  listPartnerLegalEntities(businessPartnerId: string): BusinessPartnerLegalEntity[] {
    const partner = this.getBusinessPartner(businessPartnerId);
    return (this.db.prepare("SELECT * FROM partner_legal_entities WHERE business_partner_id = ? OR id IN (SELECT partner_legal_entity_id FROM partner_company_links WHERE business_partner_id = ?) ORDER BY trade_name").all(partner.id, partner.id) as DbRecord[]).map((row) => ({ ...mapBusinessPartnerLegalEntity(row), businessPartnerId: partner.id, isPrimary: row.business_partner_id === partner.id && Boolean(row.is_primary) }));
  }

  /** Mesmo resultado de listPartnerLegalEntities para varios clientes de uma vez
   *  (tela de Clientes e empresas: antes era uma consulta por cliente). */
  listPartnerLegalEntitiesForPartners(businessPartnerIds: string[]): BusinessPartnerLegalEntity[] {
    const ids = [...new Set(businessPartnerIds)];
    if (!ids.length) return [];
    const result: BusinessPartnerLegalEntity[] = [];
    for (let start = 0; start < ids.length; start += 500) {
      const chunk = ids.slice(start, start + 500);
      const marks = chunk.map(() => "?").join(", ");
      const rows = this.db.prepare(`
        SELECT ple.*, ple.business_partner_id AS owner_id FROM partner_legal_entities ple WHERE ple.business_partner_id IN (${marks})
        UNION ALL
        SELECT ple.*, link.business_partner_id AS owner_id FROM partner_company_links link
          JOIN partner_legal_entities ple ON ple.id = link.partner_legal_entity_id
          WHERE link.business_partner_id IN (${marks}) AND (ple.business_partner_id IS NULL OR ple.business_partner_id <> link.business_partner_id)
        ORDER BY trade_name`).all(...chunk, ...chunk) as DbRecord[];
      for (const row of rows) {
        const ownerId = String(row.owner_id);
        result.push({ ...mapBusinessPartnerLegalEntity(row), businessPartnerId: ownerId, isPrimary: row.business_partner_id === ownerId && Boolean(row.is_primary) });
      }
    }
    return result;
  }

  /** Empresas/CNPJs cadastradas mas ainda sem cliente/corretor dono -- lista pra tela de "vincular empresa existente". */
  listUnlinkedPartnerLegalEntities(organizationId: string, search?: string): BusinessPartnerLegalEntity[] {
    this.assertOrganizationWritable(organizationId);
    const term = search?.trim();
    const rows = (
      term
        ? this.db.prepare("SELECT * FROM partner_legal_entities WHERE business_partner_id IS NULL AND (trade_name LIKE ? OR legal_name LIKE ? OR cnpj LIKE ?) ORDER BY trade_name")
            .all(`%${term}%`, `%${term}%`, `%${term}%`)
        : this.db.prepare("SELECT * FROM partner_legal_entities WHERE business_partner_id IS NULL ORDER BY trade_name").all()
    ) as DbRecord[];
    return rows.map(mapBusinessPartnerLegalEntity).filter((item) => this.isOrganizationAllowed(item.organizationId));
  }

  async createPartnerLegalEntity(input: unknown): Promise<BusinessPartnerLegalEntity> {
    const data = partnerLegalEntityInputSchema.parse(input);
    this.assertPartnerLegalEntity(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    if (data.isPrimary && data.businessPartnerId) this.clearPrimaryPartnerLegalEntity(data.businessPartnerId);
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, legal_name: data.legalName, trade_name: data.tradeName,
      cnpj: data.cnpj, state_registration: data.stateRegistration, municipal_registration: data.municipalRegistration, email: data.email, phone: data.phone,
      address_line: data.addressLine, address_number: data.addressNumber, address_complement: data.addressComplement, district: data.district,
      city: data.city, state: data.state, postal_code: data.postalCode, is_primary: data.isPrimary, is_active: data.isActive, is_draft: data.isDraft,
      created_at: now, updated_at: now
    };
    this.upsertLocalRow("partner_legal_entities", row);
    return this.getPartnerLegalEntity(id);
  }

  async updatePartnerLegalEntity(id: string, input: unknown): Promise<BusinessPartnerLegalEntity> {
    const previous = this.getPartnerLegalEntity(id);
    const data = partnerLegalEntityInputSchema.parse(input);
    if (!data.businessPartnerId && this.db.prepare("SELECT 1 FROM partner_company_links WHERE partner_legal_entity_id = ? LIMIT 1").get(id)) throw new Error("Esta empresa possui varios clientes. Use Desvincular no cadastro do cliente para preservar os outros vinculos.");
    this.assertPartnerLegalEntity(data, id);
    if (data.isPrimary && data.businessPartnerId) this.clearPrimaryPartnerLegalEntity(data.businessPartnerId, id);
    const patch: DbRecord = {
      organization_id: data.organizationId, business_partner_id: data.businessPartnerId, legal_name: data.legalName, trade_name: data.tradeName,
      cnpj: data.cnpj, state_registration: data.stateRegistration, municipal_registration: data.municipalRegistration, email: data.email, phone: data.phone,
      address_line: data.addressLine, address_number: data.addressNumber, address_complement: data.addressComplement, district: data.district,
      city: data.city, state: data.state, postal_code: data.postalCode, is_primary: data.isPrimary, is_active: data.isActive, is_draft: data.isDraft,
      updated_at: new Date().toISOString()
    };
    this.db.transaction(() => {
      this.patchLocalRow("partner_legal_entities", id, patch);
      if (previous.businessPartnerId && data.businessPartnerId && previous.businessPartnerId !== data.businessPartnerId) {
        this.db.prepare("INSERT OR IGNORE INTO partner_company_links VALUES (?, ?, ?)").run(id, previous.businessPartnerId, new Date().toISOString());
        this.db.prepare("DELETE FROM partner_company_links WHERE partner_legal_entity_id = ? AND business_partner_id = ?").run(id, data.businessPartnerId);
      }
    })();
    return this.getPartnerLegalEntity(id);
  }

  /** Acrescenta um vinculo comercial sem transferir a empresa de outro cliente. */
  async linkPartnerLegalEntityToPartner(legalEntityId: string, businessPartnerId: string): Promise<BusinessPartnerLegalEntity> {
    const entity = this.getPartnerLegalEntity(legalEntityId);
    this.getBusinessPartner(businessPartnerId);
    if (!entity.isActive) throw new Error("Empresa inativa.");
    const now = new Date().toISOString();
    if (!entity.businessPartnerId) {
      const makesPrimary = !this.listPartnerLegalEntities(businessPartnerId).some((item) => item.isPrimary);
      this.patchLocalRow("partner_legal_entities", legalEntityId, { business_partner_id: businessPartnerId, is_primary: makesPrimary, updated_at: now });
    } else if (entity.businessPartnerId !== businessPartnerId) {
      this.db.prepare("INSERT OR IGNORE INTO partner_company_links VALUES (?, ?, ?)").run(legalEntityId, businessPartnerId, now);
    }
    return this.getPartnerLegalEntity(legalEntityId);
  }

  async unlinkPartnerLegalEntityFromPartner(legalEntityId: string, businessPartnerId?: string): Promise<BusinessPartnerLegalEntity> {
    const entity = this.getPartnerLegalEntity(legalEntityId);
    const partnerId = businessPartnerId ?? entity.businessPartnerId;
    if (!partnerId) return entity;
    this.getBusinessPartner(partnerId);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM partner_company_links WHERE partner_legal_entity_id = ? AND business_partner_id = ?").run(legalEntityId, partnerId);
      if (entity.businessPartnerId === partnerId) {
        const next = this.db.prepare("SELECT business_partner_id FROM partner_company_links WHERE partner_legal_entity_id = ? ORDER BY created_at, business_partner_id LIMIT 1").get(legalEntityId) as { business_partner_id: string } | undefined;
        this.patchLocalRow("partner_legal_entities", legalEntityId, { business_partner_id: next?.business_partner_id ?? null, is_primary: false, updated_at: new Date().toISOString() });
        if (next) this.db.prepare("DELETE FROM partner_company_links WHERE partner_legal_entity_id = ? AND business_partner_id = ?").run(legalEntityId, next.business_partner_id);
      }
    })();
    return this.getPartnerLegalEntity(legalEntityId);
  }

  async activatePartnerLegalEntity(id: string): Promise<BusinessPartnerLegalEntity> { return this.setPartnerLegalEntityActive(id, true); }
  async deactivatePartnerLegalEntity(id: string): Promise<BusinessPartnerLegalEntity> { return this.setPartnerLegalEntityActive(id, false); }

  listPartnerContacts(businessPartnerId: string): PartnerContact[] {
    const partner = this.getBusinessPartner(businessPartnerId);
    return (this.db.prepare("SELECT * FROM partner_contacts WHERE business_partner_id = ? ORDER BY name").all(partner.id) as DbRecord[]).map(mapPartnerContact);
  }

  createPartnerContact(input: unknown): PartnerContact {
    const data = partnerContactInputSchema.parse(input);
    this.assertPartnerContact(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    if (data.isPrimary) this.clearPrimaryContact(data.businessPartnerId);
    this.db.prepare(`INSERT INTO partner_contacts (id, business_partner_id, partner_legal_entity_id, name, department, email, phone, mobile, preferred_contact_method, is_primary, notes, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.businessPartnerId, data.partnerLegalEntityId, data.name, data.department, data.email, data.phone, data.mobile, data.preferredContactMethod, data.isPrimary ? 1 : 0, data.notes, data.isActive ? 1 : 0, now, now);
    return this.getPartnerContact(id);
  }

  updatePartnerContact(id: string, input: unknown): PartnerContact {
    this.getPartnerContact(id);
    const data = partnerContactInputSchema.parse(input);
    this.assertPartnerContact(data);
    if (data.isPrimary) this.clearPrimaryContact(data.businessPartnerId, id);
    this.db.prepare(`UPDATE partner_contacts SET business_partner_id = ?, partner_legal_entity_id = ?, name = ?, department = ?, email = ?, phone = ?, mobile = ?, preferred_contact_method = ?, is_primary = ?, notes = ?, is_active = ?, updated_at = ? WHERE id = ?`)
      .run(data.businessPartnerId, data.partnerLegalEntityId, data.name, data.department, data.email, data.phone, data.mobile, data.preferredContactMethod, data.isPrimary ? 1 : 0, data.notes, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getPartnerContact(id);
  }

  activatePartnerContact(id: string): PartnerContact { return this.setPartnerContactActive(id, true); }
  deactivatePartnerContact(id: string): PartnerContact { return this.setPartnerContactActive(id, false); }

  listProducts(filters: { search?: string; organizationId?: string; category?: string; status?: "active" | "inactive" | "all" } = {}): Product[] {
    return (this.db.prepare("SELECT * FROM products ORDER BY name").all() as DbRecord[]).map(mapProduct)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.category || item.category === filters.category)
      .filter((item) => this.matchesStatus(item.isActive, filters.status))
      .filter((item) => this.matchesSearch([item.name, item.code ?? ""], filters.search));
  }

  getProduct(id: string): Product {
    const row = this.db.prepare("SELECT * FROM products WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Produto nao encontrado.");
    const product = mapProduct(row);
    if (!this.isOrganizationAllowed(product.organizationId)) throw new Error("Produto nao autorizado.");
    return product;
  }

  async createProduct(input: unknown): Promise<Product> {
    const data = productInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    this.assertUniqueProductCode(data.organizationId, data.code);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, name: data.name, code: data.code, category: data.category,
      default_unit: data.defaultUnit, default_sack_weight_kg: data.defaultSackWeightKg, description: data.description,
      is_active: data.isActive, created_at: now, updated_at: now
    };
    this.upsertLocalRow("products", row);
    return this.getProduct(id);
  }

  async updateProduct(id: string, input: unknown): Promise<Product> {
    this.getProduct(id);
    const data = productInputSchema.parse(input);
    this.assertUniqueProductCode(data.organizationId, data.code, id);
    const row: DbRecord = {
      id, organization_id: data.organizationId, name: data.name, code: data.code, category: data.category,
      default_unit: data.defaultUnit, default_sack_weight_kg: data.defaultSackWeightKg, description: data.description,
      is_active: data.isActive, updated_at: new Date().toISOString()
    };
    this.patchLocalRow("products", id, row);
    return this.getProduct(id);
  }

  activateProduct(id: string): Promise<Product> { return this.setProductActive(id, true); }
  deactivateProduct(id: string): Promise<Product> { return this.setProductActive(id, false); }

  /**
   * Exclui definitivamente somente produto sem qualquer referencia no banco.
   * Produtos ja usados devem ser apenas desativados, preservando historico.
   * A propagacao entre PCs e feita pelo tombstone no handler IPC.
   */
  permanentlyDeleteProduct(id: string): void {
    const product = this.getProduct(id);
    const references = this.findColumnsReferencing("products")
      .map(({ table, column }) => ({
        table,
        count: (this.db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${column} = ?`).get(id) as { count: number }).count
      }))
      .filter((entry) => entry.count > 0);

    if (references.length > 0) {
      const details = references
        .slice(0, 5)
        .map((entry) => `${entry.table} (${entry.count})`)
        .join(", ");
      throw new Error(
        `Nao e possivel excluir o produto "${product.name}" porque ele possui registros vinculados: ${details}. Desative o produto para impedir novos usos.`
      );
    }

    this.db.prepare("DELETE FROM products WHERE id = ?").run(id);
  }

  getBillingProfile(businessPartnerId: string): ClientBillingProfile | null {
    const partner = this.getBusinessPartner(businessPartnerId);
    const row = this.db.prepare("SELECT * FROM client_billing_profiles WHERE business_partner_id = ?").get(partner.id) as DbRecord | undefined;
    return row ? mapClientBillingProfile(row) : null;
  }

  async upsertBillingProfile(input: unknown): Promise<ClientBillingProfile> {
    const data = billingProfileInputSchema.parse(input);
    const partner = this.assertClientPartner(data.businessPartnerId, data.organizationId);
    if (partner.organizationId !== data.organizationId) throw new Error("Cliente pertence a outra organizacao.");
    if (data.ownLegalEntityId) {
      const own = this.getLegalEntity(data.ownLegalEntityId);
      if (own.organizationId !== data.organizationId) throw new Error("CNPJ proprio pertence a outra organizacao.");
    }
    const existing = this.getBillingProfile(data.businessPartnerId);
    const id = existing?.id ?? randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, own_legal_entity_id: data.ownLegalEntityId,
      periodicity: data.periodicity, closing_weekday: data.closingWeekday, closing_day_of_month: data.closingDayOfMonth,
      due_days_after_closing: data.dueDaysAfterClosing, auto_include_unbilled_operations: data.autoIncludeUnbilledOperations,
      settles_per_note: data.settlesPerNote === undefined ? existing?.settlesPerNote ?? null : data.settlesPerNote,
      notes: data.notes, is_active: data.isActive, created_at: existing?.createdAt ?? now, updated_at: now
    };
    this.upsertLocalRow("client_billing_profiles", row);
    const saved = this.getBillingProfile(data.businessPartnerId);
    if (!saved) throw new Error("Falha ao salvar perfil de cobranca.");
    return saved;
  }

  activateBillingProfile(id: string): Promise<ClientBillingProfile> { return this.setBillingProfileActive(id, true); }
  deactivateBillingProfile(id: string): Promise<ClientBillingProfile> { return this.setBillingProfileActive(id, false); }

  listServiceRateRules(filters: { businessPartnerId?: string; organizationId?: string; operationScope?: string; productId?: string; ownLegalEntityId?: string; counterpartyPartnerLegalEntityId?: string; status?: "active" | "inactive" | "all" } = {}): ServiceRateRule[] {
    return (this.db.prepare("SELECT * FROM service_rate_rules ORDER BY effective_from DESC, priority DESC").all() as DbRecord[]).map(mapServiceRateRule)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.businessPartnerId || item.businessPartnerId === filters.businessPartnerId)
      .filter((item) => !filters.operationScope || item.operationScope === filters.operationScope)
      .filter((item) => !filters.productId || item.productId === filters.productId)
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId)
      .filter((item) => !filters.counterpartyPartnerLegalEntityId || item.counterpartyPartnerLegalEntityId === filters.counterpartyPartnerLegalEntityId)
      .filter((item) => this.matchesStatus(item.isActive, filters.status));
  }

  getServiceRateRule(id: string): ServiceRateRule {
    const row = this.db.prepare("SELECT * FROM service_rate_rules WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Regra nao encontrada.");
    const rule = mapServiceRateRule(row);
    if (!this.isOrganizationAllowed(rule.organizationId)) throw new Error("Regra nao autorizada.");
    return rule;
  }

  async createServiceRateRule(input: unknown): Promise<ServiceRateRule> {
    const data = serviceRateRuleInputSchema.parse(input);
    this.assertServiceRateRule(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, own_legal_entity_id: data.ownLegalEntityId,
      counterparty_partner_legal_entity_id: data.counterpartyPartnerLegalEntityId, product_id: data.productId, operation_scope: data.operationScope,
      rate_type: data.rateType, rate_value_cents: data.rateValueCents, financial_rate_value_cents: data.financialRateValueCents, effective_from: data.effectiveFrom, effective_to: data.effectiveTo,
      priority: data.priority, notes: data.notes, is_active: data.isActive, created_at: now, updated_at: now, destination_state_uf: data.destinationStateUf
    };
    this.upsertLocalRow("service_rate_rules", row);
    await this.recomputeServiceRateRuleConflictWarnings(data.businessPartnerId);
    return this.getServiceRateRule(id);
  }

  async updateServiceRateRule(id: string, input: unknown): Promise<ServiceRateRule> {
    const previous = this.getServiceRateRule(id);
    const changedChargeIds = new Set<string>();
    const data = serviceRateRuleInputSchema.parse(input);
    this.assertServiceRateRule(data, id);
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, own_legal_entity_id: data.ownLegalEntityId,
      counterparty_partner_legal_entity_id: data.counterpartyPartnerLegalEntityId, product_id: data.productId, operation_scope: data.operationScope,
      rate_type: data.rateType, rate_value_cents: data.rateValueCents, financial_rate_value_cents: data.financialRateValueCents, effective_from: data.effectiveFrom, effective_to: data.effectiveTo,
      priority: data.priority, notes: data.notes, is_active: data.isActive, updated_at: new Date().toISOString(), destination_state_uf: data.destinationStateUf
    };
    this.db.transaction(() => {
      this.patchLocalRow("service_rate_rules", id, row);
      for (const responsiblePartnerId of new Set([previous.businessPartnerId, data.businessPartnerId])) {
        this.refreshAllOrganizationOperationServiceRates({ responsiblePartnerId, repriceExisting: true, changedChargeIds });
      }
      for (const chargeId of changedChargeIds) {
        this.recalculateClientCharge(chargeId);
        this.db.prepare("UPDATE client_charges SET snapshot_json = ?, updated_at = ? WHERE id = ?")
          .run(JSON.stringify(this.buildChargeSnapshot(chargeId)), new Date().toISOString(), chargeId);
      }
    })();
    await this.recomputeServiceRateRuleConflictWarnings(data.businessPartnerId);
    for (const chargeId of changedChargeIds) await this.regenerateChargeDocuments(chargeId);
    return this.getServiceRateRule(id);
  }

  activateServiceRateRule(id: string): Promise<ServiceRateRule> { return this.setServiceRateRuleActive(id, true); }
  deactivateServiceRateRule(id: string): Promise<ServiceRateRule> { return this.setServiceRateRuleActive(id, false); }

  async deleteServiceRateRule(id: string): Promise<void> {
    const rule = this.getServiceRateRule(id);
    const transaction = this.db.transaction(() => {
      this.db.prepare("UPDATE operations SET service_rate_rule_id = NULL WHERE service_rate_rule_id = ?").run(id);
      this.db.prepare("DELETE FROM service_rate_rules WHERE id = ?").run(id);
    });
    transaction();
    await this.recomputeServiceRateRuleConflictWarnings(rule.businessPartnerId);
  }

  // Duas regras "conflitam" quando podem empatar em especificidade para a mesma operacao: mesma
  // combinacao de campos especificos preenchidos (CNPJ proprio/empresa da nota/produto), valores
  // compativeis entre si (iguais ou um deles em branco = coringa) e vigencia sobreposta. Isso e mais
  // amplo que a checagem de "mesmo escopo exato" ja feita em assertServiceRateRule -- pega tambem
  // pares de regras estruturalmente diferentes que ainda assim empatariam na hora de cobrar.
  private findServiceRateRuleConflicts(
    data: {
      businessPartnerId: string;
      ownLegalEntityId: string | null;
      counterpartyPartnerLegalEntityId: string | null;
      productId: string | null;
      operationScope: OperationScope;
      destinationStateUf?: string | null;
      priority: number;
      effectiveFrom: string;
      effectiveTo: string | null;
    },
    exceptId?: string
  ): ServiceRateRule[] {
    const signature = (rule: { ownLegalEntityId: string | null; counterpartyPartnerLegalEntityId: string | null; productId: string | null }) =>
      `${rule.ownLegalEntityId ? "1" : "0"}${rule.counterpartyPartnerLegalEntityId ? "1" : "0"}${rule.productId ? "1" : "0"}`;
    const compatible = (a: string | null, b: string | null) => !a || !b || a === b;
    const targetSignature = signature(data);
    return this.listServiceRateRules({ businessPartnerId: data.businessPartnerId, status: "active" }).filter((rule) => {
      if (rule.id === exceptId) return false;
      // Prioridades diferentes ja desempatam de verdade em resolveServiceRateRule (o score soma
      // priority/1000), entao so e' conflito real quando a prioridade tambem empata.
      if (rule.priority !== data.priority) return false;
      if (signature(rule) !== targetSignature) return false;
      // Regra com UF so conflita com regra da mesma UF; regra sem UF nao empata com regra com UF.
      if (Boolean(rule.destinationStateUf) !== Boolean(data.destinationStateUf)) return false;
      if (!compatible(rule.destinationStateUf, data.destinationStateUf ?? null)) return false;
      if (!compatible(rule.ownLegalEntityId, data.ownLegalEntityId)) return false;
      if (!compatible(rule.counterpartyPartnerLegalEntityId, data.counterpartyPartnerLegalEntityId)) return false;
      if (!compatible(rule.productId, data.productId)) return false;
      // Escopo so empata de verdade quando e' EXATAMENTE igual (os dois "ALL", ou os dois na mesma UF
      // especifica) -- uma regra de UF especifica sempre pontua 1 ponto a mais que uma regra "ALL" para
      // a mesma operacao, entao ALL vs especifica nunca empata.
      if (rule.operationScope !== data.operationScope) return false;
      const aEnd = data.effectiveTo ?? "9999-12-31";
      const bEnd = rule.effectiveTo ?? "9999-12-31";
      return data.effectiveFrom <= bEnd && rule.effectiveFrom <= aEnd;
    });
  }

  private describeRuleForConflict(rule: ServiceRateRule): string {
    const parts: string[] = [];
    if (rule.counterpartyPartnerLegalEntityId) parts.push("empresa da nota especifica");
    if (rule.ownLegalEntityId) parts.push("CNPJ proprio especifico");
    if (rule.productId) parts.push("produto especifico");
    return `${parts.length ? parts.join(" + ") : "regra geral"} (prioridade ${rule.priority})`;
  }

  // Recalcula o aviso de conflito de TODAS as regras ativas do cliente (nao so a que acabou de ser
  // salva), porque criar/editar/excluir uma regra pode resolver ou criar conflito para outras regras
  // ja existentes. O aviso nao bloqueia nada -- so fica visivel na lista de regras.
  private async recomputeServiceRateRuleConflictWarnings(businessPartnerId: string): Promise<void> {
    const rules = this.listServiceRateRules({ businessPartnerId, status: "active" });
    for (const rule of rules) {
      const conflicts = this.findServiceRateRuleConflicts(rule, rule.id);
      const warning = conflicts.length
        ? `Pode empatar em especificidade com ${conflicts.length} outra${conflicts.length > 1 ? "s" : ""} regra${conflicts.length > 1 ? "s" : ""} ativa${conflicts.length > 1 ? "s" : ""} (${conflicts.map((item) => this.describeRuleForConflict(item)).join("; ")}) -- nesse caso a tarifa aplicada fica zerada ate ajustar prioridade, vigencia ou escopo.`
        : null;
      if (rule.conflictWarning !== warning) {
        const patch: DbRecord = { conflict_warning: warning };
        this.patchLocalRow("service_rate_rules", rule.id, patch);
      }
    }
  }

  resolveServiceRateRule(input: unknown): ResolveRateResult {
    const parsed = resolveRateInputSchema.parse(input);
    this.assertClientPartner(parsed.businessPartnerId, parsed.organizationId);
    // Venda externa com ICMS recolhido integralmente (dito na nota): para o
    // cliente que liga essa opcao, cobra o valor da venda interna -- so' em
    // notas a partir da data em que a opcao foi ligada.
    const icmsSince = parsed.operationScope === "EXTERNAL" && parsed.icmsFullyCollected
      ? this.getBusinessPartner(parsed.businessPartnerId).icmsFullInternalSince ?? null
      : null;
    const data = icmsSince && parsed.operationDate >= icmsSince ? { ...parsed, operationScope: "INTERNAL" as const } : parsed;
    const activeRules = this.listServiceRateRules({ businessPartnerId: data.businessPartnerId, status: "active" })
      .filter((rule) => rule.effectiveFrom <= data.operationDate && (!rule.effectiveTo || rule.effectiveTo >= data.operationDate))
      .filter((rule) => !rule.ownLegalEntityId || rule.ownLegalEntityId === data.ownLegalEntityId)
      .filter((rule) => !rule.counterpartyPartnerLegalEntityId || rule.counterpartyPartnerLegalEntityId === data.counterpartyPartnerLegalEntityId)
      .filter((rule) => !rule.productId || rule.productId === data.productId)
      .filter((rule) => !rule.destinationStateUf || rule.destinationStateUf === data.destinationStateUf);
    const candidates = activeRules
      .filter((rule) => rule.operationScope === data.operationScope || rule.operationScope === "ALL")
      .map((rule) => ({ rule, score: (rule.counterpartyPartnerLegalEntityId ? 8 : 0) + (rule.ownLegalEntityId ? 4 : 0) + (rule.productId ? 2 : 0) + (rule.operationScope === data.operationScope ? 1 : 0) + (rule.destinationStateUf ? 16 : 0) }));
    if (candidates.length === 0) {
      return { status: "missing", rule: null, rateValueCents: null, origin: "none", message: "Nenhuma regra aplicavel encontrada." };
    }
    const max = Math.max(...candidates.map((item) => item.score));
    const specific = candidates.filter((item) => item.score === max);
    const priority = Math.max(...specific.map((item) => item.rule.priority));
    const best = specific.filter((item) => item.rule.priority === priority);
    if (best.length > 1) return { status: "conflict", rule: null, rateValueCents: null, origin: "conflict", message: "Mais de uma regra igualmente especifica foi encontrada." };
    const rule = best[0].rule;
    const rateValueCents = data.hasFinancialService && rule.financialRateValueCents !== null
      ? rule.financialRateValueCents
      : rule.rateValueCents;
    return { status: "found", rule, rateValueCents, origin: rule.counterpartyPartnerLegalEntityId || rule.productId || rule.ownLegalEntityId ? "specific" : "general", message: null };
  }

  // Espelha o bloco service_rate_rules acima -- mesma logica de resolucao por
  // especificidade, mas pro preco por saca que PAGAMOS ao fornecedor numa
  // nota de ENTRADA, nao o que cobramos do cliente. Ver purchaseRateRuleInputSchema.
  listPurchaseRateRules(filters: { businessPartnerId?: string; organizationId?: string; operationScope?: string; productId?: string; ownLegalEntityId?: string; counterpartyPartnerLegalEntityId?: string; status?: "active" | "inactive" | "all" } = {}): PurchaseRateRule[] {
    return (this.db.prepare("SELECT * FROM purchase_rate_rules ORDER BY effective_from DESC, priority DESC").all() as DbRecord[]).map(mapPurchaseRateRule)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.businessPartnerId || item.businessPartnerId === filters.businessPartnerId)
      .filter((item) => !filters.operationScope || item.operationScope === filters.operationScope)
      .filter((item) => !filters.productId || item.productId === filters.productId)
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId)
      .filter((item) => !filters.counterpartyPartnerLegalEntityId || item.counterpartyPartnerLegalEntityId === filters.counterpartyPartnerLegalEntityId)
      .filter((item) => this.matchesStatus(item.isActive, filters.status));
  }

  getPurchaseRateRule(id: string): PurchaseRateRule {
    const row = this.db.prepare("SELECT * FROM purchase_rate_rules WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Regra nao encontrada.");
    const rule = mapPurchaseRateRule(row);
    if (!this.isOrganizationAllowed(rule.organizationId)) throw new Error("Regra nao autorizada.");
    return rule;
  }

  async createPurchaseRateRule(input: unknown): Promise<PurchaseRateRule> {
    const data = purchaseRateRuleInputSchema.parse(input);
    this.assertPurchaseRateRule(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, own_legal_entity_id: data.ownLegalEntityId,
      counterparty_partner_legal_entity_id: data.counterpartyPartnerLegalEntityId, product_id: data.productId, operation_scope: data.operationScope,
      rate_type: data.rateType, rate_value_cents: data.rateValueCents, effective_from: data.effectiveFrom, effective_to: data.effectiveTo,
      priority: data.priority, notes: data.notes, is_active: data.isActive, created_at: now, updated_at: now
    };
    this.upsertLocalRow("purchase_rate_rules", row);
    await this.recomputePurchaseRateRuleConflictWarnings(data.businessPartnerId);
    this.repriceOpenPurchaseOperations(data.businessPartnerId);
    return this.getPurchaseRateRule(id);
  }

  async updatePurchaseRateRule(id: string, input: unknown): Promise<PurchaseRateRule> {
    this.getPurchaseRateRule(id);
    const data = purchaseRateRuleInputSchema.parse(input);
    this.assertPurchaseRateRule(data, id);
    const row: DbRecord = {
      id, organization_id: data.organizationId, business_partner_id: data.businessPartnerId, own_legal_entity_id: data.ownLegalEntityId,
      counterparty_partner_legal_entity_id: data.counterpartyPartnerLegalEntityId, product_id: data.productId, operation_scope: data.operationScope,
      rate_type: data.rateType, rate_value_cents: data.rateValueCents, effective_from: data.effectiveFrom, effective_to: data.effectiveTo,
      priority: data.priority, notes: data.notes, is_active: data.isActive, updated_at: new Date().toISOString()
    };
    this.patchLocalRow("purchase_rate_rules", id, row);
    await this.recomputePurchaseRateRuleConflictWarnings(data.businessPartnerId);
    this.repriceOpenPurchaseOperations(data.businessPartnerId);
    return this.getPurchaseRateRule(id);
  }

  activatePurchaseRateRule(id: string): Promise<PurchaseRateRule> { return this.setPurchaseRateRuleActive(id, true); }
  deactivatePurchaseRateRule(id: string): Promise<PurchaseRateRule> { return this.setPurchaseRateRuleActive(id, false); }

  async deletePurchaseRateRule(id: string): Promise<void> {
    const rule = this.getPurchaseRateRule(id);
    const transaction = this.db.transaction(() => {
      this.db.prepare("UPDATE operations SET purchase_rate_rule_id = NULL WHERE purchase_rate_rule_id = ?").run(id);
      this.db.prepare("DELETE FROM purchase_rate_rules WHERE id = ?").run(id);
    });
    transaction();
    await this.recomputePurchaseRateRuleConflictWarnings(rule.businessPartnerId);
    this.repriceOpenPurchaseOperations(rule.businessPartnerId);
  }

  private findPurchaseRateRuleConflicts(
    data: {
      businessPartnerId: string;
      ownLegalEntityId: string | null;
      counterpartyPartnerLegalEntityId: string | null;
      productId: string | null;
      operationScope: OperationScope;
      priority: number;
      effectiveFrom: string;
      effectiveTo: string | null;
    },
    exceptId?: string
  ): PurchaseRateRule[] {
    const signature = (rule: { ownLegalEntityId: string | null; counterpartyPartnerLegalEntityId: string | null; productId: string | null }) =>
      `${rule.ownLegalEntityId ? "1" : "0"}${rule.counterpartyPartnerLegalEntityId ? "1" : "0"}${rule.productId ? "1" : "0"}`;
    const compatible = (a: string | null, b: string | null) => !a || !b || a === b;
    const targetSignature = signature(data);
    return this.listPurchaseRateRules({ businessPartnerId: data.businessPartnerId, status: "active" }).filter((rule) => {
      if (rule.id === exceptId) return false;
      if (rule.priority !== data.priority) return false;
      if (signature(rule) !== targetSignature) return false;
      if (!compatible(rule.ownLegalEntityId, data.ownLegalEntityId)) return false;
      if (!compatible(rule.counterpartyPartnerLegalEntityId, data.counterpartyPartnerLegalEntityId)) return false;
      if (!compatible(rule.productId, data.productId)) return false;
      if (rule.operationScope !== data.operationScope) return false;
      const aEnd = data.effectiveTo ?? "9999-12-31";
      const bEnd = rule.effectiveTo ?? "9999-12-31";
      return data.effectiveFrom <= bEnd && rule.effectiveFrom <= aEnd;
    });
  }

  private describeRuleForPurchaseConflict(rule: PurchaseRateRule): string {
    const parts: string[] = [];
    if (rule.counterpartyPartnerLegalEntityId) parts.push("empresa da nota especifica");
    if (rule.ownLegalEntityId) parts.push("CNPJ proprio especifico");
    if (rule.productId) parts.push("produto especifico");
    return `${parts.length ? parts.join(" + ") : "regra geral"} (prioridade ${rule.priority})`;
  }

  private async recomputePurchaseRateRuleConflictWarnings(businessPartnerId: string): Promise<void> {
    const rules = this.listPurchaseRateRules({ businessPartnerId, status: "active" });
    for (const rule of rules) {
      const conflicts = this.findPurchaseRateRuleConflicts(rule, rule.id);
      const warning = conflicts.length
        ? `Pode empatar em especificidade com ${conflicts.length} outra${conflicts.length > 1 ? "s" : ""} regra${conflicts.length > 1 ? "s" : ""} ativa${conflicts.length > 1 ? "s" : ""} (${conflicts.map((item) => this.describeRuleForPurchaseConflict(item)).join("; ")}) -- nesse caso o preco aplicado fica zerado ate ajustar prioridade, vigencia ou escopo.`
        : null;
      if (rule.conflictWarning !== warning) {
        const patch: DbRecord = { conflict_warning: warning };
        this.patchLocalRow("purchase_rate_rules", rule.id, patch);
      }
    }
  }

  resolvePurchaseRateRule(input: unknown): ResolveRateResult {
    const data = resolvePurchaseRateInputSchema.parse(input);
    this.assertSupplierPartner(data.businessPartnerId, data.organizationId);
    const activeRules = this.listPurchaseRateRules({ businessPartnerId: data.businessPartnerId, status: "active" })
      .filter((rule) => rule.effectiveFrom <= data.operationDate && (!rule.effectiveTo || rule.effectiveTo >= data.operationDate))
      .filter((rule) => !rule.ownLegalEntityId || rule.ownLegalEntityId === data.ownLegalEntityId)
      .filter((rule) => !rule.counterpartyPartnerLegalEntityId || rule.counterpartyPartnerLegalEntityId === data.counterpartyPartnerLegalEntityId)
      .filter((rule) => !rule.productId || rule.productId === data.productId);
    const candidates = activeRules
      .filter((rule) => rule.operationScope === data.operationScope || rule.operationScope === "ALL")
      .map((rule) => ({ rule, score: (rule.counterpartyPartnerLegalEntityId ? 8 : 0) + (rule.ownLegalEntityId ? 4 : 0) + (rule.productId ? 2 : 0) + (rule.operationScope === data.operationScope ? 1 : 0) }));
    if (candidates.length === 0) {
      return { status: "missing", rule: null, rateValueCents: null, origin: "none", message: "Nenhuma regra de preco de compra aplicavel encontrada." };
    }
    const max = Math.max(...candidates.map((item) => item.score));
    const specific = candidates.filter((item) => item.score === max);
    const priority = Math.max(...specific.map((item) => item.rule.priority));
    const best = specific.filter((item) => item.rule.priority === priority);
    if (best.length > 1) return { status: "conflict", rule: null, rateValueCents: null, origin: "conflict", message: "Mais de uma regra igualmente especifica foi encontrada." };
    const rule = best[0].rule;
    return { status: "found", rule, rateValueCents: rule.rateValueCents, origin: rule.counterpartyPartnerLegalEntityId || rule.productId || rule.ownLegalEntityId ? "specific" : "general", message: null };
  }

  private assertPurchaseRateRule(data: ReturnType<typeof purchaseRateRuleInputSchema.parse>, exceptId?: string): void {
    this.assertSupplierPartner(data.businessPartnerId, data.organizationId);
    if (data.ownLegalEntityId) this.getLegalEntity(data.ownLegalEntityId);
    if (data.productId) this.getProduct(data.productId);
    if (data.counterpartyPartnerLegalEntityId) this.getPartnerLegalEntity(data.counterpartyPartnerLegalEntityId);
    const overlaps = this.listPurchaseRateRules({ businessPartnerId: data.businessPartnerId, status: "active" }).filter((rule) => {
      if (rule.id === exceptId) return false;
      const sameScope =
        rule.ownLegalEntityId === data.ownLegalEntityId &&
        rule.counterpartyPartnerLegalEntityId === data.counterpartyPartnerLegalEntityId &&
        rule.productId === data.productId &&
        rule.operationScope === data.operationScope &&
        rule.rateType === data.rateType;
      if (!sameScope) return false;
      const aEnd = data.effectiveTo ?? "9999-12-31";
      const bEnd = rule.effectiveTo ?? "9999-12-31";
      return data.effectiveFrom <= bEnd && rule.effectiveFrom <= aEnd;
    });
    if (overlaps.length > 0) throw new Error("Ja existe regra ativa conflitante para o mesmo escopo e vigencia.");
  }

  private async setPurchaseRateRuleActive(id: string, active: boolean): Promise<PurchaseRateRule> {
    const rule = this.getPurchaseRateRule(id);
    const patch: DbRecord = { is_active: active, updated_at: new Date().toISOString() };
    this.patchLocalRow("purchase_rate_rules", id, patch);
    await this.recomputePurchaseRateRuleConflictWarnings(rule.businessPartnerId);
    this.repriceOpenPurchaseOperations(rule.businessPartnerId);
    return this.getPurchaseRateRule(id);
  }

  // Salvar uma regra de entrada recalcula as compras em aberto do fornecedor
  // (como ja acontece com as regras de servico na cobranca). Antes o valor
  // ficava preso ao da importacao: ENTRADAS SP x Grao & Grao SP passou de
  // R$ 0,01 para R$ 0,50 por saca e as 2.057 compras continuavam a R$ 0,01.
  // Fica de fora: compra ja em acerto, cancelada, com valor manual, e quando
  // nenhuma regra (ou regras empatadas) se aplica -- nesse caso o valor atual
  // e' mantido.
  private repriceOpenPurchaseOperations(businessPartnerId: string): number {
    const rows = this.db.prepare(`SELECT * FROM operations
      WHERE responsible_partner_id = ? AND operation_type = 'PURCHASE' AND status IN ('DRAFT', 'CONFIRMED')
        AND purchase_settlement_status = 'UNSETTLED' AND COALESCE(rate_was_manually_overridden, 0) = 0`).all(businessPartnerId) as DbRecord[];
    if (!rows.length) return 0;
    const now = new Date().toISOString();
    let changed = 0;
    const trx = this.db.transaction(() => {
      for (const operation of rows.map(mapOperation)) {
        if (operation.manualOverrideReason?.startsWith(PACKAGING_OVERRIDE_PREFIX)) continue;
        const resolved = this.resolvePurchaseRateRule({
          organizationId: operation.organizationId,
          businessPartnerId,
          ownLegalEntityId: operation.ownLegalEntityId,
          counterpartyPartnerLegalEntityId: this.getOperationCounterpartyPartnerLegalEntityId(operation.fiscalDocumentId, businessPartnerId),
          productId: operation.productId,
          operationScope: operation.operationScope,
          operationDate: operation.operationDate
        });
        if (resolved.status !== "found" || resolved.rateValueCents === null) continue;
        const rate = resolved.rateValueCents;
        const amount = multiplyDecimalByCents(operation.quantitySacks, rate);
        if (rate === operation.appliedRateValueCents && amount === operation.serviceAmountCents && resolved.rule?.id === operation.purchaseRateRuleId) continue;
        this.db.prepare("UPDATE operations SET purchase_rate_rule_id = ?, applied_rate_value_cents = ?, service_amount_cents = ?, updated_at = ? WHERE id = ?")
          .run(resolved.rule?.id ?? null, rate, amount, now, operation.id);
        this.db.prepare(`INSERT INTO operation_rate_history (id, operation_id, previous_service_rate_rule_id, previous_rate_value_cents, previous_service_amount_cents, new_service_rate_rule_id, new_rate_value_cents, new_service_amount_cents, reason, changed_at) VALUES (?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?)`)
          .run(randomUUID(), operation.id, operation.appliedRateValueCents, operation.serviceAmountCents, rate, amount, "Regra de entrada alterada: compra em aberto recalculada.", now);
        changed += 1;
      }
    });
    trx();
    return changed;
  }

  // DAE referente a nota fiscal: guardado em fiscal_document_invoice_daes.
  private invoiceDaeMap(): Map<string, { reference: string | null; amountCents: number }> {
    if (!this.tableExists("fiscal_document_invoice_daes")) return new Map();
    return new Map((this.db.prepare("SELECT fiscal_document_id AS id, reference, amount_cents AS amount FROM fiscal_document_invoice_daes").all() as Array<{ id: string; reference: string | null; amount: number }>)
      .map((row) => [row.id, { reference: row.reference, amountCents: Number(row.amount ?? 0) }]));
  }

  private withInvoiceDae(document: FiscalDocument, map?: Map<string, { reference: string | null; amountCents: number }>): FiscalDocument {
    let dae = map?.get(document.id);
    if (!map && this.tableExists("fiscal_document_invoice_daes")) {
      const row = this.db.prepare("SELECT reference, amount_cents AS amount FROM fiscal_document_invoice_daes WHERE fiscal_document_id = ?").get(document.id) as { reference: string | null; amount: number } | undefined;
      dae = row ? { reference: row.reference, amountCents: Number(row.amount ?? 0) } : undefined;
    }
    return { ...document, invoiceDaeReference: dae?.reference ?? null, invoiceDaeAmountCents: dae?.amountCents ?? 0 };
  }

  private saveInvoiceDae(fiscalDocumentId: string, amountCents: number, reference: string | null | undefined): void {
    if (!this.tableExists("fiscal_document_invoice_daes")) return;
    const now = new Date().toISOString();
    if (amountCents > 0) {
      this.db.prepare(`INSERT INTO fiscal_document_invoice_daes (id, fiscal_document_id, reference, amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(fiscal_document_id) DO UPDATE SET reference = excluded.reference, amount_cents = excluded.amount_cents, updated_at = excluded.updated_at`)
        .run(fiscalDocumentId, fiscalDocumentId, reference?.trim() || null, amountCents, now, now);
    } else {
      this.db.prepare("DELETE FROM fiscal_document_invoice_daes WHERE fiscal_document_id = ?").run(fiscalDocumentId);
    }
  }

  listFiscalDocuments(filters: { organizationId?: string; ownLegalEntityId?: string; search?: string; status?: "DRAFT" | "PENDING" | "CONFIRMED" | "CANCELED" | "all"; includeThirdParty?: boolean; includeIssuedElsewhere?: boolean } = {}): FiscalDocument[] {
    // Notas emitidas por um CNPJ desta organizacao mas lancadas em outra (ex.:
    // nota da Prime para a SB, lancada na Villa para o cliente Paulo Baia, que
    // la' entra na cobranca como terceirizada). A tela de confirmacoes da Prime
    // precisa delas para emitir e assinar a confirmacao.
    const issuedElsewhereEntityIds = filters.organizationId && filters.includeIssuedElsewhere
      ? new Set(this.listLegalEntities({ organizationId: filters.organizationId, status: "all" }).filter((entity) => !this.isThirdPartyLegalEntity(entity, filters.organizationId)).map((entity) => entity.id))
      : null;
    // Nota terceirizada (emissora e' um CNPJ TERC-XML, nem a nossa propria
    // empresa) nunca bate com nenhum CNPJ ativo -- sem esse extra ela ficaria
    // invisivel pra sempre em "Notas e operacoes", ja que a lista normalmente
    // filtra por ownLegalEntityId do CNPJ selecionado no topo da tela. So'
    // liga com includeThirdParty=true (tela de gestao de notas) -- indicadores
    // agregados (Dashboard etc) continuam estritos ao CNPJ ativo, senao o
    // valor das notas terceirizadas vazaria pro total de TODOS os CNPJs.
    const thirdPartyEntityIds = filters.ownLegalEntityId && filters.includeThirdParty
      ? new Set(this.listLegalEntities({ status: "all" }).filter((entity) => this.isThirdPartyLegalEntity(entity, filters.organizationId)).map((entity) => entity.id))
      : null;
    const invoiceDaes = this.invoiceDaeMap();
    return (this.db.prepare("SELECT * FROM fiscal_documents ORDER BY issue_date DESC, updated_at DESC").all() as DbRecord[])
      .map(mapFiscalDocument)
      .map((item) => this.withInvoiceDae(item, invoiceDaes))
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId || (issuedElsewhereEntityIds?.has(item.ownLegalEntityId) ?? false))
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId || (thirdPartyEntityIds?.has(item.ownLegalEntityId) ?? false))
      .filter((item) => !filters.status || filters.status === "all" || item.status === filters.status)
      .filter((item) => this.matchesSearch([item.documentNumber, item.accessKey ?? "", item.pendingNotes ?? ""], filters.search));
  }

  getFiscalDocument(id: string): FiscalDocumentDetail {
    const row = this.db.prepare("SELECT * FROM fiscal_documents WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Nota nao encontrada.");
    const document = this.withInvoiceDae(mapFiscalDocument(row));
    if (!this.isOrganizationAllowed(document.organizationId)) throw new Error("Nota nao autorizada.");
    const items = (this.db.prepare("SELECT * FROM fiscal_document_items WHERE fiscal_document_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapFiscalDocumentItem);
    const operations = (this.db.prepare("SELECT * FROM operations WHERE fiscal_document_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapOperation);
    const hasEvents = this.tableExists("fiscal_document_events");
    const events = hasEvents ? (this.db.prepare("SELECT * FROM fiscal_document_events WHERE fiscal_document_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapFiscalDocumentEvent) : [];
    const mergeHistory = this.tableExists("fiscal_document_merge_history") ? (this.db.prepare("SELECT * FROM fiscal_document_merge_history WHERE fiscal_document_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapFiscalDocumentMergeHistory) : [];
    const rateHistory = this.tableExists("operation_rate_history")
      ? (this.db.prepare("SELECT * FROM operation_rate_history WHERE operation_id IN (SELECT id FROM operations WHERE fiscal_document_id = ?) ORDER BY changed_at").all(id) as DbRecord[]).map(mapOperationRateHistory)
      : [];
    const returns = this.tableExists("fiscal_document_returns")
      ? (this.db.prepare("SELECT * FROM fiscal_document_returns WHERE fiscal_document_id = ? ORDER BY return_date, created_at").all(id) as DbRecord[]).map(mapFiscalDocumentReturn)
      : [];
    return { document, items, operations, events, mergeHistory, rateHistory, returns };
  }

  // Conferencia de numeracao das notas EMITIDAS por uma empresa propria. A chave
  // de acesso traz CNPJ do emitente (pos. 7-20), serie (23-25) e numero (26-34);
  // por ela entram tambem notas lancadas em outro lugar (ex.: no destinatario).
  // Numeros entre o menor e o maior do periodo que nao estao no sistema saem
  // como "faltando", separando os cancelados (evento) e os marcados para nao cadastrar.
  getFiscalNumberingAudit(input: { ownLegalEntityId: string; periodStart: string; periodEnd: string }): { cnpj: string; series: Array<{ series: string; first: number; last: number; firstDate: string; lastDate: string; launched: number; canceled: number[]; ignored: number[]; missing: Array<{ number: number; reason: string; actionable: boolean }> }> } {
    const entity = this.getLegalEntity(input.ownLegalEntityId);
    if (!this.isOrganizationAllowed(entity.organizationId)) throw new Error("Empresa nao autorizada.");
    const cnpj = (entity.cnpj ?? "").replace(/\D/g, "");
    if (cnpj.length !== 14) throw new Error("Empresa sem CNPJ cadastrado.");
    const rows = this.db.prepare(`SELECT access_key AS key, document_number AS number, series, issue_date AS date, status FROM fiscal_documents
      WHERE issue_date BETWEEN ? AND ? AND ((access_key IS NOT NULL AND substr(access_key, 7, 14) = ? AND substr(access_key, 21, 2) = '55')
        OR (access_key IS NULL AND own_legal_entity_id = ? AND direction = 'OUTBOUND'))`)
      .all(input.periodStart, input.periodEnd, cnpj, input.ownLegalEntityId) as Array<{ key: string | null; number: string; series: string | null; date: string; status: string }>;
    const keyNumber = (key: string): { series: string; number: number } => ({ series: String(Number(key.slice(22, 25))), number: Number(key.slice(25, 34)) });
    const bySeries = new Map<string, { numbers: Map<number, string>; canceled: Set<number> }>();
    const group = (series: string) => {
      const found = bySeries.get(series) ?? { numbers: new Map<number, string>(), canceled: new Set<number>() };
      bySeries.set(series, found);
      return found;
    };
    for (const row of rows) {
      const parsed = row.key ? keyNumber(row.key) : { series: String(Number(row.series ?? "1") || 1), number: Number(String(row.number).replace(/\D/g, "")) };
      if (!Number.isFinite(parsed.number) || parsed.number <= 0) continue;
      const target = group(parsed.series);
      target.numbers.set(parsed.number, row.date);
      if (row.status === "CANCELED") target.canceled.add(parsed.number);
    }
    // Eventos de cancelamento e XMLs marcados para nao cadastrar, desta empresa (pela chave).
    const canceledKeys = this.tableExists("fiscal_document_events")
      ? (this.db.prepare("SELECT DISTINCT access_key AS key FROM fiscal_document_events WHERE event_type = 'CANCELLATION' AND substr(access_key, 7, 14) = ?").all(cnpj) as Array<{ key: string }>)
      : [];
    const ignoredKeys = this.db.prepare("SELECT DISTINCT access_key AS key FROM xml_import_files WHERE status = 'SKIPPED' AND json_extract(resolution_data_json, '$.ignore') = 1 AND substr(access_key, 7, 14) = ?").all(cnpj) as Array<{ key: string }>;
    // XMLs que o sistema ja tem (pasta do coletor): explicam por que um numero
    // ficou de fora (entre empresas proprias, nao e venda, complemento...).
    const xmlByNumber = new Map<string, string>();
    const inboxCanceled = new Set<string>();
    const inboxDir = this.directories ? joinPath(this.directories.xmlImportsDir, "collector-inbox") : "";
    if (inboxDir && existsSync(inboxDir)) {
      for (const name of readdirSync(inboxDir)) {
        if (/-eve\.xml$/i.test(name) && !/-ped-eve\.xml$/i.test(name)) {
          // Cancelamento que veio pelo coletor (pode ainda nao estar aplicado no banco).
          const event = readFileSync(joinPath(inboxDir, name), "utf8");
          const eventKey = event.match(/<chNFe>(\d{44})</)?.[1];
          if (eventKey && eventKey.slice(6, 20) === cnpj && /<tpEvento>110111</.test(event) && /<cStat>(135|155)</.test(event)) inboxCanceled.add(eventKey);
          continue;
        }
        const key = name.match(/(\d{44})-nfe\.xml$/i)?.[1];
        if (!key || key.slice(6, 20) !== cnpj) continue;
        const parsed = keyNumber(key);
        xmlByNumber.set(`${parsed.series}|${parsed.number}`, joinPath(inboxDir, name));
      }
    }
    // No computador principal da Villa os XMLs emitidos ficam na pasta da Vulpe.
    const vulpeRoot = "C:\\Vulpe\\NFe";
    if (existsSync(vulpeRoot)) {
      const pending = [vulpeRoot];
      while (pending.length) {
        const folder = pending.pop() as string;
        for (const entry of readdirSync(folder, { withFileTypes: true })) {
          if (entry.isDirectory()) { pending.push(joinPath(folder, entry.name)); continue; }
          if (/-eve\.xml$/i.test(entry.name) && !/-ped-eve\.xml$/i.test(entry.name)) {
            // Cancelamentos da Villa ficam so na pasta da Vulpe (nem sempre no banco).
            const event = readFileSync(joinPath(folder, entry.name), "utf8");
            const eventKey = event.match(/<chNFe>(\d{44})</)?.[1];
            if (eventKey && eventKey.slice(6, 20) === cnpj && /<tpEvento>110111</.test(event) && /<cStat>(135|155)</.test(event)) inboxCanceled.add(eventKey);
            continue;
          }
          const key = entry.name.match(/^(\d{44})-nfe\.xml$/i)?.[1];
          if (!key || key.slice(6, 20) !== cnpj) continue;
          const parsed = keyNumber(key);
          if (!xmlByNumber.has(`${parsed.series}|${parsed.number}`)) xmlByNumber.set(`${parsed.series}|${parsed.number}`, joinPath(folder, entry.name));
        }
      }
    }
    // So Villa e Grao (grupo principal): nota para a Prime e' venda para terceiro.
    const ownCnpjs = new Set((this.db.prepare("SELECT le.cnpj FROM legal_entities le JOIN organizations o ON o.id = le.organization_id WHERE le.cnpj IS NOT NULL AND COALESCE(le.document_prefix, '') <> 'TERC-XML' AND COALESCE(o.company_group, '') IN ('', 'principal')").all() as Array<{ cnpj: string }>).map((row) => row.cnpj.replace(/\D/g, "")));
    const SALE_CFOPS = new Set(["5101", "5102", "5103", "5106", "6101", "6102", "6103", "6106"]);
    const explain = (series: string, number: number): { reason: string; actionable: boolean } => {
      const filePath = xmlByNumber.get(`${series}|${number}`);
      if (!filePath) return { reason: "Sem XML no sistema (conferir na Sefaz/Vulpe)", actionable: true };
      const xml = readFileSync(filePath, "utf8");
      const status = xml.match(/<infProt[\s\S]*?<cStat>(\d+)</)?.[1] ?? "";
      if (status !== "100" && status !== "150") return { reason: `Nao autorizada (cStat ${status || "?"})`, actionable: false };
      const dest = xml.match(/<dest>[\s\S]*?<(?:CNPJ|CPF)>(\d+)</)?.[1] ?? "";
      if (ownCnpjs.has(dest)) return { reason: "Entre empresas proprias", actionable: false };
      const cfops = [...new Set([...xml.matchAll(/<CFOP>(\d+)</g)].map((match) => match[1]))];
      if (!cfops.length || !cfops.every((cfop) => SALE_CFOPS.has(cfop))) return { reason: `Nao e venda (CFOP ${cfops.join("+") || "?"})`, actionable: false };
      if (/COMPLEMENT/i.test(xml.match(/<natOp>([^<]*)</)?.[1] ?? "")) return { reason: "Nota complementar", actionable: false };
      return { reason: "Venda com XML no sistema, mas nao lancada", actionable: true };
    };
    const series = [...bySeries.entries()].map(([name, data]) => {
      const numbers = [...data.numbers.keys()].sort((left, right) => left - right);
      const first = numbers[0];
      const last = numbers[numbers.length - 1];
      const canceled = new Set(data.canceled);
      for (const key of [...canceledKeys.map((row) => row.key), ...inboxCanceled]) {
        const parsed = keyNumber(key);
        if (parsed.series === name && parsed.number >= first && parsed.number <= last && !data.numbers.has(parsed.number)) canceled.add(parsed.number);
      }
      const ignored = new Set<number>();
      for (const { key } of ignoredKeys) { const parsed = keyNumber(key); if (parsed.series === name && parsed.number >= first && parsed.number <= last && !data.numbers.has(parsed.number)) ignored.add(parsed.number); }
      const missing: Array<{ number: number; reason: string; actionable: boolean }> = [];
      for (let number = first; number <= last; number += 1) if (!data.numbers.has(number) && !canceled.has(number) && !ignored.has(number)) missing.push({ number, ...explain(name, number) });
      return {
        series: name, first, last, firstDate: data.numbers.get(first) ?? "", lastDate: data.numbers.get(last) ?? "",
        launched: numbers.filter((number) => !data.canceled.has(number)).length,
        canceled: [...canceled].sort((left, right) => left - right), ignored: [...ignored].sort((left, right) => left - right), missing
      };
    }).sort((left, right) => left.series.localeCompare(right.series, "pt-BR", { numeric: true }));
    return { cnpj, series };
  }

  // Mesmo calculo que a lista de notas fazia abrindo nota por nota
  // (getFiscalDocument), mas numa consulta so. No site cada abertura era uma
  // ida ao servidor: 2 mil notas = 2 mil chamadas.
  listFiscalDocumentServiceSummaries(ids: string[]): Record<string, { sacks: string; rateCents: number | null; serviceCents: number; missingRate: boolean }> {
    const result: Record<string, { sacks: string; rateCents: number | null; serviceCents: number; missingRate: boolean }> = {};
    if (!ids.length) return result;
    const documents = this.db.prepare("SELECT id, organization_id AS organizationId FROM fiscal_documents WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(ids)) as Array<{ id: string; organizationId: string }>;
    const allowed = new Set(documents.filter((document) => this.isOrganizationAllowed(document.organizationId)).map((document) => document.id));
    const operations = (this.db.prepare("SELECT * FROM operations WHERE fiscal_document_id IN (SELECT value FROM json_each(?)) ORDER BY created_at").all(JSON.stringify([...allowed])) as DbRecord[]).map(mapOperation);
    const byDocument = new Map<string, Operation[]>();
    for (const operation of operations) {
      const list = byDocument.get(operation.fiscalDocumentId) ?? [];
      list.push(operation);
      byDocument.set(operation.fiscalDocumentId, list);
    }
    for (const id of allowed) {
      const documentOperations = byDocument.get(id) ?? [];
      const rateValues = Array.from(new Set(documentOperations.map((operation) => operation.appliedRateValueCents)));
      result[id] = {
        sacks: documentOperations.map((operation) => operation.quantitySacks).reduce((total, value) => String(Number(total) + Number(value)), "0"),
        rateCents: rateValues.length === 1 ? rateValues[0] : null,
        serviceCents: documentOperations.reduce((total, operation) => total + operation.serviceAmountCents, 0),
        missingRate: documentOperations.some((operation) => operation.appliedRateValueCents === 0)
      };
    }
    return result;
  }

  addFiscalDocumentReturn(input: unknown): FiscalDocumentDetail {
    const data = fiscalDocumentReturnInputSchema.parse(input);
    const detail = this.getFiscalDocument(data.fiscalDocumentId);
    if (detail.document.status === "CANCELED") throw new Error("Nota cancelada nao aceita devolucao.");
    if (isPackagingDocument({ documentNotes: detail.document.notes, overrideReasons: detail.operations.map((item) => item.manualOverrideReason) })) throw new Error("Remessa de sacaria nao tem sacas de cafe para devolver.");
    const saleOperations = detail.operations.filter((operation) => operation.operationType === "SALE" && operation.status !== "CANCELED");
    if (!saleOperations.length) throw new Error("Esta nota nao possui operacao de venda para ajustar na cobranca.");
    this.assertReturnCanChangeBilling(saleOperations);
    const quantitySacks = data.inputUnit === "KG" ? divideDecimalText(data.inputQuantity, "60") : normalizeDecimalText(data.inputQuantity);
    const grossTotal = saleOperations.reduce((sum, operation) => sum + decimalTextToScaled(operation.grossQuantitySacks), 0n);
    const alreadyReturned = detail.returns.reduce((sum, item) => sum + decimalTextToScaled(item.quantitySacks), 0n);
    if (alreadyReturned + decimalTextToScaled(quantitySacks) > grossTotal) throw new Error("A devolucao informada ultrapassa a quantidade original da nota.");
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      this.db.prepare(`INSERT INTO fiscal_document_returns (id, fiscal_document_id, return_date, input_unit, input_quantity_decimal, quantity_sacks_decimal, reason, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), data.fiscalDocumentId, data.returnDate, data.inputUnit, normalizeDecimalText(data.inputQuantity), quantitySacks, data.reason.trim(), now, now);
      this.recalculateDocumentReturnQuantities(data.fiscalDocumentId);
    });
    trx();
    return this.getFiscalDocument(data.fiscalDocumentId);
  }

  deleteFiscalDocumentReturn(id: string): FiscalDocumentDetail {
    const row = this.db.prepare("SELECT * FROM fiscal_document_returns WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Devolucao nao encontrada.");
    const documentId = String(row.fiscal_document_id);
    const detail = this.getFiscalDocument(documentId);
    this.assertReturnCanChangeBilling(detail.operations.filter((operation) => operation.operationType === "SALE" && operation.status !== "CANCELED"));
    const trx = this.db.transaction(() => {
      this.db.prepare("DELETE FROM fiscal_document_returns WHERE id = ?").run(id);
      this.recalculateDocumentReturnQuantities(documentId);
    });
    trx();
    return this.getFiscalDocument(documentId);
  }

  private assertReturnCanChangeBilling(operations: Operation[]): void {
    for (const operation of operations) {
      if (!operation.clientChargeId) continue;
      const charge = this.getClientCharge(operation.clientChargeId).charge;
      if (charge.paidAmountCents > 0 || charge.status === "PAID") throw new Error("Nao e possivel alterar devolucoes depois que a cobranca recebeu pagamento.");
    }
  }

  private recalculateDocumentReturnQuantities(documentId: string): void {
    const operations = (this.db.prepare("SELECT * FROM operations WHERE fiscal_document_id = ? AND operation_type = 'SALE' AND status <> 'CANCELED' ORDER BY created_at, id").all(documentId) as DbRecord[]).map(mapOperation);
    const returnRows = this.db.prepare("SELECT quantity_sacks_decimal FROM fiscal_document_returns WHERE fiscal_document_id = ?").all(documentId) as Array<{ quantity_sacks_decimal: string }>;
    let remainingReturn = returnRows.reduce((sum, row) => sum + decimalTextToScaled(row.quantity_sacks_decimal), 0n);
    const scale = 1_000_000n;
    const scaledToText = (value: bigint): string => {
      const whole = value / scale;
      const fraction = (value % scale).toString().padStart(6, "0").replace(/0+$/, "");
      return fraction ? `${whole}.${fraction}` : whole.toString();
    };
    const changedCharges = new Set<string>();
    const now = new Date().toISOString();
    for (const operation of operations) {
      const gross = decimalTextToScaled(operation.grossQuantitySacks);
      const deducted = remainingReturn > gross ? gross : remainingReturn;
      remainingReturn -= deducted;
      const net = scaledToText(gross - deducted);
      const amount = multiplyDecimalByCents(net, operation.appliedRateValueCents);
      this.db.prepare("UPDATE operations SET quantity_sacks_decimal = ?, service_amount_cents = ?, updated_at = ? WHERE id = ?").run(net, amount, now, operation.id);
      if (operation.clientChargeId) {
        this.db.prepare(`UPDATE client_charge_operations SET quantity_sacks_decimal_snapshot = ?, service_amount_cents_snapshot = ?
          WHERE client_charge_id = ? AND operation_id = ? AND released_at IS NULL`).run(net, amount, operation.clientChargeId, operation.id);
        changedCharges.add(operation.clientChargeId);
      }
    }
    changedCharges.forEach((chargeId) => this.recalculateClientCharge(chargeId));
  }

  // Nota triangulada: quando a nota representa uma compra de um fornecedor
  // revendida a outro corretor/cliente na mesma remessa, o segundo parceiro
  // precisa ter o papel oposto ao do parceiro principal (ver migration
  // 033_fiscal_document_secondary_partner).
  private assertSecondaryPartner(data: { organizationId: string; responsiblePartnerId: string; operationType: "PURCHASE" | "SALE"; secondaryResponsiblePartnerId?: string | null; secondaryOperationType?: "PURCHASE" | "SALE" | null }): void {
    if (!data.secondaryResponsiblePartnerId) return;
    if (data.secondaryResponsiblePartnerId === data.responsiblePartnerId) throw new Error("O parceiro secundario da nota triangulada precisa ser diferente do parceiro principal.");
    const secondaryType = data.secondaryOperationType ?? (data.operationType === "PURCHASE" ? "SALE" : "PURCHASE");
    if (secondaryType === data.operationType) throw new Error("O tipo de operacao secundario precisa ser o oposto do principal numa nota triangulada.");
    if (secondaryType === "PURCHASE") this.assertSupplierPartner(data.secondaryResponsiblePartnerId, data.organizationId);
    else this.assertClientPartner(data.secondaryResponsiblePartnerId, data.organizationId);
  }

  createFiscalDocument(input: unknown): FiscalDocumentDetail {
    const data = fiscalDocumentInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const own = this.getLegalEntity(data.ownLegalEntityId);
    if (own.organizationId !== data.organizationId && !this.isThirdPartyLegalEntity(own, data.organizationId)) throw new Error("CNPJ proprio pertence a outra organizacao.");
    if (data.operationType === "PURCHASE") this.assertSupplierPartner(data.responsiblePartnerId, data.organizationId);
    else this.assertClientPartner(data.responsiblePartnerId, data.organizationId);
    this.assertSecondaryPartner(data);
    if (data.accessKey) {
      const duplicate = this.db.prepare("SELECT id FROM fiscal_documents WHERE access_key = ?").get(data.accessKey);
      if (duplicate) throw new Error("Chave de acesso ja cadastrada.");
    }
    const duplicateWarning = this.detectPossibleDuplicate(data);
    const id = randomUUID();
    const now = new Date().toISOString();
    const status = data.hasPendingIssues ? "PENDING" : "DRAFT";
    const direction = data.operationType === "PURCHASE" ? "INBOUND" : "OUTBOUND";
    const secondaryOperationType = data.secondaryResponsiblePartnerId ? (data.secondaryOperationType ?? (data.operationType === "PURCHASE" ? "SALE" : "PURCHASE")) : null;
    this.db.prepare(`INSERT INTO fiscal_documents (
      id, organization_id, own_legal_entity_id, responsible_partner_id, partner_legal_entity_id, secondary_responsible_partner_id, secondary_operation_type, document_type, access_key,
      document_number, series, issue_date, total_amount_cents, status, has_pending_issues, pending_notes, duplicate_warning,
      notes, confirmed_at, canceled_at, cancel_reason, created_at, updated_at, direction
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'MANUAL_INVOICE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.responsiblePartnerId, data.partnerLegalEntityId, data.secondaryResponsiblePartnerId ?? null, secondaryOperationType, data.accessKey, data.documentNumber, data.series, data.issueDate, data.totalAmountCents, status, data.hasPendingIssues ? 1 : 0, data.pendingNotes, duplicateWarning, data.notes, now, now, direction);
    const freightDaeAmountCents = data.freightDaeAmountCents ?? 0;
    this.db.prepare("UPDATE fiscal_documents SET contract_number = ?, billing_observations = ?, freight_dae_reference = ?, freight_dae_amount_cents = ?, has_financial_service = ? WHERE id = ?")
      .run(data.contractNumber?.trim() || null, data.billingObservations ?? null, freightDaeAmountCents > 0 ? data.freightDaeReference?.trim() || null : null, freightDaeAmountCents, data.hasFinancialService ? 1 : 0, id);
    this.saveInvoiceDae(id, data.invoiceDaeAmountCents ?? 0, data.invoiceDaeReference);
    return this.getFiscalDocument(id);
  }

  updateFiscalDocument(id: string, input: unknown): FiscalDocumentDetail {
    const previous = this.getFiscalDocument(id);
    const data = fiscalDocumentInputSchema.parse(input);
    if (data.operationType === "PURCHASE") this.assertSupplierPartner(data.responsiblePartnerId, data.organizationId);
    else this.assertClientPartner(data.responsiblePartnerId, data.organizationId);
    this.assertSecondaryPartner(data);
    if (previous.operations.some((op) => op.billingStatus !== "UNBILLED" || op.purchaseSettlementStatus !== "UNSETTLED")) throw new Error("Nota vinculada a cobranca/acerto. Libere o vinculo antes de editar.");
    const reassigning = data.responsiblePartnerId !== previous.document.responsiblePartnerId;
    if (data.organizationId !== previous.document.organizationId) throw new Error("A organizacao da nota nao pode ser alterada.");
    if (previous.document.status === "CANCELED") throw new Error("Nota cancelada nao pode ser editada.");
    if (reassigning && (data.secondaryResponsiblePartnerId !== previous.document.secondaryResponsiblePartnerId || data.ownLegalEntityId !== previous.document.ownLegalEntityId || data.issueDate !== previous.document.issueDate || data.partnerLegalEntityId !== previous.document.partnerLegalEntityId)) throw new Error("Corrija o responsavel separadamente dos demais dados comerciais.");
    const transaction = this.db.transaction(() => {
    const duplicateWarning = this.detectPossibleDuplicate(data, id);
    const direction = data.operationType === "PURCHASE" ? "INBOUND" : "OUTBOUND";
    const secondaryOperationType = data.secondaryResponsiblePartnerId ? (data.secondaryOperationType ?? (data.operationType === "PURCHASE" ? "SALE" : "PURCHASE")) : null;
    this.db.prepare(`UPDATE fiscal_documents SET own_legal_entity_id = ?, responsible_partner_id = ?, partner_legal_entity_id = ?, secondary_responsible_partner_id = ?, secondary_operation_type = ?, access_key = ?, document_number = ?, series = ?, issue_date = ?, total_amount_cents = ?, has_pending_issues = ?, pending_notes = ?, duplicate_warning = ?, notes = ?, updated_at = ?, direction = ? WHERE id = ?`)
      .run(data.ownLegalEntityId, data.responsiblePartnerId, data.partnerLegalEntityId, data.secondaryResponsiblePartnerId ?? null, secondaryOperationType, data.accessKey, data.documentNumber, data.series, data.issueDate, data.totalAmountCents, data.hasPendingIssues ? 1 : 0, data.pendingNotes, duplicateWarning, data.notes, new Date().toISOString(), direction, id);
    const freightDaeAmountCents = data.freightDaeAmountCents === undefined ? previous.document.freightDaeAmountCents ?? 0 : data.freightDaeAmountCents;
    const freightDaeReference = freightDaeAmountCents > 0
      ? (data.freightDaeReference === undefined ? previous.document.freightDaeReference : data.freightDaeReference?.trim() || null)
      : null;
    const hasFinancialService = data.hasFinancialService ?? previous.document.hasFinancialService ?? false;
    if (data.invoiceDaeAmountCents !== undefined) {
      this.saveInvoiceDae(id, data.invoiceDaeAmountCents, data.invoiceDaeAmountCents > 0 ? (data.invoiceDaeReference === undefined ? previous.document.invoiceDaeReference : data.invoiceDaeReference) : null);
    }
    this.db.prepare("UPDATE fiscal_documents SET contract_number = ?, billing_observations = ?, freight_dae_reference = ?, freight_dae_amount_cents = ?, has_financial_service = ? WHERE id = ?")
      .run(data.contractNumber === undefined ? previous.document.contractNumber ?? null : data.contractNumber?.trim() || null, data.billingObservations === undefined ? previous.document.billingObservations ?? null : data.billingObservations, freightDaeReference, freightDaeAmountCents, hasFinancialService ? 1 : 0, id);
    const financialServiceChanged = hasFinancialService !== (previous.document.hasFinancialService ?? false);
    if (reassigning || financialServiceChanged) {
      const now = new Date().toISOString();
      for (const op of previous.operations.filter((item) => item.responsiblePartnerId === previous.document.responsiblePartnerId)) {
        if (op.manualOverrideReason?.startsWith(PACKAGING_OVERRIDE_PREFIX)) {
          this.db.prepare("UPDATE operations SET responsible_partner_id = ?, updated_at = ? WHERE id = ?").run(data.responsiblePartnerId, now, op.id);
          continue;
        }
        const input = { organizationId: op.organizationId, businessPartnerId: data.responsiblePartnerId, ownLegalEntityId: op.ownLegalEntityId, counterpartyPartnerLegalEntityId: data.partnerLegalEntityId, productId: op.productId, operationScope: op.operationScope, operationDate: op.operationDate, hasFinancialService, destinationStateUf: this.destinationStateUfForDocument(previous.document.id, op.ownLegalEntityId), icmsFullyCollected: this.fiscalDocumentIcmsFullyCollected(previous.document.id) };
        const resolved = op.operationType === "PURCHASE" ? this.resolvePurchaseRateRule(input) : this.resolveServiceRateRule(input);
        if (resolved.status === "conflict") throw new Error("O novo responsavel possui tarifas conflitantes. Ajuste as regras antes de trocar.");
        const rate = resolved.rateValueCents ?? 0;
        const amount = multiplyDecimalByCents(op.quantitySacks, rate);
        this.db.prepare(`UPDATE operations SET responsible_partner_id = ?, service_rate_rule_id = ?, purchase_rate_rule_id = ?, applied_rate_value_cents = ?, service_amount_cents = ?, rate_was_manually_overridden = 0, manual_rate_value_cents = NULL, manual_override_reason = NULL, updated_at = ? WHERE id = ?`)
          .run(data.responsiblePartnerId, op.operationType === "SALE" ? resolved.rule?.id ?? null : null, op.operationType === "PURCHASE" ? resolved.rule?.id ?? null : null, rate, amount, now, op.id);
        const reason = reassigning
          ? `Responsavel alterado: ${previous.document.responsiblePartnerId} -> ${data.responsiblePartnerId}. Tarifa recalculada para o novo responsavel.`
          : `Condicao de financeiro alterada para ${hasFinancialService ? "com financeiro" : "sem financeiro"}.`;
        this.db.prepare(`INSERT INTO operation_rate_history (id, operation_id, previous_service_rate_rule_id, previous_rate_value_cents, previous_service_amount_cents, new_service_rate_rule_id, new_rate_value_cents, new_service_amount_cents, reason, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(randomUUID(), op.id, op.serviceRateRuleId, op.appliedRateValueCents, op.serviceAmountCents, op.operationType === "SALE" ? resolved.rule?.id ?? null : null, rate, amount, reason, now);
      }
      // A confirmacao de negocio registra a negociacao entre as empresas e
      // guarda seus proprios snapshots. Trocar o cliente/corretor responsavel
      // pela cobranca nao altera essa confirmacao e, por isso, nao deve
      // reabrir uma nota que ja estava confirmada. Alterar a condicao de
      // financeiro continua exigindo nova confirmacao comercial.
      if (financialServiceChanged) {
        this.db.prepare("UPDATE fiscal_documents SET status = 'DRAFT', confirmed_at = NULL WHERE id = ?").run(id);
        this.db.prepare("UPDATE operations SET status = 'DRAFT' WHERE fiscal_document_id = ?").run(id);
      }
    }
    });
    transaction();
    return this.getFiscalDocument(id);
  }

  deleteFiscalDocument(id: string): void {
    const detail = this.getFiscalDocument(id);
    const linkedCharge = detail.operations.find((operation) => operation.clientChargeId || operation.billingStatus !== "UNBILLED");
    if (linkedCharge) throw new Error("Nota ja vinculada a cobranca. Cancele/libere a cobranca antes de excluir.");
    if (this.fiscalDocumentHasActiveDeal(id)) throw new Error("Nota ja vinculada a fechamento ativo. Cancele o fechamento ou remova o vinculo antes de excluir.");
    const xmlImportJobIds = this.tableExists("xml_import_files")
      ? (this.db.prepare("SELECT DISTINCT import_job_id FROM xml_import_files WHERE fiscal_document_id = ?").all(id) as Array<{ import_job_id: string }>).map((row) => row.import_job_id)
      : [];
    const trx = this.db.transaction(() => {
      if (this.tableExists("spreadsheet_import_rows")) this.db.prepare("UPDATE spreadsheet_import_rows SET fiscal_document_id = NULL, operation_id = NULL WHERE fiscal_document_id = ? OR operation_id IN (SELECT id FROM operations WHERE fiscal_document_id = ?)").run(id, id);
      if (this.tableExists("xml_import_files")) this.db.prepare("UPDATE xml_import_files SET fiscal_document_id = NULL, status = 'REVERTED', updated_at = ? WHERE fiscal_document_id = ?").run(new Date().toISOString(), id);
      if (this.tableExists("fiscal_document_merge_history")) this.db.prepare("DELETE FROM fiscal_document_merge_history WHERE fiscal_document_id = ?").run(id);
      if (this.tableExists("fiscal_document_events")) this.db.prepare("DELETE FROM fiscal_document_events WHERE fiscal_document_id = ?").run(id);
      // Aqui so' restam vinculos de confirmacoes canceladas (ver guarda acima):
      // a confirmacao cancelada continua existindo, apenas sem a nota excluida.
      if (this.tableExists("deal_confirmation_fiscal_documents")) this.db.prepare("DELETE FROM deal_confirmation_fiscal_documents WHERE fiscal_document_id = ?").run(id);
      if (this.tableExists("deal_confirmation_operations")) this.db.prepare("DELETE FROM deal_confirmation_operations WHERE operation_id IN (SELECT id FROM operations WHERE fiscal_document_id = ?)").run(id);
      this.db.prepare("DELETE FROM operations WHERE fiscal_document_id = ?").run(id);
      this.db.prepare("DELETE FROM fiscal_document_items WHERE fiscal_document_id = ?").run(id);
      this.db.prepare("DELETE FROM fiscal_documents WHERE id = ?").run(id);
      xmlImportJobIds.forEach((jobId) => {
        this.recountXmlImportJob(jobId);
        this.reconcileXmlImportJobStatus(jobId);
      });
    });
    trx();
  }

  // Notas com o MESMO item gravado varias vezes (ex.: agosto/2026: 4 itens de
  // 650 sc numa nota de 650 sc). Mantem um item por grupo de itens identicos e
  // apaga os repetidos e as operacoes deles, so' quando a soma dos itens passa
  // do valor da nota. Nao mexe se algum repetido estiver em cobranca,
  // confirmacao ou conta a pagar (devolve o motivo). dryRun: so' relata.
  removeDuplicateFiscalDocumentItems(fiscalDocumentId: string, dryRun = true): { fiscalDocumentId: string; documentNumber: string; status: "FIXED" | "WOULD_FIX" | "NOTHING" | "BLOCKED"; removedItems: number; removedOperations: number; reason: string | null } {
    const detail = this.getFiscalDocument(fiscalDocumentId);
    const document = detail.document;
    this.assertOrganizationWritable(document.organizationId);
    const result = (status: "FIXED" | "WOULD_FIX" | "NOTHING" | "BLOCKED", removedItems = 0, removedOperations = 0, reason: string | null = null) => ({ fiscalDocumentId, documentNumber: document.documentNumber, status, removedItems, removedOperations, reason });
    const itemsTotal = detail.items.reduce((sum, item) => sum + (item.totalAmountCents ?? 0), 0);
    if (!(itemsTotal > document.totalAmountCents * 1.01)) return result("NOTHING", 0, 0, "Soma dos itens confere com a nota.");
    const groups = new Map<string, typeof detail.items>();
    for (const item of detail.items) {
      const key = [item.productId ?? "", item.description.trim().toUpperCase(), item.quantity, item.unit, item.unitPriceDecimal, item.totalAmountCents, item.sacksQuantity ?? ""].join("|");
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const references = (operationId: string): string[] => {
      const found: string[] = [];
      if (this.db.prepare("SELECT 1 FROM client_charge_operations WHERE operation_id = ? LIMIT 1").get(operationId)) found.push("cobrança");
      if (this.db.prepare("SELECT 1 FROM deal_confirmation_operations WHERE operation_id = ? LIMIT 1").get(operationId)) found.push("fechamento");
      if (this.db.prepare("SELECT 1 FROM account_payable_operations WHERE operation_id = ? LIMIT 1").get(operationId)) found.push("conta a pagar");
      return found;
    };
    const liveOperations = detail.operations.filter((operation) => operation.status !== "CANCELED");
    const operationsOf = (itemIds: Set<string>) => liveOperations.filter((operation) => operation.fiscalDocumentItemId && itemIds.has(operation.fiscalDocumentItemId));
    const inUse = (operation: (typeof liveOperations)[number]) => references(operation.id).length > 0 || operation.billingStatus !== "UNBILLED";
    const toRemoveItems: string[] = [];
    const toRemoveOperations: string[] = [];
    const moveOperations: Array<{ operationId: string; itemId: string }> = [];
    const keptOperationByRemoved = new Map<string, string>();
    for (const items of groups.values()) {
      if (items.length < 2) continue;
      const groupOperations = operationsOf(new Set(items.map((item) => item.id)));
      // Item que fica: o que ja tem operacao em uso; senao o mais antigo.
      const ordered = [...items].sort((left, right) => {
        const leftUsed = groupOperations.some((operation) => operation.fiscalDocumentItemId === left.id && inUse(operation)) ? 0 : 1;
        const rightUsed = groupOperations.some((operation) => operation.fiscalDocumentItemId === right.id && inUse(operation)) ? 0 : 1;
        return leftUsed - rightUsed || left.createdAt.localeCompare(right.createdAt);
      });
      const keep = ordered[0];
      // Fica UMA operacao por tipo (uma venda; uma compra na triangulada), presa
      // ao item que fica: a que ja esta em uso; senao a do cliente atual da nota
      // (as outras sao sobras de trocas de cliente); senao a mais recente.
      const currentPartners = new Set([document.responsiblePartnerId, document.secondaryResponsiblePartnerId].filter(Boolean));
      const byKind = new Map<string, typeof groupOperations>();
      for (const operation of groupOperations) byKind.set(operation.operationType, [...(byKind.get(operation.operationType) ?? []), operation]);
      for (const operations of byKind.values()) {
        const sorted = [...operations].sort((left, right) => (inUse(left) ? 0 : 1) - (inUse(right) ? 0 : 1)
          || (currentPartners.has(left.responsiblePartnerId) ? 0 : 1) - (currentPartners.has(right.responsiblePartnerId) ? 0 : 1)
          || right.createdAt.localeCompare(left.createdAt));
        const kept = sorted[0];
        if (kept.fiscalDocumentItemId !== keep.id) moveOperations.push({ operationId: kept.id, itemId: keep.id });
        for (const operation of sorted.slice(1)) {
          const used = references(operation.id);
          if (used.length || operation.billingStatus !== "UNBILLED") return result("BLOCKED", 0, 0, `Item repetido já usado em ${used.length ? used.join(", ") : "cobrança"} (operação ${operation.billingStatus}).`);
          toRemoveOperations.push(operation.id);
          keptOperationByRemoved.set(operation.id, kept.id);
        }
      }
      toRemoveItems.push(...ordered.slice(1).map((item) => item.id));
    }
    if (!toRemoveItems.length) return result("NOTHING", 0, 0, "Itens diferentes entre si; nada a juntar.");
    if (dryRun) return result("WOULD_FIX", toRemoveItems.length, toRemoveOperations.length);
    this.db.transaction(() => {
      const now = new Date().toISOString();
      for (const move of moveOperations) this.db.prepare("UPDATE operations SET fiscal_document_item_id = ?, updated_at = ? WHERE id = ?").run(move.itemId, now, move.operationId);
      for (const operationId of toRemoveOperations) {
        const kept = keptOperationByRemoved.get(operationId) ?? null;
        this.db.prepare("DELETE FROM operation_rate_history WHERE operation_id = ?").run(operationId);
        this.db.prepare("DELETE FROM billing_alert_ignores WHERE operation_id = ?").run(operationId);
        this.db.prepare("UPDATE spreadsheet_import_rows SET operation_id = ? WHERE operation_id = ?").run(kept, operationId);
        this.db.prepare("DELETE FROM operations WHERE id = ?").run(operationId);
      }
      for (const itemId of toRemoveItems) {
        if (this.db.prepare("SELECT 1 FROM operations WHERE fiscal_document_item_id = ? LIMIT 1").get(itemId)) throw new Error("Item repetido ainda tem operação; nada foi alterado.");
        this.db.prepare("DELETE FROM fiscal_document_items WHERE id = ?").run(itemId);
      }
      this.db.prepare("UPDATE fiscal_documents SET updated_at = ? WHERE id = ?").run(now, fiscalDocumentId);
    })();
    return result("FIXED", toRemoveItems.length, toRemoveOperations.length);
  }

  addFiscalDocumentItem(input: unknown): FiscalDocumentItem {
    const data = fiscalDocumentItemInputSchema.parse(input);
    const detail = this.getFiscalDocument(data.fiscalDocumentId);
    if (detail.document.status === "CONFIRMED" || detail.document.status === "CANCELED") throw new Error("Nota confirmada ou cancelada nao pode receber itens.");
    if (data.productId) this.getProduct(data.productId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO fiscal_document_items (id, fiscal_document_id, product_id, description, quantity_decimal, unit, unit_price_decimal, total_amount_cents, sacks_quantity_decimal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.fiscalDocumentId, data.productId, data.description, normalizeDecimalText(data.quantity), data.unit, normalizeDecimalText(data.unitPriceDecimal), data.totalAmountCents, data.sacksQuantity ? normalizeDecimalText(data.sacksQuantity) : null, now, now);
    return this.getFiscalDocument(data.fiscalDocumentId).items.find((item) => item.id === id) as FiscalDocumentItem;
  }

  listOperations(filters: { organizationId?: string; organizationIds?: string[]; ownLegalEntityId?: string; responsiblePartnerId?: string; periodStart?: string; periodEnd?: string; status?: FiscalDocumentStatus | "all"; billingStatus?: Operation["billingStatus"] | "all" } = {}): Operation[] {
    return (this.db.prepare("SELECT * FROM operations ORDER BY operation_date DESC, created_at DESC").all() as DbRecord[])
      .map(mapOperation)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.organizationIds || filters.organizationIds.includes(item.organizationId))
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId)
      .filter((item) => !filters.responsiblePartnerId || item.responsiblePartnerId === filters.responsiblePartnerId)
      .filter((item) => !filters.periodStart || item.operationDate >= filters.periodStart)
      .filter((item) => !filters.periodEnd || item.operationDate <= filters.periodEnd)
      .filter((item) => !filters.status || filters.status === "all" || item.status === filters.status)
      .filter((item) => !filters.billingStatus || filters.billingStatus === "all" || item.billingStatus === filters.billingStatus)

  }

  addOperation(input: unknown): Operation {
    const data = operationInputSchema.parse(input);
    const detail = this.getFiscalDocument(data.fiscalDocumentId);
    if (detail.document.status === "CONFIRMED" || detail.document.status === "CANCELED") throw new Error("Nota confirmada ou cancelada nao pode receber operacoes.");
    return this.insertOperation(data, detail);
  }

  private insertOperation(data: {
    fiscalDocumentId: string;
    fiscalDocumentItemId: string | null;
    ownLegalEntityId: string;
    responsiblePartnerId: string;
    productId: string | null;
    operationType: "PURCHASE" | "SALE";
    operationScope: "INTERNAL" | "EXTERNAL";
    operationDate: string;
    quantitySacks: string;
    manualRateValueCents: number | null;
    manualOverrideReason: string | null;
    notes: string | null;
    counterpartyPartnerLegalEntityId?: string | null;
  }, detail: FiscalDocumentDetail): Operation {
    const isPurchase = data.operationType === "PURCHASE";
    // A contraparte pra resolver o preco por saca normalmente e' a da propria
    // nota fiscal -- mas numa nota triangulada a segunda perna precisa
    // resolver contra a empresa do PARCEIRO SECUNDARIO (ver
    // completeFiscalDocumentTriangulation/processXmlImportFile), nao contra a
    // contraparte original, senao regras especificas por empresa (ex:
    // "Primavera: R$4,00/saca") nunca batem e a operacao cai sempre na regra
    // generica de escopo (UF).
    const counterpartyPartnerLegalEntityId = data.counterpartyPartnerLegalEntityId !== undefined
      ? data.counterpartyPartnerLegalEntityId
      : detail.document.partnerLegalEntityId;
    // Nota de entrada (compra): resolve o preco por saca que PAGAMOS ao
    // fornecedor (purchase_rate_rules), nao a comissao que cobramos de
    // cliente -- sao conceitos diferentes, cada um com sua propria tabela de
    // regras (ver bloco purchase_rate_rules acima).
    const resolved = isPurchase
      ? this.resolvePurchaseRateRule({
          organizationId: detail.document.organizationId,
          businessPartnerId: data.responsiblePartnerId,
          ownLegalEntityId: data.ownLegalEntityId,
          counterpartyPartnerLegalEntityId,
          productId: data.productId,
          operationScope: data.operationScope,
          operationDate: data.operationDate,
          hasFinancialService: detail.document.hasFinancialService
        })
      : this.resolveServiceRateRule({
          organizationId: detail.document.organizationId,
          businessPartnerId: data.responsiblePartnerId,
          ownLegalEntityId: data.ownLegalEntityId,
          counterpartyPartnerLegalEntityId,
          productId: data.productId,
          operationScope: data.operationScope,
          operationDate: data.operationDate,
          hasFinancialService: detail.document.hasFinancialService,
          destinationStateUf: this.destinationStateUfForDocument(detail.document.id, data.ownLegalEntityId),
          icmsFullyCollected: this.fiscalDocumentIcmsFullyCollected(detail.document.id)
        });
    if (resolved.status === "conflict") throw new Error(isPurchase ? "Conflito ao resolver preco de compra por saca." : "Conflito ao resolver regra por saca.");
    const manual = data.manualRateValueCents !== null;
    if (manual && !data.manualOverrideReason) throw new Error("Informe o motivo para alterar manualmente o valor por saca.");
    const rate = data.manualRateValueCents ?? resolved.rateValueCents ?? 0;
    const amount = multiplyDecimalByCents(data.quantitySacks, rate);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO operations (
      id, fiscal_document_id, fiscal_document_item_id, organization_id, own_legal_entity_id, responsible_partner_id, product_id,
      operation_type, operation_scope, operation_date, quantity_sacks_decimal, gross_quantity_sacks_decimal, service_rate_rule_id, purchase_rate_rule_id, applied_rate_value_cents,
      service_amount_cents, rate_was_manually_overridden, manual_rate_value_cents, manual_override_reason, notes, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.fiscalDocumentId, data.fiscalDocumentItemId, detail.document.organizationId, data.ownLegalEntityId, data.responsiblePartnerId, data.productId, data.operationType, data.operationScope, data.operationDate, normalizeDecimalText(data.quantitySacks), normalizeDecimalText(data.quantitySacks), isPurchase ? null : (resolved.rule?.id ?? null), isPurchase ? (resolved.rule?.id ?? null) : null, rate, amount, manual ? 1 : 0, data.manualRateValueCents, data.manualOverrideReason, data.notes, detail.document.hasPendingIssues || resolved.status === "missing" ? "PENDING" : "DRAFT", now, now);
    return this.getFiscalDocument(data.fiscalDocumentId).operations.find((item) => item.id === id) as Operation;
  }

  completeFiscalDocumentTriangulation(id: string, input: unknown): FiscalDocumentDetail {
    const data = fiscalDocumentTriangulationInputSchema.parse(input);
    const trx = this.db.transaction(() => {
      const detail = this.getFiscalDocument(id);
      if (detail.document.status === "CANCELED") throw new Error("Nota cancelada nao pode ser completada como triangulada.");
      if (detail.document.secondaryResponsiblePartnerId) throw new Error("Nota ja possui segundo parceiro informado.");
      const sourceOperations = detail.operations.filter((operation) => operation.status !== "CANCELED");
      if (!sourceOperations.length) throw new Error("Nota precisa ter uma operacao principal para completar a nota triangulada.");
      const operationType = sourceOperations[0].operationType;
      if (sourceOperations.some((operation) => operation.operationType !== operationType)) throw new Error("Nota ja possui operacoes de compra e venda.");
      const secondaryOperationType: "PURCHASE" | "SALE" = operationType === "PURCHASE" ? "SALE" : "PURCHASE";
      this.assertSecondaryPartner({
        organizationId: detail.document.organizationId,
        responsiblePartnerId: detail.document.responsiblePartnerId,
        operationType,
        secondaryResponsiblePartnerId: data.secondaryResponsiblePartnerId,
        secondaryOperationType
      });
      const now = new Date().toISOString();
      this.db.prepare("UPDATE fiscal_documents SET secondary_responsible_partner_id = ?, secondary_operation_type = ?, notes = CASE WHEN notes IS NULL OR notes = '' THEN ? WHEN notes NOT LIKE '%Nota triangulada%' THEN notes || ' | ' || ? ELSE notes END, updated_at = ? WHERE id = ?")
        .run(data.secondaryResponsiblePartnerId, secondaryOperationType, "Nota triangulada: segunda perna adicionada apos o cadastro do parceiro.", "Nota triangulada: segunda perna adicionada apos o cadastro do parceiro.", now, id);
      const secondaryPartnerLegalEntity = this.listPartnerLegalEntities(data.secondaryResponsiblePartnerId).find((entity) => entity.isPrimary && entity.isActive)
        ?? this.listPartnerLegalEntities(data.secondaryResponsiblePartnerId).find((entity) => entity.isActive)
        ?? null;
      for (const operation of sourceOperations) {
        const existingSecondary = detail.operations.find((candidate) =>
          candidate.operationType === secondaryOperationType &&
          candidate.responsiblePartnerId === data.secondaryResponsiblePartnerId &&
          candidate.fiscalDocumentItemId === operation.fiscalDocumentItemId
        );
        if (existingSecondary) continue;
        const secondary = this.insertOperation({
          fiscalDocumentId: detail.document.id,
          fiscalDocumentItemId: operation.fiscalDocumentItemId,
          ownLegalEntityId: operation.ownLegalEntityId,
          responsiblePartnerId: data.secondaryResponsiblePartnerId,
          productId: operation.productId,
          operationType: secondaryOperationType,
          operationScope: operation.operationScope,
          operationDate: operation.operationDate,
          quantitySacks: operation.quantitySacks,
          manualRateValueCents: null,
          manualOverrideReason: null,
          notes: "Segunda perna (nota triangulada) adicionada apos o cadastro do parceiro",
          counterpartyPartnerLegalEntityId: secondaryPartnerLegalEntity?.id ?? null
        }, detail);
        this.db.prepare("UPDATE operations SET status = ?, source = ?, import_job_id = ?, import_row_id = ?, xml_import_job_id = ?, classification_rule_id = ?, updated_at = ? WHERE id = ?")
          .run(secondary.status === "PENDING" ? "PENDING" : operation.status, operation.source, operation.importJobId, operation.importRowId, operation.xmlImportJobId, operation.classificationRuleId, now, secondary.id);
      }
    });
    trx();
    return this.getFiscalDocument(id);
  }

  updateOperationManualRate(id: string, manualRateValueCents: number, reason: string): Operation {
    const operation = this.getOperation(id);
    if (!reason.trim()) throw new Error("Motivo obrigatorio para alteracao manual.");
    if (!Number.isSafeInteger(manualRateValueCents) || manualRateValueCents < 0) throw new Error("Valor por saca invalido.");
    if (operation.status === "CANCELED" || operation.billingStatus !== "UNBILLED" || operation.purchaseSettlementStatus !== "UNSETTLED") throw new Error("Operacao cancelada ou vinculada a cobranca/acerto nao pode ter a tarifa alterada.");
    const document = this.getFiscalDocument(operation.fiscalDocumentId);
    if (isPackagingDocument({ documentNotes: document.document.notes, overrideReasons: document.operations.map((item) => item.manualOverrideReason) })) {
      return this.setPackagingUnitValue(operation, document, manualRateValueCents);
    }
    const amount = multiplyDecimalByCents(operation.quantitySacks, manualRateValueCents);
    this.db.prepare("UPDATE operations SET applied_rate_value_cents = ?, service_amount_cents = ?, rate_was_manually_overridden = 1, manual_rate_value_cents = ?, manual_override_reason = ?, updated_at = ? WHERE id = ?")
      .run(manualRateValueCents, amount, manualRateValueCents, reason, new Date().toISOString(), id);
    this.db.prepare(`INSERT INTO operation_rate_history (id, operation_id, previous_service_rate_rule_id, previous_rate_value_cents, previous_service_amount_cents, new_service_rate_rule_id, new_rate_value_cents, new_service_amount_cents, reason, changed_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`)
      .run(randomUUID(), id, operation.serviceRateRuleId, operation.appliedRateValueCents, operation.serviceAmountCents, manualRateValueCents, amount, reason.trim(), new Date().toISOString());
    return this.getOperation(id);
  }

  // Remessa de sacaria: cobra unidades x valor informado e zera as sacas, mesmo
  // numa nota importada antes desta regra (quando o big bag virava 1.000 kg).
  private setPackagingUnitValue(operation: Operation, detail: FiscalDocumentDetail, unitValueCents: number): Operation {
    const item = detail.items.find((entry) => entry.id === operation.fiscalDocumentItemId) ?? detail.items[0];
    if (!item) throw new Error("Remessa de sacaria sem item para contar as unidades.");
    const amount = multiplyDecimalByCents(item.quantity, unitValueCents);
    const reason = packagingOverrideReason(normalizeDecimalText(item.quantity), unitValueCents);
    const pendingNotes = removePendingNote(detail.document.pendingNotes, PACKAGING_PENDING_NOTE);
    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.prepare(`UPDATE operations SET quantity_sacks_decimal = '0', gross_quantity_sacks_decimal = '0', service_rate_rule_id = NULL, applied_rate_value_cents = ?,
        service_amount_cents = ?, rate_was_manually_overridden = 1, manual_rate_value_cents = ?, manual_override_reason = ?, updated_at = ? WHERE id = ?`)
        .run(unitValueCents, amount, unitValueCents, reason, now, operation.id);
      this.db.prepare("UPDATE fiscal_document_items SET sacks_quantity_decimal = '0', updated_at = ? WHERE id = ?").run(now, item.id);
      this.db.prepare(`INSERT INTO operation_rate_history (id, operation_id, previous_service_rate_rule_id, previous_rate_value_cents, previous_service_amount_cents, new_service_rate_rule_id, new_rate_value_cents, new_service_amount_cents, reason, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), operation.id, operation.serviceRateRuleId, operation.appliedRateValueCents, operation.serviceAmountCents, null, unitValueCents, amount, reason, now);
      this.db.prepare("UPDATE fiscal_documents SET pending_notes = ?, has_pending_issues = ?, updated_at = ? WHERE id = ?").run(pendingNotes, pendingNotes ? 1 : 0, now, detail.document.id);
    })();
    if (!pendingNotes && detail.document.status === "PENDING") {
      try {
        this.confirmFiscalDocument(detail.document.id);
      } catch (error) {
        log.warn("Remessa de sacaria ficou sem confirmar", error instanceof Error ? error.message : String(error));
      }
    }
    return this.getOperation(operation.id);
  }

  confirmFiscalDocument(id: string): FiscalDocumentDetail {
    const detail = this.getFiscalDocument(id);
    if (detail.document.status === "CANCELED") throw new Error("Nota cancelada nao pode ser confirmada.");
    if (this.documentRequiresContract(detail.document) && !detail.document.contractNumber) throw new Error("Informe o contrato exigido pelo cliente antes de confirmar.");
    if (detail.document.hasPendingIssues) throw new Error("Resolva as pendencias antes de confirmar.");
    if (detail.items.length === 0 || detail.operations.length === 0) throw new Error("Nota precisa ter itens e operacoes.");
    const now = new Date().toISOString();
    this.db.prepare("UPDATE fiscal_documents SET status = 'CONFIRMED', confirmed_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    this.db.prepare("UPDATE operations SET status = 'CONFIRMED', updated_at = ? WHERE fiscal_document_id = ?").run(now, id);
    return this.getFiscalDocument(id);
  }

  cancelFiscalDocument(id: string, reason: string): FiscalDocumentDetail {
    if (!reason.trim()) throw new Error("Motivo de cancelamento obrigatorio.");
    this.getFiscalDocument(id);
    const now = new Date().toISOString();
    this.db.prepare("UPDATE fiscal_documents SET status = 'CANCELED', canceled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
    this.db.prepare("UPDATE operations SET status = 'CANCELED', updated_at = ? WHERE fiscal_document_id = ?").run(now, id);
    return this.getFiscalDocument(id);
  }

  getOperationalIndicators(input: string | { organizationId: string; ownLegalEntityId?: string | null; periodStart?: string | null; periodEnd?: string | null }): { documents: number; pending: number; confirmed: number; operations: number; sacksDecimal: string; fiscalAmountCents: number; serviceAmountCents: number; allCompaniesServiceAmountCents: number } {
    const organizationId = typeof input === "string" ? input : input.organizationId;
    const ownLegalEntityId = typeof input === "string" ? undefined : input.ownLegalEntityId ?? undefined;
    const periodStart = typeof input === "string" ? null : input.periodStart ?? null;
    const periodEnd = typeof input === "string" ? null : input.periodEnd ?? null;
    this.assertOrganizationWritable(organizationId);
    this.refreshOperationServiceRates({ organizationId, ownLegalEntityId, periodStart: periodStart ?? undefined, periodEnd: periodEnd ?? undefined });
    let docs = this.listFiscalDocuments({ organizationId, ownLegalEntityId });
    if (periodStart) docs = docs.filter((doc) => doc.issueDate >= periodStart);
    if (periodEnd) docs = docs.filter((doc) => doc.issueDate <= periodEnd);
    const operations = this.listOperations({ organizationId, ownLegalEntityId, periodStart: periodStart ?? undefined, periodEnd: periodEnd ?? undefined });
    const activeDocs = docs.filter((doc) => doc.status !== "CANCELED");
    const activeOperations = this.withoutCanceledDocuments(operations).filter((operation) => operation.status !== "CANCELED");
    const activeSales = activeOperations.filter((operation) => operation.operationType === "SALE");
    // O total bruto do Dashboard e' corporativo: soma Villa e Grao & Grao,
    // todos os CNPJs, cobrados ou nao, respeitando somente o periodo escolhido.
    // Na Prime o total e' so' dela; na Villa/Grao nao soma a Prime.
    const allCompaniesSales = this.withoutCanceledDocuments(this.listOperations({
      organizationIds: this.organizationIdsInGroupOf(organizationId),
      periodStart: periodStart ?? undefined,
      periodEnd: periodEnd ?? undefined,
      status: "all"
    })).filter((operation) => operation.status !== "CANCELED" && operation.operationType === "SALE");
    return {
      documents: docs.length,
      pending: docs.filter((doc) => doc.status === "PENDING" || doc.hasPendingIssues).length,
      confirmed: docs.filter((doc) => doc.status === "CONFIRMED").length,
      operations: operations.length,
      // O card principal representa o volume vendido. Compras aparecem nos
      // fluxos proprios, mas nao devem aumentar o total comercial de sacas.
      // So' notas emitidas pela Villa ou pela Grao: nota de terceiro (triangulada,
      // externa) e copia manual sem emitente nao somam sacas vendidas.
      sacksDecimal: this.sumOwnIssuedSacks(activeSales),
      fiscalAmountCents: activeDocs.reduce((sum, doc) => sum + doc.totalAmountCents, 0),
      // So' soma o lado de venda -- serviceAmountCents de uma operacao de
      // COMPRA guarda o que devemos ao fornecedor, nao receita de comissao;
      // somar os dois juntos misturaria a pagar com a receber.
      serviceAmountCents: activeSales.reduce((sum, operation) => sum + operation.serviceAmountCents, 0),
      allCompaniesServiceAmountCents: allCompaniesSales.reduce((sum, operation) => sum + operation.serviceAmountCents, 0)
    };
  }

  getPartnerPeriodSackSummary(input: { organizationId: string; ownLegalEntityId?: string | null; businessPartnerId: string; periodStart?: string | null; periodEnd?: string | null }): { sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number } {
    const { organizationId, businessPartnerId } = input;
    const ownLegalEntityId = input.ownLegalEntityId ?? undefined;
    const periodStart = input.periodStart ?? undefined;
    const periodEnd = input.periodEnd ?? undefined;
    this.assertOrganizationWritable(organizationId);
    this.getBusinessPartner(businessPartnerId);
    const operations = this.withoutCanceledDocuments(this.listOperations({ organizationId, ownLegalEntityId, responsiblePartnerId: businessPartnerId, periodStart, periodEnd }))
      .filter((operation) => operation.status !== "CANCELED");
    return {
      sacksDecimal: operations.length ? sumDecimalTexts(operations.map((operation) => operation.quantitySacks)) : "0",
      operationCount: operations.length,
      // Notas fiscais distintas -- uma nota pode ter mais de um item/operacao,
      // entao isso nao e' o mesmo numero que operationCount.
      documentCount: new Set(operations.map((operation) => operation.fiscalDocumentId)).size,
      // Mesmo criterio do indicador geral: lado de compra nao entra na receita de servico.
      serviceAmountCents: operations.filter((operation) => operation.operationType !== "PURCHASE").reduce((sum, operation) => sum + operation.serviceAmountCents, 0)
    };
  }

  // Mesma ideia de getPartnerPeriodSackSummary, mas buscando por
  // EMPRESA/CNPJ (partner_legal_entity_id da nota) em vez de cliente/corretor
  // -- pedido do dono pra achar rapido o volume de uma empresa especifica no
  // Dashboard, independente de qual corretor ficou responsavel pela nota.
  getCompanyPeriodSackSummary(input: { organizationId: string; ownLegalEntityId?: string | null; partnerLegalEntityId: string; periodStart?: string | null; periodEnd?: string | null }): { sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number } {
    const { organizationId, partnerLegalEntityId } = input;
    const ownLegalEntityId = input.ownLegalEntityId ?? undefined;
    const periodStart = input.periodStart ?? undefined;
    const periodEnd = input.periodEnd ?? undefined;
    this.assertOrganizationWritable(organizationId);
    this.getPartnerLegalEntity(partnerLegalEntityId);
    const clauses = ["operations.organization_id = ?", "fiscal_documents.partner_legal_entity_id = ?", "operations.status != 'CANCELED'", "fiscal_documents.status != 'CANCELED'"];
    const params: unknown[] = [organizationId, partnerLegalEntityId];
    if (ownLegalEntityId) { clauses.push("operations.own_legal_entity_id = ?"); params.push(ownLegalEntityId); }
    if (periodStart) { clauses.push("operations.operation_date >= ?"); params.push(periodStart); }
    if (periodEnd) { clauses.push("operations.operation_date <= ?"); params.push(periodEnd); }
    const rows = (this.db.prepare(`
      SELECT operations.* FROM operations
      JOIN fiscal_documents ON fiscal_documents.id = operations.fiscal_document_id
      WHERE ${clauses.join(" AND ")}
    `).all(...params) as DbRecord[]).map(mapOperation);
    return {
      sacksDecimal: rows.length ? sumDecimalTexts(rows.map((operation) => operation.quantitySacks)) : "0",
      operationCount: rows.length,
      documentCount: new Set(rows.map((operation) => operation.fiscalDocumentId)).size,
      serviceAmountCents: rows.filter((operation) => operation.operationType !== "PURCHASE").reduce((sum, operation) => sum + operation.serviceAmountCents, 0)
    };
  }

  // Notas emitidas por um fornecedor num periodo (controle do que foi pedido):
  // busca pelo nome ou CNPJ do emitente da nota e separa as que foram para a
  // Villa/Grao das que foram para outras empresas (ex.: PRIME -> MASSIMO
  // ZANETE), com sacas, valor e interno/externo. Pode olhar so a empresa em
  // que se esta operando ou todas (Villa e Grao).
  listCompanyPeriodNotes(input: { organizationId?: string | null; contextOrganizationId?: string | null; ownLegalEntityId?: string | null; search: string; periodStart: string; periodEnd: string; dateField?: "ISSUE" | "IMPORT" | null }): CompanyPeriodNotesResult {
    // Grupo em que se esta operando: "todas" na Villa = Villa e Grao; na Prime = so' a Prime.
    const contextOrganizationId = input.organizationId ?? input.contextOrganizationId ?? null;
    const groupOrganizationIds = new Set(this.organizationIdsInGroupOf(contextOrganizationId));
    const search = String(input.search ?? "").trim();
    const searchDigits = this.onlyDigits(search);
    const searchName = this.normalizeName(search).trim();
    if (searchDigits.length < 8 && searchName.length < 3) throw new Error("Digite pelo menos 3 letras do nome ou 8 numeros do CNPJ.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.periodStart) || !/^\d{4}-\d{2}-\d{2}$/.test(input.periodEnd) || input.periodStart > input.periodEnd) throw new Error("Informe um periodo valido.");
    if (input.organizationId) this.assertOrganizationWritable(input.organizationId);
    // Nota de terceiro para terceiro (ex.: PRIME -> MASSIMO ZANETE) fica gravada
    // com o cadastro do proprio terceiro no lugar da "nossa empresa": no filtro
    // "so a empresa em que estou operando" ela entra junto, desde que seja do
    // mesmo grupo (Villa ou Grao).
    const thirdPartyEntityIds = new Set(this.listLegalEntities({ status: "all" }).filter((entity) => this.isThirdPartyLegalEntity(entity, contextOrganizationId)).map((entity) => entity.id));
    // Periodo pela data de emissao da nota (padrao) ou pela data em que ela
    // entrou no sistema (coletor, XML ou lancamento manual): nota emitida em
    // 30/11 e importada em 01/12 aparece em "importadas em 01/12".
    const byImportDate = input.dateField === "IMPORT";
    const importedDocumentIds = byImportDate ? this.fiscalDocumentIdsCreatedBetween(input.periodStart, input.periodEnd) : null;
    const operations = this.listOperations(byImportDate
      ? { organizationId: input.organizationId ?? undefined, status: "all" }
      : { organizationId: input.organizationId ?? undefined, periodStart: input.periodStart, periodEnd: input.periodEnd, status: "all" })
      .filter((operation) => groupOrganizationIds.has(operation.organizationId))
      .filter((operation) => !importedDocumentIds || importedDocumentIds.has(operation.fiscalDocumentId))
      .filter((operation) => operation.status !== "CANCELED")
      .filter((operation) => !input.ownLegalEntityId || operation.ownLegalEntityId === input.ownLegalEntityId || thirdPartyEntityIds.has(operation.ownLegalEntityId));
    const byDocument = new Map<string, Operation[]>();
    for (const operation of operations) byDocument.set(operation.fiscalDocumentId, [...(byDocument.get(operation.fiscalDocumentId) ?? []), operation]);
    const ids = [...byDocument.keys()];
    const emptyTotal = () => ({ documents: 0, sacksDecimal: "0", totalAmountCents: 0 });
    if (!ids.length) return { rows: [], matchedNames: [], issuers: [], totals: { ...emptyTotal(), toOwn: emptyTotal(), toOthers: emptyTotal() } };

    const matchesParty = (name: string | null, document: string | null): boolean => {
      if (searchDigits.length >= 8 && document && document.startsWith(searchDigits)) return true;
      return searchName.length >= 3 && Boolean(name) && this.normalizeName(name!).includes(searchName);
    };
    // So Villa e Grao: empresas de terceiros cadastradas pelo XML nao contam como nossas.
    const ownCnpjs = new Map([...this.ownEntitiesByCnpj()].filter(([, entity]) => !this.isThirdPartyLegalEntity(entity, contextOrganizationId)));
    const shortName = (name: string | null, cnpj: string | null): string | null => {
      const own = cnpj ? ownCnpjs.get(cnpj) : undefined;
      if (own) return ownEntityShortLabel(own);
      return name ? thirdPartyShortName(name) || name : null;
    };
    const partnerNames = new Map<string, string>();
    const partnerName = (id: string | null): string | null => {
      if (!id) return null;
      if (!partnerNames.has(id)) {
        const row = this.db.prepare("SELECT display_name FROM business_partners WHERE id = ?").get(id) as { display_name?: string } | undefined;
        partnerNames.set(id, row?.display_name ? String(row.display_name) : "");
      }
      return partnerNames.get(id) || null;
    };
    const productNames = new Map<string, string>();
    const productName = (id: string | null): string | null => {
      if (!id) return null;
      if (!productNames.has(id)) {
        const row = this.db.prepare("SELECT name FROM products WHERE id = ?").get(id) as { name?: string } | undefined;
        productNames.set(id, row?.name ? String(row.name) : "");
      }
      return productNames.get(id) || null;
    };
    const ownLabels = new Map<string, string>();
    const ownLabel = (id: string): string => {
      if (!ownLabels.has(id)) {
        try {
          const entity = this.getLegalEntity(id);
          ownLabels.set(id, this.isThirdPartyLegalEntity(entity, contextOrganizationId) ? "Terceiro" : ownEntityShortLabel(entity));
        } catch { ownLabels.set(id, "-"); }
      }
      return ownLabels.get(id)!;
    };

    type DocRow = { id: string; document_number: string | null; series: string | null; issue_date: string; status: string; total_amount_cents: number | null; access_key: string | null; fiscal_snapshot_json: string | null; partner_legal_entity_id: string | null; secondary_responsible_partner_id: string | null; own_legal_entity_id: string; organization_id: string; created_at: string | null };
    const documents: DocRow[] = [];
    for (let index = 0; index < ids.length; index += 500) {
      const chunk = ids.slice(index, index + 500);
      documents.push(...this.db.prepare(`
        SELECT d.id, d.document_number, d.series, d.issue_date, d.status, d.total_amount_cents, d.access_key, d.fiscal_snapshot_json,
          d.partner_legal_entity_id, d.secondary_responsible_partner_id, d.own_legal_entity_id, d.organization_id, d.created_at
        FROM fiscal_documents d WHERE d.id IN (${chunk.map(() => "?").join(",")}) AND d.status <> 'CANCELED'
      `).all(...chunk) as DocRow[]);
    }

    const rows: CompanyPeriodNoteRow[] = [];
    const matchedNames = new Set<string>();
    const issuers = new Map<string, CompanyPeriodNotesResult["issuers"][number]>();
    const partyName = (party?: Record<string, unknown>): string | null => this.stringOrNull(party?.legalName) ?? this.stringOrNull(party?.tradeName);
    for (const document of documents) {
      let snapshot: { issuer?: Record<string, unknown>; recipient?: Record<string, unknown> } | null = null;
      try { snapshot = document.fiscal_snapshot_json ? JSON.parse(document.fiscal_snapshot_json) : null; } catch { snapshot = null; }
      const issuerName = partyName(snapshot?.issuer);
      const recipientName = partyName(snapshot?.recipient);
      const issuerCnpj = this.onlyDigits(String(snapshot?.issuer?.cnpjCpf ?? "")) || this.issuerCnpjFromAccessKey(document.access_key) || null;
      const recipientCnpj = this.onlyDigits(String(snapshot?.recipient?.cnpjCpf ?? "")) || null;
      let linkedName: string | null = null;
      let linkedCnpj: string | null = null;
      if (document.partner_legal_entity_id) {
        try {
          const linked = this.getPartnerLegalEntity(document.partner_legal_entity_id);
          linkedName = linked.legalName || linked.tradeName || null;
          linkedCnpj = linked.cnpj ? this.onlyDigits(linked.cnpj) : null;
        } catch { /* cadastro removido */ }
      }
      // So notas de entrada: a empresa buscada e' a emitente (nunca a Villa/Grao).
      // Sem o XML guardado, vale o CNPJ do emitente na chave + o cadastro ligado.
      const issuerIsOwn = Boolean(issuerCnpj && ownCnpjs.has(issuerCnpj));
      const issuerDisplayName = issuerName ?? (linkedCnpj && linkedCnpj === issuerCnpj ? linkedName : null);
      if (issuerIsOwn || !matchesParty(issuerDisplayName, issuerCnpj)) continue;
      matchedNames.add(issuerDisplayName ?? issuerCnpj ?? "");
      // Estado do emitente (PRIME COFFEE MG x PRIME COFFEE SP): do XML ou, sem
      // ele, do codigo da UF no inicio da chave de acesso.
      const issuerState = (this.stringOrNull(snapshot?.issuer?.state) ?? UF_BY_IBGE_CODE[this.onlyDigits(document.access_key ?? "").slice(0, 2)] ?? null)?.toUpperCase() ?? null;
      const issuerShort = shortName(issuerDisplayName, issuerCnpj);
      const issuerLabel = issuerShort && issuerState ? `${issuerShort} ${issuerState}` : issuerShort;
      if (issuerCnpj) {
        const unit = issuers.get(issuerCnpj) ?? { cnpj: issuerCnpj, label: issuerLabel ?? issuerCnpj, name: issuerDisplayName, documents: 0 };
        unit.documents += 1;
        issuers.set(issuerCnpj, unit);
      }

      const documentOperations = byDocument.get(document.id) ?? [];
      const sales = documentOperations.filter((operation) => operation.operationType === "SALE");
      const purchases = documentOperations.filter((operation) => operation.operationType === "PURCHASE");
      // Nota triangulada tem compra e venda das mesmas sacas: conta uma vez.
      const counted = sales.length ? sales : purchases;
      const scopes = new Set(documentOperations.map((operation) => operation.operationScope));
      const billing = new Set(counted.map((operation) => operation.billingStatus));
      rows.push({
        documentId: document.id,
        organizationId: document.organization_id,
        documentNumber: document.document_number ?? "-",
        series: document.series,
        issueDate: document.issue_date,
        importedAt: document.created_at ?? null,
        status: document.status as FiscalDocumentStatus,
        issuerName: issuerDisplayName,
        recipientName,
        issuerLabel,
        issuerCnpj,
        issuerState,
        recipientLabel: shortName(recipientName, recipientCnpj),
        // Para a Villa/Grao (entrada) ou para outra empresa (ex.: PRIME -> MASSIMO ZANETE).
        toOwnCompany: Boolean(recipientCnpj && ownCnpjs.has(recipientCnpj)),
        ownEntityLabel: ownLabel(document.own_legal_entity_id),
        operationLabel: document.secondary_responsible_partner_id || (sales.length && purchases.length) ? "Triangulada" : sales.length ? "Venda" : "Compra",
        scopeLabel: scopes.size > 1 ? "Interno/Externo" : scopes.has("EXTERNAL") ? "Externo" : "Interno",
        responsiblePartnerName: partnerName(counted[0]?.responsiblePartnerId ?? null),
        productNames: [...new Set(counted.map((operation) => productName(operation.productId)).filter(Boolean) as string[])],
        sacksDecimal: counted.length ? sumDecimalTexts(counted.map((operation) => operation.quantitySacks)) : "0",
        totalAmountCents: Number(document.total_amount_cents ?? 0),
        serviceAmountCents: sales.reduce((sum, operation) => sum + operation.serviceAmountCents, 0),
        billingLabel: billing.has("BILLED") ? "Cobrada" : billing.has("RESERVED") ? "Em cobrança" : sales.length ? "Não cobrada" : "-"
      });
    }
    rows.sort((left, right) => left.issueDate.localeCompare(right.issueDate) || (Number(left.documentNumber) || 0) - (Number(right.documentNumber) || 0) || left.documentNumber.localeCompare(right.documentNumber));
    const total = (list: CompanyPeriodNoteRow[]) => ({
      documents: list.length,
      sacksDecimal: list.length ? sumDecimalTexts(list.map((row) => row.sacksDecimal)) : "0",
      totalAmountCents: list.reduce((sum, row) => sum + row.totalAmountCents, 0)
    });
    return {
      rows,
      matchedNames: [...matchedNames].filter(Boolean).sort(),
      issuers: [...issuers.values()].sort((left, right) => left.label.localeCompare(right.label) || left.cnpj.localeCompare(right.cnpj)),
      totals: { ...total(rows), toOwn: total(rows.filter((row) => row.toOwnCompany)), toOthers: total(rows.filter((row) => !row.toOwnCompany)) }
    };
  }

  // Notas que entraram no sistema entre duas datas do calendario de Brasilia
  // (UTC-3, sem horario de verao desde 2019). created_at fica em UTC, as vezes
  // com "Z" e as vezes com "+00:00": compara so os 19 primeiros caracteres.
  private fiscalDocumentIdsCreatedBetween(periodStart: string, periodEnd: string): Set<string> {
    const utc = (date: string, hours: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + hours * 3_600_000).toISOString().slice(0, 19);
    const rows = this.db.prepare("SELECT id FROM fiscal_documents WHERE substr(created_at, 1, 19) >= ? AND substr(created_at, 1, 19) < ?")
      .all(utc(periodStart, 3), utc(periodEnd, 27)) as Array<{ id: string }>;
    return new Set(rows.map((row) => row.id));
  }

  getMonthlyOperationTotals(organizationId: string, year: number, ownLegalEntityId?: string | null): Array<{ month: number; sacksDecimal: string; amountCents: number; operationCount: number }> {
    this.assertOrganizationWritable(organizationId);
    this.refreshOperationServiceRates({ organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined, periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` });
    const rows = this.withoutCanceledDocuments(this.listOperations({ organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined, status: "CONFIRMED", periodStart: `${year}-01-01`, periodEnd: `${year}-12-31` }))
      .filter((operation) => operation.operationType !== "PURCHASE");
    const ownIssued = this.ownIssuedDocumentIds(rows);
    const byMonth = new Map<number, { sacks: string[]; amountCents: number; count: number }>();
    for (const row of rows) {
      const month = Number(row.operationDate.slice(5, 7));
      const bucket = byMonth.get(month) ?? { sacks: [], amountCents: 0, count: 0 };
      if (ownIssued.has(row.fiscalDocumentId)) bucket.sacks.push(row.quantitySacks);
      bucket.amountCents += row.serviceAmountCents;
      bucket.count += 1;
      byMonth.set(month, bucket);
    }
    return Array.from({ length: 12 }, (_unused, index) => {
      const month = index + 1;
      const bucket = byMonth.get(month);
      return {
        month,
        sacksDecimal: bucket?.sacks.length ? sumDecimalTexts(bucket.sacks) : "0",
        amountCents: bucket?.amountCents ?? 0,
        operationCount: bucket?.count ?? 0
      };
    });
  }

  listSpreadsheetMappingTemplates(organizationId: string): SpreadsheetMappingTemplate[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM spreadsheet_mapping_templates WHERE organization_id = ? ORDER BY name").all(organizationId) as DbRecord[]).map(mapSpreadsheetMappingTemplate);
  }

  createSpreadsheetMappingTemplate(input: unknown): SpreadsheetMappingTemplate {
    const data = spreadsheetMappingTemplateInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO spreadsheet_mapping_templates (id, organization_id, name, import_type, sheet_name_pattern, header_row, column_mapping_json, default_commercial_flow, default_operation_scope, default_product_id, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.organizationId, data.name, data.importType, data.sheetNamePattern, data.headerRow, JSON.stringify(data.columnMapping), data.defaultCommercialFlow, data.defaultOperationScope, data.defaultProductId, data.isActive ? 1 : 0, now, now);
    return this.getSpreadsheetMappingTemplate(id);
  }

  updateSpreadsheetMappingTemplate(id: string, input: unknown): SpreadsheetMappingTemplate {
    this.getSpreadsheetMappingTemplate(id);
    const data = spreadsheetMappingTemplateInputSchema.parse(input);
    this.db.prepare(`UPDATE spreadsheet_mapping_templates SET name = ?, import_type = ?, sheet_name_pattern = ?, header_row = ?, column_mapping_json = ?, default_commercial_flow = ?, default_operation_scope = ?, default_product_id = ?, is_active = ?, updated_at = ? WHERE id = ?`)
      .run(data.name, data.importType, data.sheetNamePattern, data.headerRow, JSON.stringify(data.columnMapping), data.defaultCommercialFlow, data.defaultOperationScope, data.defaultProductId, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getSpreadsheetMappingTemplate(id);
  }

  duplicateSpreadsheetMappingTemplate(id: string): SpreadsheetMappingTemplate {
    const template = this.getSpreadsheetMappingTemplate(id);
    return this.createSpreadsheetMappingTemplate({
      organizationId: template.organizationId,
      name: `${template.name} - copia`,
      importType: template.importType,
      sheetNamePattern: template.sheetNamePattern,
      headerRow: template.headerRow,
      columnMapping: JSON.parse(template.columnMappingJson) as Record<string, string>,
      defaultCommercialFlow: template.defaultCommercialFlow,
      defaultOperationScope: template.defaultOperationScope,
      defaultProductId: template.defaultProductId,
      isActive: template.isActive
    });
  }

  activateSpreadsheetMappingTemplate(id: string): SpreadsheetMappingTemplate { return this.setSpreadsheetMappingTemplateActive(id, true); }
  deactivateSpreadsheetMappingTemplate(id: string): SpreadsheetMappingTemplate { return this.setSpreadsheetMappingTemplateActive(id, false); }

  createSpreadsheetImportDraft(input: unknown): SpreadsheetImportJob {
    const data = spreadsheetImportJobInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const own = this.getLegalEntity(data.ownLegalEntityId);
    if (own.organizationId !== data.organizationId) throw new Error("CNPJ proprio pertence a outra organizacao.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO spreadsheet_import_jobs (id, organization_id, own_legal_entity_id, mapping_template_id, original_file_name, stored_file_path, selected_sheet_name, import_type, status, created_at, settings_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.mappingTemplateId, data.originalFileName, data.storedFilePath, data.selectedSheetName, data.importType, now, JSON.stringify(data.settings));
    return this.getSpreadsheetImportJob(id).job;
  }

  setSpreadsheetImportStoredFilePath(id: string, storedFilePath: string): SpreadsheetImportJob {
    this.getSpreadsheetImportJob(id);
    this.db.prepare("UPDATE spreadsheet_import_jobs SET stored_file_path = ? WHERE id = ?").run(storedFilePath, id);
    return this.getSpreadsheetImportJob(id).job;
  }

  addSpreadsheetImportRow(input: unknown): SpreadsheetImportRow {
    const data = spreadsheetImportRowInputSchema.parse(input);
    const job = this.getSpreadsheetImportJob(data.importJobId).job;
    this.assertOrganizationWritable(job.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO spreadsheet_import_rows (id, import_job_id, sheet_name, source_row_number, raw_data_json, normalized_data_json, status, error_code, error_message, warning_codes_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.importJobId, data.sheetName, data.sourceRowNumber, JSON.stringify(data.rawData), data.normalizedData ? JSON.stringify(data.normalizedData) : null, data.status, data.errorCode, data.errorMessage, JSON.stringify(data.warningCodes), now, now);
    this.recountImportJob(data.importJobId);
    return this.getSpreadsheetImportJob(data.importJobId).rows.find((row) => row.id === id) as SpreadsheetImportRow;
  }

  getSpreadsheetImportJob(id: string): { job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] } {
    const row = this.db.prepare("SELECT * FROM spreadsheet_import_jobs WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Importacao nao encontrada.");
    const job = mapSpreadsheetImportJob(row);
    if (!this.isOrganizationAllowed(job.organizationId)) throw new Error("Importacao nao autorizada.");
    const rows = (this.db.prepare("SELECT * FROM spreadsheet_import_rows WHERE import_job_id = ? ORDER BY source_row_number").all(id) as DbRecord[]).map(mapSpreadsheetImportRow);
    return { job, rows };
  }

  listSpreadsheetImportJobs(organizationId: string): SpreadsheetImportJob[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM spreadsheet_import_jobs WHERE organization_id = ? ORDER BY created_at DESC").all(organizationId) as DbRecord[]).map(mapSpreadsheetImportJob);
  }

  executeSpreadsheetImport(id: string, options: { importWarnings?: boolean } = {}): { job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] } {
    const { job, rows } = this.getSpreadsheetImportJob(id);
    const settings = JSON.parse(job.settingsJson) as Record<string, unknown>;
    const ownLegalEntityId = job.ownLegalEntityId;
    const defaultPartnerId = typeof settings.defaultPartnerId === "string" ? settings.defaultPartnerId : null;
    const operationType = settings.operationType === "PURCHASE" ? "PURCHASE" : "SALE";
    const defaultScope = settings.defaultOperationScope === "INTERNAL" ? "INTERNAL" : "EXTERNAL";
    const defaultProductId = typeof settings.defaultProductId === "string" ? settings.defaultProductId : null;
    const now = new Date().toISOString();
    this.db.prepare("UPDATE spreadsheet_import_jobs SET status = 'PROCESSING', started_at = ? WHERE id = ?").run(now, id);
    const documentGroups = new Map<string, string>();
    rows.forEach((row) => {
      if (row.status !== "VALID" && !(options.importWarnings && row.status === "WARNING")) return;
      const normalized = row.normalizedDataJson ? (JSON.parse(row.normalizedDataJson) as Record<string, string>) : {};
      try {
        const partnerId = normalized.clientPartnerId || defaultPartnerId;
        if (!partnerId) throw new Error("Cliente nao informado.");
        const productId = normalized.productId || defaultProductId || null;
        const operationScope = (normalized.operationScope || defaultScope) as "INTERNAL" | "EXTERNAL";
        const groupKey = `${partnerId}|${normalized.accessKey ?? ""}|${normalized.documentNumber}|${normalized.series ?? ""}`;
        const groupedDocumentId = documentGroups.get(groupKey);
        const doc = groupedDocumentId
          ? this.getFiscalDocument(groupedDocumentId)
          : this.createFiscalDocument({
              organizationId: job.organizationId,
              ownLegalEntityId,
              responsiblePartnerId: partnerId,
              partnerLegalEntityId: null,
              operationType,
              accessKey: normalized.accessKey || null,
              documentNumber: normalized.documentNumber,
              series: normalized.series || null,
              issueDate: normalized.date,
              totalAmountCents: Number(normalized.totalAmountCents ?? 0),
              hasPendingIssues: row.status === "WARNING",
              pendingNotes: row.warningCodesJson,
              notes: normalized.notes || null,
              contractNumber: normalized.contractNumber || null
            });
        if (!groupedDocumentId) {
          documentGroups.set(groupKey, doc.document.id);
          this.db.prepare("UPDATE fiscal_documents SET source = 'SPREADSHEET', import_job_id = ?, import_row_id = ? WHERE id = ?").run(id, row.id, doc.document.id);
        }
        const item = this.addFiscalDocumentItem({
          fiscalDocumentId: doc.document.id,
          productId,
          description: normalized.productName ?? "Item importado",
          quantity: normalized.sacks,
          unit: "SACK",
          unitPriceDecimal: normalized.commercialUnitPrice ?? "0",
          totalAmountCents: Number(normalized.totalAmountCents ?? 0),
          sacksQuantity: normalized.sacks
        });
        const operation = this.addOperation({
          fiscalDocumentId: doc.document.id,
          fiscalDocumentItemId: item.id,
          ownLegalEntityId,
          responsiblePartnerId: partnerId,
          productId,
          operationType,
          operationScope,
          operationDate: normalized.date,
          quantitySacks: normalized.sacks,
          manualRateValueCents: normalized.manualRateValueCents ? Number(normalized.manualRateValueCents) : null,
          manualOverrideReason: normalized.manualRateValueCents ? "Valor informado na planilha" : null,
          notes: normalized.notes || null
        });
        this.db.prepare("UPDATE operations SET source = 'SPREADSHEET', import_job_id = ?, import_row_id = ? WHERE id = ?").run(id, row.id, operation.id);
        this.db.prepare("UPDATE spreadsheet_import_rows SET status = 'IMPORTED', fiscal_document_id = ?, operation_id = ?, updated_at = ? WHERE id = ?").run(doc.document.id, operation.id, new Date().toISOString(), row.id);
      } catch (error) {
        this.db.prepare("UPDATE spreadsheet_import_rows SET status = 'ERROR', error_code = 'IMPORT_FAILED', error_message = ?, updated_at = ? WHERE id = ?").run(error instanceof Error ? error.message : "Falha na importacao.", new Date().toISOString(), row.id);
      }
    });
    this.recountImportJob(id);
    const final = this.getSpreadsheetImportJob(id);
    const hasErrors = final.rows.some((row) => row.status === "ERROR");
    this.db.prepare("UPDATE spreadsheet_import_jobs SET status = ?, completed_at = ? WHERE id = ?").run(hasErrors ? "COMPLETED_WITH_ERRORS" : "COMPLETED", new Date().toISOString(), id);
    return this.getSpreadsheetImportJob(id);
  }

  cancelSpreadsheetImportJob(id: string): SpreadsheetImportJob {
    const { job } = this.getSpreadsheetImportJob(id);
    if (job.status !== "DRAFT" && job.status !== "VALIDATED") throw new Error("Somente importacoes nao processadas podem ser canceladas.");
    this.db.prepare("UPDATE spreadsheet_import_jobs SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getSpreadsheetImportJob(id).job;
  }

  revertSpreadsheetImportJob(id: string, reason: string): { job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] } {
    if (!reason.trim()) throw new Error("Motivo obrigatorio para reversao.");
    const { job, rows } = this.getSpreadsheetImportJob(id);
    if (job.status === "REVERTED") throw new Error("Importacao ja revertida.");
    rows.filter((row) => row.fiscalDocumentId).forEach((row) => {
      this.cancelFiscalDocument(row.fiscalDocumentId as string, `Reversao da importacao: ${reason}`);
      this.db.prepare("UPDATE spreadsheet_import_rows SET status = 'REVERTED', updated_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
    });
    this.db.prepare("UPDATE spreadsheet_import_jobs SET status = 'REVERTED', completed_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getSpreadsheetImportJob(id);
  }

  listPartnerAliases(organizationId: string): PartnerAlias[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM partner_aliases WHERE organization_id = ? ORDER BY alias").all(organizationId) as DbRecord[]).map(mapPartnerAlias);
  }

  createPartnerAlias(input: unknown): PartnerAlias {
    const data = partnerAliasInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const normalized = this.normalizeName(data.alias);
    const existing = this.db.prepare("SELECT id FROM partner_aliases WHERE organization_id = ? AND normalized_alias = ? AND is_active = 1").get(data.organizationId, normalized);
    if (existing) throw new Error("Alias ativo ja cadastrado nesta organizacao.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO partner_aliases (id, organization_id, business_partner_id, partner_legal_entity_id, alias, normalized_alias, source, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.businessPartnerId, data.partnerLegalEntityId, data.alias, normalized, data.source, data.isActive ? 1 : 0, now, now);
    return this.listPartnerAliases(data.organizationId).find((alias) => alias.id === id) as PartnerAlias;
  }

  deactivatePartnerAlias(id: string): PartnerAlias {
    const row = this.db.prepare("SELECT * FROM partner_aliases WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Alias nao encontrado.");
    const alias = mapPartnerAlias(row);
    this.assertOrganizationWritable(alias.organizationId);
    this.db.prepare("UPDATE partner_aliases SET is_active = 0, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.listPartnerAliases(alias.organizationId).find((item) => item.id === id) as PartnerAlias;
  }

  resolvePartnerAlias(organizationId: string, value: string): PartnerAlias | null {
    this.assertOrganizationWritable(organizationId);
    const row = this.db.prepare("SELECT * FROM partner_aliases WHERE organization_id = ? AND normalized_alias = ? AND is_active = 1").get(organizationId, this.normalizeName(value)) as DbRecord | undefined;
    return row ? mapPartnerAlias(row) : null;
  }

  createXmlImportDraft(input: unknown): XmlImportJob {
    const data = xmlImportJobInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO xml_import_jobs (id, organization_id, status, source_type, selected_folder, include_subfolders, created_at, settings_json) VALUES (?, ?, 'DRAFT', ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.sourceType, data.selectedFolder, data.includeSubfolders ? 1 : 0, now, JSON.stringify(data.settings));
    return this.getXmlImportJob(id).job;
  }

  addXmlImportFile(input: unknown): XmlImportFile {
    const data = xmlImportFileInputSchema.parse(input);
    const { job } = this.getXmlImportJob(data.importJobId);
    let status = data.status;
    let errorCode = data.errorCode;
    let errorMessage = data.errorMessage;
    // Só considera o hash duplicado quando o XML anterior foi realmente
    // importado e ainda possui uma nota fiscal existente. Registros antigos
    // marcados apenas como DUPLICATE não podem bloquear novas tentativas para
    // sempre, principalmente depois que a nota/importação original foi
    // excluída ou revertida.
    const sameHash = this.db.prepare(`
      SELECT xml_import_files.id
      FROM xml_import_files
      LEFT JOIN fiscal_documents
        ON fiscal_documents.id = xml_import_files.fiscal_document_id
      LEFT JOIN xml_import_jobs
        ON xml_import_jobs.id = xml_import_files.import_job_id
      WHERE xml_import_files.file_hash = ?
        AND xml_import_files.status = 'IMPORTED'
        AND (xml_import_files.fiscal_document_id IS NULL OR fiscal_documents.id IS NOT NULL)
        AND COALESCE(xml_import_jobs.status, '') <> 'REVERTED'
      LIMIT 1
    `).get(data.fileHash);
    if (sameHash) {
      status = "DUPLICATE";
      errorCode = "DUPLICATE_HASH";
      errorMessage = "Arquivo XML identico ja processado.";
    }
    if (data.accessKey && (
      this.db.prepare("SELECT id FROM fiscal_documents WHERE access_key = ? LIMIT 1").get(data.accessKey)
      || (this.tableExists("warehouse_movements") && this.db.prepare("SELECT id FROM warehouse_movements WHERE access_key = ? LIMIT 1").get(data.accessKey))
    )) {
      status = "DUPLICATE";
      errorCode = "DUPLICATE_ACCESS_KEY";
      errorMessage = "Nota com a mesma chave ja cadastrada.";
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO xml_import_files (
      id, import_job_id, original_file_name, file_hash, file_size, xml_type, access_key, status, error_code, error_message,
      warning_codes_json, extracted_data_json, resolution_data_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, job.id, data.originalFileName, data.fileHash, data.fileSize, data.xmlType, data.accessKey, status, errorCode, errorMessage, JSON.stringify(data.warningCodes), data.extractedData ? JSON.stringify(data.extractedData) : null, data.resolutionData ? JSON.stringify(data.resolutionData) : null, now, now);
    this.recountXmlImportJob(job.id);
    return this.getXmlImportJob(job.id).files.find((file) => file.id === id) as XmlImportFile;
  }

  setXmlImportFileStoredPath(id: string, storedFilePath: string): XmlImportFile {
    const file = this.getXmlImportFile(id);
    this.db.prepare("UPDATE xml_import_files SET stored_file_path = ?, updated_at = ? WHERE id = ?").run(storedFilePath, new Date().toISOString(), id);
    return this.getXmlImportJob(file.importJobId).files.find((item) => item.id === id) as XmlImportFile;
  }

  updateXmlImportSettings(id: string, settings: Record<string, unknown>): XmlImportJob {
    this.getXmlImportJob(id);
    this.db.prepare("UPDATE xml_import_jobs SET settings_json = ? WHERE id = ?").run(JSON.stringify(settings), id);
    return this.getXmlImportJob(id).job;
  }

  validateXmlImportJob(id: string): { job: XmlImportJob; files: XmlImportFile[] } {
    this.getXmlImportJob(id);
    this.recountXmlImportJob(id);
    this.db.prepare("UPDATE xml_import_jobs SET status = 'VALIDATED' WHERE id = ?").run(id);
    return this.getXmlImportJob(id);
  }

  updateXmlImportFileResolution(id: string, resolution: unknown): XmlImportFile {
    const file = this.getXmlImportFile(id);
    const data = xmlImportResolutionSchema.parse(resolution);
    const previous = file.resolutionDataJson ? JSON.parse(file.resolutionDataJson) as Record<string, unknown> : {};
    this.db.prepare("UPDATE xml_import_files SET resolution_data_json = ?, status = CASE WHEN status = 'ERROR' THEN status ELSE 'WARNING' END, updated_at = ? WHERE id = ?").run(JSON.stringify({ ...previous, ...data }), new Date().toISOString(), id);
    this.recountXmlImportJob(file.importJobId);
    return this.getXmlImportJob(file.importJobId).files.find((item) => item.id === id) as XmlImportFile;
  }

  applyXmlBulkResolution(jobId: string, fileIds: string[], resolution: unknown): { job: XmlImportJob; files: XmlImportFile[] } {
    const data = xmlImportResolutionSchema.parse(resolution);
    this.getXmlImportJob(jobId);
    const update = this.db.prepare("UPDATE xml_import_files SET resolution_data_json = ?, status = CASE WHEN status = 'ERROR' THEN status ELSE 'WARNING' END, updated_at = ? WHERE id = ? AND import_job_id = ?");
    fileIds.forEach((id) => update.run(JSON.stringify(data), new Date().toISOString(), id, jobId));
    this.recountXmlImportJob(jobId);
    return this.getXmlImportJob(jobId);
  }

  // Ignorar por enquanto: a nota fica fora da importacao, mas nao vira ignorada de forma permanente.
  // Notas da busca da Vulpe marcadas "Nao cadastrar esta nota nem mostrar
  // novamente" (acrescimo, compra de produtor...), uma por chave, para a lista
  // com o botao "Voltar a mostrar". Filtra pela data de emissao da nota.
  listSkippedXmlNotes(input: { organizationId: string; periodStart?: string | null; periodEnd?: string | null }): SkippedXmlNote[] {
    this.assertOrganizationWritable(input.organizationId);
    const rows = this.db.prepare(`
      SELECT f.access_key, f.original_file_name, f.extracted_data_json, f.updated_at
      FROM xml_import_files f JOIN xml_import_jobs j ON j.id = f.import_job_id
      WHERE j.organization_id = ? AND f.status = 'SKIPPED' AND f.access_key IS NOT NULL
        AND json_extract(f.resolution_data_json, '$.ignore') = 1
      ORDER BY f.updated_at DESC
    `).all(input.organizationId) as Array<{ access_key: string; original_file_name: string; extracted_data_json: string | null; updated_at: string }>;
    const byKey = new Map<string, SkippedXmlNote>();
    for (const row of rows) {
      if (byKey.has(row.access_key)) continue;
      let extracted: Record<string, unknown> | null = null;
      try { extracted = row.extracted_data_json ? JSON.parse(row.extracted_data_json) as Record<string, unknown> : null; } catch { extracted = null; }
      const issueDate = String(extracted?.issuedAt ?? "").slice(0, 10) || null;
      if (input.periodStart && (!issueDate || issueDate < input.periodStart)) continue;
      if (input.periodEnd && (!issueDate || issueDate > input.periodEnd)) continue;
      byKey.set(row.access_key, { accessKey: row.access_key, originalFileName: row.original_file_name, issueDate, skippedAt: row.updated_at, extractedData: extracted });
    }
    return [...byKey.values()].sort((left, right) => String(left.issueDate).localeCompare(String(right.issueDate)) || left.accessKey.localeCompare(right.accessKey));
  }

  // "Voltar a mostrar": tira a marca de "nao cadastrar" desta chave neste banco
  // (o arquivo do coletor volta a ficar pendente no servidor, ver handlers).
  restoreSkippedXmlNote(accessKey: string): { restored: number } {
    const key = this.onlyDigits(accessKey);
    if (key.length !== 44) throw new Error("Chave de acesso invalida.");
    const rows = this.db.prepare(`
      SELECT f.id, f.resolution_data_json, j.organization_id
      FROM xml_import_files f JOIN xml_import_jobs j ON j.id = f.import_job_id
      WHERE f.access_key = ? AND f.status = 'SKIPPED' AND json_extract(f.resolution_data_json, '$.ignore') = 1
    `).all(key) as Array<{ id: string; resolution_data_json: string | null; organization_id: string }>;
    const now = new Date().toISOString();
    for (const row of rows) {
      this.assertOrganizationWritable(row.organization_id);
      const current = row.resolution_data_json ? JSON.parse(row.resolution_data_json) as Record<string, unknown> : {};
      this.db.prepare("UPDATE xml_import_files SET resolution_data_json = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify({ ...current, ignore: false, restoredAt: now }), now, row.id);
    }
    return { restored: rows.length };
  }

  setXmlImportFileDeferred(jobId: string, fileId: string, deferred: boolean): { job: XmlImportJob; files: XmlImportFile[] } {
    this.getXmlImportJob(jobId);
    const row = this.db.prepare("SELECT status, resolution_data_json FROM xml_import_files WHERE id = ? AND import_job_id = ?").get(fileId, jobId) as DbRecord | undefined;
    if (!row) throw new Error("Nota nao encontrada neste lote.");
    if (!["VALID", "WARNING", "PENDING_REVIEW", "DUPLICATE"].includes(String(row.status))) throw new Error("Somente notas pendentes podem ser adiadas.");
    const current = row.resolution_data_json ? JSON.parse(String(row.resolution_data_json)) as Record<string, unknown> : {};
    this.db.prepare("UPDATE xml_import_files SET resolution_data_json = ?, updated_at = ? WHERE id = ?").run(JSON.stringify({ ...current, deferred }), new Date().toISOString(), fileId);
    return this.getXmlImportJob(jobId);
  }

  async executeXmlImportJob(id: string): Promise<{ job: XmlImportJob; files: XmlImportFile[] }> {
    const current = this.getXmlImportJob(id);
    const settings = JSON.parse(current.job.settingsJson) as Record<string, unknown>;
    const now = new Date().toISOString();
    this.db.prepare("UPDATE xml_import_jobs SET status = 'PROCESSING', started_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    for (const file of current.files) {
      if (!["VALID", "WARNING", "PENDING_REVIEW", "DUPLICATE"].includes(file.status)) continue;
      const fileResolution = file.resolutionDataJson ? JSON.parse(file.resolutionDataJson) as Record<string, unknown> : {};
      const resolution = { ...settings, ...fileResolution };
      // Adiada por enquanto: fica no lote, sem mudar o status, ate ser restaurada.
      if (fileResolution.deferred === true) continue;
      if (resolution.ignore === true) {
        this.db.prepare("UPDATE xml_import_files SET status = 'SKIPPED', updated_at = ? WHERE id = ?").run(new Date().toISOString(), file.id);
        continue;
      }
      // processXmlImportFile roda dentro de uma transacao SQLite sincrona
      // (nao aceita await) -- por isso o push pro Supabase acontece DEPOIS,
      // fora da transacao, so' com o que realmente comitou local.
      const trx = this.db.transaction(() => this.processXmlImportFile(current.job, file, resolution, fileResolution));
      try {
        trx();
      } catch (error) {
        this.db.prepare("UPDATE xml_import_files SET status = 'ERROR', error_code = 'IMPORT_FAILED', error_message = ?, updated_at = ? WHERE id = ?").run(error instanceof Error ? error.message : "Falha ao importar XML.", new Date().toISOString(), file.id);
      }
    }
    this.recountXmlImportJob(id);
    const after = this.getXmlImportJob(id);
    const hasErrors = after.files.some((file) => file.status === "ERROR");
    const completedAt = new Date().toISOString();
    this.db.prepare("UPDATE xml_import_jobs SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?").run(hasErrors ? "COMPLETED_WITH_ERRORS" : "COMPLETED", completedAt, completedAt, id);
    this.recountXmlImportJob(id);
    return this.getXmlImportJob(id);
  }

  getXmlImportJob(id: string): { job: XmlImportJob; files: XmlImportFile[] } {
    this.recountXmlImportJob(id);
    this.reconcileXmlImportJobStatus(id);
    const row = this.db.prepare("SELECT * FROM xml_import_jobs WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Importacao XML nao encontrada.");
    const job = mapXmlImportJob(row);
    if (!this.isOrganizationAllowed(job.organizationId)) throw new Error("Importacao XML nao autorizada.");
    const files = (this.db.prepare("SELECT * FROM xml_import_files WHERE import_job_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapXmlImportFile);
    return { job, files };
  }

  listXmlImportJobs(organizationId: string): XmlImportJob[] {
    this.assertOrganizationWritable(organizationId);
    const ids = (this.db.prepare("SELECT id FROM xml_import_jobs WHERE organization_id = ?").all(organizationId) as Array<{ id: string }>).map((row) => row.id);
    ids.forEach((id) => {
      this.recountXmlImportJob(id);
      this.reconcileXmlImportJobStatus(id);
    });
    return (this.db.prepare("SELECT * FROM xml_import_jobs WHERE organization_id = ? ORDER BY created_at DESC").all(organizationId) as DbRecord[]).map(mapXmlImportJob);
  }

  getXmlImportJobProgress(id: string): XmlImportJob {
    this.recountXmlImportJob(id);
    return this.getXmlImportJob(id).job;
  }

  cancelXmlImportJob(id: string): XmlImportJob {
    const { job } = this.getXmlImportJob(id);
    if (!["DRAFT", "INSPECTING", "VALIDATED"].includes(job.status)) throw new Error("Somente importacoes XML nao processadas podem ser canceladas.");
    this.db.prepare("UPDATE xml_import_jobs SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getXmlImportJob(id).job;
  }

  revertXmlImportJob(id: string, reason: string): { job: XmlImportJob; files: XmlImportFile[] } {
    if (!reason.trim()) throw new Error("Motivo obrigatorio para reversao.");
    const { job, files } = this.getXmlImportJob(id);
    if (job.status === "REVERTED") throw new Error("Importacao XML ja revertida.");
    files.filter((file) => file.fiscalDocumentId).forEach((file) => {
      const doc = this.getFiscalDocument(file.fiscalDocumentId as string).document;
      if (doc.xmlImportJobId === id && doc.mergedFromSource === null) this.cancelFiscalDocument(doc.id, `Reversao da importacao XML: ${reason}`);
      this.db.prepare("UPDATE xml_import_files SET status = 'REVERTED', updated_at = ? WHERE id = ?").run(new Date().toISOString(), file.id);
    });
    this.db.prepare("UPDATE xml_import_jobs SET status = 'REVERTED', reverted_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getXmlImportJob(id);
  }

  listFiscalDocumentEvents(organizationId: string): FiscalDocumentEvent[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM fiscal_document_events WHERE organization_id = ? ORDER BY created_at DESC").all(organizationId) as DbRecord[]).map(mapFiscalDocumentEvent);
  }

  getFiscalDocumentEvent(id: string): FiscalDocumentEvent {
    const row = this.db.prepare("SELECT * FROM fiscal_document_events WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Evento fiscal nao encontrado.");
    const event = mapFiscalDocumentEvent(row);
    this.assertOrganizationWritable(event.organizationId);
    return event;
  }

  linkPendingFiscalDocumentEvents(accessKey: string): number {
    const doc = this.db.prepare("SELECT * FROM fiscal_documents WHERE access_key = ?").get(accessKey) as DbRecord | undefined;
    if (!doc) return 0;
    const fiscal = mapFiscalDocument(doc);
    const result = this.db.prepare("UPDATE fiscal_document_events SET fiscal_document_id = ? WHERE access_key = ? AND fiscal_document_id IS NULL").run(fiscal.id, accessKey);
    const cancellation = this.db.prepare("SELECT protocol_number, status_message FROM fiscal_document_events WHERE access_key = ? AND event_type = 'CANCELLATION' AND status_code IN ('135', '155') AND COALESCE(protocol_number, '') <> '' LIMIT 1").get(accessKey) as { protocol_number: string; status_message: string | null } | undefined;
    if (cancellation && fiscal.status !== "CANCELED") this.cancelFiscalDocument(fiscal.id, cancellation.status_message?.startsWith("Estornada pela NF-e") ? cancellation.status_message : `Cancelamento XML protocolo ${cancellation.protocol_number}`);
    return Number(result.changes);
  }

  listProductAliases(organizationId: string): ProductAlias[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM product_aliases WHERE organization_id = ? ORDER BY source_description").all(organizationId) as DbRecord[]).map(mapProductAlias);
  }

  createProductAlias(input: unknown): ProductAlias {
    const data = productAliasInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const normalized = this.normalizeName(data.sourceDescription);
    const existing = this.db.prepare(`SELECT id FROM product_aliases WHERE organization_id = ? AND COALESCE(issuer_partner_legal_entity_id, '') = COALESCE(?, '') AND COALESCE(source_product_code, '') = COALESCE(?, '') AND normalized_description = ? AND COALESCE(ncm, '') = COALESCE(?, '') AND is_active = 1`)
      .get(data.organizationId, data.issuerPartnerLegalEntityId, data.sourceProductCode, normalized, data.ncm);
    if (existing) throw new Error("Alias de produto ativo ja cadastrado neste escopo.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO product_aliases (id, organization_id, product_id, issuer_partner_legal_entity_id, source_product_code, source_description, normalized_description, ncm, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.productId, data.issuerPartnerLegalEntityId, data.sourceProductCode, data.sourceDescription, normalized, data.ncm, data.isActive ? 1 : 0, now, now);
    return this.listProductAliases(data.organizationId).find((alias) => alias.id === id) as ProductAlias;
  }

  updateProductAlias(id: string, input: unknown): ProductAlias {
    const current = this.getProductAlias(id);
    const data = productAliasInputSchema.parse(input);
    this.assertOrganizationWritable(current.organizationId);
    this.db.prepare("UPDATE product_aliases SET product_id = ?, issuer_partner_legal_entity_id = ?, source_product_code = ?, source_description = ?, normalized_description = ?, ncm = ?, is_active = ?, updated_at = ? WHERE id = ?")
      .run(data.productId, data.issuerPartnerLegalEntityId, data.sourceProductCode, data.sourceDescription, this.normalizeName(data.sourceDescription), data.ncm, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getProductAlias(id);
  }

  activateProductAlias(id: string): ProductAlias { return this.setProductAliasActive(id, true); }
  deactivateProductAlias(id: string): ProductAlias { return this.setProductAliasActive(id, false); }

  resolveProductAlias(organizationId: string, criteria: { issuerPartnerLegalEntityId?: string | null; sourceProductCode?: string | null; sourceDescription: string; ncm?: string | null }): ProductAlias | null {
    this.assertOrganizationWritable(organizationId);
    const normalized = this.normalizeName(criteria.sourceDescription);
    const row = this.db.prepare(`SELECT * FROM product_aliases WHERE organization_id = ? AND is_active = 1 AND normalized_description = ? AND (source_product_code IS NULL OR source_product_code = ?) AND (ncm IS NULL OR ncm = ?) AND (issuer_partner_legal_entity_id IS NULL OR issuer_partner_legal_entity_id = ?) ORDER BY issuer_partner_legal_entity_id DESC, source_product_code DESC, ncm DESC LIMIT 1`)
      .get(organizationId, normalized, criteria.sourceProductCode ?? null, criteria.ncm ?? null, criteria.issuerPartnerLegalEntityId ?? null) as DbRecord | undefined;
    return row ? mapProductAlias(row) : null;
  }

  listOperationClassificationRules(organizationId: string): OperationClassificationRule[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM operation_classification_rules WHERE organization_id = ? ORDER BY priority DESC, created_at DESC").all(organizationId) as DbRecord[]).map(mapOperationClassificationRule);
  }

  createOperationClassificationRule(input: unknown): OperationClassificationRule {
    const data = operationClassificationRuleInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO operation_classification_rules (
      id, organization_id, own_legal_entity_id, issuer_partner_legal_entity_id, recipient_partner_legal_entity_id,
      destination_partner_id, product_id, client_partner_id, commercial_flow, operation_scope, priority, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.issuerPartnerLegalEntityId, data.recipientPartnerLegalEntityId, data.destinationPartnerId, data.productId, data.clientPartnerId, data.commercialFlow, data.operationScope, data.priority, data.isActive ? 1 : 0, now, now);
    return this.listOperationClassificationRules(data.organizationId).find((rule) => rule.id === id) as OperationClassificationRule;
  }

  updateOperationClassificationRule(id: string, input: unknown): OperationClassificationRule {
    const current = this.getOperationClassificationRule(id);
    const data = operationClassificationRuleInputSchema.parse(input);
    this.assertOrganizationWritable(current.organizationId);
    this.db.prepare(`UPDATE operation_classification_rules SET own_legal_entity_id = ?, issuer_partner_legal_entity_id = ?, recipient_partner_legal_entity_id = ?, destination_partner_id = ?, product_id = ?, client_partner_id = ?, commercial_flow = ?, operation_scope = ?, priority = ?, is_active = ?, updated_at = ? WHERE id = ?`)
      .run(data.ownLegalEntityId, data.issuerPartnerLegalEntityId, data.recipientPartnerLegalEntityId, data.destinationPartnerId, data.productId, data.clientPartnerId, data.commercialFlow, data.operationScope, data.priority, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getOperationClassificationRule(id);
  }

  activateOperationClassificationRule(id: string): OperationClassificationRule { return this.setOperationClassificationRuleActive(id, true); }
  deactivateOperationClassificationRule(id: string): OperationClassificationRule { return this.setOperationClassificationRuleActive(id, false); }

  resolveOperationClassificationRule(input: { organizationId: string; ownLegalEntityId?: string | null; issuerPartnerLegalEntityId?: string | null; recipientPartnerLegalEntityId?: string | null; productId?: string | null }): OperationClassificationRule | null {
    this.assertOrganizationWritable(input.organizationId);
    const rows = (this.db.prepare("SELECT * FROM operation_classification_rules WHERE organization_id = ? AND is_active = 1 ORDER BY priority DESC").all(input.organizationId) as DbRecord[]).map(mapOperationClassificationRule);
    return rows.find((rule) =>
      (!rule.ownLegalEntityId || rule.ownLegalEntityId === input.ownLegalEntityId) &&
      (!rule.issuerPartnerLegalEntityId || rule.issuerPartnerLegalEntityId === input.issuerPartnerLegalEntityId) &&
      (!rule.recipientPartnerLegalEntityId || rule.recipientPartnerLegalEntityId === input.recipientPartnerLegalEntityId) &&
      (!rule.productId || rule.productId === input.productId)
    ) ?? null;
  }

  compareXmlWithExisting(fileId: string): Record<string, unknown> {
    const file = this.getXmlImportFile(fileId);
    if (!file.accessKey) return { status: "no-access-key", differences: [] };
    const docRow = this.db.prepare("SELECT * FROM fiscal_documents WHERE access_key = ?").get(file.accessKey) as DbRecord | undefined;
    if (!docRow) return { status: "new", differences: [] };
    const doc = mapFiscalDocument(docRow);
    const extracted = file.extractedDataJson ? JSON.parse(file.extractedDataJson) as Record<string, unknown> : {};
    const differences = [
      ["documentNumber", doc.documentNumber, extracted.number],
      ["series", doc.series, extracted.series],
      ["issueDate", doc.issueDate, extracted.issuedAt],
      ["totalAmountCents", doc.totalAmountCents, (extracted.totals as Record<string, unknown> | undefined)?.invoiceAmountCents]
    ].filter(([, currentValue, xmlValue]) => xmlValue !== undefined && String(currentValue ?? "") !== String(xmlValue ?? ""));
    return { status: differences.length ? "different" : "same", fiscalDocumentId: doc.id, differences };
  }

  mergeXmlIntoExisting(fileId: string, decision: string): FiscalDocumentDetail {
    const file = this.getXmlImportFile(fileId);
    if (!file.accessKey) throw new Error("Arquivo sem chave para mesclagem.");
    const docRow = this.db.prepare("SELECT * FROM fiscal_documents WHERE access_key = ?").get(file.accessKey) as DbRecord | undefined;
    if (!docRow) throw new Error("Nota existente nao encontrada.");
    const doc = mapFiscalDocument(docRow);
    const now = new Date().toISOString();
    const differences = this.compareXmlWithExisting(fileId);
    this.db.prepare("UPDATE fiscal_documents SET xml_file_path = COALESCE(xml_file_path, ?), xml_file_hash = COALESCE(xml_file_hash, ?), xml_import_job_id = COALESCE(xml_import_job_id, ?), merged_from_source = COALESCE(merged_from_source, ?), merged_at = ?, fiscal_snapshot_json = COALESCE(fiscal_snapshot_json, ?), updated_at = ? WHERE id = ?")
      .run(file.storedFilePath, file.fileHash, file.importJobId, doc.source, now, file.extractedDataJson, now, doc.id);
    this.db.prepare("INSERT INTO fiscal_document_merge_history (id, organization_id, fiscal_document_id, xml_import_job_id, previous_source, decision, differences_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), doc.organizationId, doc.id, file.importJobId, doc.source, decision, JSON.stringify(differences), now);
    this.db.prepare("UPDATE xml_import_files SET status = 'IMPORTED', error_code = NULL, error_message = NULL, fiscal_document_id = ?, updated_at = ? WHERE id = ?").run(doc.id, now, file.id);
    return this.getFiscalDocument(doc.id);
  }

  getFiscalDocumentMergeHistory(fiscalDocumentId: string): FiscalDocumentMergeHistory[] {
    const detail = this.getFiscalDocument(fiscalDocumentId);
    return detail.mergeHistory ?? [];
  }

  suggestChargePeriods(input: unknown): Array<{ periodicity: string; periodStart: string; periodEnd: string; label: string }> {
    const data = suggestChargePeriodsInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const profile = this.getBillingProfile(data.clientPartnerId);
    const periodicity = data.periodicity ?? profile?.periodicity ?? "MONTHLY";
    const reference = parseLocalDate(data.referenceDate ?? new Date().toISOString().slice(0, 10));
    return [{ periodicity, ...periodFor(reference, periodicity, profile?.closingWeekday ?? 5, profile?.closingDayOfMonth ?? 1) }];
  }

  findEligibleOperations(input: unknown): Operation[] {
    const data = eligibleOperationsInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    this.reconcileClientChargeOperationLinks();
    if (data.includeAllCompanies) {
      this.refreshAllOrganizationOperationServiceRates({ responsiblePartnerId: data.clientPartnerId, periodStart: data.periodStart, periodEnd: data.periodEnd, repriceExisting: true });
    } else {
      this.refreshOperationServiceRates({
        organizationId: data.organizationId,
        ownLegalEntityId: data.ownLegalEntityId ?? undefined,
        responsiblePartnerId: data.clientPartnerId,
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        repriceExisting: true
      });
    }
    const params: unknown[] = [];
    const organizationClause = this.organizationScopeClause("operations.organization_id", data.organizationId, data.includeAllCompanies, params);
    const ownLegalEntityClause = data.includeAllCompanies || !data.ownLegalEntityId ? "" : "AND operations.own_legal_entity_id = ?";
    if (!data.includeAllCompanies && data.ownLegalEntityId) params.push(data.ownLegalEntityId);
    params.push(data.clientPartnerId, data.periodStart, data.periodEnd);
    return (this.db.prepare(`
      SELECT * FROM operations
      WHERE 1 = 1
        ${organizationClause}
        ${ownLegalEntityClause}
        AND responsible_partner_id = ?
        AND operation_date BETWEEN ? AND ?
        AND operation_type = 'SALE'
        AND status IN ('DRAFT', 'CONFIRMED')
        AND EXISTS (SELECT 1 FROM fiscal_documents fd WHERE fd.id = operations.fiscal_document_id AND fd.status IN ('DRAFT', 'CONFIRMED') AND fd.has_pending_issues = 0
          AND (COALESCE(fd.contract_number, '') <> '' OR NOT EXISTS (SELECT 1 FROM business_partners bp WHERE bp.id = operations.responsible_partner_id AND bp.requires_contract = 1)))
        AND billing_status = 'UNBILLED'
        AND (applied_rate_value_cents > 0 OR rate_was_manually_overridden = 1)
        AND (service_amount_cents > 0 OR rate_was_manually_overridden = 1)
        -- Nota "Ignorar" (sobra da cobranca anterior marcada para nao cobrar):
        -- nao entra em cobranca nenhuma, entao nao sai no PDF.
        AND NOT (rate_was_manually_overridden = 1 AND service_amount_cents = 0 AND manual_override_reason = '${IGNORED_IN_CHARGE_REASON}')
      ORDER BY operation_date,
        CAST((SELECT fd.document_number FROM fiscal_documents fd WHERE fd.id = operations.fiscal_document_id) AS INTEGER),
        (SELECT fd.document_number FROM fiscal_documents fd WHERE fd.id = operations.fiscal_document_id),
        created_at
    `).all(...params) as DbRecord[]).map(mapOperation);
  }

  getPartnerRateSummary(input: unknown): PartnerRateSummaryRow[] {
    const data = partnerRateSummaryInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.includeAllCompanies) {
      this.refreshAllOrganizationOperationServiceRates({ periodStart: data.periodStart, periodEnd: data.periodEnd });
    } else {
      this.refreshOperationServiceRates({
        organizationId: data.organizationId,
        ownLegalEntityId: data.ownLegalEntityId ?? undefined,
        periodStart: data.periodStart,
        periodEnd: data.periodEnd
      });
    }
    const billingStatusClause = data.includeAlreadyBilled
      ? ""
      : "AND ((operations.billing_status = 'UNBILLED') OR (operations.billing_status = 'BILLED' AND client_charges.open_amount_cents > 0 AND client_charges.status NOT IN ('PAID', 'CANCELLED', 'REPLACED')))";
    const params: unknown[] = [];
    const organizationClause = this.organizationScopeClause("operations.organization_id", data.organizationId, data.includeAllCompanies, params);
    const ownLegalEntityClause = data.includeAllCompanies || !data.ownLegalEntityId ? "" : "AND operations.own_legal_entity_id = ?";
    if (!data.includeAllCompanies && data.ownLegalEntityId) params.push(data.ownLegalEntityId);
    params.push(data.periodStart, data.periodEnd);
    const rows = this.db.prepare(`
      SELECT operations.responsible_partner_id AS partnerId, operations.operation_scope AS scope, operations.quantity_sacks_decimal AS sacks, operations.service_amount_cents AS amountCents
      FROM operations
      LEFT JOIN client_charges ON client_charges.id = operations.client_charge_id
      WHERE 1 = 1
        ${organizationClause}
        ${ownLegalEntityClause}
        AND operations.operation_date BETWEEN ? AND ?
        AND operations.status IN ('DRAFT', 'CONFIRMED')
        AND operations.operation_type = 'SALE'
        ${billingStatusClause}
    `).all(...params) as Array<{ partnerId: string; scope: "INTERNAL" | "EXTERNAL"; sacks: string; amountCents: number }>;

    const byPartner = new Map<string, { internalSacks: string[]; externalSacks: string[]; internalAmountCents: number; externalAmountCents: number; operationCount: number }>();
    for (const row of rows) {
      const bucket = byPartner.get(row.partnerId) ?? { internalSacks: [], externalSacks: [], internalAmountCents: 0, externalAmountCents: 0, operationCount: 0 };
      if (row.scope === "INTERNAL") {
        bucket.internalSacks.push(row.sacks);
        bucket.internalAmountCents += row.amountCents;
      } else {
        bucket.externalSacks.push(row.sacks);
        bucket.externalAmountCents += row.amountCents;
      }
      bucket.operationCount += 1;
      byPartner.set(row.partnerId, bucket);
    }

    const clients = this.listBusinessPartners({ role: "CLIENT", status: "active" });
    return clients
      .map((partner): PartnerRateSummaryRow => {
        const bucket = byPartner.get(partner.id);
        return {
          partnerId: partner.id,
          partnerDisplayName: partner.displayName,
          internalSacks: bucket?.internalSacks.length ? sumDecimalTexts(bucket.internalSacks) : "0",
          externalSacks: bucket?.externalSacks.length ? sumDecimalTexts(bucket.externalSacks) : "0",
          internalAmountCents: bucket?.internalAmountCents ?? 0,
          externalAmountCents: bucket?.externalAmountCents ?? 0,
          totalAmountCents: (bucket?.internalAmountCents ?? 0) + (bucket?.externalAmountCents ?? 0),
          operationCount: bucket?.operationCount ?? 0
        };
      })
      .sort((a, b) => b.totalAmountCents - a.totalAmountCents);
  }

  /**
   * Corrige operacoes ainda nao cobradas usando a quantidade em sacas ja
   * calculada no item fiscal. Isso cobre registros antigos/sincronizados em
   * que quantity_sacks_decimal ficou com a quantidade comercial em KG
   * (ex.: 2640) apesar de fiscal_document_items.sacks_quantity_decimal estar
   * correto (ex.: 44).
   *
   * Apenas operacoes UNBILLED sao alteradas. Snapshots de cobrancas ja
   * emitidas permanecem intocados.
   */
  private normalizeUnbilledOperationSacksFromFiscalItems(filters: {
    organizationId: string;
    ownLegalEntityId?: string;
    responsiblePartnerId?: string;
    periodStart?: string;
    periodEnd?: string;
  }): void {
    const rows = this.db.prepare(`
      SELECT
        operations.id,
        operations.fiscal_document_id,
        operations.quantity_sacks_decimal,
        operations.gross_quantity_sacks_decimal,
        operations.applied_rate_value_cents,
        fiscal_document_items.sacks_quantity_decimal
      FROM operations
      INNER JOIN fiscal_document_items
        ON fiscal_document_items.id = operations.fiscal_document_item_id
      WHERE operations.organization_id = @organizationId
        AND operations.billing_status = 'UNBILLED'
        AND operations.status <> 'CANCELED'
        AND fiscal_document_items.sacks_quantity_decimal IS NOT NULL
        AND fiscal_document_items.sacks_quantity_decimal <> ''
        AND (@ownLegalEntityId IS NULL OR operations.own_legal_entity_id = @ownLegalEntityId)
        AND (@responsiblePartnerId IS NULL OR operations.responsible_partner_id = @responsiblePartnerId)
        AND (@periodStart IS NULL OR operations.operation_date >= @periodStart)
        AND (@periodEnd IS NULL OR operations.operation_date <= @periodEnd)
    `).all({
      organizationId: filters.organizationId,
      ownLegalEntityId: filters.ownLegalEntityId ?? null,
      responsiblePartnerId: filters.responsiblePartnerId ?? null,
      periodStart: filters.periodStart ?? null,
      periodEnd: filters.periodEnd ?? null
    }) as Array<{
      id: string;
      fiscal_document_id: string;
      quantity_sacks_decimal: string;
      gross_quantity_sacks_decimal: string | null;
      applied_rate_value_cents: number;
      sacks_quantity_decimal: string;
    }>;

    const now = new Date().toISOString();
    const update = this.db.prepare("UPDATE operations SET gross_quantity_sacks_decimal = ?, updated_at = ? WHERE id = ?");
    const changedDocuments = new Set<string>();

    for (const row of rows) {
      const correctSacks = normalizeDecimalText(row.sacks_quantity_decimal);
      const currentSacks = normalizeDecimalText(row.gross_quantity_sacks_decimal ?? row.quantity_sacks_decimal);
      if (correctSacks === currentSacks) continue;
      update.run(correctSacks, now, row.id);
      changedDocuments.add(row.fiscal_document_id);
      log.info("Quantidade em sacas corrigida antes da cobranca", {
        operationId: row.id,
        previousQuantitySacks: currentSacks,
        correctedQuantitySacks: correctSacks
      });
    }
    changedDocuments.forEach((documentId) => this.recalculateDocumentReturnQuantities(documentId));

  }

  private refreshOperationServiceRates(filters: { organizationId: string; ownLegalEntityId?: string; responsiblePartnerId?: string; periodStart?: string; periodEnd?: string; repriceExisting?: boolean; changedChargeIds?: Set<string> }): void {
    this.normalizeUnbilledOperationSacksFromFiscalItems(filters);
    const operations = this.listOperations({
      organizationId: filters.organizationId,
      ownLegalEntityId: filters.ownLegalEntityId,
      responsiblePartnerId: filters.responsiblePartnerId,
      periodStart: filters.periodStart,
      periodEnd: filters.periodEnd,
      status: "all",
      billingStatus: filters.repriceExisting ? "all" : "UNBILLED"
    // "PURCHASE" nunca passa por aqui -- isso e' backfill de COMISSAO
    // (service_rate_rules), nao faz sentido pra operacao de compra, e
    // resolveServiceRateRule exige papel CLIENT (fornecedor pode nao ter).
    }).filter((operation) => !operation.rateWasManuallyOverridden && operation.status !== "CANCELED" && operation.operationType !== "PURCHASE");
    const now = new Date().toISOString();
    for (const operation of operations) {
      // Consultas preservam o preco; salvar uma regra solicita o recalculo das notas abertas.
      // (Conferido antes da cobranca: e' barato e descarta a maioria das operacoes.)
      if ((!filters.repriceExisting && operation.serviceRateRuleId !== null) || operation.rateWasManuallyOverridden) continue;
      if (operation.clientChargeId) {
        const charge = this.getClientCharge(operation.clientChargeId).charge;
        if (["PAID", "CANCELLED", "REPLACED"].includes(charge.status)) continue;
      } else if (operation.billingStatus !== "UNBILLED") continue;
      const resolved = this.resolveServiceRateRule({
        organizationId: operation.organizationId,
        businessPartnerId: operation.responsiblePartnerId,
        ownLegalEntityId: operation.ownLegalEntityId,
        counterpartyPartnerLegalEntityId: this.getOperationCounterpartyPartnerLegalEntityId(operation.fiscalDocumentId, operation.responsiblePartnerId),
        productId: operation.productId,
        operationScope: operation.operationScope,
        operationDate: operation.operationDate,
        hasFinancialService: this.fiscalDocumentHasFinancialService(operation.fiscalDocumentId),
        destinationStateUf: this.destinationStateUfForDocument(operation.fiscalDocumentId, operation.ownLegalEntityId),
        icmsFullyCollected: this.fiscalDocumentIcmsFullyCollected(operation.fiscalDocumentId)
      });
      const backfilled = resolved;
      if (backfilled.status !== "found" || backfilled.rateValueCents === null) continue;
      const resolvedRule = backfilled.rule;
      const serviceAmountCents = multiplyDecimalByCents(operation.quantitySacks, backfilled.rateValueCents);
      if (filters.repriceExisting && operation.status === "PENDING" && serviceAmountCents > 0) {
        this.db.prepare(`UPDATE operations SET status = (SELECT status FROM fiscal_documents WHERE id = operations.fiscal_document_id), updated_at = ?
          WHERE id = ? AND EXISTS (SELECT 1 FROM fiscal_documents f WHERE f.id = operations.fiscal_document_id
            AND f.status IN ('DRAFT', 'CONFIRMED') AND f.has_pending_issues = 0)`).run(now, operation.id);
      }
      if (operation.serviceRateRuleId === resolvedRule?.id && operation.appliedRateValueCents === backfilled.rateValueCents && operation.serviceAmountCents === serviceAmountCents) continue;
      // So registra historico quando a operacao JA tinha uma regra aplicada antes (mudanca de verdade,
      // ex: regra nova retroativa "vazando" para tras). A primeira resolucao de uma operacao recem
      // criada (regra anterior nula) nao e' historico, e' so o calculo inicial.
      if (operation.serviceRateRuleId !== null) {
        this.db.prepare(`INSERT INTO operation_rate_history (
          id, operation_id, previous_service_rate_rule_id, previous_rate_value_cents, previous_service_amount_cents,
          new_service_rate_rule_id, new_rate_value_cents, new_service_amount_cents, reason, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(randomUUID(), operation.id, operation.serviceRateRuleId, operation.appliedRateValueCents, operation.serviceAmountCents,
            resolvedRule?.id ?? null, backfilled.rateValueCents, serviceAmountCents,
            backfilled.origin === "backfill" ? "Regra com vigencia mais recente aplicada retroativamente a operacao ainda nao cobrada." : "Regra aplicavel recalculada.",
            now);
      }
      this.db.prepare("UPDATE operations SET service_rate_rule_id = ?, applied_rate_value_cents = ?, service_amount_cents = ?, updated_at = ? WHERE id = ?")
        .run(resolvedRule?.id ?? null, backfilled.rateValueCents, serviceAmountCents, now, operation.id);
      if (operation.clientChargeId) {
        this.db.prepare(`UPDATE client_charge_operations SET service_rate_cents_snapshot = ?, service_amount_cents_snapshot = ?
          WHERE client_charge_id = ? AND operation_id = ? AND released_at IS NULL`)
          .run(backfilled.rateValueCents, serviceAmountCents, operation.clientChargeId, operation.id);
        filters.changedChargeIds?.add(operation.clientChargeId);
      }
    }
  }

  private refreshAllOrganizationOperationServiceRates(filters: { responsiblePartnerId?: string; periodStart?: string; periodEnd?: string; repriceExisting?: boolean; changedChargeIds?: Set<string> }): void {
    const rows = this.db.prepare("SELECT id FROM organizations WHERE is_active = 1").all() as Array<{ id: string }>;
    rows.forEach((row) => {
      this.refreshOperationServiceRates({
        organizationId: row.id,
        responsiblePartnerId: filters.responsiblePartnerId,
        periodStart: filters.periodStart,
        periodEnd: filters.periodEnd,
        repriceExisting: filters.repriceExisting,
        changedChargeIds: filters.changedChargeIds
      });
    });
  }

  createClientChargeDraft(input: unknown): ClientChargeDetail {
    const data = clientChargeDraftInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.periodEnd < data.periodStart) throw new Error("Periodo final deve ser posterior ao inicial.");
    const id = randomUUID();
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      this.db.prepare(`INSERT INTO client_charges (
        id, organization_id, own_legal_entity_id, client_partner_id, billing_profile_id, charge_number, periodicity,
        period_start, period_end, due_date, status, notes, internal_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)`)
        .run(id, data.organizationId, data.ownLegalEntityId, data.clientPartnerId, data.billingProfileId, data.periodicity, data.periodStart, data.periodEnd, data.dueDate, data.notes, data.internalNotes, now, now);
      this.reserveOperationsForCharge(id, data.operationIds);
      this.createCteSheetForCharge(id, data);
      this.recalculateClientCharge(id);
      this.recordChargeStatus(id, null, "DRAFT", "Rascunho criado");
    });
    trx();
    return this.getClientCharge(id);
  }

  reserveOperations(clientChargeId: string, operationIds: string[]): ClientChargeDetail {
    const trx = this.db.transaction(() => {
      this.reserveOperationsForCharge(clientChargeId, operationIds);
      this.recalculateClientCharge(clientChargeId);
    });
    trx();
    return this.getClientCharge(clientChargeId);
  }

  // Notas marcadas para o CT-e continuam cobradas da cobranca normalmente. A planilha PHT
  // (cte_sheets / cte_sheet_notes) so registra essas notas, com os dados gravados na cobranca.
  private createCteSheetForCharge(chargeId: string, data: { organizationId: string; ownLegalEntityId: string; clientPartnerId: string; periodStart: string; periodEnd: string; cteOperationIds: string[]; cteUnitValueCents: number | null }): void {
    if (!data.cteOperationIds.length) return;
    if (!data.cteUnitValueCents || data.cteUnitValueCents <= 0) throw new Error("Informe o valor por saca do CT-e.");
    const ids = [...new Set(data.cteOperationIds)];
    const placeholders = ids.map(() => "?").join(",");
    const alreadyInSheet = this.db.prepare(`SELECT 1 FROM cte_sheet_notes n JOIN cte_sheets s ON s.id = n.cte_sheet_id WHERE s.status = 'ACTIVE' AND n.operation_id IN (${placeholders}) LIMIT 1`).get(...ids);
    if (alreadyInSheet) throw new Error("Alguma nota ja esta numa planilha PHT (CT-e).");
    const snapshots = this.db.prepare(`SELECT operation_id, operation_date_snapshot, fiscal_document_number_snapshot, own_legal_entity_name_snapshot, destination_name_snapshot, quantity_sacks_decimal_snapshot FROM client_charge_operations WHERE client_charge_id = ? AND operation_id IN (${placeholders})`).all(chargeId, ...ids) as DbRecord[];
    if (snapshots.length !== ids.length) throw new Error("As notas do CT-e precisam estar na cobranca.");
    const now = new Date().toISOString();
    const sheetId = randomUUID();
    this.db.prepare("INSERT INTO cte_sheets (id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, period_start, period_end, unit_value_cents, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)")
      .run(sheetId, data.organizationId, data.ownLegalEntityId, data.clientPartnerId, chargeId, data.periodStart, data.periodEnd, data.cteUnitValueCents, now, now);
    for (const row of snapshots) {
      this.db.prepare("INSERT INTO cte_sheet_notes (id, cte_sheet_id, operation_id, fiscal_document_number, operation_date, company, destination, sacks_decimal, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(randomUUID(), sheetId, String(row.operation_id), row.fiscal_document_number_snapshot ? String(row.fiscal_document_number_snapshot) : null, String(row.operation_date_snapshot), row.own_legal_entity_name_snapshot ? String(row.own_legal_entity_name_snapshot) : null, row.destination_name_snapshot ? String(row.destination_name_snapshot) : null, String(row.quantity_sacks_decimal_snapshot), now, now);
    }
  }

  releaseOperations(clientChargeId: string, operationIds?: string[]): ClientChargeDetail {
    const charge = this.getClientCharge(clientChargeId).charge;
    if (!["DRAFT", "PENDING_REVIEW"].includes(charge.status)) throw new Error("Somente rascunhos permitem liberar operacoes.");
    const ids = operationIds?.length ? operationIds : this.getClientCharge(clientChargeId).operations.map((item) => item.operationId);
    const now = new Date().toISOString();
    ids.forEach((operationId) => {
      this.db.prepare("UPDATE client_charge_operations SET released_at = ? WHERE client_charge_id = ? AND operation_id = ? AND released_at IS NULL").run(now, clientChargeId, operationId);
      this.db.prepare("UPDATE operations SET billing_status = 'UNBILLED', client_charge_id = NULL, updated_at = ? WHERE id = ? AND client_charge_id = ?").run(now, operationId, clientChargeId);
    });
    this.db.prepare(`DELETE FROM client_charge_adjustments
      WHERE client_charge_id = ?
        AND source_fiscal_document_id IS NOT NULL
        AND source_fiscal_document_id NOT IN (
          SELECT DISTINCT o.fiscal_document_id
          FROM client_charge_operations cco
          JOIN operations o ON o.id = cco.operation_id
          WHERE cco.client_charge_id = ? AND cco.released_at IS NULL
        )`).run(clientChargeId, clientChargeId);
    this.recalculateClientCharge(clientChargeId);
    return this.getClientCharge(clientChargeId);
  }

  addChargeAdjustment(input: unknown): ClientChargeDetail {
    const data = clientChargeAdjustmentInputSchema.parse(input);
    const charge = this.getClientCharge(data.clientChargeId).charge;
    // Cobranca zerada ou negativa fica "PAID" sem ter recebido nada: ainda aceita ajustes.
    const editableZeroCharge = charge.status === "PAID" && charge.paidAmountCents === 0 && charge.finalAmountCents <= 0;
    // Baixa com desconto: cobranca que ja recebeu parte ainda aceita desconto,
    // limitado ao saldo em aberto (ex.: R$ 7.500 com desconto, cliente pagou
    // R$ 6.500; os R$ 1.000 viram desconto e a cobranca fica quitada).
    const discountOnOpenBalance = data.adjustmentType === "DISCOUNT" && data.effect === "REDUCE_RECEIVABLE" && charge.status === "PARTIALLY_PAID";
    if (!["DRAFT", "PENDING_REVIEW", "ISSUED", "OVERDUE"].includes(charge.status) && !editableZeroCharge && !discountOnOpenBalance) throw new Error("Ajustes bloqueados para cobranca paga, parcial, cancelada ou substituida.");
    if (discountOnOpenBalance && data.amountCents > charge.openAmountCents) throw new Error("O desconto nao pode passar do saldo em aberto da cobranca.");
    if (data.adjustmentType === "MANUAL_ADJUSTMENT" && !data.reason?.trim()) throw new Error("Ajuste manual exige justificativa.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO client_charge_adjustments (id, client_charge_id, ledger_entry_id, adjustment_type, effect, description, reason, amount_cents, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.clientChargeId, data.ledgerEntryId, data.adjustmentType, data.effect, data.description, data.reason?.trim() || null, data.amountCents, data.sortOrder, now, now);
    this.recalculateClientCharge(data.clientChargeId);
    return this.getClientCharge(data.clientChargeId);
  }

  removeChargeAdjustment(id: string): ClientChargeDetail {
    const row = this.db.prepare("SELECT client_charge_id AS chargeId, source_fiscal_document_id AS sourceFiscalDocumentId FROM client_charge_adjustments WHERE id = ?").get(id) as { chargeId: string; sourceFiscalDocumentId: string | null } | undefined;
    if (!row) throw new Error("Ajuste nao encontrado.");
    if (row.sourceFiscalDocumentId) throw new Error("O DAE vem da nota fiscal. Libere a nota da cobranca e altere o DAE no cadastro da nota.");
    const charge = this.getClientCharge(row.chargeId).charge;
    // Cobranca zerada ou negativa fica "PAID" sem ter recebido nada: ainda aceita ajustes.
    const editableZeroCharge = charge.status === "PAID" && charge.paidAmountCents === 0 && charge.finalAmountCents <= 0;
    if (!["DRAFT", "PENDING_REVIEW", "ISSUED", "OVERDUE"].includes(charge.status) && !editableZeroCharge) throw new Error("Ajustes bloqueados para cobranca paga, parcial, cancelada ou substituida.");
    this.db.prepare("DELETE FROM client_charge_adjustments WHERE id = ?").run(id);
    this.recalculateClientCharge(row.chargeId);
    return this.getClientCharge(row.chargeId);
  }

  createLedgerEntry(input: unknown): ClientLedgerEntry {
    const data = clientLedgerEntryInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO client_ledger_entries (
      id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, entry_type, effect, amount_cents,
      entry_date, description, reference_number, notes, attachment_path, status, available_amount_cents, collection_due_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.clientPartnerId, data.clientChargeId, data.entryType, data.effect, data.amountCents, data.entryDate, data.description, data.referenceNumber, data.notes, data.attachmentPath, data.status, data.availableAmountCents, data.collectionDueDate, now, now);
    return this.getLedgerEntry(id);
  }

  cancelLedgerEntry(id: string, reason: string): ClientLedgerEntry {
    const normalizedReason = reason.trim();
    if (!normalizedReason) throw new Error("Informe o motivo do cancelamento.");
    const entry = this.getLedgerEntry(id);
    if (entry.status === "CANCELLED") return entry;
    if (["SERVICE_CHARGE", "PAYMENT_RECEIVED", "REVERSAL"].includes(entry.entryType)) {
      throw new Error("Este lançamento deve ser cancelado pela cobrança ou pelo pagamento de origem.");
    }
    const activeAllocation = this.db.prepare(`SELECT 1 FROM client_credit_allocations
      WHERE ledger_entry_id = ? AND cancelled_at IS NULL LIMIT 1`).get(id);
    const activeAdjustment = this.db.prepare(`SELECT 1 FROM client_charge_adjustments
      WHERE ledger_entry_id = ? LIMIT 1`).get(id);
    if (activeAllocation || activeAdjustment || entry.clientChargeId) {
      throw new Error("Este lançamento já foi usado em uma cobrança e não pode ser cancelado por aqui.");
    }
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE client_ledger_entries
      SET status = 'CANCELLED', available_amount_cents = 0, cancelled_at = ?, cancellation_reason = ?, updated_at = ?
      WHERE id = ?`).run(now, normalizedReason, now, id);
    return this.getLedgerEntry(id);
  }

  // Adianta (ou adia) um lancamento programado, ex.: a parcela do dia 6 que o
  // cliente pagou hoje. So' muda a data -- a cobranca pega pelo periodo da data.
  rescheduleLedgerEntry(id: string, newDate: string): ClientLedgerEntry {
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(newDate) ? new Date(`${newDate}T00:00:00Z`) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== newDate) {
      throw new Error("Informe uma data válida.");
    }
    const entry = this.getLedgerEntry(id);
    this.assertOrganizationWritable(entry.organizationId);
    if (entry.status === "CANCELLED") throw new Error("Este lançamento está cancelado.");
    if (["SERVICE_CHARGE", "PAYMENT_RECEIVED", "REVERSAL"].includes(entry.entryType)) {
      throw new Error("A data deste lançamento segue a cobrança ou o pagamento de origem.");
    }
    if (entry.entryDate === newDate) return entry;
    const activeAllocation = this.db.prepare(`SELECT 1 FROM client_credit_allocations
      WHERE ledger_entry_id = ? AND cancelled_at IS NULL LIMIT 1`).get(id);
    const activeAdjustment = this.db.prepare(`SELECT 1 FROM client_charge_adjustments
      WHERE ledger_entry_id = ? LIMIT 1`).get(id);
    if (activeAllocation || activeAdjustment || entry.clientChargeId) {
      throw new Error("Este lançamento já foi usado em uma cobrança e não pode mudar de data.");
    }
    const [year, month, day] = entry.entryDate.split("-");
    const note = `Data alterada de ${day}/${month}/${year}`;
    const notes = [entry.notes?.trim() || null, note].filter(Boolean).join(" | ");
    this.db.prepare("UPDATE client_ledger_entries SET entry_date = ?, notes = ?, updated_at = ? WHERE id = ?")
      .run(newDate, notes, new Date().toISOString(), id);
    return this.getLedgerEntry(id);
  }

  // Corrige descricao, observacao e valor de um lancamento extra ainda nao
  // usado em cobranca. Com "following", vale tambem para as proximas parcelas
  // da mesma repeticao (as ja usadas em cobranca ficam como estao).
  updateLedgerEntry(input: { id: string; description: string; notes: string | null; amountCents: number; applyToFollowing?: boolean }): { updated: ClientLedgerEntry[]; skipped: number } {
    const description = input.description.trim();
    const notes = input.notes?.trim() || null;
    if (!description) throw new Error("Informe a descrição.");
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new Error("Informe um valor maior que zero.");
    const entry = this.getLedgerEntry(input.id);
    this.assertOrganizationWritable(entry.organizationId);
    if (entry.status === "CANCELLED") throw new Error("Este lançamento está cancelado.");
    if (["SERVICE_CHARGE", "PAYMENT_RECEIVED", "REVERSAL"].includes(entry.entryType)) {
      throw new Error("Este lançamento segue a cobrança ou o pagamento de origem e não pode ser editado por aqui.");
    }
    if (["SURCHARGE", "LOAN"].includes(entry.entryType) && !notes) throw new Error("A observação é obrigatória para acréscimos e empréstimos.");
    const isUsed = (item: ClientLedgerEntry) => Boolean(item.clientChargeId)
      || Boolean(this.db.prepare("SELECT 1 FROM client_credit_allocations WHERE ledger_entry_id = ? AND cancelled_at IS NULL LIMIT 1").get(item.id))
      || Boolean(this.db.prepare("SELECT 1 FROM client_charge_adjustments WHERE ledger_entry_id = ? LIMIT 1").get(item.id))
      || (item.availableAmountCents !== null && item.availableAmountCents !== item.amountCents);
    if (isUsed(entry)) throw new Error("Este lançamento já foi usado em uma cobrança e não pode ser editado.");
    let targets = [entry];
    if (input.applyToFollowing && entry.referenceNumber?.startsWith("REPETE-")) {
      const series = (this.db.prepare(`SELECT id FROM client_ledger_entries
        WHERE organization_id = ? AND client_partner_id = ? AND reference_number = ? AND status <> 'CANCELLED' AND entry_date >= ? AND id <> ?
        ORDER BY entry_date`).all(entry.organizationId, entry.clientPartnerId, entry.referenceNumber, entry.entryDate, entry.id) as { id: string }[])
        .map(({ id }) => this.getLedgerEntry(id));
      targets = [entry, ...series];
    }
    const editable = targets.filter((item) => item === entry || !isUsed(item));
    const now = new Date().toISOString();
    const update = this.db.prepare(`UPDATE client_ledger_entries
      SET description = ?, notes = ?, amount_cents = ?, available_amount_cents = CASE WHEN available_amount_cents IS NULL THEN NULL ELSE ? END, updated_at = ?
      WHERE id = ?`);
    this.db.transaction(() => {
      for (const item of editable) update.run(description, notes, input.amountCents, input.amountCents, now, item.id);
    })();
    return { updated: editable.map((item) => this.getLedgerEntry(item.id)), skipped: targets.length - editable.length };
  }

  createAdvance(input: unknown): ClientLedgerEntry {
    const base = clientLedgerEntryInputSchema.parse(input);
    return this.createLedgerEntry({ ...base, entryType: "ADVANCE_RECEIVED", effect: "REDUCE_RECEIVABLE", availableAmountCents: base.amountCents });
  }

  createCredit(input: unknown): ClientLedgerEntry {
    const base = clientLedgerEntryInputSchema.parse(input);
    return this.createLedgerEntry({ ...base, entryType: "CREDIT", effect: "REDUCE_RECEIVABLE", availableAmountCents: base.amountCents });
  }

  getAvailableCredits(organizationId: string, ownLegalEntityId: string, clientPartnerId: string): ClientLedgerEntry[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM client_ledger_entries WHERE organization_id = ? AND own_legal_entity_id = ? AND client_partner_id = ? AND status = 'CONFIRMED' AND effect = 'REDUCE_RECEIVABLE' AND COALESCE(available_amount_cents, 0) > 0 ORDER BY entry_date").all(organizationId, ownLegalEntityId, clientPartnerId) as DbRecord[]).map(mapClientLedgerEntry);
  }

  // Liga um lancamento da conta-corrente (adiantamento/credito OU acrescimo/
  // emprestimo) a uma cobranca especifica, consumindo o saldo disponivel do
  // lancamento. O tipo/efeito do ajuste gerado segue o efeito do proprio
  // lancamento de origem -- REDUCE_RECEIVABLE abate a cobranca (credito),
  // INCREASE_RECEIVABLE aumenta (acrescimo/emprestimo).
  applyCredit(input: unknown): ClientChargeDetail {
    const data = creditAllocationInputSchema.parse(input);
    const sourceEntry = this.getLedgerEntry(data.ledgerEntryId);
    const charge = this.getClientCharge(data.clientChargeId).charge;
    this.assertSameChargeScope(charge, sourceEntry);
    if ((sourceEntry.availableAmountCents ?? 0) < data.amountCents) throw new Error("Saldo insuficiente no lancamento da conta-corrente.");
    const id = randomUUID();
    const now = new Date().toISOString();
    const isCredit = sourceEntry.effect === "REDUCE_RECEIVABLE";
    const adjustmentType = isCredit ? "CREDIT" : "SURCHARGE";
    const descriptionPrefix = isCredit ? "Credito utilizado" : "Lancamento aplicado";
    const reason = [sourceEntry.notes?.trim() || null, this.ledgerEntryRemainderNote(sourceEntry, data.clientChargeId)].filter(Boolean).join(" | ") || null;
    const trx = this.db.transaction(() => {
      this.db.prepare("INSERT INTO client_credit_allocations (id, ledger_entry_id, client_charge_id, amount_cents, allocated_at) VALUES (?, ?, ?, ?, ?)").run(id, data.ledgerEntryId, data.clientChargeId, data.amountCents, now);
      this.db.prepare("UPDATE client_ledger_entries SET available_amount_cents = available_amount_cents - ?, updated_at = ? WHERE id = ?").run(data.amountCents, now, data.ledgerEntryId);
      this.db.prepare("INSERT INTO client_charge_adjustments (id, client_charge_id, ledger_entry_id, adjustment_type, effect, description, reason, amount_cents, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)").run(randomUUID(), data.clientChargeId, data.ledgerEntryId, adjustmentType, sourceEntry.effect, `${descriptionPrefix}: ${sourceEntry.description}`, reason, data.amountCents, now, now);
      this.recalculateClientCharge(data.clientChargeId);
    });
    trx();
    return this.getClientCharge(data.clientChargeId);
  }

  // Lancamento da conta-corrente ja usado em parte numa cobranca anterior: a
  // observacao do ajuste diz que e' o restante (pedido do Gabriel, NOSSAS
  // VENDAS: adiantamento de R$ 53.200,00 de 20/10 usou R$ 45.189,79 em
  // outubro; os R$ 8.010,21 de novembro sao o restante dessa planilha).
  private ledgerEntryRemainderNote(entry: ClientLedgerEntry, currentChargeId: string): string | null {
    const previous = this.db.prepare(`SELECT c.period_start, c.period_end FROM client_credit_allocations a
      JOIN client_charges c ON c.id = a.client_charge_id
      WHERE a.ledger_entry_id = ? AND a.client_charge_id <> ? AND a.cancelled_at IS NULL AND c.status NOT IN ('CANCELLED', 'REPLACED')
      ORDER BY c.period_end DESC, c.created_at DESC LIMIT 1`).get(entry.id, currentChargeId) as { period_start: string; period_end: string } | undefined;
    if (!previous) return null;
    const br = (value: string) => value.slice(0, 10).split("-").reverse().join("/");
    const kind = entry.entryType === "ADVANCE_RECEIVED" ? "adiantamento" : entry.effect === "REDUCE_RECEIVABLE" ? "crédito" : "lançamento";
    return `Restante da cobrança de ${br(previous.period_start)} a ${br(previous.period_end)} (${kind} de ${formatCurrencyFromCents(entry.amountCents)} de ${br(entry.entryDate)})`;
  }

  submitClientChargeForReview(id: string): ClientChargeDetail {
    const charge = this.getClientCharge(id).charge;
    if (charge.status !== "DRAFT") throw new Error("Somente rascunhos podem ir para conferencia.");
    this.updateChargeStatus(id, "PENDING_REVIEW", "Enviado para conferencia");
    return this.getClientCharge(id);
  }

  async issueClientCharge(id: string): Promise<ClientChargeDetail> {
    const before = this.getClientCharge(id);
    if (!["DRAFT", "PENDING_REVIEW"].includes(before.charge.status)) throw new Error("Cobranca ja emitida ou cancelada.");
    if (before.operations.length === 0) throw new Error("Cobranca sem operacoes.");
    for (const snapshot of before.operations) {
      if (!snapshot.operationId || snapshot.operationId === "null") continue;
      const operation = this.getOperation(snapshot.operationId);
      const document = this.getFiscalDocument(operation.fiscalDocumentId).document;
      if (!["DRAFT", "CONFIRMED"].includes(operation.status) || !["DRAFT", "CONFIRMED"].includes(document.status) || document.hasPendingIssues) throw new Error("Revise as notas pendentes/canceladas antes de emitir a cobranca.");
      if (this.documentRequiresContract(document) && !snapshot.contractNumberSnapshot) throw new Error("Contrato obrigatorio ausente. Recrie o rascunho apos informar o contrato.");
    }
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      this.recalculateClientCharge(id);
      const snapshot = JSON.stringify(this.buildChargeSnapshot(id));
      this.db.prepare("UPDATE client_charges SET issue_date = ?, status = 'ISSUED', issued_at = ?, snapshot_json = ?, updated_at = ? WHERE id = ?").run(now.slice(0, 10), now, snapshot, now, id);
      this.db.prepare("UPDATE operations SET billing_status = 'BILLED', updated_at = ? WHERE client_charge_id = ?").run(now, id);
      this.db.prepare("INSERT INTO client_ledger_entries (id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, entry_type, effect, amount_cents, entry_date, description, status, available_amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'SERVICE_CHARGE', 'INCREASE_RECEIVABLE', ?, ?, ?, 'CONFIRMED', NULL, ?, ?)")
        .run(randomUUID(), before.charge.organizationId, before.charge.ownLegalEntityId, before.charge.clientPartnerId, id, Math.max(0, this.getClientCharge(id).charge.finalAmountCents), now.slice(0, 10), `Cobranca ${chargePeriodLabel(before.charge)}`, now, now);
      this.recordChargeStatus(id, before.charge.status, "ISSUED", "Cobranca emitida");
      // Um pagamento pode ter sido registrado enquanto a cobranca ainda era
      // rascunho (comportamento permitido pelas versoes anteriores). Depois de
      // emitir, recalcule novamente para que saldo zero resulte em PAID, em vez
      // de deixar a cobranca integralmente paga marcada como ISSUED/parcial.
      this.recalculateClientCharge(id);
      // A planilha PHT (CT-e) desta cobranca vira uma cobranca propria, em aberto.
      if (this.activeCteSheetForCharge(id)) this.createCteSheetReceivableChargeInTransaction(id);
    });
    trx();
    const generated = await this.regenerateChargeDocuments(id);
    return generated;
  }

  private activeCteSheetForCharge(chargeId: string): DbRecord | undefined {
    return this.db.prepare("SELECT * FROM cte_sheets WHERE client_charge_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1").get(chargeId) as DbRecord | undefined;
  }

  // Planilha PHT desta cobranca: a da propria cobranca (ABC) ou a que gerou esta
  // cobranca (a cobranca PHT em aberto).
  private cteSheetForChargeOrReceivable(chargeId: string): DbRecord | undefined {
    return this.activeCteSheetForCharge(chargeId)
      ?? this.db.prepare("SELECT * FROM cte_sheets WHERE receivable_charge_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1").get(chargeId) as DbRecord | undefined;
  }

  private cteSheetTotals(sheet: DbRecord): { sacks: string; unitValueCents: number; amountCents: number } {
    const notes = this.db.prepare("SELECT sacks_decimal FROM cte_sheet_notes WHERE cte_sheet_id = ?").all(String(sheet.id)) as Array<{ sacks_decimal: string }>;
    const sacks = sumDecimalTexts(notes.map((note) => String(note.sacks_decimal)));
    const unitValueCents = Number(sheet.unit_value_cents);
    return { sacks, unitValueCents, amountCents: multiplyDecimalByCents(sacks, unitValueCents) };
  }

  private chargeCteSheetInfo(chargeId: string): ChargeCteSheetInfo | null {
    const sheet = this.cteSheetForChargeOrReceivable(chargeId);
    if (!sheet) return null;
    const totals = this.cteSheetTotals(sheet);
    const receivableId = sheet.receivable_charge_id ? String(sheet.receivable_charge_id) : null;
    const receivable = receivableId
      ? this.db.prepare("SELECT status, open_amount_cents FROM client_charges WHERE id = ?").get(receivableId) as { status: string; open_amount_cents: number } | undefined
      : undefined;
    return {
      sourceChargeId: String(sheet.client_charge_id),
      receivableChargeId: receivable ? receivableId : null,
      receivableStatus: receivable ? receivable.status as ClientCharge["status"] : null,
      receivableOpenAmountCents: receivable ? Number(receivable.open_amount_cents) : null,
      ...totals
    };
  }

  // Gera a cobranca da planilha PHT (CT-e): mesma empresa, cliente e periodo da
  // cobranca de origem, ja emitida, com um acrescimo de sacas x valor por saca.
  // Fica em "em aberto" para dar baixa quando pagarem. Chamar de novo devolve a
  // mesma cobranca.
  createCteSheetReceivableCharge(sourceChargeId: string): ClientChargeDetail {
    const source = this.getClientCharge(sourceChargeId).charge;
    if (["DRAFT", "PENDING_REVIEW"].includes(source.status)) throw new Error("Emita a cobranca antes de gerar a cobranca PHT.");
    if (["CANCELLED", "REPLACED"].includes(source.status)) throw new Error("Cobranca cancelada ou substituida nao gera cobranca PHT.");
    let receivableId = "";
    this.db.transaction(() => { receivableId = this.createCteSheetReceivableChargeInTransaction(sourceChargeId); })();
    return this.getClientCharge(receivableId);
  }

  private createCteSheetReceivableChargeInTransaction(sourceChargeId: string): string {
    const sheet = this.activeCteSheetForCharge(sourceChargeId);
    if (!sheet) throw new Error(CTE_SHEET_EMPTY_MESSAGE);
    if (sheet.receivable_charge_id) {
      const existing = this.db.prepare("SELECT id FROM client_charges WHERE id = ? AND status NOT IN ('CANCELLED', 'REPLACED')").get(String(sheet.receivable_charge_id)) as { id: string } | undefined;
      if (existing) return existing.id;
    }
    const source = this.getClientCharge(sourceChargeId, false).charge;
    const { sacks, unitValueCents, amountCents } = this.cteSheetTotals(sheet);
    if (amountCents <= 0) throw new Error("A planilha PHT nao tem valor a cobrar.");
    const id = randomUUID();
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const sacksLabel = sacks.replace(".", ",");
    const period = chargePeriodLabel(source);
    this.db.prepare(`INSERT INTO client_charges (
      id, organization_id, own_legal_entity_id, client_partner_id, billing_profile_id, charge_number, periodicity,
      period_start, period_end, due_date, issue_date, issued_at, status, notes, internal_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)`)
      .run(id, source.organizationId, source.ownLegalEntityId, source.clientPartnerId, source.periodicity, source.periodStart, source.periodEnd, source.dueDate, today, now,
        CTE_RECEIVABLE_CHARGE_NOTE, `Planilha PHT (CT-e) da cobranca ${period}.`, now, now);
    this.db.prepare("INSERT INTO client_charge_adjustments (id, client_charge_id, ledger_entry_id, adjustment_type, effect, description, reason, amount_cents, sort_order, created_at, updated_at) VALUES (?, ?, NULL, 'SURCHARGE', 'INCREASE_RECEIVABLE', ?, ?, ?, 0, ?, ?)")
      .run(randomUUID(), id, `PHT - CT-e (${sacksLabel} sacas x ${formatCurrencyFromCents(unitValueCents)})`, `Planilha PHT da cobranca ${period}.`, amountCents, now, now);
    this.db.prepare("INSERT INTO client_ledger_entries (id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, entry_type, effect, amount_cents, entry_date, description, status, available_amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'SERVICE_CHARGE', 'INCREASE_RECEIVABLE', ?, ?, ?, 'CONFIRMED', NULL, ?, ?)")
      .run(randomUUID(), source.organizationId, source.ownLegalEntityId, source.clientPartnerId, id, amountCents, today, `Cobranca PHT (CT-e) ${period}`, now, now);
    this.recordChargeStatus(id, null, "ISSUED", "Cobranca PHT (CT-e) gerada da planilha");
    this.db.prepare("UPDATE cte_sheets SET receivable_charge_id = ?, updated_at = ? WHERE id = ?").run(id, now, String(sheet.id));
    this.recalculateClientCharge(id);
    return id;
  }

  // Cancelar ou excluir a cobranca de origem leva junto a cobranca PHT dela,
  // se ainda nao recebeu nada.
  private assertCteReceivableUnpaid(sourceChargeId: string): string | null {
    const row = this.db.prepare("SELECT receivable_charge_id FROM cte_sheets WHERE client_charge_id = ? AND receivable_charge_id IS NOT NULL AND status = 'ACTIVE'").get(sourceChargeId) as { receivable_charge_id: string } | undefined;
    if (!row) return null;
    const receivable = this.db.prepare("SELECT id, status, paid_amount_cents FROM client_charges WHERE id = ?").get(row.receivable_charge_id) as { id: string; status: string; paid_amount_cents: number } | undefined;
    if (!receivable || ["CANCELLED", "REPLACED"].includes(receivable.status)) return null;
    if (Number(receivable.paid_amount_cents) > 0) throw new Error("A cobranca PHT (CT-e) desta cobranca ja tem pagamento. Estorne o pagamento da PHT antes.");
    return receivable.id;
  }

  // Versao para o parceiro (ex.: Neto): mesma cobranca, sem as notas e ajustes
  // desmarcados e com o preco por saca dele (interno/externo). Nada e' gravado:
  // a cobranca original continua igual; so' devolve o arquivo.
  // PHT: notas do CT-e da cobranca em PDF ou planilha, no mesmo padrao das cobrancas.
  async buildChargeCteDocument(chargeId: string, format: "pdf" | "xlsx"): Promise<{ bytes: Uint8Array; detail: ClientChargeDetail }> {
    const detail = this.getClientCharge(chargeId);
    const sheet = this.cteSheetForChargeOrReceivable(chargeId);
    if (!sheet) throw new Error(CTE_SHEET_EMPTY_MESSAGE);
    const notes = this.db.prepare("SELECT * FROM cte_sheet_notes WHERE cte_sheet_id = ?").all(String(sheet.id)) as DbRecord[];
    const cteData: ChargeCteData = {
      unitValueCents: Number(sheet.unit_value_cents),
      rows: groupCteNotes(notes.map((note) => ({
        date: String(note.operation_date).slice(0, 10),
        company: String(note.company ?? ""),
        sacks: String(note.sacks_decimal),
        destination: String(note.destination ?? ""),
        nf: String(note.fiscal_document_number ?? "")
      })))
    };
    const organization = this.getOrganization(detail.charge.organizationId);
    const ownLegalEntity = this.getLegalEntity(detail.charge.ownLegalEntityId);
    const client = this.getBusinessPartner(detail.charge.clientPartnerId);
    const clientLegalEntity = this.listPartnerLegalEntities(client.id).find((entity) => entity.isPrimary && entity.isActive) ?? this.listPartnerLegalEntities(client.id).find((entity) => entity.isActive) ?? null;
    const documentsInput = { directories: this.directories!, organization, ownLegalEntity, client, clientLegalEntity, detail, relatedOpenChargeDetails: [], relatedPaidChargeDetails: [] };
    const bytes = format === "pdf" ? await buildChargeCtePdf(documentsInput, cteData) : new Uint8Array(await buildChargeCteWorkbook(documentsInput, cteData));
    return { bytes, detail };
  }

  async buildChargePartnerVersion(input: { chargeId: string; excludedOperationIds: string[]; excludedAdjustmentIds: string[]; internalRateCents: number | null; externalRateCents: number | null; companyRates?: Array<{ company: string; rateCents: number }>; clientName?: string | null; format: "pdf" | "xlsx" }): Promise<{ bytes: Uint8Array; detail: ClientChargeDetail; clientName: string }> {
    const original = this.getClientCharge(input.chargeId);
    // Preco especifico por empresa (ex.: GAP COFFEE a R$ 3) vale antes do interno/externo.
    const companyKey = (value: string | null | undefined) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
    const companyRates = new Map((input.companyRates ?? []).map((item) => [companyKey(item.company), item.rateCents]));
    const excludedOperations = new Set(input.excludedOperationIds);
    const excludedAdjustments = new Set(input.excludedAdjustmentIds);
    const operations = original.operations.filter((operation) => !excludedOperations.has(operation.id)).map((operation) => {
      const packaging = Number(operation.quantitySacksDecimalSnapshot ?? 0) === 0 && operation.serviceAmountCentsSnapshot > 0 && operation.serviceRateCentsSnapshot > 0;
      const rate = packaging ? null : companyRates.get(companyKey(operation.destinationNameSnapshot)) ?? (operation.operationScopeSnapshot === "INTERNAL" ? input.internalRateCents : input.externalRateCents);
      if (rate === null || rate === undefined) return { ...operation };
      return { ...operation, serviceRateCentsSnapshot: rate, serviceAmountCentsSnapshot: multiplyDecimalByCents(operation.quantitySacksDecimalSnapshot, rate) };
    });
    if (!operations.length) throw new Error("Deixe pelo menos uma nota na versão do parceiro.");
    const adjustments = original.adjustments.filter((adjustment) => !excludedAdjustments.has(adjustment.id));
    const subtotal = operations.reduce((sum, operation) => sum + operation.serviceAmountCentsSnapshot, 0);
    const additions = adjustments.filter((adjustment) => adjustment.effect === "INCREASE_RECEIVABLE").reduce((sum, adjustment) => sum + adjustment.amountCents, 0);
    const deductions = adjustments.filter((adjustment) => adjustment.effect !== "INCREASE_RECEIVABLE").reduce((sum, adjustment) => sum + adjustment.amountCents, 0);
    const finalAmount = subtotal + additions - deductions;
    const detail: ClientChargeDetail = {
      ...original,
      charge: { ...original.charge, subtotalServicesCents: subtotal, additionsCents: additions, deductionsCents: deductions, finalAmountCents: finalAmount, paidAmountCents: 0, openAmountCents: Math.max(0, finalAmount) },
      operations, adjustments, payments: [], creditAllocations: []
    };
    const organization = this.getOrganization(detail.charge.organizationId);
    const ownLegalEntity = this.getLegalEntity(detail.charge.ownLegalEntityId);
    const registeredClient = this.getBusinessPartner(detail.charge.clientPartnerId);
    // Nome do cliente so' no arquivo gerado (pedido do Gabriel, 07/12/2026): o
    // cadastro e a cobranca original continuam com o nome de sempre.
    const clientName = input.clientName?.trim() || registeredClient.displayName;
    const client = { ...registeredClient, displayName: clientName };
    const clientLegalEntity = this.listPartnerLegalEntities(client.id).find((entity) => entity.isPrimary && entity.isActive) ?? this.listPartnerLegalEntities(client.id).find((entity) => entity.isActive) ?? null;
    const documentsInput = { directories: this.directories!, organization, ownLegalEntity, client, clientLegalEntity, detail, relatedOpenChargeDetails: [], relatedPaidChargeDetails: [] };
    const bytes = input.format === "pdf" ? await buildChargePdf(documentsInput) : new Uint8Array(await buildChargeWorkbook(documentsInput));
    return { bytes, detail, clientName };
  }

  async regenerateChargeDocuments(id: string): Promise<ClientChargeDetail> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const detail = this.getClientCharge(id);
    const organization = this.getOrganization(detail.charge.organizationId);
    const ownLegalEntity = this.getLegalEntity(detail.charge.ownLegalEntityId);
    const client = this.getBusinessPartner(detail.charge.clientPartnerId);
    const clientLegalEntity = this.listPartnerLegalEntities(client.id).find((entity) => entity.isPrimary && entity.isActive) ?? this.listPartnerLegalEntities(client.id).find((entity) => entity.isActive) ?? null;
    const relatedOpenChargeDetails = this.listRelatedOpenChargeDetailsForDocuments(detail);
    const relatedPaidChargeDetails = this.listRelatedPaidChargeDetailsForDocuments(detail);
    const result = await generateChargeDocuments({ directories: this.directories, organization, ownLegalEntity, client, clientLegalEntity, detail, relatedOpenChargeDetails, relatedPaidChargeDetails });
    const version = detail.documents.length + 1;
    const now = new Date().toISOString();
    const documentVersionId = randomUUID();
    this.db.prepare("INSERT INTO charge_document_versions (id, client_charge_id, version, pdf_file_path, pdf_file_hash, excel_file_path, excel_file_hash, image_file_path, image_file_hash, pdf_storage_object_path, excel_storage_object_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)")
      .run(documentVersionId, id, version, result.pdfFilePath, result.pdfFileHash, result.excelFilePath, result.excelFileHash, result.imageFilePath, result.imageFileHash, now);
    this.db.prepare("UPDATE client_charges SET pdf_file_path = ?, pdf_file_hash = ?, excel_file_path = ?, image_file_path = ?, updated_at = ? WHERE id = ?").run(result.pdfFilePath, result.pdfFileHash, result.excelFilePath, result.imageFilePath, now, id);
    return this.getClientCharge(id);
  }

  // So entram cobrancas com o periodo DENTRO do periodo desta. Antes bastava encostar:
  // a cobranca paga da semana anterior (15/11 a 21/11) dividia o dia 21 com a desta
  // semana (21/11 a 27/11) e as notas dela apareciam no PDF (Valani, 27/11/2026).
  private listRelatedOpenChargeDetailsForDocuments(detail: ClientChargeDetail): ClientChargeDetail[] {
    const charge = detail.charge;
    const rows = this.db.prepare(`
      SELECT id
      FROM client_charges
      WHERE id != ?
        AND client_partner_id = ?
        AND status NOT IN ('PAID', 'CANCELLED', 'REPLACED')
        AND open_amount_cents > 0
        AND period_start >= ?
        AND period_end <= ?
        AND COALESCE(notes, '') <> '${CTE_RECEIVABLE_CHARGE_NOTE}'
      ORDER BY period_start, charge_number, created_at
    `).all(charge.id, charge.clientPartnerId, charge.periodStart, charge.periodEnd) as DbRecord[];
    return rows.map((row) => this.getClientCharge(String(row.id)));
  }

  private listRelatedPaidChargeDetailsForDocuments(detail: ClientChargeDetail): ClientChargeDetail[] {
    const charge = detail.charge;
    const rows = this.db.prepare(`
      SELECT id
      FROM client_charges
      WHERE id != ?
        AND client_partner_id = ?
        AND status = 'PAID'
        AND paid_amount_cents >= final_amount_cents
        AND period_start >= ?
        AND period_end <= ?
        AND COALESCE(notes, '') <> '${CTE_RECEIVABLE_CHARGE_NOTE}'
      ORDER BY period_start, charge_number, created_at
    `).all(charge.id, charge.clientPartnerId, charge.periodStart, charge.periodEnd) as DbRecord[];
    return rows.map((row) => this.getClientCharge(String(row.id)));
  }

  getChargeDocumentPath(chargeId: string, kind: "pdf" | "excel" | "image"): string {
    const charge = this.getClientCharge(chargeId).charge;
    const path = kind === "pdf" ? charge.pdfFilePath : kind === "excel" ? charge.excelFilePath : charge.imageFilePath;
    if (!path) throw new Error("Documento ainda nao foi gerado para esta cobranca.");
    return path;
  }

  createClientPayment(input: unknown): ClientPayment {
    const data = clientPaymentInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO client_payments (id, organization_id, own_legal_entity_id, client_partner_id, payment_date, amount_cents, payment_method, bank_account_description, transaction_reference, notes, attachment_path, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)")
      .run(id, data.organizationId, data.ownLegalEntityId, data.clientPartnerId, data.paymentDate, data.amountCents, data.paymentMethod, data.bankAccountDescription, data.transactionReference, data.notes, data.attachmentPath, now, now);
    return this.getClientPayment(id);
  }

  allocatePayment(input: unknown): ClientChargeDetail {
    const data = paymentAllocationInputSchema.parse(input);
    const payment = this.getClientPayment(data.clientPaymentId);
    const charge = this.getClientCharge(data.clientChargeId).charge;
    this.assertSamePaymentScope(charge, payment);
    const allocated = this.sumPaymentAllocated(payment.id);
    if (payment.amountCents - allocated < data.amountCents) throw new Error("Pagamento sem saldo disponivel.");
    if (charge.openAmountCents < data.amountCents) throw new Error("Valor maior que saldo aberto.");
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      this.db.prepare("INSERT INTO client_payment_allocations (id, client_payment_id, client_charge_id, amount_cents, allocated_at) VALUES (?, ?, ?, ?, ?)").run(randomUUID(), payment.id, charge.id, data.amountCents, now);
      this.db.prepare("INSERT INTO client_ledger_entries (id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, entry_type, effect, amount_cents, entry_date, description, reference_number, status, available_amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'PAYMENT_RECEIVED', 'REDUCE_RECEIVABLE', ?, ?, ?, ?, 'CONFIRMED', NULL, ?, ?)")
        .run(randomUUID(), payment.organizationId, payment.ownLegalEntityId, payment.clientPartnerId, charge.id, data.amountCents, payment.paymentDate, `Pagamento recebido`, payment.transactionReference, now, now);
      this.recalculateClientCharge(charge.id);
    });
    trx();
    return this.getClientCharge(charge.id);
  }

  cancelClientPayment(id: string, reason: string): ClientPayment {
    const trimmedReason = reason.trim();
    if (!trimmedReason) throw new Error("Motivo obrigatorio.");
    const payment = this.getClientPayment(id);
    if (payment.status === "CANCELLED") throw new Error("Este pagamento ja foi estornado.");
    const allocations = this.db.prepare("SELECT * FROM client_payment_allocations WHERE client_payment_id = ? AND cancelled_at IS NULL").all(id) as DbRecord[];
    if (!allocations.length) throw new Error("Este pagamento nao possui baixa ativa para estornar.");
    const now = new Date().toISOString();
    const entryDate = now.slice(0, 10);
    const chargeIds = [...new Set(allocations.map((allocation) => String(allocation.client_charge_id)))];
    const run = this.db.transaction(() => {
      this.db.prepare("UPDATE client_payments SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?")
        .run(now, trimmedReason, now, id);
      this.db.prepare("UPDATE client_payment_allocations SET cancelled_at = ?, cancellation_reason = ? WHERE client_payment_id = ? AND cancelled_at IS NULL")
        .run(now, trimmedReason, id);
      for (const allocation of allocations) {
        this.db.prepare(`INSERT INTO client_ledger_entries (
          id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id,
          entry_type, effect, amount_cents, entry_date, description, reference_number,
          notes, attachment_path, status, available_amount_cents, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'REVERSAL', 'INCREASE_RECEIVABLE', ?, ?, ?, ?, ?, NULL, 'CONFIRMED', NULL, ?, ?)`)
          .run(
            randomUUID(), payment.organizationId, payment.ownLegalEntityId, payment.clientPartnerId,
            String(allocation.client_charge_id), Number(allocation.amount_cents), entryDate,
            "Estorno de pagamento recebido", payment.transactionReference,
            `Pagamento estornado: ${trimmedReason}`, now, now
          );
      }
      chargeIds.forEach((chargeId) => this.recalculateClientCharge(chargeId));
    });
    run();
    return this.getClientPayment(id);
  }

  async generateClientPaymentReceipt(id: string): Promise<ClientPayment> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const payment = this.getOrRepairClientPayment(id);
    const allocationRows = this.db.prepare("SELECT * FROM client_payment_allocations WHERE client_payment_id = ? AND cancelled_at IS NULL ORDER BY allocated_at").all(id) as DbRecord[];
    if (!allocationRows.length) throw new Error("O pagamento ainda nao foi vinculado a nenhuma cobranca.");
    const allocations = allocationRows.map((row) => ({ amountCents: Number(row.amount_cents), charge: this.getClientCharge(String(row.client_charge_id)) }));
    const result = await generatePaymentReceiptDocuments({
      directories: this.directories,
      organization: this.getOrganization(payment.organizationId),
      ownLegalEntity: this.getLegalEntity(payment.ownLegalEntityId),
      client: this.getBusinessPartner(payment.clientPartnerId),
      payment,
      allocations
    });
    this.db.prepare("UPDATE client_payments SET receipt_pdf_file_path = ?, receipt_image_file_path = ?, updated_at = ? WHERE id = ?")
      .run(result.pdfFilePath, result.imageFilePath, new Date().toISOString(), id);
    return this.getClientPayment(id);
  }

  private getOrRepairClientPayment(id: string): ClientPayment {
    const existing = this.db.prepare("SELECT * FROM client_payments WHERE id = ?").get(id) as DbRecord | undefined;
    if (existing) return mapClientPayment(existing);

    // Bases sincronizadas por versoes antigas podem conter a alocacao e o
    // lancamento financeiro, mas nao a linha-pai do pagamento. A cobranca
    // continua quitada, porem o recibo nao pode ser refeito. Reconstroi apenas
    // os dados comprovados pelas alocacoes existentes, sem criar nova baixa.
    const allocations = this.db.prepare(`
      SELECT a.amount_cents, a.allocated_at,
             c.organization_id, c.own_legal_entity_id, c.client_partner_id, c.id AS client_charge_id
      FROM client_payment_allocations a
      JOIN client_charges c ON c.id = a.client_charge_id
      WHERE a.client_payment_id = ? AND a.cancelled_at IS NULL
      ORDER BY a.allocated_at, a.id
    `).all(id) as Array<{
      amount_cents: number;
      allocated_at: string;
      organization_id: string;
      own_legal_entity_id: string;
      client_partner_id: string;
      client_charge_id: string;
    }>;
    if (!allocations.length) throw new Error("Pagamento nao encontrado.");

    const first = allocations[0];
    if (allocations.some((item) => item.organization_id !== first.organization_id
      || item.own_legal_entity_id !== first.own_legal_entity_id
      || item.client_partner_id !== first.client_partner_id)) {
      throw new Error("As alocacoes do pagamento recuperado pertencem a escopos diferentes.");
    }

    const chargeIds = [...new Set(allocations.map((item) => item.client_charge_id))];
    const ledgerEvidence = chargeIds.flatMap((chargeId) => {
      const rows = this.db.prepare(`
        SELECT entry_date, reference_number
        FROM client_ledger_entries
        WHERE client_charge_id = ? AND entry_type = 'PAYMENT_RECEIVED'
          AND status = 'CONFIRMED'
        ORDER BY created_at
      `).all(chargeId) as Array<{ entry_date: string; reference_number: string | null }>;
      return rows;
    });
    const references = ledgerEvidence.map((row) => row.reference_number?.trim() ?? "").filter(Boolean);
    const amountCents = allocations.reduce((total, item) => total + Number(item.amount_cents), 0);
    const createdAt = first.allocated_at;
    const paymentDate = ledgerEvidence.map((row) => row.entry_date).sort()[0] ?? createdAt.slice(0, 10);
    const transactionReference = [...new Set(references)].join(", ") || null;
    this.db.prepare(`
      INSERT OR IGNORE INTO client_payments (
        id, organization_id, own_legal_entity_id, client_partner_id, payment_date,
        amount_cents, payment_method, bank_account_description, transaction_reference,
        notes, attachment_path, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'OTHER', NULL, ?, ?, NULL, 'CONFIRMED', ?, ?)
    `).run(
      id, first.organization_id, first.own_legal_entity_id, first.client_partner_id,
      paymentDate, amountCents, transactionReference,
      "Pagamento recuperado automaticamente a partir da alocacao da cobranca.",
      createdAt, new Date().toISOString()
    );
    return this.getClientPayment(id);
  }

  getClientPaymentReceiptPath(id: string, kind: "pdf" | "image"): string {
    const payment = this.getClientPayment(id);
    const filePath = kind === "pdf" ? payment.receiptPdfFilePath : payment.receiptImageFilePath;
    if (!filePath) throw new Error("Recibo ainda nao foi gerado.");
    return filePath;
  }

  getClientPaymentForReport(id: string): ClientPayment {
    return this.getOrRepairClientPayment(id);
  }

  // Exclusao definitiva (nao so' cancelamento): apaga a cobranca e o historico
  // dela de vez, igual ja funciona pra confirmacoes de negocio (ver
  // deleteDealConfirmation). Cobranca com pagamento registrado nao pode ser
  // excluida por aqui -- so' cancelClientCharge, que preserva o rastro.
  deleteClientCharge(id: string): void {
    const detail = this.getClientCharge(id);
    // Cobranca de valor zero fica "PAID" sozinha, sem pagamento nenhum: essa pode ser excluida.
    const hasPayments = detail.charge.paidAmountCents > 0 || detail.payments.some((allocation) => !allocation.cancelledAt && allocation.amountCents > 0);
    if (hasPayments) throw new Error("Cobranca com pagamento registrado nao pode ser excluida.");
    this.assertCarryoverCreditUnused(id);
    const cteReceivableId = this.assertCteReceivableUnpaid(id);
    const documentPaths = detail.documents.flatMap((document) => [document.pdfFilePath, document.excelFilePath, document.imageFilePath]).filter((path): path is string => Boolean(path));
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      if (cteReceivableId) this.deleteClientCharge(cteReceivableId);
      // Excluir a cobranca PHT libera a planilha para gerar outra.
      this.db.prepare("UPDATE cte_sheets SET receivable_charge_id = NULL, updated_at = ? WHERE receivable_charge_id = ?").run(now, id);
      this.db.prepare("UPDATE operations SET billing_status = 'UNBILLED', client_charge_id = NULL, updated_at = ? WHERE client_charge_id = ?").run(now, id);
      detail.creditAllocations.forEach((allocation) => this.db.prepare("UPDATE client_ledger_entries SET available_amount_cents = available_amount_cents + ?, updated_at = ? WHERE id = ?").run(allocation.amountCents, now, allocation.ledgerEntryId));
      this.db.prepare("UPDATE client_charges SET replaced_by_charge_id = NULL, updated_at = ? WHERE replaced_by_charge_id = ?").run(now, id);
      [
        "client_payment_allocations",
        "client_credit_allocations",
        "client_charge_adjustments",
        "charge_status_history",
        "charge_document_versions",
        "client_charge_operations",
        // SERVICE_CHARGE lancado na conta-corrente quando a cobranca foi emitida
        // (ver issueClientCharge) -- se ficasse orfao aqui, inflava o "total dos
        // servicos" do cliente com um valor que nao corresponde a cobranca nenhuma.
        "client_ledger_entries"
      ].forEach((tableName) => {
        this.db.prepare(`DELETE FROM ${tableName} WHERE client_charge_id = ?`).run(id);
      });
      this.db.prepare("UPDATE cte_sheets SET status = 'CANCELED', updated_at = ? WHERE client_charge_id = ?").run(new Date().toISOString(), id);
      this.db.prepare("DELETE FROM client_charges WHERE id = ?").run(id);
    });
    trx();
    documentPaths.forEach((filePath) => {
      try {
        if (existsSync(filePath)) unlinkSync(filePath);
      } catch {
        // A remocao do registro e mais importante; sobras de arquivo nao travam a exclusao.
      }
    });
  }

  cancelClientCharge(id: string, reason: string): ClientChargeDetail {
    if (!reason.trim()) throw new Error("Motivo obrigatorio.");
    const detail = this.getClientCharge(id);
    if (detail.charge.paidAmountCents > 0 || (detail.charge.status === "PAID" && detail.charge.finalAmountCents > 0)) throw new Error("Cobranca com pagamento nao pode ser cancelada diretamente.");
    this.assertCarryoverCreditUnused(id);
    const cteReceivableId = this.assertCteReceivableUnpaid(id);
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      if (cteReceivableId) this.cancelClientCharge(cteReceivableId, reason);
      // Cancelar a cobranca PHT libera a planilha para gerar outra.
      this.db.prepare("UPDATE cte_sheets SET receivable_charge_id = NULL, updated_at = ? WHERE receivable_charge_id = ?").run(now, id);
      this.db.prepare("UPDATE cte_sheets SET status = 'CANCELED', updated_at = ? WHERE client_charge_id = ?").run(now, id);
      this.db.prepare("UPDATE client_charges SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
      this.db.prepare("UPDATE operations SET billing_status = 'UNBILLED', client_charge_id = NULL, updated_at = ? WHERE client_charge_id = ?").run(now, id);
      this.db.prepare("UPDATE client_charge_operations SET released_at = ? WHERE client_charge_id = ? AND released_at IS NULL").run(now, id);
      this.db.prepare("UPDATE client_credit_allocations SET cancelled_at = ?, cancellation_reason = ? WHERE client_charge_id = ? AND cancelled_at IS NULL").run(now, reason, id);
      detail.creditAllocations.forEach((allocation) => this.db.prepare("UPDATE client_ledger_entries SET available_amount_cents = available_amount_cents + ?, updated_at = ? WHERE id = ?").run(allocation.amountCents, now, allocation.ledgerEntryId));
      this.recordChargeStatus(id, detail.charge.status, "CANCELLED", reason);
      this.db.prepare("UPDATE client_ledger_entries SET status = 'CANCELLED', available_amount_cents = 0, cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE client_charge_id = ? AND entry_type = 'CREDIT' AND reference_number = 'SALDO-COBRANCA' AND status <> 'CANCELLED'")
        .run(now, reason, now, id);
    });
    trx();
    return this.getClientCharge(id);
  }

  private assertCarryoverCreditUnused(chargeId: string): void {
    const used = this.db.prepare("SELECT 1 FROM client_ledger_entries WHERE client_charge_id = ? AND entry_type = 'CREDIT' AND reference_number = 'SALDO-COBRANCA' AND status <> 'CANCELLED' AND COALESCE(available_amount_cents, 0) < amount_cents LIMIT 1").get(chargeId);
    if (used) throw new Error("O saldo a favor desta cobranca ja foi descontado em outra cobranca. Exclua ou ajuste aquela cobranca primeiro.");
  }

  listClientCharges(filters: { organizationId?: string; clientPartnerId?: string; status?: string; readOnly?: boolean } = {}): ClientCharge[] {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filters.organizationId) { this.assertOrganizationWritable(filters.organizationId); clauses.push("organization_id = ?"); params.push(filters.organizationId); }
    if (filters.clientPartnerId) { clauses.push("client_partner_id = ?"); params.push(filters.clientPartnerId); }
    if (filters.status && filters.status !== "all") { clauses.push("status = ?"); params.push(filters.status); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    return (this.db.prepare(`SELECT * FROM client_charges ${where} ORDER BY created_at DESC`).all(...params) as DbRecord[]).map((row) => this.refreshChargeComputedStatus(mapClientCharge(row), !filters.readOnly));
  }

  getClientCharge(id: string, refreshStatus = true): ClientChargeDetail {
    const row = this.db.prepare("SELECT * FROM client_charges WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Cobranca nao encontrada.");
    const charge = refreshStatus ? this.refreshChargeComputedStatus(mapClientCharge(row)) : mapClientCharge(row);
    this.assertOrganizationWritable(charge.organizationId);
    const operations = (this.db.prepare(`SELECT * FROM client_charge_operations
      WHERE client_charge_id = ? AND released_at IS NULL
      ORDER BY operation_date_snapshot,
        CAST(fiscal_document_number_snapshot AS INTEGER),
        fiscal_document_number_snapshot,
        created_at`).all(id) as DbRecord[]).map((operationRow) => {
      const operation = mapClientChargeOperation(operationRow);
      try {
        const sourceOperation = this.getOperation(operation.operationId);
        const document = this.getFiscalDocument(sourceOperation.fiscalDocumentId).document;
        const ownLegalEntity = this.getLegalEntity(sourceOperation.ownLegalEntityId);
        operation.operationDateSnapshot = document.issueDate;
        const mustRefreshDestination = document.secondaryResponsiblePartnerId
          || this.isSaleIssuedByThirdPartyToOwn(document, sourceOperation, ownLegalEntity)
          || !operation.destinationNameSnapshot
          || operation.destinationNameSnapshot === operation.ownLegalEntityNameSnapshot;
        if (mustRefreshDestination) {
          const companyName = this.fiscalDocumentChargeDestinationName(document, sourceOperation, ownLegalEntity);
          if (companyName) operation.destinationNameSnapshot = companyName;
        }
        const issuerName = this.fiscalSnapshotPartyName(document, "issuer");
        if (issuerName) operation.issuerNameSnapshot = issuerName;
        operation.issuerShortLabel = this.chargeIssuerShortLabel(document, ownLegalEntity, issuerName);
      } catch {
        // Keep the persisted snapshot when the source note is no longer available.
        operation.issuerShortLabel = chargeIssuerLabelFromNames(operation.issuerNameSnapshot, operation.ownLegalEntityNameSnapshot);
        try {
          if (operation.ownLegalEntityIdSnapshot && (!operation.issuerNameSnapshot || isOwnBrandName(operation.issuerNameSnapshot))) {
            operation.issuerShortLabel = ownEntityShortLabel(this.getLegalEntity(operation.ownLegalEntityIdSnapshot));
          }
        } catch { /* fica o rotulo pelo nome */ }
      }
      return operation;
    });
    return {
      charge,
      operations,
      canceledInvoices: this.db.prepare(`SELECT f.id AS documentId, f.document_number AS documentNumber, SUM(c.service_amount_cents_snapshot) AS amountCents
        FROM client_charge_operations c JOIN operations o ON o.id = c.operation_id JOIN fiscal_documents f ON f.id = o.fiscal_document_id
        WHERE c.client_charge_id = ? AND c.released_at IS NULL AND f.status = 'CANCELED' GROUP BY f.id`).all(id) as Array<{ documentId: string; documentNumber: string; amountCents: number }>,
      adjustments: (this.db.prepare(`
        SELECT a.*, l.entry_date AS ledger_entry_date
        FROM client_charge_adjustments a
        LEFT JOIN client_ledger_entries l ON l.id = a.ledger_entry_id
        WHERE a.client_charge_id = ?
        ORDER BY a.sort_order, a.created_at
      `).all(id) as DbRecord[]).map(mapClientChargeAdjustment),
      creditAllocations: (this.db.prepare("SELECT * FROM client_credit_allocations WHERE client_charge_id = ? AND cancelled_at IS NULL").all(id) as DbRecord[]).map(mapClientCreditAllocation),
      // Data do recebimento junto (o PDF mostra "pago em" nas notas ja pagas).
      payments: (this.db.prepare(`SELECT a.*, p.payment_date AS payment_date FROM client_payment_allocations a
        LEFT JOIN client_payments p ON p.id = a.client_payment_id
        WHERE a.client_charge_id = ? AND a.cancelled_at IS NULL`).all(id) as DbRecord[]).map((row) => ({ ...mapClientPaymentAllocation(row), paymentDate: row.payment_date ? String(row.payment_date) : null })),
      documents: (this.db.prepare("SELECT * FROM charge_document_versions WHERE client_charge_id = ? ORDER BY version").all(id) as DbRecord[]).map(mapChargeDocumentVersion),
      cteSheet: this.chargeCteSheetInfo(id)
    };
  }

  listLedgerEntries(filters: { organizationId: string; ownLegalEntityId?: string; clientPartnerId?: string; periodStart?: string | null; periodEnd?: string | null }): ClientLedgerEntry[] {
    this.assertOrganizationWritable(filters.organizationId);
    const clauses = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) { clauses.push("own_legal_entity_id = ?"); params.push(filters.ownLegalEntityId); }
    if (filters.clientPartnerId) { clauses.push("client_partner_id = ?"); params.push(filters.clientPartnerId); }
    if (filters.periodStart) { clauses.push("entry_date >= ?"); params.push(filters.periodStart); }
    if (filters.periodEnd) { clauses.push("entry_date <= ?"); params.push(filters.periodEnd); }
    return (this.db.prepare(`SELECT * FROM client_ledger_entries WHERE ${clauses.join(" AND ")} ORDER BY entry_date DESC, created_at DESC`).all(...params) as DbRecord[]).map(mapClientLedgerEntry).map((entry) => {
      if (entry.entryType !== "SERVICE_CHARGE" || !entry.clientChargeId) return entry;
      const charge = this.db.prepare("SELECT period_start, period_end FROM client_charges WHERE id = ?").get(entry.clientChargeId) as { period_start: string; period_end: string } | undefined;
      return charge ? { ...entry, description: `Cobranca ${chargePeriodLabel({ periodStart: charge.period_start, periodEnd: charge.period_end })}` } : entry;
    });
  }

  getBillingSummary(input: string | { organizationId: string; ownLegalEntityId?: string | null; includeAllCompanies?: boolean; periodStart?: string | null; periodEnd?: string | null }): BillingSummary {
    const organizationId = typeof input === "string" ? input : input.organizationId;
    const ownLegalEntityId = typeof input === "string" ? undefined : input.ownLegalEntityId ?? undefined;
    const includeAllCompanies = typeof input !== "string" && Boolean(input.includeAllCompanies);
    const periodStart = typeof input === "string" ? null : input.periodStart;
    const periodEnd = typeof input === "string" ? null : input.periodEnd;
    this.assertOrganizationWritable(organizationId);
    // O resumo "todas as empresas" e' consultado por um timer de 15s no
    // Dashboard (ver AppStatePages.tsx). Recalcular tarifa de toda operacao
    // nao cobrada de cada organizacao a cada 15s trava o processo principal
    // (sincrono) enquanto o usuario fica na tela -- esse backfill ja roda
    // nos pontos que de fato mudam regra/preco (salvar regra de tarifa,
    // reprecificar cobranca), nao precisa (e nao deve) rodar so' pra leitura.
    if (!includeAllCompanies) this.refreshOperationServiceRates({ organizationId, ownLegalEntityId });
    // "Todas as empresas" = as do mesmo grupo (Villa e Grao, ou so a Prime).
    const groupIds = this.organizationIdsInGroupOf(organizationId);
    const groupIn = `organization_id IN (${groupIds.map(() => "?").join(", ")})`;
    const chargeWhere = includeAllCompanies ? `${groupIn} AND status != 'CANCELLED'` : `organization_id = ? ${ownLegalEntityId ? "AND own_legal_entity_id = ?" : ""} AND status != 'CANCELLED'`;
    const chargeParams = includeAllCompanies ? groupIds : ownLegalEntityId ? [organizationId, ownLegalEntityId] : [organizationId];
    const charges = (this.db.prepare(`SELECT * FROM client_charges WHERE ${chargeWhere}`).all(...chargeParams) as DbRecord[]).map(mapClientCharge)
      .filter((charge) => (!periodStart || charge.periodStart >= periodStart) && (!periodEnd || charge.periodStart <= periodEnd));
    const creditWhere = includeAllCompanies ? `${groupIn} AND status = 'CONFIRMED'` : `organization_id = ? ${ownLegalEntityId ? "AND own_legal_entity_id = ?" : ""} AND status = 'CONFIRMED'`;
    const creditParams = includeAllCompanies ? groupIds : ownLegalEntityId ? [organizationId, ownLegalEntityId] : [organizationId];
    const credits = this.db.prepare(`SELECT COALESCE(SUM(available_amount_cents), 0) AS total FROM client_ledger_entries WHERE ${creditWhere}`).get(...creditParams) as { total: number };
    const paymentClauses = ["status = 'CONFIRMED'"];
    const paymentParams: unknown[] = [];
    if (includeAllCompanies) {
      paymentClauses.push(groupIn);
      paymentParams.push(...groupIds);
    } else {
      paymentClauses.push("organization_id = ?");
      paymentParams.push(organizationId);
      if (ownLegalEntityId) {
        paymentClauses.push("own_legal_entity_id = ?");
        paymentParams.push(ownLegalEntityId);
      }
    }
    if (periodStart) {
      paymentClauses.push("payment_date >= ?");
      paymentParams.push(periodStart);
    }
    if (periodEnd) {
      paymentClauses.push("payment_date <= ?");
      paymentParams.push(periodEnd);
    }
    const cashReceived = this.db.prepare(`SELECT COALESCE(SUM(amount_cents), 0) AS total FROM client_payments WHERE ${paymentClauses.join(" AND ")}`)
      .get(...paymentParams) as { total: number };
    const receivedOperationClauses = ["operations.operation_type = 'SALE'", "operations.status IN ('DRAFT', 'CONFIRMED')", "client_charges.status = 'PAID'"];
    const receivedOperationParams: unknown[] = [];
    if (includeAllCompanies) {
      receivedOperationClauses.push(`operations.${groupIn}`);
      receivedOperationParams.push(...groupIds);
    } else {
      receivedOperationClauses.push("operations.organization_id = ?");
      receivedOperationParams.push(organizationId);
      if (ownLegalEntityId) {
        receivedOperationClauses.push("operations.own_legal_entity_id = ?");
        receivedOperationParams.push(ownLegalEntityId);
      }
    }
    if (periodStart) {
      receivedOperationClauses.push("operations.operation_date >= ?");
      receivedOperationParams.push(periodStart);
    }
    if (periodEnd) {
      receivedOperationClauses.push("operations.operation_date <= ?");
      receivedOperationParams.push(periodEnd);
    }
    const receivedForOperationsPeriod = this.db.prepare(`
      SELECT COALESCE(SUM(operations.service_amount_cents), 0) AS total
      FROM operations
      JOIN client_charges ON client_charges.id = operations.client_charge_id
      WHERE ${receivedOperationClauses.join(" AND ")}
    `).get(...receivedOperationParams) as { total: number };
    const unbilledRows = this.withoutCanceledDocuments(this.listOperations({ organizationId: includeAllCompanies ? undefined : organizationId, organizationIds: includeAllCompanies ? groupIds : undefined, ownLegalEntityId: includeAllCompanies ? undefined : ownLegalEntityId, periodStart: periodStart ?? undefined, periodEnd: periodEnd ?? undefined, status: periodStart || periodEnd ? "all" : "CONFIRMED", billingStatus: "UNBILLED" })).filter((item) => item.operationType !== "PURCHASE" && item.status !== "CANCELED");
    const unbilledServiceCents = unbilledRows.reduce((sum, item) => sum + item.serviceAmountCents, 0);
    return {
      issuedCents: charges.reduce((sum, item) => sum + item.finalAmountCents, 0),
      receivedCents: charges.reduce((sum, item) => sum + item.paidAmountCents, 0),
      receivedForOperationsPeriodCents: Number(receivedForOperationsPeriod.total),
      cashReceivedCents: Number(cashReceived.total),
      openCents: charges.reduce((sum, item) => sum + item.openAmountCents, 0) + unbilledServiceCents,
      overdueCents: charges.filter((item) => item.status === "OVERDUE").reduce((sum, item) => sum + item.openAmountCents, 0),
      availableCreditsCents: Number(credits.total),
      unbilledOperations: unbilledRows.length,
      unbilledSacks: unbilledRows.length ? sumDecimalTexts(unbilledRows.map((item) => item.quantitySacks)) : "0",
      billedSacks: "0"
    };
  }

  // Sempre soma todas as empresas do grupo (Villa e Grao & Grao; a Prime fica
  // sozinha): a empresa selecionada define o grupo e o tema da imagem. Conta vendas de notas nao canceladas pela data da
  // operacao, inclusive as ainda em rascunho (o relatorio avisa quantas).
  getPeriodComparison(input: unknown, today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())): PeriodComparisonReport {
    const data = periodComparisonInputSchema.parse(input);
    const salesQuery = this.db.prepare(`SELECT o.fiscal_document_id AS fiscalDocumentId, o.organization_id AS organizationId, o.operation_scope AS scope, o.status,
        o.quantity_sacks_decimal AS quantitySacks, o.service_amount_cents AS amountCents, o.responsible_partner_id AS clientId,
        COALESCE(partner.display_name, 'Sem cliente') AS clientName,
        COALESCE(NULLIF(company.trade_name, ''), company.legal_name, 'Sem empresa') AS companyName
      FROM operations o
      JOIN fiscal_documents document ON document.id = o.fiscal_document_id
      LEFT JOIN business_partners partner ON partner.id = o.responsible_partner_id
      LEFT JOIN legal_entities company ON company.id = o.own_legal_entity_id
      WHERE o.operation_type = 'SALE' AND o.status <> 'CANCELED' AND document.status <> 'CANCELED' AND o.operation_date BETWEEN ? AND ?`);
    // Todas as empresas do grupo da empresa escolhida: Villa e Grao juntas; a Prime sozinha.
    const groupIds = new Set(this.organizationIdsInGroupOf(data.themeOrganizationId));
    const rowsByPeriod = data.periods.map((period) => (salesQuery.all(period.start, period.end) as Array<ComparisonSaleRow & { organizationId: string }>)
      .filter((row) => groupIds.has(row.organizationId)));
    const organizations = (this.db.prepare("SELECT id, display_name AS name FROM organizations WHERE is_active = 1 ORDER BY display_name").all() as Array<{ id: string; name: string }>)
      .filter((row) => groupIds.has(row.id)).map((row) => row.name);
    return buildPeriodComparisonReport(data.periods, rowsByPeriod, `Todas as empresas: ${organizations.join(" e ")}`, today);
  }

  listTransferReconciliations(filters: { organizationId: string; clientPartnerId?: string; status?: string }): TransferReconciliation[] {
    this.assertOrganizationWritable(filters.organizationId);
    const clauses = ["r.organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.clientPartnerId) { clauses.push("r.client_partner_id = ?"); params.push(filters.clientPartnerId); }
    if (filters.status && filters.status !== "ALL") { clauses.push("r.status = ?"); params.push(filters.status); }
    const rows = this.db.prepare(`SELECT r.*, p.display_name AS client_name
      FROM transfer_reconciliations r JOIN business_partners p ON p.id = r.client_partner_id
      WHERE ${clauses.join(" AND ")} ORDER BY r.reference_date DESC, r.created_at DESC`).all(...params) as DbRecord[];
    // Empresas das notas de cada repasse, para a lista mostrar "Villa Coffee
    // Minas Gerais · Emitente: FRANCA..." (costuma ter um repasse por empresa).
    const companyRows = this.db.prepare(`SELECT ri.reconciliation_id, r.counterparty_role, ri.issuer_name_snapshot, ri.recipient_name_snapshot,
        own.trade_name AS own_trade_name, own.legal_name AS own_legal_name
      FROM transfer_reconciliation_invoices ri
      JOIN transfer_reconciliations r ON r.id = ri.reconciliation_id
      LEFT JOIN fiscal_documents f ON f.id = ri.fiscal_document_id
      LEFT JOIN legal_entities own ON own.id = f.own_legal_entity_id
      WHERE r.organization_id = ?
      ORDER BY ri.created_at, ri.id`).all(filters.organizationId) as DbRecord[];
    const companies = new Map<string, { own: Set<string>; party: Set<string> }>();
    for (const row of companyRows) {
      const key = String(row.reconciliation_id);
      const entry = companies.get(key) ?? { own: new Set<string>(), party: new Set<string>() };
      const supplier = String(row.counterparty_role) === "SUPPLIER";
      const ownName = this.stringOrNull(row.own_trade_name) ?? this.stringOrNull(row.own_legal_name) ?? this.stringOrNull(supplier ? row.recipient_name_snapshot : row.issuer_name_snapshot);
      const partyName = this.stringOrNull(supplier ? row.issuer_name_snapshot : row.recipient_name_snapshot);
      if (ownName?.trim()) entry.own.add(ownName.trim());
      if (partyName?.trim()) entry.party.add(partyName.trim());
      companies.set(key, entry);
    }
    return rows.map((row) => {
      const entry = companies.get(String(row.id));
      return { ...this.mapTransferReconciliation(row), ownCompanyNames: entry ? [...entry.own] : [], partyCompanyNames: entry ? [...entry.party] : [] };
    });
  }

  listTransferReconciliationInvoices(input: { organizationId: string; clientPartnerId: string; counterpartyRole?: "CLIENT" | "SUPPLIER"; reconciliationId?: string; partyDocuments?: string[] }): TransferReconciliationAvailableInvoice[] {
    this.assertOrganizationWritable(input.organizationId);
    const counterpartyRole = input.counterpartyRole ?? "CLIENT";
    const operationType = counterpartyRole === "SUPPLIER" ? "PURCHASE" : "SALE";
    const selectedPartner = this.getBusinessPartner(input.clientPartnerId);
    const selectedDocument = selectedPartner.documentNumber?.replace(/\D/g, "") ?? "";
    const selectedName = this.normalizeName(selectedPartner.displayName);
    const matchingPartnerIds = this.listBusinessPartners({ role: counterpartyRole, status: "all" })
      .filter((partner) => {
        const candidateDocument = partner.documentNumber?.replace(/\D/g, "") ?? "";
        const sameName = this.normalizeName(partner.displayName) === selectedName;
        return selectedDocument ? candidateDocument === selectedDocument || (!candidateDocument && sameName) : sameName;
      })
      .map((partner) => partner.id);
    if (!matchingPartnerIds.includes(input.clientPartnerId)) matchingPartnerIds.push(input.clientPartnerId);
    const partnerPlaceholders = matchingPartnerIds.map(() => "?").join(", ");
    const usageRows = this.db.prepare(`
      SELECT ri.reconciliation_id, ri.fiscal_document_id, ri.source_amount_cents,
        rr.status, rr.total_source_cents, rr.total_payments_cents,
        rr.title, rr.reference_date, rr.created_at AS reconciliation_created_at, rr.counterparty_role, bp.display_name AS reconciliation_client_name
      FROM transfer_reconciliation_invoices ri
      JOIN transfer_reconciliations rr ON rr.id = ri.reconciliation_id
      LEFT JOIN business_partners bp ON bp.id = rr.client_partner_id
      WHERE rr.status <> 'CANCELLED'
        ${input.reconciliationId ? "AND rr.id <> ?" : ""}
      ORDER BY ri.reconciliation_id, ri.created_at, ri.id
    `).all(...(input.reconciliationId ? [input.reconciliationId] : [])) as DbRecord[];
    const rowsByReconciliation = new Map<string, DbRecord[]>();
    for (const row of usageRows) {
      const reconciliationId = String(row.reconciliation_id);
      const group = rowsByReconciliation.get(reconciliationId) ?? [];
      group.push(row);
      rowsByReconciliation.set(reconciliationId, group);
    }
    const usedByDocument = new Map<string, number>();
    // Outros repasses (nao cancelados) em que a nota ja esta, para o aviso
    // "Nota ja esta no repasse X do dia Y" na tela.
    const usedInByDocument = new Map<string, TransferReconciliationInvoiceUsage[]>();
    for (const row of usageRows) {
      const documentId = String(row.fiscal_document_id);
      const list = usedInByDocument.get(documentId) ?? [];
      list.push({
        reconciliationId: String(row.reconciliation_id),
        title: this.stringOrNull(row.title),
        clientName: this.stringOrNull(row.reconciliation_client_name),
        counterpartyRole: String(row.counterparty_role) === "SUPPLIER" ? "SUPPLIER" : "CLIENT",
        status: String(row.status) as TransferReconciliationInvoiceUsage["status"],
        referenceDate: this.stringOrNull(row.reference_date),
        createdAt: String(row.reconciliation_created_at ?? ""),
        sourceAmountCents: Number(row.source_amount_cents ?? 0),
        totalSourceCents: Number(row.total_source_cents ?? 0)
      });
      usedInByDocument.set(documentId, list);
    }
    for (const group of rowsByReconciliation.values()) {
      const totalSource = Math.max(0, Number(group[0]?.total_source_cents ?? 0));
      const totalPayments = Math.max(0, Number(group[0]?.total_payments_cents ?? 0));
      const targetUsed = String(group[0]?.status) === "DRAFT" ? totalSource : Math.min(totalSource, totalPayments);
      let assigned = 0;
      group.forEach((row, index) => {
        const sourceAmount = Math.max(0, Number(row.source_amount_cents ?? 0));
        const used = index === group.length - 1
          ? Math.min(sourceAmount, targetUsed - assigned)
          : totalSource > 0
            ? Number((BigInt(sourceAmount) * BigInt(targetUsed)) / BigInt(totalSource))
            : 0;
        assigned += used;
        const documentId = String(row.fiscal_document_id);
        usedByDocument.set(documentId, (usedByDocument.get(documentId) ?? 0) + used);
      });
    }
    // Tambem entram notas cujo destinatario (venda) ou emitente (compra) e um
    // CNPJ deste cliente/fornecedor, mesmo lancadas em outro responsavel -- ex.:
    // notas antigas do Marcelo Cafe lancadas no THADEU NOTAS.
    const partnerCnpjs = [...new Set([
      ...(this.db.prepare(`SELECT cnpj FROM partner_legal_entities WHERE business_partner_id IN (${partnerPlaceholders}) AND cnpj IS NOT NULL`).all(...matchingPartnerIds) as Array<{ cnpj: string }>).map((row) => row.cnpj.replace(/\D/g, "")),
      selectedDocument
    ].filter((cnpj) => cnpj.length >= 11))];
    const fiscalPartyPath = counterpartyRole === "SUPPLIER" ? "$.issuer.cnpjCpf" : "$.recipient.cnpjCpf";
    const cnpjFilter = partnerCnpjs.length
      ? `OR (json_extract(f.fiscal_snapshot_json, '${fiscalPartyPath}') IN (${partnerCnpjs.map(() => "?").join(", ")})
          AND EXISTS (SELECT 1 FROM operations o WHERE o.fiscal_document_id = f.id AND o.operation_type = ? AND o.status <> 'CANCELED'))`
      : "";
    // Empresa/CNPJ escolhida no filtro: entram todas as notas com esse
    // destinatario (venda) ou emitente (compra), em qualquer cliente. Ex.: notas
    // da FRANCA lancadas no KATUAI aparecem na conferencia do ALCA.
    const partyDocuments = [...new Set((input.partyDocuments ?? []).map((value) => value.trim()).filter(Boolean))];
    const partyFilterSql = partyDocuments.length
      ? `OR (json_extract(f.fiscal_snapshot_json, '${fiscalPartyPath}') IN (${partyDocuments.map(() => "?").join(", ")})
          AND EXISTS (SELECT 1 FROM operations o WHERE o.fiscal_document_id = f.id AND o.operation_type = ? AND o.status <> 'CANCELED'))`
      : "";
    // Notas que ja fazem parte desta conferencia continuam disponiveis ao reabrir.
    const savedFilterSql = input.reconciliationId
      ? "OR f.id IN (SELECT fiscal_document_id FROM transfer_reconciliation_invoices WHERE reconciliation_id = ?)"
      : "";
    const rows = this.db.prepare(`
      SELECT f.id, f.organization_id, org.display_name AS organization_name, f.own_legal_entity_id,
        f.document_number, f.issue_date, f.total_amount_cents, f.fiscal_snapshot_json,
        own.legal_name AS own_legal_name, own.trade_name AS own_trade_name,
        partner.legal_name AS partner_legal_name, partner.trade_name AS partner_trade_name,
        (SELECT bp.display_name FROM operations o JOIN business_partners bp ON bp.id = o.responsible_partner_id
          WHERE o.fiscal_document_id = f.id AND o.operation_type = ? AND o.status <> 'CANCELED'
            AND o.responsible_partner_id NOT IN (${partnerPlaceholders}) LIMIT 1) AS other_responsible_name,
        EXISTS (SELECT 1 FROM operations o WHERE o.fiscal_document_id = f.id AND o.operation_type = ?
          AND o.status <> 'CANCELED' AND o.responsible_partner_id IN (${partnerPlaceholders})) AS own_responsible
      FROM fiscal_documents f
      JOIN organizations org ON org.id = f.organization_id
      JOIN legal_entities own ON own.id = f.own_legal_entity_id
      LEFT JOIN partner_legal_entities partner ON partner.id = f.partner_legal_entity_id
      WHERE f.status <> 'CANCELED'
        AND (EXISTS (SELECT 1 FROM operations o WHERE o.fiscal_document_id = f.id AND o.operation_type = ?
          AND o.status <> 'CANCELED' AND o.responsible_partner_id IN (${partnerPlaceholders}))
          ${cnpjFilter}
          ${partyFilterSql}
          ${savedFilterSql})
      ORDER BY f.issue_date DESC, CAST(f.document_number AS INTEGER) DESC, f.document_number DESC
    `).all(
      operationType, ...matchingPartnerIds,
      operationType, ...matchingPartnerIds,
      operationType, ...matchingPartnerIds,
      ...(partnerCnpjs.length ? [...partnerCnpjs, operationType] : []),
      ...(partyDocuments.length ? [...partyDocuments, operationType] : []),
      ...(input.reconciliationId ? [input.reconciliationId] : [])
    ) as DbRecord[];
    return rows.map((row) => {
      let snapshot: Record<string, unknown> = {};
      try {
        const parsed = row.fiscal_snapshot_json ? JSON.parse(String(row.fiscal_snapshot_json)) as unknown : {};
        snapshot = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
      } catch { snapshot = {}; }
      const issuer = snapshot.issuer as Record<string, unknown> | undefined;
      const recipient = snapshot.recipient as Record<string, unknown> | undefined;
      const invoiceTotalCents = Number.isFinite(Number(row.total_amount_cents)) ? Number(row.total_amount_cents) : 0;
      const previouslyUsedCents = usedByDocument.get(String(row.id)) ?? 0;
      const ownName = String(row.own_legal_name ?? row.own_trade_name ?? "");
      const partnerName = this.stringOrNull(row.partner_legal_name) ?? this.stringOrNull(row.partner_trade_name);
      return {
        fiscalDocumentId: String(row.id), organizationId: String(row.organization_id), organizationName: String(row.organization_name),
        ownLegalEntityId: String(row.own_legal_entity_id ?? ""),
        documentNumber: String(row.document_number), issueDate: String(row.issue_date),
        issuerName: this.stringOrNull(issuer?.legalName) ?? (counterpartyRole === "SUPPLIER" ? partnerName : ownName),
        recipientName: this.stringOrNull(recipient?.legalName) ?? (counterpartyRole === "SUPPLIER" ? ownName : partnerName),
        invoiceTotalCents, previouslyUsedCents, availableCents: invoiceTotalCents - previouslyUsedCents,
        launchedUnderName: Number(row.own_responsible) ? null : this.stringOrNull(row.other_responsible_name),
        partyDocument: this.stringOrNull((counterpartyRole === "SUPPLIER" ? issuer?.cnpjCpf : recipient?.cnpjCpf) as string | undefined),
        usedIn: usedInByDocument.get(String(row.id)) ?? []
      };
    });
  }

  // ---------- Recibo de pagamento de notas ----------
  listInvoiceReceiptInvoices(input: { ownLegalEntityId: string; mode: InvoiceReceiptMode; search?: string | null; periodStart?: string | null; periodEnd?: string | null }): InvoiceReceiptInvoice[] {
    const own = this.getLegalEntity(input.ownLegalEntityId);
    this.assertOrganizationWritable(own.organizationId);
    const params: unknown[] = [own.id, input.mode === "SELLER" ? "OUTBOUND" : "INBOUND"];
    let where = "f.own_legal_entity_id = ? AND f.direction = ? AND f.status <> 'CANCELED'";
    if (input.periodStart) { where += " AND f.issue_date >= ?"; params.push(input.periodStart); }
    if (input.periodEnd) { where += " AND f.issue_date <= ?"; params.push(input.periodEnd); }
    const rows = this.db.prepare(`
      SELECT f.id, f.document_number, f.issue_date, f.total_amount_cents, f.fiscal_snapshot_json,
        ple.legal_name AS partner_name, ple.cnpj AS partner_document,
        (SELECT GROUP_CONCAT(COALESCE(i.sacks_quantity_decimal, ''), '|') FROM fiscal_document_items i WHERE i.fiscal_document_id = f.id) AS sacks_list
      FROM fiscal_documents f
      LEFT JOIN partner_legal_entities ple ON ple.id = f.partner_legal_entity_id
      WHERE ${where}
      ORDER BY f.issue_date DESC, CAST(f.document_number AS INTEGER) DESC
      LIMIT 2000`).all(...params) as DbRecord[];
    const partyKey = input.mode === "SELLER" ? "recipient" : "issuer";
    const ownDigits = (own.cnpj ?? "").replace(/\D/g, "");
    const isOwnParty = (value: Record<string, unknown>) => Boolean(ownDigits && String(value.cnpjCpf ?? "").replace(/\D/g, "") === ownDigits);
    const term = input.search?.trim().toLocaleLowerCase("pt-BR") ?? "";
    const termDigits = term.replace(/\D/g, "");
    return rows.map((row) => {
      let party: Record<string, unknown> = {};
      try {
        const snapshot = JSON.parse(String(row.fiscal_snapshot_json ?? "{}")) as Record<string, unknown>;
        party = (snapshot[partyKey] ?? {}) as Record<string, unknown>;
        // Nota de entrada emitida pela propria empresa (compra): o emitente e a
        // empresa em operacao e quem vende e o destinatario. Mostra a outra parte.
        if (isOwnParty(party)) {
          const other = (snapshot[partyKey === "issuer" ? "recipient" : "issuer"] ?? {}) as Record<string, unknown>;
          if (!isOwnParty(other)) party = other;
        }
      } catch { party = {}; }
      const sacksValues = String(row.sacks_list ?? "").split("|").filter(Boolean);
      return {
        fiscalDocumentId: String(row.id),
        documentNumber: String(row.document_number),
        issueDate: String(row.issue_date),
        totalAmountCents: Number(row.total_amount_cents ?? 0),
        sacks: sacksValues.length ? sumDecimalTexts(sacksValues) : "0",
        counterpartyName: this.stringOrNull(party.legalName) ?? this.stringOrNull(row.partner_name),
        counterpartyDocument: this.stringOrNull(party.cnpjCpf) ?? this.stringOrNull(row.partner_document)
      };
    }).filter((item) => !term || item.documentNumber.includes(term) || (item.counterpartyName ?? "").toLocaleLowerCase("pt-BR").includes(term)
      || (termDigits.length >= 3 && (item.counterpartyDocument ?? "").replace(/\D/g, "").includes(termDigits)));
  }

  getInvoiceReceiptDraft(input: { ownLegalEntityId: string; fiscalDocumentIds: string[] }): InvoiceReceiptDraft {
    const own = this.getLegalEntity(input.ownLegalEntityId);
    this.assertOrganizationWritable(own.organizationId);
    const ownDigits = (own.cnpj ?? "").replace(/\D/g, "");
    const problems: string[] = [];
    if (!input.fiscalDocumentIds.length) throw new Error("Selecione ao menos uma nota.");
    const details = input.fiscalDocumentIds.map((id) => this.getFiscalDocument(id));
    const fromSnapshot = (value: unknown): InvoiceReceiptParty | null => {
      const party = (value ?? null) as Record<string, unknown> | null;
      if (!party || !this.stringOrNull(party.legalName)) return null;
      const document = this.stringOrNull(party.cnpjCpf);
      return {
        name: String(party.legalName), document, stateRegistration: this.stringOrNull(party.stateRegistration),
        street: this.stringOrNull(party.street), number: this.stringOrNull(party.number), district: this.stringOrNull(party.district),
        cep: this.stringOrNull(party.cep), city: this.stringOrNull(party.city), state: this.stringOrNull(party.state),
        isOwn: Boolean(document && ownDigits && document.replace(/\D/g, "") === ownDigits)
      };
    };
    const ownParty = (): InvoiceReceiptParty => ({
      name: own.legalName, document: own.cnpj, stateRegistration: own.stateRegistration, street: own.addressLine, number: own.addressNumber,
      district: own.district, cep: own.postalCode, city: own.city, state: own.state, isOwn: true
    });
    const partnerParty = (partnerLegalEntityId: string | null | undefined): InvoiceReceiptParty | null => {
      if (!partnerLegalEntityId) return null;
      const row = this.db.prepare("SELECT * FROM partner_legal_entities WHERE id = ?").get(partnerLegalEntityId) as DbRecord | undefined;
      if (!row) return null;
      return {
        name: String(row.legal_name), document: this.stringOrNull(row.cnpj), stateRegistration: this.stringOrNull(row.state_registration),
        street: this.stringOrNull(row.address_line), number: this.stringOrNull(row.address_number), district: this.stringOrNull(row.district),
        cep: this.stringOrNull(row.postal_code), city: this.stringOrNull(row.city), state: this.stringOrNull(row.state), isOwn: false
      };
    };
    const key = (party: InvoiceReceiptParty) => (party.document ?? "").replace(/\D/g, "") || party.name.trim().toLocaleUpperCase("pt-BR");
    let seller: InvoiceReceiptParty | null = null;
    let buyer: InvoiceReceiptParty | null = null;
    const sacks: string[] = [];
    const descriptions: string[] = [];
    let amountCents = 0;
    for (const detail of details) {
      const document = detail.document;
      if (document.ownLegalEntityId !== own.id) problems.push(`A NF ${document.documentNumber} nao e da empresa em operacao.`);
      if (document.status === "CANCELED") problems.push(`A NF ${document.documentNumber} esta cancelada.`);
      let snapshot: Record<string, unknown> = {};
      try { snapshot = document.fiscalSnapshotJson ? JSON.parse(document.fiscalSnapshotJson) as Record<string, unknown> : {}; } catch { snapshot = {}; }
      // Vendedor = emitente da nota. Sem XML: nota de saida foi emitida pela empresa em operacao.
      const outbound = document.direction !== "INBOUND";
      // Nota de entrada emitida pela propria empresa (o XML traz a empresa em
      // operacao como emitente): quem vende e o destinatario da nota.
      const snapshotIssuer = fromSnapshot(snapshot.issuer);
      const snapshotRecipient = fromSnapshot(snapshot.recipient);
      const ownIssuedEntry = !outbound && Boolean(snapshotIssuer?.isOwn) && !snapshotRecipient?.isOwn;
      const docSeller = (ownIssuedEntry ? snapshotRecipient : snapshotIssuer) ?? (outbound ? ownParty() : partnerParty(document.partnerLegalEntityId));
      const docBuyer = (ownIssuedEntry ? snapshotIssuer : snapshotRecipient) ?? (outbound ? partnerParty(document.partnerLegalEntityId) : ownParty());
      if (!docSeller || !docBuyer) { problems.push(`A NF ${document.documentNumber} nao tem os dados do emitente/destinatario (importe o XML ou cadastre a empresa).`); continue; }
      if (seller && key(seller) !== key(docSeller)) problems.push(`A NF ${document.documentNumber} tem outro vendedor (${docSeller.name}). Um recibo junta notas do mesmo vendedor e comprador.`);
      if (buyer && key(buyer) !== key(docBuyer)) problems.push(`A NF ${document.documentNumber} tem outro comprador (${docBuyer.name}). Um recibo junta notas do mesmo vendedor e comprador.`);
      seller ??= docSeller;
      buyer ??= docBuyer;
      amountCents += document.totalAmountCents;
      for (const item of detail.items) {
        if (item.sacksQuantity) sacks.push(item.sacksQuantity);
        descriptions.push(item.description);
      }
    }
    if (!seller || !buyer) throw new Error(problems[0] ?? "Nao foi possivel montar o recibo.");
    // Dados que o XML nao trouxe da empresa em operacao vem do cadastro dela.
    const fill = (party: InvoiceReceiptParty): InvoiceReceiptParty => {
      if (!party.isOwn) return party;
      const base = ownParty();
      const pick = (value: string | null, fallback: string | null) => (value && value.trim() ? value : fallback);
      return {
        name: party.name, isOwn: true, document: pick(party.document, base.document), stateRegistration: pick(party.stateRegistration, base.stateRegistration),
        street: pick(party.street, base.street), number: pick(party.number, base.number), district: pick(party.district, base.district),
        cep: pick(party.cep, base.cep), city: pick(party.city, base.city), state: pick(party.state, base.state)
      };
    };
    const kinds = new Set(descriptions.map((text) => /conilon|robusta/i.test(text) ? "conilon" : "arabica"));
    const goodsDescription = kinds.size === 1 ? (kinds.has("conilon") ? "café em grão cru conilon" : "café em grão cru arábica") : "café em grão cru";
    const totalSacks = sacks.length ? sumDecimalTexts(sacks) : "0";
    return {
      documentNumbers: details.map((detail) => detail.document.documentNumber).sort((left, right) => left.localeCompare(right, "pt-BR", { numeric: true })),
      sacks: totalSacks.replace(".", ","),
      goodsDescription,
      amountCents,
      seller: fill(seller),
      buyer: fill(buyer),
      problems: [...new Set(problems)]
    };
  }

  getTransferReconciliation(id: string): TransferReconciliationDetail {
    const row = this.db.prepare(`SELECT r.*, p.display_name AS client_name FROM transfer_reconciliations r
      JOIN business_partners p ON p.id = r.client_partner_id WHERE r.id = ?`).get(id) as DbRecord | undefined;
    if (!row) throw new Error("Conferencia de repasse nao encontrada.");
    const reconciliation = this.mapTransferReconciliation(row);
    this.assertOrganizationWritable(reconciliation.organizationId);
    const invoices = (this.db.prepare(`SELECT ri.*, f.status AS fiscal_status FROM transfer_reconciliation_invoices ri
      LEFT JOIN fiscal_documents f ON f.id = ri.fiscal_document_id
      WHERE ri.reconciliation_id = ? ORDER BY ri.issue_date_snapshot, CAST(ri.document_number_snapshot AS INTEGER), ri.document_number_snapshot`).all(id) as DbRecord[])
      .map((item): TransferReconciliationInvoice => ({
        id: String(item.id), reconciliationId: String(item.reconciliation_id), fiscalDocumentId: String(item.fiscal_document_id),
        documentNumber: String(item.document_number_snapshot), issueDate: String(item.issue_date_snapshot),
        issuerName: this.stringOrNull(item.issuer_name_snapshot), recipientName: this.stringOrNull(item.recipient_name_snapshot),
        invoiceTotalCents: Number(item.invoice_total_cents_snapshot), sourceAmountCents: Number(item.source_amount_cents),
        fiscalStatus: this.stringOrNull(item.fiscal_status)
      }));
    const payments = (this.db.prepare("SELECT * FROM transfer_reconciliation_payments WHERE reconciliation_id = ? ORDER BY sort_order, created_at").all(id) as DbRecord[])
      .map((item): TransferReconciliationPayment => ({
        id: String(item.id), reconciliationId: String(item.reconciliation_id), beneficiaryName: String(item.beneficiary_name),
        beneficiaryDocument: this.stringOrNull(item.beneficiary_document), description: this.stringOrNull(item.description),
        paymentDate: this.stringOrNull(item.payment_date), amountCents: Number(item.amount_cents), notes: this.stringOrNull(item.notes), sortOrder: Number(item.sort_order)
      }));
    return { reconciliation, invoices, payments };
  }

  saveTransferReconciliation(input: {
    id?: string; organizationId: string; clientPartnerId: string; referenceDate: string; title?: string | null; notes?: string | null;
    counterpartyRole?: "CLIENT" | "SUPPLIER";
    sourceMode?: "INVOICES" | "MANUAL"; manualSourceCents?: number | null;
    status?: "DRAFT" | "COMPLETED"; invoices: Array<{ fiscalDocumentId: string; sourceAmountCents: number }>;
    payments: Array<{ id?: string; beneficiaryName: string; beneficiaryDocument?: string | null; description?: string | null; paymentDate?: string | null; amountCents: number; notes?: string | null }>;
  }): TransferReconciliationDetail {
    this.assertOrganizationWritable(input.organizationId);
    const storedSource = input.id ? this.db.prepare("SELECT source_mode, manual_source_cents FROM transfer_reconciliations WHERE id = ?").get(input.id) as { source_mode: "INVOICES" | "MANUAL"; manual_source_cents: number | null } | undefined : undefined;
    const sourceMode = input.sourceMode ?? storedSource?.source_mode ?? "INVOICES";
    const manualSourceCents = sourceMode === "MANUAL" ? input.manualSourceCents ?? storedSource?.manual_source_cents ?? null : null;
    if (sourceMode === "INVOICES" && !input.invoices.length) throw new Error("Selecione pelo menos uma nota fiscal.");
    if (sourceMode === "MANUAL" && (!Number.isInteger(manualSourceCents) || Number(manualSourceCents) <= 0)) throw new Error("Informe um valor inicial valido para a conferencia.");
    if (sourceMode === "MANUAL" && input.invoices.length) throw new Error("Uma conferencia com valor manual nao pode ter notas vinculadas.");
    if (input.invoices.some((item) => !Number.isInteger(item.sourceAmountCents) || item.sourceAmountCents <= 0)) throw new Error("Informe um valor valido para cada nota.");
    if (input.payments.some((item) => !Number.isInteger(item.amountCents) || item.amountCents <= 0)) throw new Error("Informe um valor valido para cada pagamento.");
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const totalSource = sourceMode === "MANUAL" ? Number(manualSourceCents) : input.invoices.reduce((sum, item) => sum + item.sourceAmountCents, 0);
    const totalPayments = input.payments.reduce((sum, item) => sum + item.amountCents, 0);
    const balance = totalSource - totalPayments;
    const status = input.status ?? "DRAFT";
    const run = this.db.transaction(() => {
      const existing = this.db.prepare("SELECT id, created_at, counterparty_role FROM transfer_reconciliations WHERE id = ?").get(id) as { id: string; created_at: string; counterparty_role: "CLIENT" | "SUPPLIER" } | undefined;
      const counterpartyRole = input.counterpartyRole ?? existing?.counterparty_role ?? "CLIENT";
      const hasRequiredRole = this.db.prepare("SELECT 1 FROM business_partner_roles WHERE business_partner_id = ? AND role = ?").get(input.clientPartnerId, counterpartyRole);
      if (!hasRequiredRole) throw new Error(counterpartyRole === "SUPPLIER" ? "O parceiro selecionado nao e fornecedor." : "O parceiro selecionado nao e cliente.");
      const row = [id, input.organizationId, input.clientPartnerId, counterpartyRole, sourceMode, manualSourceCents, input.referenceDate, input.title?.trim() || null, input.notes?.trim() || null, status, totalSource, totalPayments, balance, status === "COMPLETED" ? now : null, existing?.created_at ?? now, now];
      this.db.prepare(`INSERT INTO transfer_reconciliations (id, organization_id, client_partner_id, counterparty_role, source_mode, manual_source_cents, reference_date, title, notes, status, total_source_cents, total_payments_cents, balance_cents, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET organization_id=excluded.organization_id, client_partner_id=excluded.client_partner_id, reference_date=excluded.reference_date,
          counterparty_role=excluded.counterparty_role, source_mode=excluded.source_mode, manual_source_cents=excluded.manual_source_cents,
          title=excluded.title, notes=excluded.notes, status=excluded.status, total_source_cents=excluded.total_source_cents,
          total_payments_cents=excluded.total_payments_cents, balance_cents=excluded.balance_cents, completed_at=excluded.completed_at, cancelled_at=NULL, updated_at=excluded.updated_at`).run(...row);
      this.db.prepare("DELETE FROM transfer_reconciliation_invoices WHERE reconciliation_id = ?").run(id);
      this.db.prepare("DELETE FROM transfer_reconciliation_payments WHERE reconciliation_id = ?").run(id);
      const insertInvoice = this.db.prepare(`INSERT INTO transfer_reconciliation_invoices (id, reconciliation_id, fiscal_document_id, document_number_snapshot, issue_date_snapshot, issuer_name_snapshot, recipient_name_snapshot, invoice_total_cents_snapshot, source_amount_cents, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      // Notas de outros clientes escolhidas pelo filtro de empresa/CNPJ tambem valem.
      const selectedPartyDocuments = input.invoices.flatMap((selection) => {
        const row = this.db.prepare(`SELECT json_extract(fiscal_snapshot_json, ?) AS party FROM fiscal_documents WHERE id = ?`)
          .get(counterpartyRole === "SUPPLIER" ? "$.issuer.cnpjCpf" : "$.recipient.cnpjCpf", selection.fiscalDocumentId) as { party: string | null } | undefined;
        return row?.party ? [String(row.party)] : [];
      });
      const availableInvoices = this.listTransferReconciliationInvoices({ organizationId: input.organizationId, clientPartnerId: input.clientPartnerId, counterpartyRole, reconciliationId: id, partyDocuments: selectedPartyDocuments });
      // Diz quais notas passaram do saldo e em que outros repasses elas estao.
      const overLimit = input.invoices.flatMap((selection) => {
        const available = availableInvoices.find((item) => item.fiscalDocumentId === selection.fiscalDocumentId);
        return available && selection.sourceAmountCents > available.availableCents ? [{ selection, available }] : [];
      });
      if (overLimit.length) throw new Error(transferOverLimitMessage(overLimit.map(({ selection, available }) => ({ documentNumber: available.documentNumber, sourceAmountCents: selection.sourceAmountCents, availableCents: available.availableCents, usedIn: available.usedIn ?? [] }))));
      // Notas que nao podem mais entrar (ex.: canceladas depois de entrar no
      // repasse): diz quais sao, em vez de so "Nota indisponivel".
      const unavailable = input.invoices.filter((selection) => !availableInvoices.some((item) => item.fiscalDocumentId === selection.fiscalDocumentId));
      if (unavailable.length) throw new Error(transferUnavailableMessage(unavailable.map((selection) => {
        const row = this.db.prepare("SELECT document_number, status FROM fiscal_documents WHERE id = ?").get(selection.fiscalDocumentId) as { document_number: string; status: string } | undefined;
        return { documentNumber: row?.document_number ?? "?", status: row ? row.status : null };
      })));
      for (const selection of input.invoices) {
        const document = this.getFiscalDocument(selection.fiscalDocumentId).document;
        const available = availableInvoices.find((item) => item.fiscalDocumentId === selection.fiscalDocumentId);
        if (!available) throw new Error("Nota indisponivel para conferencia.");
        insertInvoice.run(randomUUID(), id, document.id, document.documentNumber, document.issueDate, available.issuerName, available.recipientName, document.totalAmountCents, selection.sourceAmountCents, now, now);
      }
      const insertPayment = this.db.prepare(`INSERT INTO transfer_reconciliation_payments (id, reconciliation_id, beneficiary_name, beneficiary_document, description, payment_date, amount_cents, notes, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      input.payments.forEach((payment, index) => insertPayment.run(payment.id ?? randomUUID(), id, payment.beneficiaryName.trim(), payment.beneficiaryDocument?.trim() || null, payment.description?.trim() || null, payment.paymentDate || null, payment.amountCents, payment.notes?.trim() || null, index, now, now));
    });
    run();
    return this.getTransferReconciliation(id);
  }

  cancelTransferReconciliation(id: string): TransferReconciliationDetail {
    const current = this.getTransferReconciliation(id).reconciliation;
    const now = new Date().toISOString();
    this.db.prepare("UPDATE transfer_reconciliations SET status = 'CANCELLED', cancelled_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
    return this.getTransferReconciliation(current.id);
  }

  deleteTransferReconciliation(id: string): void {
    const current = this.getTransferReconciliation(id).reconciliation;
    this.assertOrganizationWritable(current.organizationId);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM transfer_reconciliation_payments WHERE reconciliation_id = ?").run(id);
      this.db.prepare("DELETE FROM transfer_reconciliation_invoices WHERE reconciliation_id = ?").run(id);
      this.db.prepare("DELETE FROM transfer_reconciliations WHERE id = ?").run(id);
    })();
  }

  listTransferReconciliationClientBalances(organizationId: string): TransferReconciliationClientBalance[] {
    this.assertOrganizationWritable(organizationId);
    const rows = this.db.prepare(`SELECT p.id AS client_partner_id, p.display_name AS client_name,
        COALESCE(SUM(CASE WHEN r.status = 'COMPLETED' AND r.balance_cents > 0 THEN r.balance_cents ELSE 0 END), 0) AS credit_cents,
        COALESCE(SUM(CASE WHEN r.status = 'COMPLETED' AND r.balance_cents < 0 THEN -r.balance_cents ELSE 0 END), 0) AS debit_cents,
        COALESCE(SUM(CASE WHEN r.status = 'COMPLETED' THEN r.balance_cents ELSE 0 END), 0) AS net_balance_cents,
        SUM(CASE WHEN r.status = 'DRAFT' THEN 1 ELSE 0 END) AS open_reconciliations
      FROM business_partners p LEFT JOIN transfer_reconciliations r ON r.client_partner_id = p.id AND r.organization_id = ? AND r.counterparty_role = 'CLIENT'
      WHERE p.organization_id = ? AND p.is_active = 1
        AND EXISTS (SELECT 1 FROM business_partner_roles role WHERE role.business_partner_id = p.id AND role.role = 'CLIENT')
      GROUP BY p.id, p.display_name HAVING COUNT(r.id) > 0 ORDER BY ABS(net_balance_cents) DESC, p.display_name`).all(organizationId, organizationId) as DbRecord[];
    return rows.map((row) => ({ clientPartnerId: String(row.client_partner_id), clientName: String(row.client_name), creditCents: Number(row.credit_cents), debitCents: Number(row.debit_cents), netBalanceCents: Number(row.net_balance_cents), openReconciliations: Number(row.open_reconciliations) }));
  }

  private mapTransferReconciliation(row: DbRecord): TransferReconciliation {
    return {
      id: String(row.id), organizationId: String(row.organization_id), clientPartnerId: String(row.client_partner_id), clientName: String(row.client_name ?? ""),
      counterpartyRole: String(row.counterparty_role ?? "CLIENT") as TransferReconciliation["counterpartyRole"],
      sourceMode: String(row.source_mode ?? "INVOICES") as TransferReconciliation["sourceMode"], manualSourceCents: row.manual_source_cents == null ? null : Number(row.manual_source_cents),
      referenceDate: String(row.reference_date), title: this.stringOrNull(row.title), notes: this.stringOrNull(row.notes),
      status: String(row.status) as TransferReconciliation["status"], totalSourceCents: Number(row.total_source_cents), totalPaymentsCents: Number(row.total_payments_cents),
      balanceCents: Number(row.balance_cents), completedAt: this.stringOrNull(row.completed_at), cancelledAt: this.stringOrNull(row.cancelled_at), createdAt: String(row.created_at), updatedAt: String(row.updated_at)
    };
  }

  private static readonly WAITING_SIGNATURE_ALERT_DAYS = 7;
  private static readonly CREDIT_LIMIT_ALERT_PERCENT = 90;
  private static readonly PAYABLE_ALERT_DAYS_AHEAD = 7;

  private getPreviousPeriodUnbilledAlerts(organizationId: string, ownLegalEntityId?: string | null): DashboardAlerts["previousPeriodUnbilled"] {
    const today = parseLocalDate(isoDate(new Date()));
    const periodStart = isoDate(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    const periodEnd = isoDate(new Date(today.getFullYear(), today.getMonth(), 0));
    const rows = this.db.prepare(`
      SELECT
        operations.id AS operation_id,
        operations.own_legal_entity_id,
        legal_entities.trade_name AS own_legal_entity_name,
        operations.responsible_partner_id,
        business_partners.display_name AS partner_name,
        operations.fiscal_document_id,
        fiscal_documents.document_number,
        operations.service_amount_cents,
        COALESCE(fiscal_documents.freight_dae_amount_cents, 0)
          + COALESCE((SELECT d.amount_cents FROM fiscal_document_invoice_daes d WHERE d.fiscal_document_id = fiscal_documents.id), 0) AS freight_dae_amount_cents
      FROM operations
      INNER JOIN fiscal_documents ON fiscal_documents.id = operations.fiscal_document_id
      INNER JOIN business_partners ON business_partners.id = operations.responsible_partner_id
      INNER JOIN legal_entities ON legal_entities.id = operations.own_legal_entity_id
      LEFT JOIN billing_alert_ignores ON billing_alert_ignores.operation_id = operations.id
      WHERE operations.organization_id = ?
        AND (? IS NULL OR operations.own_legal_entity_id = ?)
        AND operations.operation_date BETWEEN ? AND ?
        AND operations.operation_type = 'SALE'
        AND operations.status IN ('DRAFT', 'CONFIRMED')
        AND operations.billing_status = 'UNBILLED'
        AND (operations.applied_rate_value_cents > 0 OR operations.rate_was_manually_overridden = 1)
        AND (operations.service_amount_cents > 0 OR operations.rate_was_manually_overridden = 1)
        AND fiscal_documents.status IN ('DRAFT', 'CONFIRMED')
        AND fiscal_documents.has_pending_issues = 0
        AND billing_alert_ignores.id IS NULL
      ORDER BY business_partners.display_name, legal_entities.trade_name, fiscal_documents.document_number
    `).all(organizationId, ownLegalEntityId ?? null, ownLegalEntityId ?? null, periodStart, periodEnd) as Array<{
      operation_id: string;
      own_legal_entity_id: string;
      own_legal_entity_name: string;
      responsible_partner_id: string;
      partner_name: string;
      fiscal_document_id: string;
      document_number: string;
      service_amount_cents: number;
      freight_dae_amount_cents: number;
    }>;

    const groups = new Map<string, DashboardAlerts["previousPeriodUnbilled"][number] & { documentIds: Set<string> }>();
    for (const row of rows) {
      const key = `${row.own_legal_entity_id}\u0000${row.responsible_partner_id}`;
      const group = groups.get(key) ?? {
        organizationId,
        ownLegalEntityId: row.own_legal_entity_id,
        ownLegalEntityName: row.own_legal_entity_name,
        partnerId: row.responsible_partner_id,
        partnerName: row.partner_name,
        periodStart,
        periodEnd,
        operationIds: [],
        operationCount: 0,
        documentCount: 0,
        documentNumbers: [],
        serviceAmountCents: 0,
        freightDaeAmountCents: 0,
        totalAmountCents: 0,
        documentIds: new Set<string>()
      };
      group.operationIds.push(row.operation_id);
      group.operationCount += 1;
      group.serviceAmountCents += Number(row.service_amount_cents);
      if (!group.documentIds.has(row.fiscal_document_id)) {
        group.documentIds.add(row.fiscal_document_id);
        group.documentNumbers.push(row.document_number);
        group.freightDaeAmountCents += Number(row.freight_dae_amount_cents);
      }
      group.documentCount = group.documentIds.size;
      group.totalAmountCents = group.serviceAmountCents + group.freightDaeAmountCents;
      groups.set(key, group);
    }

    return [...groups.values()]
      .map(({ documentIds: _documentIds, ...alert }) => alert)
      .sort((left, right) => right.totalAmountCents - left.totalAmountCents || left.partnerName.localeCompare(right.partnerName, "pt-BR"));
  }

  ignorePreviousPeriodBillingAlert(input: {
    organizationId: string;
    ownLegalEntityId: string;
    clientPartnerId: string;
    periodStart: string;
    periodEnd: string;
    reason: string;
  }): DashboardAlerts {
    this.assertOrganizationWritable(input.organizationId);
    const reason = input.reason.trim();
    if (reason.length < 3) throw new Error("Informe o motivo para ignorar esta cobranca.");
    const alert = this.getPreviousPeriodUnbilledAlerts(input.organizationId, input.ownLegalEntityId)
      .find((item) => item.partnerId === input.clientPartnerId && item.periodStart === input.periodStart && item.periodEnd === input.periodEnd);
    if (!alert) throw new Error("A pendencia nao esta mais disponivel. Atualize o Dashboard.");
    const now = new Date().toISOString();
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO billing_alert_ignores(
        id, organization_id, own_legal_entity_id, client_partner_id, operation_id,
        period_start, period_end, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.db.transaction(() => {
      for (const operationId of alert.operationIds) {
        insert.run(randomUUID(), input.organizationId, input.ownLegalEntityId, input.clientPartnerId, operationId, input.periodStart, input.periodEnd, reason, now);
      }
    })();
    return this.getDashboardAlerts(input.organizationId, input.ownLegalEntityId);
  }

  getDashboardAlerts(organizationId: string, ownLegalEntityId?: string | null): DashboardAlerts {
    this.assertOrganizationWritable(organizationId);
    const today = new Date().toISOString().slice(0, 10);
    const partners = this.listBusinessPartners({ role: "CLIENT", status: "active" });
    const partnerName = (id: string): string => partners.find((item) => item.id === id)?.displayName ?? id;
    const previousPeriodUnbilled = this.getPreviousPeriodUnbilledAlerts(organizationId, ownLegalEntityId);

    // Contas a pagar sao lembretes administrativos globais: quem esta no
    // painel da Grao MG ainda precisa enxergar, por exemplo, uma conta de agua
    // da Villa ES. O nome da empresa em cada linha deixa o escopo explicito.
    const accessibleEntities = this.listLegalEntities({ status: "all" });
    const accessibleEntityIds = new Set(accessibleEntities.map((entity) => entity.id));
    const entityNames = new Map(accessibleEntities.map((entity) => [entity.id, entity.tradeName]));
    const accessibleOrganizationIds = [...new Set(accessibleEntities.map((entity) => entity.organizationId))];
    const payablesDueSoon = accessibleOrganizationIds.flatMap((accessibleOrganizationId) => this.listAccountsPayable({ organizationId: accessibleOrganizationId }))
      .filter((payable) => accessibleEntityIds.has(payable.ownLegalEntityId))
      .filter((payable) => ["SCHEDULED", "OPEN", "PARTIALLY_PAID", "OVERDUE"].includes(payable.status))
      .filter((payable) => (payable.openAmountCents ?? 0) > 0)
      .map((payable) => ({ payable, daysUntilDue: daysBetweenDates(today, payable.dueDate) }))
      .filter((item) => item.daysUntilDue <= AppRepository.PAYABLE_ALERT_DAYS_AHEAD)
      .sort((left, right) => left.payable.dueDate.localeCompare(right.payable.dueDate))
      .map(({ payable, daysUntilDue }) => ({
        payableId: payable.id,
        description: payable.description,
        payeeName: payable.payeeNameSnapshot,
        ownLegalEntityName: entityNames.get(payable.ownLegalEntityId) ?? "Empresa",
        dueDate: payable.dueDate,
        openAmountCents: payable.openAmountCents ?? 0,
        daysUntilDue
      }));

    const overdueCharges = this.listClientCharges({ organizationId })
      .filter((charge) => !ownLegalEntityId || charge.ownLegalEntityId === ownLegalEntityId)
      .filter((charge) => charge.status === "OVERDUE")
      .map((charge) => ({
        chargeId: charge.id,
        chargeNumber: charge.chargeNumber,
        partnerId: charge.clientPartnerId,
        partnerName: partnerName(charge.clientPartnerId),
        dueDate: charge.dueDate ?? "",
        daysOverdue: charge.dueDate ? daysBetweenDates(charge.dueDate, today) : 0,
        openAmountCents: charge.openAmountCents
      }))
      .sort((a, b) => b.daysOverdue - a.daysOverdue);

    const waitingSignatureConfirmations = this.listDealConfirmations({ organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined, signatureStatus: "WAITING_SIGNATURE" })
      .map((confirmation) => {
        const sentAt = confirmation.sentForSignatureAt ?? confirmation.issuedAt ?? confirmation.createdAt;
        return { confirmation, daysWaiting: daysBetweenDates(sentAt, today) };
      })
      .filter((item) => item.daysWaiting >= AppRepository.WAITING_SIGNATURE_ALERT_DAYS)
      .map((item) => {
        const buyerParty = this.db.prepare("SELECT * FROM deal_confirmation_parties WHERE deal_confirmation_id = ? AND party_role = 'BUYER' LIMIT 1").get(item.confirmation.id) as DbRecord | undefined;
        let buyerName = item.confirmation.temporaryReference;
        if (buyerParty) {
          try { buyerName = (JSON.parse(String(buyerParty.snapshot_json)) as { name?: string }).name || buyerName; } catch { /* keep fallback */ }
        }
        return {
          confirmationId: item.confirmation.id,
          confirmationNumber: item.confirmation.confirmationNumber ?? item.confirmation.temporaryReference,
          buyerName,
          daysWaiting: item.daysWaiting
        };
      })
      .sort((a, b) => b.daysWaiting - a.daysWaiting);

    const partnersNearCreditLimit = partners
      .filter((partner) => (partner.creditLimitCents ?? 0) > 0)
      .map((partner) => {
        const outstanding = this.db.prepare(`
          SELECT COALESCE(SUM(open_amount_cents), 0) AS total
          FROM client_charges
          WHERE organization_id = ?
            AND client_partner_id = ?
            ${ownLegalEntityId ? "AND own_legal_entity_id = ?" : ""}
            AND status NOT IN ('CANCELLED', 'REPLACED')
        `).get(...(ownLegalEntityId ? [organizationId, partner.id, ownLegalEntityId] : [organizationId, partner.id])) as { total: number };
        const creditLimitCents = partner.creditLimitCents ?? 0;
        const outstandingCents = Number(outstanding.total);
        return {
          partnerId: partner.id,
          partnerName: partner.displayName,
          creditLimitCents,
          outstandingCents,
          percentUsed: creditLimitCents ? Math.round((outstandingCents / creditLimitCents) * 100) : 0
        };
      })
      .filter((item) => item.percentUsed >= AppRepository.CREDIT_LIMIT_ALERT_PERCENT)
      .sort((a, b) => b.percentUsed - a.percentUsed);

    // Substitui os lembretes soltos de emprestimo (.txt por cliente) que o
    // dono mantinha fora do app -- so' dispara quando ha data de cobranca
    // vencida e o emprestimo ainda nao foi marcado como cobrado.
    const loansDueForCollection = this.listLedgerEntries({ organizationId, ownLegalEntityId: ownLegalEntityId ?? undefined })
      .filter((entry) => entry.entryType === "LOAN" && entry.status === "CONFIRMED" && !entry.collectedAt && entry.collectionDueDate && entry.collectionDueDate <= today)
      .map((entry) => ({
        ledgerEntryId: entry.id,
        partnerId: entry.clientPartnerId,
        partnerName: partnerName(entry.clientPartnerId),
        amountCents: entry.amountCents,
        collectionDueDate: entry.collectionDueDate as string,
        daysOverdue: daysBetweenDates(entry.collectionDueDate as string, today)
      }))
      .sort((a, b) => b.daysOverdue - a.daysOverdue);

    return { previousPeriodUnbilled, payablesDueSoon, overdueCharges, waitingSignatureConfirmations, partnersNearCreditLimit, loansDueForCollection };
  }

  markLoanCollected(id: string): ClientLedgerEntry {
    const entry = this.getLedgerEntry(id);
    if (entry.entryType !== "LOAN") throw new Error("Lancamento nao e' um emprestimo.");
    this.db.prepare("UPDATE client_ledger_entries SET collected_at = ?, updated_at = ? WHERE id = ?").run(new Date().toISOString(), new Date().toISOString(), id);
    return this.getLedgerEntry(id);
  }

  getInstallationProfile(): InstallationProfile | null {
    const row = this.db.prepare("SELECT * FROM installation_profiles ORDER BY created_at DESC LIMIT 1").get() as
      | Record<string, unknown>
      | undefined;
    return row ? mapInstallationProfile(row) : null;
  }

  saveInstallationProfile(input: unknown): InstallationProfile {
    // ateh' 1.0.43 isto forcava incondicionalmente appVariant "multiempresa" +
    // os dois switches em true, ignorando o que a tela mandasse -- bloqueava
    // qualquer instalacao "empresa unica" (cliente novo, sem grupo Villa/Grao).
    // O fluxo atual da Villa/Grao ja manda esses 3 campos assim mesmo (ver
    // SetupWizard), entao remover o override nao muda nada pra eles.
    const profile = saveInstallationProfileSchema.parse(input);
    this.validateProfileInput(profile);
    const now = new Date().toISOString();
    const existing = this.getInstallationProfile();
    const id = existing?.id ?? randomUUID();
    if (existing) {
      this.db
        .prepare(
          `UPDATE installation_profiles
           SET installation_name = @installationName,
               app_variant = @appVariant,
               default_organization_id = @defaultOrganizationId,
               default_legal_entity_id = @defaultLegalEntityId,
               allow_organization_switch = @allowOrganizationSwitch,
               allow_legal_entity_switch = @allowLegalEntitySwitch,
               completed_setup = @completedSetup,
               updated_at = @updatedAt
           WHERE id = @id`
        )
        .run({
          id,
          installationName: profile.installationName,
          appVariant: profile.appVariant,
          defaultOrganizationId: profile.defaultOrganizationId,
          defaultLegalEntityId: profile.defaultLegalEntityId,
          allowOrganizationSwitch: profile.allowOrganizationSwitch ? 1 : 0,
          allowLegalEntitySwitch: profile.allowLegalEntitySwitch ? 1 : 0,
          completedSetup: profile.completedSetup ? 1 : 0,
          updatedAt: now
        });
    } else {
      this.db
        .prepare(
          `INSERT INTO installation_profiles (
            id, installation_name, app_variant, default_organization_id, default_legal_entity_id,
            allow_organization_switch, allow_legal_entity_switch, completed_setup, created_at, updated_at
          ) VALUES (@id, @installationName, @appVariant, @defaultOrganizationId, @defaultLegalEntityId,
            @allowOrganizationSwitch, @allowLegalEntitySwitch, @completedSetup, @createdAt, @updatedAt)`
        )
        .run({
          id,
          installationName: profile.installationName,
          appVariant: profile.appVariant,
          defaultOrganizationId: profile.defaultOrganizationId,
          defaultLegalEntityId: profile.defaultLegalEntityId,
          allowOrganizationSwitch: profile.allowOrganizationSwitch ? 1 : 0,
          allowLegalEntitySwitch: profile.allowLegalEntitySwitch ? 1 : 0,
          completedSetup: profile.completedSetup ? 1 : 0,
          createdAt: now,
          updatedAt: now
        });
    }
    const saved = this.getInstallationProfile();
    if (!saved) {
      throw new Error("Falha ao salvar o perfil de instalacao.");
    }
    return saved;
  }

  setActiveLegalEntity(legalEntityId: string): InstallationProfile {
    const existing = this.getInstallationProfile();
    if (!existing) {
      throw new Error("Perfil de instalacao nao configurado.");
    }
    return this.saveInstallationProfile({
      ...existing,
      defaultLegalEntityId: legalEntityId
    });
  }

  setActiveOrganization(organizationId: string): InstallationProfile {
    const existing = this.getInstallationProfile();
    if (!existing) {
      throw new Error("Perfil de instalacao nao configurado.");
    }
    const organization = this.getOrganization(organizationId);
    if (!organization.isActive) {
      throw new Error("Organizacao inativa nao pode ser selecionada.");
    }
    const firstEntity = this.listLegalEntities({ organizationId, status: "active" }).find((entity) => !this.isThirdPartyLegalEntity(entity, organizationId));
    return this.updateInstallationProfile({
      ...existing,
      defaultOrganizationId: organizationId,
      defaultLegalEntityId: firstEntity?.id ?? null
    });
  }

  updateInstallationProfile(input: unknown): InstallationProfile {
    const data = updateInstallationProfileSchema.parse(input);
    const existing = this.getInstallationProfile();
    if (existing && existing.appVariant !== data.appVariant && !data.confirmVariantChange) {
      throw new Error("Alteracao de variante exige confirmacao explicita.");
    }
    this.validateProfileInput(data);
    return this.saveInstallationProfile(data);
  }

  getActiveContext(): ActiveContext {
    const profile = this.getInstallationProfile();
    if (!profile?.defaultOrganizationId) {
      return { organizationId: null, legalEntityId: null, appVariant: profile?.appVariant ?? null, branding: null };
    }
    const organization = this.getOrganization(profile.defaultOrganizationId);
    return {
      organizationId: organization.id,
      legalEntityId: profile.defaultLegalEntityId,
      appVariant: profile.appVariant,
      branding: {
        appDisplayName: organization.appDisplayName,
        logoPath: organization.logoPath,
        compactLogoPath: organization.compactLogoPath,
        iconPath: organization.iconPath,
        primaryColor: organization.primaryColor,
        secondaryColor: organization.secondaryColor,
        accentColor: organization.accentColor,
        themeMode: organization.themeMode
      }
    };
  }

  listWarehouseMovements(filters: {
    organizationId: string;
    ownLegalEntityId?: string | null;
    warehouseCnpj?: string | null;
    periodStart?: string | null;
    periodEnd?: string | null;
    status?: "ALL" | "ACTIVE" | "CANCELED" | "PENDING_REVIEW";
  }): WarehouseMovement[] {
    if (!this.isOrganizationAllowed(filters.organizationId)) throw new Error("Organizacao nao autorizada.");
    if (!this.tableExists("warehouse_movements")) return [];
    const clauses = ["wm.organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) { clauses.push("wm.own_legal_entity_id = ?"); params.push(filters.ownLegalEntityId); }
    if (filters.warehouseCnpj) { clauses.push("wm.warehouse_cnpj = ?"); params.push(this.onlyDigits(filters.warehouseCnpj)); }
    if (filters.periodStart) { clauses.push("wm.issue_date >= ?"); params.push(filters.periodStart); }
    if (filters.periodEnd) { clauses.push("wm.issue_date <= ?"); params.push(filters.periodEnd); }
    if (filters.status && filters.status !== "ALL") { clauses.push("wm.status = ?"); params.push(filters.status); }
    const rows = this.db.prepare(`
      SELECT wm.*, le.trade_name AS own_legal_entity_name
      FROM warehouse_movements wm
      JOIN legal_entities le ON le.id = wm.own_legal_entity_id
      WHERE ${clauses.join(" AND ")}
      ORDER BY wm.issue_date DESC, CAST(wm.document_number AS INTEGER) DESC, CAST(wm.item_number AS INTEGER)
    `).all(...params) as DbRecord[];
    return rows.map((row) => this.mapWarehouseMovement(row));
  }

  private warehouseIdentityKey(row: DbRecord): string {
    const cnpj = this.onlyDigits(String(row.warehouse_cnpj ?? ""));
    const name = String(row.warehouse_name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
    return `${String(row.own_legal_entity_id)}:${cnpj || `NAME:${name}`}`;
  }

  private warehouseProductFamily(description: string): "ARABICA" | "CONILON" | null {
    const normalized = description.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    if (/\bARABICA\b/.test(normalized)) return "ARABICA";
    if (/\b(?:CONILON|ROBUSTA)\b/.test(normalized)) return "CONILON";
    return null;
  }

  private warehouseBalanceRows(organizationId: string, ownLegalEntityId?: string | null): Array<{
    ownLegalEntityId: string;
    ownLegalEntityName: string;
    warehouseName: string;
    warehouseCnpj: string | null;
    productDescription: string;
    quantityKg: number;
  }> {
    const entityClause = ownLegalEntityId ? "AND wm.own_legal_entity_id = ?" : "";
    const params: unknown[] = ownLegalEntityId ? [organizationId, ownLegalEntityId] : [organizationId];
    const rows = this.db.prepare(`
      SELECT wm.*, le.trade_name AS own_legal_entity_name
      FROM warehouse_movements wm
      JOIN legal_entities le ON le.id = wm.own_legal_entity_id
      WHERE wm.organization_id = ? ${entityClause} AND wm.status = 'ACTIVE'
      ORDER BY wm.created_at, wm.id
    `).all(...params) as DbRecord[];

    const manualProducts = new Map<string, Map<string, string>>();
    const manualWarehouseNames = new Map<string, string>();
    for (const row of rows) {
      if (String(row.origin ?? "XML") !== "MANUAL") continue;
      const identity = this.warehouseIdentityKey(row);
      manualWarehouseNames.set(identity, String(row.warehouse_name));
      const description = String(row.product_description);
      const family = this.warehouseProductFamily(description);
      const key = family ?? `TEXT:${description.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase()}`;
      const products = manualProducts.get(identity) ?? new Map<string, string>();
      products.set(key, description);
      manualProducts.set(identity, products);
    }

    const balances = new Map<string, {
      ownLegalEntityId: string;
      ownLegalEntityName: string;
      warehouseName: string;
      warehouseCnpj: string | null;
      productDescription: string;
      quantityKg: number;
    }>();
    for (const row of rows) {
      const identity = this.warehouseIdentityKey(row);
      const description = String(row.product_description);
      const family = this.warehouseProductFamily(description);
      const knownProducts = manualProducts.get(identity);
      let productKey: string = family ?? `TEXT:${description.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase()}`;
      let productDescription = family ? knownProducts?.get(family) ?? family : description;
      if (!family && knownProducts?.size === 1) {
        const onlyProduct = [...knownProducts.entries()][0];
        productKey = onlyProduct[0];
        productDescription = onlyProduct[1];
      }
      const balanceKey = `${identity}:${productKey}`;
      const current = balances.get(balanceKey) ?? {
        ownLegalEntityId: String(row.own_legal_entity_id),
        ownLegalEntityName: String(row.own_legal_entity_name),
        warehouseName: manualWarehouseNames.get(identity) ?? String(row.warehouse_name),
        warehouseCnpj: this.onlyDigits(String(row.warehouse_cnpj ?? "")) || null,
        productDescription,
        quantityKg: 0
      };
      current.quantityKg += (String(row.movement_type) === "DEPOSIT" ? 1 : -1) * Number(row.quantity_kg_decimal ?? 0);
      balances.set(balanceKey, current);
    }
    return [...balances.values()]
      .filter((row) => Math.abs(row.quantityKg) > 0.0001)
      .sort((a, b) => a.warehouseName.localeCompare(b.warehouseName, "pt-BR") || a.productDescription.localeCompare(b.productDescription, "pt-BR") || a.ownLegalEntityName.localeCompare(b.ownLegalEntityName, "pt-BR"));
  }

  getWarehouseSummary(filters: { organizationId: string; ownLegalEntityId?: string | null }): WarehouseSummary {
    if (!this.isOrganizationAllowed(filters.organizationId)) throw new Error("Organizacao nao autorizada.");
    if (!this.tableExists("warehouse_movements")) {
      return { totalKg: "0", totalSacks: "0", warehouseCount: 0, activeMovementCount: 0, pendingReviewCount: 0, balances: [] };
    }
    const entityClause = filters.ownLegalEntityId ? "AND wm.own_legal_entity_id = ?" : "";
    const params: unknown[] = filters.ownLegalEntityId ? [filters.organizationId, filters.ownLegalEntityId] : [filters.organizationId];
    const balanceRows = this.warehouseBalanceRows(filters.organizationId, filters.ownLegalEntityId);
    const balances = balanceRows.map((row) => {
      const kg = row.quantityKg;
      return {
        ownLegalEntityId: row.ownLegalEntityId,
        ownLegalEntityName: row.ownLegalEntityName,
        warehouseName: row.warehouseName,
        warehouseCnpj: row.warehouseCnpj,
        productDescription: row.productDescription,
        quantityKg: compactDecimal(kg),
        quantitySacks: compactDecimal(kg / 60)
      };
    });
    const totals = this.db.prepare(`
      SELECT
        COUNT(*) AS active_movement_count,
        SUM(CASE WHEN movement_type = 'DEPOSIT' THEN CAST(quantity_kg_decimal AS REAL) ELSE -CAST(quantity_kg_decimal AS REAL) END) AS total_kg
      FROM warehouse_movements wm
      WHERE organization_id = ? ${entityClause} AND status = 'ACTIVE'
    `).get(...params) as DbRecord;
    const pending = this.db.prepare(`SELECT COUNT(*) AS total FROM warehouse_movements wm WHERE organization_id = ? ${entityClause} AND status = 'PENDING_REVIEW'`).get(...params) as DbRecord;
    const totalKg = Number(totals.total_kg ?? 0);
    return {
      totalKg: compactDecimal(totalKg),
      totalSacks: compactDecimal(totalKg / 60),
      warehouseCount: new Set(balances.map((row) => `${row.ownLegalEntityId}:${row.warehouseCnpj ?? row.warehouseName.trim().toUpperCase()}`)).size,
      activeMovementCount: Number(totals.active_movement_count ?? 0),
      pendingReviewCount: Number(pending.total ?? 0),
      balances
    };
  }

  reviewWarehouseMovement(id: string, referencedDocumentNumber: string, notes: string | null): WarehouseMovement {
    if (!this.tableExists("warehouse_movements")) throw new Error("Controle de armazens ainda nao esta disponivel.");
    const before = this.db.prepare("SELECT organization_id, status FROM warehouse_movements WHERE id = ?").get(id) as DbRecord | undefined;
    if (!before || !this.isOrganizationAllowed(String(before.organization_id))) throw new Error("Movimento de armazem nao encontrado.");
    if (String(before.status) === "CANCELED") throw new Error("Movimento cancelado nao pode ser aprovado.");
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE warehouse_movements
      SET referenced_document_number = ?, notes = ?, status = 'ACTIVE', updated_at = ?
      WHERE id = ?
    `).run(referencedDocumentNumber.trim(), notes?.trim() || "Conferido manualmente.", now, id);
    const row = this.db.prepare(`
      SELECT wm.*, le.trade_name AS own_legal_entity_name
      FROM warehouse_movements wm
      JOIN legal_entities le ON le.id = wm.own_legal_entity_id
      WHERE wm.id = ?
    `).get(id) as DbRecord;
    return this.mapWarehouseMovement(row);
  }

  createWarehouseAdjustment(input: {
    organizationId: string;
    ownLegalEntityId: string;
    warehouseName: string;
    warehouseCnpj?: string | null;
    productDescription: string;
    adjustmentMode: "SET_BALANCE" | "ADD" | "REMOVE";
    unit: "SACK" | "KG";
    quantity: string;
    issueDate: string;
    reason: string;
  }, actorUserId: string | null): WarehouseMovement {
    if (!this.tableExists("warehouse_movements")) throw new Error("Controle de armazens ainda nao esta disponivel.");
    if (!this.isOrganizationAllowed(input.organizationId)) throw new Error("Organizacao nao autorizada.");
    const entity = this.getLegalEntity(input.ownLegalEntityId);
    if (entity.organizationId !== input.organizationId) throw new Error("Empresa nao pertence a organizacao selecionada.");
    const warehouseName = input.warehouseName.trim();
    let warehouseCnpj = this.onlyDigits(input.warehouseCnpj ?? "") || null;
    const productDescription = input.productDescription.trim();
    const reason = input.reason.trim();
    const rawQuantity = input.quantity.trim().replace(/\s/g, "");
    const enteredQuantity = Number(rawQuantity.includes(",") ? rawQuantity.replace(/\./g, "").replace(",", ".") : rawQuantity);
    if (!warehouseName || !productDescription || !reason) throw new Error("Informe armazem, produto e motivo do ajuste.");
    if (!warehouseCnpj) {
      const knownCnpjs = this.db.prepare(`
        SELECT DISTINCT warehouse_cnpj
        FROM warehouse_movements
        WHERE organization_id = ? AND own_legal_entity_id = ?
          AND LOWER(TRIM(warehouse_name)) = LOWER(TRIM(?))
          AND COALESCE(warehouse_cnpj, '') <> ''
      `).all(input.organizationId, input.ownLegalEntityId, warehouseName) as Array<{ warehouse_cnpj: string }>;
      if (knownCnpjs.length === 1) warehouseCnpj = this.onlyDigits(knownCnpjs[0].warehouse_cnpj) || null;
    }
    if (!warehouseCnpj || warehouseCnpj.length !== 14) throw new Error("Informe o CNPJ completo do armazem. Ele e a chave usada para vincular ajustes e futuras NF-e.");
    if (!Number.isFinite(enteredQuantity) || enteredQuantity < 0 || (input.adjustmentMode !== "SET_BALANCE" && enteredQuantity === 0)) throw new Error("Informe uma quantidade valida.");
    const requestedKg = input.unit === "SACK" ? enteredQuantity * 60 : enteredQuantity;
    const productFamily = this.warehouseProductFamily(productDescription);
    const existingBalance = this.warehouseBalanceRows(input.organizationId, input.ownLegalEntityId).find((row) =>
      row.warehouseCnpj === warehouseCnpj && (productFamily
        ? this.warehouseProductFamily(row.productDescription) === productFamily
        : row.productDescription.trim().localeCompare(productDescription, undefined, { sensitivity: "base" }) === 0)
    );
    const currentKg = existingBalance?.quantityKg ?? 0;
    const canonicalWarehouseName = existingBalance?.warehouseName ?? warehouseName;
    const canonicalWarehouseCnpj = existingBalance?.warehouseCnpj ?? warehouseCnpj;
    const canonicalProductDescription = existingBalance?.productDescription ?? productDescription;
    const deltaKg = input.adjustmentMode === "SET_BALANCE"
      ? requestedKg - currentKg
      : input.adjustmentMode === "ADD" ? requestedKg : -requestedKg;
    if (Math.abs(deltaKg) < 0.0001) throw new Error("O saldo informado ja e o saldo atual; nenhum ajuste foi necessario.");
    if (input.adjustmentMode === "REMOVE" && currentKg + deltaKg < -0.0001) throw new Error("A retirada deixaria o estoque armazenado negativo.");
    const id = randomUUID();
    const now = new Date().toISOString();
    const movementType = deltaKg > 0 ? "DEPOSIT" : "RETURN";
    const sourceQuantity = input.unit === "SACK" ? Math.abs(deltaKg) / 60 : Math.abs(deltaKg);
    this.db.prepare(`
      INSERT INTO warehouse_movements (
        id, organization_id, own_legal_entity_id, access_key, item_number, document_number, series, issue_date,
        warehouse_name, warehouse_cnpj, product_description, cfop, movement_type, movement_kind,
        quantity_kg_decimal, source_unit, source_quantity_decimal, referenced_document_number, reference_text,
        status, notes, origin, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, '1', 'AJUSTE', NULL, ?, ?, ?, ?, 'AJUSTE', ?, 'PHYSICAL', ?, ?, ?, NULL, NULL, 'ACTIVE', ?, 'MANUAL', ?, ?, ?)
    `).run(
      id, input.organizationId, input.ownLegalEntityId, `MANUAL-${id}`, input.issueDate,
      canonicalWarehouseName, canonicalWarehouseCnpj, canonicalProductDescription, movementType, compactDecimal(Math.abs(deltaKg)),
      input.unit === "SACK" ? "SC" : "KG", compactDecimal(sourceQuantity), reason, actorUserId, now, now
    );
    const row = this.db.prepare(`
      SELECT wm.*, le.trade_name AS own_legal_entity_name
      FROM warehouse_movements wm JOIN legal_entities le ON le.id = wm.own_legal_entity_id WHERE wm.id = ?
    `).get(id) as DbRecord;
    return this.mapWarehouseMovement(row);
  }

  private mapWarehouseMovement(row: DbRecord): WarehouseMovement {
    return {
      id: String(row.id), organizationId: String(row.organization_id), ownLegalEntityId: String(row.own_legal_entity_id),
      ownLegalEntityName: String(row.own_legal_entity_name ?? ""), accessKey: String(row.access_key), itemNumber: String(row.item_number),
      documentNumber: String(row.document_number), series: this.stringOrNull(row.series), issueDate: String(row.issue_date),
      warehouseName: String(row.warehouse_name), warehouseCnpj: this.stringOrNull(row.warehouse_cnpj), productDescription: String(row.product_description),
      cfop: String(row.cfop), movementType: row.movement_type as WarehouseMovement["movementType"], movementKind: row.movement_kind as WarehouseMovement["movementKind"],
      quantityKg: String(row.quantity_kg_decimal), sourceUnit: String(row.source_unit), sourceQuantity: String(row.source_quantity_decimal),
      referencedDocumentNumber: this.stringOrNull(row.referenced_document_number), referenceText: this.stringOrNull(row.reference_text),
      status: row.status as WarehouseMovement["status"], notes: this.stringOrNull(row.notes),
      origin: (row.origin ?? "XML") as WarehouseMovement["origin"], createdByUserId: this.stringOrNull(row.created_by_user_id),
      createdAt: String(row.created_at), updatedAt: String(row.updated_at)
    };
  }

  private importWarehouseDocumentIfRecognized(job: XmlImportJob, file: XmlImportFile, extracted: Record<string, unknown>): boolean {
    if (!this.tableExists("warehouse_movements") || !file.accessKey) return false;
    const warehouseCfops: Record<string, { type: "DEPOSIT" | "RETURN"; kind: "PHYSICAL" | "SYMBOLIC" }> = {
      "5905": { type: "DEPOSIT", kind: "PHYSICAL" }, "6905": { type: "DEPOSIT", kind: "PHYSICAL" },
      "5934": { type: "DEPOSIT", kind: "SYMBOLIC" }, "6934": { type: "DEPOSIT", kind: "SYMBOLIC" },
      "5906": { type: "RETURN", kind: "PHYSICAL" }, "6906": { type: "RETURN", kind: "PHYSICAL" },
      "5907": { type: "RETURN", kind: "SYMBOLIC" }, "6907": { type: "RETURN", kind: "SYMBOLIC" }
    };
    const items = (Array.isArray(extracted.items) ? extracted.items : []) as Array<Record<string, unknown>>;
    const classifiedItems = items.flatMap((item) => {
      const cfop = String(item.cfop ?? "").replace(/\D/g, "");
      const classification = warehouseCfops[cfop];
      return classification ? [{ item, cfop, classification }] : [];
    });
    if (!classifiedItems.length) return false;

    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const issuerCnpj = this.onlyDigits(String(issuer?.cnpjCpf ?? "")) || this.issuerCnpjFromAccessKey(file.accessKey) || "";
    const recipientCnpj = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    const ownEntities = this.listLegalEntities({ status: "all" }).filter((entity) => !this.isThirdPartyLegalEntity(entity, job.organizationId));
    const issuerOwn = ownEntities.find((entity) => entity.cnpj === issuerCnpj && entity.isActive);
    const recipientOwn = ownEntities.find((entity) => entity.cnpj === recipientCnpj && entity.isActive);
    const firstType = classifiedItems[0]?.classification.type;
    const ownEntity = firstType === "DEPOSIT" ? issuerOwn : recipientOwn;
    if (!ownEntity) return false;
    if (classifiedItems.some(({ classification }) => classification.type !== firstType)) {
      throw new Error("NF-e de armazem contem remessa e retorno no mesmo documento. Revise o XML manualmente.");
    }
    const warehouseParty = firstType === "DEPOSIT" ? recipient : issuer;
    const warehouseName = this.stringOrNull(warehouseParty?.legalName) ?? this.stringOrNull(warehouseParty?.tradeName) ?? "Armazem nao identificado";
    const warehouseCnpj = this.onlyDigits(String(warehouseParty?.cnpjCpf ?? "")) || null;
    const manualReferences = warehouseCnpj ? this.db.prepare(`
      SELECT warehouse_name, product_description
      FROM warehouse_movements
      WHERE organization_id = ? AND own_legal_entity_id = ? AND warehouse_cnpj = ?
        AND origin = 'MANUAL' AND status = 'ACTIVE'
      ORDER BY created_at DESC
    `).all(ownEntity.organizationId, ownEntity.id, warehouseCnpj) as Array<{ warehouse_name: string; product_description: string }> : [];
    const canonicalWarehouseName = manualReferences[0]?.warehouse_name ?? warehouseName;
    const manualProducts = new Map<string, string>();
    for (const reference of manualReferences) {
      const family = this.warehouseProductFamily(reference.product_description);
      const key = family ?? `TEXT:${reference.product_description.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase()}`;
      manualProducts.set(key, reference.product_description);
    }
    const additionalInfo = extracted.additionalInfo as Record<string, unknown> | undefined;
    const referenceText = [this.stringOrNull(additionalInfo?.complementary), ...classifiedItems.map(({ item }) => this.stringOrNull(item.additionalInfo))]
      .filter((value): value is string => Boolean(value)).join(" | ") || null;
    const referencedKeys = (Array.isArray(extracted.referencedAccessKeys) ? extracted.referencedAccessKeys : []).map(String).filter((key) => /^\d{44}$/.test(key));
    const referencedByKey = referencedKeys[0]?.slice(25, 34).replace(/^0+/, "") || null;
    const referencedByTextMatch = referenceText?.match(
      /\b(?:REF(?:ERENTE)?\.?\s*)?(?:NF-?E|NF)(?:\s+(?:DE\s+)?(?:REMESSA|ORIGEM))?\s*(?:N[º°.]?\s*)?[:#º°.\-\s]*(\d(?:[\d.]*\d)?)/i
    )?.[1] ?? null;
    // DANFEs frequentemente imprimem o numero com separador de milhar (ex.:
    // "REF. NF-e REMESSA 1.344 (PARTE)"). O numero fiscal armazenado nao
    // possui pontuacao, portanto normalizamos antes de vincular o retorno.
    const referencedByText = referencedByTextMatch ? referencedByTextMatch.replace(/\D/g, "") || null : null;
    const referencedDocumentNumber = referencedByKey ?? referencedByText;
    const now = new Date().toISOString();
    const canceled = Boolean(this.db.prepare(`
      SELECT 1 FROM fiscal_document_events
      WHERE access_key = ? AND event_type = 'CANCELLATION' AND status_code IN ('135','155') AND COALESCE(protocol_number, '') <> ''
      LIMIT 1
    `).get(file.accessKey));
    const upsert = this.db.prepare(`
      INSERT INTO warehouse_movements (
        id, organization_id, own_legal_entity_id, access_key, item_number, document_number, series, issue_date,
        warehouse_name, warehouse_cnpj, product_description, cfop, movement_type, movement_kind,
        quantity_kg_decimal, source_unit, source_quantity_decimal, referenced_document_number, reference_text,
        status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(access_key, item_number) DO UPDATE SET
        organization_id = excluded.organization_id,
        own_legal_entity_id = excluded.own_legal_entity_id,
        document_number = excluded.document_number,
        series = excluded.series,
        issue_date = excluded.issue_date,
        warehouse_name = excluded.warehouse_name,
        warehouse_cnpj = excluded.warehouse_cnpj,
        product_description = excluded.product_description,
        cfop = excluded.cfop,
        movement_type = excluded.movement_type,
        movement_kind = excluded.movement_kind,
        quantity_kg_decimal = excluded.quantity_kg_decimal,
        source_unit = excluded.source_unit,
        source_quantity_decimal = excluded.source_quantity_decimal,
        referenced_document_number = excluded.referenced_document_number,
        reference_text = excluded.reference_text,
        status = excluded.status,
        notes = excluded.notes,
        updated_at = excluded.updated_at
    `);
    for (const { item, cfop, classification } of classifiedItems) {
      const rawProductDescription = String(item.description ?? "Cafe");
      const productFamily = this.warehouseProductFamily(rawProductDescription);
      const canonicalProductDescription = productFamily
        ? manualProducts.get(productFamily) ?? rawProductDescription
        : manualProducts.size === 1 ? [...manualProducts.values()][0] : rawProductDescription;
      const commercialUnit = String(item.commercialUnit ?? "");
      const taxableUnit = String(item.taxableUnit ?? "");
      const commercialQuantity = String(item.commercialQuantity ?? "0");
      const taxableQuantity = String(item.taxableQuantity ?? "0");
      let sourceUnit = taxableUnit || commercialUnit;
      let sourceQuantity = taxableQuantity || commercialQuantity;
      let quantityKg = 0;
      if (isXmlKgUnit(taxableUnit) && decimalNumber(taxableQuantity) > 0) {
        quantityKg = decimalNumber(taxableQuantity);
      } else if (isXmlKgUnit(commercialUnit)) {
        sourceUnit = commercialUnit; sourceQuantity = commercialQuantity; quantityKg = decimalNumber(commercialQuantity);
      } else if (isXmlSackUnit(commercialUnit)) {
        sourceUnit = commercialUnit; sourceQuantity = commercialQuantity; quantityKg = decimalNumber(commercialQuantity) * 60;
      } else if (isXmlTonUnit(commercialUnit)) {
        sourceUnit = commercialUnit; sourceQuantity = commercialQuantity; quantityKg = decimalNumber(commercialQuantity) * 1000;
      }
      if (!(quantityKg > 0)) throw new Error(`Quantidade da nota ${String(extracted.number ?? "")} item ${String(item.itemNumber ?? "")} nao pode ser convertida para kg.`);
      const needsReference = classification.kind === "SYMBOLIC" && !referencedDocumentNumber;
      const status = canceled ? "CANCELED" : needsReference ? "PENDING_REVIEW" : "ACTIVE";
      upsert.run(
        deterministicUuid("warehouseMovement", file.accessKey, String(item.itemNumber ?? "1")),
        ownEntity.organizationId, ownEntity.id, file.accessKey, String(item.itemNumber ?? "1"), String(extracted.number ?? ""),
        this.stringOrNull(extracted.series), String(extracted.issuedAt ?? new Date().toISOString().slice(0, 10)), canonicalWarehouseName, warehouseCnpj,
        canonicalProductDescription, cfop, classification.type, classification.kind, compactDecimal(quantityKg),
        sourceUnit || "NAO_INFORMADA", sourceQuantity, referencedDocumentNumber, referenceText, status,
        needsReference ? "Referencia da remessa original nao identificada automaticamente; conferir manualmente." : null, now, now
      );
    }
    this.db.prepare("UPDATE xml_import_files SET status = 'IMPORTED', error_code = NULL, error_message = NULL, updated_at = ? WHERE id = ?").run(now, file.id);
    this.db.prepare("UPDATE xml_import_jobs SET imported_notes = imported_notes + 1 WHERE id = ?").run(job.id);
    return true;
  }

  private processXmlImportFile(job: XmlImportJob, file: XmlImportFile, resolution: Record<string, unknown>, fileResolution: Record<string, unknown> = {}): void {
    if (!file.extractedDataJson) throw new Error("Arquivo XML sem dados extraidos.");
    const extracted = JSON.parse(file.extractedDataJson) as Record<string, unknown>;
    if (file.xmlType.startsWith("EVENT_")) {
      this.importFiscalEvent(job, file, extracted);
      return;
    }
    if (file.xmlType === "UNKNOWN") throw new Error("XML nao reconhecido como NF-e.");
    if (this.importWarehouseDocumentIfRecognized(job, file, extracted)) return;
    if (file.accessKey) {
      const existing = this.db.prepare("SELECT id FROM fiscal_documents WHERE access_key = ?").get(file.accessKey) as { id: string } | undefined;
      if (existing) {
        const existingDetail = this.getFiscalDocument(existing.id);
        const primaryOperation = existingDetail.operations.find((operation) => operation.status !== "CANCELED");
        const existingOwnEntity = this.getLegalEntity(existingDetail.document.ownLegalEntityId);
        const explicitSecondaryPartnerId = typeof resolution.secondaryPartnerId === "string" ? resolution.secondaryPartnerId : null;
        const autoSecondary = explicitSecondaryPartnerId || !primaryOperation || existingDetail.document.secondaryResponsiblePartnerId || this.isThirdPartyLegalEntity(existingOwnEntity, existingDetail.document.organizationId)
          ? null
          : this.resolveTriangulatedSecondaryPartner(extracted, existingDetail.document.responsiblePartnerId, primaryOperation.operationType, existingDetail.document.organizationId);
        const secondaryPartnerId = explicitSecondaryPartnerId ?? autoSecondary?.partnerId ?? null;
        if (secondaryPartnerId && !existingDetail.document.secondaryResponsiblePartnerId) {
          this.completeFiscalDocumentTriangulation(existing.id, { secondaryResponsiblePartnerId: secondaryPartnerId });
        }
        this.mergeXmlIntoExisting(file.id, "Preencher XML em nota existente sem sobrescrever campos internos.");
        return;
      }
    }
    const own = this.resolveOwnLegalEntityForXml(job.organizationId, extracted, resolution);
    if (!own.ownLegalEntityId) throw new Error(own.errorMessage ?? "CNPJ proprio nao identificado.");
    const ownEntity = this.getLegalEntity(own.ownLegalEntityId);
    const isThirdPartyDocument = this.isThirdPartyLegalEntity(ownEntity, job.organizationId);
    const documentOrganizationId = isThirdPartyDocument ? job.organizationId : ownEntity.organizationId;
    const explicitClientPartnerId = typeof resolution.clientPartnerId === "string" ? resolution.clientPartnerId : null;
    const autoMatchedPartnerId = explicitClientPartnerId ? null : this.resolveCounterpartyPartnerForXml(documentOrganizationId, extracted, own.ownLegalEntityId, own.direction);
    const responsiblePartnerId = explicitClientPartnerId ?? autoMatchedPartnerId;
    if (!responsiblePartnerId) {
      this.db.prepare("UPDATE xml_import_files SET status = 'PENDING_REVIEW', error_code = NULL, error_message = ?, updated_at = ? WHERE id = ?")
        .run("Cliente solicitante nao identificado com seguranca. A empresa pode atender varios clientes. Escolha o responsavel desta nota e reprocesse.", new Date().toISOString(), file.id);
      return;
    }
    const explicitFileScope = fileResolution.operationScope === "INTERNAL" || fileResolution.operationScope === "EXTERNAL" ? fileResolution.operationScope : null;
    const inferredOperationScope = this.inferOperationScopeForXml(extracted, own.ownLegalEntityId, own.direction);
    const defaultScope = resolution.operationScope === "INTERNAL" || resolution.operationScope === "EXTERNAL" ? resolution.operationScope : null;
    const operationScope = inferredOperationScope ?? explicitFileScope ?? defaultScope;
    const createOperations = resolution.createOperations !== false;
    const operationType = resolution.operationType === "PURCHASE" || resolution.operationType === "SALE" ? resolution.operationType : own.operationType;
    // Nota triangulada: nem emitente nem destinatario e' CNPJ proprio, e os
    // dois lados resolvem pra parceiros com papeis opostos (ex: fornecedor +
    // corretor do comprador final) -- ver resolveTriangulatedSecondaryPartner.
    // Se o revisor manual ja indicou o parceiro secundario (resolution.secondaryPartnerId),
    // usa esse em vez de tentar detectar de novo.
    const explicitSecondaryPartnerId = typeof resolution.secondaryPartnerId === "string" ? resolution.secondaryPartnerId : null;
    // Uma emissora marcada como TERC-XML representa uma nota terceirizada de
    // cobranca. Mesmo que o CNPJ dela tambem esteja ligado a um fornecedor,
    // nao deve virar automaticamente uma nota triangulada com perna de compra.
    const autoSecondary = explicitSecondaryPartnerId || isThirdPartyDocument
      ? null
      : this.resolveTriangulatedSecondaryPartner(extracted, responsiblePartnerId, operationType, documentOrganizationId);
    const secondaryResponsiblePartnerId = explicitSecondaryPartnerId ?? autoSecondary?.partnerId ?? null;
    const secondaryOperationType: "PURCHASE" | "SALE" | null = secondaryResponsiblePartnerId ? (operationType === "PURCHASE" ? "SALE" : "PURCHASE") : null;
    const pending: string[] = [];
    if (!operationScope) pending.push("UF da venda nao definida.");
    // Nota de terceiros (empresa propria e' so' intermediaria: nao e' emitente nem destinatario),
    // ou nota terceirizada: a contraparte que define a tarifa e' o destinatario (ex.: Futura
    // emitindo para Primavera). Senao a regra da Primavera nao casa e o emitente vira contraparte.
    const counterpartyIsRecipient = isThirdPartyDocument || this.ownIsNeitherPartyOfXml(extracted, own.ownLegalEntityId);
    // Empresa da nota ainda nao cadastrada: cadastra com os dados do XML em
    // Empresas/CNPJs, sem vincular a nenhum cliente (o site so' precisa reconhece-la).
    const counterpartyLegalEntityId = (counterpartyIsRecipient
      ? this.resolveRecipientLegalEntityForXml(extracted)
      : this.resolveCounterpartyLegalEntityForXml(extracted, own.ownLegalEntityId, own.direction))
      // So' quando a nossa empresa e' emitente ou destinataria: em nota triangulada
      // ou terceirizada a outra ponta nao e' necessariamente empresa do responsavel.
      ?? (counterpartyIsRecipient ? null : this.ensurePartnerLegalEntityFromXmlParty(
        documentOrganizationId,
        this.resolveXmlCounterparty(extracted, own.ownLegalEntityId, own.direction).party
      ));
    const totals = extracted.totals as Record<string, unknown> | undefined;
    const doc = this.createFiscalDocument({
      organizationId: documentOrganizationId,
      ownLegalEntityId: own.ownLegalEntityId,
      responsiblePartnerId,
      partnerLegalEntityId: counterpartyLegalEntityId,
      secondaryResponsiblePartnerId,
      secondaryOperationType,
      operationType,
      accessKey: file.accessKey,
      documentNumber: String(extracted.number ?? ""),
      series: extracted.series ? String(extracted.series) : null,
      issueDate: String(extracted.issuedAt ?? new Date().toISOString().slice(0, 10)),
      totalAmountCents: Number(totals?.invoiceAmountCents ?? 0),
      hasPendingIssues: pending.length > 0,
      pendingNotes: pending.length ? pending.join(" ") : null,
      contractNumber: typeof fileResolution.contractNumber === "string" ? fileResolution.contractNumber : (typeof resolution.contractNumber === "string" ? resolution.contractNumber : this.stringOrNull(extracted.contractNumber)),
      billingObservations: typeof fileResolution.billingObservations === "string" ? fileResolution.billingObservations : (typeof resolution.billingObservations === "string" ? resolution.billingObservations : this.stringOrNull(extracted.lotReference)),
      freightDaeReference: typeof fileResolution.freightDaeReference === "string" ? fileResolution.freightDaeReference : (typeof resolution.freightDaeReference === "string" ? resolution.freightDaeReference : null),
      freightDaeAmountCents: typeof fileResolution.freightDaeAmountCents === "number" ? fileResolution.freightDaeAmountCents : (typeof resolution.freightDaeAmountCents === "number" ? resolution.freightDaeAmountCents : 0),
      invoiceDaeReference: typeof fileResolution.invoiceDaeReference === "string" ? fileResolution.invoiceDaeReference : null,
      invoiceDaeAmountCents: typeof fileResolution.invoiceDaeAmountCents === "number" ? fileResolution.invoiceDaeAmountCents : 0,
      hasFinancialService: typeof fileResolution.hasFinancialService === "boolean" ? fileResolution.hasFinancialService : resolution.hasFinancialService === true,
      notes: [String(extracted.nature ?? ""), isThirdPartyDocument ? "Nota terceirizada: entra apenas em cobrancas, nao em fechamento de negocio." : "", secondaryResponsiblePartnerId ? "Nota triangulada: gera compra e venda a partir da mesma remessa." : ""].filter(Boolean).join(" | ")
    });
    const protocol = extracted.protocol as Record<string, unknown> | undefined;
    this.db.prepare(`UPDATE fiscal_documents SET source = 'XML', xml_file_path = ?, xml_file_hash = ?, protocol_number = ?, protocol_date = ?, authorization_status_code = ?, authorization_status_message = ?, xml_import_job_id = ?, direction = ?, fiscal_snapshot_json = ?, updated_at = ? WHERE id = ?`)
      .run(file.storedFilePath, file.fileHash, protocol?.number ?? null, protocol?.receivedAt ?? null, protocol?.statusCode ?? null, protocol?.statusMessage ?? null, job.id, own.direction, file.extractedDataJson, new Date().toISOString(), doc.document.id);
    let createdOperations = 0;
    const itemWarnings: string[] = [];
    const items = Array.isArray(extracted.items) ? extracted.items as Array<Record<string, unknown>> : [];
    items.forEach((xmlItem) => {
      const productAlias = this.resolveProductAlias(documentOrganizationId, {
        sourceProductCode: this.stringOrNull(xmlItem.productCode),
        sourceDescription: String(xmlItem.description ?? ""),
        ncm: this.stringOrNull(xmlItem.ncm)
      });
      const referencedProductId = this.resolveProductFromReferencedXml(extracted);
      const describedCoffeeProductId = referencedProductId
        ? this.resolveCoffeeProductWhenReferenceConflicts(documentOrganizationId, xmlItem, referencedProductId)
        : null;
      // Arábica/Conilon escrito no próprio item do XML. Vem antes do produto
      // padrao da tela: o padrao era o primeiro da lista ("ACRESCIMO DE PESO")
      // e notas comuns de café entravam com esse produto.
      const itemCoffeeProductId = this.resolveCoffeeProductFromDescription(documentOrganizationId, xmlItem.description, xmlItem.commercialUnit)?.id ?? null;
      // Ordem de prioridade:
      // 1. alias especifico do produto do XML;
      // 2. Arábica/Conilon descrito no próprio item quando a referência aponta
      //    incorretamente para "ACRESCIMO DE PESO";
      // 3. produto herdado da NF-e referenciada;
      // 4. produto padrao selecionado na tela de importacao -- mas, se o item
      //    diz Arábica/Conilon, usa esse café no lugar do padrao. Sem padrao
      //    escolhido a nota continua pendente para revisao, como antes.
      const defaultProductId = typeof resolution.productId === "string" && resolution.productId ? resolution.productId : null;
      const productId = productAlias?.productId
        ?? describedCoffeeProductId
        ?? referencedProductId
        ?? (defaultProductId ? itemCoffeeProductId ?? defaultProductId : null);
      const product = productId ? this.getProduct(productId) : null;
      const sacks = this.resolveSacksForXmlItem(xmlItem, product, resolution);
      const item = this.addFiscalDocumentItem({
        fiscalDocumentId: doc.document.id,
        productId,
        description: String(xmlItem.description ?? "Item XML"),
        quantity: String(xmlItem.commercialQuantity ?? "0"),
        unit: this.mapXmlUnit(String(xmlItem.commercialUnit ?? "")),
        unitPriceDecimal: String(xmlItem.commercialUnitValue ?? "0"),
        totalAmountCents: Number(xmlItem.totalAmountCents ?? 0),
        sacksQuantity: sacks
      });
      if (createOperations && operationScope && productId && sacks) {
        const operation = this.addOperation({
          fiscalDocumentId: doc.document.id,
          fiscalDocumentItemId: item.id,
          ownLegalEntityId: own.ownLegalEntityId as string,
          responsiblePartnerId,
          productId,
          operationType,
          operationScope,
          operationDate: doc.document.issueDate,
          quantitySacks: sacks,
          manualRateValueCents: typeof resolution.manualRateValueCents === "number" ? resolution.manualRateValueCents : null,
          manualOverrideReason: typeof resolution.manualOverrideReason === "string" ? resolution.manualOverrideReason : null,
          notes: "Operacao criada a partir de XML"
        });
        this.db.prepare("UPDATE operations SET source = 'XML', xml_import_job_id = ?, classification_rule_id = ? WHERE id = ?").run(job.id, resolution.classificationRuleId ?? null, operation.id);
        createdOperations += 1;
        const packaging = isPackagingXmlItem(xmlItem);
        if (packaging) {
          // O valor por unidade e' informado depois, no lancamento da nota; ate la ela fica pendente.
          this.db.prepare("UPDATE operations SET service_rate_rule_id = NULL, applied_rate_value_cents = 0, service_amount_cents = 0, rate_was_manually_overridden = 1, manual_rate_value_cents = 0, manual_override_reason = ? WHERE id = ?")
            .run(PACKAGING_OVERRIDE_PREFIX, operation.id);
          if (!itemWarnings.includes(PACKAGING_PENDING_NOTE)) itemWarnings.push(PACKAGING_PENDING_NOTE);
        }
        if (secondaryResponsiblePartnerId && secondaryOperationType && !packaging) {
          const secondaryPartnerLegalEntity = this.listPartnerLegalEntities(secondaryResponsiblePartnerId).find((entity) => entity.isPrimary && entity.isActive)
            ?? this.listPartnerLegalEntities(secondaryResponsiblePartnerId).find((entity) => entity.isActive)
            ?? null;
          const secondaryOperation = this.addOperation({
            fiscalDocumentId: doc.document.id,
            fiscalDocumentItemId: item.id,
            ownLegalEntityId: own.ownLegalEntityId as string,
            responsiblePartnerId: secondaryResponsiblePartnerId,
            productId,
            operationType: secondaryOperationType,
            operationScope,
            operationDate: doc.document.issueDate,
            quantitySacks: sacks,
            manualRateValueCents: null,
            manualOverrideReason: null,
            notes: "Segunda perna (nota triangulada) criada a partir de XML",
            counterpartyPartnerLegalEntityId: secondaryPartnerLegalEntity?.id ?? null
          });
          this.db.prepare("UPDATE operations SET source = 'XML', xml_import_job_id = ?, classification_rule_id = ? WHERE id = ?").run(job.id, resolution.classificationRuleId ?? null, secondaryOperation.id);
          createdOperations += 1;
        }
      } else if (createOperations && operationScope) {
        if (this.isXmlValueAdditionItem(xmlItem)) return;
        const label = String(xmlItem.description ?? "Item XML");
        if (!productId) itemWarnings.push(`"${label}": produto nao identificado, operacao nao criada.`);
        else if (!sacks) itemWarnings.push(`"${label}": unidade "${String(xmlItem.commercialUnit ?? "")}" nao reconhecida (nao e saca/kg/ton/big bag), operacao nao criada.`);
      }
    });
    this.linkPendingFiscalDocumentEvents(file.accessKey ?? "");
    this.db.prepare("UPDATE xml_import_files SET status = 'IMPORTED', fiscal_document_id = ?, updated_at = ? WHERE id = ?").run(doc.document.id, new Date().toISOString(), file.id);
    this.db.prepare("UPDATE xml_import_jobs SET imported_notes = imported_notes + 1, created_operations = created_operations + ?, items_without_operation = items_without_operation + ? WHERE id = ?").run(createdOperations, itemWarnings.length, job.id);
    if (itemWarnings.length) {
      this.db.prepare("UPDATE fiscal_documents SET status = CASE WHEN status = 'CANCELED' THEN status ELSE 'PENDING' END, has_pending_issues = 1, pending_notes = COALESCE(pending_notes || ' ', '') || ?, updated_at = ? WHERE id = ?")
        .run(itemWarnings.join(" "), new Date().toISOString(), doc.document.id);
    }
    const importedDocument = this.getFiscalDocument(doc.document.id).document;
    if (!pending.length && !itemWarnings.length && createdOperations > 0 && importedDocument.status !== "CANCELED"
      && JSON.parse(job.settingsJson).reviewBeforeConfirm !== true && (!this.documentRequiresContract(importedDocument) || importedDocument.contractNumber)) {
      this.confirmFiscalDocument(doc.document.id);
    }
  }

  private documentRequiresContract(document: FiscalDocument): boolean {
    return [document.responsiblePartnerId, document.secondaryResponsiblePartnerId].some((id) => id && this.getBusinessPartner(id).requiresContract);
  }

  private importFiscalEvent(job: XmlImportJob, file: XmlImportFile, extracted: Record<string, unknown>): void {
    if (!file.accessKey) throw new Error("Evento fiscal sem chave de acesso.");
    const eventType = file.xmlType === "EVENT_CANCELLATION" ? "CANCELLATION" : file.xmlType === "EVENT_CORRECTION_LETTER" ? "CORRECTION_LETTER" : "OTHER";
    const document = this.db.prepare("SELECT id FROM fiscal_documents WHERE access_key = ?").get(file.accessKey) as { id: string } | undefined;
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO fiscal_document_events (
      id, organization_id, fiscal_document_id, access_key, event_type, sequence_number, event_date, protocol_number,
      status_code, status_message, correction_text, xml_file_path, file_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, job.organizationId, document?.id ?? null, file.accessKey, eventType, String(extracted.sequenceNumber ?? "1"), extracted.eventDate ?? null, extracted.protocolNumber ?? null, extracted.statusCode ?? null, extracted.statusMessage ?? null, extracted.correctionText ?? null, file.storedFilePath, file.fileHash, now);
    // Nota de estorno (xmlNfeService) chega como cancelamento da nota referenciada; o motivo diz qual nota estornou.
    const cancelReason = extracted.rawEventCode === "ESTORNO" && extracted.statusMessage
      ? String(extracted.statusMessage)
      : `Cancelamento XML protocolo ${String(extracted.protocolNumber ?? "")}`.trim();
    if (eventType === "CANCELLATION" && document?.id && ["135", "155"].includes(String(extracted.statusCode ?? "")) && extracted.protocolNumber) {
      this.cancelFiscalDocument(document.id, cancelReason);
    }
    if (eventType === "CANCELLATION" && ["135", "155"].includes(String(extracted.statusCode ?? "")) && extracted.protocolNumber && this.tableExists("warehouse_movements")) {
      this.db.prepare("UPDATE warehouse_movements SET status = 'CANCELED', notes = COALESCE(notes || ' ', '') || ?, updated_at = ? WHERE access_key = ?")
        .run(cancelReason, now, file.accessKey);
    }
    this.db.prepare("UPDATE xml_import_files SET status = 'IMPORTED', fiscal_document_event_id = ?, fiscal_document_id = ?, updated_at = ? WHERE id = ?").run(id, document?.id ?? null, now, file.id);
    this.db.prepare("UPDATE xml_import_jobs SET imported_events = imported_events + 1 WHERE id = ?").run(job.id);
  }

  private resolveOwnLegalEntityForXml(
    organizationId: string,
    extracted: Record<string, unknown>,
    resolution: Record<string, unknown>
  ): { ownLegalEntityId: string | null; direction: "INBOUND" | "OUTBOUND" | "UNKNOWN"; operationType: "PURCHASE" | "SALE"; isThirdParty?: boolean; errorMessage?: string } {
    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const accessKeyIssuerDoc = this.issuerCnpjFromAccessKey(this.stringOrNull(extracted.accessKey));
    const issuerDoc = this.onlyDigits(String(issuer?.cnpjCpf ?? "")) || accessKeyIssuerDoc || "";
    const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    const allEntities = this.listLegalEntities({ status: "all" });
    if (typeof resolution.ownLegalEntityId === "string") {
      const selectedOwn = allEntities.find((entity) => entity.id === resolution.ownLegalEntityId);
      if (!selectedOwn || !this.isOrganizationAllowed(selectedOwn.organizationId)) throw new Error("CNPJ proprio selecionado nao autorizado.");
      if (!selectedOwn.isActive) throw new Error("CNPJ proprio selecionado esta inativo.");
      if (selectedOwn.cnpj && selectedOwn.cnpj !== issuerDoc && selectedOwn.cnpj !== recipientDoc) {
        const ownIssuerMatch = allEntities.find((entity) => entity.cnpj === issuerDoc && !this.isThirdPartyLegalEntity(entity, organizationId));
        const ownRecipientMatch = allEntities.find((entity) => entity.cnpj === recipientDoc && !this.isThirdPartyLegalEntity(entity, organizationId));
        if (ownIssuerMatch) return { ownLegalEntityId: ownIssuerMatch.id, direction: "OUTBOUND", operationType: "SALE" };
        if (ownRecipientMatch) return { ownLegalEntityId: ownRecipientMatch.id, direction: "INBOUND", operationType: "PURCHASE" };
        if (this.findSupplierPartnerIdByCnpj(issuerDoc)) {
          return { ownLegalEntityId: selectedOwn.id, direction: "INBOUND", operationType: "PURCHASE" };
        }
        const thirdParty = this.getOrCreateThirdPartyLegalEntityFromXml(organizationId, issuer ?? recipient, selectedOwn);
        return { ownLegalEntityId: thirdParty.id, direction: "OUTBOUND", operationType: "SALE", isThirdParty: true };
      }
      if (selectedOwn.cnpj && selectedOwn.cnpj === issuerDoc) return { ownLegalEntityId: selectedOwn.id, direction: "OUTBOUND", operationType: "SALE" };
      if (selectedOwn.cnpj && selectedOwn.cnpj === recipientDoc) return { ownLegalEntityId: selectedOwn.id, direction: "INBOUND", operationType: "PURCHASE" };
      return { ownLegalEntityId: selectedOwn.id, direction: "UNKNOWN", operationType: "SALE" };
    }
    const issuerOwn = allEntities.find((entity) => entity.cnpj === issuerDoc && !this.isThirdPartyLegalEntity(entity, organizationId));
    const recipientOwn = allEntities.find((entity) => entity.cnpj === recipientDoc && !this.isThirdPartyLegalEntity(entity, organizationId));
    if (issuerOwn && !issuerOwn.isActive) throw new Error("CNPJ proprio emitente esta inativo.");
    if (recipientOwn && !recipientOwn.isActive) throw new Error("CNPJ proprio destinatario esta inativo.");
    if (issuerOwn) return { ownLegalEntityId: issuerOwn.id, direction: "OUTBOUND", operationType: "SALE" };
    if (recipientOwn) return { ownLegalEntityId: recipientOwn.id, direction: "INBOUND", operationType: "PURCHASE" };

    const organizationEntities = allEntities.filter((entity) => entity.organizationId === organizationId);
    const selectedOwnId = typeof resolution.ownLegalEntityId === "string" ? resolution.ownLegalEntityId : this.getInstallationProfile()?.defaultLegalEntityId;
    const selectedOwn = selectedOwnId ? allEntities.find((entity) => entity.id === selectedOwnId) ?? null : organizationEntities.find((entity) => entity.isActive) ?? null;
    if (!selectedOwn) {
      const issuerLabel = [issuerDoc || "sem CNPJ", this.stringOrNull(issuer?.state) ?? null, this.stringOrNull(issuer?.legalName) ?? null].filter(Boolean).join(" - ");
      const recipientLabel = [recipientDoc || "sem CNPJ", this.stringOrNull(recipient?.state) ?? null, this.stringOrNull(recipient?.legalName) ?? null].filter(Boolean).join(" - ");
      return {
        ownLegalEntityId: null,
        direction: "UNKNOWN",
        operationType: "SALE",
        errorMessage: `CNPJ proprio nao identificado. Cadastre o CNPJ proprio da empresa ou selecione a empresa/CNPJ correto. Emitente: ${issuerLabel || "-"}; Destinatario: ${recipientLabel || "-"}.`
      };
    }
    if (this.findSupplierPartnerIdByCnpj(issuerDoc)) {
      return { ownLegalEntityId: selectedOwn.id, direction: "INBOUND", operationType: "PURCHASE" };
    }
    const thirdParty = this.getOrCreateThirdPartyLegalEntityFromXml(organizationId, issuer ?? recipient, selectedOwn);
    return { ownLegalEntityId: thirdParty.id, direction: "OUTBOUND", operationType: "SALE", isThirdParty: true };
  }

  /**
   * Nota "triangulada": o emitente e' um fornecedor nosso (ex: Leo ES), mas a
   * nota em si foi emitida da empresa dele pra' OUTRA empresa (nem Villa nem
   * Grao & Grao aparecem no XML) -- comum quando o fornecedor entrega direto
   * pro comprador final. Sem essa checagem, cairia no fallback generico de
   * "nota terceirizada" (criaria uma empresa-placeholder e trataria como
   * venda) em vez de reconhecer como uma compra nossa do Leo, que e' o que
   * realmente aconteceu comercialmente.
   */
  // Nao filtra por organization_id: parceiros sao cadastrados uma vez e
  // usados nas duas empresas (Villa e Grao & Grao) -- e' assim que a propria
  // tela de Cadastros ja lista parceiros (listBusinessPartners sem filtro de
  // organizationId). Filtrar aqui por organizationId fazia essa busca falhar
  // sempre que o parceiro foi criado com a OUTRA empresa ativa, mesmo
  // aparecendo normalmente em Cadastros -- daí o CNPJ proprio escolhido na
  // importacao (ex: Grao & Grao) era descartado e a nota virava "terceirizada".
  private linkedPartnersForCompany(entityId: string): BusinessPartner[] {
    const rows = this.db.prepare(`SELECT DISTINCT bp.* FROM business_partners bp WHERE bp.id IN (
      SELECT business_partner_id FROM partner_legal_entities WHERE id = ?
      UNION SELECT business_partner_id FROM partner_company_links WHERE partner_legal_entity_id = ?
    )`).all(entityId, entityId) as DbRecord[];
    return rows.map((row) => mapBusinessPartner(row, this.getPartnerRoles(String(row.id)))).filter((partner) => this.isOrganizationAllowed(partner.organizationId));
  }

  private linkedPartnersByCnpj(cnpj: string): BusinessPartner[] {
    if (!cnpj || cnpj.length !== 14) return [];
    const entity = this.db.prepare("SELECT id FROM partner_legal_entities WHERE cnpj = ? AND is_active = 1").get(cnpj) as { id: string } | undefined;
    return entity ? this.linkedPartnersForCompany(entity.id).filter((partner) => partner.isActive) : [];
  }

  private findSupplierPartnerIdByCnpj(cnpj: string): string | null {
    const candidates = this.linkedPartnersByCnpj(cnpj).filter((partner) => partner.roles.includes("SUPPLIER"));
    return candidates.length === 1 ? candidates[0].id : null;
  }

  private findLinkedPartnerRolesByCnpj(cnpj: string): { businessPartnerId: string; roles: string[] } | null {
    const candidates = this.linkedPartnersByCnpj(cnpj);
    return candidates.length === 1 ? { businessPartnerId: candidates[0].id, roles: candidates[0].roles } : null;
  }

  /**
   * Nota triangulada de verdade: nem emitente nem destinatario e' CNPJ
   * proprio, e os dois lados resolvem pra empresas vinculadas a parceiros com
   * papeis OPOSTOS (ex: emitente = empresa do fornecedor Leo ES, destinatario
   * = empresa Primavera vinculada ao corretor Valani). Diferente do caso
   * `findSupplierPartnerIdByCnpj` acima (so' um lado resolve, vira uma
   * operacao so'), aqui os DOIS lados resolvem -- entao a nota deve gerar
   * duas operacoes independentes: uma de compra com o fornecedor, uma de
   * venda com o corretor/cliente, ambas sobre a mesma remessa.
   */
  private resolveTriangulatedSecondaryPartner(
    extracted: Record<string, unknown>,
    primaryPartnerId: string,
    primaryOperationType: "PURCHASE" | "SALE",
    contextOrganizationId?: string | null
  ): { partnerId: string; operationType: "PURCHASE" | "SALE" } | null {
    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const accessKeyIssuerDoc = this.issuerCnpjFromAccessKey(this.stringOrNull(extracted.accessKey));
    const issuerDoc = this.onlyDigits(String(issuer?.cnpjCpf ?? "")) || accessKeyIssuerDoc || "";
    const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    const ownCnpjs = new Set(this.listLegalEntities({ status: "all" }).filter((entity) => !this.isThirdPartyLegalEntity(entity, contextOrganizationId)).map((entity) => entity.cnpj).filter((cnpj): cnpj is string => Boolean(cnpj)));
    if ((issuerDoc && ownCnpjs.has(issuerDoc)) || (recipientDoc && ownCnpjs.has(recipientDoc))) return null;

    const secondaryOperationType: "PURCHASE" | "SALE" = primaryOperationType === "PURCHASE" ? "SALE" : "PURCHASE";
    const secondaryRole = secondaryOperationType === "PURCHASE" ? "SUPPLIER" : "CLIENT";
    const secondaryCnpj = secondaryOperationType === "PURCHASE" ? issuerDoc : recipientDoc;
    const candidates = this.linkedPartnersByCnpj(secondaryCnpj)
      .filter((partner) => partner.id !== primaryPartnerId && partner.roles.includes(secondaryRole));
    if (candidates.length !== 1) return null;
    const secondaryCandidate = { businessPartnerId: candidates[0].id };
    return { partnerId: secondaryCandidate.businessPartnerId, operationType: secondaryOperationType };
  }

  /**
   * Terceira = cadastro tecnico TERC-XML ou empresa de outro grupo (ver
   * src/shared/utils/companyGroups.ts). Sem contexto vale o grupo principal
   * (Villa e Grao): para eles a Prime continua terceira, como antes. Passe a
   * organizacao em que se opera para a Prime ser propria dentro dela.
   */
  private isThirdPartyLegalEntity(entity: Pick<LegalEntity, "documentPrefix" | "tradeName" | "legalName" | "organizationId">, contextOrganizationId?: string | null): boolean {
    if (entity.documentPrefix === "TERC-XML" || this.normalizeName(`${entity.tradeName} ${entity.legalName}`).includes("TERCEIRIZAD")) return true;
    return this.companyGroupOfOrganization(entity.organizationId) !== this.companyGroupOfOrganization(contextOrganizationId);
  }

  private organizationGroupCache: { at: number; map: Map<string, string> } | null = null;
  private organizationGroups(): Map<string, string> {
    if (this.organizationGroupCache && Date.now() - this.organizationGroupCache.at < 30_000) return this.organizationGroupCache.map;
    const map = new Map<string, string>();
    for (const row of this.db.prepare("SELECT id, company_group FROM organizations").all() as Array<{ id: string; company_group: string | null }>) {
      map.set(String(row.id), companyGroupOf({ companyGroup: row.company_group }));
    }
    this.organizationGroupCache = { at: Date.now(), map };
    return map;
  }

  private companyGroupOfOrganization(organizationId?: string | null): string {
    return (organizationId && this.organizationGroups().get(organizationId)) || PRINCIPAL_COMPANY_GROUP;
  }

  // Organizacoes do mesmo grupo: "todas as empresas" na Villa = Villa e Grao; na Prime = so' a Prime.
  private organizationIdsInGroupOf(organizationId?: string | null): string[] {
    const group = this.companyGroupOfOrganization(organizationId);
    return [...this.organizationGroups()].filter(([, value]) => value === group).map(([id]) => id);
  }

  private organizationScopeClause(column: string, organizationId: string, includeAllCompanies: boolean | undefined, params: unknown[]): string {
    if (!includeAllCompanies) {
      params.push(organizationId);
      return `AND ${column} = ?`;
    }
    const ids = this.organizationIdsInGroupOf(organizationId);
    params.push(...ids);
    return ids.length ? `AND ${column} IN (${ids.map(() => "?").join(", ")})` : "AND 0";
  }

  private getOrCreateThirdPartyLegalEntityFromXml(organizationId: string, party: Record<string, unknown> | undefined, fallbackOwn: LegalEntity): LegalEntity {
    const cnpj = this.onlyDigits(String(party?.cnpjCpf ?? ""));
    if (!cnpj || cnpj.length !== 14) throw new Error("Nota terceirizada sem CNPJ de emitente valido.");
    const existing = this.listLegalEntities({ status: "all" }).find((entity) => entity.cnpj === cnpj);
    if (existing) return existing;
    const legalName = this.stringOrNull(party?.legalName) ?? this.stringOrNull(party?.tradeName) ?? `Terceirizada ${cnpj}`;
    const tradeName = this.stringOrNull(party?.tradeName) ?? legalName;
    const partyState = this.stringOrNull(party?.state)?.toUpperCase() ?? "";
    const partyPostalCode = this.onlyDigits(String(party?.postalCode ?? ""));
    // Id deterministico (nao aleatorio) por CNPJ: se dois PCs importarem uma nota
    // do mesmo terceiro antes de sincronizar entre si, cada um cria essa
    // "empresa" terceirizada localmente -- com id aleatorio, os dois pushes
    // pra o Supabase colidiriam no indice unico de CNPJ (ids diferentes, mesmo
    // CNPJ). Com id deterministico os dois PCs geram o MESMO id, e o segundo
    // push vira um upsert inofensivo em vez de um conflito.
    return this.createLegalEntityLocalOnly({
      organizationId,
      legalName,
      tradeName,
      cnpj,
      stateRegistration: this.stringOrNull(party?.stateRegistration),
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: this.stringOrNull(party?.addressLine) ?? "Endereco nao informado",
      addressNumber: this.stringOrNull(party?.addressNumber) ?? "S/N",
      addressComplement: this.stringOrNull(party?.addressComplement),
      district: this.stringOrNull(party?.district) ?? "Nao informado",
      city: this.stringOrNull(party?.city) ?? fallbackOwn.city,
      state: (/^[A-Z]{2}$/.test(partyState) ? partyState : fallbackOwn.state) as LegalEntity["state"],
      postalCode: partyPostalCode.length === 8 ? partyPostalCode : fallbackOwn.postalCode || "00000000",
      documentPrefix: "TERC-XML",
      defaultBankName: null,
      defaultBankCode: null,
      defaultBankAgency: null,
      defaultBankAccount: null,
      defaultBankAccountType: null,
      defaultBankHolderName: null,
      defaultBankHolderDocument: null,
      defaultPixKey: null,
      defaultPixKeyType: null,
      defaultPaymentTerms: null,
      defaultDeliveryTerms: null,
      defaultConfirmationNotes: null,
      chargeBankName: null,
      chargeBankCode: null,
      chargeBankAgency: null,
      chargeBankAccount: null,
      chargeBankAccountType: null,
      chargeBankHolderName: null,
      chargeBankHolderDocument: null,
      chargePixKey: null,
      chargePixKeyType: null,
      isDraft: true,
      isActive: true
    }, deterministicUuid("thirdPartyLegalEntity", cnpj));
  }

  /**
   * Equivalente de getOrCreateThirdPartyLegalEntityFromXml, mas pra' nota
   * lancada manualmente (sem XML): usuario escolhe como "empresa emissora"
   * uma empresa/CNPJ ja' cadastrada em partner_legal_entities (que pode nem
   * ter corretor/cliente dono -- ver listUnlinkedPartnerLegalEntities) que
   * nao e' nenhum dos CNPJs proprios. Reusa o mesmo CNPJ pra' criar (ou
   * reaproveitar, se ja' existir) o "CNPJ emissor" que fiscal_documents
   * exige como own_legal_entity_id -- e' assim que a nota fica marcada como
   * terceirizada (ver isThirdPartyLegalEntity), igual uma nota terceirizada
   * importada de XML.
   */
  resolveIssuerLegalEntityFromPartner(organizationId: string, partnerLegalEntityId: string): LegalEntity {
    const partnerEntity = this.getPartnerLegalEntity(partnerLegalEntityId);
    if (!partnerEntity.cnpj || !isValidCnpj(partnerEntity.cnpj)) throw new Error("Empresa emissora sem CNPJ valido cadastrado.");
    const existing = this.listLegalEntities({ status: "all" }).find((entity) => entity.cnpj === partnerEntity.cnpj);
    if (existing) return existing;
    const fallbackOwn = this.listLegalEntities({ organizationId, status: "active" }).find((entity) => !this.isThirdPartyLegalEntity(entity, organizationId))
      ?? this.listLegalEntities({ status: "active" }).find((entity) => !this.isThirdPartyLegalEntity(entity, organizationId));
    if (!fallbackOwn) throw new Error("Nenhum CNPJ proprio cadastrado pra usar como referencia de endereco.");
    const partyState = partnerEntity.state?.toUpperCase() ?? "";
    return this.createLegalEntityLocalOnly({
      organizationId,
      legalName: partnerEntity.legalName,
      tradeName: partnerEntity.tradeName || partnerEntity.legalName,
      cnpj: partnerEntity.cnpj,
      stateRegistration: partnerEntity.stateRegistration,
      municipalRegistration: partnerEntity.municipalRegistration,
      email: partnerEntity.email,
      phone: partnerEntity.phone,
      addressLine: partnerEntity.addressLine ?? "Endereco nao informado",
      addressNumber: partnerEntity.addressNumber ?? "S/N",
      addressComplement: partnerEntity.addressComplement,
      district: partnerEntity.district ?? "Nao informado",
      city: partnerEntity.city ?? fallbackOwn.city,
      state: (/^[A-Z]{2}$/.test(partyState) ? partyState : fallbackOwn.state) as LegalEntity["state"],
      postalCode: partnerEntity.postalCode || fallbackOwn.postalCode || "00000000",
      documentPrefix: "TERC-XML",
      defaultBankName: null,
      defaultBankCode: null,
      defaultBankAgency: null,
      defaultBankAccount: null,
      defaultBankAccountType: null,
      defaultBankHolderName: null,
      defaultBankHolderDocument: null,
      defaultPixKey: null,
      defaultPixKeyType: null,
      defaultPaymentTerms: null,
      defaultDeliveryTerms: null,
      defaultConfirmationNotes: null,
      chargeBankName: null,
      chargeBankCode: null,
      chargeBankAgency: null,
      chargeBankAccount: null,
      chargeBankAccountType: null,
      chargeBankHolderName: null,
      chargeBankHolderDocument: null,
      chargePixKey: null,
      chargePixKeyType: null,
      isDraft: true,
      isActive: true
    }, deterministicUuid("thirdPartyLegalEntity", partnerEntity.cnpj));
  }

  private resolveCounterpartyPartnerForXml(organizationId: string, extracted: Record<string, unknown>, ownLegalEntityId: string, direction: "INBOUND" | "OUTBOUND" | "UNKNOWN"): string | null {
    const counterparty = this.resolveXmlCounterparty(extracted, ownLegalEntityId, direction);
    const counterpartyDoc = counterparty.documentNumber;
    const counterpartyParty = counterparty.party;
    const counterpartyTradeName = this.stringOrNull(counterpartyParty?.tradeName);
    const counterpartyLegalName = this.stringOrNull(counterpartyParty?.legalName);

    if (counterpartyDoc && counterpartyDoc.length === 14) {
      const candidates = this.linkedPartnersByCnpj(counterpartyDoc);
      if (candidates.length > 1) return null;
      if (candidates.length === 1) return candidates[0].id;
    }
    if (counterpartyTradeName) {
      const aliasMatch = this.resolvePartnerAlias(organizationId, counterpartyTradeName);
      if (aliasMatch) return aliasMatch.businessPartnerId;
    }
    if (counterpartyLegalName) {
      const aliasMatch = this.resolvePartnerAlias(organizationId, counterpartyLegalName);
      if (aliasMatch) return aliasMatch.businessPartnerId;
    }
    return null;
  }

  // True quando o CNPJ da empresa propria nao aparece nem como emitente nem como destinatario da nota.
  private ownIsNeitherPartyOfXml(extracted: Record<string, unknown>, ownLegalEntityId: string): boolean {
    const ownEntity = this.getLegalEntity(ownLegalEntityId);
    const ownCnpj = this.onlyDigits(String(ownEntity?.cnpj ?? ""));
    if (ownCnpj.length !== 14) return false;
    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const issuerDoc = this.onlyDigits(String(issuer?.cnpjCpf ?? "")) || this.issuerCnpjFromAccessKey(this.stringOrNull(extracted.accessKey)) || "";
    const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    return issuerDoc !== ownCnpj && recipientDoc !== ownCnpj;
  }

  /**
   * Cadastra a empresa (CNPJ) de quem esta na nota com os dados do XML, sem
   * cliente vinculado (empresa avulsa em Empresas/CNPJs). So' cria se o CNPJ e' valido, nao e' de
   * uma empresa propria e ainda nao existe nenhum cadastro com ele (ativo ou
   * nao -- o CNPJ e' unico). Devolve o id criado, ou null se nao criou.
   */
  private ensurePartnerLegalEntityFromXmlParty(organizationId: string, party: Record<string, unknown> | undefined): string | null {
    if (!party) return null;
    const cnpj = this.onlyDigits(String(party.cnpjCpf ?? ""));
    if (cnpj.length !== 14 || !isValidCnpj(cnpj)) return null;
    if (this.db.prepare("SELECT 1 FROM partner_legal_entities WHERE cnpj = ?").get(cnpj)) return null;
    if ((this.db.prepare("SELECT cnpj FROM legal_entities").all() as Array<{ cnpj: string | null }>).some((row) => this.onlyDigits(String(row.cnpj ?? "")) === cnpj)) return null;
    const textOf = (value: unknown): string | null => {
      const cleaned = typeof value === "string" ? value.trim() : "";
      return cleaned ? cleaned : null;
    };
    const legalName = textOf(party.legalName) ?? textOf(party.tradeName);
    if (!legalName) return null;
    const state = textOf(party.state)?.toUpperCase() ?? null;
    const postalCode = this.onlyDigits(String(party.cep ?? ""));
    const phone = this.onlyDigits(String(party.phone ?? ""));
    const id = randomUUID();
    const now = new Date().toISOString();
    this.upsertLocalRow("partner_legal_entities", {
      id, organization_id: organizationId, business_partner_id: null, legal_name: legalName, trade_name: textOf(party.tradeName) ?? legalName,
      cnpj, state_registration: textOf(party.stateRegistration), municipal_registration: null, email: null,
      phone: phone.length >= 8 && phone.length <= 13 ? phone : null,
      address_line: textOf(party.street), address_number: textOf(party.number), address_complement: textOf(party.complement), district: textOf(party.district),
      city: textOf(party.city), state: state && /^[A-Z]{2}$/.test(state) ? state : null, postal_code: postalCode.length === 8 ? postalCode : null,
      is_primary: false, is_active: true, is_draft: false, created_at: now, updated_at: now
    });
    return id;
  }

  /**
   * Notas ja lancadas sem empresa vinculada: acha (ou cadastra, avulsa) a empresa de quem esta no XML gravado e vincula a nota. Nao
   * mexe em valores, operacoes nem cobrancas. dryRun so' conta.
   */
  linkMissingXmlCompanies(input: { organizationId?: string | null; dryRun?: boolean } = {}): { documents: number; linkedExisting: number; created: number; skipped: number; createdCompanies: string[] } {
    const rows = this.db.prepare(`SELECT id, organization_id, own_legal_entity_id, responsible_partner_id, direction, fiscal_snapshot_json FROM fiscal_documents
      WHERE partner_legal_entity_id IS NULL AND fiscal_snapshot_json IS NOT NULL AND fiscal_snapshot_json <> ''`).all() as Array<{ id: string; organization_id: string; own_legal_entity_id: string; responsible_partner_id: string | null; direction: string | null; fiscal_snapshot_json: string }>;
    const result = { documents: 0, linkedExisting: 0, created: 0, skipped: 0, createdCompanies: [] as string[] };
    const ownCnpjById = new Map((this.db.prepare("SELECT id, cnpj FROM legal_entities").all() as Array<{ id: string; cnpj: string | null }>).map((row) => [row.id, this.onlyDigits(String(row.cnpj ?? ""))]));
    const run = this.db.transaction(() => {
      for (const row of rows) {
        if (input.organizationId && row.organization_id !== input.organizationId) continue;
        if (!this.isOrganizationAllowed(row.organization_id)) continue;
        let snapshot: Record<string, unknown>;
        try { snapshot = JSON.parse(row.fiscal_snapshot_json) as Record<string, unknown>; } catch { result.skipped += 1; continue; }
        const issuer = snapshot.issuer as Record<string, unknown> | undefined;
        const recipient = snapshot.recipient as Record<string, unknown> | undefined;
        const ownCnpj = ownCnpjById.get(row.own_legal_entity_id) ?? "";
        const issuerDoc = this.onlyDigits(String(issuer?.cnpjCpf ?? ""));
        const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
        // So' notas em que a nossa empresa e' emitente ou destinataria (nao triangulada/terceirizada).
        const party = ownCnpj && recipientDoc === ownCnpj ? issuer
          : ownCnpj && issuerDoc === ownCnpj ? recipient
          : undefined;
        if (!party) { result.skipped += 1; continue; }
        const cnpj = this.onlyDigits(String(party?.cnpjCpf ?? ""));
        if (cnpj.length !== 14) { result.skipped += 1; continue; }
        const existing = this.db.prepare("SELECT id FROM partner_legal_entities WHERE cnpj = ? AND is_active = 1").get(cnpj) as { id: string } | undefined;
        let entityId = existing?.id ?? null;
        if (entityId) result.linkedExisting += 1;
        else if (input.dryRun) {
          const ownCompany = [...ownCnpjById.values()].includes(cnpj);
          const anyRow = this.db.prepare("SELECT 1 FROM partner_legal_entities WHERE cnpj = ?").get(cnpj);
          if (ownCompany || anyRow || !isValidCnpj(cnpj)) { result.skipped += 1; continue; }
          result.created += 1;
          result.createdCompanies.push(String(party?.legalName ?? cnpj));
          result.documents += 1;
          continue;
        } else {
          entityId = this.ensurePartnerLegalEntityFromXmlParty(row.organization_id, party);
          if (!entityId) { result.skipped += 1; continue; }
          result.created += 1;
          result.createdCompanies.push(String(party?.legalName ?? cnpj));
        }
        result.documents += 1;
        if (!input.dryRun) this.patchLocalRow("fiscal_documents", row.id, { partner_legal_entity_id: entityId, updated_at: new Date().toISOString() });
      }
    });
    run();
    return result;
  }

  // ---------------------------------------------------------------------------
  // Consulta de NF-e: busca de notas (inclusive canceladas) e tudo o que esta
  // ligado a cada uma (XML, fechamentos, anexos), com download e anexos novos.
  // ---------------------------------------------------------------------------

  // No site, o XML das notas coletadas fica no banco central (collector_inbox_files).
  private fiscalXmlProvider: ((accessKey: string) => Promise<Array<{ xmlType: string; content: Buffer }>>) | null = null;

  setFiscalXmlProvider(provider: ((accessKey: string) => Promise<Array<{ xmlType: string; content: Buffer }>>) | null): void {
    this.fiscalXmlProvider = provider;
  }

  // No site, PDF da nota e MDF-e que o coletor enviou ao servidor.
  private collectorDocumentsProvider: CollectorDocumentsProvider | null = null;

  setCollectorDocumentsProvider(provider: CollectorDocumentsProvider | null): void {
    this.collectorDocumentsProvider = provider;
  }

  private async nfeCollectorDocuments(accessKey: string | null): Promise<Pick<NfeDossier, "collectorPdf" | "eventPdfs" | "mdfes">> {
    const empty = { collectorPdf: null, eventPdfs: [], mdfes: [] };
    if (!accessKey || !this.collectorDocumentsProvider) return empty;
    let documents: CollectorDocumentInfo[];
    try { documents = await this.collectorDocumentsProvider.list(accessKey); }
    catch (error) { log.warn("Consulta de NF-e: documentos do coletor indisponiveis", error); return empty; }
    const own = documents.filter((item) => item.accessKey === accessKey);
    const collectorPdf = own.filter((item) => item.kind === "NFE_PDF").sort((left, right) => right.receivedAt.localeCompare(left.receivedAt))[0] ?? null;
    const eventPdfs = own.filter((item) => item.kind === "NFE_EVENT_PDF");
    const byMdfe = new Map<string, CollectorDocumentInfo[]>();
    for (const item of documents.filter((entry) => entry.kind.startsWith("MDFE"))) byMdfe.set(item.accessKey, [...(byMdfe.get(item.accessKey) ?? []), item]);
    const mdfes: NfeDossierMdfe[] = [...byMdfe.entries()].map(([key, files]): NfeDossierMdfe => {
      const xml = files.find((item) => item.kind === "MDFE_XML");
      const events = new Set(files.filter((item) => item.kind === "MDFE_EVENT_XML" || item.kind === "MDFE_EVENT_PDF").map((item) => item.eventType));
      return {
        accessKey: key,
        // Numero do MDF-e: do XML ou das posicoes 26-34 da chave.
        number: xml?.documentNumber ?? String(Number(key.slice(25, 34))),
        issuedAt: xml?.issuedAt ?? null,
        status: events.has("110111") ? "CANCELED" : events.has("110112") ? "CLOSED" : "AUTHORIZED",
        files: files.sort((left, right) => left.kind.localeCompare(right.kind))
      };
    }).sort((left, right) => (right.issuedAt ?? "").localeCompare(left.issuedAt ?? ""));
    return { collectorPdf, eventPdfs, mdfes };
  }

  // Entrega um documento do coletor so se ele for de uma nota que o usuario ve.
  async readCollectorDocumentForNfe(id: string): Promise<{ name: string; data: Buffer }> {
    const file = this.collectorDocumentsProvider ? await this.collectorDocumentsProvider.read(id) : null;
    if (!file) throw new Error("Arquivo do coletor nao encontrado.");
    const keys = file.nfeKeys.filter((key) => /^\d{44}$/.test(key));
    const organizations = keys.length
      ? (this.db.prepare(`SELECT DISTINCT organization_id FROM fiscal_documents WHERE access_key IN (${keys.map(() => "?").join(",")})`).all(...keys) as Array<{ organization_id: string }>)
      : [];
    if (!organizations.some((row) => this.isOrganizationAllowed(row.organization_id))) throw new Error("Arquivo do coletor nao encontrado.");
    return { name: file.name, data: Buffer.from(file.content) };
  }

  private nfeConsultTableReady(): boolean {
    return this.tableExists("fiscal_document_attachments");
  }

  searchNfeConsult(input: { search?: string | null; status?: "ALL" | "ACTIVE" | "CANCELED" | null; organizationId?: string | null; ownLegalEntityId?: string | null; periodStart?: string | null; periodEnd?: string | null; limit?: number | null }): NfeConsultSearchResult {
    const normalize = (value: unknown): string => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    const term = normalize(input.search);
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (input.organizationId) { clauses.push("d.organization_id = ?"); params.push(input.organizationId); }
    if (input.ownLegalEntityId) { clauses.push("d.own_legal_entity_id = ?"); params.push(input.ownLegalEntityId); }
    if (input.periodStart) { clauses.push("d.issue_date >= ?"); params.push(input.periodStart); }
    if (input.periodEnd) { clauses.push("d.issue_date <= ?"); params.push(input.periodEnd); }
    if (input.status === "CANCELED") clauses.push("d.status = 'CANCELED'");
    else if (input.status === "ACTIVE") clauses.push("d.status <> 'CANCELED'");
    type Row = { id: string; organization_id: string; document_number: string | null; series: string | null; issue_date: string; created_at: string | null; status: string; direction: string | null; access_key: string | null; total_amount_cents: number | null; own_legal_entity_id: string; fiscal_snapshot_json: string | null; xml_file_path: string | null; contract_number: string | null; client_name: string | null; partner_name: string | null; partner_trade: string | null; partner_cnpj: string | null };
    const rows = this.db.prepare(`
      SELECT d.id, d.organization_id, d.document_number, d.series, d.issue_date, d.created_at, d.status, d.direction, d.access_key, d.total_amount_cents,
        d.own_legal_entity_id, d.fiscal_snapshot_json, d.xml_file_path, d.contract_number,
        bp.display_name AS client_name, ple.legal_name AS partner_name, ple.trade_name AS partner_trade, ple.cnpj AS partner_cnpj
      FROM fiscal_documents d
      LEFT JOIN business_partners bp ON bp.id = d.responsible_partner_id
      LEFT JOIN partner_legal_entities ple ON ple.id = d.partner_legal_entity_id
      ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
      ORDER BY d.issue_date DESC, d.created_at DESC
    `).all(...params) as Row[];
    const ownLabels = new Map<string, string>();
    const ownLabel = (id: string): string => {
      if (!ownLabels.has(id)) {
        try {
          const entity = this.getLegalEntity(id);
          ownLabels.set(id, this.isThirdPartyLegalEntity(entity, input.organizationId ?? null) ? "Terceiro" : ownEntityShortLabel(entity));
        } catch { ownLabels.set(id, "-"); }
      }
      return ownLabels.get(id)!;
    };
    const attachmentCounts = new Map<string, number>();
    if (this.nfeConsultTableReady()) {
      for (const row of this.db.prepare("SELECT fiscal_document_id AS id, COUNT(*) AS total FROM fiscal_document_attachments WHERE removed_at IS NULL GROUP BY fiscal_document_id").all() as Array<{ id: string; total: number }>) attachmentCounts.set(row.id, Number(row.total));
    }
    const dealCounts = new Map<string, number>();
    for (const row of this.db.prepare(`
      SELECT fiscal_document_id AS id, COUNT(DISTINCT deal_confirmation_id) AS total FROM (
        SELECT fiscal_document_id, deal_confirmation_id FROM deal_confirmation_fiscal_documents
        UNION SELECT o.fiscal_document_id, dco.deal_confirmation_id FROM deal_confirmation_operations dco JOIN operations o ON o.id = dco.operation_id
      ) GROUP BY fiscal_document_id
    `).all() as Array<{ id: string; total: number }>) dealCounts.set(row.id, Number(row.total));
    // Alguns XML trazem o nome com "&amp;" escapado duas vezes: mostra o "&".
    const decodeEntities = (value: string | null): string | null => value?.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_match, entity: string) => ({ amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'" } as Record<string, string>)[entity]) ?? null;
    const partyName = (party?: Record<string, unknown>): string | null => decodeEntities(this.stringOrNull(party?.legalName) ?? this.stringOrNull(party?.tradeName));
    const result: NfeConsultRow[] = [];
    let total = 0;
    const limit = Math.max(1, Math.min(Number(input.limit) || 200, 1000));
    for (const row of rows) {
      if (!this.isOrganizationAllowed(row.organization_id)) continue;
      let snapshot: { issuer?: Record<string, unknown>; recipient?: Record<string, unknown> } | null = null;
      try { snapshot = row.fiscal_snapshot_json ? JSON.parse(row.fiscal_snapshot_json) : null; } catch { snapshot = null; }
      const issuerName = partyName(snapshot?.issuer);
      const recipientName = partyName(snapshot?.recipient);
      const issuerCnpj = this.onlyDigits(String(snapshot?.issuer?.cnpjCpf ?? "")) || this.issuerCnpjFromAccessKey(row.access_key) || null;
      const recipientCnpj = this.onlyDigits(String(snapshot?.recipient?.cnpjCpf ?? "")) || null;
      const own = ownLabel(row.own_legal_entity_id);
      if (term) {
        const numberDigits = (row.document_number ?? "").replace(/^0+/, "");
        const haystack = [row.document_number, row.series, row.access_key, row.contract_number, row.client_name, row.partner_name, row.partner_trade, row.partner_cnpj,
          issuerName, snapshot?.issuer?.tradeName, issuerCnpj, recipientName, snapshot?.recipient?.tradeName, recipientCnpj, own].map(normalize);
        if (/^\d+$/.test(term)) {
          // So digitos: numero curto e o numero da nota (exato, sem zeros a
          // esquerda) -- "1000" nao pode achar a chave ou o CNPJ que tem "1000"
          // no meio. A partir de 8 digitos vale tambem parte do CNPJ ou da chave.
          const matchesNumber = numberDigits === (term.replace(/^0+/, "") || "0");
          const matchesContract = normalize(row.contract_number) === term;
          const matchesKeyOrCnpj = term.length >= 8 && [row.access_key, row.partner_cnpj, issuerCnpj, recipientCnpj].some((value) => normalize(value).includes(term));
          if (!matchesNumber && !matchesContract && !matchesKeyOrCnpj) continue;
        } else if (!haystack.some((value) => value.includes(term))) continue;
      }
      total += 1;
      if (result.length >= limit) continue;
      result.push({
        id: row.id,
        organizationId: row.organization_id,
        documentNumber: row.document_number ?? "-",
        series: row.series,
        issueDate: row.issue_date,
        importedAt: row.created_at,
        status: row.status as FiscalDocumentStatus,
        direction: row.direction,
        accessKey: row.access_key,
        totalAmountCents: Number(row.total_amount_cents ?? 0),
        ownEntityLabel: own,
        issuerName,
        issuerCnpj,
        recipientName,
        recipientCnpj,
        clientName: row.client_name,
        hasXml: Boolean((row.xml_file_path && existsSync(row.xml_file_path)) || (row.access_key && (this.fiscalXmlProvider || row.xml_file_path))),
        attachmentCount: attachmentCounts.get(row.id) ?? 0,
        dealConfirmationCount: dealCounts.get(row.id) ?? 0
      });
    }
    return { rows: result, total, limited: total > result.length };
  }

  private nfeConsultRow(fiscalDocumentId: string): NfeConsultRow {
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    const found = this.searchNfeConsult({ organizationId: document.organizationId, search: document.accessKey ?? document.documentNumber, limit: 1000 })
      .rows.find((row) => row.id === fiscalDocumentId);
    if (!found) throw new Error("Nota nao encontrada.");
    return found;
  }

  private mapFiscalDocumentAttachment(row: DbRecord): FiscalDocumentAttachment {
    return {
      id: String(row.id),
      fiscalDocumentId: String(row.fiscal_document_id),
      kind: row.attachment_kind as FiscalDocumentAttachmentKind,
      originalFileName: String(row.original_file_name),
      mimeType: String(row.mime_type),
      fileSize: Number(row.file_size),
      notes: this.stringOrNull(row.notes),
      createdByUsername: this.stringOrNull(row.created_by_username),
      createdAt: String(row.created_at)
    };
  }

  listFiscalDocumentAttachments(fiscalDocumentId: string): FiscalDocumentAttachment[] {
    this.getFiscalDocument(fiscalDocumentId);
    if (!this.nfeConsultTableReady()) return [];
    return (this.db.prepare("SELECT * FROM fiscal_document_attachments WHERE fiscal_document_id = ? AND removed_at IS NULL ORDER BY created_at").all(fiscalDocumentId) as DbRecord[])
      .map((row) => this.mapFiscalDocumentAttachment(row));
  }

  private nfeDossierDeals(fiscalDocumentId: string): NfeDossierDeal[] {
    const ids = (this.db.prepare(`
      SELECT deal_confirmation_id AS id FROM deal_confirmation_fiscal_documents WHERE fiscal_document_id = ?
      UNION SELECT dco.deal_confirmation_id FROM deal_confirmation_operations dco JOIN operations o ON o.id = dco.operation_id WHERE o.fiscal_document_id = ?
    `).all(fiscalDocumentId, fiscalDocumentId) as Array<{ id: string }>).map((row) => row.id);
    const deals: NfeDossierDeal[] = [];
    for (const id of ids) {
      const deal = this.db.prepare("SELECT id, confirmation_number, confirmation_date, status FROM deal_confirmations WHERE id = ?").get(id) as { id: string; confirmation_number: string | null; confirmation_date: string; status: string } | undefined;
      if (!deal) continue;
      const documents = (this.db.prepare("SELECT id, document_type, original_file_name, is_current, created_at FROM deal_confirmation_document_versions WHERE deal_confirmation_id = ? AND document_type <> 'GENERATED_DRAFT' ORDER BY version_number DESC").all(id) as Array<{ id: string; document_type: string; original_file_name: string; is_current: number; created_at: string }>)
        .map((row) => ({ id: row.id, documentType: row.document_type, originalFileName: row.original_file_name, isCurrent: Boolean(row.is_current), createdAt: row.created_at }));
      deals.push({ id: deal.id, confirmationNumber: deal.confirmation_number, confirmationDate: deal.confirmation_date, status: deal.status, documents });
    }
    return deals.sort((left, right) => right.confirmationDate.localeCompare(left.confirmationDate));
  }

  async getNfeDossier(fiscalDocumentId: string): Promise<NfeDossier> {
    const row = this.nfeConsultRow(fiscalDocumentId);
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    const localXml = Boolean(document.xmlFilePath && existsSync(document.xmlFilePath));
    return {
      row,
      xmlAvailable: localXml || Boolean(document.accessKey && this.fiscalXmlProvider),
      cancellationXmlAvailable: document.status === "CANCELED" && Boolean(document.accessKey && this.fiscalXmlProvider),
      deals: this.nfeDossierDeals(fiscalDocumentId),
      attachments: this.listFiscalDocumentAttachments(fiscalDocumentId),
      ...(await this.nfeCollectorDocuments(document.accessKey))
    };
  }

  // XML(s) da nota: o arquivo local (importado neste motor) ou, no site, o que o
  // coletor enviou ao central (a nota e, se houver, o evento de cancelamento).
  async readFiscalDocumentXmls(fiscalDocumentId: string): Promise<Array<{ name: string; data: Buffer }>> {
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    const base = `NF ${document.documentNumber || "sem-numero"}`;
    const files: Array<{ name: string; data: Buffer }> = [];
    if (document.accessKey && this.fiscalXmlProvider) {
      const remote = await this.fiscalXmlProvider(document.accessKey);
      const nfe = remote.find((item) => item.xmlType !== "CANCELLATION");
      if (nfe) files.push({ name: `${base} - ${document.accessKey}.xml`, data: nfe.content });
      const cancellation = remote.find((item) => item.xmlType === "CANCELLATION");
      if (cancellation) files.push({ name: `${base} - cancelamento.xml`, data: cancellation.content });
    }
    if (!files.length && document.xmlFilePath && existsSync(document.xmlFilePath)) {
      files.push({ name: `${base}${document.accessKey ? ` - ${document.accessKey}` : ""}.xml`, data: readFileSync(document.xmlFilePath) });
    }
    return files;
  }

  addFiscalDocumentAttachments(input: { fiscalDocumentId: string; kind: FiscalDocumentAttachmentKind; notes?: string | null; sourcePaths: string[]; username?: string | null }): FiscalDocumentAttachment[] {
    if (!this.directories) throw new Error("Diretorios da aplicacao indisponiveis.");
    if (!this.nfeConsultTableReady()) throw new Error("Atualize o banco para anexar arquivos.");
    const document = this.getFiscalDocument(input.fiscalDocumentId).document;
    this.assertOrganizationWritable(document.organizationId);
    if (!input.sourcePaths.length) return [];
    const baseDir = joinPath(this.directories.invoicesDir, "attachments");
    const now = new Date().toISOString();
    const created: string[] = [];
    const insert = this.db.prepare(`INSERT INTO fiscal_document_attachments (
      id, fiscal_document_id, organization_id, attachment_kind, original_file_name, stored_file_path, file_hash, mime_type, file_size, notes, created_by_username, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    // Copia tudo antes de gravar: um arquivo invalido no meio nao deixa metade anexada.
    const stored = input.sourcePaths.map((sourcePath) => {
      const id = randomUUID();
      return { id, ...storeFiscalDocumentAttachment({ sourcePath, baseDir, fiscalDocumentId: document.id, attachmentId: id }) };
    });
    this.db.transaction(() => {
      for (const file of stored) {
        insert.run(file.id, document.id, document.organizationId, input.kind, file.originalFileName, file.storedFilePath, file.fileHash, file.mimeType, file.fileSize, input.notes?.trim() || null, input.username ?? null, now);
        created.push(file.id);
      }
    })();
    return this.listFiscalDocumentAttachments(document.id).filter((item) => created.includes(item.id));
  }

  getFiscalDocumentAttachmentFile(id: string): { path: string; name: string } {
    const row = this.nfeConsultTableReady() ? this.db.prepare("SELECT * FROM fiscal_document_attachments WHERE id = ? AND removed_at IS NULL").get(id) as DbRecord | undefined : undefined;
    if (!row) throw new Error("Anexo nao encontrado.");
    this.getFiscalDocument(String(row.fiscal_document_id));
    const path = String(row.stored_file_path);
    if (!existsSync(path)) throw new Error("Arquivo do anexo nao esta mais no servidor.");
    return { path, name: String(row.original_file_name) };
  }

  removeFiscalDocumentAttachment(input: { id: string; reason?: string | null; username?: string | null }): void {
    const row = this.nfeConsultTableReady() ? this.db.prepare("SELECT fiscal_document_id FROM fiscal_document_attachments WHERE id = ? AND removed_at IS NULL").get(input.id) as { fiscal_document_id: string } | undefined : undefined;
    if (!row) throw new Error("Anexo nao encontrado.");
    const document = this.getFiscalDocument(row.fiscal_document_id).document;
    this.assertOrganizationWritable(document.organizationId);
    // Remocao logica: o arquivo continua guardado e o registro diz quem tirou.
    this.db.prepare("UPDATE fiscal_document_attachments SET removed_at = ?, removed_by_username = ?, removed_reason = ? WHERE id = ?")
      .run(new Date().toISOString(), input.username ?? null, input.reason?.trim() || null, input.id);
  }

  // PDF da nota (DANFE) refeito a partir do XML -- para notas que chegam so com
  // o XML (terceiros como Prime e Rodrigues). Nota cancelada sai com a marca.
  async buildNfeDanfe(fiscalDocumentId: string): Promise<{ fileName: string; data: Buffer }> {
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    const xml = (await this.readFiscalDocumentXmls(fiscalDocumentId)).find((item) => !item.name.endsWith("cancelamento.xml"));
    if (!xml) throw new Error("Esta nota nao tem o XML guardado; sem ele nao da para gerar o PDF.");
    const data = Buffer.from(await buildDanfePdf({ xml: xml.data, canceled: document.status === "CANCELED" }));
    return { fileName: `NF ${safeFileName(document.documentNumber || "sem-numero")} - DANFE.pdf`, data };
  }

  getDealDocumentFileForNfe(versionId: string): { path: string; name: string } {
    const version = this.getDealDocumentVersion(versionId);
    if (!existsSync(version.storedFilePath)) throw new Error("Arquivo do fechamento nao esta mais no servidor.");
    return { path: version.storedFilePath, name: version.originalFileName };
  }

  // Tudo o que esta ligado a nota num ZIP so: XML(s), fechamentos e anexos.
  async buildNfeDossierZip(fiscalDocumentId: string): Promise<{ fileName: string; data: Buffer }> {
    const dossier = await this.getNfeDossier(fiscalDocumentId);
    const entries: Array<{ name: string; data: Buffer }> = [];
    const xmls = await this.readFiscalDocumentXmls(fiscalDocumentId);
    for (const xml of xmls) entries.push({ name: `XML/${safeFileName(xml.name)}`, data: xml.data });
    // PDF da nota e dos eventos e MDF-e enviados pelo coletor.
    const collectorFile = async (folder: string, item: CollectorDocumentInfo) => {
      try {
        const file = await this.readCollectorDocumentForNfe(item.id);
        entries.push({ name: `${folder}/${safeFileName(file.name)}`, data: file.data });
      } catch { /* arquivo ausente: segue com o resto */ }
    };
    if (dossier.collectorPdf && !dossier.attachments.some((item) => item.kind === "NFE_PDF")) await collectorFile("PDF da nota", dossier.collectorPdf);
    for (const item of dossier.eventPdfs) await collectorFile("PDF da nota", item);
    for (const mdfe of dossier.mdfes) {
      for (const item of mdfe.files) await collectorFile(`MDF-e ${safeFileName(mdfe.number ?? mdfe.accessKey)}`, item);
    }
    // Sem o PDF original (anexado ou do coletor), vai o DANFE gerado do XML.
    if (!dossier.attachments.some((item) => item.kind === "NFE_PDF") && !dossier.collectorPdf && xmls.length) {
      try {
        const danfe = await this.buildNfeDanfe(fiscalDocumentId);
        entries.push({ name: `PDF da nota/${danfe.fileName}`, data: danfe.data });
      } catch { /* XML sem leiaute de NF-e: segue sem o PDF */ }
    }
    for (const deal of dossier.deals) {
      for (const doc of deal.documents.filter((item) => item.isCurrent || item.documentType === "SUPPORTING_DOCUMENT")) {
        try {
          const file = this.getDealDocumentFileForNfe(doc.id);
          entries.push({ name: `Fechamento ${safeFileName(deal.confirmationNumber ?? deal.confirmationDate)}/${safeFileName(file.name)}`, data: readFileSync(file.path) });
        } catch { /* arquivo ausente: segue com o resto */ }
      }
    }
    const folderByKind: Record<FiscalDocumentAttachmentKind, string> = { PAYMENT_PROOF: "Comprovantes", DEAL_CONFIRMATION: "Fechamentos anexados", NFE_PDF: "PDF da nota", MDFE_XML: "MDF-e", MDFE_PDF: "MDF-e", OTHER: "Outros" };
    for (const attachment of dossier.attachments) {
      try {
        const file = this.getFiscalDocumentAttachmentFile(attachment.id);
        entries.push({ name: `${folderByKind[attachment.kind]}/${safeFileName(file.name)}`, data: readFileSync(file.path) });
      } catch { /* arquivo ausente */ }
    }
    if (!entries.length) throw new Error("Esta nota ainda nao tem arquivos para baixar.");
    return { fileName: `NF ${safeFileName(dossier.row.documentNumber)} - documentos.zip`, data: buildZip(entries) };
  }

  private resolveRecipientLegalEntityForXml(extracted: Record<string, unknown>): string | null {
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    if (recipientDoc.length !== 14) return null;
    const row = this.db.prepare("SELECT id FROM partner_legal_entities WHERE cnpj = ? AND is_active = 1").get(recipientDoc) as { id: string } | undefined;
    return row?.id ?? null;
  }

  private resolveCounterpartyLegalEntityForXml(extracted: Record<string, unknown>, ownLegalEntityId: string, direction: "INBOUND" | "OUTBOUND" | "UNKNOWN"): string | null {
    const counterpartyDoc = this.resolveXmlCounterparty(extracted, ownLegalEntityId, direction).documentNumber;
    if (!counterpartyDoc || counterpartyDoc.length !== 14) return null;
    const row = this.db.prepare("SELECT id FROM partner_legal_entities WHERE cnpj = ? AND is_active = 1").get(counterpartyDoc) as { id: string } | undefined;
    return row?.id ?? null;
  }

  private inferOperationScopeForXml(extracted: Record<string, unknown>, ownLegalEntityId: string, direction: "INBOUND" | "OUTBOUND" | "UNKNOWN"): "INTERNAL" | "EXTERNAL" | null {
    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const issuerState = this.stringOrNull(issuer?.state)?.toUpperCase() ?? null;
    const recipientState = this.stringOrNull(recipient?.state)?.toUpperCase() ?? null;
    if (issuerState && recipientState) return issuerState === recipientState ? "INTERNAL" : "EXTERNAL";

    const ownEntity = this.listLegalEntities({ status: "all" }).find((entity) => entity.id === ownLegalEntityId);
    const ownState = this.stringOrNull(ownEntity?.state)?.toUpperCase() ?? null;
    const counterpartyState = this.stringOrNull(this.resolveXmlCounterparty(extracted, ownLegalEntityId, direction).party?.state)?.toUpperCase() ?? null;
    if (!ownState || !counterpartyState) return null;
    return ownState === counterpartyState ? "INTERNAL" : "EXTERNAL";
  }

  private resolveXmlCounterparty(extracted: Record<string, unknown>, ownLegalEntityId: string, direction: "INBOUND" | "OUTBOUND" | "UNKNOWN"): { party: Record<string, unknown> | undefined; documentNumber: string } {
    const ownEntity = this.listLegalEntities({ status: "all" }).find((entity) => entity.id === ownLegalEntityId);
    const ownCnpj = ownEntity?.cnpj ?? null;
    const issuer = extracted.issuer as Record<string, unknown> | undefined;
    const recipient = extracted.recipient as Record<string, unknown> | undefined;
    const issuerDoc = this.onlyDigits(String(issuer?.cnpjCpf ?? "")) || this.issuerCnpjFromAccessKey(this.stringOrNull(extracted.accessKey)) || "";
    const recipientDoc = this.onlyDigits(String(recipient?.cnpjCpf ?? ""));
    const counterpartyIsRecipient = direction === "OUTBOUND" || (direction === "UNKNOWN" && ownCnpj !== null && issuerDoc === ownCnpj);
    return counterpartyIsRecipient
      ? { party: recipient, documentNumber: recipientDoc }
      : { party: issuer, documentNumber: issuerDoc };
  }

  private issuerCnpjFromAccessKey(accessKey: string | null): string | null {
    const key = this.onlyDigits(accessKey ?? "");
    return key.length === 44 ? key.slice(6, 20) : null;
  }

  private resolveProductFromReferencedXml(extracted: Record<string, unknown>): string | null {
    const keys = Array.isArray(extracted.referencedAccessKeys)
      ? extracted.referencedAccessKeys.filter((value): value is string => typeof value === "string" && /^\d{44}$/.test(value))
      : [];

    for (const accessKey of keys) {
      const referencedDocument = this.db
        .prepare("SELECT id FROM fiscal_documents WHERE access_key = ? LIMIT 1")
        .get(accessKey) as { id: string } | undefined;

      if (!referencedDocument) continue;

      const rows = this.db
        .prepare("SELECT DISTINCT product_id FROM fiscal_document_items WHERE fiscal_document_id = ? AND product_id IS NOT NULL")
        .all(referencedDocument.id) as Array<{ product_id: string }>;

      // So herda automaticamente quando a nota original possui um unico
      // produto identificado. Com mais de um produto, exige classificacao
      // manual para nao escolher Arábica/Conilon incorretamente.
      if (rows.length === 1) return rows[0].product_id;
    }

    return null;
  }

  private resolveCoffeeProductFromDescription(organizationId: string, descriptionValue: unknown, unitValue: unknown): Product | null {
    const description = this.normalizeXmlDescription(descriptionValue);
    // "Cafe beneficiado" sem dizer o tipo e sempre Arábica (regra do Gabriel).
    const category = description.includes("ARABICA")
      ? "COFFEE_ARABICA"
      : description.includes("CONILON")
        ? "COFFEE_CONILON"
        : description.includes("BENEFICIADO")
          ? "COFFEE_ARABICA"
          : null;
    // "ARABICA RIO CONSUMO" (sem a palavra CAFE) tambem e café.
    if (!category || (!description.includes("CAFE") && !/^(ARABICA|CONILON)\b/.test(description))) return null;
    const unit = String(unitValue ?? "").trim().toUpperCase();
    const products = (this.db.prepare("SELECT * FROM products WHERE organization_id = ? AND category = ? AND is_active = 1").all(organizationId, category) as DbRecord[]).map(mapProduct);
    if (unit === "KG") return products.find((product) => this.normalizeXmlDescription(product.name).includes(" KG")) ?? products[0] ?? null;
    return products.find((product) => !this.normalizeXmlDescription(product.name).includes(" KG")) ?? products[0] ?? null;
  }

  private resolveCoffeeProductWhenReferenceConflicts(organizationId: string, xmlItem: Record<string, unknown>, referencedProductId: string): string | null {
    const referencedProduct = this.getProduct(referencedProductId);
    if (!this.normalizeXmlDescription(referencedProduct.name).includes("ACRESCIMO DE PESO")) return null;
    return this.resolveCoffeeProductFromDescription(organizationId, xmlItem.description, xmlItem.commercialUnit)?.id ?? null;
  }

  private repairLegacyReferencedCoffeeProducts(): void {
    const rows = this.db.prepare(`
      SELECT i.id AS item_id, i.description, i.unit, o.id AS operation_id,
             o.organization_id, p.name AS current_product_name
      FROM fiscal_document_items i
      JOIN operations o ON o.fiscal_document_item_id = i.id
      JOIN products p ON p.id = o.product_id
      WHERE upper(p.name) LIKE '%ACRESCIMO DE PESO%'
        AND (upper(i.description) LIKE '%ARABICA%' OR upper(i.description) LIKE '%CONILON%' OR upper(i.description) LIKE '%BENEFICIADO%')
    `).all() as Array<{ item_id: string; description: string; unit: string | null; operation_id: string; organization_id: string; current_product_name: string }>;
    if (rows.length === 0) return;
    const now = new Date().toISOString();
    const repair = this.db.transaction(() => {
      for (const row of rows) {
        const product = this.resolveCoffeeProductFromDescription(row.organization_id, row.description, row.unit);
        if (!product) continue;
        this.db.prepare("UPDATE fiscal_document_items SET product_id = ?, updated_at = ? WHERE id = ?").run(product.id, now, row.item_id);
        this.db.prepare("UPDATE operations SET product_id = ?, updated_at = ? WHERE id = ?").run(product.id, now, row.operation_id);
        // Corrige apenas a identificação visual congelada. Valores e pagamentos
        // de cobranças já concluídas permanecem exatamente como estavam.
        this.db.prepare("UPDATE client_charge_operations SET product_name_snapshot = ? WHERE operation_id = ?").run(product.name, row.operation_id);
      }
    });
    repair();
  }

  private normalizeXmlDescription(value: unknown): string {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase();
  }

  private isXmlWeightAdditionItem(xmlItem: Record<string, unknown>): boolean {
    const description = this.normalizeXmlDescription(xmlItem.description);
    return description.includes("ACRESCIMO DE PESO")
      || description.includes("COMPLEMENTO DE PESO")
      || description.includes("DIFERENCA DE PESO")
      || description.includes("AJUSTE DE PESO");
  }

  private isXmlValueAdditionItem(xmlItem: Record<string, unknown>): boolean {
    const description = this.normalizeXmlDescription(xmlItem.description);
    return description.includes("ACRESCIMO DE VALOR")
      || description.includes("COMPLEMENTO DE VALOR")
      || description.includes("DIFERENCA DE VALOR")
      || description.includes("AJUSTE DE VALOR");
  }

  private isDealValueAdditionItem(item: { productNameSnapshot: string; productDescriptionSnapshot: string | null }): boolean {
    const description = this.normalizeXmlDescription(`${item.productNameSnapshot} ${item.productDescriptionSnapshot ?? ""}`);
    return description.includes("ACRESCIMO DE VALOR")
      || description.includes("COMPLEMENTO DE VALOR")
      || description.includes("DIFERENCA DE VALOR")
      || description.includes("AJUSTE DE VALOR");
  }

  private resolveSacksForXmlItem(xmlItem: Record<string, unknown>, product: Product | null, resolution: Record<string, unknown>): string | null {
    const unit = String(xmlItem.commercialUnit ?? "").trim().toUpperCase();
    const description = this.normalizeXmlDescription(xmlItem.description);
    const quantity = String(xmlItem.commercialQuantity ?? "");
    if (!quantity) return null;

    // Remessa de vasilhame/sacaria (big bag vazio) nao tem cafe: nada de sacas.
    if (isPackagingXmlItem(xmlItem)) return "0";

    // Complemento de valor não representa sacas e não deve gerar corretagem.
    // O valor fiscal continua armazenado no item e entra normalmente na confirmação.
    if (this.isXmlValueAdditionItem(xmlItem)) return null;

    const configuredSackWeightKg = product?.defaultSackWeightKg
      ? String(product.defaultSackWeightKg)
      : "60";
    const parsedConfiguredWeight = Number(configuredSackWeightKg.replace(",", "."));
    const effectiveSackWeightKg =
      Number.isFinite(parsedConfiguredWeight) && parsedConfiguredWeight > 1
        ? configuredSackWeightKg
        : "60";

    // Acréscimos de peso sempre representam quilogramas, mesmo quando o XML
    // usa uma unidade inadequada como UN ou SC.
    if (this.isXmlWeightAdditionItem(xmlItem)) {
      return divideDecimalText(quantity, effectiveSackWeightKg);
    }

    // A unidade física do XML tem prioridade sobre manualSacks. A tela pode
    // preencher manualSacks automaticamente com a quantidade bruta; em uma NF
    // emitida em KG isso faria 160 kg virarem 160 sacas.
    if (isXmlKgUnit(unit)) {
      return divideDecimalText(quantity, effectiveSackWeightKg);
    }

    if (isXmlTonUnit(unit)) {
      return divideDecimalText(
        multiplyDecimalText(quantity, "1000"),
        effectiveSackWeightKg
      );
    }

    if (isXmlBigBagUnit(unit) || description.includes("BIG BAG") || description.includes("BIGBAG")) {
      const bigBagWeightKg =
        typeof resolution.bigBagWeightKg === "string" && resolution.bigBagWeightKg
          ? resolution.bigBagWeightKg
          : "1000";
      return divideDecimalText(
        multiplyDecimalText(quantity, bigBagWeightKg),
        effectiveSackWeightKg
      );
    }

    // Em unidades realmente expressas em saca, mantém a quantidade original.
    if (isXmlSackUnit(unit)) {
      return normalizeDecimalText(quantity);
    }

    // Só usa a quantidade manual quando o XML não informa uma unidade física
    // reconhecida.
    if (typeof resolution.manualSacks === "string" && resolution.manualSacks) {
      return normalizeDecimalText(resolution.manualSacks);
    }

    return null;
  }

  private mapXmlUnit(unit: string): "SACK" | "KG" | "TON" | "UNIT" {
    const normalized = unit.trim().toUpperCase();
    if (isXmlSackUnit(normalized)) return "SACK";
    if (isXmlKgUnit(normalized)) return "KG";
    if (isXmlTonUnit(normalized)) return "TON";
    return "UNIT";
  }

  private getXmlImportFile(id: string): XmlImportFile {
    const row = this.db.prepare("SELECT * FROM xml_import_files WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Arquivo de importacao XML nao encontrado.");
    const file = mapXmlImportFile(row);
    this.getXmlImportJob(file.importJobId);
    return file;
  }

  private getProductAlias(id: string): ProductAlias {
    const row = this.db.prepare("SELECT * FROM product_aliases WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Alias de produto nao encontrado.");
    return mapProductAlias(row);
  }

  private setProductAliasActive(id: string, active: boolean): ProductAlias {
    const alias = this.getProductAlias(id);
    this.assertOrganizationWritable(alias.organizationId);
    this.db.prepare("UPDATE product_aliases SET is_active = ?, updated_at = ? WHERE id = ?").run(active ? 1 : 0, new Date().toISOString(), id);
    return this.getProductAlias(id);
  }

  private getOperationClassificationRule(id: string): OperationClassificationRule {
    const row = this.db.prepare("SELECT * FROM operation_classification_rules WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Regra de classificacao nao encontrada.");
    return mapOperationClassificationRule(row);
  }

  private setOperationClassificationRuleActive(id: string, active: boolean): OperationClassificationRule {
    const rule = this.getOperationClassificationRule(id);
    this.assertOrganizationWritable(rule.organizationId);
    this.db.prepare("UPDATE operation_classification_rules SET is_active = ?, updated_at = ? WHERE id = ?").run(active ? 1 : 0, new Date().toISOString(), id);
    return this.getOperationClassificationRule(id);
  }

  private recountXmlImportJob(id: string): void {
    const rows = (this.db.prepare("SELECT status FROM xml_import_files WHERE import_job_id = ?").all(id) as Array<{ status: string }>).map((row) => row.status);
    const count = (status: string) => rows.filter((row) => row === status).length;
    const importedNotes = (this.db.prepare("SELECT COUNT(*) AS total FROM xml_import_files WHERE import_job_id = ? AND fiscal_document_id IS NOT NULL AND status = 'IMPORTED'").get(id) as { total: number }).total;
    const importedEvents = (this.db.prepare("SELECT COUNT(*) AS total FROM xml_import_files WHERE import_job_id = ? AND fiscal_document_event_id IS NOT NULL AND status = 'IMPORTED'").get(id) as { total: number }).total;
    const createdOperations = (this.db.prepare("SELECT COUNT(*) AS total FROM operations WHERE xml_import_job_id = ?").get(id) as { total: number }).total;
    this.db.prepare("UPDATE xml_import_jobs SET total_files = ?, valid_files = ?, warning_files = ?, duplicate_files = ?, error_files = ?, imported_notes = ?, imported_events = ?, created_operations = ?, updated_at = ? WHERE id = ?")
      .run(rows.length, count("VALID"), count("WARNING") + count("PENDING_REVIEW"), count("DUPLICATE"), count("ERROR"), importedNotes, importedEvents, createdOperations, new Date().toISOString(), id);
  }

  private reconcileXmlImportJobStatus(id: string): void {
    const rows = (this.db.prepare("SELECT status FROM xml_import_files WHERE import_job_id = ?").all(id) as Array<{ status: string }>).map((row) => row.status);
    if (rows.length > 0 && rows.every((status) => status === "REVERTED")) {
      const now = new Date().toISOString();
      this.db.prepare("UPDATE xml_import_jobs SET status = 'REVERTED', reverted_at = COALESCE(reverted_at, ?), updated_at = ? WHERE id = ?").run(now, now, id);
    }
  }

  private tableExists(name: string): boolean {
    return Boolean(this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
  }

  private onlyDigits(value: string | null | undefined): string {
    return value?.replace(/\D/g, "") ?? "";
  }

  private stringOrNull(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }

  private fiscalSnapshotParty(document: FiscalDocument, partyKey: "issuer" | "recipient"): Record<string, unknown> | null {
    if (!document.fiscalSnapshotJson) return null;
    try {
      const snapshot = JSON.parse(document.fiscalSnapshotJson) as Record<string, unknown>;
      const party = snapshot[partyKey];
      return party && typeof party === "object" ? party as Record<string, unknown> : null;
    } catch {
      return null;
    }
  }

  // Emitente da nota em nome curto para a cobranca: empresa propria pelo CNPJ
  // do emitente ("VILLA ES"), terceiro pelo nome ("PRIME COFFEE").
  private chargeIssuerShortLabel(document: FiscalDocument, ownLegalEntity: LegalEntity, issuerName: string | null): string {
    const issuerDocument = this.fiscalSnapshotPartyDocument(document, "issuer");
    if (issuerDocument) {
      const ownIssuer = this.ownEntitiesByCnpj().get(issuerDocument);
      if (ownIssuer) return ownEntityShortLabel(ownIssuer);
      if (issuerName) return chargeIssuerLabelFromNames(issuerName, null);
    }
    return ownEntityShortLabel(ownLegalEntity);
  }

  private ownEntitiesByCnpjCache: { at: number; map: Map<string, LegalEntity> } | null = null;
  private ownEntitiesByCnpj(): Map<string, LegalEntity> {
    if (this.ownEntitiesByCnpjCache && Date.now() - this.ownEntitiesByCnpjCache.at < 60_000) return this.ownEntitiesByCnpjCache.map;
    const map = new Map<string, LegalEntity>();
    for (const entity of this.listLegalEntities({ status: "all" })) { const cnpj = this.onlyDigits(entity.cnpj ?? ""); if (cnpj) map.set(cnpj, entity); }
    this.ownEntitiesByCnpjCache = { at: Date.now(), map };
    return map;
  }

  private fiscalSnapshotPartyName(document: FiscalDocument, partyKey: "issuer" | "recipient"): string | null {
    const party = this.fiscalSnapshotParty(document, partyKey);
    return this.stringOrNull(party?.legalName) ?? this.stringOrNull(party?.tradeName);
  }

  private fiscalSnapshotPartyDocument(document: FiscalDocument, partyKey: "issuer" | "recipient"): string | null {
    const party = this.fiscalSnapshotParty(document, partyKey);
    const value = this.stringOrNull(party?.cnpjCpf);
    return value ? this.onlyDigits(value) : null;
  }

  private fiscalDocumentCompanyName(document: FiscalDocument, ownLegalEntity: LegalEntity): string | null {
    const linkedEntity = document.partnerLegalEntityId ? this.getPartnerLegalEntity(document.partnerLegalEntityId) : null;
    if (linkedEntity) return linkedEntity.legalName || linkedEntity.tradeName;

    const issuerName = this.fiscalSnapshotPartyName(document, "issuer");
    const recipientName = this.fiscalSnapshotPartyName(document, "recipient");
    const issuerDocument = this.fiscalSnapshotPartyDocument(document, "issuer") ?? (document.accessKey ? document.accessKey.slice(6, 20) : null);
    const recipientDocument = this.fiscalSnapshotPartyDocument(document, "recipient");
    const ownDocument = this.onlyDigits(ownLegalEntity.cnpj);

    if (ownDocument && issuerDocument === ownDocument) return recipientName ?? issuerName;
    if (ownDocument && recipientDocument === ownDocument) return issuerName ?? recipientName;
    if (document.direction === "INBOUND") return issuerName ?? recipientName;
    if (document.direction === "OUTBOUND") return recipientName ?? issuerName;
    return issuerName ?? recipientName;
  }

  private fiscalDocumentChargeDestinationName(document: FiscalDocument, operation: Operation, ownLegalEntity: LegalEntity): string | null {
    // Numa nota triangulada, o responsavel pela cobranca e o cliente/corretor,
    // enquanto o destino exibido na nota e no PDF deve ser a razao social do
    // destinatario fiscal lida do XML (ex.: JH CAFE LTDA).
    if (document.secondaryResponsiblePartnerId && operation.operationType === "SALE") {
      return this.fiscalSnapshotPartyName(document, "recipient")
        ?? this.fiscalDocumentCompanyName(document, ownLegalEntity);
    }
    if (this.isSaleIssuedByThirdPartyToOwn(document, operation, ownLegalEntity)) return this.fiscalSnapshotPartyName(document, "recipient");
    return this.fiscalDocumentCompanyName(document, ownLegalEntity);
  }

  // Venda emitida por outra empresa para a nossa (ex.: FRANCA x VILLA): o
  // EMITENTE da cobranca ja mostra a FRANCA, entao a EMPRESA e' a destinataria.
  private isSaleIssuedByThirdPartyToOwn(document: FiscalDocument, operation: Operation, ownLegalEntity: LegalEntity): boolean {
    if (operation.operationType !== "SALE") return false;
    const ownDocument = this.onlyDigits(ownLegalEntity.cnpj);
    const issuerDocument = this.fiscalSnapshotPartyDocument(document, "issuer") ?? (document.accessKey ? document.accessKey.slice(6, 20) : null);
    const recipientDocument = this.fiscalSnapshotPartyDocument(document, "recipient");
    return Boolean(ownDocument && recipientDocument === ownDocument && issuerDocument && issuerDocument !== ownDocument && this.fiscalSnapshotPartyName(document, "recipient"));
  }

  private reserveOperationsForCharge(clientChargeId: string, operationIds: string[]): void {
    const charge = this.getClientCharge(clientChargeId).charge;
    const now = new Date().toISOString();

    // A sincronizacao trabalha tabela por tabela. Se uma previa interna foi
    // criada e removida entre dois ciclos, uma versao antiga podia reaparecer
    // apenas em client_charge_operations, enquanto operations continuava como
    // UNBILLED. Repara esse estado antes de tentar reservar para evitar a
    // mensagem tecnica de UNIQUE constraint e, principalmente, dupla cobranca.
    this.reconcileClientChargeOperationLinks();

    // Garante a mesma conversao usada na tela de notas antes de congelar o
    // snapshot da cobranca. E' uma segunda barreira para rascunhos criados por
    // fluxos que nao passaram pela busca de operacoes da tela.
    const operationOrganizations = Array.from(new Set(
      operationIds.map((operationId) => this.getOperation(operationId).organizationId)
    ));
    operationOrganizations.forEach((organizationId) => {
      this.normalizeUnbilledOperationSacksFromFiscalItems({
        organizationId,
        responsiblePartnerId: charge.clientPartnerId
      });
    });

    operationIds.forEach((operationId) => {
      const operation = this.getOperation(operationId);
      if (operation.responsiblePartnerId !== charge.clientPartnerId) throw new Error("Operacao fora do escopo da cobranca.");
      if (!["DRAFT", "CONFIRMED"].includes(operation.status)) throw new Error("Operacao com pendencias ou cancelada.");
      if (operation.billingStatus !== "UNBILLED" && operation.clientChargeId !== charge.id) throw new Error("Operacao ja reservada ou cobrada.");
      if (operation.rateWasManuallyOverridden && operation.serviceAmountCents === 0 && operation.manualOverrideReason === IGNORED_IN_CHARGE_REASON) throw new Error("Nota marcada como ignorada na cobranca: coloque o valor por saca nela de novo para cobrar.");
      const doc = this.getFiscalDocument(operation.fiscalDocumentId).document;
      if (!["DRAFT", "CONFIRMED"].includes(doc.status) || doc.hasPendingIssues) throw new Error("Nota com pendencias ou cancelada nao pode ser cobrada.");
      if (this.documentRequiresContract(doc) && !doc.contractNumber) throw new Error("Contrato obrigatorio ausente.");
      if (operation.operationType !== "SALE" || (operation.appliedRateValueCents <= 0 && !operation.rateWasManuallyOverridden)) throw new Error("Operacao sem tarifa de venda valida.");
      const product = operation.productId ? this.getProduct(operation.productId) : null;
      const ownLegalEntity = this.getLegalEntity(operation.ownLegalEntityId);
      const issuerName = this.fiscalSnapshotPartyName(doc, "issuer") ?? (ownLegalEntity.legalName || ownLegalEntity.tradeName);
      const companyName = this.fiscalDocumentChargeDestinationName(doc, operation, ownLegalEntity) ?? issuerName;
      this.db.prepare(`INSERT INTO client_charge_operations (
        id, client_charge_id, operation_id, own_legal_entity_id_snapshot, own_legal_entity_name_snapshot, operation_date_snapshot, fiscal_document_number_snapshot,
        fiscal_document_series_snapshot, issuer_name_snapshot, destination_name_snapshot, product_name_snapshot, operation_scope_snapshot, quantity_sacks_decimal_snapshot,
        service_rate_cents_snapshot, service_amount_cents_snapshot, created_at, contract_number_snapshot, billing_observations_snapshot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), charge.id, operation.id, operation.ownLegalEntityId, ownLegalEntity.legalName || ownLegalEntity.tradeName, doc.issueDate, doc.documentNumber, doc.series, issuerName, companyName, product?.name ?? null, operation.operationScope, operation.quantitySacks, operation.appliedRateValueCents, operation.serviceAmountCents, now, doc.contractNumber ?? null, doc.billingObservations ?? null);
      this.db.prepare("UPDATE operations SET billing_status = 'RESERVED', client_charge_id = ?, updated_at = ? WHERE id = ?").run(charge.id, now, operation.id);
      const invoiceDae = this.withInvoiceDae(doc);
      const freightCents = doc.freightDaeAmountCents ?? 0;
      const invoiceCents = invoiceDae.invoiceDaeAmountCents ?? 0;
      if (freightCents > 0 || invoiceCents > 0) {
        // Um ajuste por nota em cada cobranca (indice unico): DAE de frete e
        // DAE da nota da mesma NF entram juntos, com os dois valores descritos.
        const parts: string[] = [];
        if (freightCents > 0) parts.push(`frete${doc.freightDaeReference ? ` (DAE ${doc.freightDaeReference})` : ""} R$ ${(freightCents / 100).toFixed(2).replace(".", ",")}`);
        if (invoiceCents > 0) parts.push(`nota fiscal${invoiceDae.invoiceDaeReference ? ` (DAE ${invoiceDae.invoiceDaeReference})` : ""} R$ ${(invoiceCents / 100).toFixed(2).replace(".", ",")}`);
        const description = freightCents > 0 && invoiceCents > 0
          ? `DAE de frete e DAE da nota referentes a NF ${doc.documentNumber}`
          : freightCents > 0
            ? `DAE de frete referente a NF ${doc.documentNumber}${doc.freightDaeReference ? ` - DAE ${doc.freightDaeReference}` : ""}`
            : `DAE referente a NF ${doc.documentNumber}${invoiceDae.invoiceDaeReference ? ` - DAE ${invoiceDae.invoiceDaeReference}` : ""}`;
        this.db.prepare(`INSERT OR IGNORE INTO client_charge_adjustments (
          id, client_charge_id, ledger_entry_id, source_fiscal_document_id, adjustment_type, effect, description, reason, amount_cents, sort_order, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, 'SURCHARGE', 'INCREASE_RECEIVABLE', ?, ?, ?, 40, ?, ?)`)
          .run(randomUUID(), charge.id, doc.id, description, `DAE registrado na nota fiscal ${doc.documentNumber}: ${parts.join(" + ")}.`, freightCents + invoiceCents, now, now);
      }
    });
  }

  private reconcileClientChargeOperationLinks(): void {
    const now = new Date().toISOString();
    const stalePreviewRows = this.db.prepare(`
      SELECT DISTINCT cc.id
      FROM client_charges cc
      JOIN client_charge_operations cco ON cco.client_charge_id = cc.id AND cco.released_at IS NULL
      JOIN operations o ON o.id = cco.operation_id
      WHERE cc.status = 'DRAFT'
        AND cc.notes = 'PREVIA INTERNA'
        AND (o.billing_status = 'UNBILLED' OR o.client_charge_id IS NULL OR o.client_charge_id <> cc.id)
    `).all() as Array<{ id: string }>;

    const run = this.db.transaction(() => {
      for (const row of stalePreviewRows) {
        this.db.prepare("UPDATE client_charge_operations SET released_at = ? WHERE client_charge_id = ? AND released_at IS NULL").run(now, row.id);
        this.db.prepare("UPDATE operations SET billing_status = 'UNBILLED', client_charge_id = NULL, updated_at = ? WHERE client_charge_id = ?").run(now, row.id);
        this.db.prepare(`UPDATE client_charges
          SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?, updated_at = ?
          WHERE id = ? AND status = 'DRAFT'`)
          .run(now, "Previa interna temporaria liberada automaticamente apos sincronizacao incompleta.", now, row.id);
        this.recordChargeStatus(row.id, "DRAFT", "CANCELLED", "Previa interna temporaria liberada automaticamente apos sincronizacao incompleta.");
      }

      const activeLinks = this.db.prepare(`
        SELECT cco.id AS linkId, cco.client_charge_id AS chargeId, o.id AS operationId,
          o.billing_status AS billingStatus, o.client_charge_id AS operationChargeId, cc.status AS chargeStatus
        FROM client_charge_operations cco
        JOIN operations o ON o.id = cco.operation_id
        JOIN client_charges cc ON cc.id = cco.client_charge_id
        WHERE cco.released_at IS NULL
      `).all() as Array<{ linkId: string; chargeId: string; operationId: string; billingStatus: string; operationChargeId: string | null; chargeStatus: ClientCharge["status"] }>;

      for (const link of activeLinks) {
        if (["CANCELLED", "REPLACED"].includes(link.chargeStatus)) {
          this.db.prepare("UPDATE client_charge_operations SET released_at = ? WHERE id = ?").run(now, link.linkId);
          this.db.prepare("UPDATE operations SET billing_status = 'UNBILLED', client_charge_id = NULL, updated_at = ? WHERE id = ? AND client_charge_id = ?")
            .run(now, link.operationId, link.chargeId);
          continue;
        }
        const expectedBillingStatus = ["DRAFT", "PENDING_REVIEW"].includes(link.chargeStatus) ? "RESERVED" : "BILLED";
        if (link.billingStatus !== expectedBillingStatus || link.operationChargeId !== link.chargeId) {
          this.db.prepare("UPDATE operations SET billing_status = ?, client_charge_id = ?, updated_at = ? WHERE id = ?")
            .run(expectedBillingStatus, link.chargeId, now, link.operationId);
        }
      }
    });
    run();
  }

  private recalculateClientCharge(id: string): void {
    const operations = (this.db.prepare("SELECT * FROM client_charge_operations WHERE client_charge_id = ? AND released_at IS NULL").all(id) as DbRecord[]).map(mapClientChargeOperation);
    const adjustments = (this.db.prepare("SELECT * FROM client_charge_adjustments WHERE client_charge_id = ?").all(id) as DbRecord[]).map(mapClientChargeAdjustment);
    const payments = (this.db.prepare("SELECT * FROM client_payment_allocations WHERE client_charge_id = ? AND cancelled_at IS NULL").all(id) as DbRecord[]).map(mapClientPaymentAllocation);
    const subtotal = operations.reduce((sum, item) => sum + item.serviceAmountCentsSnapshot, 0);
    const additions = adjustments.filter((item) => item.effect === "INCREASE_RECEIVABLE").reduce((sum, item) => sum + item.amountCents, 0);
    const deductions = adjustments.filter((item) => item.effect === "REDUCE_RECEIVABLE").reduce((sum, item) => sum + item.amountCents, 0);
    // Pode ficar negativo (ex.: nota tirada da cobranca e o desconto passou do
    // valor das notas). O negativo vira credito do cliente para a proxima
    // cobranca (syncChargeCarryoverCredit), em vez de sumir como R$ 0,00.
    const finalAmount = subtotal + additions - deductions;
    const paid = payments.reduce((sum, item) => sum + item.amountCents, 0);
    const open = Math.max(0, finalAmount - paid);
    const current = mapClientCharge(this.db.prepare("SELECT * FROM client_charges WHERE id = ?").get(id) as DbRecord);
    let status = current.status;
    if (!["DRAFT", "PENDING_REVIEW", "CANCELLED", "REPLACED"].includes(status)) {
      status = open === 0 ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "ISSUED";
      if (status === "ISSUED" && current.dueDate && current.dueDate < new Date().toISOString().slice(0, 10)) status = "OVERDUE";
    }
    this.db.prepare("UPDATE client_charges SET subtotal_services_cents = ?, additions_cents = ?, deductions_cents = ?, final_amount_cents = ?, paid_amount_cents = ?, open_amount_cents = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(subtotal, additions, deductions, finalAmount, paid, open, status, new Date().toISOString(), id);
    this.db.prepare("UPDATE client_ledger_entries SET amount_cents = ?, updated_at = ? WHERE client_charge_id = ? AND entry_type = 'SERVICE_CHARGE'")
      .run(Math.max(0, finalAmount), new Date().toISOString(), id);
    if (!["DRAFT", "PENDING_REVIEW", "CANCELLED", "REPLACED"].includes(status)) this.syncChargeCarryoverCredit(current, finalAmount);
  }

  // Cobranca emitida com valor negativo: o que passou vira um credito na
  // conta-corrente do cliente (referencia SALDO-COBRANCA), datado no fim do
  // periodo, e entra sozinho na proxima cobranca dele. Se a cobranca mudar,
  // o credito acompanha enquanto ainda nao foi usado.
  private syncChargeCarryoverCredit(charge: ClientCharge, finalAmount: number): void {
    const wanted = finalAmount < 0 ? -finalAmount : 0;
    const now = new Date().toISOString();
    const existing = this.db.prepare("SELECT id, amount_cents AS amount, COALESCE(available_amount_cents, 0) AS available FROM client_ledger_entries WHERE client_charge_id = ? AND entry_type = 'CREDIT' AND reference_number = 'SALDO-COBRANCA' AND status <> 'CANCELLED' LIMIT 1")
      .get(charge.id) as { id: string; amount: number; available: number } | undefined;
    if (!existing) {
      if (wanted <= 0) return;
      const label = `Saldo a favor da cobranca ${chargePeriodLabel(charge)}`;
      this.db.prepare("INSERT INTO client_ledger_entries (id, organization_id, own_legal_entity_id, client_partner_id, client_charge_id, entry_type, effect, amount_cents, entry_date, description, reference_number, notes, status, available_amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'CREDIT', 'REDUCE_RECEIVABLE', ?, ?, ?, 'SALDO-COBRANCA', ?, 'CONFIRMED', ?, ?, ?)")
        .run(randomUUID(), charge.organizationId, charge.ownLegalEntityId, charge.clientPartnerId, charge.id, wanted, charge.periodEnd, label, label, wanted, now, now);
      return;
    }
    const used = existing.amount - existing.available;
    if (wanted === existing.amount) return;
    if (wanted <= 0 && used === 0) {
      this.db.prepare("UPDATE client_ledger_entries SET status = 'CANCELLED', available_amount_cents = 0, cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?")
        .run(now, "Cobranca deixou de ter saldo negativo", now, existing.id);
      return;
    }
    // Ja usado em outra cobranca alem do novo valor: mantem o que foi usado.
    if (wanted < used) return;
    this.db.prepare("UPDATE client_ledger_entries SET amount_cents = ?, available_amount_cents = ?, updated_at = ? WHERE id = ?")
      .run(wanted, wanted - used, now, existing.id);
  }

  private buildChargeSnapshot(id: string): Record<string, unknown> {
    const detail = this.getClientCharge(id);
    return {
      charge: detail.charge,
      operations: detail.operations,
      adjustments: detail.adjustments,
      organization: this.getOrganization(detail.charge.organizationId),
      ownLegalEntity: this.getLegalEntity(detail.charge.ownLegalEntityId),
      client: this.getBusinessPartner(detail.charge.clientPartnerId)
    };
  }

  private updateChargeStatus(id: string, nextStatus: ClientCharge["status"], reason: string): void {
    const current = this.getClientCharge(id).charge;
    this.db.prepare("UPDATE client_charges SET status = ?, updated_at = ? WHERE id = ?").run(nextStatus, new Date().toISOString(), id);
    this.recordChargeStatus(id, current.status, nextStatus, reason);
  }

  private recordChargeStatus(id: string, previous: string | null, next: string, reason: string): void {
    this.db.prepare("INSERT INTO charge_status_history (id, client_charge_id, previous_status, next_status, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), id, previous, next, reason, new Date().toISOString());
  }

  private refreshChargeComputedStatus(charge: ClientCharge, persist = true): ClientCharge {
    if (charge.status === "ISSUED" && charge.openAmountCents > 0 && charge.dueDate && charge.dueDate < new Date().toISOString().slice(0, 10)) {
      if (persist) this.db.prepare("UPDATE client_charges SET status = 'OVERDUE', updated_at = ? WHERE id = ?").run(new Date().toISOString(), charge.id);
      return { ...charge, status: "OVERDUE" };
    }
    return charge;
  }

  private getLedgerEntry(id: string): ClientLedgerEntry {
    const row = this.db.prepare("SELECT * FROM client_ledger_entries WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Lancamento nao encontrado.");
    return mapClientLedgerEntry(row);
  }

  private getClientPayment(id: string): ClientPayment {
    const row = this.db.prepare("SELECT * FROM client_payments WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Pagamento nao encontrado.");
    return mapClientPayment(row);
  }

  private sumPaymentAllocated(paymentId: string): number {
    const row = this.db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM client_payment_allocations WHERE client_payment_id = ? AND cancelled_at IS NULL").get(paymentId) as { total: number };
    return Number(row.total);
  }

  private assertSameChargeScope(charge: ClientCharge, entry: ClientLedgerEntry): void {
    if (charge.organizationId !== entry.organizationId || charge.ownLegalEntityId !== entry.ownLegalEntityId || charge.clientPartnerId !== entry.clientPartnerId) throw new Error("Lancamento fora do escopo da cobranca.");
  }

  private assertSamePaymentScope(charge: ClientCharge, payment: ClientPayment): void {
    if (charge.organizationId !== payment.organizationId || charge.ownLegalEntityId !== payment.ownLegalEntityId || charge.clientPartnerId !== payment.clientPartnerId) throw new Error("Pagamento fora do escopo da cobranca.");
  }

  async listExpenseCategories(organizationId: string): Promise<ExpenseCategory[]> {
    await this.ensureDefaultExpenseCategories(organizationId);
    return (this.db.prepare("SELECT * FROM expense_categories WHERE organization_id = ? ORDER BY is_active DESC, name").all(organizationId) as DbRecord[]).map(mapExpenseCategory);
  }

  async createExpenseCategory(input: unknown): Promise<ExpenseCategory> {
    const data = expenseCategoryInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.parentCategoryId) this.assertExpenseCategoryScope(data.parentCategoryId, data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    const row: DbRecord = { id, organization_id: data.organizationId, parent_category_id: data.parentCategoryId, name: data.name, code: data.code, expense_nature: data.expenseNature, description: data.description, is_active: data.isActive, created_at: now, updated_at: now };
    this.upsertLocalRow("expense_categories", row);
    return this.getExpenseCategory(id);
  }

  async updateExpenseCategory(id: string, input: unknown): Promise<ExpenseCategory> {
    const current = this.getExpenseCategory(id);
    const data = expenseCategoryInputSchema.parse(input);
    if (current.organizationId !== data.organizationId) throw new Error("Categoria fora da organizacao.");
    if (data.parentCategoryId) {
      if (data.parentCategoryId === id) throw new Error("Categoria pai invalida.");
      this.assertExpenseCategoryScope(data.parentCategoryId, data.organizationId);
      this.assertNoExpenseCategoryCycle(id, data.parentCategoryId);
    }
    const patch: DbRecord = { parent_category_id: data.parentCategoryId, name: data.name, code: data.code, expense_nature: data.expenseNature, description: data.description, is_active: data.isActive, updated_at: new Date().toISOString() };
    this.patchLocalRow("expense_categories", id, patch);
    return this.getExpenseCategory(id);
  }

  async activateExpenseCategory(id: string): Promise<ExpenseCategory> {
    const patch: DbRecord = { is_active: true, updated_at: new Date().toISOString() };
    this.patchLocalRow("expense_categories", id, patch);
    return this.getExpenseCategory(id);
  }

  async deactivateExpenseCategory(id: string): Promise<ExpenseCategory> {
    const patch: DbRecord = { is_active: false, updated_at: new Date().toISOString() };
    this.patchLocalRow("expense_categories", id, patch);
    return this.getExpenseCategory(id);
  }

  getExpenseCategory(id: string): ExpenseCategory {
    const row = this.db.prepare("SELECT * FROM expense_categories WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Categoria nao encontrada.");
    return mapExpenseCategory(row);
  }

  listCostCenters(filters: { organizationId: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" }): CostCenter[] {
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      where.push("(own_legal_entity_id = ? OR own_legal_entity_id IS NULL)");
      params.push(filters.ownLegalEntityId);
    }
    return (this.db.prepare(`SELECT * FROM cost_centers WHERE ${where.join(" AND ")} ORDER BY is_active DESC, name`).all(...params) as DbRecord[])
      .map(mapCostCenter)
      .filter((item) => this.matchesStatus(item.isActive, filters.status ?? "all"));
  }

  createCostCenter(input: unknown): CostCenter {
    const data = costCenterInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.ownLegalEntityId) this.assertLegalEntityScope(data.ownLegalEntityId, data.organizationId);
    if (data.locationId) this.assertLocationScope(data.locationId, data.organizationId, data.ownLegalEntityId);
    if (data.parentCostCenterId) this.assertCostCenterScope(data.parentCostCenterId, data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO cost_centers (id, organization_id, own_legal_entity_id, location_id, parent_cost_center_id, name, code, description, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.ownLegalEntityId, data.locationId, data.parentCostCenterId, data.name, data.code, data.description, data.isActive ? 1 : 0, now, now);
    return this.getCostCenter(id);
  }

  updateCostCenter(id: string, input: unknown): CostCenter {
    const current = this.getCostCenter(id);
    const data = costCenterInputSchema.parse(input);
    if (current.organizationId !== data.organizationId) throw new Error("Centro de custo fora da organizacao.");
    if (data.ownLegalEntityId) this.assertLegalEntityScope(data.ownLegalEntityId, data.organizationId);
    if (data.locationId) this.assertLocationScope(data.locationId, data.organizationId, data.ownLegalEntityId);
    if (data.parentCostCenterId) {
      if (data.parentCostCenterId === id) throw new Error("Centro pai invalido.");
      this.assertCostCenterScope(data.parentCostCenterId, data.organizationId);
      this.assertNoCostCenterCycle(id, data.parentCostCenterId);
    }
    this.db.prepare("UPDATE cost_centers SET own_legal_entity_id = ?, location_id = ?, parent_cost_center_id = ?, name = ?, code = ?, description = ?, is_active = ?, updated_at = ? WHERE id = ?")
      .run(data.ownLegalEntityId, data.locationId, data.parentCostCenterId, data.name, data.code, data.description, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getCostCenter(id);
  }

  activateCostCenter(id: string): CostCenter {
    this.db.prepare("UPDATE cost_centers SET is_active = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getCostCenter(id);
  }

  deactivateCostCenter(id: string): CostCenter {
    this.db.prepare("UPDATE cost_centers SET is_active = 0, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getCostCenter(id);
  }

  getCostCenter(id: string): CostCenter {
    const row = this.db.prepare("SELECT * FROM cost_centers WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Centro de custo nao encontrado.");
    return mapCostCenter(row);
  }

  listFinancialAccounts(filters: { organizationId: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" }): FinancialAccount[] {
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      where.push("own_legal_entity_id = ?");
      params.push(filters.ownLegalEntityId);
    }
    return (this.db.prepare(`SELECT * FROM financial_accounts WHERE ${where.join(" AND ")} ORDER BY is_active DESC, name`).all(...params) as DbRecord[])
      .map(mapFinancialAccount)
      .filter((item) => this.matchesStatus(item.isActive, filters.status ?? "all"));
  }

  createFinancialAccount(input: unknown): FinancialAccount {
    const data = financialAccountInputSchema.parse(input);
    this.assertLegalEntityScope(data.ownLegalEntityId, data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO financial_accounts (id, organization_id, own_legal_entity_id, name, account_type, bank_name, branch, account_identifier_masked, pix_key_description, notes, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.ownLegalEntityId, data.name, data.accountType, data.bankName, data.branch, data.accountIdentifierMasked, data.pixKeyDescription, data.notes, data.isActive ? 1 : 0, now, now);
    return this.getFinancialAccount(id);
  }

  updateFinancialAccount(id: string, input: unknown): FinancialAccount {
    const current = this.getFinancialAccount(id);
    const data = financialAccountInputSchema.parse(input);
    if (current.organizationId !== data.organizationId || current.ownLegalEntityId !== data.ownLegalEntityId) throw new Error("Conta financeira fora do escopo.");
    this.db.prepare("UPDATE financial_accounts SET name = ?, account_type = ?, bank_name = ?, branch = ?, account_identifier_masked = ?, pix_key_description = ?, notes = ?, is_active = ?, updated_at = ? WHERE id = ?")
      .run(data.name, data.accountType, data.bankName, data.branch, data.accountIdentifierMasked, data.pixKeyDescription, data.notes, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getFinancialAccount(id);
  }

  activateFinancialAccount(id: string): FinancialAccount {
    this.db.prepare("UPDATE financial_accounts SET is_active = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getFinancialAccount(id);
  }

  deactivateFinancialAccount(id: string): FinancialAccount {
    this.db.prepare("UPDATE financial_accounts SET is_active = 0, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getFinancialAccount(id);
  }

  getFinancialAccount(id: string): FinancialAccount {
    const row = this.db.prepare("SELECT * FROM financial_accounts WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Conta financeira nao encontrada.");
    return mapFinancialAccount(row);
  }

  listAccountsPayable(filters: { organizationId: string; ownLegalEntityId?: string; status?: string; supplierPartnerId?: string; readOnly?: boolean }): AccountPayable[] {
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      where.push("own_legal_entity_id = ?");
      params.push(filters.ownLegalEntityId);
    }
    if (filters.status) {
      where.push("status = ?");
      params.push(filters.status);
    }
    if (filters.supplierPartnerId) {
      where.push("supplier_partner_id = ?");
      params.push(filters.supplierPartnerId);
    }
    return (this.db.prepare(`SELECT * FROM accounts_payable WHERE ${where.join(" AND ")} ORDER BY due_date, created_at DESC`).all(...params) as DbRecord[]).map((row) => this.refreshPayableComputedStatus(mapAccountPayable(row), !filters.readOnly));
  }

  getAccountPayable(id: string): AccountPayableDetail {
    const payable = this.getPayable(id);
    return {
      payable,
      allocations: (this.db.prepare("SELECT * FROM account_payable_allocations WHERE account_payable_id = ? ORDER BY created_at").all(id) as DbRecord[]).map(mapAccountPayableAllocation),
      payments: (this.db.prepare("SELECT * FROM payable_payment_allocations WHERE account_payable_id = ? AND cancelled_at IS NULL ORDER BY allocated_at").all(id) as DbRecord[]).map(mapPayablePaymentAllocation),
      attachments: (this.db.prepare("SELECT * FROM payable_document_attachments WHERE account_payable_id = ? AND removed_at IS NULL ORDER BY created_at").all(id) as DbRecord[]).map(mapPayableDocumentAttachment),
      history: (this.db.prepare("SELECT * FROM payable_status_history WHERE account_payable_id = ? ORDER BY changed_at").all(id) as DbRecord[]).map(mapPayableStatusHistory)
    };
  }

  /**
   * Nota a nota que compoe um acerto de compras (gerado por
   * generatePurchaseSettlement) -- e' esse detalhamento que serve de prova em
   * caso de cobranca indevida do fornecedor, entao precisa continuar
   * consultavel depois do acerto confirmado, nao so' no momento da geracao.
   */
  listAccountPayableOperations(accountPayableId: string): AccountPayableOperation[] {
    this.getPayable(accountPayableId);
    return (this.db.prepare("SELECT * FROM account_payable_operations WHERE account_payable_id = ? ORDER BY operation_date_snapshot, created_at").all(accountPayableId) as DbRecord[]).map(mapAccountPayableOperation);
  }

  createAccountPayableDraft(input: unknown): AccountPayableDetail {
    const data = accountPayableInputSchema.parse(input);
    this.assertPayableInputScope(data);
    const totals = this.calculatePayableAmounts(data.originalAmountCents, data.discountCents, data.interestCents, data.penaltyCents, data.otherAdditionsCents);
    const id = randomUUID();
    const now = new Date().toISOString();
    const status = data.amountStatus === "PENDING" ? "DRAFT" : "DRAFT";
    this.db.prepare(`INSERT INTO accounts_payable (
      id, organization_id, own_legal_entity_id, supplier_partner_id, supplier_legal_entity_id, payee_name_snapshot, payee_tax_id_snapshot,
      category_id, default_cost_center_id, default_location_id, source, description, document_type, document_number,
      competence_date, issue_date, due_date, original_amount_cents, discount_cents, interest_cents, penalty_cents, other_additions_cents,
      final_amount_cents, paid_amount_cents, open_amount_cents, amount_status, planned_payment_method, pix_key, status, notes, internal_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.supplierPartnerId, data.supplierLegalEntityId, data.payeeNameSnapshot, this.cleanOptionalTaxId(data.payeeTaxIdSnapshot), data.categoryId, data.defaultCostCenterId, data.defaultLocationId, data.source, data.description, data.documentType, data.documentNumber, data.competenceDate, data.issueDate, data.dueDate, data.originalAmountCents, data.discountCents, data.interestCents, data.penaltyCents, data.otherAdditionsCents, totals.finalAmountCents, totals.openAmountCents, data.amountStatus, data.plannedPaymentMethod, data.plannedPaymentMethod === "PIX" ? data.pixKey : null, status, data.notes, data.internalNotes, now, now);
    if (data.isPersonal) this.db.prepare("UPDATE accounts_payable SET is_personal = 1 WHERE id = ?").run(id);
    this.recordPayableStatus(id, null, status, "Rascunho criado");
    return this.getAccountPayable(id);
  }

  updateAccountPayable(id: string, input: unknown): AccountPayableDetail {
    const current = this.getPayable(id);
    if (["PAID", "CANCELLED"].includes(current.status)) throw new Error("Conta paga ou cancelada nao pode ser editada silenciosamente.");
    const data = accountPayableInputSchema.parse(input);
    this.assertPayableInputScope(data);
    if (current.organizationId !== data.organizationId || current.ownLegalEntityId !== data.ownLegalEntityId) throw new Error("Conta fora do escopo.");
    const totals = this.calculatePayableAmounts(data.originalAmountCents, data.discountCents, data.interestCents, data.penaltyCents, data.otherAdditionsCents, current.paidAmountCents);
    this.db.prepare(`UPDATE accounts_payable SET supplier_partner_id = ?, supplier_legal_entity_id = ?, payee_name_snapshot = ?, payee_tax_id_snapshot = ?,
      category_id = ?, default_cost_center_id = ?, default_location_id = ?, source = ?, description = ?, document_type = ?, document_number = ?,
      competence_date = ?, issue_date = ?, due_date = ?, original_amount_cents = ?, discount_cents = ?, interest_cents = ?, penalty_cents = ?,
      other_additions_cents = ?, final_amount_cents = ?, open_amount_cents = ?, amount_status = ?, planned_payment_method = ?, pix_key = ?, notes = ?, internal_notes = ?, updated_at = ? WHERE id = ?`)
      .run(data.supplierPartnerId, data.supplierLegalEntityId, data.payeeNameSnapshot, this.cleanOptionalTaxId(data.payeeTaxIdSnapshot), data.categoryId, data.defaultCostCenterId, data.defaultLocationId, data.source, data.description, data.documentType, data.documentNumber, data.competenceDate, data.issueDate, data.dueDate, data.originalAmountCents, data.discountCents, data.interestCents, data.penaltyCents, data.otherAdditionsCents, totals.finalAmountCents, totals.openAmountCents, data.amountStatus, data.plannedPaymentMethod, data.plannedPaymentMethod === "PIX" ? data.pixKey : null, data.notes, data.internalNotes, new Date().toISOString(), id);
    this.refreshPayableStatus(id);
    return this.getAccountPayable(id);
  }

  confirmAccountPayable(id: string): AccountPayableDetail {
    const run = this.db.transaction(() => {
      const payable = this.getPayable(id);
      if (payable.amountStatus !== "CONFIRMED" || payable.finalAmountCents === null) throw new Error("Informe valor confirmado antes de abrir a conta.");
      const next = payable.openAmountCents === 0 ? "PAID" : "OPEN";
      this.db.prepare("UPDATE accounts_payable SET status = ?, confirmed_at = COALESCE(confirmed_at, ?), updated_at = ? WHERE id = ?").run(next, new Date().toISOString(), new Date().toISOString(), id);
      this.recordPayableStatus(id, payable.status, next, "Conta confirmada");
      this.validatePayableAllocations(id);
    });
    run();
    return this.getAccountPayable(id);
  }

  // Espelha createClientChargeDraft + reserveOperationsForCharge + issueClientCharge,
  // mas do lado de compra: junta operacoes de compra CONFIRMADAS e ainda nao
  // acertadas de um fornecedor numa unica conta a pagar, com o detalhamento
  // nota a nota preservado em account_payable_operations (e' esse
  // detalhamento que serve de prova em caso de cobranca indevida do
  // fornecedor). Diferente do lado de cobranca, o valor aqui e' sempre
  // CONFIRMED (ja veio de preco por saca previamente cadastrado, nunca
  // estimado) -- por isso confirma na hora, sem passar por rascunho manual.
  async generatePurchaseSettlement(input: unknown): Promise<AccountPayableDetail> {
    const data = generatePurchaseSettlementInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const supplier = this.assertSupplierPartner(data.supplierPartnerId, data.organizationId);
    const ownLegalEntity = this.getLegalEntity(data.ownLegalEntityId);
    const operations = data.operationIds.map((operationId) => {
      const operation = this.getOperation(operationId);
      if (operation.responsiblePartnerId !== data.supplierPartnerId) throw new Error("Operacao fora do escopo do acerto.");
      if (operation.operationType !== "PURCHASE") throw new Error("Somente operacoes de compra entram num acerto de fornecedor.");
      const document = this.getFiscalDocument(operation.fiscalDocumentId).document;
      if (!["DRAFT", "CONFIRMED"].includes(operation.status) || !["DRAFT", "CONFIRMED"].includes(document.status) || document.hasPendingIssues || operation.appliedRateValueCents <= 0) throw new Error("Nota com pendencias ou sem regra de entrada nao pode entrar no acerto.");
      if (operation.purchaseSettlementStatus !== "UNSETTLED") throw new Error("Operacao ja reservada ou acertada.");
      return operation;
    });
    const primaryLegalEntity = this.listPartnerLegalEntities(supplier.id).find((entity) => entity.isPrimary && entity.isActive) ?? this.listPartnerLegalEntities(supplier.id).find((entity) => entity.isActive) ?? null;
    const originalAmountCents = operations.reduce((sum, operation) => sum + operation.serviceAmountCents, 0);
    const now = new Date().toISOString();
    const payableId = randomUUID();
    const trx = this.db.transaction(() => {
      this.db.prepare(`INSERT INTO accounts_payable (
        id, organization_id, own_legal_entity_id, supplier_partner_id, supplier_legal_entity_id, payee_name_snapshot, payee_tax_id_snapshot,
        category_id, default_cost_center_id, default_location_id, source, description, document_type, document_number,
        competence_date, issue_date, due_date, original_amount_cents, discount_cents, interest_cents, penalty_cents, other_additions_cents,
        final_amount_cents, paid_amount_cents, open_amount_cents, amount_status, status, notes, internal_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'IMPORT', ?, NULL, NULL, ?, ?, ?, ?, 0, 0, 0, 0, ?, 0, ?, 'CONFIRMED', 'DRAFT', ?, NULL, ?, ?)`)
        .run(payableId, data.organizationId, data.ownLegalEntityId, supplier.id, primaryLegalEntity?.id ?? null, supplier.displayName, this.cleanOptionalTaxId(primaryLegalEntity?.cnpj ?? null), data.categoryId, `Acerto de compras - ${supplier.displayName}`, now.slice(0, 10), now.slice(0, 10), data.dueDate, originalAmountCents, originalAmountCents, originalAmountCents, data.notes, now, now);
      this.recordPayableStatus(payableId, null, "DRAFT", "Rascunho criado a partir de acerto de compras");
      for (const operation of operations) {
        const doc = this.getFiscalDocument(operation.fiscalDocumentId).document;
        const product = operation.productId ? this.getProduct(operation.productId) : null;
        this.db.prepare(`INSERT INTO account_payable_operations (
          id, account_payable_id, operation_id, own_legal_entity_id_snapshot, own_legal_entity_name_snapshot, supplier_partner_id_snapshot,
          operation_date_snapshot, fiscal_document_number_snapshot, fiscal_document_series_snapshot, product_name_snapshot, operation_scope_snapshot,
          quantity_sacks_decimal_snapshot, purchase_rate_cents_snapshot, purchase_amount_cents_snapshot, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(randomUUID(), payableId, operation.id, operation.ownLegalEntityId, ownLegalEntity.tradeName, supplier.id, operation.operationDate, doc.documentNumber, doc.series, product?.name ?? null, operation.operationScope, operation.quantitySacks, operation.appliedRateValueCents, operation.serviceAmountCents, now);
        this.db.prepare("UPDATE operations SET purchase_settlement_status = 'RESERVED', account_payable_id = ?, updated_at = ? WHERE id = ?").run(payableId, now, operation.id);
      }
      const payable = this.getPayable(payableId);
      const next = payable.openAmountCents === 0 ? "PAID" : "OPEN";
      this.db.prepare("UPDATE accounts_payable SET status = ?, confirmed_at = ?, updated_at = ? WHERE id = ?").run(next, now, now, payableId);
      this.recordPayableStatus(payableId, "DRAFT", next, "Acerto de compras confirmado");
      this.db.prepare("UPDATE operations SET purchase_settlement_status = 'SETTLED', updated_at = ? WHERE account_payable_id = ?").run(now, payableId);
    });
    trx();
    return this.getAccountPayable(payableId);
  }

  /**
   * Libera de volta pra UNSETTLED as operacoes de compra reservadas num
   * acerto -- chamada de dentro de cancelAccountPayable quando o acerto e'
   * de origem IMPORT (generatePurchaseSettlement confirma o pagamento na
   * mesma transacao que cria o registro, entao nunca existe uma janela
   * externa de "rascunho" pra desfazer antes de confirmar; cancelar o
   * pagamento e' o unico jeito de desfazer um acerto, e por isso precisa
   * necessariamente devolver as operacoes, senao elas ficam presas pra
   * sempre com purchase_settlement_status = 'SETTLED' apontando pra um
   * accounts_payable cancelado, sem poder entrar em nenhum acerto novo).
   */
  private releaseLinkedPurchaseOperations(accountPayableId: string, now: string): void {
    this.db.prepare("UPDATE account_payable_operations SET released_at = ? WHERE account_payable_id = ? AND released_at IS NULL").run(now, accountPayableId);
    this.db.prepare("UPDATE operations SET purchase_settlement_status = 'UNSETTLED', account_payable_id = NULL, updated_at = ? WHERE account_payable_id = ?").run(now, accountPayableId);
  }

  private completeKnownSupplierTriangulations(filters: { organizationId: string; ownLegalEntityId?: string | null; includeAllCompanies?: boolean; periodStart: string; periodEnd: string; supplierPartnerId?: string }): void {
    const rows = this.db.prepare(`SELECT id, organization_id, own_legal_entity_id, fiscal_snapshot_json FROM fiscal_documents
      WHERE secondary_responsible_partner_id IS NULL AND status IN ('DRAFT', 'CONFIRMED')
        AND has_pending_issues = 0 AND issue_date BETWEEN ? AND ? AND fiscal_snapshot_json IS NOT NULL`).all(filters.periodStart, filters.periodEnd) as Array<{ id: string; organization_id: string; own_legal_entity_id: string; fiscal_snapshot_json: string }>;
    this.db.transaction(() => {
      for (const row of rows) {
        if (!this.isOrganizationAllowed(row.organization_id)) continue;
        if (filters.includeAllCompanies && this.companyGroupOfOrganization(row.organization_id) !== this.companyGroupOfOrganization(filters.organizationId)) continue;
        if (!filters.includeAllCompanies && (row.organization_id !== filters.organizationId || (filters.ownLegalEntityId && row.own_legal_entity_id !== filters.ownLegalEntityId))) continue;
        let snapshot: Record<string, unknown>;
        try { snapshot = JSON.parse(row.fiscal_snapshot_json) as Record<string, unknown>; } catch { continue; }
        const detail = this.getFiscalDocument(row.id);
        if (this.isThirdPartyLegalEntity(this.getLegalEntity(detail.document.ownLegalEntityId), detail.document.organizationId)) continue;
        const operations = detail.operations.filter((op) => op.status !== "CANCELED");
        if (!operations.length || operations.some((op) => op.operationType !== "SALE")) continue;
        const secondary = this.resolveTriangulatedSecondaryPartner(snapshot, detail.document.responsiblePartnerId, "SALE", detail.document.organizationId);
        if (!secondary || (filters.supplierPartnerId && secondary.partnerId !== filters.supplierPartnerId)) continue;
        this.completeFiscalDocumentTriangulation(row.id, { secondaryResponsiblePartnerId: secondary.partnerId });
      }
    })();
  }

  findEligiblePurchaseOperations(input: unknown): Operation[] {
    const data = eligiblePurchaseOperationsInputSchema.parse(input);
    this.completeKnownSupplierTriangulations(data);
    this.assertOrganizationWritable(data.organizationId);
    const params: unknown[] = [];
    const organizationClause = this.organizationScopeClause("operations.organization_id", data.organizationId, data.includeAllCompanies, params);
    const ownLegalEntityClause = data.includeAllCompanies || !data.ownLegalEntityId ? "" : "AND operations.own_legal_entity_id = ?";
    if (!data.includeAllCompanies && data.ownLegalEntityId) params.push(data.ownLegalEntityId);
    params.push(data.supplierPartnerId, data.periodStart, data.periodEnd);
    return (this.db.prepare(`
      SELECT * FROM operations
      WHERE 1 = 1
        ${organizationClause}
        ${ownLegalEntityClause}
        AND responsible_partner_id = ?
        AND operation_date BETWEEN ? AND ?
        AND operation_type = 'PURCHASE'
        AND status IN ('DRAFT', 'CONFIRMED')
        AND applied_rate_value_cents > 0
        AND EXISTS (SELECT 1 FROM fiscal_documents f WHERE f.id = operations.fiscal_document_id AND f.status IN ('DRAFT', 'CONFIRMED') AND f.has_pending_issues = 0)
        AND purchase_settlement_status = 'UNSETTLED'
      ORDER BY operation_date, created_at
    `).all(...params) as DbRecord[]).map(mapOperation);
  }

  getSupplierPurchaseSummary(input: unknown): PartnerRateSummaryRow[] {
    const data = supplierPurchaseSummaryInputSchema.parse(input);
    this.completeKnownSupplierTriangulations(data);
    this.assertOrganizationWritable(data.organizationId);
    const settlementClause = data.includeAlreadySettled ? "" : "AND operations.purchase_settlement_status = 'UNSETTLED'";
    const params: unknown[] = [];
    const organizationClause = this.organizationScopeClause("operations.organization_id", data.organizationId, data.includeAllCompanies, params);
    const ownLegalEntityClause = data.includeAllCompanies || !data.ownLegalEntityId ? "" : "AND operations.own_legal_entity_id = ?";
    if (!data.includeAllCompanies && data.ownLegalEntityId) params.push(data.ownLegalEntityId);
    params.push(data.periodStart, data.periodEnd);
    const rows = this.db.prepare(`
      SELECT operations.responsible_partner_id AS partnerId, operations.operation_scope AS scope, operations.quantity_sacks_decimal AS sacks, operations.service_amount_cents AS amountCents
      FROM operations
      WHERE 1 = 1
        ${organizationClause}
        ${ownLegalEntityClause}
        AND operations.operation_date BETWEEN ? AND ?
        AND operations.operation_type = 'PURCHASE'
        AND operations.status IN ('DRAFT', 'CONFIRMED')
        AND operations.applied_rate_value_cents > 0
        AND EXISTS (SELECT 1 FROM fiscal_documents f WHERE f.id = operations.fiscal_document_id AND f.status IN ('DRAFT', 'CONFIRMED') AND f.has_pending_issues = 0)
        ${settlementClause}
    `).all(...params) as Array<{ partnerId: string; scope: "INTERNAL" | "EXTERNAL"; sacks: string; amountCents: number }>;

    const byPartner = new Map<string, { internalSacks: string[]; externalSacks: string[]; internalAmountCents: number; externalAmountCents: number; operationCount: number }>();
    for (const row of rows) {
      const bucket = byPartner.get(row.partnerId) ?? { internalSacks: [], externalSacks: [], internalAmountCents: 0, externalAmountCents: 0, operationCount: 0 };
      if (row.scope === "INTERNAL") {
        bucket.internalSacks.push(row.sacks);
        bucket.internalAmountCents += row.amountCents;
      } else {
        bucket.externalSacks.push(row.sacks);
        bucket.externalAmountCents += row.amountCents;
      }
      bucket.operationCount += 1;
      byPartner.set(row.partnerId, bucket);
    }

    const suppliers = this.listBusinessPartners({ role: "SUPPLIER", status: "active" });
    return suppliers
      .map((partner): PartnerRateSummaryRow => {
        const bucket = byPartner.get(partner.id);
        return {
          partnerId: partner.id,
          partnerDisplayName: partner.displayName,
          internalSacks: bucket?.internalSacks.length ? sumDecimalTexts(bucket.internalSacks) : "0",
          externalSacks: bucket?.externalSacks.length ? sumDecimalTexts(bucket.externalSacks) : "0",
          internalAmountCents: bucket?.internalAmountCents ?? 0,
          externalAmountCents: bucket?.externalAmountCents ?? 0,
          totalAmountCents: (bucket?.internalAmountCents ?? 0) + (bucket?.externalAmountCents ?? 0),
          operationCount: bucket?.operationCount ?? 0
        };
      })
      .sort((a, b) => b.totalAmountCents - a.totalAmountCents);
  }

  duplicateAccountPayable(id: string): AccountPayableDetail {
    const original = this.getPayable(id);
    return this.createAccountPayableDraft({
      organizationId: original.organizationId,
      ownLegalEntityId: original.ownLegalEntityId,
      supplierPartnerId: original.supplierPartnerId,
      supplierLegalEntityId: original.supplierLegalEntityId,
      payeeNameSnapshot: original.payeeNameSnapshot,
      payeeTaxIdSnapshot: original.payeeTaxIdSnapshot,
      categoryId: original.categoryId,
      defaultCostCenterId: original.defaultCostCenterId,
      defaultLocationId: original.defaultLocationId,
      source: "MANUAL",
      description: `${original.description} (copia)`,
      documentType: original.documentType,
      documentNumber: null,
      competenceDate: original.competenceDate,
      issueDate: original.issueDate,
      dueDate: original.dueDate,
      originalAmountCents: original.originalAmountCents,
      discountCents: original.discountCents,
      interestCents: original.interestCents,
      penaltyCents: original.penaltyCents,
      otherAdditionsCents: original.otherAdditionsCents,
      amountStatus: original.amountStatus,
      plannedPaymentMethod: original.plannedPaymentMethod,
      pixKey: original.pixKey,
      notes: original.notes,
      internalNotes: original.internalNotes
    });
  }

  findPossiblePayableDuplicates(input: unknown): AccountPayable[] {
    const data = accountPayableInputSchema.parse(input);
    const totals = this.calculatePayableAmounts(data.originalAmountCents, data.discountCents, data.interestCents, data.penaltyCents, data.otherAdditionsCents);
    const params: unknown[] = [data.organizationId, data.ownLegalEntityId, data.competenceDate, data.dueDate, data.documentNumber ?? "", data.supplierPartnerId ?? "", totals.finalAmountCents ?? data.originalAmountCents ?? -1];
    return (this.db.prepare(`SELECT * FROM accounts_payable WHERE organization_id = ? AND own_legal_entity_id = ? AND status != 'CANCELLED'
      AND (competence_date = ? OR due_date = ? OR COALESCE(document_number, '') = ? OR COALESCE(supplier_partner_id, '') = ? OR COALESCE(final_amount_cents, original_amount_cents, -1) = ?)
      ORDER BY created_at DESC LIMIT 20`).all(...params) as DbRecord[]).map(mapAccountPayable);
  }

  addPayableAllocation(input: unknown): AccountPayableDetail {
    const data = accountPayableAllocationInputSchema.parse(input);
    const payable = this.getPayable(data.accountPayableId);
    if (payable.status === "PAID") throw new Error("Rateio de conta paga exige ajuste reforcado.");
    if (data.costCenterId) this.assertCostCenterScope(data.costCenterId, payable.organizationId);
    if (data.locationId) this.assertLocationScope(data.locationId, payable.organizationId, payable.ownLegalEntityId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO account_payable_allocations (id, account_payable_id, cost_center_id, location_id, allocation_amount_cents, allocation_basis_points, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, payable.id, data.costCenterId, data.locationId, data.allocationAmountCents, data.allocationBasisPoints, data.description, now, now);
    this.validatePayableAllocations(payable.id);
    return this.getAccountPayable(payable.id);
  }

  removePayableAllocation(id: string): AccountPayableDetail {
    const row = this.db.prepare("SELECT * FROM account_payable_allocations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Rateio nao encontrado.");
    const payableId = String(row.account_payable_id);
    this.db.prepare("DELETE FROM account_payable_allocations WHERE id = ?").run(id);
    this.validatePayableAllocations(payableId);
    return this.getAccountPayable(payableId);
  }

  contestAccountPayable(id: string, reason: string): AccountPayableDetail {
    const payable = this.getPayable(id);
    if (payable.status === "PAID" || payable.status === "CANCELLED") throw new Error("Conta paga ou cancelada nao pode ser contestada.");
    const now = new Date().toISOString();
    this.db.prepare("UPDATE accounts_payable SET status = 'CONTESTED', contested_at = ?, contest_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
    this.recordPayableStatus(id, payable.status, "CONTESTED", reason);
    return this.getAccountPayable(id);
  }

  cancelAccountPayable(id: string, reason: string): AccountPayableDetail {
    const run = this.db.transaction(() => {
      const payable = this.getPayable(id);
      if (payable.paidAmountCents > 0) throw new Error("Cancele ou estorne pagamentos antes de cancelar esta conta.");
      const now = new Date().toISOString();
      this.db.prepare("UPDATE accounts_payable SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
      this.recordPayableStatus(id, payable.status, "CANCELLED", reason);
      if (payable.source === "IMPORT") this.releaseLinkedPurchaseOperations(id, now);
    });
    run();
    return this.getAccountPayable(id);
  }

  listPayableRecurringTemplates(organizationId: string): PayableRecurringTemplate[] {
    return (this.db.prepare("SELECT * FROM payable_recurring_templates WHERE organization_id = ? ORDER BY is_active DESC, description").all(organizationId) as DbRecord[]).map(mapPayableRecurringTemplate);
  }

  createPayableRecurringTemplate(input: unknown): PayableRecurringTemplate {
    const data = payableRecurringTemplateInputSchema.parse(input);
    this.assertRecurringInputScope(data);
    if (data.amountMode === "FIXED" && data.fixedAmountCents === null) throw new Error("Recorrencia fixa exige valor.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO payable_recurring_templates (
      id, organization_id, own_legal_entity_id, supplier_partner_id, supplier_legal_entity_id, payee_name_snapshot, category_id,
      default_cost_center_id, default_location_id, description, amount_mode, fixed_amount_cents, estimated_amount_cents, frequency, due_day,
      generation_lead_days, start_date, end_date, auto_generate_on_open, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.organizationId, data.ownLegalEntityId, data.supplierPartnerId, data.supplierLegalEntityId, data.payeeNameSnapshot, data.categoryId, data.defaultCostCenterId, data.defaultLocationId, data.description, data.amountMode, data.fixedAmountCents, data.estimatedAmountCents, data.frequency, data.dueDay, data.generationLeadDays, data.startDate, data.endDate, data.autoGenerateOnOpen ? 1 : 0, data.isActive ? 1 : 0, now, now);
    return this.getPayableRecurringTemplate(id);
  }

  getPayableRecurringTemplate(id: string): PayableRecurringTemplate {
    const row = this.db.prepare("SELECT * FROM payable_recurring_templates WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Recorrencia nao encontrada.");
    return mapPayableRecurringTemplate(row);
  }

  previewPayableRecurringGeneration(templateId: string, monthsAhead = 3): Array<{ competenceDate: string; dueDate: string; amountCents: number | null; amountStatus: string }> {
    const template = this.getPayableRecurringTemplate(templateId);
    return this.buildRecurringOccurrences(template, monthsAhead);
  }

  // payment: forma de pagamento e PIX dos meses gerados. Sem ele, copia do mes
  // mais recente desta conta mensal (a tabela do modelo nao guarda PIX).
  generatePayableRecurringPeriod(templateId: string, monthsAhead = 3, payment?: { plannedPaymentMethod?: string | null; pixKey?: string | null }): AccountPayable[] {
    const run = this.db.transaction(() => {
      const template = this.getPayableRecurringTemplate(templateId);
      const created: AccountPayable[] = [];
      const previous = this.db.prepare(`SELECT planned_payment_method, pix_key FROM accounts_payable
        WHERE recurring_template_id = ? AND status != 'CANCELLED' AND planned_payment_method IS NOT NULL
        ORDER BY competence_date DESC LIMIT 1`).get(template.id) as { planned_payment_method: string | null; pix_key: string | null } | undefined;
      const method = (payment?.plannedPaymentMethod ?? previous?.planned_payment_method ?? null) as AccountPayable["plannedPaymentMethod"];
      const pixKey = method === "PIX" ? (payment?.pixKey ?? previous?.pix_key ?? null) : null;
      const plannedPaymentMethod = method === "PIX" && !pixKey ? null : method;
      this.buildRecurringOccurrences(template, monthsAhead).forEach((occurrence) => {
        const existing = this.db.prepare("SELECT id FROM accounts_payable WHERE recurring_template_id = ? AND competence_date = ? AND status != 'CANCELLED'").get(template.id, occurrence.competenceDate);
        if (existing) return;
        const detail = this.createAccountPayableDraft({
          organizationId: template.organizationId,
          ownLegalEntityId: template.ownLegalEntityId,
          supplierPartnerId: template.supplierPartnerId,
          supplierLegalEntityId: template.supplierLegalEntityId,
          payeeNameSnapshot: template.payeeNameSnapshot,
          payeeTaxIdSnapshot: null,
          categoryId: template.categoryId,
          defaultCostCenterId: template.defaultCostCenterId,
          defaultLocationId: template.defaultLocationId,
          source: "RECURRING",
          description: template.description,
          documentType: null,
          documentNumber: null,
          competenceDate: occurrence.competenceDate,
          issueDate: null,
          dueDate: occurrence.dueDate,
          originalAmountCents: occurrence.amountCents,
          discountCents: 0,
          interestCents: 0,
          penaltyCents: 0,
          otherAdditionsCents: 0,
          amountStatus: occurrence.amountStatus,
          plannedPaymentMethod,
          pixKey,
          notes: null,
          internalNotes: null
        });
        this.db.prepare("UPDATE accounts_payable SET recurring_template_id = ?, status = ? WHERE id = ?").run(template.id, occurrence.amountStatus === "CONFIRMED" ? "OPEN" : "SCHEDULED", detail.payable.id);
        created.push(this.getPayable(detail.payable.id));
      });
      const last = created.at(-1);
      if (last) this.db.prepare("UPDATE payable_recurring_templates SET last_generated_competence = ?, updated_at = ? WHERE id = ?").run(last.competenceDate, new Date().toISOString(), template.id);
      return created;
    });
    return run();
  }

  createPayableInstallmentGroup(input: unknown): { group: PayableInstallmentGroup; payables: AccountPayable[] } {
    const data = payableInstallmentGroupInputSchema.parse(input);
    this.assertPayableInputScope({
      organizationId: data.organizationId,
      ownLegalEntityId: data.ownLegalEntityId,
      supplierPartnerId: data.supplierPartnerId,
      supplierLegalEntityId: data.supplierLegalEntityId,
      categoryId: data.categoryId,
      defaultCostCenterId: data.defaultCostCenterId,
      defaultLocationId: data.defaultLocationId
    });
    const run = this.db.transaction(() => {
      const groupId = randomUUID();
      const now = new Date().toISOString();
      // Lanca da parcela inicial ate a ultima (ex.: 18 a 22 de 22).
      const first = data.firstInstallmentNumber;
      const remaining = data.installmentCount - first + 1;
      const amounts = data.installmentAmountCents ? Array.from({ length: remaining }, () => data.installmentAmountCents!) : splitCents(data.totalAmountCents!, remaining);
      const groupTotal = amounts.reduce((sum, amount) => sum + amount, 0);
      this.db.prepare("INSERT INTO payable_installment_groups (id, organization_id, own_legal_entity_id, supplier_partner_id, description, total_amount_cents, installment_count, first_due_date, interval_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(groupId, data.organizationId, data.ownLegalEntityId, data.supplierPartnerId, data.description, groupTotal, data.installmentCount, data.firstDueDate, data.intervalType, now, now);
      const payables: AccountPayable[] = [];
      amounts.forEach((amount, index) => {
        const number = first + index;
        const dueDate = data.intervalType === "DAYS_30" ? addDays(data.firstDueDate, index * 30) : addMonthsSafe(data.firstDueDate, index);
        const detail = this.createAccountPayableDraft({
          organizationId: data.organizationId,
          ownLegalEntityId: data.ownLegalEntityId,
          supplierPartnerId: data.supplierPartnerId,
          supplierLegalEntityId: data.supplierLegalEntityId,
          payeeNameSnapshot: data.payeeNameSnapshot,
          payeeTaxIdSnapshot: null,
          categoryId: data.categoryId,
          defaultCostCenterId: data.defaultCostCenterId,
          defaultLocationId: data.defaultLocationId,
          source: "INSTALLMENT",
          description: `${data.description} ${number}/${data.installmentCount}`,
          documentType: null,
          documentNumber: `${number}/${data.installmentCount}`,
          competenceDate: dueDate.slice(0, 8) + "01",
          issueDate: null,
          dueDate,
          originalAmountCents: amount,
          discountCents: 0,
          interestCents: 0,
          penaltyCents: 0,
          otherAdditionsCents: 0,
          amountStatus: "CONFIRMED",
          plannedPaymentMethod: data.plannedPaymentMethod,
          pixKey: data.plannedPaymentMethod === "PIX" ? data.pixKey : null,
          notes: null,
          internalNotes: null
        });
        this.db.prepare("UPDATE accounts_payable SET installment_group_id = ?, installment_number = ?, installment_count = ?, status = 'OPEN' WHERE id = ?").run(groupId, number, data.installmentCount, detail.payable.id);
        payables.push(this.getPayable(detail.payable.id));
      });
      return { group: this.getPayableInstallmentGroup(groupId), payables };
    });
    return run();
  }

  getPayableInstallmentGroup(id: string): PayableInstallmentGroup {
    const row = this.db.prepare("SELECT * FROM payable_installment_groups WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Parcelamento nao encontrado.");
    return mapPayableInstallmentGroup(row);
  }

  createPayablePayment(input: unknown): PayablePayment {
    const data = payablePaymentInputSchema.parse(input);
    this.assertLegalEntityScope(data.ownLegalEntityId, data.organizationId);
    if (data.financialAccountId) {
      const account = this.getFinancialAccount(data.financialAccountId);
      if (account.organizationId !== data.organizationId || account.ownLegalEntityId !== data.ownLegalEntityId) throw new Error("Conta financeira fora do escopo do pagamento.");
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO payable_payments (id, organization_id, own_legal_entity_id, financial_account_id, payment_date, amount_cents, payment_method, transaction_reference, payee_name_snapshot, notes, attachment_path, attachment_hash, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)")
      .run(id, data.organizationId, data.ownLegalEntityId, data.financialAccountId, data.paymentDate, data.amountCents, data.paymentMethod, data.transactionReference, data.payeeNameSnapshot, data.notes, data.attachmentPath, data.attachmentHash, now, now);
    return this.getPayablePayment(id);
  }

  allocatePayablePayment(input: unknown): AccountPayableDetail {
    const data = payablePaymentAllocationInputSchema.parse(input);
    const run = this.db.transaction(() => {
      const payment = this.getPayablePayment(data.payablePaymentId);
      const payable = this.getPayable(data.accountPayableId);
      if (payment.organizationId !== payable.organizationId || payment.ownLegalEntityId !== payable.ownLegalEntityId) throw new Error("Pagamento fora do escopo da conta.");
      if (payable.openAmountCents === null) throw new Error("Conta sem valor confirmado.");
      const allocated = this.sumPayablePaymentAllocated(payment.id);
      if (allocated + data.amountCents > payment.amountCents) throw new Error("Pagamento sem saldo disponivel.");
      if (data.amountCents > payable.openAmountCents) throw new Error("Pagamento maior que saldo aberto.");
      this.db.prepare("INSERT INTO payable_payment_allocations (id, payable_payment_id, account_payable_id, amount_cents, allocated_at) VALUES (?, ?, ?, ?, ?)")
        .run(randomUUID(), payment.id, payable.id, data.amountCents, new Date().toISOString());
      this.recalculatePayable(payable.id);
    });
    run();
    return this.getAccountPayable(data.accountPayableId);
  }

  cancelPayablePayment(id: string, reason: string): PayablePayment {
    const run = this.db.transaction(() => {
      const payment = this.getPayablePayment(id);
      const now = new Date().toISOString();
      const payableIds = (this.db.prepare("SELECT account_payable_id FROM payable_payment_allocations WHERE payable_payment_id = ? AND cancelled_at IS NULL").all(id) as Array<{ account_payable_id: string }>).map((row) => row.account_payable_id);
      this.db.prepare("UPDATE payable_payments SET status = 'CANCELLED', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
      this.db.prepare("UPDATE payable_payment_allocations SET cancelled_at = ?, cancellation_reason = ? WHERE payable_payment_id = ? AND cancelled_at IS NULL").run(now, reason, id);
      payableIds.forEach((payableId) => this.recalculatePayable(payableId));
      return payment;
    });
    run();
    return this.getPayablePayment(id);
  }

  getPayablePayment(id: string): PayablePayment {
    const row = this.db.prepare("SELECT * FROM payable_payments WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Pagamento de conta nao encontrado.");
    return mapPayablePayment(row);
  }

  listPayablePayments(filters: { organizationId: string; ownLegalEntityId?: string }): PayablePayment[] {
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      where.push("own_legal_entity_id = ?");
      params.push(filters.ownLegalEntityId);
    }
    return (this.db.prepare(`SELECT * FROM payable_payments WHERE ${where.join(" AND ")} ORDER BY payment_date DESC`).all(...params) as DbRecord[]).map(mapPayablePayment);
  }

  addPayableAttachment(input: unknown): PayableDocumentAttachment {
    const data = addPayableAttachmentInputSchema.parse(input);
    if (!this.directories) throw new Error("Diretorios da aplicacao indisponiveis.");
    const payable = this.getPayable(data.accountPayableId);
    const id = randomUUID();
    const stored = storePayableAttachment({ sourcePath: data.sourcePath ?? "", directories: this.directories, organizationId: payable.organizationId, ownLegalEntityId: payable.ownLegalEntityId, accountPayableId: payable.id, attachmentId: id });
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO payable_document_attachments (
      id, organization_id, own_legal_entity_id, account_payable_id, payable_payment_id, attachment_kind, attachment_type,
      original_file_name, stored_file_path, file_hash, mime_type, file_extension, file_size, description, created_at, updated_at
    ) VALUES (?, ?, ?, ?, NULL, 'PAYABLE_DOCUMENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, payable.organizationId, payable.ownLegalEntityId, payable.id, data.attachmentType, stored.originalFileName, stored.storedFilePath, stored.fileHash, stored.mimeType, stored.fileExtension, stored.fileSize, data.description, now, now);
    return this.getPayableAttachment(id);
  }

  addPayablePaymentAttachment(input: unknown): PayableDocumentAttachment {
    const data = addPayablePaymentAttachmentInputSchema.parse(input);
    if (!this.directories) throw new Error("Diretorios da aplicacao indisponiveis.");
    const payment = this.getPayablePayment(data.payablePaymentId);
    const payableId = this.findFirstPayableForPayment(payment.id);
    if (!payableId) throw new Error("Pagamento precisa estar alocado antes de anexar comprovante.");
    const payable = this.getPayable(payableId);
    if (payable.organizationId !== payment.organizationId || payable.ownLegalEntityId !== payment.ownLegalEntityId) throw new Error("Pagamento fora do escopo da conta.");
    const id = randomUUID();
    const stored = storePayableAttachment({ sourcePath: data.sourcePath ?? "", directories: this.directories, organizationId: payable.organizationId, ownLegalEntityId: payable.ownLegalEntityId, accountPayableId: payable.id, payablePaymentId: payment.id, attachmentId: id });
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO payable_document_attachments (
      id, organization_id, own_legal_entity_id, account_payable_id, payable_payment_id, attachment_kind, attachment_type,
      original_file_name, stored_file_path, file_hash, mime_type, file_extension, file_size, description, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'PAYMENT_PROOF', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, payable.organizationId, payable.ownLegalEntityId, payable.id, payment.id, data.attachmentType, stored.originalFileName, stored.storedFilePath, stored.fileHash, stored.mimeType, stored.fileExtension, stored.fileSize, data.description, now, now);
    return this.getPayableAttachment(id);
  }

  listPayableAttachments(accountPayableId: string): PayableDocumentAttachment[] {
    const payable = this.getPayable(accountPayableId);
    return (this.db.prepare("SELECT * FROM payable_document_attachments WHERE account_payable_id = ? AND payable_payment_id IS NULL AND removed_at IS NULL ORDER BY created_at DESC").all(payable.id) as DbRecord[]).map(mapPayableDocumentAttachment);
  }

  listPayablePaymentAttachments(payablePaymentId: string): PayableDocumentAttachment[] {
    const payment = this.getPayablePayment(payablePaymentId);
    return (this.db.prepare("SELECT * FROM payable_document_attachments WHERE payable_payment_id = ? AND organization_id = ? AND own_legal_entity_id = ? AND removed_at IS NULL ORDER BY created_at DESC").all(payment.id, payment.organizationId, payment.ownLegalEntityId) as DbRecord[]).map(mapPayableDocumentAttachment);
  }

  getPayableAttachment(id: string): PayableDocumentAttachment {
    const row = this.db.prepare("SELECT * FROM payable_document_attachments WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Anexo nao encontrado.");
    return mapPayableDocumentAttachment(row);
  }

  getPayableAttachmentPath(id: string): string {
    const attachment = this.getPayableAttachment(id);
    if (attachment.removedAt) throw new Error("Anexo removido.");
    if (attachment.accountPayableId) this.getPayable(attachment.accountPayableId);
    if (attachment.payablePaymentId) this.getPayablePayment(attachment.payablePaymentId);
    return attachment.storedFilePath;
  }

  removePayableAttachment(id: string, reason: string | null): PayableDocumentAttachment {
    const attachment = this.getPayableAttachment(id);
    const payable = attachment.accountPayableId ? this.getPayable(attachment.accountPayableId) : null;
    if (payable && payable.status !== "DRAFT" && !reason?.trim()) throw new Error("Informe motivo para remover anexo de registro confirmado.");
    const now = new Date().toISOString();
    this.db.prepare("UPDATE payable_document_attachments SET removed_at = ?, removal_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
    return this.getPayableAttachment(id);
  }

  previewFinancialReport(input: unknown): FinancialReportPreview {
    const data = financialReportFiltersSchema.parse(input);
    const payables = this.queryFinancialReportPayables(data, "ACCOUNTS_PAYABLE");
    return this.buildFinancialPreview("ACCOUNTS_PAYABLE", data, payables);
  }

  async generateFinancialReport(input: unknown): Promise<FinancialReportGeneration> {
    const data = financialReportInputSchema.parse(input);
    if (!this.directories) throw new Error("Diretorios da aplicacao indisponiveis.");
    const organization = this.getOrganization(data.filters.organizationId);
    const ownLegalEntity = data.filters.ownLegalEntityId ? this.getLegalEntity(data.filters.ownLegalEntityId) : null;
    if (ownLegalEntity && ownLegalEntity.organizationId !== organization.id) throw new Error("CNPJ proprio fora da organizacao.");
    const payables = this.queryFinancialReportPayables(data.filters, data.reportType);
    const payments = this.queryFinancialReportPayments(data.filters, data.reportType);
    const preview = this.buildFinancialPreview(data.reportType, data.filters, payables, payments);
    const id = randomUUID();
    const result = await generateFinancialReportFile({
      directories: this.directories,
      organization,
      ownLegalEntity,
      reportType: data.reportType,
      format: data.format,
      filters: data.filters,
      preview,
      payables,
      payments,
      categories: await this.listExpenseCategories(organization.id),
      locations: this.listLocations({ organizationId: organization.id, status: "all" }),
      costCenters: this.listCostCenters({ organizationId: organization.id, status: "all" }),
      partners: this.listBusinessPartners({ organizationId: organization.id, status: "all" }),
      reportId: id
    });
    this.db.prepare("INSERT INTO financial_report_generations (id, organization_id, own_legal_entity_id, report_type, format, filters_json, file_name, stored_file_path, file_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, organization.id, ownLegalEntity?.id ?? null, data.reportType, data.format, JSON.stringify(data.filters), result.fileName, result.storedFilePath, result.fileHash, new Date().toISOString());
    return this.getFinancialReportGeneration(id);
  }

  listFinancialReportGenerations(filters: { organizationId: string; ownLegalEntityId?: string | null }): FinancialReportGeneration[] {
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      where.push("own_legal_entity_id = ?");
      params.push(filters.ownLegalEntityId);
    }
    return (this.db.prepare(`SELECT * FROM financial_report_generations WHERE ${where.join(" AND ")} ORDER BY created_at DESC`).all(...params) as DbRecord[]).map(mapFinancialReportGeneration);
  }

  getFinancialReportGeneration(id: string): FinancialReportGeneration {
    const row = this.db.prepare("SELECT * FROM financial_report_generations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Relatorio nao encontrado.");
    return mapFinancialReportGeneration(row);
  }

  getFinancialReportPath(id: string): string {
    return this.getFinancialReportGeneration(id).storedFilePath;
  }

  getFinancialSummary(organizationId: string): FinancialSummary {
    this.assertOrganizationWritable(organizationId);
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = today.slice(0, 8) + "01";
    const monthEnd = endOfMonth(monthStart);
    const sum = (sql: string, ...params: unknown[]): number => Number((this.db.prepare(sql).get(...params) as { total: number | null }).total ?? 0);
    const payableThisMonthCents = sum("SELECT COALESCE(SUM(final_amount_cents),0) AS total FROM accounts_payable WHERE organization_id = ? AND status != 'CANCELLED' AND due_date BETWEEN ? AND ?", organizationId, monthStart, monthEnd);
    const paidThisMonthCents = sum("SELECT COALESCE(SUM(amount_cents),0) AS total FROM payable_payments WHERE organization_id = ? AND status = 'CONFIRMED' AND payment_date BETWEEN ? AND ?", organizationId, monthStart, monthEnd);
    const openCents = sum("SELECT COALESCE(SUM(open_amount_cents),0) AS total FROM accounts_payable WHERE organization_id = ? AND status NOT IN ('CANCELLED','PAID')", organizationId);
    const overdueCents = sum("SELECT COALESCE(SUM(open_amount_cents),0) AS total FROM accounts_payable WHERE organization_id = ? AND status != 'CANCELLED' AND open_amount_cents > 0 AND due_date < ?", organizationId, today);
    const dueNext7DaysCents = sum("SELECT COALESCE(SUM(open_amount_cents),0) AS total FROM accounts_payable WHERE organization_id = ? AND status != 'CANCELLED' AND open_amount_cents > 0 AND due_date BETWEEN ? AND ?", organizationId, today, addDays(today, 7));
    const fixedExpensesCents = sum("SELECT COALESCE(SUM(ap.final_amount_cents),0) AS total FROM accounts_payable ap JOIN expense_categories ec ON ec.id = ap.category_id WHERE ap.organization_id = ? AND ap.status != 'CANCELLED' AND ec.expense_nature = 'FIXED'", organizationId);
    const variableExpensesCents = sum("SELECT COALESCE(SUM(ap.final_amount_cents),0) AS total FROM accounts_payable ap JOIN expense_categories ec ON ec.id = ap.category_id WHERE ap.organization_id = ? AND ap.status != 'CANCELLED' AND ec.expense_nature = 'VARIABLE'", organizationId);
    const byCategory = (this.db.prepare("SELECT ap.category_id, ec.name AS label, COALESCE(SUM(ap.final_amount_cents),0) AS amount FROM accounts_payable ap LEFT JOIN expense_categories ec ON ec.id = ap.category_id WHERE ap.organization_id = ? AND ap.status != 'CANCELLED' GROUP BY ap.category_id, ec.name ORDER BY amount DESC").all(organizationId) as DbRecord[]).map((row) => ({ categoryId: textOrNullLocal(row.category_id), label: String(row.label ?? "Sem categoria"), amountCents: Number(row.amount) }));
    const byLocation = (this.db.prepare("SELECT ap.default_location_id, COALESCE(l.name, 'Sem local') AS label, COALESCE(SUM(ap.final_amount_cents),0) AS amount FROM accounts_payable ap LEFT JOIN locations l ON l.id = ap.default_location_id WHERE ap.organization_id = ? AND ap.status != 'CANCELLED' GROUP BY ap.default_location_id, l.name ORDER BY amount DESC").all(organizationId) as DbRecord[]).map((row) => ({ locationId: textOrNullLocal(row.default_location_id), label: String(row.label), amountCents: Number(row.amount) }));
    const byLegalEntity = (this.db.prepare("SELECT ap.own_legal_entity_id, le.trade_name AS label, COALESCE(SUM(ap.final_amount_cents),0) AS amount FROM accounts_payable ap JOIN legal_entities le ON le.id = ap.own_legal_entity_id WHERE ap.organization_id = ? AND ap.status != 'CANCELLED' GROUP BY ap.own_legal_entity_id, le.trade_name ORDER BY amount DESC").all(organizationId) as DbRecord[]).map((row) => ({ ownLegalEntityId: String(row.own_legal_entity_id), label: String(row.label), amountCents: Number(row.amount) }));
    const receivableOpenCents = this.getBillingSummary(organizationId).openCents;
    return { payableThisMonthCents, paidThisMonthCents, openCents, overdueCents, dueNext7DaysCents, fixedExpensesCents, variableExpensesCents, byCategory, byLocation, byLegalEntity, projectedResultCents: receivableOpenCents - openCents, receivableOpenCents, payableOpenCents: openCents };
  }

  private getPayable(id: string): AccountPayable {
    const row = this.db.prepare("SELECT * FROM accounts_payable WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Conta a pagar nao encontrada.");
    return this.refreshPayableComputedStatus(mapAccountPayable(row));
  }

  private async ensureDefaultExpenseCategories(organizationId: string): Promise<void> {
    this.assertOrganizationWritable(organizationId);
    const now = new Date().toISOString();
    const defaults: Array<{ code: string; name: string; nature: string }> = [
      { code: "RENT", name: "Aluguel", nature: "FIXED" },
      { code: "WATER", name: "Agua", nature: "VARIABLE" },
      { code: "POWER", name: "Energia eletrica", nature: "VARIABLE" },
      { code: "PHONE_INTERNET", name: "Internet e telefone", nature: "FIXED" },
      { code: "ACCOUNTING", name: "Contabilidade", nature: "FIXED" },
      { code: "TAXES", name: "Impostos e taxas", nature: "TAX" },
      { code: "MAINTENANCE", name: "Manutencao", nature: "VARIABLE" },
      { code: "OFFICE_SUPPLIES", name: "Material de escritorio", nature: "VARIABLE" },
      { code: "OUTSOURCED_SERVICES", name: "Servicos terceirizados", nature: "OTHER" },
      { code: "BANK_FEES", name: "Despesas bancarias", nature: "FINANCIAL" },
      { code: "OTHER_EXPENSES", name: "Outras despesas", nature: "OTHER" }
    ];
    for (const item of defaults) {
      const exists = this.db.prepare("SELECT id FROM expense_categories WHERE organization_id = ? AND code = ?").get(organizationId, item.code);
      if (exists) continue;
      // Id determinístico (nao randomUUID): categorias-padrao sao criadas de
      // forma preguicosa (na primeira leitura) em qualquer PC -- com id
      // aleatorio, dois PCs criariam "a mesma" categoria com ids diferentes
      // antes de sincronizar, colidindo no unique (organization_id, code)
      // assim que expense_categories entrar na sincronizacao. Mesmo problema
      // (e mesma correcao) do seed de clientes, ver deterministicId.ts.
      const id = deterministicUuid("expenseCategory", organizationId, item.code);
      const row: DbRecord = { id, organization_id: organizationId, parent_category_id: null, name: item.name, code: item.code, expense_nature: item.nature, description: null, is_active: true, created_at: now, updated_at: now };
      // upsertRow (nao insertRow): o id deterministico so' evita ids
      // diferentes pra' mesma categoria, mas nao evita a linha ja existir do
      // lado do servidor (outro PC criou primeiro, ou um pull anterior nao
      // refletiu localmente ainda) -- um insertRow puro colide no unique
      // (organization_id, code) com "Ja existe um registro com esses dados"
      // (achado ao testar geracao de acerto de compra: 11 falhas seguidas).
      this.upsertLocalRow("expense_categories", row);
    }
  }

  private assertExpenseCategoryScope(id: string, organizationId: string): ExpenseCategory {
    const category = this.getExpenseCategory(id);
    if (category.organizationId !== organizationId) throw new Error("Categoria fora da organizacao.");
    return category;
  }

  private assertCostCenterScope(id: string, organizationId: string): CostCenter {
    const center = this.getCostCenter(id);
    if (center.organizationId !== organizationId) throw new Error("Centro de custo fora da organizacao.");
    return center;
  }

  private assertLegalEntityScope(id: string, organizationId: string): LegalEntity {
    const entity = this.getLegalEntity(id);
    if (entity.organizationId !== organizationId) throw new Error("CNPJ proprio fora da organizacao.");
    return entity;
  }

  private assertLocationScope(id: string, organizationId: string, ownLegalEntityId?: string | null): Location {
    const location = this.getLocation(id);
    if (location.organizationId !== organizationId) throw new Error("Local fora da organizacao.");
    if (ownLegalEntityId && location.legalEntityId && location.legalEntityId !== ownLegalEntityId) throw new Error("Local vinculado a outro CNPJ proprio.");
    return location;
  }

  private assertNoExpenseCategoryCycle(id: string, parentId: string): void {
    let current: string | null = parentId;
    while (current) {
      if (current === id) throw new Error("Ciclo na hierarquia de categorias.");
      const row = this.db.prepare("SELECT parent_category_id FROM expense_categories WHERE id = ?").get(current) as { parent_category_id: string | null } | undefined;
      current = row?.parent_category_id ?? null;
    }
  }

  private assertNoCostCenterCycle(id: string, parentId: string): void {
    let current: string | null = parentId;
    while (current) {
      if (current === id) throw new Error("Ciclo na hierarquia de centros de custo.");
      const row = this.db.prepare("SELECT parent_cost_center_id FROM cost_centers WHERE id = ?").get(current) as { parent_cost_center_id: string | null } | undefined;
      current = row?.parent_cost_center_id ?? null;
    }
  }

  private assertPayableInputScope(data: {
    organizationId: string;
    ownLegalEntityId: string;
    supplierPartnerId: string | null;
    supplierLegalEntityId?: string | null;
    categoryId: string;
    defaultCostCenterId: string | null;
    defaultLocationId: string | null;
  }): void {
    this.assertLegalEntityScope(data.ownLegalEntityId, data.organizationId);
    this.assertExpenseCategoryScope(data.categoryId, data.organizationId);
    if (data.defaultCostCenterId) this.assertCostCenterScope(data.defaultCostCenterId, data.organizationId);
    if (data.defaultLocationId) this.assertLocationScope(data.defaultLocationId, data.organizationId, data.ownLegalEntityId);
    if (data.supplierPartnerId) {
      this.getBusinessPartner(data.supplierPartnerId);
    }
    if (data.supplierLegalEntityId) {
      const legal = this.getPartnerLegalEntity(data.supplierLegalEntityId);
      if (data.supplierPartnerId && legal.businessPartnerId !== data.supplierPartnerId) throw new Error("Estabelecimento nao pertence ao favorecido.");
    }
  }

  private assertRecurringInputScope(data: ReturnType<typeof payableRecurringTemplateInputSchema.parse>): void {
    this.assertPayableInputScope({
      organizationId: data.organizationId,
      ownLegalEntityId: data.ownLegalEntityId,
      supplierPartnerId: data.supplierPartnerId,
      supplierLegalEntityId: data.supplierLegalEntityId,
      categoryId: data.categoryId,
      defaultCostCenterId: data.defaultCostCenterId,
      defaultLocationId: data.defaultLocationId
    });
  }

  private calculatePayableAmounts(original: number | null, discount: number, interest: number, penalty: number, additions: number, paid = 0): { finalAmountCents: number | null; openAmountCents: number | null } {
    if (original === null) return { finalAmountCents: null, openAmountCents: null };
    const finalAmountCents = original - discount + interest + penalty + additions;
    if (finalAmountCents < 0) throw new Error("Valor final nao pode ser negativo.");
    const openAmountCents = Math.max(0, finalAmountCents - paid);
    return { finalAmountCents, openAmountCents };
  }

  private recalculatePayable(id: string): void {
    const payable = this.getPayable(id);
    const paid = Number((this.db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payable_payment_allocations WHERE account_payable_id = ? AND cancelled_at IS NULL").get(id) as { total: number }).total);
    const totals = this.calculatePayableAmounts(payable.originalAmountCents, payable.discountCents, payable.interestCents, payable.penaltyCents, payable.otherAdditionsCents, paid);
    let status = payable.status;
    if (!["DRAFT", "SCHEDULED", "CONTESTED", "CANCELLED"].includes(status) && totals.openAmountCents !== null) {
      status = totals.openAmountCents === 0 ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "OPEN";
      if (status === "OPEN" && payable.dueDate < new Date().toISOString().slice(0, 10)) status = "OVERDUE";
    }
    this.db.prepare("UPDATE accounts_payable SET paid_amount_cents = ?, open_amount_cents = ?, final_amount_cents = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(paid, totals.openAmountCents, totals.finalAmountCents, status, new Date().toISOString(), id);
  }

  private refreshPayableStatus(id: string): void {
    this.recalculatePayable(id);
  }

  private refreshPayableComputedStatus(payable: AccountPayable, persist = true): AccountPayable {
    if (payable.status === "OPEN" && payable.openAmountCents !== null && payable.openAmountCents > 0 && payable.dueDate < new Date().toISOString().slice(0, 10)) {
      if (persist) this.db.prepare("UPDATE accounts_payable SET status = 'OVERDUE', updated_at = ? WHERE id = ?").run(new Date().toISOString(), payable.id);
      return { ...payable, status: "OVERDUE" };
    }
    return payable;
  }

  private validatePayableAllocations(id: string): void {
    const payable = this.getPayable(id);
    const count = Number((this.db.prepare("SELECT COUNT(*) AS total FROM account_payable_allocations WHERE account_payable_id = ?").get(id) as { total: number }).total);
    if (count === 0 || payable.finalAmountCents === null) return;
    const total = Number((this.db.prepare("SELECT COALESCE(SUM(allocation_amount_cents), 0) AS total FROM account_payable_allocations WHERE account_payable_id = ?").get(id) as { total: number }).total);
    if (total !== payable.finalAmountCents) throw new Error("Soma dos rateios deve ser igual ao valor final da conta.");
  }

  private sumPayablePaymentAllocated(paymentId: string): number {
    return Number((this.db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM payable_payment_allocations WHERE payable_payment_id = ? AND cancelled_at IS NULL").get(paymentId) as { total: number }).total);
  }

  private recordPayableStatus(id: string, previous: string | null, next: string, reason: string): void {
    // changed_by_user_id fica null (em vez de um placeholder tipo "usuario-provisorio")
    // porque a coluna correspondente no Postgres e' uuid -- mandar uma string
    // fixa la' quebrava o push desse historico pra sempre.
    this.db.prepare("INSERT INTO payable_status_history (id, account_payable_id, previous_status, new_status, reason, changed_by_user_id, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), id, previous, next, reason, null, new Date().toISOString());
  }

  private buildRecurringOccurrences(template: PayableRecurringTemplate, monthsAhead: number): Array<{ competenceDate: string; dueDate: string; amountCents: number | null; amountStatus: "ESTIMATED" | "CONFIRMED" }> {
    const result: Array<{ competenceDate: string; dueDate: string; amountCents: number | null; amountStatus: "ESTIMATED" | "CONFIRMED" }> = [];
    let competence = (template.lastGeneratedCompetence ? addMonthsSafe(template.lastGeneratedCompetence, 1) : template.startDate).slice(0, 8) + "01";
    for (let index = 0; index < monthsAhead; index += 1) {
      if (template.endDate && competence > template.endDate) break;
      const dueDate = withDayOfMonth(competence, template.dueDay);
      result.push({
        competenceDate: competence,
        dueDate,
        amountCents: template.amountMode === "FIXED" ? template.fixedAmountCents : template.estimatedAmountCents,
        amountStatus: template.amountMode === "FIXED" ? "CONFIRMED" : "ESTIMATED"
      });
      competence = addMonthsSafe(competence, frequencyMonths(template.frequency));
    }
    return result;
  }

  private cleanOptionalTaxId(value: string | null): string | null {
    return value ? value.replace(/\D/g, "") : null;
  }

  private findFirstPayableForPayment(paymentId: string): string | null {
    const row = this.db.prepare("SELECT account_payable_id FROM payable_payment_allocations WHERE payable_payment_id = ? AND cancelled_at IS NULL ORDER BY allocated_at LIMIT 1").get(paymentId) as { account_payable_id: string } | undefined;
    return row?.account_payable_id ?? null;
  }

  private queryFinancialReportPayables(filters: FinancialReportFilters, reportType: string): AccountPayable[] {
    this.assertOrganizationWritable(filters.organizationId);
    const where = ["ap.organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) {
      this.assertLegalEntityScope(filters.ownLegalEntityId, filters.organizationId);
      where.push("ap.own_legal_entity_id = ?");
      params.push(filters.ownLegalEntityId);
    }
    if (filters.dateStart) { where.push("ap.due_date >= ?"); params.push(filters.dateStart); }
    if (filters.dateEnd) { where.push("ap.due_date <= ?"); params.push(filters.dateEnd); }
    if (filters.categoryId) { this.assertExpenseCategoryScope(filters.categoryId, filters.organizationId); where.push("ap.category_id = ?"); params.push(filters.categoryId); }
    if (filters.locationId) { this.assertLocationScope(filters.locationId, filters.organizationId, filters.ownLegalEntityId); where.push("ap.default_location_id = ?"); params.push(filters.locationId); }
    if (filters.costCenterId) { this.assertCostCenterScope(filters.costCenterId, filters.organizationId); where.push("ap.default_cost_center_id = ?"); params.push(filters.costCenterId); }
    if (filters.supplierPartnerId) { where.push("ap.supplier_partner_id = ?"); params.push(filters.supplierPartnerId); }
    if (filters.status) { where.push("ap.status = ?"); params.push(filters.status); } else { where.push("ap.status != 'CANCELLED'"); }
    if (reportType === "OVERDUE_PAYABLES") { where.push("ap.open_amount_cents > 0 AND ap.due_date < ?"); params.push(new Date().toISOString().slice(0, 10)); }
    if (reportType === "RECURRING") where.push("ap.recurring_template_id IS NOT NULL");
    if (reportType === "INSTALLMENTS") where.push("ap.installment_group_id IS NOT NULL");
    if (reportType === "FIXED_VARIABLE") where.push("ec.expense_nature IN ('FIXED','VARIABLE')");
    return (this.db.prepare(`SELECT ap.* FROM accounts_payable ap LEFT JOIN expense_categories ec ON ec.id = ap.category_id WHERE ${where.join(" AND ")} ORDER BY ap.due_date, ap.description`).all(...params) as DbRecord[]).map(mapAccountPayable);
  }

  private queryFinancialReportPayments(filters: FinancialReportFilters, reportType: string): PayablePayment[] {
    this.assertOrganizationWritable(filters.organizationId);
    const where = ["organization_id = ?"];
    const params: unknown[] = [filters.organizationId];
    if (filters.ownLegalEntityId) { where.push("own_legal_entity_id = ?"); params.push(filters.ownLegalEntityId); }
    if (filters.dateStart) { where.push("payment_date >= ?"); params.push(filters.dateStart); }
    if (filters.dateEnd) { where.push("payment_date <= ?"); params.push(filters.dateEnd); }
    if (reportType !== "PAYMENTS" && reportType !== "PROJECTED_CASH_FLOW") return [];
    return (this.db.prepare(`SELECT * FROM payable_payments WHERE ${where.join(" AND ")} ORDER BY payment_date`).all(...params) as DbRecord[]).map(mapPayablePayment);
  }

  private buildFinancialPreview(reportType: FinancialReportPreview["reportType"], filters: FinancialReportFilters, payables: AccountPayable[], payments: PayablePayment[] = []): FinancialReportPreview {
    const today = new Date().toISOString().slice(0, 10);
    const totalFinalCents = payables.reduce((sum, item) => sum + (item.finalAmountCents ?? 0), 0);
    const totalPaidCents = reportType === "PAYMENTS" ? payments.reduce((sum, item) => sum + item.amountCents, 0) : payables.reduce((sum, item) => sum + item.paidAmountCents, 0);
    const totalOpenCents = payables.reduce((sum, item) => sum + (item.openAmountCents ?? 0), 0);
    const totalOverdueCents = payables.filter((item) => item.status !== "CANCELLED" && (item.openAmountCents ?? 0) > 0 && item.dueDate < today).reduce((sum, item) => sum + (item.openAmountCents ?? 0), 0);
    return { reportType, filters, recordCount: reportType === "PAYMENTS" ? payments.length : payables.length, totalFinalCents, totalPaidCents, totalOpenCents, totalOverdueCents };
  }

  listDealConfirmations(input: unknown = {}): DealConfirmation[] {
    const filters = dealConfirmationListFiltersSchema.optional().parse(input) ?? {};
    const confirmations = (this.db.prepare("SELECT * FROM deal_confirmations ORDER BY confirmation_date DESC, updated_at DESC").all() as DbRecord[])
      .map(mapDealConfirmation);
    const partyRows = this.db.prepare(
      "SELECT deal_confirmation_id, party_role, own_legal_entity_id, manual_name, snapshot_json FROM deal_confirmation_parties WHERE party_role IN ('SELLER', 'BUYER') ORDER BY sort_order, party_role"
    ).all() as Array<{ deal_confirmation_id: string; party_role: "SELLER" | "BUYER"; own_legal_entity_id: string | null; manual_name: string | null; snapshot_json: string }>;
    const partiesByConfirmation = new Map<string, typeof partyRows>();
    partyRows.forEach((party) => {
      const current = partiesByConfirmation.get(party.deal_confirmation_id) ?? [];
      current.push(party);
      partiesByConfirmation.set(party.deal_confirmation_id, current);
    });
    const withCounterparty = confirmations.map((confirmation) => {
      const parties = partiesByConfirmation.get(confirmation.id) ?? [];
      const ownParty = parties.find((party) => party.own_legal_entity_id === confirmation.ownLegalEntityId);
      const expectedRole: "SELLER" | "BUYER" | null = ownParty?.party_role === "SELLER"
        ? "BUYER"
        : ownParty?.party_role === "BUYER"
          ? "SELLER"
          : null;
      const counterparty = (expectedRole ? parties.find((party) => party.party_role === expectedRole) : null)
        ?? parties.find((party) => party.own_legal_entity_id !== confirmation.ownLegalEntityId)
        ?? null;
      let snapshotName: string | null = null;
      if (counterparty?.snapshot_json) {
        try {
          const snapshot = JSON.parse(counterparty.snapshot_json) as { name?: unknown; legalName?: unknown };
          snapshotName = typeof snapshot.name === "string" && snapshot.name.trim()
            ? snapshot.name.trim()
            : typeof snapshot.legalName === "string" && snapshot.legalName.trim()
              ? snapshot.legalName.trim()
              : null;
        } catch {
          snapshotName = null;
        }
      }
      return {
        ...confirmation,
        counterpartyName: snapshotName ?? counterparty?.manual_name?.trim() ?? null,
        counterpartyRole: counterparty?.party_role ?? expectedRole
      };
    });
    return withCounterparty
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId)
      .filter((item) => !filters.status || filters.status === "all" || item.status === filters.status)
      .filter((item) => !filters.signatureStatus || filters.signatureStatus === "all" || item.signatureStatus === filters.signatureStatus)
      .filter((item) => !filters.dateStart || item.confirmationDate >= filters.dateStart)
      .filter((item) => !filters.dateEnd || item.confirmationDate <= filters.dateEnd)
      .filter((item) => !filters.productId || this.dealHasProduct(item.id, filters.productId))
      .filter((item) => filters.withFiscalDocument === undefined || this.dealHasFiscalDocument(item.id) === filters.withFiscalDocument)
      .filter((item) => filters.withOperation === undefined || this.dealHasOperation(item.id) === filters.withOperation)
      .filter((item) => this.matchesDealSearch(item.id, filters.search));
  }

  getDealConfirmation(id: string): DealConfirmationDetail {
    const row = this.db.prepare("SELECT * FROM deal_confirmations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Fechamento nao encontrado.");
    const confirmation = mapDealConfirmation(row);
    if (!this.isOrganizationAllowed(confirmation.organizationId)) throw new Error("Fechamento nao autorizado.");
    const parties = (this.db.prepare("SELECT * FROM deal_confirmation_parties WHERE deal_confirmation_id = ? ORDER BY sort_order, party_role").all(id) as DbRecord[]).map(mapDealConfirmationParty);
    const items = (this.db.prepare("SELECT * FROM deal_confirmation_items WHERE deal_confirmation_id = ? ORDER BY sort_order").all(id) as DbRecord[]).map(mapDealConfirmationItem);
    const operations = (this.db.prepare("SELECT o.* FROM operations o JOIN deal_confirmation_operations dco ON dco.operation_id = o.id WHERE dco.deal_confirmation_id = ? ORDER BY o.operation_date").all(id) as DbRecord[]).map(mapOperation);
    const fiscalDocuments = (this.db.prepare("SELECT fd.* FROM fiscal_documents fd JOIN deal_confirmation_fiscal_documents dcfd ON dcfd.fiscal_document_id = fd.id WHERE dcfd.deal_confirmation_id = ? ORDER BY fd.issue_date").all(id) as DbRecord[]).map(mapFiscalDocument);
    const clauses = (this.db.prepare("SELECT * FROM deal_confirmation_clauses WHERE deal_confirmation_id = ? ORDER BY sort_order").all(id) as DbRecord[]).map(mapDealConfirmationClause);
    const paymentTerms = (this.db.prepare("SELECT * FROM deal_payment_terms WHERE deal_confirmation_id = ? ORDER BY sort_order").all(id) as DbRecord[]).map(mapDealPaymentTerm);
    const signers = (this.db.prepare("SELECT * FROM deal_confirmation_signers WHERE deal_confirmation_id = ? ORDER BY signature_order").all(id) as DbRecord[]).map(mapDealConfirmationSigner);
    const documents = (this.db.prepare("SELECT * FROM deal_confirmation_document_versions WHERE deal_confirmation_id = ? ORDER BY version_number").all(id) as DbRecord[]).map(mapDealConfirmationDocumentVersion);
    const history = (this.db.prepare("SELECT * FROM deal_confirmation_status_history WHERE deal_confirmation_id = ? ORDER BY changed_at").all(id) as DbRecord[]).map(mapDealConfirmationStatusHistory);
    const replacement = confirmation.replacedByConfirmationId
      ? this.db.prepare("SELECT status FROM deal_confirmations WHERE id = ?").get(confirmation.replacedByConfirmationId) as { status: DealConfirmationDetail["replacementStatus"] } | undefined
      : undefined;
    return { confirmation, parties, items, operations, fiscalDocuments, clauses, paymentTerms, signers, documents, history, replacementStatus: replacement?.status ?? null, pendingIssues: parseDealIssues(confirmation.pendingIssuesJson) };
  }

  createDealConfirmationDraft(input: unknown): DealConfirmationDetail {
    const data = dealConfirmationDraftInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const own = this.getLegalEntity(data.ownLegalEntityId);
    if (own.organizationId !== data.organizationId) throw new Error("CNPJ proprio pertence a outra organizacao.");
    if (data.templateId) this.assertDealTemplate(data.templateId, data.organizationId, data.ownLegalEntityId);
    const id = randomUUID();
    const now = new Date().toISOString();
    const template = data.templateId ? this.getDealConfirmationTemplate(data.templateId) : this.getDefaultDealTemplate(data.organizationId, data.ownLegalEntityId);
    const bankDefaults = this.resolveDealBankDefaults(own, data);
    // Rascunhos nascem sem numero oficial. O numero e reservado exclusivamente
    // no Supabase antes da primeira previa/emissao, evitando que a sequencia
    // local reutilize um numero que ja existe no servidor.
    const temporaryReference = `RASCUNHO-${id.slice(0, 8).toUpperCase()}`;
    const trx = this.db.transaction(() => {
      this.db.prepare(`INSERT INTO deal_confirmations (
        id, organization_id, own_legal_entity_id, template_id, confirmation_number, temporary_reference,
        confirmation_date, negotiation_date, status, signature_status, currency_code, total_quantity_sacks_decimal,
        total_commercial_amount_cents, delivery_location_snapshot, delivery_start_date, delivery_end_date,
        payment_terms_snapshot, quality_terms_snapshot, general_terms_snapshot, public_notes, internal_notes,
        brokerage_percentage_basis_points, bank_name, bank_code, bank_agency, bank_account, bank_account_type,
        bank_holder_name, bank_holder_document, pix_key, pix_key_type,
        template_snapshot_json, pending_issues_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'NOT_SENT', 'BRL', '0', 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`)
        .run(id, data.organizationId, data.ownLegalEntityId, data.templateId ?? template?.id ?? null, null, temporaryReference, data.confirmationDate, data.negotiationDate ?? null, data.deliveryLocationSnapshot ?? own.defaultDeliveryTerms ?? null, data.deliveryStartDate ?? null, data.deliveryEndDate ?? null, data.paymentTermsSnapshot ?? own.defaultPaymentTerms ?? null, data.qualityTermsSnapshot ?? null, data.generalTermsSnapshot ?? null, data.publicNotes ?? own.defaultConfirmationNotes ?? null, data.internalNotes ?? null, data.brokeragePercentageBasisPoints ?? null, bankDefaults.bankName, bankDefaults.bankCode, bankDefaults.bankAgency, bankDefaults.bankAccount, bankDefaults.bankAccountType, bankDefaults.bankHolderName, bankDefaults.bankHolderDocument, bankDefaults.pixKey, bankDefaults.pixKeyType, template ? JSON.stringify(template) : null, now, now);
      this.addDealPartyInternal({ dealConfirmationId: id, partyRole: "ISSUER", ownLegalEntityId: own.id, businessPartnerId: null, partnerLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 0 });
      this.recordDealStatus(id, null, "DRAFT", "Rascunho criado");
    });
    trx();
    this.refreshDealTotals(id);
    return this.getDealConfirmation(id);
  }

  createDealConfirmationFromOperations(input: unknown): DealConfirmationDetail {
    const data = dealConfirmationSourceInputSchema.parse(input);
    if (data.operationIds.length === 0) throw new Error("Selecione ao menos uma operacao.");
    const operations = data.operationIds.map((operationId) => this.getOperation(operationId));
    const operationOwnIds = [...new Set(operations.map((operation) => operation.ownLegalEntityId))];
    if (operationOwnIds.length > 1) throw new Error("Selecione operacoes do mesmo CNPJ proprio para gerar um fechamento.");
    const draft = this.createDealConfirmationDraft({ organizationId: data.organizationId, ownLegalEntityId: operationOwnIds[0] ?? data.ownLegalEntityId, confirmationDate: new Date().toISOString().slice(0, 10) });
    const trx = this.db.transaction(() => {
      data.operationIds.forEach((operationId) => {
        this.linkDealOperationInternal(draft.confirmation.id, operationId);
        const operation = this.getOperation(operationId);
        const product = operation.productId ? this.getProduct(operation.productId) : null;
        const fiscalItem = operation.fiscalDocumentItemId
          ? this.getFiscalDocument(operation.fiscalDocumentId).items.find((item) => item.id === operation.fiscalDocumentItemId) ?? null
          : null;
        this.addDealItemInternal({
          dealConfirmationId: draft.confirmation.id,
          sortOrder: this.nextDealSortOrder("deal_confirmation_items", draft.confirmation.id),
          productId: operation.productId,
          productNameSnapshot: fiscalItem?.description ?? product?.name ?? "Cafe",
          productDescriptionSnapshot: fiscalItem?.description ?? product?.description ?? null,
          cropSnapshot: null,
          qualitySnapshot: null,
          packagingSnapshot: null,
          originSnapshot: null,
          destinationSnapshot: null,
          quantitySacksDecimal: operation.quantitySacks,
          sackWeightKgDecimal: product?.defaultSackWeightKg ? normalizeDecimalText(String(product.defaultSackWeightKg)) : "60",
          unitPriceDecimal: "0",
          totalAmountCents: null,
          totalOverrideReason: null,
          deliveryStartDate: null,
          deliveryEndDate: null,
          deliveryLocationSnapshot: null,
          notes: `Origem: operacao ${operation.id}`
        });
      });
    });
    trx();
    this.refreshDealTotals(draft.confirmation.id);
    return this.getDealConfirmation(draft.confirmation.id);
  }

  createDealConfirmationFromFiscalDocuments(input: unknown): DealConfirmationDetail {
    const data = dealConfirmationSourceInputSchema.parse(input);
    if (data.fiscalDocumentIds.length === 0) throw new Error("Selecione ao menos uma nota.");
    const fiscalDocuments = data.fiscalDocumentIds.map((documentId) => this.getFiscalDocument(documentId).document);
    const documentOwnIds = [...new Set(fiscalDocuments.map((document) => document.ownLegalEntityId))];
    if (documentOwnIds.length > 1) throw new Error("Selecione notas do mesmo CNPJ proprio para gerar um fechamento.");
    if (documentOwnIds[0]) {
      const issuer = this.getLegalEntity(documentOwnIds[0]);
      if (issuer.organizationId !== data.organizationId && !this.isThirdPartyLegalEntity(issuer, issuer.organizationId) && this.companyGroupOfOrganization(issuer.organizationId) !== this.companyGroupOfOrganization(data.organizationId)) {
        throw new Error(`Notas emitidas pela ${this.getOrganization(issuer.organizationId).displayName}: faca o fechamento operando nela (seletor de empresa no topo).`);
      }
    }
    const draft = this.createDealConfirmationDraft({ organizationId: data.organizationId, ownLegalEntityId: documentOwnIds[0] ?? data.ownLegalEntityId, confirmationDate: new Date().toISOString().slice(0, 10) });
    const trx = this.db.transaction(() => {
      data.fiscalDocumentIds.forEach((documentId) => {
        this.linkDealFiscalDocumentInternal(draft.confirmation.id, documentId);
        const detail = this.getFiscalDocument(documentId);
        detail.operations.forEach((operation) => {
          this.linkDealOperationInternal(draft.confirmation.id, operation.id);
        });
        detail.items.forEach((item) => {
          const product = item.productId ? this.getProduct(item.productId) : null;
          this.addDealItemInternal({
            dealConfirmationId: draft.confirmation.id,
            sortOrder: this.nextDealSortOrder("deal_confirmation_items", draft.confirmation.id),
            // O catalogo pode ter sido reconhecido em outra empresa na importacao.
            // Preserva a NF por snapshot, sem vincular um produto de outra organizacao.
            productId: product?.organizationId === draft.confirmation.organizationId ? item.productId : null,
            // Descricao, quantidade, peso e valores oficiais permanecem os da nota.
            productNameSnapshot: item.description,
            productDescriptionSnapshot: item.description,
            cropSnapshot: null,
            qualitySnapshot: null,
            packagingSnapshot: null,
            originSnapshot: null,
            destinationSnapshot: null,
            // Complemento/acréscimo de valor não representa quantidade física.
            // Mantém o valor oficial da NF, mas soma zero às sacas da confirmação.
            quantitySacksDecimal: this.isXmlValueAdditionItem({ description: item.description }) ? "0" : (item.sacksQuantity ?? item.quantity),
            sackWeightKgDecimal: product?.defaultSackWeightKg ? normalizeDecimalText(String(product.defaultSackWeightKg)) : "60",
            unitPriceDecimal: this.isXmlValueAdditionItem({ description: item.description }) ? "0" : item.unitPriceDecimal,
            totalAmountCents: item.totalAmountCents,
            totalOverrideReason: "Valor oficial importado da nota fiscal.",
            deliveryStartDate: null,
            deliveryEndDate: null,
            deliveryLocationSnapshot: null,
            notes: `Origem: NF ${detail.document.documentNumber}`
          });
        });
      });
    });
    try {
      trx();
    } catch (error) {
      // O rascunho (draft) ja foi commitado por createDealConfirmationDraft
      // ANTES desta transacao (que so' cobre os vinculos/itens) -- se ela
      // falhar, desfaz o rascunho orfao em vez de
      // deixar uma confirmacao vazia solta no banco.
      this.deleteDealConfirmation(draft.confirmation.id);
      throw error;
    }
    this.refreshDealTotals(draft.confirmation.id);
    return this.getDealConfirmation(draft.confirmation.id);
  }

  duplicateDealConfirmationAsDraft(id: string): DealConfirmationDetail {
    const source = this.getDealConfirmation(id);
    const draft = this.createDealConfirmationDraft({
      organizationId: source.confirmation.organizationId,
      ownLegalEntityId: source.confirmation.ownLegalEntityId,
      templateId: source.confirmation.templateId,
      confirmationDate: new Date().toISOString().slice(0, 10),
      negotiationDate: source.confirmation.negotiationDate,
      deliveryLocationSnapshot: source.confirmation.deliveryLocationSnapshot,
      deliveryStartDate: source.confirmation.deliveryStartDate,
      deliveryEndDate: source.confirmation.deliveryEndDate,
      paymentTermsSnapshot: source.confirmation.paymentTermsSnapshot,
      qualityTermsSnapshot: source.confirmation.qualityTermsSnapshot,
      generalTermsSnapshot: source.confirmation.generalTermsSnapshot,
      publicNotes: source.confirmation.publicNotes,
      internalNotes: source.confirmation.internalNotes
    });
    const trx = this.db.transaction(() => {
      source.parties.filter((party) => party.partyRole !== "ISSUER").forEach((party) => this.addDealPartyInternal({ ...party, dealConfirmationId: draft.confirmation.id }));
      source.items.forEach((item) => this.addDealItemInternal({ ...item, dealConfirmationId: draft.confirmation.id, totalAmountCents: item.totalWasManuallyOverridden ? item.totalAmountCents : null, totalOverrideReason: item.totalOverrideReason }));
      source.clauses.forEach((clause) => this.addDealClauseInternal({ ...clause, dealConfirmationId: draft.confirmation.id }));
      source.paymentTerms.forEach((term) => this.addDealPaymentTermInternal({ ...term, dealConfirmationId: draft.confirmation.id }));
      source.signers.forEach((signer) => this.addDealSignerInternal({ ...signer, dealConfirmationId: draft.confirmation.id, signatureStatus: "PENDING", signedAt: null }));
    });
    trx();
    this.refreshDealTotals(draft.confirmation.id);
    return this.getDealConfirmation(draft.confirmation.id);
  }

  deleteDealConfirmation(id: string): boolean {
    const detail = this.getDealConfirmation(id);
    this.assertOrganizationWritable(detail.confirmation.organizationId);
    if (detail.confirmation.confirmationNumber || detail.confirmation.status !== "DRAFT") {
      throw new Error("Fechamento numerado ou fora de rascunho não pode ser excluído. Use Cancelar fechamento para preservar o histórico e a numeração.");
    }
    const documentPaths = detail.documents.map((document) => document.storedFilePath).filter(Boolean);
    const trx = this.db.transaction(() => {
      this.db.prepare("UPDATE deal_confirmations SET replaced_by_confirmation_id = NULL, updated_at = ? WHERE replaced_by_confirmation_id = ?").run(new Date().toISOString(), id);
      [
        "deal_confirmation_status_history",
        "deal_confirmation_document_versions",
        "deal_confirmation_signers",
        "deal_payment_terms",
        "deal_confirmation_clauses",
        "deal_confirmation_fiscal_documents",
        "deal_confirmation_operations",
        "deal_confirmation_items",
        "deal_confirmation_parties"
      ].forEach((tableName) => {
        this.db.prepare(`DELETE FROM ${tableName} WHERE deal_confirmation_id = ?`).run(id);
      });
      this.db.prepare("DELETE FROM deal_confirmations WHERE id = ?").run(id);
    });
    trx();
    documentPaths.forEach((filePath) => {
      try {
        if (existsSync(filePath)) unlinkSync(filePath);
      } catch {
        // A remocao do registro e mais importante; a integridade de documentos consegue apontar sobras depois.
      }
    });
    return true;
  }

  updateDealConfirmationDraft(id: string, input: unknown): DealConfirmationDetail {
    this.assertDealEditable(id);
    const data = dealConfirmationUpdateSchema.parse(input);
    const current = this.getDealConfirmation(id).confirmation;
    if (data.templateId) this.assertDealTemplate(data.templateId, current.organizationId, current.ownLegalEntityId);
    this.db.prepare(`UPDATE deal_confirmations SET
      template_id = COALESCE(@templateId, template_id),
      confirmation_date = COALESCE(@confirmationDate, confirmation_date),
      negotiation_date = @negotiationDate,
      delivery_location_snapshot = @deliveryLocationSnapshot,
      delivery_start_date = @deliveryStartDate,
      delivery_end_date = @deliveryEndDate,
      payment_terms_snapshot = @paymentTermsSnapshot,
      quality_terms_snapshot = @qualityTermsSnapshot,
      general_terms_snapshot = @generalTermsSnapshot,
      public_notes = @publicNotes,
      internal_notes = @internalNotes,
      brokerage_percentage_basis_points = @brokeragePercentageBasisPoints,
      bank_name = @bankName,
      bank_code = @bankCode,
      bank_agency = @bankAgency,
      bank_account = @bankAccount,
      bank_account_type = @bankAccountType,
      bank_holder_name = @bankHolderName,
      bank_holder_document = @bankHolderDocument,
      pix_key = @pixKey,
      pix_key_type = @pixKeyType,
      updated_at = @updatedAt
      WHERE id = @id`)
      .run({
        id,
        templateId: data.templateId !== undefined ? data.templateId : current.templateId,
        confirmationDate: data.confirmationDate !== undefined ? data.confirmationDate : current.confirmationDate,
        negotiationDate: data.negotiationDate !== undefined ? data.negotiationDate : current.negotiationDate,
        deliveryLocationSnapshot: data.deliveryLocationSnapshot !== undefined ? data.deliveryLocationSnapshot : current.deliveryLocationSnapshot,
        deliveryStartDate: data.deliveryStartDate !== undefined ? data.deliveryStartDate : current.deliveryStartDate,
        deliveryEndDate: data.deliveryEndDate !== undefined ? data.deliveryEndDate : current.deliveryEndDate,
        paymentTermsSnapshot: data.paymentTermsSnapshot !== undefined ? data.paymentTermsSnapshot : current.paymentTermsSnapshot,
        qualityTermsSnapshot: data.qualityTermsSnapshot !== undefined ? data.qualityTermsSnapshot : current.qualityTermsSnapshot,
        generalTermsSnapshot: data.generalTermsSnapshot !== undefined ? data.generalTermsSnapshot : current.generalTermsSnapshot,
        publicNotes: data.publicNotes !== undefined ? data.publicNotes : current.publicNotes,
        internalNotes: data.internalNotes !== undefined ? data.internalNotes : current.internalNotes,
        brokeragePercentageBasisPoints: data.brokeragePercentageBasisPoints !== undefined ? data.brokeragePercentageBasisPoints : current.brokeragePercentageBasisPoints,
        bankName: data.bankName !== undefined ? data.bankName : current.bankName,
        bankCode: data.bankCode !== undefined ? data.bankCode : current.bankCode,
        bankAgency: data.bankAgency !== undefined ? data.bankAgency : current.bankAgency,
        bankAccount: data.bankAccount !== undefined ? data.bankAccount : current.bankAccount,
        bankAccountType: data.bankAccountType !== undefined ? data.bankAccountType : current.bankAccountType,
        bankHolderName: data.bankHolderName !== undefined ? data.bankHolderName : current.bankHolderName,
        bankHolderDocument: data.bankHolderDocument !== undefined ? data.bankHolderDocument : current.bankHolderDocument,
        pixKey: data.pixKey !== undefined ? data.pixKey : current.pixKey,
        pixKeyType: data.pixKeyType !== undefined ? data.pixKeyType : current.pixKeyType,
        updatedAt: new Date().toISOString()
      });
    return this.getDealConfirmation(id);
  }

  addDealConfirmationItem(input: unknown): DealConfirmationItem {
    const data = dealConfirmationItemInputSchema.parse(input);
    this.assertDealEditable(data.dealConfirmationId);
    const item = this.addDealItemInternal(data);
    this.refreshDealTotals(data.dealConfirmationId);
    return item;
  }

  updateDealConfirmationItem(id: string, input: unknown): DealConfirmationItem {
    const current = this.getDealItem(id);
    this.assertDealEditable(current.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_items WHERE id = ?").run(id);
    const item = this.addDealItemInternal({ ...dealConfirmationItemInputSchema.parse(input), dealConfirmationId: current.dealConfirmationId });
    this.refreshDealTotals(current.dealConfirmationId);
    return item;
  }

  removeDealConfirmationItem(id: string): DealConfirmationDetail {
    const item = this.getDealItem(id);
    this.assertDealEditable(item.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_items WHERE id = ?").run(id);
    this.refreshDealTotals(item.dealConfirmationId);
    return this.getDealConfirmation(item.dealConfirmationId);
  }

  addDealConfirmationParty(input: unknown): DealConfirmationParty {
    const data = dealConfirmationPartyInputSchema.parse(input);
    this.assertDealEditable(data.dealConfirmationId);
    return this.addDealPartyInternal(data);
  }

  updateDealConfirmationParty(id: string, input: unknown): DealConfirmationParty {
    const current = this.getDealParty(id);
    this.assertDealEditable(current.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_parties WHERE id = ?").run(id);
    return this.addDealPartyInternal({ ...dealConfirmationPartyInputSchema.parse(input), dealConfirmationId: current.dealConfirmationId });
  }

  removeDealConfirmationParty(id: string): DealConfirmationDetail {
    const party = this.getDealParty(id);
    this.assertDealEditable(party.dealConfirmationId);
    if (party.partyRole === "ISSUER") throw new Error("Emissora obrigatoria nao pode ser removida.");
    this.db.prepare("DELETE FROM deal_confirmation_parties WHERE id = ?").run(id);
    return this.getDealConfirmation(party.dealConfirmationId);
  }

  linkDealOperation(dealConfirmationId: string, operationId: string): DealConfirmationDetail {
    this.assertDealEditableOrIssued(dealConfirmationId);
    this.linkDealOperationInternal(dealConfirmationId, operationId);
    return this.getDealConfirmation(dealConfirmationId);
  }

  unlinkDealOperation(dealConfirmationId: string, operationId: string): DealConfirmationDetail {
    this.assertDealEditable(dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_operations WHERE deal_confirmation_id = ? AND operation_id = ?").run(dealConfirmationId, operationId);
    return this.getDealConfirmation(dealConfirmationId);
  }

  linkDealFiscalDocument(dealConfirmationId: string, fiscalDocumentId: string): DealConfirmationDetail {
    this.assertDealEditableOrIssued(dealConfirmationId);
    this.linkDealFiscalDocumentInternal(dealConfirmationId, fiscalDocumentId);
    return this.getDealConfirmation(dealConfirmationId);
  }

  async unlinkDealFiscalDocument(dealConfirmationId: string, fiscalDocumentId: string): Promise<DealConfirmationDetail> {
    this.assertDealEditable(dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_fiscal_documents WHERE deal_confirmation_id = ? AND fiscal_document_id = ?").run(dealConfirmationId, fiscalDocumentId);
    return this.getDealConfirmation(dealConfirmationId);
  }

  addDealConfirmationClause(input: unknown): DealConfirmationClause {
    const data = dealConfirmationClauseInputSchema.parse(input);
    this.assertDealEditable(data.dealConfirmationId);
    return this.addDealClauseInternal(data);
  }

  updateDealConfirmationClause(id: string, input: unknown): DealConfirmationClause {
    const current = this.getDealClause(id);
    this.assertDealEditable(current.dealConfirmationId);
    const data = dealConfirmationClauseInputSchema.parse(input);
    this.db.prepare("UPDATE deal_confirmation_clauses SET clause_number = ?, title = ?, clause_text = ?, sort_order = ?, is_visible = ?, updated_at = ? WHERE id = ?")
      .run(data.clauseNumber, data.title, data.clauseText, data.sortOrder, data.isVisible ? 1 : 0, new Date().toISOString(), id);
    return this.getDealClause(id);
  }

  removeDealConfirmationClause(id: string): DealConfirmationDetail {
    const clause = this.getDealClause(id);
    this.assertDealEditable(clause.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_clauses WHERE id = ?").run(id);
    return this.getDealConfirmation(clause.dealConfirmationId);
  }

  reorderDealConfirmationClauses(dealConfirmationId: string, clauseIds: string[]): DealConfirmationDetail {
    this.assertDealEditable(dealConfirmationId);
    const trx = this.db.transaction(() => clauseIds.forEach((id, index) => this.db.prepare("UPDATE deal_confirmation_clauses SET sort_order = ?, updated_at = ? WHERE id = ? AND deal_confirmation_id = ?").run(index, new Date().toISOString(), id, dealConfirmationId)));
    trx();
    return this.getDealConfirmation(dealConfirmationId);
  }

  addDealPaymentTerm(input: unknown): DealPaymentTerm {
    const data = dealPaymentTermInputSchema.parse(input);
    this.assertDealEditable(data.dealConfirmationId);
    const term = this.addDealPaymentTermInternal(data);
    this.assertDealPaymentPercentages(data.dealConfirmationId);
    return term;
  }

  updateDealPaymentTerm(id: string, input: unknown): DealPaymentTerm {
    const current = this.getDealPaymentTerm(id);
    this.assertDealEditable(current.dealConfirmationId);
    const data = dealPaymentTermInputSchema.parse(input);
    this.db.prepare("UPDATE deal_payment_terms SET sort_order = ?, description = ?, percentage_basis_points = ?, amount_cents = ?, due_date = ?, days_after_event = ?, event_reference = ?, updated_at = ? WHERE id = ?")
      .run(data.sortOrder, data.description, data.percentageBasisPoints, data.amountCents, data.dueDate, data.daysAfterEvent, data.eventReference, new Date().toISOString(), id);
    this.assertDealPaymentPercentages(current.dealConfirmationId);
    return this.getDealPaymentTerm(id);
  }

  removeDealPaymentTerm(id: string): DealConfirmationDetail {
    const term = this.getDealPaymentTerm(id);
    this.assertDealEditable(term.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_payment_terms WHERE id = ?").run(id);
    return this.getDealConfirmation(term.dealConfirmationId);
  }

  addDealSigner(input: unknown): DealConfirmationSigner {
    const data = dealConfirmationSignerInputSchema.parse(input);
    this.assertDealEditableOrIssued(data.dealConfirmationId);
    return this.addDealSignerInternal(data);
  }

  updateDealSigner(id: string, input: unknown): DealConfirmationSigner {
    const current = this.getDealSigner(id);
    this.assertDealEditableOrIssued(current.dealConfirmationId);
    const data = dealConfirmationSignerInputSchema.parse(input);
    this.db.prepare("UPDATE deal_confirmation_signers SET party_role = ?, name = ?, document_number = ?, position_title = ?, email = ?, phone = ?, signature_order = ?, signature_status = ?, signed_at = ?, notes = ?, updated_at = ? WHERE id = ?")
      .run(data.partyRole, data.name, data.documentNumber, data.positionTitle, data.email, data.phone, data.signatureOrder, data.signatureStatus, data.signedAt ?? null, data.notes, new Date().toISOString(), id);
    this.refreshDealSignatureStatus(current.dealConfirmationId);
    return this.getDealSigner(id);
  }

  removeDealSigner(id: string): DealConfirmationDetail {
    const signer = this.getDealSigner(id);
    this.assertDealEditable(signer.dealConfirmationId);
    this.db.prepare("DELETE FROM deal_confirmation_signers WHERE id = ?").run(id);
    // addDealSignerInternal e updateDealSigner recalculam o status agregado de assinatura apos mexer
    // na lista de signatarios; remover um signatario tambem pode mudar o resultado (ex: era o unico
    // pendente) e por isso precisa do mesmo recalculo -- antes esse caminho ficava sem chamar.
    this.refreshDealSignatureStatus(signer.dealConfirmationId);
    return this.getDealConfirmation(signer.dealConfirmationId);
  }

  calculateDealTotals(id: string): { totalQuantitySacksDecimal: string; totalCommercialAmountCents: number } {
    this.refreshDealTotals(id);
    const deal = this.getDealConfirmation(id).confirmation;
    return { totalQuantitySacksDecimal: deal.totalQuantitySacksDecimal, totalCommercialAmountCents: deal.totalCommercialAmountCents };
  }

  listDealPendingIssues(id: string): DealConfirmationDetail["pendingIssues"] {
    return this.validateDealForIssue(id);
  }

  submitDealConfirmationForReview(id: string): DealConfirmationDetail {
    const detail = this.getDealConfirmation(id);
    if (detail.confirmation.status !== "DRAFT") throw new Error("Somente rascunho pode ir para conferencia.");
    const now = new Date().toISOString();
    this.db.prepare("UPDATE deal_confirmations SET status = 'PENDING_REVIEW', updated_at = ? WHERE id = ?").run(now, id);
    this.recordDealStatus(id, "DRAFT", "PENDING_REVIEW", "Enviado para conferencia");
    return this.getDealConfirmation(id);
  }

  async generateDealConfirmationPreview(id: string, draftInput?: unknown): Promise<DealConfirmationDetail> {
    if (draftInput !== undefined) this.updateDealConfirmationDraft(id, draftInput);
    this.assertDealEditable(id);
    return this.generateDealDocument(id, true);
  }

  // skipDigitalSignature: emite sem o certificado A1 mesmo que a empresa tenha um
  // (pedido do Gabriel, 10/12/2026: escolher na hora de emitir).
  async issueDealConfirmation(id: string, draftInput?: unknown, options: { skipDigitalSignature?: boolean } = {}): Promise<DealConfirmationDetail> {
    if (draftInput !== undefined) this.updateDealConfirmationDraft(id, draftInput);
    const issues = this.validateDealForIssue(id);
    if (issues.some((issue) => issue.severity === "critical")) throw new Error(`Pendencias criticas impedem emissao: ${issues.map((issue) => issue.message).join("; ")}`);
    const initial = this.getDealConfirmation(id);
    if (!["DRAFT", "PENDING_REVIEW"].includes(initial.confirmation.status)) throw new Error("Fechamento ja emitido ou encerrado.");
    const number = await this.ensureDealConfirmationNumber(id);
    const before = this.getDealConfirmation(id);
    const preparedAt = new Date().toISOString();
    const prepare = this.db.transaction(() => {
      this.refreshDealTotals(id);
      this.db.prepare("UPDATE deal_confirmations SET confirmation_number = ?, updated_at = ?, pending_issues_json = ?, template_snapshot_json = COALESCE(template_snapshot_json, ?) WHERE id = ?")
        .run(number, preparedAt, JSON.stringify(issues), JSON.stringify(this.getDefaultDealTemplate(before.confirmation.organizationId, before.confirmation.ownLegalEntityId)), id);
    });
    prepare();
    const versionId = randomUUID();
    const generated = await this.generateDealDocumentVersion(id, "ISSUED_ORIGINAL", versionId, false, "Documento original emitido", !options.skipDigitalSignature);
    const issuedAt = new Date().toISOString();
    const finalize = this.db.transaction(() => {
      this.db.prepare("UPDATE deal_confirmations SET status = 'ISSUED', signature_status = 'NOT_SENT', issued_at = ?, issued_document_version_id = ?, updated_at = ? WHERE id = ?")
        .run(issuedAt, generated.id, issuedAt, id);
      this.recordDealStatus(id, before.confirmation.status, "ISSUED", "Fechamento emitido");
    });
    finalize();
    return this.getDealConfirmation(id);
  }

  // ===== Contratos recebidos de outras empresas =====
  // O PDF original fica guardado na pasta do motor; a assinatura e' feita por
  // atualizacao incremental (o original continua intacto e as assinaturas que
  // ele ja tinha continuam validas).
  private receivedContractDir(contract: { organizationId: string; id: string }): string {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    return joinPath(this.directories.confirmationsDir, "received", contract.organizationId, contract.id);
  }

  private mapReceivedContract(row: DbRecord): ReceivedContract {
    let ownEntityLabel = "-";
    try { ownEntityLabel = ownEntityShortLabel(this.getLegalEntity(String(row.own_legal_entity_id))); } catch { /* empresa removida */ }
    const documentCount = this.db.prepare("SELECT COUNT(*) AS total FROM received_contract_fiscal_documents WHERE received_contract_id = ?").get(String(row.id)) as { total: number };
    return {
      id: String(row.id),
      organizationId: String(row.organization_id),
      ownLegalEntityId: String(row.own_legal_entity_id),
      ownEntityLabel,
      counterpartyName: String(row.counterparty_name),
      contractNumber: row.contract_number ? String(row.contract_number) : null,
      title: row.title ? String(row.title) : null,
      contractDate: String(row.contract_date),
      notes: row.notes ? String(row.notes) : null,
      status: String(row.status) as ReceivedContract["status"],
      originalFileName: String(row.original_file_name),
      originalFileSize: Number(row.original_file_size),
      previousSignatures: Number(row.previous_signatures ?? 0),
      signedAt: row.signed_at ? String(row.signed_at) : null,
      signedBy: row.signed_by ? String(row.signed_by) : null,
      certificateSubject: row.certificate_subject ? String(row.certificate_subject) : null,
      fiscalDocumentCount: Number(documentCount.total),
      createdBy: row.created_by ? String(row.created_by) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  private receivedContractRow(id: string): DbRecord {
    const row = this.db.prepare("SELECT * FROM received_contracts WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Contrato recebido nao encontrado.");
    this.assertOrganizationWritable(String(row.organization_id));
    return row;
  }

  // Busca por empresa (outra parte), numero, nome do contrato ou observacao,
  // sem diferenciar acentos e maiusculas.
  listReceivedContracts(input: { organizationId: string; search?: string | null; ownLegalEntityId?: string | null }): ReceivedContract[] {
    this.assertOrganizationWritable(input.organizationId);
    const rows = this.db.prepare("SELECT * FROM received_contracts WHERE organization_id = ? ORDER BY contract_date DESC, created_at DESC").all(input.organizationId) as DbRecord[];
    // Cada palavra digitada precisa aparecer (em qualquer ordem): "prime comercio"
    // acha "PRIME COFFEE COMERCIO". Numero de contrato tambem casa so' pelos digitos.
    const words = this.normalizeName(String(input.search ?? "")).split(" ").filter(Boolean);
    const digits = this.onlyDigits(String(input.search ?? ""));
    return rows
      .filter((row) => !input.ownLegalEntityId || String(row.own_legal_entity_id) === input.ownLegalEntityId)
      .filter((row) => {
        if (!words.length && !digits) return true;
        const haystack = this.normalizeName([row.counterparty_name, row.contract_number, row.title, row.notes, row.original_file_name].filter(Boolean).join(" "));
        return (words.length > 0 && words.every((word) => haystack.includes(word))) || (digits.length >= 2 && this.onlyDigits(String(row.contract_number ?? "")).includes(digits));
      })
      .map((row) => this.mapReceivedContract(row));
  }

  getReceivedContract(id: string): ReceivedContractDetail {
    const contract = this.mapReceivedContract(this.receivedContractRow(id));
    const links = this.db.prepare("SELECT fiscal_document_id FROM received_contract_fiscal_documents WHERE received_contract_id = ? ORDER BY created_at").all(id) as Array<{ fiscal_document_id: string }>;
    const fiscalDocuments = links.flatMap((link) => {
      const row = this.db.prepare("SELECT id, document_number, issue_date, total_amount_cents, fiscal_snapshot_json, own_legal_entity_id FROM fiscal_documents WHERE id = ?").get(link.fiscal_document_id) as DbRecord | undefined;
      if (!row) return [];
      let counterpartyName: string | null = null;
      try {
        const snapshot = JSON.parse(String(row.fiscal_snapshot_json ?? "{}")) as { issuer?: { legalName?: string; cnpjCpf?: string }; recipient?: { legalName?: string } };
        const ownCnpj = this.onlyDigits(this.getLegalEntity(String(row.own_legal_entity_id)).cnpj ?? "");
        counterpartyName = (this.onlyDigits(snapshot.issuer?.cnpjCpf ?? "") === ownCnpj ? snapshot.recipient?.legalName : snapshot.issuer?.legalName) ?? null;
      } catch { counterpartyName = null; }
      return [{ id: String(row.id), documentNumber: String(row.document_number ?? "-"), issueDate: String(row.issue_date), counterpartyName, totalAmountCents: Number(row.total_amount_cents ?? 0) }];
    });
    return { contract, fiscalDocuments };
  }

  createReceivedContract(input: { organizationId: string; ownLegalEntityId: string; counterpartyName: string; contractNumber?: string | null; title?: string | null; contractDate: string; notes?: string | null; filePath: string; originalFileName: string; createdBy: string | null }): ReceivedContractDetail {
    this.assertOrganizationWritable(input.organizationId);
    const entity = this.getLegalEntity(input.ownLegalEntityId);
    if (entity.organizationId !== input.organizationId || this.isThirdPartyLegalEntity(entity, input.organizationId)) throw new Error("Escolha uma empresa propria para o contrato.");
    if (!input.counterpartyName.trim()) throw new Error("Informe a outra empresa do contrato.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.contractDate)) throw new Error("Informe a data do contrato.");
    const bytes = readFileSync(input.filePath);
    if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new Error("O arquivo escolhido nao e' um PDF.");
    const id = randomUUID();
    const dir = this.receivedContractDir({ organizationId: input.organizationId, id });
    mkdirSync(dir, { recursive: true });
    const storedPath = joinPath(dir, "original.pdf");
    writeFileSync(storedPath, bytes);
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO received_contracts (
      id, organization_id, own_legal_entity_id, counterparty_name, contract_number, title, contract_date, notes, status,
      original_file_name, original_file_path, original_file_hash, original_file_size, previous_signatures, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, input.organizationId, input.ownLegalEntityId, input.counterpartyName.trim(), input.contractNumber?.trim() || null, input.title?.trim() || null,
      input.contractDate, input.notes?.trim() || null, input.originalFileName, storedPath, createHash("sha256").update(bytes).digest("hex"), bytes.length,
      countExistingSignatures(bytes), input.createdBy, now, now
    );
    return this.getReceivedContract(id);
  }

  updateReceivedContract(id: string, input: { ownLegalEntityId?: string; counterpartyName?: string; contractNumber?: string | null; title?: string | null; contractDate?: string; notes?: string | null }): ReceivedContractDetail {
    const row = this.receivedContractRow(id);
    if (input.ownLegalEntityId && input.ownLegalEntityId !== String(row.own_legal_entity_id)) {
      if (String(row.status) === "SIGNED") throw new Error("Contrato ja assinado: a empresa nao pode mudar.");
      const entity = this.getLegalEntity(input.ownLegalEntityId);
      if (entity.organizationId !== String(row.organization_id) || this.isThirdPartyLegalEntity(entity, String(row.organization_id))) throw new Error("Escolha uma empresa propria para o contrato.");
    }
    if (input.contractDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.contractDate)) throw new Error("Data do contrato invalida.");
    if (input.counterpartyName !== undefined && !input.counterpartyName.trim()) throw new Error("Informe a outra empresa do contrato.");
    this.db.prepare(`UPDATE received_contracts SET own_legal_entity_id = ?, counterparty_name = ?, contract_number = ?, title = ?, contract_date = ?, notes = ?, updated_at = ? WHERE id = ?`).run(
      input.ownLegalEntityId ?? row.own_legal_entity_id,
      input.counterpartyName?.trim() ?? row.counterparty_name,
      input.contractNumber !== undefined ? input.contractNumber?.trim() || null : row.contract_number,
      input.title !== undefined ? input.title?.trim() || null : row.title,
      input.contractDate ?? row.contract_date,
      input.notes !== undefined ? input.notes?.trim() || null : row.notes,
      new Date().toISOString(), id
    );
    return this.getReceivedContract(id);
  }

  deleteReceivedContract(id: string): void {
    const row = this.receivedContractRow(id);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM received_contract_fiscal_documents WHERE received_contract_id = ?").run(id);
      this.db.prepare("DELETE FROM received_contracts WHERE id = ?").run(id);
    })();
    const dir = this.receivedContractDir({ organizationId: String(row.organization_id), id });
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }

  linkReceivedContractFiscalDocument(id: string, fiscalDocumentId: string): ReceivedContractDetail {
    const row = this.receivedContractRow(id);
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    if (document.organizationId !== String(row.organization_id)) throw new Error("A nota e' de outra organizacao.");
    this.db.prepare("INSERT OR IGNORE INTO received_contract_fiscal_documents (id, received_contract_id, fiscal_document_id, created_at) VALUES (?, ?, ?, ?)")
      .run(randomUUID(), id, fiscalDocumentId, new Date().toISOString());
    return this.getReceivedContract(id);
  }

  unlinkReceivedContractFiscalDocument(id: string, fiscalDocumentId: string): ReceivedContractDetail {
    this.receivedContractRow(id);
    this.db.prepare("DELETE FROM received_contract_fiscal_documents WHERE received_contract_id = ? AND fiscal_document_id = ?").run(id, fiscalDocumentId);
    return this.getReceivedContract(id);
  }

  // PDF para ver na tela ou baixar: o assinado, se ja existir, ou o original.
  getReceivedContractPdf(id: string, version: "current" | "original" = "current"): { fileName: string; path: string; bytes: Buffer } {
    const row = this.receivedContractRow(id);
    const useSigned = version === "current" && row.signed_file_path && existsSync(String(row.signed_file_path));
    const path = useSigned ? String(row.signed_file_path) : String(row.original_file_path);
    if (!existsSync(path)) throw new Error("Arquivo do contrato nao encontrado no servidor.");
    const base = String(row.original_file_name).replace(/\.pdf$/i, "");
    return { fileName: useSigned ? `${base} - assinado.pdf` : `${base}.pdf`, path, bytes: readFileSync(path) };
  }

  async signReceivedContract(id: string, input: { pageIndex: number; rect: { x: number; y: number; width: number; height: number }; signedBy: string | null }): Promise<ReceivedContractDetail> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const row = this.receivedContractRow(id);
    if (String(row.status) === "SIGNED") throw new Error("Este contrato ja foi assinado pelo site.");
    const { rect } = input;
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width < 80 || rect.height < 36) throw new Error("Area da assinatura invalida: aumente o quadro do carimbo.");
    const ownLegalEntity = this.getLegalEntity(String(row.own_legal_entity_id));
    const { signer, info } = loadCertificateSigner(this.directories.settingsDir, ownLegalEntity.id);
    const original = readFileSync(String(row.original_file_path));
    const signingTime = new Date();
    const signed = await signPdfIncrementally(original, {
      pageIndex: input.pageIndex,
      rect,
      lines: certificateStampLines(info, signingTime),
      linkText: "Verifique em validar.iti.gov.br",
      linkUrl: "https://validar.iti.gov.br/"
    }, {
      reason: `Contrato ${[row.contract_number, row.title].filter(Boolean).join(" - ") || "recebido"} - ${String(row.counterparty_name)}`.slice(0, 200),
      location: [ownLegalEntity.city, ownLegalEntity.state].filter(Boolean).join("/") || "Brasil",
      name: info.subjectName,
      signer,
      signingTime
    });
    const signedPath = joinPath(this.receivedContractDir({ organizationId: String(row.organization_id), id }), "assinado.pdf");
    writeFileSync(signedPath, signed);
    const now = signingTime.toISOString();
    this.db.prepare(`UPDATE received_contracts SET status = 'SIGNED', signed_file_path = ?, signed_file_hash = ?, signed_file_size = ?, signed_at = ?, signed_by = ?,
      signature_page = ?, signature_rect_json = ?, certificate_subject = ?, updated_at = ? WHERE id = ?`).run(
      signedPath, createHash("sha256").update(signed).digest("hex"), signed.length, now, input.signedBy,
      input.pageIndex, JSON.stringify(rect), info.subjectName, now, id
    );
    return this.getReceivedContract(id);
  }

  // Certificados digitais A1 das empresas proprias (assinam a confirmacao ao emitir).
  listLegalEntityCertificates(): Array<{ legalEntityId: string; tradeName: string; legalName: string; cnpj: string | null; certificate: CertificateInfo | null }> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const certificates = new Map(listCertificates(this.directories.settingsDir).map((item) => [item.legalEntityId, item]));
    return this.listLegalEntities({ status: "all" })
      .filter((entity) => !this.isThirdPartyLegalEntity(entity, entity.organizationId) && entity.cnpj)
      .map((entity) => ({ legalEntityId: entity.id, tradeName: entity.tradeName, legalName: entity.legalName, cnpj: entity.cnpj, certificate: certificates.get(entity.id) ?? null }));
  }

  saveLegalEntityCertificate(input: { legalEntityId: string; filePath: string; password: string; uploadedBy: string | null }): CertificateInfo {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const entity = this.getLegalEntity(input.legalEntityId);
    if (this.isThirdPartyLegalEntity(entity, entity.organizationId)) throw new Error("Certificado so pode ser cadastrado para empresa propria.");
    this.assertOrganizationWritable(entity.organizationId);
    return saveCertificate(this.directories.settingsDir, { legalEntityId: entity.id, pfx: readFileSync(input.filePath), password: input.password, expectedCnpj: entity.cnpj, uploadedBy: input.uploadedBy });
  }

  removeLegalEntityCertificate(legalEntityId: string): void {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const entity = this.getLegalEntity(legalEntityId);
    this.assertOrganizationWritable(entity.organizationId);
    removeCertificate(this.directories.settingsDir, legalEntityId);
  }

  markDealConfirmationSentForSignature(id: string): DealConfirmationDetail {
    const detail = this.getDealConfirmation(id);
    if (!["ISSUED", "SENT_FOR_SIGNATURE"].includes(detail.confirmation.status)) throw new Error("Somente fechamento emitido pode ser enviado para assinatura.");
    const now = new Date().toISOString();
    this.db.prepare("UPDATE deal_confirmations SET status = 'SENT_FOR_SIGNATURE', signature_status = 'WAITING_SIGNATURE', sent_for_signature_at = COALESCE(sent_for_signature_at, ?), updated_at = ? WHERE id = ?").run(now, now, id);
    this.recordDealStatus(id, detail.confirmation.status, "SENT_FOR_SIGNATURE", "Envio externo para assinatura registrado");
    return this.getDealConfirmation(id);
  }

  importSignedDealConfirmationDocument(id: string, input: unknown): DealConfirmationDetail {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const data = signedDealDocumentInputSchema.parse(input);
    const sourcePath = data.sourcePath;
    if (!sourcePath) throw new Error("Caminho do PDF assinado nao informado.");
    const detail = this.getDealConfirmation(id);
    if (!["ISSUED", "SENT_FOR_SIGNATURE", "SIGNED"].includes(detail.confirmation.status)) throw new Error("Somente fechamento emitido recebe PDF assinado.");
    const versionId = randomUUID();
    const stored = storeSignedDealConfirmationPdf({ sourcePath, directories: this.directories, organizationId: detail.confirmation.organizationId, ownLegalEntityId: detail.confirmation.ownLegalEntityId, confirmationId: id, versionId });
    const existing = detail.documents.find((doc) => doc.fileHash === stored.fileHash);
    if (existing) throw new Error("Este PDF ja esta registrado no fechamento.");
    const now = new Date().toISOString();
    const version = this.nextDealDocumentVersion(id);
    this.db.prepare("UPDATE deal_confirmation_document_versions SET is_current = 0 WHERE deal_confirmation_id = ? AND document_type = 'SIGNED_EXTERNAL'").run(id);
    this.db.prepare(`INSERT INTO deal_confirmation_document_versions (
      id, deal_confirmation_id, version_number, document_type, original_file_name, stored_file_path,
      mime_type, file_size, file_hash, generated_by_system, is_current, notes, created_at
    ) VALUES (?, ?, ?, 'SIGNED_EXTERNAL', ?, ?, ?, ?, ?, 0, 1, ?, ?)`)
      .run(versionId, id, version, stored.originalFileName, stored.storedFilePath, stored.mimeType, stored.fileSize, stored.fileHash, data.notes ?? "Assinatura registrada externamente", now);
    this.db.prepare("UPDATE deal_confirmations SET signed_document_version_id = ?, status = 'SIGNED', signature_status = 'SIGNED', signed_at = ?, updated_at = ? WHERE id = ?").run(versionId, now, now, id);
    this.recordDealStatus(id, detail.confirmation.status, "SIGNED", "PDF assinado externamente importado");
    return this.getDealConfirmation(id);
  }

  updateDealSignatureStatus(id: string, signatureStatus: unknown): DealConfirmationDetail {
    const status = dealSignatureStatusSchema.parse(signatureStatus);
    const detail = this.getDealConfirmation(id);
    if (detail.confirmation.status === "CANCELLED" || detail.confirmation.status === "REPLACED") throw new Error("Fechamento encerrado nao pode alterar assinatura.");
    const nextStatus: DealConfirmationStatus = status === "SIGNED" ? "SIGNED" : detail.confirmation.status;
    const now = new Date().toISOString();
    this.db.prepare("UPDATE deal_confirmations SET signature_status = ?, status = ?, signed_at = CASE WHEN ? = 'SIGNED' THEN COALESCE(signed_at, ?) ELSE signed_at END, updated_at = ? WHERE id = ?").run(status, nextStatus, status, now, now, id);
    this.recordDealStatus(id, detail.confirmation.status, nextStatus, `Status de assinatura: ${status}`);
    return this.getDealConfirmation(id);
  }

  cancelDealConfirmation(id: string, reason: string): DealConfirmationDetail {
    if (!reason.trim()) throw new Error("Motivo de cancelamento obrigatorio.");
    const detail = this.getDealConfirmation(id);
    if (detail.confirmation.status === "CANCELLED") return detail;
    // Substituida so' pode ser cancelada quando a substituta foi cancelada (ou
    // nao existe mais): nesse caso o negocio morreu e a original deve constar
    // como cancelada, nao como substituida por algo que nao vale.
    if (detail.confirmation.status === "REPLACED" && detail.replacementStatus !== "CANCELLED" && detail.replacementStatus !== null) {
      throw new Error("Fechamento substituido nao pode ser cancelado enquanto o substituto estiver ativo.");
    }
    const now = new Date().toISOString();
    // signature_status precisa sair de WAITING_SIGNATURE/PARTIALLY_SIGNED junto
    // com o status -- senao uma confirmacao cancelada que ja estava em processo
    // de assinatura continua aparecendo pra sempre no alerta "Aguardando
    // assinatura" do dashboard (esse alerta filtra so' por signature_status,
    // nunca checa se a confirmacao segue ativa).
    this.db.prepare("UPDATE deal_confirmations SET status = 'CANCELLED', signature_status = 'NOT_APPLICABLE', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?").run(now, reason, now, id);
    this.recordDealStatus(id, detail.confirmation.status, "CANCELLED", reason);
    return this.getDealConfirmation(id);
  }

  replaceDealConfirmation(id: string, reason: string): DealConfirmationDetail {
    if (!reason.trim()) throw new Error("Motivo de substituicao obrigatorio.");
    const detail = this.getDealConfirmation(id);
    if (!["ISSUED", "SENT_FOR_SIGNATURE", "SIGNED"].includes(detail.confirmation.status)) {
      throw new Error("Somente fechamento emitido ou em processo de assinatura pode ser substituido.");
    }
    const replacement = this.duplicateDealConfirmationAsDraft(id);
    const now = new Date().toISOString();
    // Mesmo motivo do cancelamento acima: a confirmacao original sai do fluxo
    // de assinatura ao ser substituida.
    this.db.prepare("UPDATE deal_confirmations SET status = 'REPLACED', signature_status = 'NOT_APPLICABLE', replaced_by_confirmation_id = ?, updated_at = ? WHERE id = ?").run(replacement.confirmation.id, now, id);
    this.recordDealStatus(id, detail.confirmation.status, "REPLACED", reason);
    return replacement;
  }

  listDealConfirmationTemplates(filters: { organizationId?: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" } = {}): DealConfirmationTemplate[] {
    return (this.db.prepare("SELECT * FROM deal_confirmation_templates ORDER BY name, version DESC").all() as DbRecord[])
      .map(mapDealConfirmationTemplate)
      .filter((item) => this.isOrganizationAllowed(item.organizationId))
      .filter((item) => !filters.organizationId || item.organizationId === filters.organizationId)
      .filter((item) => !filters.ownLegalEntityId || item.ownLegalEntityId === filters.ownLegalEntityId)
      .filter((item) => this.matchesStatus(item.isActive, filters.status));
  }

  getDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_templates WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Modelo de fechamento nao encontrado.");
    const template = mapDealConfirmationTemplate(row);
    if (!this.isOrganizationAllowed(template.organizationId)) throw new Error("Template nao autorizado.");
    return template;
  }

  createDealConfirmationTemplate(input: unknown): DealConfirmationTemplate {
    const data = dealConfirmationTemplateInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    if (data.ownLegalEntityId) {
      const own = this.getLegalEntity(data.ownLegalEntityId);
      if (own.organizationId !== data.organizationId) throw new Error("CNPJ do template pertence a outra organizacao.");
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    const trx = this.db.transaction(() => {
      if (data.isDefault) this.clearDefaultDealTemplate(data.organizationId, data.ownLegalEntityId);
      this.db.prepare(`INSERT INTO deal_confirmation_templates (
        id, organization_id, own_legal_entity_id, name, description, version, title, subtitle, layout_mode,
        default_payment_terms, default_delivery_terms, default_quality_terms, default_general_terms,
        show_broker, show_commercial_values, show_item_origins, show_signature_blocks, signature_block_count,
        is_default, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, data.organizationId, data.ownLegalEntityId, data.name, data.description, data.title, data.subtitle, data.layoutMode, data.defaultPaymentTerms, data.defaultDeliveryTerms, data.defaultQualityTerms, data.defaultGeneralTerms, data.showBroker ? 1 : 0, data.showCommercialValues ? 1 : 0, data.showItemOrigins ? 1 : 0, data.showSignatureBlocks ? 1 : 0, data.signatureBlockCount, data.isDefault ? 1 : 0, data.isActive ? 1 : 0, now, now);
    });
    trx();
    return this.getDealConfirmationTemplate(id);
  }

  updateDealConfirmationTemplate(id: string, input: unknown): DealConfirmationTemplate {
    const current = this.getDealConfirmationTemplate(id);
    const data = dealConfirmationTemplateInputSchema.parse(input);
    if (current.organizationId !== data.organizationId) throw new Error("Nao e permitido mover template entre organizacoes.");
    const trx = this.db.transaction(() => {
      if (data.isDefault) this.clearDefaultDealTemplate(data.organizationId, data.ownLegalEntityId, id);
      this.db.prepare(`UPDATE deal_confirmation_templates SET own_legal_entity_id = ?, name = ?, description = ?, version = version + 1, title = ?, subtitle = ?, layout_mode = ?,
        default_payment_terms = ?, default_delivery_terms = ?, default_quality_terms = ?, default_general_terms = ?,
        show_broker = ?, show_commercial_values = ?, show_item_origins = ?, show_signature_blocks = ?, signature_block_count = ?,
        is_default = ?, is_active = ?, updated_at = ? WHERE id = ?`)
        .run(data.ownLegalEntityId, data.name, data.description, data.title, data.subtitle, data.layoutMode, data.defaultPaymentTerms, data.defaultDeliveryTerms, data.defaultQualityTerms, data.defaultGeneralTerms, data.showBroker ? 1 : 0, data.showCommercialValues ? 1 : 0, data.showItemOrigins ? 1 : 0, data.showSignatureBlocks ? 1 : 0, data.signatureBlockCount, data.isDefault ? 1 : 0, data.isActive ? 1 : 0, new Date().toISOString(), id);
    });
    trx();
    return this.getDealConfirmationTemplate(id);
  }

  duplicateDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    const source = this.getDealConfirmationTemplate(id);
    return this.createDealConfirmationTemplate({ ...source, name: `${source.name} (copia)`, isDefault: false, isActive: true });
  }

  setDefaultDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    const template = this.getDealConfirmationTemplate(id);
    const trx = this.db.transaction(() => {
      this.clearDefaultDealTemplate(template.organizationId, template.ownLegalEntityId, id);
      this.db.prepare("UPDATE deal_confirmation_templates SET is_default = 1, is_active = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    });
    trx();
    return this.getDealConfirmationTemplate(id);
  }

  activateDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    this.getDealConfirmationTemplate(id);
    this.db.prepare("UPDATE deal_confirmation_templates SET is_active = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getDealConfirmationTemplate(id);
  }

  deactivateDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    this.getDealConfirmationTemplate(id);
    this.db.prepare("UPDATE deal_confirmation_templates SET is_active = 0, is_default = 0, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getDealConfirmationTemplate(id);
  }

  previewDealConfirmationTemplate(id: string): DealConfirmationTemplate {
    return this.getDealConfirmationTemplate(id);
  }

  listDealClauseTemplates(organizationId: string): DealClauseTemplate[] {
    this.assertOrganizationWritable(organizationId);
    return (this.db.prepare("SELECT * FROM deal_clause_templates WHERE organization_id = ? ORDER BY category, name").all(organizationId) as DbRecord[]).map(mapDealClauseTemplate);
  }

  getDealClauseTemplate(id: string): DealClauseTemplate {
    const row = this.db.prepare("SELECT * FROM deal_clause_templates WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Clausula da biblioteca nao encontrada.");
    const clause = mapDealClauseTemplate(row);
    if (!this.isOrganizationAllowed(clause.organizationId)) throw new Error("Clausula nao autorizada.");
    return clause;
  }

  createDealClauseTemplate(input: unknown): DealClauseTemplate {
    const data = dealClauseTemplateInputSchema.parse(input);
    this.assertOrganizationWritable(data.organizationId);
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO deal_clause_templates (id, organization_id, name, title, clause_text, category, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.organizationId, data.name, data.title, data.clauseText, data.category, data.isActive ? 1 : 0, now, now);
    return this.getDealClauseTemplate(id);
  }

  updateDealClauseTemplate(id: string, input: unknown): DealClauseTemplate {
    const current = this.getDealClauseTemplate(id);
    const data = dealClauseTemplateInputSchema.parse(input);
    if (current.organizationId !== data.organizationId) throw new Error("Nao e permitido mover clausula entre organizacoes.");
    this.db.prepare("UPDATE deal_clause_templates SET name = ?, title = ?, clause_text = ?, category = ?, is_active = ?, updated_at = ? WHERE id = ?")
      .run(data.name, data.title, data.clauseText, data.category, data.isActive ? 1 : 0, new Date().toISOString(), id);
    return this.getDealClauseTemplate(id);
  }

  duplicateDealClauseTemplate(id: string): DealClauseTemplate {
    const source = this.getDealClauseTemplate(id);
    return this.createDealClauseTemplate({ ...source, name: `${source.name} (copia)`, isActive: true });
  }

  activateDealClauseTemplate(id: string): DealClauseTemplate {
    this.getDealClauseTemplate(id);
    this.db.prepare("UPDATE deal_clause_templates SET is_active = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getDealClauseTemplate(id);
  }

  deactivateDealClauseTemplate(id: string): DealClauseTemplate {
    this.getDealClauseTemplate(id);
    this.db.prepare("UPDATE deal_clause_templates SET is_active = 0, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    return this.getDealClauseTemplate(id);
  }

  previewDealConfirmationNumber(organizationId: string, ownLegalEntityId: string): string {
    this.assertOrganizationWritable(organizationId);
    const own = this.getLegalEntity(ownLegalEntityId);
    if (own.organizationId !== organizationId) throw new Error("CNPJ proprio pertence a outra organizacao.");
    const year = Number(new Date().toISOString().slice(0, 4));
    const expectedPrefix = this.defaultDealConfirmationPrefix(organizationId, ownLegalEntityId);
    const row = this.db.prepare("SELECT * FROM document_sequences WHERE organization_id = ? AND own_legal_entity_id = ? AND document_type = 'DEAL_CONFIRMATION' AND year = ? AND prefix = ? AND is_active = 1").get(organizationId, ownLegalEntityId, year, expectedPrefix) as DbRecord | undefined;
    const prefix = String(row?.prefix ?? expectedPrefix);
    const padding = Number(row?.padding ?? 4);
    const next = this.findNextReusableDealConfirmationNumber(organizationId, ownLegalEntityId, year, prefix, Number(row?.current_number ?? 0));
    return `${prefix}${String(next).padStart(padding, "0")}`;
  }

  reserveDealConfirmationNumber(organizationId: string, ownLegalEntityId: string): string {
    return this.reserveNextDealConfirmationNumber(organizationId, ownLegalEntityId, new Date().toISOString().slice(0, 4));
  }

  getDealConfirmationSummary(input: unknown): DealConfirmationSummary {
    const filters = confirmationReportInputSchema.shape.filters.parse(input);
    const details = this.queryDealConfirmationDetails(filters);
    const active = details.filter((detail) => detail.confirmation.status !== "CANCELLED" && detail.confirmation.status !== "REPLACED");
    return {
      confirmations: details.length,
      totalSacksDecimal: this.sumDecimals(active.map((detail) => detail.confirmation.totalQuantitySacksDecimal)),
      totalCommercialAmountCents: active.reduce((sum, detail) => sum + detail.confirmation.totalCommercialAmountCents, 0),
      drafts: details.filter((detail) => detail.confirmation.status === "DRAFT").length,
      pendingReview: details.filter((detail) => detail.confirmation.status === "PENDING_REVIEW").length,
      issued: details.filter((detail) => detail.confirmation.status === "ISSUED").length,
      waitingSignature: details.filter((detail) => detail.confirmation.signatureStatus === "WAITING_SIGNATURE").length,
      signed: details.filter((detail) => detail.confirmation.status === "SIGNED").length,
      cancelled: details.filter((detail) => detail.confirmation.status === "CANCELLED").length,
      withoutFiscalDocument: details.filter((detail) => detail.fiscalDocuments.length === 0).length,
      withoutOperation: details.filter((detail) => detail.operations.length === 0).length
    };
  }

  async generateConfirmationReport(input: unknown): Promise<ConfirmationReportGeneration> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const data = confirmationReportInputSchema.parse(input);
    const organization = this.getOrganization(data.filters.organizationId);
    const ownLegalEntity = data.filters.ownLegalEntityId ? this.getLegalEntity(data.filters.ownLegalEntityId) : null;
    const result = await generateDealConfirmationReportFile({
      directories: this.directories,
      organization,
      ownLegalEntity,
      reportType: data.reportType,
      format: data.format,
      filters: data.filters,
      confirmations: this.queryDealConfirmationDetails(data.filters),
      partners: this.listBusinessPartners({ organizationId: data.filters.organizationId }),
      reportId: randomUUID()
    });
    return { ...result, format: data.format };
  }

  getDealDocumentVersion(id: string): DealConfirmationDocumentVersion {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_document_versions WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Versao documental nao encontrada.");
    const version = mapDealConfirmationDocumentVersion(row);
    this.getDealConfirmation(version.dealConfirmationId);
    return version;
  }

  listDealDocumentVersions(id: string): DealConfirmationDocumentVersion[] {
    return this.getDealConfirmation(id).documents;
  }

  getDealDocumentPath(versionId: string): string {
    return this.getDealDocumentVersion(versionId).storedFilePath;
  }

  /**
   * stored_file_path e' um caminho ABSOLUTO no HD deste PC. Se o arquivo foi
   * apagado/movido manualmente do disco, ou a linha veio de um banco restaurado
   * de outro PC, o arquivo nao existe mais aqui -- nao ha de onde recupera-lo
   * (aplicativo single-PC, sem armazenamento compartilhado). A recuperacao e'
   * gerar uma nova previa/emissao, que cria um arquivo novo neste PC.
   */
  async ensureDealDocumentLocalPath(versionId: string): Promise<string> {
    const version = this.getDealDocumentVersion(versionId);
    if (existsSync(version.storedFilePath)) return version.storedFilePath;
    throw new Error("Este documento nao esta mais disponivel neste computador. Gere uma nova previa ou reemita o fechamento.");
  }

  calculateDealDocumentHash(versionId: string): string {
    return this.getDealDocumentVersion(versionId).fileHash;
  }

  validateSignedDealPdf(versionId: string): { validPdfStored: boolean; cryptographicSignatureValidated: false; message: string } {
    const version = this.getDealDocumentVersion(versionId);
    return { validPdfStored: version.mimeType === "application/pdf" && version.documentType === "SIGNED_EXTERNAL", cryptographicSignatureValidated: false, message: "PDF armazenado; assinatura externa nao foi validada criptograficamente nesta etapa." };
  }

  private assertDealEditable(id: string): DealConfirmationDetail {
    const detail = this.getDealConfirmation(id);
    if (!["DRAFT", "PENDING_REVIEW"].includes(detail.confirmation.status)) throw new Error("Fechamento emitido, assinado, cancelado ou substituido nao pode ser editado.");
    return detail;
  }

  private assertDealEditableOrIssued(id: string): DealConfirmationDetail {
    const detail = this.getDealConfirmation(id);
    if (["CANCELLED", "REPLACED"].includes(detail.confirmation.status)) throw new Error("Fechamento encerrado nao pode ser alterado.");
    return detail;
  }

  private getDealItem(id: string): DealConfirmationItem {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_items WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Item do fechamento nao encontrado.");
    return mapDealConfirmationItem(row);
  }

  private getDealParty(id: string): DealConfirmationParty {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_parties WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Participante do fechamento nao encontrado.");
    return mapDealConfirmationParty(row);
  }

  private getDealClause(id: string): DealConfirmationClause {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_clauses WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Clausula do fechamento nao encontrada.");
    return mapDealConfirmationClause(row);
  }

  private getDealPaymentTerm(id: string): DealPaymentTerm {
    const row = this.db.prepare("SELECT * FROM deal_payment_terms WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Condicao de pagamento nao encontrada.");
    return mapDealPaymentTerm(row);
  }

  private getDealSigner(id: string): DealConfirmationSigner {
    const row = this.db.prepare("SELECT * FROM deal_confirmation_signers WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Assinante nao encontrado.");
    return mapDealConfirmationSigner(row);
  }

  private assertDealTemplate(id: string, organizationId: string, ownLegalEntityId: string): void {
    const template = this.getDealConfirmationTemplate(id);
    if (template.organizationId !== organizationId) throw new Error("Template pertence a outra organizacao.");
    if (template.ownLegalEntityId && template.ownLegalEntityId !== ownLegalEntityId) throw new Error("Template pertence a outro CNPJ proprio.");
    if (!template.isActive) throw new Error("Template inativo.");
  }

  private getDefaultDealTemplate(organizationId: string, ownLegalEntityId: string): DealConfirmationTemplate | null {
    return this.listDealConfirmationTemplates({ organizationId, status: "active" }).find((template) => template.ownLegalEntityId === ownLegalEntityId && template.isDefault)
      ?? this.listDealConfirmationTemplates({ organizationId, status: "active" }).find((template) => template.ownLegalEntityId === null && template.isDefault)
      ?? null;
  }

  private clearDefaultDealTemplate(organizationId: string, ownLegalEntityId: string | null, exceptId?: string): void {
    if (ownLegalEntityId) {
      this.db.prepare("UPDATE deal_confirmation_templates SET is_default = 0 WHERE organization_id = ? AND own_legal_entity_id = ? AND id <> ?").run(organizationId, ownLegalEntityId, exceptId ?? "");
    } else {
      this.db.prepare("UPDATE deal_confirmation_templates SET is_default = 0 WHERE organization_id = ? AND own_legal_entity_id IS NULL AND id <> ?").run(organizationId, exceptId ?? "");
    }
  }

  private addDealPartyInternal(input: Partial<DealConfirmationParty> & ReturnType<typeof dealConfirmationPartyInputSchema.parse>): DealConfirmationParty {
    const detail = this.getDealConfirmation(input.dealConfirmationId);
    const data = this.resolveForeignDealPartyEntity(input, detail.confirmation.organizationId);
    const snapshot = this.buildDealPartySnapshot(data, detail.confirmation.organizationId, detail.confirmation.ownLegalEntityId);
    if (data.partyRole === "ISSUER" && data.ownLegalEntityId !== detail.confirmation.ownLegalEntityId) throw new Error("Emissora deve ser o CNPJ proprio do fechamento.");
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`INSERT INTO deal_confirmation_parties (
      id, deal_confirmation_id, party_role, business_partner_id, partner_legal_entity_id,
      own_legal_entity_id, manual_name, snapshot_json, representative_name, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.dealConfirmationId, data.partyRole, data.businessPartnerId ?? null, data.partnerLegalEntityId ?? null, data.ownLegalEntityId ?? null, data.manualName ?? null, JSON.stringify(snapshot), data.representativeName ?? null, data.sortOrder ?? 0, now, now);
    return this.getDealParty(id);
  }

  // Nota emitida por um CNPJ desta organizacao mas lancada em outra (ex.: Grao SP
  // lancada pela Villa): a empresa da NF esta cadastrada na outra organizacao.
  // Usa o cadastro do mesmo CNPJ nesta organizacao; sem ele, guarda so' a copia
  // dos dados (snapshot), sem ligar o fechamento ao cadastro da outra.
  private resolveForeignDealPartyEntity<T extends { businessPartnerId?: string | null; partnerLegalEntityId?: string | null; manualName?: string | null }>(data: T, organizationId: string): T & { foreignSnapshot?: DealPartySnapshotBase } {
    if (!data.partnerLegalEntityId || data.businessPartnerId) return data;
    const entity = this.getPartnerLegalEntity(data.partnerLegalEntityId);
    if (entity.organizationId === organizationId) return data;
    const cnpj = (entity.cnpj ?? "").replace(/\D/g, "");
    const local = cnpj
      ? this.db.prepare("SELECT id, business_partner_id AS businessPartnerId FROM partner_legal_entities WHERE organization_id = ? AND cnpj = ? ORDER BY is_active DESC, business_partner_id IS NULL LIMIT 1").get(organizationId, cnpj) as { id: string; businessPartnerId: string | null } | undefined
      : undefined;
    if (local) return { ...data, partnerLegalEntityId: local.id, businessPartnerId: local.businessPartnerId ?? null };
    return {
      ...data, partnerLegalEntityId: null, businessPartnerId: null, manualName: entity.legalName || entity.tradeName,
      foreignSnapshot: { name: entity.legalName || entity.tradeName, legalName: entity.legalName, taxId: entity.cnpj, stateRegistration: entity.stateRegistration, addressLine: entity.addressLine, addressNumber: entity.addressNumber, addressComplement: entity.addressComplement, district: entity.district, city: entity.city, state: entity.state, postalCode: entity.postalCode, phone: entity.phone, email: entity.email }
    };
  }

  private buildDealPartySnapshot(data: Partial<DealConfirmationParty> & ReturnType<typeof dealConfirmationPartyInputSchema.parse>, organizationId: string, ownLegalEntityId: string): DealPartySnapshot {
    const foreign = (data as { foreignSnapshot?: DealPartySnapshotBase }).foreignSnapshot;
    if (foreign && !data.ownLegalEntityId) return { ...foreign, representativeName: data.representativeName ?? null, role: data.partyRole };
    if (data.ownLegalEntityId) {
      const own = this.getLegalEntity(data.ownLegalEntityId);
      if (own.organizationId !== organizationId || data.ownLegalEntityId !== ownLegalEntityId) throw new Error("CNPJ proprio incompativel com o fechamento.");
      return { name: own.legalName || own.tradeName, legalName: own.legalName, taxId: own.cnpj, stateRegistration: own.stateRegistration, addressLine: own.addressLine, addressNumber: own.addressNumber, addressComplement: own.addressComplement, district: own.district, city: own.city, state: own.state, postalCode: own.postalCode, phone: own.phone, email: own.email, representativeName: data.representativeName ?? null, role: data.partyRole };
    }
    // Empresas identificadas pela NF podem existir sem estarem associadas a um
    // cliente/corretor. Nesse caso, a confirmacao deve usar o cadastro criado a
    // partir do XML, em vez de reduzir o participante ao nome manual.
    if (data.partnerLegalEntityId && !data.businessPartnerId) {
      const entity = this.getPartnerLegalEntity(data.partnerLegalEntityId);
      if (entity.organizationId !== organizationId) throw new Error("Empresa da NF pertence a outra organizacao.");
      return { name: entity.legalName || entity.tradeName, legalName: entity.legalName, taxId: entity.cnpj, stateRegistration: entity.stateRegistration, addressLine: entity.addressLine, addressNumber: entity.addressNumber, addressComplement: entity.addressComplement, district: entity.district, city: entity.city, state: entity.state, postalCode: entity.postalCode, phone: entity.phone, email: entity.email, representativeName: data.representativeName ?? null, role: data.partyRole };
    }
    if (data.businessPartnerId) {
      const partner = this.getBusinessPartner(data.businessPartnerId);
      const entity = data.partnerLegalEntityId ? this.getPartnerLegalEntity(data.partnerLegalEntityId) : this.listPartnerLegalEntities(partner.id).find((item) => item.isPrimary) ?? null;
      if (entity && entity.businessPartnerId !== partner.id) throw new Error("Estabelecimento pertence a outro parceiro.");
      return { name: entity ? entity.legalName || entity.tradeName : partner.displayName, legalName: entity?.legalName ?? null, taxId: entity?.cnpj ?? null, stateRegistration: entity?.stateRegistration ?? null, addressLine: entity?.addressLine ?? null, addressNumber: entity?.addressNumber ?? null, addressComplement: entity?.addressComplement ?? null, district: entity?.district ?? null, city: entity?.city ?? null, state: entity?.state ?? null, postalCode: entity?.postalCode ?? null, phone: entity?.phone ?? null, email: entity?.email ?? null, representativeName: data.representativeName ?? null, role: data.partyRole };
    }
    if (!data.manualName) throw new Error("Participante manual exige nome.");
    return { name: data.manualName, legalName: null, taxId: null, stateRegistration: null, addressLine: null, addressNumber: null, addressComplement: null, district: null, city: null, state: null, postalCode: null, phone: null, email: null, representativeName: data.representativeName ?? null, role: data.partyRole };
  }

  private addDealItemInternal(data: DealItemInput): DealConfirmationItem {
    const detail = this.getDealConfirmation(data.dealConfirmationId);
    if (data.productId) {
      const product = this.getProduct(data.productId);
      if (product.organizationId !== detail.confirmation.organizationId) throw new Error("Produto pertence a outra organizacao.");
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    const quantity = normalizeDecimalText(data.quantitySacksDecimal);
    const sackWeight = normalizeDecimalText(data.sackWeightKgDecimal);
    const unitPrice = normalizeDecimalText(data.unitPriceDecimal);
    const calculated = multiplyDecimalTextsToCents(quantity, unitPrice);
    const override = data.totalAmountCents !== null && data.totalAmountCents !== undefined && data.totalAmountCents !== calculated;
    if (override && !data.totalOverrideReason) throw new Error("Total manual divergente exige justificativa.");
    const totalWeight = multiplyDecimalTexts(quantity, sackWeight);
    this.db.prepare(`INSERT INTO deal_confirmation_items (
      id, deal_confirmation_id, sort_order, product_id, product_name_snapshot, product_description_snapshot,
      crop_snapshot, quality_snapshot, packaging_snapshot, origin_snapshot, destination_snapshot,
      quantity_sacks_decimal, sack_weight_kg_decimal, total_weight_kg_decimal, unit_price_decimal,
      calculated_total_amount_cents, total_amount_cents, total_was_manually_overridden, total_override_reason,
      delivery_start_date, delivery_end_date, delivery_location_snapshot, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, data.dealConfirmationId, data.sortOrder, data.productId, data.productNameSnapshot, data.productDescriptionSnapshot, data.cropSnapshot, data.qualitySnapshot, data.packagingSnapshot, data.originSnapshot, data.destinationSnapshot, quantity, sackWeight, totalWeight, unitPrice, calculated, data.totalAmountCents ?? calculated, override ? 1 : 0, override ? data.totalOverrideReason : null, data.deliveryStartDate, data.deliveryEndDate, data.deliveryLocationSnapshot, data.notes, now, now);
    return this.getDealItem(id);
  }

  private addDealClauseInternal(data: Partial<DealConfirmationClause> & ReturnType<typeof dealConfirmationClauseInputSchema.parse>): DealConfirmationClause {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO deal_confirmation_clauses (id, deal_confirmation_id, clause_number, title, clause_text, sort_order, is_visible, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.dealConfirmationId, data.clauseNumber, data.title, data.clauseText, data.sortOrder, data.isVisible ? 1 : 0, now, now);
    return this.getDealClause(id);
  }

  private addDealPaymentTermInternal(data: Partial<DealPaymentTerm> & ReturnType<typeof dealPaymentTermInputSchema.parse>): DealPaymentTerm {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO deal_payment_terms (id, deal_confirmation_id, sort_order, description, percentage_basis_points, amount_cents, due_date, days_after_event, event_reference, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.dealConfirmationId, data.sortOrder, data.description, data.percentageBasisPoints, data.amountCents, data.dueDate, data.daysAfterEvent, data.eventReference, now, now);
    return this.getDealPaymentTerm(id);
  }

  private addDealSignerInternal(data: Partial<DealConfirmationSigner> & ReturnType<typeof dealConfirmationSignerInputSchema.parse>): DealConfirmationSigner {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO deal_confirmation_signers (id, deal_confirmation_id, party_role, name, document_number, position_title, email, phone, signature_order, signature_status, signed_at, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.dealConfirmationId, data.partyRole, data.name, data.documentNumber, data.positionTitle, data.email, data.phone, data.signatureOrder, data.signatureStatus, data.signedAt ?? null, data.notes, now, now);
    this.refreshDealSignatureStatus(data.dealConfirmationId);
    return this.getDealSigner(id);
  }

  // Nota/operacao lancada em outra organizacao, mas emitida por um CNPJ proprio
  // desta (ex.: nota da Prime lancada na Villa): pode entrar na confirmacao da Prime.
  private isIssuedByOrganization(ownLegalEntityId: string, organizationId: string): boolean {
    const entity = this.getLegalEntity(ownLegalEntityId);
    return entity.organizationId === organizationId && !this.isThirdPartyLegalEntity(entity, organizationId);
  }

  private linkDealOperationInternal(dealConfirmationId: string, operationId: string): void {
    const deal = this.getDealConfirmation(dealConfirmationId).confirmation;
    const operation = this.getOperation(operationId);
    if (operation.organizationId !== deal.organizationId && !this.isIssuedByOrganization(operation.ownLegalEntityId, deal.organizationId)) throw new Error("Operacao pertence a outra organizacao.");
    if (operation.ownLegalEntityId !== deal.ownLegalEntityId) throw new Error("Operacao pertence a outro CNPJ proprio.");
    this.db.prepare("INSERT OR IGNORE INTO deal_confirmation_operations (id, deal_confirmation_id, operation_id, created_at) VALUES (?, ?, ?, ?)").run(randomUUID(), dealConfirmationId, operationId, new Date().toISOString());
  }

  private linkDealFiscalDocumentInternal(dealConfirmationId: string, fiscalDocumentId: string): void {
    const deal = this.getDealConfirmation(dealConfirmationId).confirmation;
    const document = this.getFiscalDocument(fiscalDocumentId).document;
    if (document.organizationId !== deal.organizationId && !this.isIssuedByOrganization(document.ownLegalEntityId, deal.organizationId)) throw new Error("Nota pertence a outra organizacao.");
    if (document.ownLegalEntityId !== deal.ownLegalEntityId) throw new Error("Nota pertence a outro CNPJ proprio.");
    // A mesma nota pode documentar fechamentos comerciais diferentes. A
    // chave composta da tabela ainda impede repetir a nota dentro da mesma
    // confirmacao, mas nao bloqueia seu uso em outra confirmacao.
    this.db.prepare("INSERT OR IGNORE INTO deal_confirmation_fiscal_documents (id, deal_confirmation_id, fiscal_document_id, created_at) VALUES (?, ?, ?, ?)").run(randomUUID(), dealConfirmationId, fiscalDocumentId, new Date().toISOString());
  }

  private refreshDealTotals(id: string): void {
    const items = (this.db.prepare("SELECT * FROM deal_confirmation_items WHERE deal_confirmation_id = ?").all(id) as DbRecord[]).map(mapDealConfirmationItem);
    const totalSacks = this.sumDecimals(items.map((item) => item.quantitySacksDecimal));
    const totalCents = items.reduce((sum, item) => sum + item.totalAmountCents, 0);
    this.db.prepare("UPDATE deal_confirmations SET total_quantity_sacks_decimal = ?, total_commercial_amount_cents = ?, updated_at = ? WHERE id = ?").run(totalSacks, totalCents, new Date().toISOString(), id);
  }

  private validateDealForIssue(id: string): DealConfirmationDetail["pendingIssues"] {
    const detail = this.getDealConfirmation(id);
    const issues: DealConfirmationDetail["pendingIssues"] = [];
    const has = (role: DealPartyRole): boolean => detail.parties.some((party) => party.partyRole === role);
    if (!has("ISSUER")) issues.push({ code: "ISSUER_MISSING", severity: "critical", message: "Emissora ausente." });
    if (!has("SELLER")) issues.push({ code: "SELLER_MISSING", severity: "critical", message: "Vendedor ausente." });
    if (!has("BUYER")) issues.push({ code: "BUYER_MISSING", severity: "critical", message: "Comprador ausente." });
    if (detail.items.length === 0) issues.push({ code: "ITEMS_MISSING", severity: "critical", message: "Nenhum item informado." });
    detail.items.forEach((item) => {
      const isValueAddition = this.isDealValueAdditionItem(item);
      if (!isValueAddition && decimalTextToScaled(item.quantitySacksDecimal) <= 0n) {
        issues.push({ code: "INVALID_QUANTITY", severity: "critical", message: "Quantidade invalida." });
      }
      if (!isValueAddition && decimalTextToScaled(item.sackWeightKgDecimal) <= 0n) {
        issues.push({ code: "INVALID_SACK_WEIGHT", severity: "critical", message: "Peso da saca invalido." });
      }
      if (item.totalWasManuallyOverridden && !item.totalOverrideReason) issues.push({ code: "TOTAL_OVERRIDE_REASON", severity: "critical", message: "Override de total sem justificativa." });
    });
    if (!detail.confirmation.paymentTermsSnapshot && detail.paymentTerms.length === 0) issues.push({ code: "PAYMENT_MISSING", severity: "warning", message: "Condicao de pagamento ausente." });
    if (!detail.confirmation.deliveryLocationSnapshot && detail.items.every((item) => !item.deliveryLocationSnapshot)) issues.push({ code: "DELIVERY_MISSING", severity: "warning", message: "Entrega/descarga ausente." });
    if (detail.clauses.length === 0) issues.push({ code: "CLAUSES_NOT_REVIEWED", severity: "warning", message: "Clausulas nao revisadas." });
    this.db.prepare("UPDATE deal_confirmations SET pending_issues_json = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(issues), new Date().toISOString(), id);
    return issues;
  }

  private assertDealPaymentPercentages(id: string): void {
    const terms = this.getDealConfirmation(id).paymentTerms;
    const withPercent = terms.filter((term) => term.percentageBasisPoints !== null);
    if (withPercent.length > 0) {
      const total = withPercent.reduce((sum, term) => sum + (term.percentageBasisPoints ?? 0), 0);
      if (total !== 10000) throw new Error("Quando percentuais forem usados, a soma deve ser 100%.");
    }
  }

  private refreshDealSignatureStatus(id: string): void {
    const detail = this.getDealConfirmation(id);
    const statuses = detail.signers.map((signer) => signer.signatureStatus);
    const signatureStatus = statuses.length === 0 || statuses.every((status) => status === "NOT_REQUIRED") ? "NOT_APPLICABLE" : statuses.every((status) => status === "SIGNED_EXTERNALLY" || status === "NOT_REQUIRED") ? "SIGNED" : statuses.some((status) => status === "SIGNED_EXTERNALLY") ? "PARTIALLY_SIGNED" : statuses.some((status) => status === "REJECTED") ? "REJECTED" : detail.confirmation.signatureStatus;
    this.db.prepare("UPDATE deal_confirmations SET signature_status = ?, updated_at = ? WHERE id = ?").run(signatureStatus, new Date().toISOString(), id);
  }

  private recordDealStatus(id: string, previousStatus: DealConfirmationStatus | null, newStatus: DealConfirmationStatus, reason: string | null): void {
    // changed_by_user_id fica null pelo mesmo motivo de recordPayableStatus:
    // a coluna no Postgres e' uuid, um placeholder de texto fixo quebrava o
    // push desse historico pra sempre.
    this.db.prepare("INSERT INTO deal_confirmation_status_history (id, deal_confirmation_id, previous_status, new_status, reason, changed_by_user_id, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(randomUUID(), id, previousStatus, newStatus, reason, null, new Date().toISOString());
  }

  private reserveNextDealConfirmationNumber(organizationId: string, ownLegalEntityId: string, yearText: string): string {
    const year = Number(yearText);
    const now = new Date().toISOString();
    const prefix = this.defaultDealConfirmationPrefix(organizationId, ownLegalEntityId);
    let row = this.db.prepare(
      "SELECT * FROM document_sequences WHERE organization_id = ? AND own_legal_entity_id = ? AND document_type = 'DEAL_CONFIRMATION' AND year = ? AND prefix = ? AND is_active = 1"
    ).get(organizationId, ownLegalEntityId, year, prefix) as DbRecord | undefined;

    if (!row) {
      this.db.prepare(
        "INSERT INTO document_sequences (id, organization_id, own_legal_entity_id, document_type, year, prefix, current_number, padding, is_active, created_at, updated_at) VALUES (?, ?, ?, 'DEAL_CONFIRMATION', ?, ?, 0, 4, 1, ?, ?)"
      ).run(randomUUID(), organizationId, ownLegalEntityId, year, prefix, now, now);
      row = this.db.prepare(
        "SELECT * FROM document_sequences WHERE organization_id = ? AND own_legal_entity_id = ? AND document_type = 'DEAL_CONFIRMATION' AND year = ? AND prefix = ? AND is_active = 1"
      ).get(organizationId, ownLegalEntityId, year, prefix) as DbRecord;
    }
    // current_number e' so' o piso manual (ver setDealConfirmationSequenceFloor) --
    // nao ratcheia a cada emissao, senao o piso "vaza" pra cima com o numero mais
    // alto ja emitido e passa a bloquear reaproveitamento de buracos recentes
    // (ex: uma confirmacao cancelada logo apos ser emitida).
    const floor = Number(row.current_number);
    const next = this.findNextReusableDealConfirmationNumber(organizationId, ownLegalEntityId, year, String(row.prefix ?? prefix), floor);
    return `${String(row.prefix ?? "")}${String(next).padStart(Number(row.padding), "0")}`;
  }

  // "floor" nunca e' reduzido (ver setDealConfirmationSequenceFloor) -- buracos
  // deixados por numeros abaixo dele (ex: numeracao legada anterior ao uso do
  // app, ou um piso definido manualmente) nunca sao reaproveitados, so' buracos
  // ACIMA do piso (ex: uma confirmacao cancelada recentemente).
  private findNextReusableDealConfirmationNumber(organizationId: string, ownLegalEntityId: string, year: number, prefix: string, floor: number = 0): number {
    const rows = this.db.prepare(`
      SELECT confirmation_number AS confirmationNumber
      FROM deal_confirmations
      WHERE organization_id = ?
        AND own_legal_entity_id = ?
        AND confirmation_number IS NOT NULL
        AND confirmation_date >= ?
        AND confirmation_date <= ?
    `).all(organizationId, ownLegalEntityId, `${year}-01-01`, `${year}-12-31`) as Array<{ confirmationNumber: string | null }>;
    const used = new Set<number>();
    rows.forEach((row) => {
      const number = row.confirmationNumber ?? "";
      if (!number.startsWith(prefix)) return;
      const suffix = number.slice(prefix.length).trim();
      if (/^\d+$/.test(suffix)) used.add(Number(suffix));
    });
    let next = floor + 1;
    while (used.has(next)) next += 1;
    return next;
  }

  listDealConfirmationSequenceStatus(): DealConfirmationSequenceStatus[] {
    const year = new Date().getFullYear();
    return this.listLegalEntities({ status: "active" })
      .filter((entity) => !this.isThirdPartyLegalEntity(entity, entity.organizationId))
      .map((entity) => {
        const prefix = this.defaultDealConfirmationPrefix(entity.organizationId, entity.id);
        const row = this.db.prepare(
          "SELECT current_number, padding FROM document_sequences WHERE organization_id = ? AND own_legal_entity_id = ? AND document_type = 'DEAL_CONFIRMATION' AND year = ? AND prefix = ? AND is_active = 1"
        ).get(entity.organizationId, entity.id, year, prefix) as { current_number: number; padding: number } | undefined;
        const currentNumber = Number(row?.current_number ?? 0);
        const padding = Number(row?.padding ?? 4);
        const next = this.findNextReusableDealConfirmationNumber(entity.organizationId, entity.id, year, prefix, currentNumber);
        return {
          ownLegalEntityId: entity.id,
          tradeName: entity.tradeName,
          prefix,
          year,
          currentNumber,
          nextNumber: `${prefix}${String(next).padStart(padding, "0")}`
        };
      });
  }

  /**
   * Estabelece um piso pro numero de confirmacao da empresa no ano corrente --
   * nunca reduz o numero atual (so' Math.max), e a proxima emitida vira
   * floor+1. Buracos abaixo do piso (numeracao legada emitida fora do app,
   * por exemplo) nunca voltam a ser reaproveitados (ver
   * findNextReusableDealConfirmationNumber).
   */
  async setDealConfirmationSequenceFloor(ownLegalEntityId: string, floor: number): Promise<DealConfirmationSequenceStatus> {
    if (!Number.isInteger(floor) || floor < 0) throw new Error("Numero invalido.");
    const entity = this.getLegalEntity(ownLegalEntityId);
    this.assertOrganizationWritable(entity.organizationId);
    const year = new Date().getFullYear();
    const now = new Date().toISOString();
    const prefix = this.defaultDealConfirmationPrefix(entity.organizationId, ownLegalEntityId);
    const existing = this.db.prepare(
      "SELECT * FROM document_sequences WHERE organization_id = ? AND own_legal_entity_id = ? AND document_type = 'DEAL_CONFIRMATION' AND year = ? AND prefix = ? AND is_active = 1"
    ).get(entity.organizationId, ownLegalEntityId, year, prefix) as DbRecord | undefined;
    const padding = Number(existing?.padding ?? 4);
    const currentNumber = Math.max(Number(existing?.current_number ?? 0), floor);
    const row: DbRecord = {
      id: existing?.id ?? randomUUID(),
      organization_id: entity.organizationId,
      own_legal_entity_id: ownLegalEntityId,
      document_type: "DEAL_CONFIRMATION",
      year,
      prefix,
      current_number: currentNumber,
      padding,
      is_active: 1,
      created_at: existing?.created_at ?? now,
      updated_at: now
    };
    this.upsertLocalRow("document_sequences", row);
    const next = this.findNextReusableDealConfirmationNumber(entity.organizationId, ownLegalEntityId, year, prefix, currentNumber);
    return {
      ownLegalEntityId,
      tradeName: entity.tradeName,
      prefix,
      year,
      currentNumber,
      nextNumber: `${prefix}${String(next).padStart(padding, "0")}`
    };
  }

  async setDealConfirmationSequenceFloorForAllEntities(floor: number): Promise<DealConfirmationSequenceStatus[]> {
    const entities = this.listLegalEntities({ status: "active" }).filter((entity) => !this.isThirdPartyLegalEntity(entity, entity.organizationId));
    const results: DealConfirmationSequenceStatus[] = [];
    for (const entity of entities) {
      results.push(await this.setDealConfirmationSequenceFloor(entity.id, floor));
    }
    return results;
  }

  private defaultDealConfirmationPrefix(organizationId: string, ownLegalEntityId: string): string {
    const own = this.getLegalEntity(ownLegalEntityId);
    const explicitPrefix = own.documentPrefix?.trim();
    if (explicitPrefix) return explicitPrefix.endsWith(" ") ? explicitPrefix : `${explicitPrefix} `;

    const organization = this.getOrganization(organizationId);
    const text = `${organization.slug} ${organization.displayName} ${organization.appDisplayName} ${own.tradeName} ${own.legalName}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const state = own.state?.trim().toUpperCase();

    // Prefixo automático por empresa e UF quando o cadastro ainda não possui
    // um Prefixo documentos explícito.
    if (text.includes("grao")) {
      if (state === "MG") return "GGMG ";
      if (state === "SP") return "GGSP ";
      if (state === "DF") return "GGDF ";
      return "GG ";
    }

    if (text.includes("villa") || text.includes("coffee")) {
      if (state === "MG") return "VCMG ";
      if (state === "ES") return "VCES ";
      return "VC ";
    }

    return "CN ";
  }

  private async generateDealDocument(id: string, draft: boolean): Promise<DealConfirmationDetail> {
    if (draft) await this.ensureDealConfirmationNumber(id);
    const versionId = randomUUID();
    const documentType = draft ? "GENERATED_DRAFT" : "ISSUED_ORIGINAL";
    await this.generateDealDocumentVersion(id, documentType, versionId, draft, draft ? "Previa com marca d'agua" : "Documento emitido");
    return this.getDealConfirmation(id);
  }

  private async ensureDealConfirmationNumber(id: string): Promise<string> {
    const detail = this.getDealConfirmation(id);
    const confirmation = detail.confirmation;
    if (!["DRAFT", "PENDING_REVIEW"].includes(confirmation.status)) {
      if (!confirmation.confirmationNumber) throw new Error("Fechamento encerrado sem numero oficial.");
      return confirmation.confirmationNumber;
    }

    // Aplicativo single-PC: nao ha outro PC disputando a mesma sequencia, entao
    // numerar localmente e' sempre seguro. A numeracao definitiva funciona pra
    // previa E pra emissao final, sem precisar de numero provisorio.
    return this.reserveDealConfirmationNumberLocally(id, confirmation.organizationId, confirmation.ownLegalEntityId, Number(confirmation.confirmationDate.slice(0, 4)) || new Date().getFullYear());
  }

  /**
   * Numeracao definitiva local: aplicativo single-PC, entao nao ha outro PC
   * disputando a mesma sequencia -- reaproveita buracos/respeita o piso
   * manual (ver findNextReusableDealConfirmationNumber/
   * setDealConfirmationSequenceFloor). Funciona tanto pra previa quanto pra
   * emissao final.
   */
  private reserveDealConfirmationNumberLocally(id: string, organizationId: string, ownLegalEntityId: string, year: number): string {
    // Idempotente por confirmation_id (mesma garantia da RPC do servidor): se
    // este rascunho ja tem um numero local definitivo (ex: reservado numa
    // previa anterior), reusa em vez de avancar pro proximo -- senao gerar a
    // previa duas vezes, ou gerar a previa e depois emitir, pularia numeros.
    // RASCUNHO-xxxxxxxx (provisorio de PC normalmente conectado, nunca deste
    // fluxo) nunca conta como reserva local ja' feita.
    const current = this.db.prepare("SELECT confirmation_number FROM deal_confirmations WHERE id = ?").get(id) as { confirmation_number: string | null } | undefined;
    if (current?.confirmation_number && !current.confirmation_number.startsWith("RASCUNHO-")) {
      return current.confirmation_number;
    }
    const number = this.reserveNextDealConfirmationNumber(organizationId, ownLegalEntityId, String(year));
    this.db.prepare(
      "UPDATE deal_confirmations SET confirmation_number = ?, temporary_reference = ?, updated_at = ? WHERE id = ? AND status IN ('DRAFT','PENDING_REVIEW')"
    ).run(number, number, new Date().toISOString(), id);
    return number;
  }

  private async generateDealDocumentVersion(id: string, documentType: DealConfirmationDocumentVersion["documentType"], versionId: string, draft: boolean, notes: string, signDigitally = true): Promise<DealConfirmationDocumentVersion> {
    if (!this.directories) throw new Error("Diretorios locais nao configurados.");
    const detail = this.getDealConfirmation(id);
    const organization = this.getOrganization(detail.confirmation.organizationId);
    const ownLegalEntity = this.getLegalEntity(detail.confirmation.ownLegalEntityId);
    // Emissao definitiva sai assinada com o certificado A1 da empresa, quando
    // ela tem um cadastrado (Configuracoes > Certificados digitais).
    const certificate = draft || !signDigitally ? null : getCertificate(this.directories.settingsDir, ownLegalEntity.id);
    const settingsDir = this.directories.settingsDir;
    const digitalSignature = certificate ? {
      stampLines: certificateStampLines(certificate, new Date()),
      sign: (bytes: Uint8Array) => signPdfWithCertificate(settingsDir, ownLegalEntity.id, bytes, {
        reason: `Fechamento ${detail.confirmation.confirmationNumber ?? ""}`.trim(),
        location: [ownLegalEntity.city, ownLegalEntity.state].filter(Boolean).join("/") || "Brasil"
      })
    } : null;
    const stored = await generateDealConfirmationPdf({ directories: this.directories, organization, ownLegalEntity, detail, versionId, draft, digitalSignature });
    const version = this.nextDealDocumentVersion(id);
    const now = new Date().toISOString();
    this.db.prepare("UPDATE deal_confirmation_document_versions SET is_current = 0 WHERE deal_confirmation_id = ? AND document_type = ?").run(id, documentType);
    this.db.prepare(`INSERT INTO deal_confirmation_document_versions (
      id, deal_confirmation_id, version_number, document_type, original_file_name, stored_file_path,
      mime_type, file_size, file_hash, generated_by_system, is_current, notes, storage_object_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, NULL, ?)`)
      .run(versionId, id, version, documentType, stored.originalFileName, stored.storedFilePath, stored.mimeType, stored.fileSize, stored.fileHash, certificate ? `${notes} · assinado digitalmente por ${certificate.subjectName}` : notes, now);
    return this.getDealDocumentVersion(versionId);
  }

  private nextDealDocumentVersion(id: string): number {
    const row = this.db.prepare("SELECT COALESCE(MAX(version_number), 0) AS version FROM deal_confirmation_document_versions WHERE deal_confirmation_id = ?").get(id) as { version: number };
    return Number(row.version) + 1;
  }

  private nextDealSortOrder(table: "deal_confirmation_items", dealConfirmationId: string): number {
    const row = this.db.prepare(`SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM ${table} WHERE deal_confirmation_id = ?`).get(dealConfirmationId) as { next: number };
    return Number(row.next);
  }

  private dealHasProduct(id: string, productId: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM deal_confirmation_items WHERE deal_confirmation_id = ? AND product_id = ? LIMIT 1").get(id, productId));
  }

  // Confirmacao cancelada nao aceita mais edicao (nem remover o vinculo), entao
  // nao pode continuar travando a nota: so' confirmacoes vigentes contam aqui.
  private fiscalDocumentHasActiveDeal(fiscalDocumentId: string): boolean {
    if (!this.tableExists("deal_confirmation_fiscal_documents") || !this.tableExists("deal_confirmation_operations")) return false;
    return Boolean(this.db.prepare(`SELECT 1 FROM deal_confirmation_fiscal_documents link
        JOIN deal_confirmations deal ON deal.id = link.deal_confirmation_id
        WHERE link.fiscal_document_id = ? AND deal.status <> 'CANCELLED'
      UNION ALL
      SELECT 1 FROM deal_confirmation_operations link
        JOIN deal_confirmations deal ON deal.id = link.deal_confirmation_id
        JOIN operations operation ON operation.id = link.operation_id
        WHERE operation.fiscal_document_id = ? AND deal.status <> 'CANCELLED'
      LIMIT 1`).get(fiscalDocumentId, fiscalDocumentId));
  }

  // A sincronizacao entre computadores pode deixar a operacao ativa numa nota ja
  // cancelada (cada linha sincroniza sozinha). Vale o status da nota nos totais.
  // Notas cujo emitente e' uma empresa propria (Villa ou Grao): CNPJ do emitente
  // no XML guardado ou, sem ele, o CNPJ dentro da chave de acesso. Nota de
  // terceiro fica de fora. Nota manual sem emitente conta como propria, menos
  // quando e' copia (ex.: nota da Villa lancada tambem para outro cliente): ja
  // existe, na mesma empresa, uma nota com chave e o mesmo numero.
  private ownIssuedDocumentIds(operations: Operation[]): Set<string> {
    const ids = [...new Set(operations.map((operation) => operation.fiscalDocumentId))];
    if (!ids.length) return new Set();
    // CNPJ proprio -> grupo (Villa/Grao ou Prime). A nota so' conta como propria
    // se o emitente for do mesmo grupo da organizacao da nota: nota da Prime
    // lancada na Villa continua de terceiro.
    const ownCnpjGroups = new Map(this.listLegalEntities({ status: "all" })
      .filter((entity) => !this.isThirdPartyLegalEntity(entity, entity.organizationId))
      .map((entity) => [this.onlyDigits(entity.cnpj ?? ""), this.companyGroupOfOrganization(entity.organizationId)] as const)
      .filter(([cnpj]) => Boolean(cnpj)));
    const own = new Set<string>();
    for (let index = 0; index < ids.length; index += 500) {
      const chunk = ids.slice(index, index + 500);
      const rows = this.db.prepare(`
        SELECT d.id, d.organization_id, d.access_key, d.fiscal_snapshot_json,
          EXISTS (
            SELECT 1 FROM fiscal_documents original
            WHERE original.id <> d.id AND original.own_legal_entity_id = d.own_legal_entity_id
              AND original.document_number = d.document_number AND original.access_key IS NOT NULL
          ) AS has_keyed_original
        FROM fiscal_documents d WHERE d.id IN (${chunk.map(() => "?").join(",")})
      `).all(...chunk) as Array<{ id: string; organization_id: string; access_key: string | null; fiscal_snapshot_json: string | null; has_keyed_original: number | boolean }>;
      for (const row of rows) {
        let issuerCnpj = "";
        try {
          const snapshot = row.fiscal_snapshot_json ? JSON.parse(row.fiscal_snapshot_json) as { issuer?: { cnpjCpf?: unknown } } : null;
          issuerCnpj = this.onlyDigits(String(snapshot?.issuer?.cnpjCpf ?? ""));
        } catch {
          issuerCnpj = "";
        }
        if (!issuerCnpj) issuerCnpj = this.issuerCnpjFromAccessKey(row.access_key) ?? "";
        const issuerGroup = issuerCnpj ? ownCnpjGroups.get(issuerCnpj) : undefined;
        if (issuerCnpj ? issuerGroup === this.companyGroupOfOrganization(row.organization_id) : !Number(row.has_keyed_original)) own.add(row.id);
      }
    }
    return own;
  }

  private sumOwnIssuedSacks(operations: Operation[]): string {
    const own = this.ownIssuedDocumentIds(operations);
    const sacks = operations.filter((operation) => own.has(operation.fiscalDocumentId)).map((operation) => operation.quantitySacks);
    return sacks.length ? sumDecimalTexts(sacks) : "0";
  }

  private withoutCanceledDocuments(operations: Operation[]): Operation[] {
    const canceled = new Set((this.db.prepare("SELECT id FROM fiscal_documents WHERE status = 'CANCELED'").all() as Array<{ id: string }>).map((row) => row.id));
    return operations.filter((operation) => !canceled.has(operation.fiscalDocumentId));
  }

  private dealHasFiscalDocument(id: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM deal_confirmation_fiscal_documents WHERE deal_confirmation_id = ? LIMIT 1").get(id));
  }

  private dealHasOperation(id: string): boolean {
    return Boolean(this.db.prepare("SELECT 1 FROM deal_confirmation_operations WHERE deal_confirmation_id = ? LIMIT 1").get(id));
  }

  private matchesDealSearch(id: string, search?: string): boolean {
    if (!search?.trim()) return true;
    const detail = this.getDealConfirmation(id);
    const values = [
      detail.confirmation.confirmationNumber ?? "",
      detail.confirmation.temporaryReference,
      detail.confirmation.publicNotes ?? "",
      ...detail.items.map((item) => item.productNameSnapshot),
      ...detail.parties.map((party) => {
        try { return String((JSON.parse(party.snapshotJson) as { name?: string; taxId?: string }).name ?? "") + " " + String((JSON.parse(party.snapshotJson) as { taxId?: string }).taxId ?? ""); } catch { return party.manualName ?? ""; }
      })
    ];
    return this.matchesSearch(values, search);
  }

  private queryDealConfirmationDetails(filters: ConfirmationReportFilters): DealConfirmationDetail[] {
    return this.listDealConfirmations({
      organizationId: filters.organizationId,
      ownLegalEntityId: filters.ownLegalEntityId ?? undefined,
      dateStart: filters.dateStart ?? undefined,
      dateEnd: filters.dateEnd ?? undefined,
      status: filters.status ? (filters.status as DealConfirmationStatus) : undefined,
      signatureStatus: filters.signatureStatus ? (filters.signatureStatus as DealConfirmation["signatureStatus"]) : undefined,
      productId: filters.productId ?? undefined
    }).map((confirmation) => this.getDealConfirmation(confirmation.id))
      .filter((detail) => !filters.sellerPartnerId || detail.parties.some((party) => party.partyRole === "SELLER" && party.businessPartnerId === filters.sellerPartnerId))
      .filter((detail) => !filters.buyerPartnerId || detail.parties.some((party) => party.partyRole === "BUYER" && party.businessPartnerId === filters.buyerPartnerId));
  }

  private sumDecimals(values: string[]): string {
    const total = values.reduce((sum, value) => sum + decimalTextToScaled(value), 0n);
    const scale = 1_000_000n;
    const whole = total / scale;
    const fraction = (total % scale).toString().padStart(6, "0").replace(/0+$/, "");
    return fraction ? `${whole}.${fraction}` : whole.toString();
  }

  private matchesStatus(isActive: boolean, status: "active" | "inactive" | "all" = "all"): boolean {
    return status === "all" || (status === "active" ? isActive : !isActive);
  }

  private matchesSearch(values: string[], search?: string): boolean {
    if (!search?.trim()) {
      return true;
    }
    const needle = search.trim().toLowerCase();
    return values.some((value) => value.toLowerCase().includes(needle));
  }

  private assertUniqueSlug(slug: string, exceptId?: string): void {
    const row = this.db.prepare("SELECT id FROM organizations WHERE slug = ?").get(slug) as { id: string } | undefined;
    if (row && row.id !== exceptId) {
      throw new Error("Slug ja cadastrado.");
    }
  }

  private assertUniqueCnpj(cnpj: string | null, exceptId?: string): void {
    if (!cnpj) {
      return;
    }
    const row = this.db.prepare("SELECT id FROM legal_entities WHERE cnpj = ?").get(cnpj) as { id: string } | undefined;
    if (row && row.id !== exceptId) {
      throw new Error("CNPJ ja cadastrado.");
    }
  }

  private isOrganizationAllowed(organizationId: string): boolean {
    void organizationId;
    return true;
  }

  private assertOrganizationWritable(organizationId: string): void {
    const organization = this.getOrganization(organizationId);
    if (!organization.isActive) {
      throw new Error("Organizacao inativa nao pode receber novos cadastros.");
    }
  }

  private assertValidLegalEntity(data: ReturnType<typeof legalEntityInputSchema.parse>, exceptId?: string): void {
    this.assertUniqueCnpj(data.cnpj, exceptId);
    if (!data.isDraft && (!data.cnpj || !isValidCnpj(data.cnpj))) {
      throw new Error("CNPJ invalido.");
    }
  }

  private resolveDealBankDefaults(
    ownLegalEntity: LegalEntity,
    data: ReturnType<typeof dealConfirmationDraftInputSchema.parse>
  ): { bankName: string | null; bankCode: string | null; bankAgency: string | null; bankAccount: string | null; bankAccountType: string | null; bankHolderName: string | null; bankHolderDocument: string | null; pixKey: string | null; pixKeyType: string | null } {
    return {
      bankName: data.bankName ?? ownLegalEntity.defaultBankName ?? null,
      bankCode: data.bankCode ?? ownLegalEntity.defaultBankCode ?? null,
      bankAgency: data.bankAgency ?? ownLegalEntity.defaultBankAgency ?? null,
      bankAccount: data.bankAccount ?? ownLegalEntity.defaultBankAccount ?? null,
      bankAccountType: data.bankAccountType ?? ownLegalEntity.defaultBankAccountType ?? null,
      bankHolderName: data.bankHolderName ?? ownLegalEntity.defaultBankHolderName ?? ownLegalEntity.legalName ?? null,
      bankHolderDocument: data.bankHolderDocument ?? ownLegalEntity.defaultBankHolderDocument ?? ownLegalEntity.cnpj ?? null,
      pixKey: data.pixKey ?? ownLegalEntity.defaultPixKey ?? null,
      pixKeyType: data.pixKeyType ?? ownLegalEntity.defaultPixKeyType ?? null
    };
  }

  private assertValidLocation(data: ReturnType<typeof locationInputSchema.parse>): void {
    this.assertOrganizationWritable(data.organizationId);
    if (data.legalEntityId) {
      const entity = this.getLegalEntity(data.legalEntityId);
      if (entity.organizationId !== data.organizationId) {
        throw new Error("O CNPJ vinculado deve pertencer a mesma organizacao do local.");
      }
    }
  }

  private getPartnerRoles(businessPartnerId: string): BusinessPartnerRole[] {
    return (this.db.prepare("SELECT role FROM business_partner_roles WHERE business_partner_id = ? ORDER BY role").all(businessPartnerId) as Array<{ role: BusinessPartnerRole }>).map((row) => row.role);
  }

  private getPartnerLegalEntity(id: string): BusinessPartnerLegalEntity {
    const row = this.db.prepare("SELECT * FROM partner_legal_entities WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Estabelecimento do parceiro nao encontrado.");
    const entity = mapBusinessPartnerLegalEntity(row);
    if (entity.businessPartnerId) this.getBusinessPartner(entity.businessPartnerId);
    else if (!this.isOrganizationAllowed(entity.organizationId)) throw new Error("Empresa nao autorizada para esta instalacao.");
    return entity;
  }

  private getPartnerContact(id: string): PartnerContact {
    const row = this.db.prepare("SELECT * FROM partner_contacts WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Contato nao encontrado.");
    const contact = mapPartnerContact(row);
    this.getBusinessPartner(contact.businessPartnerId);
    return contact;
  }

  private assertPartnerLegalEntity(data: ReturnType<typeof partnerLegalEntityInputSchema.parse>, exceptId?: string): void {
    this.assertOrganizationWritable(data.organizationId);
    if (data.businessPartnerId) {
      this.getBusinessPartner(data.businessPartnerId);
    }
    if (!data.isDraft && (!data.cnpj || !isValidCnpj(data.cnpj))) throw new Error("CNPJ invalido.");
    if (data.cnpj) {
      const row = this.db
        .prepare(
          `SELECT ple.id, bp.display_name AS partnerName
           FROM partner_legal_entities ple
           LEFT JOIN business_partners bp ON bp.id = ple.business_partner_id
           WHERE ple.cnpj = ?`
        )
        .get(data.cnpj) as { id: string; partnerName: string | null } | undefined;
      if (row && row.id !== exceptId) throw new Error(row.partnerName ? `CNPJ ja cadastrado no parceiro ${row.partnerName}.` : "CNPJ ja cadastrado (empresa ainda sem cliente/corretor vinculado).");
    }
  }

  private clearPrimaryPartnerLegalEntity(businessPartnerId: string, exceptId?: string): void {
    this.db.prepare("UPDATE partner_legal_entities SET is_primary = 0 WHERE business_partner_id = ? AND id <> ?").run(businessPartnerId, exceptId ?? "");
  }

  private async setPartnerLegalEntityActive(id: string, active: boolean): Promise<BusinessPartnerLegalEntity> {
    this.getPartnerLegalEntity(id);
    const patch: DbRecord = { is_active: active, updated_at: new Date().toISOString() };
    this.patchLocalRow("partner_legal_entities", id, patch);
    return this.getPartnerLegalEntity(id);
  }

  private assertPartnerContact(data: ReturnType<typeof partnerContactInputSchema.parse>): void {
    const partner = this.getBusinessPartner(data.businessPartnerId);
    if (data.partnerLegalEntityId) {
      const entity = this.getPartnerLegalEntity(data.partnerLegalEntityId);
      if (entity.businessPartnerId !== partner.id) throw new Error("Contato vinculado a estabelecimento de outro parceiro.");
    }
  }

  private clearPrimaryContact(businessPartnerId: string, exceptId?: string): void {
    this.db.prepare("UPDATE partner_contacts SET is_primary = 0 WHERE business_partner_id = ? AND id <> ?").run(businessPartnerId, exceptId ?? "");
  }

  private setPartnerContactActive(id: string, active: boolean): PartnerContact {
    this.getPartnerContact(id);
    this.db.prepare("UPDATE partner_contacts SET is_active = ?, updated_at = ? WHERE id = ?").run(active ? 1 : 0, new Date().toISOString(), id);
    return this.getPartnerContact(id);
  }

  private assertUniqueProductCode(organizationId: string, code: string | null, exceptId?: string): void {
    if (!code) return;
    const row = this.db.prepare("SELECT id FROM products WHERE organization_id = ? AND code = ?").get(organizationId, code) as { id: string } | undefined;
    if (row && row.id !== exceptId) throw new Error("Codigo de produto ja cadastrado nesta organizacao.");
  }

  private async setProductActive(id: string, active: boolean): Promise<Product> {
    this.getProduct(id);
    const patch: DbRecord = { is_active: active, updated_at: new Date().toISOString() };
    this.patchLocalRow("products", id, patch);
    return this.getProduct(id);
  }

  private assertClientPartner(businessPartnerId: string, organizationId: string): BusinessPartner {
    void organizationId;
    const partner = this.getBusinessPartner(businessPartnerId);
    if (!partner.roles.includes("CLIENT")) throw new Error("Somente cadastros com papel Cliente/corretor podem usar esta configuracao.");
    return partner;
  }

  private assertSupplierPartner(businessPartnerId: string, organizationId: string): BusinessPartner {
    void organizationId;
    const partner = this.getBusinessPartner(businessPartnerId);
    if (!partner.roles.includes("SUPPLIER")) throw new Error("Somente cadastros com papel Fornecedor podem usar esta configuracao.");
    return partner;
  }

  private async setBillingProfileActive(id: string, active: boolean): Promise<ClientBillingProfile> {
    const row = this.db.prepare("SELECT business_partner_id AS businessPartnerId FROM client_billing_profiles WHERE id = ?").get(id) as { businessPartnerId: string } | undefined;
    if (!row) throw new Error("Perfil de cobranca nao encontrado.");
    const patch: DbRecord = { is_active: active, updated_at: new Date().toISOString() };
    this.patchLocalRow("client_billing_profiles", id, patch);
    const profile = this.getBillingProfile(row.businessPartnerId);
    if (!profile) throw new Error("Perfil de cobranca nao encontrado.");
    return profile;
  }

  private assertServiceRateRule(data: ReturnType<typeof serviceRateRuleInputSchema.parse>, exceptId?: string): void {
    this.assertClientPartner(data.businessPartnerId, data.organizationId);
    if (data.ownLegalEntityId) {
      this.getLegalEntity(data.ownLegalEntityId);
    }
    if (data.productId) {
      this.getProduct(data.productId);
    }
    if (data.counterpartyPartnerLegalEntityId) {
      this.getPartnerLegalEntity(data.counterpartyPartnerLegalEntityId);
    }
    const overlaps = this.listServiceRateRules({ businessPartnerId: data.businessPartnerId, status: "active" }).filter((rule) => {
      if (rule.id === exceptId) return false;
      const sameScope =
        rule.ownLegalEntityId === data.ownLegalEntityId &&
        rule.counterpartyPartnerLegalEntityId === data.counterpartyPartnerLegalEntityId &&
        rule.productId === data.productId &&
        rule.operationScope === data.operationScope &&
        rule.rateType === data.rateType &&
        (rule.destinationStateUf ?? null) === (data.destinationStateUf ?? null);
      if (!sameScope) return false;
      const aEnd = data.effectiveTo ?? "9999-12-31";
      const bEnd = rule.effectiveTo ?? "9999-12-31";
      return data.effectiveFrom <= bEnd && rule.effectiveFrom <= aEnd;
    });
    if (overlaps.length > 0) throw new Error("Ja existe regra ativa conflitante para o mesmo escopo e vigencia.");
  }

  private async setServiceRateRuleActive(id: string, active: boolean): Promise<ServiceRateRule> {
    const rule = this.getServiceRateRule(id);
    const patch: DbRecord = { is_active: active, updated_at: new Date().toISOString() };
    this.patchLocalRow("service_rate_rules", id, patch);
    await this.recomputeServiceRateRuleConflictWarnings(rule.businessPartnerId);
    return this.getServiceRateRule(id);
  }

  private getOperation(id: string): Operation {
    const row = this.db.prepare("SELECT * FROM operations WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Operacao nao encontrada.");
    const operation = mapOperation(row);
    if (!this.isOrganizationAllowed(operation.organizationId)) throw new Error("Operacao nao autorizada.");
    return operation;
  }

  private getOperationCounterpartyPartnerLegalEntityId(fiscalDocumentId: string, responsiblePartnerId: string): string | null {
    const row = this.db.prepare("SELECT partner_legal_entity_id, responsible_partner_id, secondary_responsible_partner_id FROM fiscal_documents WHERE id = ?")
      .get(fiscalDocumentId) as { partner_legal_entity_id: string | null; responsible_partner_id: string; secondary_responsible_partner_id: string | null } | undefined;
    if (!row) return null;
    // Nota triangulada: a operacao da perna SECUNDARIA precisa resolver
    // contra a empresa do parceiro secundario, nao contra
    // partner_legal_entity_id (que e' sempre a contraparte original da
    // nota/perna principal) -- mesmo raciocinio de
    // completeFiscalDocumentTriangulation/processXmlImportFile.
    if (row.secondary_responsible_partner_id && responsiblePartnerId === row.secondary_responsible_partner_id && responsiblePartnerId !== row.responsible_partner_id) {
      const secondaryEntity = this.listPartnerLegalEntities(row.secondary_responsible_partner_id).find((entity) => entity.isPrimary && entity.isActive)
        ?? this.listPartnerLegalEntities(row.secondary_responsible_partner_id).find((entity) => entity.isActive)
        ?? null;
      return secondaryEntity?.id ?? null;
    }
    return row.partner_legal_entity_id ?? null;
  }

  // UF de destino da venda: destinatario da nota (ou emitente, quando o proprio CNPJ e' o destinatario).
  // Le o snapshot fiscal direto no banco. Sem snapshot/UF, devolve null e so' regras sem UF se aplicam.
  private destinationStateUfForDocument(fiscalDocumentId: string, ownLegalEntityId: string | null): string | null {
    const row = this.db.prepare("SELECT fiscal_snapshot_json FROM fiscal_documents WHERE id = ?").get(fiscalDocumentId) as { fiscal_snapshot_json: string | null } | undefined;
    if (!row?.fiscal_snapshot_json) return null;
    let snapshot: Record<string, unknown>;
    try { snapshot = JSON.parse(row.fiscal_snapshot_json) as Record<string, unknown>; } catch { return null; }
    const party = (key: "issuer" | "recipient"): Record<string, unknown> | null => {
      const value = snapshot[key];
      return value && typeof value === "object" ? value as Record<string, unknown> : null;
    };
    const ownDocument = ownLegalEntityId ? this.onlyDigits(this.getLegalEntity(ownLegalEntityId).cnpj ?? "") : "";
    const recipientDocument = this.onlyDigits(String(party("recipient")?.cnpjCpf ?? ""));
    const destination = ownDocument && recipientDocument === ownDocument ? party("issuer") : party("recipient");
    return this.stringOrNull(destination?.state)?.toUpperCase() ?? null;
  }

  // A nota declara nas informacoes complementares que o ICMS foi recolhido
  // integralmente (ex.: "ICMS APURADO PELO REGIME NORMAL E RECOLHIDO
  // INTEGRALMENTE POR MEIO DE DAE" -- venda MG x RJ). As demais vendas
  // interestaduais dizem "COM DAE EMITIDO NOS TERMOS DO ART. 115".
  private fiscalDocumentIcmsFullyCollected(fiscalDocumentId: string): boolean {
    const row = this.db.prepare("SELECT fiscal_snapshot_json FROM fiscal_documents WHERE id = ?").get(fiscalDocumentId) as { fiscal_snapshot_json: string | null } | undefined;
    if (!row?.fiscal_snapshot_json) return false;
    try {
      const info = (JSON.parse(row.fiscal_snapshot_json) as { additionalInfo?: { complementary?: unknown; fiscal?: unknown } }).additionalInfo ?? {};
      return isIcmsFullyCollectedText(`${String(info.complementary ?? "")} ${String(info.fiscal ?? "")}`);
    } catch {
      return false;
    }
  }

  private fiscalDocumentHasFinancialService(fiscalDocumentId: string): boolean {
    const row = this.db.prepare("SELECT has_financial_service FROM fiscal_documents WHERE id = ?")
      .get(fiscalDocumentId) as { has_financial_service: number } | undefined;
    return Boolean(row?.has_financial_service);
  }

  private getSpreadsheetMappingTemplate(id: string): SpreadsheetMappingTemplate {
    const row = this.db.prepare("SELECT * FROM spreadsheet_mapping_templates WHERE id = ?").get(id) as DbRecord | undefined;
    if (!row) throw new Error("Modelo de mapeamento nao encontrado.");
    const template = mapSpreadsheetMappingTemplate(row);
    if (!this.isOrganizationAllowed(template.organizationId)) throw new Error("Modelo nao autorizado.");
    return template;
  }

  private setSpreadsheetMappingTemplateActive(id: string, active: boolean): SpreadsheetMappingTemplate {
    this.getSpreadsheetMappingTemplate(id);
    this.db.prepare("UPDATE spreadsheet_mapping_templates SET is_active = ?, updated_at = ? WHERE id = ?").run(active ? 1 : 0, new Date().toISOString(), id);
    return this.getSpreadsheetMappingTemplate(id);
  }

  private recountImportJob(id: string): void {
    const rows = (this.db.prepare("SELECT status FROM spreadsheet_import_rows WHERE import_job_id = ?").all(id) as Array<{ status: string }>).map((row) => row.status);
    const count = (status: string): number => rows.filter((rowStatus) => rowStatus === status).length;
    this.db.prepare("UPDATE spreadsheet_import_jobs SET total_rows = ?, valid_rows = ?, warning_rows = ?, error_rows = ?, imported_rows = ?, duplicate_rows = ? WHERE id = ?")
      .run(rows.length, count("VALID"), count("WARNING"), count("ERROR"), count("IMPORTED"), count("DUPLICATE"), id);
  }

  private normalizeName(value: string): string {
    return value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^\p{Letter}\p{Number} ]/gu, " ")
      .replace(/\b(LTDA|ME|EPP|SA|S A)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
  }

  private detectPossibleDuplicate(data: ReturnType<typeof fiscalDocumentInputSchema.parse>, exceptId?: string): string | null {
    if (data.accessKey) return null;
    const row = this.db
      .prepare(
        `SELECT id FROM fiscal_documents
         WHERE organization_id = ?
           AND responsible_partner_id = ?
           AND document_number = ?
           AND COALESCE(series, '') = COALESCE(?, '')
           AND issue_date = ?
           AND total_amount_cents = ?
           AND id <> ?
         LIMIT 1`
      )
      .get(data.organizationId, data.responsiblePartnerId, data.documentNumber, data.series, data.issueDate, data.totalAmountCents, exceptId ?? "") as
      | { id: string }
      | undefined;
    return row ? "Possivel duplicidade: mesma organizacao, cliente, numero, serie, data e valor total." : null;
  }

  private validateProfileInput(profile: Omit<InstallationProfile, "id" | "createdAt" | "updatedAt">): void {
    if (profile.defaultOrganizationId) {
      const organization = this.getOrganization(profile.defaultOrganizationId);
      if (!organization.isActive) {
        throw new Error("Organizacao padrao precisa estar ativa.");
      }
    }
    if (profile.defaultLegalEntityId) {
      const entity = this.getLegalEntity(profile.defaultLegalEntityId);
      if (!entity.isActive) {
        throw new Error("CNPJ padrao precisa estar ativo.");
      }
      if (profile.defaultOrganizationId && entity.organizationId !== profile.defaultOrganizationId) {
        throw new Error("CNPJ padrao pertence a outra organizacao.");
      }
    }
  }
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function normalizeXmlUnit(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_-]+/g, "");
}

function decimalNumber(value: unknown): number {
  const normalized = String(value ?? "0").trim().replace(/\s/g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compactDecimal(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(6).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

function isXmlSackUnit(value: string): boolean {
  // "SCS" (abreviacao real vista em NFe de verdade, confirmado com uma nota
  // autorizada pela SEFAZ -- "500 SCS" de cafe) faltava aqui, deixando a
  // operacao sem ser criada mesmo com o produto corretamente reconhecido.
  return ["SC", "SCS", "SAC", "SACA", "SACAS", "SACK", "SACKS"].includes(normalizeXmlUnit(value));
}

function isXmlKgUnit(value: string): boolean {
  return ["KG", "KGS", "KILO", "KILOS", "QUILO", "QUILOS"].includes(normalizeXmlUnit(value));
}

function isXmlTonUnit(value: string): boolean {
  return ["T", "TON", "TONS", "TONELADA", "TONELADAS"].includes(normalizeXmlUnit(value));
}

function isXmlBigBagUnit(value: string): boolean {
  return ["BB", "BAG", "BAGS", "BIGBAG", "BIGBAGS"].includes(normalizeXmlUnit(value));
}

function multiplyDecimalTexts(left: string, right: string): string {
  const scale = 1_000_000n;
  const result = (decimalTextToScaled(left) * decimalTextToScaled(right) + scale / 2n) / scale;
  const whole = result / scale;
  const fraction = (result % scale).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function multiplyDecimalTextsToCents(quantity: string, unitPriceDecimal: string): number {
  const scale = 1_000_000n;
  const centsScale = 100n;
  const quantityScaled = decimalTextToScaled(quantity);
  const priceScaled = decimalTextToScaled(unitPriceDecimal);
  const numerator = quantityScaled * priceScaled * centsScale;
  const denominator = scale * scale;
  return Number((numerator + denominator / 2n) / denominator);
}

function parseDealIssues(value: string): DealConfirmationDetail["pendingIssues"] {
  try {
    const parsed = JSON.parse(value) as DealConfirmationDetail["pendingIssues"];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(value: string, days: number): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

function daysBetweenDates(fromValue: string, toValue: string): number {
  const from = parseLocalDate(fromValue.slice(0, 10));
  const to = parseLocalDate(toValue.slice(0, 10));
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

function addMonthsSafe(value: string, months: number): string {
  const date = parseLocalDate(value);
  const day = date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return isoDate(target);
}

function withDayOfMonth(value: string, day: number): string {
  const date = parseLocalDate(value);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return isoDate(new Date(date.getFullYear(), date.getMonth(), Math.min(day, lastDay)));
}

function endOfMonth(value: string): string {
  const date = parseLocalDate(value);
  return isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

function frequencyMonths(frequency: string): number {
  if (frequency === "BIMONTHLY") return 2;
  if (frequency === "QUARTERLY") return 3;
  if (frequency === "SEMIANNUAL") return 6;
  if (frequency === "ANNUAL") return 12;
  return 1;
}

function splitCents(total: number, count: number): number[] {
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, index) => base + (index === count - 1 ? remainder : 0));
}

function textOrNullLocal(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function periodFor(reference: Date, periodicity: string, closingWeekday: number, closingDay: number): { periodStart: string; periodEnd: string; label: string } {
  if (periodicity === "WEEKLY") {
    const end = new Date(reference);
    const diff = (end.getDay() - closingWeekday + 7) % 7;
    end.setDate(end.getDate() - diff);
    const start = new Date(end);
    start.setDate(end.getDate() - 6);
    return { periodStart: isoDate(start), periodEnd: isoDate(end), label: `Semana ${isoDate(start)} a ${isoDate(end)}` };
  }
  if (periodicity === "BIWEEKLY") {
    const start = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate() <= 15 ? 1 : 16);
    const end = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate() <= 15 ? 15 : new Date(reference.getFullYear(), reference.getMonth() + 1, 0).getDate());
    return { periodStart: isoDate(start), periodEnd: isoDate(end), label: `Quinzena ${isoDate(start)} a ${isoDate(end)}` };
  }
  if (periodicity === "QUARTERLY") {
    const quarterStartMonth = Math.floor(reference.getMonth() / 3) * 3;
    const start = new Date(reference.getFullYear(), quarterStartMonth, 1);
    const end = new Date(reference.getFullYear(), quarterStartMonth + 3, 0);
    return { periodStart: isoDate(start), periodEnd: isoDate(end), label: `Trimestre ${isoDate(start)} a ${isoDate(end)}` };
  }
  if (periodicity === "CUSTOM") {
    const start = new Date(reference.getFullYear(), reference.getMonth(), Math.min(closingDay, 28));
    return { periodStart: isoDate(start), periodEnd: isoDate(reference), label: `Personalizado ate ${isoDate(reference)}` };
  }
  const start = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const end = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  return { periodStart: isoDate(start), periodEnd: isoDate(end), label: `Mes ${isoDate(start)} a ${isoDate(end)}` };
}

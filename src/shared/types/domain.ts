export type AppVariant = "villa" | "grao" | "multiempresa";
export type ThemeMode = "light" | "dark";
export type LocationType = "OFFICE" | "BRANCH" | "WAREHOUSE" | "PROPERTY" | "STORAGE" | "OTHER";
export type UserRole = "ADMIN" | "OPERATOR" | "VIEWER";
export type ValueType = "string" | "number" | "boolean" | "json";
export type AppUserStatus = "ACTIVE" | "INACTIVE" | "LOCKED";
export type RoleScopeType = "GLOBAL" | "ORGANIZATION" | "LEGAL_ENTITY";
export type PermissionRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type LocalSessionStatus = "ACTIVE" | "LOCKED" | "LOGGED_OUT" | "EXPIRED";
export type AuditResult = "SUCCESS" | "DENIED" | "FAILED";
export type AuditSeverity = "INFO" | "WARNING" | "CRITICAL";
export type BackupType = "FULL" | "DATABASE_ONLY" | "DOCUMENTS_ONLY";
export type BackupTriggerType = "MANUAL" | "AUTOMATIC" | "PRE_MIGRATION" | "PRE_RESTORE" | "RECOVERY";
export type BackupStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED" | "DELETED" | "MISSING";
export type BackupDestinationType = "INTERNAL" | "EXTERNAL";
export type BackupFrequency = "DISABLED" | "DAILY" | "WEEKLY" | "MONTHLY";
export type BackupVerificationStatus = "PENDING" | "VALID" | "INVALID" | "WARNING";
export type RestoreStatus = "VALIDATING" | "READY" | "RESTORING" | "COMPLETED" | "FAILED" | "ROLLED_BACK" | "CANCELLED";
export type IntegrityCheckType = "DATABASE_QUICK" | "DATABASE_FULL" | "DOCUMENTS" | "BACKUP" | "TEMPORARIES" | "SUMMARY";
export type IntegrityStatus = "RUNNING" | "OK" | "WARNING" | "FAILED";
export type IntegrityFindingSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  displayName: string;
  appDisplayName: string;
  description: string | null;
  logoPath: string | null;
  compactLogoPath: string | null;
  iconPath: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  themeMode: ThemeMode;
  isActive: boolean;
  // Grupo de empresas proprias (src/shared/utils/companyGroups.ts). Nulo = grupo principal (Villa e Grao).
  companyGroup?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LegalEntity {
  id: string;
  organizationId: string;
  legalName: string;
  tradeName: string;
  cnpj: string | null;
  stateRegistration: string | null;
  municipalRegistration: string | null;
  email: string | null;
  phone: string | null;
  addressLine: string;
  addressNumber: string;
  addressComplement: string | null;
  district: string;
  city: string;
  state: string;
  postalCode: string;
  documentPrefix: string | null;
  defaultBankName: string | null;
  defaultBankCode: string | null;
  defaultBankAgency: string | null;
  defaultBankAccount: string | null;
  defaultBankAccountType: string | null;
  defaultBankHolderName: string | null;
  defaultBankHolderDocument: string | null;
  defaultPixKey: string | null;
  defaultPixKeyType: string | null;
  defaultPaymentTerms: string | null;
  defaultDeliveryTerms: string | null;
  defaultConfirmationNotes: string | null;
  // Conta propria das cobrancas; vazia = cobranca usa a conta das confirmacoes.
  chargeBankName?: string | null;
  chargeBankCode?: string | null;
  chargeBankAgency?: string | null;
  chargeBankAccount?: string | null;
  chargeBankAccountType?: string | null;
  chargeBankHolderName?: string | null;
  chargeBankHolderDocument?: string | null;
  chargePixKey?: string | null;
  chargePixKeyType?: string | null;
  isDraft: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Location {
  id: string;
  organizationId: string;
  legalEntityId: string | null;
  name: string;
  type: LocationType;
  description: string | null;
  addressLine: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InstallationProfile {
  id: string;
  installationName: string;
  appVariant: AppVariant;
  defaultOrganizationId: string | null;
  defaultLegalEntityId: string | null;
  allowOrganizationSwitch: boolean;
  allowLegalEntitySwitch: boolean;
  completedSetup: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppSetting {
  id: string;
  key: string;
  value: string;
  valueType: ValueType;
  createdAt: string;
  updatedAt: string;
}

export interface AppDirectories {
  userData: string;
  databaseDir: string;
  databasePath: string;
  documentsDir: string;
  invoicesDir: string;
  confirmationsDir: string;
  chargesDir: string;
  attachmentsDir: string;
  accountsPayableDir: string;
  financialReportsDir: string;
  signedDir: string;
  spreadsheetImportsDir: string;
  xmlImportsDir: string;
  backupsDir: string;
  logsDir: string;
  settingsDir: string;
}

export interface BootstrapData {
  version: string;
  profile: InstallationProfile | null;
  organizations: Organization[];
  legalEntities: LegalEntity[];
  locations: Location[];
}

export interface AppUser {
  id: string;
  displayName: string;
  username: string;
  normalizedUsername: string;
  email: string | null;
  status: AppUserStatus;
  mustChangePassword: boolean;
  failedLoginAttempts: number;
  lockedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppRole {
  id: string;
  code: string;
  name: string;
  description: string | null;
  scopeType: RoleScopeType;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppPermission {
  id: string;
  code: string;
  name: string;
  description: string | null;
  module: string;
  riskLevel: PermissionRiskLevel;
  isActive: boolean;
}

export interface UserRoleAssignment {
  id: string;
  userId: string;
  roleId: string;
  organizationId: string | null;
  legalEntityId: string | null;
  assignedAt: string;
  expiresAt: string | null;
  isActive: boolean;
}

export interface UserLegalEntityAccess {
  id: string;
  userId: string;
  organizationId: string;
  legalEntityId: string | null;
  accessMode: "ALL" | "SPECIFIC";
  createdAt: string;
}

export interface AuthSession {
  id: string;
  user: AppUser;
  status: LocalSessionStatus;
  permissions: string[];
  roles: AppRole[];
  organizationIds: string[];
  legalEntityIds: string[];
  createdAt: string;
  lastActivityAt: string;
  lockedAt: string | null;
}

export interface AuditEvent {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorUsername: string | null;
  sessionId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  organizationId: string | null;
  legalEntityId: string | null;
  result: AuditResult;
  severity: AuditSeverity;
  reason: string | null;
  metadataJson: string;
  previousHash: string | null;
  eventHash: string;
}

export interface AuditIntegrityResult {
  valid: boolean;
  checkedEvents: number;
  firstBrokenEventId: string | null;
}

export interface BackupJob {
  id: string;
  backupType: BackupType;
  triggerType: BackupTriggerType;
  status: BackupStatus;
  destinationType: BackupDestinationType;
  destinationDisplayName: string;
  storedFilePath: string | null;
  fileName: string;
  formatVersion: number;
  encrypted: boolean;
  fileSize: number | null;
  fileHash: string | null;
  databaseHash: string | null;
  migrationVersion: string | null;
  applicationVersion: string;
  applicationVariant: AppVariant | null;
  sourceInstallationId: string | null;
  fileCount: number;
  documentCount: number;
  startedAt: string;
  completedAt: string | null;
  createdByUserId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  isProtected: boolean;
  protectionReason: string | null;
  verifiedAt: string | null;
  verificationStatus: BackupVerificationStatus | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackupSettings {
  id: string;
  installationId: string | null;
  automaticBackupEnabled: boolean;
  frequency: BackupFrequency;
  preferredHour: number | null;
  backupType: BackupType;
  destinationType: BackupDestinationType;
  destinationPathStoredSecurely: string | null;
  encrypted: boolean;
  retentionMaxCount: number;
  retentionMaxDays: number | null;
  lastBackupAt: string | null;
  nextBackupAt: string | null;
  runOncePerPeriod: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BackupManifestFile {
  relativePath: string;
  category: string;
  size: number;
  sha256: string;
  modifiedAt: string | null;
  entityId: string | null;
  documentType: string | null;
  required: boolean;
}

export interface BackupManifest {
  magic: "OPERACOES_CAFE_BACKUP";
  formatVersion: number;
  backupId: string;
  backupType: BackupType;
  createdAt: string;
  completedAt: string;
  applicationName: string;
  applicationVersion: string;
  applicationVariant: AppVariant | null;
  sourceInstallationId: string | null;
  databaseMigrationVersion: string;
  databaseFileName: string;
  databaseSize: number;
  databaseHash: string;
  documentCount: number;
  totalFileCount: number;
  totalUncompressedSize: number;
  organizations: Array<{ id: string; displayName: string }>;
  legalEntities: Array<{ id: string; organizationId: string; tradeName: string }>;
  encryption: { enabled: boolean; algorithm: "NONE" | "AES-256-GCM-SCRYPT" };
  compression: { enabled: boolean; algorithm: "GZIP" };
  createdByUser: { id: string; username: string; displayName: string } | null;
  integrityStatus: BackupVerificationStatus;
  filesManifestPath: string;
}

export interface RestoreJob {
  id: string;
  backupJobId: string | null;
  sourceFileName: string;
  sourceFileHash: string | null;
  sourceApplicationVersion: string | null;
  sourceMigrationVersion: string | null;
  sourceVariant: AppVariant | null;
  status: RestoreStatus;
  preRestoreBackupJobId: string | null;
  startedAt: string;
  completedAt: string | null;
  executedByUserId: string;
  errorCode: string | null;
  errorMessage: string | null;
  rollbackPerformed: boolean;
  rollbackSucceeded: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrityCheckRun {
  id: string;
  checkType: IntegrityCheckType;
  status: IntegrityStatus;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  checkedItems: number;
  problemCount: number;
  reportPath: string | null;
  createdByUserId: string | null;
  createdAt: string;
}

export interface IntegrityFinding {
  id: string;
  integrityCheckRunId: string;
  findingType: string;
  severity: IntegrityFindingSeverity;
  entityType: string | null;
  entityId: string | null;
  relativePath: string | null;
  message: string;
  detailsJson: string;
  createdAt: string;
}

export interface BackupInspection {
  valid: boolean;
  encrypted: boolean;
  manifest: BackupManifest | null;
  fileCount: number;
  totalSize: number;
  errors: string[];
}

export interface BackupProgress {
  stage: "preparing" | "copying_database" | "verifying_database" | "collecting_documents" | "hashing" | "compressing" | "encrypting" | "validating" | "completed" | "failed" | "cancelled";
  processedFiles: number;
  totalFiles: number;
  processedBytes: number;
  elapsedMs: number;
}

export interface OrganizationListItem extends Organization {
  legalEntityCount: number;
  locationCount: number;
}

export interface ActiveContext {
  organizationId: string | null;
  legalEntityId: string | null;
  appVariant: AppVariant | null;
  branding: {
    appDisplayName: string;
    logoPath: string | null;
    compactLogoPath: string | null;
    iconPath: string | null;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    themeMode: ThemeMode;
  } | null;
}

export type BrandingAssetKind = "logo" | "compactLogo" | "icon";

export type BusinessPartnerRole = "CLIENT" | "SUPPLIER" | "SELLER" | "BUYER" | "DESTINATION" | "CARRIER" | "SERVICE_PROVIDER" | "OTHER";
export type PreferredContactMethod = "PHONE" | "MOBILE" | "EMAIL" | "WHATSAPP" | "OTHER";
export type ProductCategory = "COFFEE_ARABICA" | "COFFEE_CONILON" | "COFFEE_OTHER" | "OTHER";
export type ProductUnit = "SACK" | "KG" | "TON" | "UNIT";
export type BillingPeriodicity = "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "QUARTERLY" | "CUSTOM";
export type OperationScope = "INTERNAL" | "EXTERNAL" | "ALL";
export type RateType = "PER_SACK";

export interface BusinessPartner {
  requiresContract?: boolean;
  // Data em que passou a valer "venda externa com ICMS recolhido integralmente cobra como interna" (null = desligado).
  icmsFullInternalSince?: string | null;
  id: string;
  organizationId: string;
  displayName: string;
  notes: string | null;
  roles: BusinessPartnerRole[];
  isActive: boolean;
  creditLimitCents: number | null;
  documentNumber: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  postalCode: string | null;
  addressLine: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessPartnerLegalEntity {
  id: string;
  organizationId: string;
  businessPartnerId: string | null;
  legalName: string;
  tradeName: string;
  cnpj: string | null;
  stateRegistration: string | null;
  municipalRegistration: string | null;
  email: string | null;
  phone: string | null;
  addressLine: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  isPrimary: boolean;
  isActive: boolean;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CnpjLookupResult {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  registrationStatus: string | null;
  email: string | null;
  phone: string | null;
  addressLine: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  source: "BRASIL_API" | "RECEITA_WS";
}

export interface PartnerContact {
  id: string;
  businessPartnerId: string;
  partnerLegalEntityId: string | null;
  name: string;
  department: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  preferredContactMethod: PreferredContactMethod;
  isPrimary: boolean;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  organizationId: string;
  name: string;
  code: string | null;
  category: ProductCategory;
  defaultUnit: ProductUnit;
  defaultSackWeightKg: number | null;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientBillingProfile {
  settlesPerNote?: boolean | null;
  id: string;
  organizationId: string;
  businessPartnerId: string;
  ownLegalEntityId: string | null;
  periodicity: BillingPeriodicity;
  closingWeekday: number | null;
  closingDayOfMonth: number | null;
  dueDaysAfterClosing: number;
  autoIncludeUnbilledOperations: boolean;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceRateRule {
  id: string;
  organizationId: string;
  businessPartnerId: string;
  ownLegalEntityId: string | null;
  counterpartyPartnerLegalEntityId: string | null;
  // UF de destino da venda (ex.: "ES"). Null = vale para qualquer destino.
  destinationStateUf: string | null;
  productId: string | null;
  operationScope: OperationScope;
  rateType: RateType;
  rateValueCents: number;
  financialRateValueCents: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  priority: number;
  notes: string | null;
  isActive: boolean;
  conflictWarning: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseRateRule {
  id: string;
  organizationId: string;
  businessPartnerId: string;
  ownLegalEntityId: string | null;
  counterpartyPartnerLegalEntityId: string | null;
  productId: string | null;
  operationScope: OperationScope;
  rateType: RateType;
  rateValueCents: number;
  financialRateValueCents: number | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  priority: number;
  notes: string | null;
  isActive: boolean;
  conflictWarning: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountPayableOperation {
  id: string;
  accountPayableId: string;
  operationId: string;
  ownLegalEntityIdSnapshot: string | null;
  ownLegalEntityNameSnapshot: string | null;
  supplierPartnerIdSnapshot: string | null;
  operationDateSnapshot: string;
  fiscalDocumentNumberSnapshot: string | null;
  fiscalDocumentSeriesSnapshot: string | null;
  productNameSnapshot: string | null;
  operationScopeSnapshot: Exclude<OperationScope, "ALL">;
  quantitySacksDecimalSnapshot: string;
  purchaseRateCentsSnapshot: number;
  purchaseAmountCentsSnapshot: number;
  releasedAt: string | null;
  createdAt: string;
}

export interface OperationRateHistoryEntry {
  id: string;
  operationId: string;
  previousServiceRateRuleId: string | null;
  previousRateValueCents: number | null;
  previousServiceAmountCents: number | null;
  newServiceRateRuleId: string | null;
  newRateValueCents: number | null;
  newServiceAmountCents: number | null;
  reason: string | null;
  changedAt: string;
}

export interface ResolveRateResult {
  status: "found" | "missing" | "conflict";
  // Compras (preco ao fornecedor) devolvem PurchaseRateRule; vendas, ServiceRateRule.
  rule: ServiceRateRule | PurchaseRateRule | null;
  rateValueCents: number | null;
  origin: string;
  message: string | null;
}

export type FiscalDocumentType = "MANUAL_INVOICE";
export type FiscalDocumentStatus = "DRAFT" | "PENDING" | "CONFIRMED" | "CANCELED";
export type OperationType = "PURCHASE" | "SALE";
export type ImportSource = "MANUAL" | "SPREADSHEET" | "XML";
export type FiscalDocumentDirection = "INBOUND" | "OUTBOUND" | "UNKNOWN";
export type OperationBillingStatus = "UNBILLED" | "RESERVED" | "BILLED";
export type PurchaseSettlementStatus = "UNSETTLED" | "RESERVED" | "SETTLED";

export interface FiscalDocument {
  billingObservations?: string | null;
  contractNumber?: string | null;
  freightDaeReference?: string | null;
  freightDaeAmountCents?: number;
  // DAE referente a nota fiscal (cobrado junto, como o DAE de frete).
  invoiceDaeReference?: string | null;
  invoiceDaeAmountCents?: number;
  hasFinancialService?: boolean;
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  responsiblePartnerId: string;
  partnerLegalEntityId: string | null;
  secondaryResponsiblePartnerId: string | null;
  secondaryOperationType: OperationType | null;
  documentType: FiscalDocumentType;
  accessKey: string | null;
  documentNumber: string;
  series: string | null;
  issueDate: string;
  totalAmountCents: number;
  status: FiscalDocumentStatus;
  hasPendingIssues: boolean;
  pendingNotes: string | null;
  duplicateWarning: string | null;
  notes: string | null;
  confirmedAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  source: ImportSource;
  importJobId: string | null;
  importRowId: string | null;
  xmlFilePath: string | null;
  xmlFileHash: string | null;
  protocolNumber: string | null;
  protocolDate: string | null;
  authorizationStatusCode: string | null;
  authorizationStatusMessage: string | null;
  xmlImportJobId: string | null;
  mergedFromSource: ImportSource | null;
  mergedAt: string | null;
  direction: FiscalDocumentDirection;
  fiscalSnapshotJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentItem {
  id: string;
  fiscalDocumentId: string;
  productId: string | null;
  description: string;
  quantity: string;
  unit: ProductUnit;
  unitPriceDecimal: string;
  totalAmountCents: number;
  sacksQuantity: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Operation {
  id: string;
  fiscalDocumentId: string;
  fiscalDocumentItemId: string | null;
  organizationId: string;
  ownLegalEntityId: string;
  responsiblePartnerId: string;
  productId: string | null;
  operationType: OperationType;
  operationScope: Exclude<OperationScope, "ALL">;
  operationDate: string;
  quantitySacks: string;
  grossQuantitySacks: string;
  serviceRateRuleId: string | null;
  appliedRateValueCents: number;
  serviceAmountCents: number;
  rateWasManuallyOverridden: boolean;
  manualRateValueCents: number | null;
  manualOverrideReason: string | null;
  notes: string | null;
  status: FiscalDocumentStatus;
  source: ImportSource;
  importJobId: string | null;
  importRowId: string | null;
  xmlImportJobId: string | null;
  classificationRuleId: string | null;
  billingStatus: OperationBillingStatus;
  clientChargeId: string | null;
  purchaseSettlementStatus: PurchaseSettlementStatus;
  accountPayableId: string | null;
  purchaseRateRuleId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CoffeeReturnUnit = "SACKS" | "KG";

export interface FiscalDocumentReturn {
  id: string;
  fiscalDocumentId: string;
  returnDate: string;
  inputUnit: CoffeeReturnUnit;
  inputQuantity: string;
  quantitySacks: string;
  reason: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentDetail {
  document: FiscalDocument;
  items: FiscalDocumentItem[];
  operations: Operation[];
  events?: FiscalDocumentEvent[];
  mergeHistory?: FiscalDocumentMergeHistory[];
  rateHistory?: OperationRateHistoryEntry[];
  returns: FiscalDocumentReturn[];
}

export type SpreadsheetImportType = "GENERAL_SALES" | "CLIENT_INDIVIDUAL" | "CUSTOM";
export type SpreadsheetImportStatus = "DRAFT" | "VALIDATED" | "PROCESSING" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED" | "REVERTED";
export type SpreadsheetImportRowStatus = "PENDING" | "VALID" | "WARNING" | "ERROR" | "DUPLICATE" | "IMPORTED" | "SKIPPED" | "REVERTED";

export interface SpreadsheetMappingTemplate {
  id: string;
  organizationId: string;
  name: string;
  importType: SpreadsheetImportType;
  sheetNamePattern: string | null;
  headerRow: number;
  columnMappingJson: string;
  defaultCommercialFlow: OperationType | null;
  defaultOperationScope: Operation["operationScope"] | null;
  defaultProductId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SpreadsheetImportJob {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  mappingTemplateId: string | null;
  originalFileName: string;
  storedFilePath: string | null;
  selectedSheetName: string;
  importType: SpreadsheetImportType;
  status: SpreadsheetImportStatus;
  totalRows: number;
  validRows: number;
  warningRows: number;
  errorRows: number;
  importedRows: number;
  duplicateRows: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdByUserId: string | null;
  settingsJson: string;
}

export interface SpreadsheetImportRow {
  id: string;
  importJobId: string;
  sheetName: string;
  sourceRowNumber: number;
  rawDataJson: string;
  normalizedDataJson: string | null;
  status: SpreadsheetImportRowStatus;
  fiscalDocumentId: string | null;
  operationId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  warningCodesJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerAlias {
  id: string;
  organizationId: string;
  businessPartnerId: string;
  partnerLegalEntityId: string | null;
  alias: string;
  normalizedAlias: string;
  source: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkbookInspection {
  token: string;
  fileName: string;
  sizeBytes: number;
  sheets: Array<{ name: string; rowCount: number }>;
}

export interface SheetPreview {
  headers: string[];
  rows: Array<Record<string, string>>;
  suggestedMapping: Record<string, string>;
}

export type XmlImportSourceType = "FILE" | "MULTIPLE_FILES" | "FOLDER" | "DRAG_DROP";
export type XmlImportStatus = "DRAFT" | "INSPECTING" | "VALIDATED" | "PROCESSING" | "COMPLETED" | "COMPLETED_WITH_ERRORS" | "CANCELLED" | "FAILED" | "REVERTED";
export type XmlImportFileStatus = "PENDING" | "VALID" | "WARNING" | "PENDING_REVIEW" | "DUPLICATE" | "ERROR" | "IMPORTED" | "SKIPPED" | "REVERTED";
export type XmlType = "NFE_PROC" | "NFE" | "EVENT_CANCELLATION" | "EVENT_CORRECTION_LETTER" | "EVENT_OTHER" | "UNKNOWN";
export type FiscalDocumentEventType = "CANCELLATION" | "CORRECTION_LETTER" | "OTHER";

export interface XmlFileInspection {
  token: string;
  originalFileName: string;
  fileSize: number;
  fileHash: string;
  xmlType: XmlType;
  accessKey: string | null;
  status: XmlImportFileStatus;
  warnings: string[];
  errorCode: string | null;
  errorMessage: string | null;
  extractedData: Record<string, unknown> | null;
}

export interface XmlImportJob {
  id: string;
  organizationId: string;
  status: XmlImportStatus;
  sourceType: XmlImportSourceType;
  selectedFolder: string | null;
  includeSubfolders: boolean;
  totalFiles: number;
  validFiles: number;
  warningFiles: number;
  duplicateFiles: number;
  errorFiles: number;
  importedNotes: number;
  importedEvents: number;
  createdOperations: number;
  itemsWithoutOperation: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  revertedAt: string | null;
  settingsJson: string;
}

export interface XmlImportFile {
  id: string;
  importJobId: string;
  originalFileName: string;
  storedFilePath: string | null;
  fileHash: string;
  fileSize: number;
  xmlType: XmlType;
  accessKey: string | null;
  status: XmlImportFileStatus;
  fiscalDocumentId: string | null;
  fiscalDocumentEventId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  warningCodesJson: string | null;
  extractedDataJson: string | null;
  resolutionDataJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentEvent {
  id: string;
  organizationId: string;
  fiscalDocumentId: string | null;
  accessKey: string;
  eventType: FiscalDocumentEventType;
  sequenceNumber: string;
  eventDate: string | null;
  protocolNumber: string | null;
  statusCode: string | null;
  statusMessage: string | null;
  correctionText: string | null;
  xmlFilePath: string | null;
  fileHash: string;
  createdAt: string;
}

export type WarehouseMovementType = "DEPOSIT" | "RETURN";
export type WarehouseMovementKind = "PHYSICAL" | "SYMBOLIC";
export type WarehouseMovementStatus = "ACTIVE" | "CANCELED" | "PENDING_REVIEW";

export interface WarehouseMovement {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  ownLegalEntityName: string;
  accessKey: string;
  itemNumber: string;
  documentNumber: string;
  series: string | null;
  issueDate: string;
  warehouseName: string;
  warehouseCnpj: string | null;
  productDescription: string;
  cfop: string;
  movementType: WarehouseMovementType;
  movementKind: WarehouseMovementKind;
  quantityKg: string;
  sourceUnit: string;
  sourceQuantity: string;
  referencedDocumentNumber: string | null;
  referenceText: string | null;
  status: WarehouseMovementStatus;
  notes: string | null;
  origin: "XML" | "MANUAL";
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWarehouseAdjustmentInput {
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
}

export interface WarehouseBalanceRow {
  ownLegalEntityId: string;
  ownLegalEntityName: string;
  warehouseName: string;
  warehouseCnpj: string | null;
  productDescription: string;
  quantityKg: string;
  quantitySacks: string;
}

export interface WarehouseSummary {
  totalKg: string;
  totalSacks: string;
  warehouseCount: number;
  activeMovementCount: number;
  pendingReviewCount: number;
  balances: WarehouseBalanceRow[];
}

export interface ProductAlias {
  id: string;
  organizationId: string;
  productId: string;
  issuerPartnerLegalEntityId: string | null;
  sourceProductCode: string | null;
  sourceDescription: string;
  normalizedDescription: string;
  ncm: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OperationClassificationRule {
  id: string;
  organizationId: string;
  ownLegalEntityId: string | null;
  issuerPartnerLegalEntityId: string | null;
  recipientPartnerLegalEntityId: string | null;
  destinationPartnerId: string | null;
  productId: string | null;
  clientPartnerId: string;
  commercialFlow: OperationType | null;
  operationScope: Exclude<OperationScope, "ALL">;
  priority: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalDocumentMergeHistory {
  id: string;
  organizationId: string;
  fiscalDocumentId: string;
  xmlImportJobId: string | null;
  previousSource: ImportSource | null;
  decision: string;
  differencesJson: string;
  createdAt: string;
}

export type ClientChargeStatus = "DRAFT" | "PENDING_REVIEW" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CANCELLED" | "REPLACED";
export type ChargePeriodicity = BillingPeriodicity;
export type LedgerEntryType = "SERVICE_CHARGE" | "ADVANCE_RECEIVED" | "PAYMENT_RECEIVED" | "DISCOUNT" | "CREDIT" | "SURCHARGE" | "REIMBURSEMENT" | "PREVIOUS_BALANCE" | "MANUAL_ADJUSTMENT" | "REVERSAL" | "LOAN" | "OTHER";
export type LedgerEffect = "INCREASE_RECEIVABLE" | "REDUCE_RECEIVABLE";
export type LedgerStatus = "DRAFT" | "CONFIRMED" | "CANCELLED";
export type ChargeAdjustmentType = "ADVANCE" | "CREDIT" | "DISCOUNT" | "SURCHARGE" | "REIMBURSEMENT" | "PREVIOUS_BALANCE" | "MANUAL_ADJUSTMENT" | "OTHER";
export type PaymentMethod = "PIX" | "BANK_TRANSFER" | "CASH" | "CHECK" | "OFFSET" | "OTHER";
export type PaymentStatus = "CONFIRMED" | "CANCELLED";

export interface ClientCharge {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  clientPartnerId: string;
  billingProfileId: string | null;
  chargeNumber: string | null;
  referenceCode: string | null;
  periodicity: ChargePeriodicity;
  periodStart: string;
  periodEnd: string;
  issueDate: string | null;
  dueDate: string | null;
  status: ClientChargeStatus;
  subtotalServicesCents: number;
  additionsCents: number;
  deductionsCents: number;
  finalAmountCents: number;
  paidAmountCents: number;
  openAmountCents: number;
  notes: string | null;
  internalNotes: string | null;
  pdfFilePath: string | null;
  pdfFileHash: string | null;
  excelFilePath: string | null;
  imageFilePath: string | null;
  snapshotJson: string | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  replacedByChargeId: string | null;
}

export interface ClientChargeOperation {
  billingObservationsSnapshot?: string | null;
  contractNumberSnapshot?: string | null;
  id: string;
  clientChargeId: string;
  operationId: string;
  ownLegalEntityIdSnapshot: string | null;
  ownLegalEntityNameSnapshot: string | null;
  operationDateSnapshot: string;
  fiscalDocumentNumberSnapshot: string | null;
  fiscalDocumentSeriesSnapshot: string | null;
  issuerNameSnapshot: string | null;
  destinationNameSnapshot: string | null;
  // Calculado ao ler a cobranca (nao gravado): "VILLA MG", "GRAO SP", "PRIME COFFEE".
  issuerShortLabel?: string | null;
  productNameSnapshot: string | null;
  operationScopeSnapshot: Exclude<OperationScope, "ALL">;
  quantitySacksDecimalSnapshot: string;
  serviceRateCentsSnapshot: number;
  serviceAmountCentsSnapshot: number;
  releasedAt: string | null;
  createdAt: string;
}

export interface ClientChargeAdjustment {
  id: string;
  clientChargeId: string;
  ledgerEntryId: string | null;
  sourceFiscalDocumentId?: string | null;
  ledgerEntryDate: string | null;
  adjustmentType: ChargeAdjustmentType;
  effect: LedgerEffect;
  description: string;
  reason: string | null;
  amountCents: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientLedgerEntry {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  clientPartnerId: string;
  clientChargeId: string | null;
  entryType: LedgerEntryType;
  effect: LedgerEffect;
  amountCents: number;
  entryDate: string;
  description: string;
  referenceNumber: string | null;
  notes: string | null;
  attachmentPath: string | null;
  status: LedgerStatus;
  availableAmountCents: number | null;
  // So' preenchidos em lancamentos LOAN -- quando cobrar o emprestimo e quando
  // (se) ja foi cobrado. `collectedAt` nulo com `collectionDueDate` vencida e'
  // o que dispara o alerta de dashboard (ver DashboardLoanDueAlert).
  collectionDueDate: string | null;
  collectedAt: string | null;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface ClientCreditAllocation {
  id: string;
  ledgerEntryId: string;
  clientChargeId: string;
  amountCents: number;
  allocatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface ClientPayment {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  clientPartnerId: string;
  paymentDate: string;
  amountCents: number;
  paymentMethod: PaymentMethod;
  bankAccountDescription: string | null;
  transactionReference: string | null;
  notes: string | null;
  attachmentPath: string | null;
  receiptPdfFilePath: string | null;
  receiptImageFilePath: string | null;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface ClientPaymentAllocation {
  id: string;
  clientPaymentId: string;
  clientChargeId: string;
  amountCents: number;
  allocatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  // Data do recebimento (client_payments.payment_date), quando carregada com a cobranca.
  paymentDate?: string | null;
}

export interface DocumentSequence {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  documentType: "CLIENT_CHARGE" | "DEAL_CONFIRMATION";
  year: number | null;
  prefix: string | null;
  currentNumber: number;
  padding: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationSequenceStatus {
  ownLegalEntityId: string;
  tradeName: string;
  prefix: string;
  year: number;
  currentNumber: number;
  nextNumber: string;
}

export interface ChargeDocumentVersion {
  id: string;
  clientChargeId: string;
  version: number;
  pdfFilePath: string | null;
  pdfFileHash: string | null;
  excelFilePath: string | null;
  excelFileHash: string | null;
  imageFilePath: string | null;
  imageFileHash: string | null;
  pdfStorageObjectPath: string | null;
  excelStorageObjectPath: string | null;
  createdAt: string;
}

export interface ChargeCteSheetInfo {
  sourceChargeId: string;
  receivableChargeId: string | null;
  receivableStatus: ClientChargeStatus | null;
  receivableOpenAmountCents: number | null;
  sacks: string;
  unitValueCents: number;
  amountCents: number;
}

export interface ClientChargeDetail {
  canceledInvoices?: Array<{ documentId: string; documentNumber: string; amountCents: number }>;
  charge: ClientCharge;
  operations: ClientChargeOperation[];
  adjustments: ClientChargeAdjustment[];
  creditAllocations: ClientCreditAllocation[];
  payments: ClientPaymentAllocation[];
  documents: ChargeDocumentVersion[];
  /** Planilha PHT (CT-e) ligada a esta cobranca: a de origem (ABC) ou a cobranca PHT gerada dela. */
  cteSheet?: ChargeCteSheetInfo | null;
}

export interface BillingSummary {
  issuedCents: number;
  /** Valores pagos nas cobrancas referentes ao periodo selecionado. */
  receivedCents: number;
  /** Servicos das notas do periodo que pertencem a cobrancas integralmente pagas. */
  receivedForOperationsPeriodCents: number;
  /** Pagamentos efetivamente recebidos dentro das datas selecionadas. */
  cashReceivedCents: number;
  openCents: number;
  overdueCents: number;
  availableCreditsCents: number;
  unbilledOperations: number;
  unbilledSacks: string;
  billedSacks: string;
}

export interface PartnerRateSummaryRow {
  partnerId: string;
  partnerDisplayName: string;
  internalSacks: string;
  externalSacks: string;
  internalAmountCents: number;
  externalAmountCents: number;
  totalAmountCents: number;
  operationCount: number;
}

export type ExpenseNature = "FIXED" | "VARIABLE" | "TAX" | "PERSONNEL" | "FINANCIAL" | "INVESTMENT" | "OTHER";
export type FinancialAccountType = "BANK_ACCOUNT" | "CASH" | "DIGITAL_WALLET" | "OTHER";
export type AccountPayableSource = "MANUAL" | "RECURRING" | "INSTALLMENT" | "IMPORT";
export type PayableAmountStatus = "PENDING" | "ESTIMATED" | "CONFIRMED";
export type AccountPayableStatus = "DRAFT" | "SCHEDULED" | "OPEN" | "PARTIALLY_PAID" | "PAID" | "OVERDUE" | "CONTESTED" | "CANCELLED";
export type RecurringAmountMode = "FIXED" | "VARIABLE";
export type PayableFrequency = "MONTHLY" | "BIMONTHLY" | "QUARTERLY" | "SEMIANNUAL" | "ANNUAL" | "CUSTOM";
export type InstallmentIntervalType = "MONTHLY" | "DAYS_30" | "CUSTOM";
export type PayablePaymentMethod = "PIX" | "BANK_TRANSFER" | "BOLETO" | "CASH" | "CHECK" | "CARD" | "DIRECT_DEBIT" | "OFFSET" | "OTHER";
export type PayablePaymentStatus = "CONFIRMED" | "CANCELLED";
export type PayableAttachmentType = "INVOICE" | "BILL" | "CONTRACT" | "RECEIPT" | "SUPPORTING_DOCUMENT" | "OTHER";
export type FinancialReportType = "ACCOUNTS_PAYABLE" | "OVERDUE_PAYABLES" | "PAYMENTS" | "BY_LEGAL_ENTITY" | "BY_LOCATION" | "BY_COST_CENTER" | "BY_CATEGORY" | "BY_SUPPLIER" | "FIXED_VARIABLE" | "RECURRING" | "INSTALLMENTS" | "PROJECTED_CASH_FLOW";
export type FinancialReportFormat = "PDF" | "EXCEL";

export interface ExpenseCategory {
  id: string;
  organizationId: string;
  parentCategoryId: string | null;
  name: string;
  code: string | null;
  expenseNature: ExpenseNature;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CostCenter {
  id: string;
  organizationId: string;
  ownLegalEntityId: string | null;
  locationId: string | null;
  parentCostCenterId: string | null;
  name: string;
  code: string | null;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialAccount {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  name: string;
  accountType: FinancialAccountType;
  bankName: string | null;
  branch: string | null;
  accountIdentifierMasked: string | null;
  pixKeyDescription: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AccountPayable {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  isPersonal: boolean;
  supplierPartnerId: string | null;
  supplierLegalEntityId: string | null;
  payeeNameSnapshot: string;
  payeeTaxIdSnapshot: string | null;
  categoryId: string;
  defaultCostCenterId: string | null;
  defaultLocationId: string | null;
  recurringTemplateId: string | null;
  installmentGroupId: string | null;
  installmentNumber: number | null;
  installmentCount: number | null;
  source: AccountPayableSource;
  description: string;
  documentType: string | null;
  documentNumber: string | null;
  competenceDate: string;
  issueDate: string | null;
  dueDate: string;
  originalAmountCents: number | null;
  discountCents: number;
  interestCents: number;
  penaltyCents: number;
  otherAdditionsCents: number;
  finalAmountCents: number | null;
  paidAmountCents: number;
  openAmountCents: number | null;
  amountStatus: PayableAmountStatus;
  plannedPaymentMethod: PayablePaymentMethod | null;
  pixKey: string | null;
  status: AccountPayableStatus;
  notes: string | null;
  internalNotes: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  contestedAt: string | null;
  contestReason: string | null;
}

export interface AccountPayableAllocation {
  id: string;
  accountPayableId: string;
  costCenterId: string | null;
  locationId: string | null;
  allocationAmountCents: number;
  allocationBasisPoints: number | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayableRecurringTemplate {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  supplierPartnerId: string | null;
  supplierLegalEntityId: string | null;
  payeeNameSnapshot: string;
  categoryId: string;
  defaultCostCenterId: string | null;
  defaultLocationId: string | null;
  description: string;
  amountMode: RecurringAmountMode;
  fixedAmountCents: number | null;
  estimatedAmountCents: number | null;
  frequency: PayableFrequency;
  dueDay: number;
  generationLeadDays: number;
  startDate: string;
  endDate: string | null;
  autoGenerateOnOpen: boolean;
  lastGeneratedCompetence: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PayableInstallmentGroup {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  supplierPartnerId: string | null;
  description: string;
  totalAmountCents: number;
  installmentCount: number;
  firstDueDate: string;
  intervalType: InstallmentIntervalType;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface PayablePayment {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  financialAccountId: string | null;
  paymentDate: string;
  amountCents: number;
  paymentMethod: PayablePaymentMethod;
  transactionReference: string | null;
  payeeNameSnapshot: string;
  notes: string | null;
  attachmentPath: string | null;
  attachmentHash: string | null;
  status: PayablePaymentStatus;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface PayablePaymentAllocation {
  id: string;
  payablePaymentId: string;
  accountPayableId: string;
  amountCents: number;
  allocatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface PayableStatusHistory {
  id: string;
  accountPayableId: string;
  previousStatus: AccountPayableStatus | null;
  newStatus: AccountPayableStatus;
  reason: string | null;
  changedByUserId: string | null;
  changedAt: string;
}

export interface PayableDocumentAttachment {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  accountPayableId: string | null;
  payablePaymentId: string | null;
  attachmentKind: "PAYABLE_DOCUMENT" | "PAYMENT_PROOF" | "OTHER";
  attachmentType: PayableAttachmentType;
  originalFileName: string;
  storedFilePath: string;
  fileHash: string;
  mimeType: string;
  fileExtension: string;
  fileSize: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  removedAt: string | null;
  removalReason: string | null;
}

export interface AccountPayableDetail {
  payable: AccountPayable;
  allocations: AccountPayableAllocation[];
  payments: PayablePaymentAllocation[];
  attachments: PayableDocumentAttachment[];
  history: PayableStatusHistory[];
}

export interface FinancialSummary {
  payableThisMonthCents: number;
  paidThisMonthCents: number;
  openCents: number;
  overdueCents: number;
  dueNext7DaysCents: number;
  fixedExpensesCents: number;
  variableExpensesCents: number;
  byCategory: Array<{ categoryId: string | null; label: string; amountCents: number }>;
  byLocation: Array<{ locationId: string | null; label: string; amountCents: number }>;
  byLegalEntity: Array<{ ownLegalEntityId: string; label: string; amountCents: number }>;
  projectedResultCents: number;
  receivableOpenCents: number;
  payableOpenCents: number;
}

export interface FinancialReportFilters {
  organizationId: string;
  ownLegalEntityId: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  categoryId: string | null;
  locationId: string | null;
  costCenterId: string | null;
  supplierPartnerId: string | null;
  status: string | null;
}

export interface FinancialReportPreview {
  reportType: FinancialReportType;
  filters: FinancialReportFilters;
  recordCount: number;
  totalFinalCents: number;
  totalPaidCents: number;
  totalOpenCents: number;
  totalOverdueCents: number;
}

export interface FinancialReportGeneration {
  id: string;
  organizationId: string;
  ownLegalEntityId: string | null;
  reportType: FinancialReportType;
  format: FinancialReportFormat;
  filtersJson: string;
  fileName: string;
  storedFilePath: string;
  fileHash: string;
  createdAt: string;
}

export type DealConfirmationStatus = "DRAFT" | "PENDING_REVIEW" | "ISSUED" | "SENT_FOR_SIGNATURE" | "SIGNED" | "CANCELLED" | "REPLACED";
export type DealSignatureStatus = "NOT_APPLICABLE" | "NOT_SENT" | "WAITING_SIGNATURE" | "PARTIALLY_SIGNED" | "SIGNED" | "REJECTED";
export type DealPartyRole = "ISSUER" | "BROKER" | "SELLER" | "BUYER" | "DELIVERY_RECIPIENT" | "PICKUP_LOCATION" | "OTHER";
export type DealSignerRole = "ISSUER" | "BROKER" | "SELLER" | "BUYER" | "WITNESS" | "OTHER";
export type DealSignerStatus = "PENDING" | "SIGNED_EXTERNALLY" | "REJECTED" | "NOT_REQUIRED";
export type DealTemplateLayoutMode = "STANDARD" | "COMPACT" | "DETAILED";
export type DealClauseCategory = "PAYMENT" | "DELIVERY" | "QUALITY" | "RESPONSIBILITY" | "CANCELLATION" | "GENERAL" | "OTHER";
export type DealDocumentType = "GENERATED_DRAFT" | "ISSUED_ORIGINAL" | "SIGNED_EXTERNAL" | "SUPPORTING_DOCUMENT" | "CANCELLED_COPY" | "REPLACEMENT_COPY";
export type ConfirmationReportType = "CONFIRMATIONS_PERIOD" | "BY_SELLER" | "BY_BUYER" | "BY_PRODUCT" | "BY_STATUS" | "BY_SIGNATURE" | "WITHOUT_FISCAL_DOCUMENT" | "WITHOUT_OPERATION";
export type ConfirmationReportFormat = "PDF" | "EXCEL";

export interface DealPartySnapshot {
  name: string;
  legalName: string | null;
  taxId: string | null;
  stateRegistration: string | null;
  addressLine: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  representativeName: string | null;
  role: DealPartyRole;
}

export interface DealConfirmation {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  templateId: string | null;
  confirmationNumber: string | null;
  temporaryReference: string;
  confirmationDate: string;
  negotiationDate: string | null;
  status: DealConfirmationStatus;
  signatureStatus: DealSignatureStatus;
  currencyCode: string;
  totalQuantitySacksDecimal: string;
  totalCommercialAmountCents: number;
  deliveryLocationSnapshot: string | null;
  deliveryStartDate: string | null;
  deliveryEndDate: string | null;
  paymentTermsSnapshot: string | null;
  qualityTermsSnapshot: string | null;
  generalTermsSnapshot: string | null;
  publicNotes: string | null;
  internalNotes: string | null;
  brokeragePercentageBasisPoints: number | null;
  bankName: string | null;
  bankCode: string | null;
  bankAgency: string | null;
  bankAccount: string | null;
  bankAccountType: string | null;
  bankHolderName: string | null;
  bankHolderDocument: string | null;
  pixKey: string | null;
  pixKeyType: string | null;
  templateSnapshotJson: string | null;
  pendingIssuesJson: string;
  issuedDocumentVersionId: string | null;
  signedDocumentVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  sentForSignatureAt: string | null;
  signedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  replacedByConfirmationId: string | null;
  /** Derived for list views: the seller or buyer that is not the operated company. */
  counterpartyName: string | null;
  counterpartyRole: "SELLER" | "BUYER" | null;
}

export interface DealConfirmationParty {
  id: string;
  dealConfirmationId: string;
  partyRole: DealPartyRole;
  businessPartnerId: string | null;
  partnerLegalEntityId: string | null;
  ownLegalEntityId: string | null;
  manualName: string | null;
  snapshotJson: string;
  representativeName: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationItem {
  id: string;
  dealConfirmationId: string;
  sortOrder: number;
  productId: string | null;
  productNameSnapshot: string;
  productDescriptionSnapshot: string | null;
  cropSnapshot: string | null;
  qualitySnapshot: string | null;
  packagingSnapshot: string | null;
  originSnapshot: string | null;
  destinationSnapshot: string | null;
  quantitySacksDecimal: string;
  sackWeightKgDecimal: string;
  totalWeightKgDecimal: string | null;
  unitPriceDecimal: string;
  calculatedTotalAmountCents: number;
  totalAmountCents: number;
  totalWasManuallyOverridden: boolean;
  totalOverrideReason: string | null;
  deliveryStartDate: string | null;
  deliveryEndDate: string | null;
  deliveryLocationSnapshot: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationTemplate {
  id: string;
  organizationId: string;
  ownLegalEntityId: string | null;
  name: string;
  description: string | null;
  version: number;
  title: string;
  subtitle: string | null;
  layoutMode: DealTemplateLayoutMode;
  defaultPaymentTerms: string | null;
  defaultDeliveryTerms: string | null;
  defaultQualityTerms: string | null;
  defaultGeneralTerms: string | null;
  showBroker: boolean;
  showCommercialValues: boolean;
  showItemOrigins: boolean;
  showSignatureBlocks: boolean;
  signatureBlockCount: number;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationClause {
  id: string;
  dealConfirmationId: string;
  clauseNumber: string | null;
  title: string | null;
  clauseText: string;
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealClauseTemplate {
  id: string;
  organizationId: string;
  name: string;
  title: string | null;
  clauseText: string;
  category: DealClauseCategory;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealPaymentTerm {
  id: string;
  dealConfirmationId: string;
  sortOrder: number;
  description: string;
  percentageBasisPoints: number | null;
  amountCents: number | null;
  dueDate: string | null;
  daysAfterEvent: number | null;
  eventReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationSigner {
  id: string;
  dealConfirmationId: string;
  partyRole: DealSignerRole;
  name: string;
  documentNumber: string | null;
  positionTitle: string | null;
  email: string | null;
  phone: string | null;
  signatureOrder: number;
  signatureStatus: DealSignerStatus;
  signedAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DealConfirmationDocumentVersion {
  id: string;
  dealConfirmationId: string;
  versionNumber: number;
  documentType: DealDocumentType;
  originalFileName: string;
  storedFilePath: string;
  mimeType: string;
  fileSize: number;
  fileHash: string;
  generatedBySystem: boolean;
  isCurrent: boolean;
  notes: string | null;
  storageObjectPath: string | null;
  createdAt: string;
}

export interface DealConfirmationStatusHistory {
  id: string;
  dealConfirmationId: string;
  previousStatus: DealConfirmationStatus | null;
  newStatus: DealConfirmationStatus;
  reason: string | null;
  changedByUserId: string | null;
  changedAt: string;
}

export interface DealConfirmationDetail {
  confirmation: DealConfirmation;
  parties: DealConfirmationParty[];
  items: DealConfirmationItem[];
  operations: Operation[];
  fiscalDocuments: FiscalDocument[];
  clauses: DealConfirmationClause[];
  paymentTerms: DealPaymentTerm[];
  signers: DealConfirmationSigner[];
  documents: DealConfirmationDocumentVersion[];
  history: DealConfirmationStatusHistory[];
  /** Status da confirmacao substituta, quando esta foi substituida. */
  replacementStatus: DealConfirmationStatus | null;
  pendingIssues: Array<{ code: string; severity: "critical" | "warning"; message: string }>;
}

export interface DealConfirmationSummary {
  confirmations: number;
  totalSacksDecimal: string;
  totalCommercialAmountCents: number;
  drafts: number;
  pendingReview: number;
  issued: number;
  waitingSignature: number;
  signed: number;
  cancelled: number;
  withoutFiscalDocument: number;
  withoutOperation: number;
}

export interface DashboardOverdueChargeAlert {
  chargeId: string;
  chargeNumber: string | null;
  partnerId: string;
  partnerName: string;
  dueDate: string;
  daysOverdue: number;
  openAmountCents: number;
}

export interface DashboardWaitingSignatureAlert {
  confirmationId: string;
  confirmationNumber: string;
  buyerName: string;
  daysWaiting: number;
}

export interface DashboardCreditLimitAlert {
  partnerId: string;
  partnerName: string;
  creditLimitCents: number;
  outstandingCents: number;
  percentUsed: number;
}

export interface DashboardLoanDueAlert {
  ledgerEntryId: string;
  partnerId: string;
  partnerName: string;
  amountCents: number;
  collectionDueDate: string;
  daysOverdue: number;
}

export interface DashboardPayableDueAlert {
  payableId: string;
  description: string;
  payeeName: string;
  ownLegalEntityName: string;
  dueDate: string;
  openAmountCents: number;
  daysUntilDue: number;
}

export interface DashboardPreviousPeriodUnbilledAlert {
  organizationId: string;
  ownLegalEntityId: string;
  ownLegalEntityName: string;
  partnerId: string;
  partnerName: string;
  periodStart: string;
  periodEnd: string;
  operationIds: string[];
  operationCount: number;
  documentCount: number;
  documentNumbers: string[];
  serviceAmountCents: number;
  freightDaeAmountCents: number;
  totalAmountCents: number;
}

export interface DashboardAlerts {
  previousPeriodUnbilled: DashboardPreviousPeriodUnbilledAlert[];
  payablesDueSoon: DashboardPayableDueAlert[];
  overdueCharges: DashboardOverdueChargeAlert[];
  waitingSignatureConfirmations: DashboardWaitingSignatureAlert[];
  partnersNearCreditLimit: DashboardCreditLimitAlert[];
  loansDueForCollection: DashboardLoanDueAlert[];
}

export interface ConfirmationReportFilters {
  organizationId: string;
  ownLegalEntityId: string | null;
  dateStart: string | null;
  dateEnd: string | null;
  sellerPartnerId: string | null;
  buyerPartnerId: string | null;
  productId: string | null;
  status: string | null;
  signatureStatus: string | null;
}

export interface ConfirmationReportGeneration {
  fileName: string;
  storedFilePath: string;
  fileHash: string;
  format: ConfirmationReportFormat;
}

export interface Diagnostics {
  appVersion: string;
  productName?: string;
  executableName?: string;
  appId?: string;
  buildVariant?: AppVariant;
  architecture?: string;
  electronVersion?: string;
  signatureStatus?: "SIGNED" | "UNSIGNED" | "UNKNOWN";
  databasePath: string;
  documentsPath: string;
  activeVariant: AppVariant | null;
  activeOrganization: string | null;
  activeLegalEntity: string | null;
  currentMigration: string;
  databaseStatus: "ok" | "error";
  centralSyncStatus?: "ONLINE" | "OFFLINE" | "ERROR";
  centralSyncRevision?: number;
  centralSyncLastSuccessAt?: string | null;
  centralSyncError?: string | null;
}

export type TransferReconciliationStatus = "DRAFT" | "COMPLETED" | "CANCELLED";
export type TransferReconciliationCounterpartyRole = "CLIENT" | "SUPPLIER";
export type TransferReconciliationSourceMode = "INVOICES" | "MANUAL";

export interface TransferReconciliation {
  id: string;
  organizationId: string;
  clientPartnerId: string;
  clientName: string;
  counterpartyRole: TransferReconciliationCounterpartyRole;
  sourceMode: TransferReconciliationSourceMode;
  manualSourceCents: number | null;
  referenceDate: string;
  title: string | null;
  notes: string | null;
  status: TransferReconciliationStatus;
  totalSourceCents: number;
  totalPaymentsCents: number;
  balanceCents: number;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Empresas das notas do repasse (so na lista): a nossa (ex.: Villa Coffee
  // Minas Gerais) e a do cliente/fornecedor na nota (destinatario na venda,
  // emitente na compra).
  ownCompanyNames?: string[];
  partyCompanyNames?: string[];
}

export interface TransferReconciliationInvoice {
  id: string;
  reconciliationId: string;
  fiscalDocumentId: string;
  documentNumber: string;
  issueDate: string;
  issuerName: string | null;
  recipientName: string | null;
  invoiceTotalCents: number;
  sourceAmountCents: number;
  // Situacao atual da nota: CANCELED quando foi cancelada depois de entrar no
  // repasse (a tela avisa e deixa tirar); null quando a nota nao existe mais.
  fiscalStatus?: string | null;
}

export interface TransferReconciliationPayment {
  id: string;
  reconciliationId: string;
  beneficiaryName: string;
  beneficiaryDocument: string | null;
  description: string | null;
  paymentDate: string | null;
  amountCents: number;
  notes: string | null;
  sortOrder: number;
}

export interface TransferReconciliationDetail {
  reconciliation: TransferReconciliation;
  invoices: TransferReconciliationInvoice[];
  payments: TransferReconciliationPayment[];
}

// Recibo de pagamento de nota(s) (modelo "Recibo de Pagamento DLG 652").
// SELLER: a empresa em operacao vendeu (nota emitida por ela) e recebeu o pagamento.
// BUYER: a empresa em operacao comprou (nota emitida para ela) e pagou.
export type InvoiceReceiptMode = "SELLER" | "BUYER";

export interface InvoiceReceiptInvoice {
  fiscalDocumentId: string;
  documentNumber: string;
  issueDate: string;
  totalAmountCents: number;
  sacks: string;
  counterpartyName: string | null;
  counterpartyDocument: string | null;
}

export interface InvoiceReceiptParty {
  name: string;
  document: string | null;
  stateRegistration: string | null;
  street: string | null;
  number: string | null;
  district: string | null;
  cep: string | null;
  city: string | null;
  state: string | null;
  isOwn: boolean;
}

export interface InvoiceReceiptDraft {
  documentNumbers: string[];
  sacks: string;
  goodsDescription: string;
  amountCents: number;
  seller: InvoiceReceiptParty;
  buyer: InvoiceReceiptParty;
  /** Avisos que impedem gerar (ex.: notas de compradores diferentes). */
  problems: string[];
}

export interface TransferReconciliationAvailableInvoice {
  fiscalDocumentId: string;
  organizationId: string;
  organizationName: string;
  // Empresa/CNPJ propria da nota (quem faturou na venda, quem recebeu na compra).
  ownLegalEntityId?: string;
  documentNumber: string;
  issueDate: string;
  issuerName: string | null;
  recipientName: string | null;
  invoiceTotalCents: number;
  previouslyUsedCents: number;
  availableCents: number;
  // Nota com o CNPJ deste cliente/fornecedor, mas lancada em outro (ex.: THADEU NOTAS).
  launchedUnderName?: string | null;
  // CNPJ/CPF do destinatario (venda) ou emitente (compra) da nota, para filtrar por empresa.
  partyDocument?: string | null;
  // Outros repasses nao cancelados que ja usam esta nota.
  usedIn?: TransferReconciliationInvoiceUsage[];
}

export interface TransferReconciliationInvoiceUsage {
  reconciliationId: string;
  title: string | null;
  clientName: string | null;
  counterpartyRole: "CLIENT" | "SUPPLIER";
  status: "DRAFT" | "COMPLETED" | "CANCELLED";
  referenceDate: string | null;
  createdAt: string;
  sourceAmountCents: number;
  // Valor das notas do repasse (o mesmo do card da lista), para diferenciar repasses do mesmo dia.
  totalSourceCents?: number;
}

export interface TransferReconciliationClientBalance {
  clientPartnerId: string;
  clientName: string;
  creditCents: number;
  debitCents: number;
  netBalanceCents: number;
  openReconciliations: number;
}

// Contrato recebido de outra empresa (guardado e assinado pelo site).
export interface ReceivedContract {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  ownEntityLabel: string;
  counterpartyName: string;
  contractNumber: string | null;
  title: string | null;
  contractDate: string;
  notes: string | null;
  status: "RECEIVED" | "SIGNED";
  originalFileName: string;
  originalFileSize: number;
  previousSignatures: number;
  signedAt: string | null;
  signedBy: string | null;
  certificateSubject: string | null;
  fiscalDocumentCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceivedContractDetail {
  contract: ReceivedContract;
  fiscalDocuments: Array<{ id: string; documentNumber: string; issueDate: string; counterpartyName: string | null; totalAmountCents: number }>;
}

// Nota da busca da Vulpe marcada "Nao cadastrar esta nota nem mostrar novamente".
export interface SkippedXmlNote {
  accessKey: string;
  originalFileName: string;
  issueDate: string | null;
  skippedAt: string;
  extractedData: Record<string, unknown> | null;
}

// Tela "Notas de entrada": notas que um fornecedor emitiu num periodo, para a
// Villa/Grao ou para outras empresas.
export interface CompanyPeriodNoteRow {
  documentId: string;
  organizationId: string;
  documentNumber: string;
  series: string | null;
  issueDate: string;
  // Quando a nota entrou no sistema (ISO em UTC).
  importedAt: string | null;
  status: FiscalDocumentStatus;
  issuerName: string | null;
  recipientName: string | null;
  // Nome curto para a tabela: VILLA MG, GRAO SP, PRIME COFFEE.
  issuerLabel: string | null;
  recipientLabel: string | null;
  // Unidade do fornecedor que emitiu (PRIME COFFEE MG x SP): CNPJ e UF.
  issuerCnpj: string | null;
  issuerState: string | null;
  toOwnCompany: boolean;
  ownEntityLabel: string;
  operationLabel: "Venda" | "Compra" | "Triangulada";
  scopeLabel: "Interno" | "Externo" | "Interno/Externo";
  responsiblePartnerName: string | null;
  productNames: string[];
  sacksDecimal: string;
  totalAmountCents: number;
  serviceAmountCents: number;
  billingLabel: string;
}

export interface CompanyPeriodNotesResult {
  rows: CompanyPeriodNoteRow[];
  matchedNames: string[];
  // Cada CNPJ emitente encontrado (ex.: PRIME COFFEE MG e PRIME COFFEE SP).
  issuers: Array<{ cnpj: string; label: string; name: string | null; documents: number }>;
  totals: CompanyPeriodNotesTotal & { toOwn: CompanyPeriodNotesTotal; toOthers: CompanyPeriodNotesTotal };
}

export interface CompanyPeriodNotesTotal { documents: number; sacksDecimal: string; totalAmountCents: number }

// ---------- Consulta de NF-e ----------
export type FiscalDocumentAttachmentKind = "PAYMENT_PROOF" | "DEAL_CONFIRMATION" | "NFE_PDF" | "MDFE_XML" | "MDFE_PDF" | "OTHER";

export interface FiscalDocumentAttachment {
  id: string;
  fiscalDocumentId: string;
  kind: FiscalDocumentAttachmentKind;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
  notes: string | null;
  createdByUsername: string | null;
  createdAt: string;
}

export interface NfeConsultRow {
  id: string;
  organizationId: string;
  documentNumber: string;
  series: string | null;
  issueDate: string;
  importedAt: string | null;
  status: FiscalDocumentStatus;
  direction: string | null;
  accessKey: string | null;
  totalAmountCents: number;
  ownEntityLabel: string;
  issuerName: string | null;
  issuerCnpj: string | null;
  recipientName: string | null;
  recipientCnpj: string | null;
  clientName: string | null;
  hasXml: boolean;
  attachmentCount: number;
  dealConfirmationCount: number;
}

export interface NfeConsultSearchResult {
  rows: NfeConsultRow[];
  total: number;
  limited: boolean;
}

export interface NfeDossierDealDocument {
  id: string;
  documentType: string;
  originalFileName: string;
  isCurrent: boolean;
  createdAt: string;
}

export interface NfeDossierDeal {
  id: string;
  confirmationNumber: string | null;
  confirmationDate: string;
  status: string;
  documents: NfeDossierDealDocument[];
}

export type CollectorDocumentKind = "NFE_PDF" | "NFE_EVENT_PDF" | "MDFE_XML" | "MDFE_PDF" | "MDFE_EVENT_XML" | "MDFE_EVENT_PDF";

/** Documento que o coletor enviou ao servidor (PDF da nota, MDF-e e eventos). */
export interface CollectorDocumentInfo {
  id: string;
  kind: CollectorDocumentKind;
  accessKey: string;
  eventType: string | null;
  documentNumber: string | null;
  issuedAt: string | null;
  originalFileName: string;
  fileSize: number;
  receivedAt: string;
}

export interface CollectorDocumentsProvider {
  list(nfeAccessKey: string): Promise<CollectorDocumentInfo[]>;
  read(id: string): Promise<{ name: string; content: Uint8Array; nfeKeys: string[] } | null>;
}

export interface NfeDossierMdfe {
  accessKey: string;
  number: string | null;
  issuedAt: string | null;
  status: "AUTHORIZED" | "CANCELED" | "CLOSED";
  files: CollectorDocumentInfo[];
}

export interface NfeDossier {
  row: NfeConsultRow;
  xmlAvailable: boolean;
  cancellationXmlAvailable: boolean;
  deals: NfeDossierDeal[];
  attachments: FiscalDocumentAttachment[];
  /** PDF original da nota enviado pelo coletor (Vulpe). */
  collectorPdf: CollectorDocumentInfo | null;
  /** PDFs dos eventos da nota (cancelamento, carta de correcao). */
  eventPdfs: CollectorDocumentInfo[];
  mdfes: NfeDossierMdfe[];
}

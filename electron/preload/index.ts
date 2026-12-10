import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from "electron";
import type {
  ActiveContext,
  AppPermission,
  AppRole,
  AppUser,
  AuditEvent,
  AuditIntegrityResult,
  BackupInspection,
  BackupJob,
  BackupSettings,
  BackupType,
  AuthSession,
  BootstrapData,
  BrandingAssetKind,
  BusinessPartner,
  BusinessPartnerLegalEntity,
  BusinessPartnerRole,
  ClientBillingProfile,
  CnpjLookupResult,
  DealConfirmationSequenceStatus,
  Diagnostics,
  InstallationProfile,
  LegalEntity,
  Location,
  PartnerContact,
  Product,
  ResolveRateResult,
  ServiceRateRule,
  PurchaseRateRule,
  FiscalDocument,
  FiscalDocumentDetail,
  FiscalDocumentItem,
  Operation,
  WorkbookInspection,
  SheetPreview,
  SpreadsheetMappingTemplate,
  SpreadsheetImportJob,
  SpreadsheetImportRow,
  PartnerAlias,
  XmlFileInspection,
  XmlImportJob,
  XmlImportFile,
  FiscalDocumentEvent,
  WarehouseMovement,
  WarehouseSummary,
  CreateWarehouseAdjustmentInput,
  ProductAlias,
  OperationClassificationRule,
  FiscalDocumentMergeHistory,
  ClientCharge,
  ClientChargeDetail,
  ClientLedgerEntry,
  ClientPayment,
  BillingSummary,
  DashboardAlerts,
  TransferReconciliation,
  TransferReconciliationDetail,
  TransferReconciliationAvailableInvoice,
  TransferReconciliationClientBalance,
  PartnerRateSummaryRow,
  ExpenseCategory,
  CostCenter,
  FinancialAccount,
  AccountPayable,
  AccountPayableDetail,
  AccountPayableOperation,
  PayableRecurringTemplate,
  PayableInstallmentGroup,
  PayablePayment,
  PayableDocumentAttachment,
  FinancialReportGeneration,
  FinancialReportPreview,
  FinancialSummary,
  ConfirmationReportGeneration,
  DealClauseTemplate,
  DealConfirmation,
  DealConfirmationClause,
  DealConfirmationDetail,
  DealConfirmationDocumentVersion,
  DealConfirmationItem,
  DealConfirmationParty,
  DealConfirmationSigner,
  DealConfirmationSummary,
  DealConfirmationTemplate,
  DealPaymentTerm,
  Organization,
  OrganizationListItem, FiscalDocumentAttachment, FiscalDocumentAttachmentKind, NfeConsultSearchResult, NfeDossier } from "../../src/shared/types/domain.js";
import type { UpdateStatus } from "../../src/shared/types/updater.js";
import type { PeriodComparisonInput, PeriodComparisonReport } from "../../src/shared/utils/periodComparison.js";
import type { saveInstallationProfileSchema } from "../../src/shared/schemas/domainSchemas.js";
import type { z } from "zod";

const IPC_CHANNELS = {
  authNeedsBootstrap: "auth:needsBootstrap",
  authCentralConnectionStatus: "auth:centralConnectionStatus",
  authBootstrapAdmin: "auth:bootstrapAdmin",
  authLogin: "auth:login",
  authCurrentSession: "auth:currentSession",
  authLock: "auth:lock",
  authUnlock: "auth:unlock",
  authLogout: "auth:logout",
  authChangePassword: "auth:changePassword",
  listUsers: "users:list",
  createUser: "users:create",
  updateUser: "users:update",
  deleteUser: "users:delete",
  listRoles: "roles:list",
  listPermissions: "roles:listPermissions",
  assignUserRole: "roles:assignUserRole",
  listAuditEvents: "audit:list",
  verifyAuditChain: "audit:verifyChain",
  listBackups: "backups:list",
  getBackup: "backups:get",
  estimateBackup: "backups:estimate",
  selectBackupDestination: "backups:selectDestination",
  createBackup: "backups:create",
  cancelBackup: "backups:cancel",
  verifyBackup: "backups:verify",
  protectBackup: "backups:protect",
  unprotectBackup: "backups:unprotect",
  deleteBackup: "backups:delete",
  openBackupLocation: "backups:openLocation",
  getBackupSettings: "backups:getSettings",
  updateBackupSettings: "backups:updateSettings",
  runPendingBackup: "backups:runPending",
  selectRestoreFile: "restore:selectFile",
  inspectRestoreBackup: "restore:inspect",
  validateRestoreBackup: "restore:validate",
  executeRestore: "restore:execute",
  getRestoreStatus: "restore:status",
  cancelRestore: "restore:cancel",
  getIntegritySummary: "integrity:summary",
  runQuickIntegrityCheck: "integrity:runQuick",
  runFullIntegrityCheck: "integrity:runFull",
  checkDocumentIntegrity: "integrity:checkDocuments",
  findOrphanFiles: "integrity:findOrphans",
  generateIntegrityReport: "integrity:generateReport",
  cleanupTemporaries: "integrity:cleanupTemporaries",
  listIntegrityHistory: "integrity:history",
  getBootstrapData: "app:getBootstrapData",
  saveInstallationProfile: "app:saveInstallationProfile",
  updateInstallationProfile: "app:updateInstallationProfile",
  getActiveContext: "app:getActiveContext",
  getDiagnostics: "app:getDiagnostics",
  copyText: "app:copyText",
  getUpdateStatus: "app:getUpdateStatus",
  checkForUpdates: "app:checkForUpdates",
  quitAndInstallUpdate: "app:quitAndInstallUpdate",
  setActiveLegalEntity: "app:setActiveLegalEntity",
  setActiveOrganization: "app:setActiveOrganization",
  listOrganizations: "organizations:list",
  getOrganization: "organizations:get",
  createOrganization: "organizations:create",
  updateOrganization: "organizations:update",
  activateOrganization: "organizations:activate",
  deactivateOrganization: "organizations:deactivate",
  deleteOrganization: "organizations:delete",
  selectOrganizationBrandingAsset: "organizations:selectBrandingAsset",
  updateOrganizationColors: "organizations:updateColors",
  listLegalEntities: "legalEntities:list",
  getLegalEntity: "legalEntities:get",
  createLegalEntity: "legalEntities:create",
  updateLegalEntity: "legalEntities:update",
  activateLegalEntity: "legalEntities:activate",
  deactivateLegalEntity: "legalEntities:deactivate",
  deleteLegalEntity: "legalEntities:delete",
  listLocations: "locations:list",
  getLocation: "locations:get",
  createLocation: "locations:create",
  updateLocation: "locations:update",
  activateLocation: "locations:activate",
  deactivateLocation: "locations:deactivate",
  listBusinessPartners: "businessPartners:list",
  getBusinessPartner: "businessPartners:get",
  createBusinessPartner: "businessPartners:create",
  updateBusinessPartner: "businessPartners:update",
  deleteBusinessPartner: "businessPartners:delete",
  permanentlyDeleteBusinessPartner: "businessPartners:permanentlyDelete",
  activateBusinessPartner: "businessPartners:activate",
  deactivateBusinessPartner: "businessPartners:deactivate",
  addBusinessPartnerRole: "businessPartners:addRole",
  removeBusinessPartnerRole: "businessPartners:removeRole",
  listPartnerLegalEntities: "partnerLegalEntities:list",
  listPartnerLegalEntitiesForPartners: "partnerLegalEntities:listForPartners",
  listInvoiceReceiptInvoices: "invoiceReceipts:listInvoices",
  getInvoiceReceiptDraft: "invoiceReceipts:getDraft",
  exportInvoiceReceiptPdf: "invoiceReceipts:exportPdf",
  listUnlinkedPartnerLegalEntities: "partnerLegalEntities:listUnlinked",
  resolveIssuerLegalEntityFromPartner: "partnerLegalEntities:resolveIssuer",
  createPartnerLegalEntity: "partnerLegalEntities:create",
  updatePartnerLegalEntity: "partnerLegalEntities:update",
  linkPartnerLegalEntity: "partnerLegalEntities:link",
  unlinkPartnerLegalEntity: "partnerLegalEntities:unlink",
  activatePartnerLegalEntity: "partnerLegalEntities:activate",
  deactivatePartnerLegalEntity: "partnerLegalEntities:deactivate",
  lookupCnpj: "cnpj:lookup",
  listPartnerContacts: "partnerContacts:list",
  createPartnerContact: "partnerContacts:create",
  updatePartnerContact: "partnerContacts:update",
  activatePartnerContact: "partnerContacts:activate",
  deactivatePartnerContact: "partnerContacts:deactivate",
  listProducts: "products:list",
  getProduct: "products:get",
  createProduct: "products:create",
  updateProduct: "products:update",
  activateProduct: "products:activate",
  deactivateProduct: "products:deactivate",
  permanentlyDeleteProduct: "products:permanentlyDelete",
  getBillingProfile: "billingProfiles:get",
  upsertBillingProfile: "billingProfiles:upsert",
  activateBillingProfile: "billingProfiles:activate",
  deactivateBillingProfile: "billingProfiles:deactivate",
  listServiceRateRules: "serviceRateRules:list",
  getServiceRateRule: "serviceRateRules:get",
  createServiceRateRule: "serviceRateRules:create",
  updateServiceRateRule: "serviceRateRules:update",
  deleteServiceRateRule: "serviceRateRules:delete",
  activateServiceRateRule: "serviceRateRules:activate",
  deactivateServiceRateRule: "serviceRateRules:deactivate",
  resolveServiceRateRule: "serviceRateRules:resolve",
  listPurchaseRateRules: "purchaseRateRules:list",
  getPurchaseRateRule: "purchaseRateRules:get",
  createPurchaseRateRule: "purchaseRateRules:create",
  updatePurchaseRateRule: "purchaseRateRules:update",
  deletePurchaseRateRule: "purchaseRateRules:delete",
  activatePurchaseRateRule: "purchaseRateRules:activate",
  deactivatePurchaseRateRule: "purchaseRateRules:deactivate",
  resolvePurchaseRateRule: "purchaseRateRules:resolve",
  listFiscalDocuments: "fiscalDocuments:list",
  getFiscalDocument: "fiscalDocuments:get",
  listFiscalDocumentServiceSummaries: "fiscalDocuments:listServiceSummaries",
  getFiscalNumberingAudit: "fiscalDocuments:getNumberingAudit",
  addFiscalDocumentReturn: "fiscalDocuments:addReturn",
  deleteFiscalDocumentReturn: "fiscalDocuments:deleteReturn",
  createFiscalDocument: "fiscalDocuments:create",
  updateFiscalDocument: "fiscalDocuments:update",
  deleteFiscalDocument: "fiscalDocuments:delete",
  completeFiscalDocumentTriangulation: "fiscalDocuments:completeTriangulation",
  addFiscalDocumentItem: "fiscalDocuments:addItem",
  listOperations: "operations:list",
  addOperation: "operations:add",
  updateOperationManualRate: "operations:updateManualRate",
  markLoanCollected: "ledger:markLoanCollected",
  confirmFiscalDocument: "fiscalDocuments:confirm",
  cancelFiscalDocument: "fiscalDocuments:cancel",
  getOperationalIndicators: "operations:indicators",
  getMonthlyOperationTotals: "operations:monthlyTotals",
  getPartnerPeriodSackSummary: "operations:partnerPeriodSackSummary",
  getCompanyPeriodSackSummary: "operations:companyPeriodSackSummary",
  listCompanyPeriodNotes: "operations:companyPeriodNotes",
  listSkippedXmlNotes: "xmlImport:listSkippedNotes",
  restoreSkippedXmlNote: "xmlImport:restoreSkippedNote",
  listWarehouseMovements: "warehouseStock:listMovements",
  getWarehouseSummary: "warehouseStock:summary",
  reviewWarehouseMovement: "warehouseStock:updateMovementReview",
  createWarehouseAdjustment: "warehouseStock:createAdjustment",
  selectSpreadsheetFile: "spreadsheetFiles:select",
  inspectSpreadsheetWorkbook: "spreadsheetFiles:inspectWorkbook",
  previewSpreadsheetSheet: "spreadsheetFiles:previewSheet",
  listSpreadsheetMappingTemplates: "spreadsheetMappingTemplates:list",
  createSpreadsheetMappingTemplate: "spreadsheetMappingTemplates:create",
  updateSpreadsheetMappingTemplate: "spreadsheetMappingTemplates:update",
  duplicateSpreadsheetMappingTemplate: "spreadsheetMappingTemplates:duplicate",
  activateSpreadsheetMappingTemplate: "spreadsheetMappingTemplates:activate",
  deactivateSpreadsheetMappingTemplate: "spreadsheetMappingTemplates:deactivate",
  createSpreadsheetImportDraft: "spreadsheetImports:createDraft",
  validateSpreadsheetImportRows: "spreadsheetImports:validateRows",
  executeSpreadsheetImport: "spreadsheetImports:execute",
  getSpreadsheetImportJob: "spreadsheetImports:get",
  listSpreadsheetImportJobs: "spreadsheetImports:list",
  cancelSpreadsheetImportJob: "spreadsheetImports:cancel",
  revertSpreadsheetImportJob: "spreadsheetImports:revert",
  listPartnerAliases: "partnerAliases:list",
  createPartnerAlias: "partnerAliases:create",
  deactivatePartnerAlias: "partnerAliases:deactivate",
  resolvePartnerAlias: "partnerAliases:resolve",
  selectXmlFile: "xmlFiles:selectFile",
  selectXmlFiles: "xmlFiles:selectFiles",
  selectXmlFolder: "xmlFiles:selectFolder",
  getVulpeDevStatus: "xmlFiles:vulpeDevStatus",
  sendCollectorCommand: "xmlFiles:collectorCommand",
  askAssistant: "assistant:ask",
  scanVulpeDevXml: "xmlFiles:vulpeDevScan",
  getPendingCollectorNotes: "xmlFiles:pendingCollectorNotes",
  registerDroppedXmlFiles: "xmlFiles:registerDropped",
  inspectXmlFiles: "xmlFiles:inspect",
  createXmlImportDraft: "xmlImports:createDraft",
  addXmlImportFiles: "xmlImports:addFiles",
  updateXmlImportSettings: "xmlImports:updateSettings",
  validateXmlImportJob: "xmlImports:validate",
  updateXmlImportFileResolution: "xmlImports:updateFileResolution",
  applyXmlBulkResolution: "xmlImports:applyBulkResolution",
  executeXmlImportJob: "xmlImports:execute",
  setXmlImportFileDeferred: "xmlImports:setFileDeferred",
  getXmlImportJobProgress: "xmlImports:progress",
  listXmlImportJobs: "xmlImports:list",
  getXmlImportJob: "xmlImports:get",
  cancelXmlImportJob: "xmlImports:cancel",
  revertXmlImportJob: "xmlImports:revert",
  listFiscalDocumentEvents: "fiscalDocumentEvents:list",
  getFiscalDocumentEvent: "fiscalDocumentEvents:get",
  linkPendingFiscalDocumentEvents: "fiscalDocumentEvents:linkPending",
  listProductAliases: "productAliases:list",
  createProductAlias: "productAliases:create",
  updateProductAlias: "productAliases:update",
  activateProductAlias: "productAliases:activate",
  deactivateProductAlias: "productAliases:deactivate",
  resolveProductAlias: "productAliases:resolve",
  listOperationClassificationRules: "operationClassificationRules:list",
  createOperationClassificationRule: "operationClassificationRules:create",
  updateOperationClassificationRule: "operationClassificationRules:update",
  activateOperationClassificationRule: "operationClassificationRules:activate",
  deactivateOperationClassificationRule: "operationClassificationRules:deactivate",
  resolveOperationClassificationRule: "operationClassificationRules:resolve",
  compareXmlWithExisting: "xmlMerge:compare",
  mergeXmlIntoExisting: "xmlMerge:merge",
  getFiscalDocumentMergeHistory: "xmlMerge:history",
  suggestChargePeriods: "clientCharges:suggestPeriods",
  findEligibleChargeOperations: "clientCharges:findEligibleOperations",
  getPartnerRateSummary: "clientCharges:partnerRateSummary",
  exportPartnerPeriodReport: "clientCharges:exportPeriodReport",
  getPeriodComparison: "periodComparison:get",
  exportPeriodComparisonImage: "periodComparison:exportImage",
  copyPeriodComparisonImage: "periodComparison:copyImage",
  exportChargeControlWorkbook: "clientCharges:exportControlWorkbook",
  printChargeControl: "clientCharges:printControl",
  createClientChargeDraft: "clientCharges:createDraft",
  reserveChargeOperations: "clientCharges:reserveOperations",
  releaseChargeOperations: "clientCharges:releaseOperations",
  addChargeAdjustment: "clientCharges:addAdjustment",
  removeChargeAdjustment: "clientCharges:removeAdjustment",
  applyChargeCredit: "clientCharges:applyCredit",
  submitClientChargeForReview: "clientCharges:submitForReview",
  issueClientCharge: "clientCharges:issue",
  cancelClientCharge: "clientCharges:cancel",
  deleteClientCharge: "clientCharges:delete",
  listClientCharges: "clientCharges:list",
  getClientCharge: "clientCharges:get",
  regenerateChargeDocuments: "clientCharges:regenerateDocuments",
  exportChargePartnerVersion: "clientCharges:exportPartnerVersion",
  exportChargeCteSheet: "clientCharges:exportCteSheet",
  createChargeCteReceivable: "clientCharges:createCteReceivable",
  removeDuplicateFiscalDocumentItems: "fiscalDocuments:removeDuplicateItems",
  nfeConsultSearch: "nfeConsult:search",
  nfeConsultDossier: "nfeConsult:dossier",
  nfeConsultDownloadXml: "nfeConsult:downloadXml",
  nfeConsultDownloadDanfe: "nfeConsult:downloadDanfe",
  nfeConsultDownloadAttachment: "nfeConsult:downloadAttachment",
  nfeConsultDownloadDealDocument: "nfeConsult:downloadDealDocument",
  nfeConsultDownloadCollectorDocument: "nfeConsult:downloadCollectorDocument",
  nfeConsultDownloadZip: "nfeConsult:downloadZip",
  nfeConsultAddAttachments: "nfeConsult:addAttachments",
  nfeConsultRemoveAttachment: "nfeConsult:removeAttachment",
  linkMissingXmlCompanies: "fiscalDocuments:linkMissingCompanies",
  openChargeDocument: "clientCharges:openDocument",
  listLedgerEntries: "clientLedger:listEntries",
  createLedgerEntry: "clientLedger:createEntry",
  cancelLedgerEntry: "clientLedger:cancelEntry",
  rescheduleLedgerEntry: "clientLedger:rescheduleEntry",
  updateLedgerEntry: "clientLedger:updateEntry",
  createAdvance: "clientLedger:createAdvance",
  createCredit: "clientLedger:createCredit",
  getAvailableCredits: "clientLedger:getAvailableCredits",
  createClientPayment: "clientPayments:create",
  allocateClientPayment: "clientPayments:allocate",
  cancelClientPayment: "clientPayments:cancel",
  generateClientPaymentReceipt: "clientPayments:generateReceipt",
  openClientPaymentReceipt: "clientPayments:openReceipt",
  getBillingSummary: "billingDashboard:summary",
  getDashboardAlerts: "billingDashboard:alerts",
  ignorePreviousPeriodBillingAlert: "billingDashboard:ignorePreviousPeriod",
  listTransferReconciliations: "transferReconciliations:list",
  listTransferReconciliationInvoices: "transferReconciliations:listInvoices",
  getTransferReconciliation: "transferReconciliations:get",
  saveTransferReconciliation: "transferReconciliations:save",
  cancelTransferReconciliation: "transferReconciliations:cancel",
  deleteTransferReconciliation: "transferReconciliations:delete",
  listTransferReconciliationClientBalances: "transferReconciliations:listClientBalances",
  listExpenseCategories: "expenseCategories:list",
  createExpenseCategory: "expenseCategories:create",
  updateExpenseCategory: "expenseCategories:update",
  activateExpenseCategory: "expenseCategories:activate",
  deactivateExpenseCategory: "expenseCategories:deactivate",
  listCostCenters: "costCenters:list",
  createCostCenter: "costCenters:create",
  updateCostCenter: "costCenters:update",
  activateCostCenter: "costCenters:activate",
  deactivateCostCenter: "costCenters:deactivate",
  listFinancialAccounts: "financialAccounts:list",
  createFinancialAccount: "financialAccounts:create",
  updateFinancialAccount: "financialAccounts:update",
  activateFinancialAccount: "financialAccounts:activate",
  deactivateFinancialAccount: "financialAccounts:deactivate",
  listAccountsPayable: "accountsPayable:list",
  getAccountPayable: "accountsPayable:get",
  listAccountPayableOperations: "accountsPayable:listOperations",
  createAccountPayableDraft: "accountsPayable:createDraft",
  updateAccountPayable: "accountsPayable:update",
  confirmAccountPayable: "accountsPayable:confirm",
  duplicateAccountPayable: "accountsPayable:duplicate",
  findPossiblePayableDuplicates: "accountsPayable:findDuplicates",
  addPayableAllocation: "accountsPayable:addAllocation",
  removePayableAllocation: "accountsPayable:removeAllocation",
  contestAccountPayable: "accountsPayable:contest",
  cancelAccountPayable: "accountsPayable:cancel",
  getSupplierPurchaseSummary: "accountsPayable:supplierPurchaseSummary",
  findEligiblePurchaseOperations: "accountsPayable:findEligiblePurchaseOperations",
  generatePurchaseSettlement: "accountsPayable:generatePurchaseSettlement",
  listPayableRecurringTemplates: "payableRecurring:listTemplates",
  createPayableRecurringTemplate: "payableRecurring:createTemplate",
  previewPayableRecurringGeneration: "payableRecurring:previewGeneration",
  generatePayableRecurringPeriod: "payableRecurring:generatePeriod",
  createPayableInstallmentGroup: "payableInstallments:createGroup",
  getPayableInstallmentGroup: "payableInstallments:getGroup",
  createPayablePayment: "payablePayments:create",
  allocatePayablePayment: "payablePayments:allocate",
  cancelPayablePayment: "payablePayments:cancel",
  listPayablePayments: "payablePayments:list",
  getFinancialSummary: "financialDashboard:summary",
  selectPayableAttachment: "payableAttachments:select",
  addPayableAttachment: "payableAttachments:addToPayable",
  addPayablePaymentAttachment: "payableAttachments:addToPayment",
  listPayableAttachments: "payableAttachments:listByPayable",
  listPayablePaymentAttachments: "payableAttachments:listByPayment",
  openPayableAttachment: "payableAttachments:open",
  removePayableAttachment: "payableAttachments:remove",
  previewFinancialReport: "financialReports:preview",
  generateFinancialReport: "financialReports:generate",
  listFinancialReports: "financialReports:list",
  openFinancialReport: "financialReports:open",
  listDealConfirmations: "dealConfirmations:list",
  getDealConfirmation: "dealConfirmations:get",
  createDealConfirmationDraft: "dealConfirmations:createDraft",
  createDealConfirmationFromOperations: "dealConfirmations:createFromOperations",
  createDealConfirmationFromFiscalDocuments: "dealConfirmations:createFromFiscalDocuments",
  duplicateDealConfirmationAsDraft: "dealConfirmations:duplicateAsDraft",
  deleteDealConfirmation: "dealConfirmations:delete",
  updateDealConfirmationDraft: "dealConfirmations:updateDraft",
  addDealConfirmationItem: "dealConfirmations:addItem",
  updateDealConfirmationItem: "dealConfirmations:updateItem",
  removeDealConfirmationItem: "dealConfirmations:removeItem",
  addDealConfirmationParty: "dealConfirmations:addParty",
  updateDealConfirmationParty: "dealConfirmations:updateParty",
  removeDealConfirmationParty: "dealConfirmations:removeParty",
  linkDealOperation: "dealConfirmations:linkOperation",
  unlinkDealOperation: "dealConfirmations:unlinkOperation",
  linkDealFiscalDocument: "dealConfirmations:linkFiscalDocument",
  unlinkDealFiscalDocument: "dealConfirmations:unlinkFiscalDocument",
  addDealConfirmationClause: "dealConfirmations:addClause",
  updateDealConfirmationClause: "dealConfirmations:updateClause",
  removeDealConfirmationClause: "dealConfirmations:removeClause",
  reorderDealConfirmationClauses: "dealConfirmations:reorderClauses",
  addDealPaymentTerm: "dealConfirmations:addPaymentTerm",
  updateDealPaymentTerm: "dealConfirmations:updatePaymentTerm",
  removeDealPaymentTerm: "dealConfirmations:removePaymentTerm",
  addDealSigner: "dealConfirmations:addSigner",
  updateDealSigner: "dealConfirmations:updateSigner",
  removeDealSigner: "dealConfirmations:removeSigner",
  calculateDealTotals: "dealConfirmations:calculateTotals",
  validateDealForIssue: "dealConfirmations:validateForIssue",
  submitDealConfirmationForReview: "dealConfirmations:submitForReview",
  generateDealConfirmationPreview: "dealConfirmations:generatePreview",
  issueDealConfirmation: "dealConfirmations:issue",
  markDealConfirmationSentForSignature: "dealConfirmations:markSentForSignature",
  listLegalEntityCertificates: "certificates:list",
  saveLegalEntityCertificate: "certificates:save",
  removeLegalEntityCertificate: "certificates:remove",
  listReceivedContracts: "receivedContracts:list",
  getReceivedContract: "receivedContracts:get",
  createReceivedContract: "receivedContracts:create",
  updateReceivedContract: "receivedContracts:update",
  deleteReceivedContract: "receivedContracts:delete",
  linkReceivedContractFiscalDocument: "receivedContracts:linkFiscalDocument",
  unlinkReceivedContractFiscalDocument: "receivedContracts:unlinkFiscalDocument",
  getReceivedContractPdfBytes: "receivedContracts:pdfBytes",
  downloadReceivedContract: "receivedContracts:download",
  signReceivedContract: "receivedContracts:sign",
  importSignedDealConfirmationDocument: "dealConfirmations:importSignedDocument",
  updateDealSignatureStatus: "dealConfirmations:updateSignatureStatus",
  cancelDealConfirmation: "dealConfirmations:cancel",
  replaceDealConfirmation: "dealConfirmations:replace",
  listDealPendingIssues: "dealConfirmations:listPending",
  listDealConfirmationTemplates: "dealConfirmationTemplates:list",
  getDealConfirmationTemplate: "dealConfirmationTemplates:get",
  createDealConfirmationTemplate: "dealConfirmationTemplates:create",
  updateDealConfirmationTemplate: "dealConfirmationTemplates:update",
  duplicateDealConfirmationTemplate: "dealConfirmationTemplates:duplicate",
  setDefaultDealConfirmationTemplate: "dealConfirmationTemplates:setDefault",
  activateDealConfirmationTemplate: "dealConfirmationTemplates:activate",
  deactivateDealConfirmationTemplate: "dealConfirmationTemplates:deactivate",
  previewDealConfirmationTemplate: "dealConfirmationTemplates:preview",
  listDealClauseTemplates: "dealClauseTemplates:list",
  getDealClauseTemplate: "dealClauseTemplates:get",
  createDealClauseTemplate: "dealClauseTemplates:create",
  updateDealClauseTemplate: "dealClauseTemplates:update",
  duplicateDealClauseTemplate: "dealClauseTemplates:duplicate",
  activateDealClauseTemplate: "dealClauseTemplates:activate",
  deactivateDealClauseTemplate: "dealClauseTemplates:deactivate",
  listDealDocumentVersions: "dealConfirmationDocuments:listVersions",
  getDealDocumentVersion: "dealConfirmationDocuments:getVersion",
  openDealDocument: "dealConfirmationDocuments:open",
  getDealDocumentBytes: "dealConfirmationDocuments:bytes",
  revealDealDocumentFolder: "dealConfirmationDocuments:revealFolder",
  validateSignedDealPdf: "dealConfirmationDocuments:validateSignedPdf",
  calculateDealDocumentHash: "dealConfirmationDocuments:calculateHash",
  previewDealConfirmationNumber: "dealSequences:previewConfirmationNumber",
  reserveDealConfirmationNumber: "dealSequences:reserveConfirmationNumber",
  listDealConfirmationSequenceStatus: "dealSequences:listStatus",
  setDealConfirmationSequenceFloor: "dealSequences:setFloor",
  setDealConfirmationSequenceFloorForAllEntities: "dealSequences:setFloorForAllEntities",
  generateConfirmationReport: "dealReports:generate",
  getDealConfirmationSummary: "dealDashboard:summary",
  selectSignedDealPdf: "dealDocuments:selectSignedPdf"
} as const;


type SaveInstallationProfileInput = z.infer<typeof saveInstallationProfileSchema>;

export interface CollectorMonitorStatus {
  sourceCode: string;
  sourceLabel: string;
  machineId: string;
  emitterCnpjs: string[];
  collectorVersion: string | null;
  scanIntervalSeconds: number;
  status: "OK" | "PENDING_RETRY" | "ERROR";
  online: boolean;
  inspected: number;
  eligible: number;
  uploaded: number;
  pendingUpload: number;
  pendingFiles: number;
  lastScanAt: string;
  lastSuccessAt: string | null;
  lastUploadAt: string | null;
  lastFileReceivedAt: string | null;
  lastError: string | null;
  updatedAt: string;
  startedAt: string | null;
  uptimeSeconds: number | null;
  lastUpdateCheckAt: string | null;
  recentLogs: string | null;
  startupConfigured: boolean;
  lastCommand: "SCAN_NOW" | "UPDATE_NOW" | "RESTART" | "BACKFILL" | null;
  lastCommandStatus: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | null;
  lastCommandRequestedAt: string | null;
  lastCommandResult: string | null;
}

export interface AssistantChatResponse {
  answer: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number; monthInputTokens: number; monthOutputTokens: number };
}

export interface OperationsCafeApi {
  authNeedsBootstrap: () => Promise<boolean>;
  authCentralConnectionStatus: () => Promise<{ configured: boolean }>;
  authBootstrapAdmin: (input: { displayName: string; username: string; email?: string | null; password: string; centralPassword?: string }) => Promise<AuthSession>;
  authLogin: (input: { username: string; password: string; centralPassword?: string }) => Promise<AuthSession>;
  authCurrentSession: () => Promise<AuthSession | null>;
  authLock: () => Promise<AuthSession | null>;
  authUnlock: (password: string) => Promise<AuthSession>;
  authLogout: () => Promise<void>;
  authChangePassword: (input: { currentPassword: string; newPassword: string }) => Promise<void>;
  askAssistant: (input: { question: string; organizationId: string; ownLegalEntityId?: string | null; history?: Array<{ role: "user" | "assistant"; content: string }> }) => Promise<AssistantChatResponse>;
  listUsers: () => Promise<AppUser[]>;
  createUser: (input: { displayName: string; username: string; email?: string | null; password: string; mustChangePassword?: boolean }) => Promise<AppUser>;
  updateUser: (input: { id: string; displayName?: string; email?: string | null; status?: AppUser["status"]; mustChangePassword?: boolean }) => Promise<AppUser>;
  deleteUser: (id: string) => Promise<void>;
  listRoles: () => Promise<AppRole[]>;
  listPermissions: () => Promise<AppPermission[]>;
  assignUserRole: (input: { userId: string; roleId: string; organizationId?: string | null; legalEntityId?: string | null; expiresAt?: string | null }) => Promise<AppUser>;
  listAuditEvents: (filters?: { limit?: number }) => Promise<AuditEvent[]>;
  verifyAuditChain: () => Promise<AuditIntegrityResult>;
  listBackups: () => Promise<BackupJob[]>;
  getBackup: (id: string) => Promise<BackupJob>;
  estimateBackup: (backupType?: BackupType) => Promise<{ estimatedFiles: number; estimatedBytes: number; documentCount: number }>;
  selectBackupDestination: () => Promise<string | null>;
  createBackup: (input: { backupType: BackupType; destinationType: "INTERNAL" | "EXTERNAL"; destinationPath?: string | null; encrypted?: boolean; password?: string | null }) => Promise<BackupJob>;
  cancelBackup: (id: string) => Promise<BackupJob>;
  verifyBackup: (input: { path: string; password?: string | null }) => Promise<BackupInspection>;
  protectBackup: (id: string, reason?: string | null) => Promise<BackupJob>;
  unprotectBackup: (id: string) => Promise<BackupJob>;
  deleteBackup: (id: string) => Promise<BackupJob>;
  openBackupLocation: (id: string) => Promise<boolean>;
  getBackupSettings: () => Promise<BackupSettings>;
  updateBackupSettings: (input: Partial<BackupSettings>) => Promise<BackupSettings>;
  runPendingBackup: () => Promise<BackupJob | null>;
  selectRestoreFile: () => Promise<string | null>;
  inspectRestoreBackup: (path: string, password?: string | null) => Promise<BackupInspection>;
  validateRestoreBackup: (path: string, password?: string | null) => Promise<BackupInspection>;
  executeRestore: (input: { path: string; password?: string | null; currentUserPassword: string; confirmation: string }) => Promise<unknown>;
  getRestoreStatus: () => Promise<unknown>;
  cancelRestore: () => Promise<boolean>;
  getIntegritySummary: () => Promise<unknown>;
  runQuickIntegrityCheck: () => Promise<unknown>;
  runFullIntegrityCheck: () => Promise<unknown>;
  checkDocumentIntegrity: () => Promise<unknown>;
  findOrphanFiles: () => Promise<unknown>;
  generateIntegrityReport: () => Promise<unknown>;
  cleanupTemporaries: () => Promise<unknown>;
  listIntegrityHistory: () => Promise<unknown[]>;
  getBootstrapData: () => Promise<BootstrapData>;
  saveInstallationProfile: (profile: SaveInstallationProfileInput) => Promise<InstallationProfile>;
  updateInstallationProfile: (profile: SaveInstallationProfileInput & { confirmVariantChange?: boolean }) => Promise<InstallationProfile>;
  getActiveContext: () => Promise<ActiveContext>;
  getDiagnostics: () => Promise<Diagnostics>;
  copyText: (text: string) => Promise<void>;
  getUpdateStatus: () => Promise<UpdateStatus>;
  checkForUpdates: () => Promise<UpdateStatus>;
  quitAndInstallUpdate: () => Promise<null>;
  onUpdateStatusChanged: (listener: (status: UpdateStatus) => void) => () => void;
  setActiveLegalEntity: (legalEntityId: string) => Promise<InstallationProfile>;
  setActiveOrganization: (organizationId: string) => Promise<InstallationProfile>;
  listOrganizations: (filters?: { search?: string; status?: "active" | "inactive" | "all" }) => Promise<OrganizationListItem[]>;
  getOrganization: (id: string) => Promise<Organization>;
  createOrganization: (input: unknown) => Promise<Organization>;
  updateOrganization: (id: string, input: unknown) => Promise<Organization>;
  activateOrganization: (id: string) => Promise<Organization>;
  deactivateOrganization: (id: string, replacementOrganizationId?: string) => Promise<Organization>;
  deleteOrganization: (id: string) => Promise<null>;
  selectOrganizationBrandingAsset: (organizationId: string, kind: BrandingAssetKind) => Promise<Organization>;
  updateOrganizationColors: (organizationId: string, colors: { primaryColor?: string; secondaryColor?: string; accentColor?: string }) => Promise<Organization>;
  listLegalEntities: (filters?: { search?: string; organizationId?: string; state?: string; status?: "active" | "inactive" | "all" }) => Promise<LegalEntity[]>;
  getLegalEntity: (id: string) => Promise<LegalEntity>;
  createLegalEntity: (input: unknown) => Promise<LegalEntity>;
  updateLegalEntity: (id: string, input: unknown) => Promise<LegalEntity>;
  activateLegalEntity: (id: string) => Promise<LegalEntity>;
  deactivateLegalEntity: (id: string, replacementLegalEntityId?: string) => Promise<LegalEntity>;
  deleteLegalEntity: (id: string) => Promise<null>;
  listLocations: (filters?: { search?: string; organizationId?: string; legalEntityId?: string; type?: string; status?: "active" | "inactive" | "all" }) => Promise<Location[]>;
  getLocation: (id: string) => Promise<Location>;
  createLocation: (input: unknown) => Promise<Location>;
  updateLocation: (id: string, input: unknown) => Promise<Location>;
  activateLocation: (id: string) => Promise<Location>;
  deactivateLocation: (id: string) => Promise<Location>;
  listBusinessPartners: (filters?: { search?: string; role?: BusinessPartnerRole; organizationId?: string; status?: "active" | "inactive" | "all" }) => Promise<BusinessPartner[]>;
  getBusinessPartner: (id: string) => Promise<BusinessPartner>;
  createBusinessPartner: (input: unknown) => Promise<BusinessPartner>;
  updateBusinessPartner: (id: string, input: unknown) => Promise<BusinessPartner>;
  deleteBusinessPartner: (id: string) => Promise<void>;
  permanentlyDeleteBusinessPartner: (id: string) => Promise<null>;
  activateBusinessPartner: (id: string) => Promise<BusinessPartner>;
  deactivateBusinessPartner: (id: string) => Promise<BusinessPartner>;
  addBusinessPartnerRole: (id: string, role: BusinessPartnerRole) => Promise<BusinessPartner>;
  removeBusinessPartnerRole: (id: string, role: BusinessPartnerRole) => Promise<BusinessPartner>;
  listPartnerLegalEntities: (businessPartnerId: string) => Promise<BusinessPartnerLegalEntity[]>;
  listPartnerLegalEntitiesForPartners: (businessPartnerIds: string[]) => Promise<BusinessPartnerLegalEntity[]>;
  listInvoiceReceiptInvoices: (input: { ownLegalEntityId: string; mode: "SELLER" | "BUYER"; search?: string | null; periodStart?: string | null; periodEnd?: string | null }) => Promise<import("../../src/shared/types/domain.js").InvoiceReceiptInvoice[]>;
  getInvoiceReceiptDraft: (input: { ownLegalEntityId: string; fiscalDocumentIds: string[] }) => Promise<import("../../src/shared/types/domain.js").InvoiceReceiptDraft>;
  exportInvoiceReceiptPdf: (input: { ownLegalEntityId: string; fiscalDocumentIds: string[]; sacks: string; goodsDescription: string; amountCents: number; date: string }) => Promise<boolean>;
  listUnlinkedPartnerLegalEntities: (organizationId: string, search?: string) => Promise<BusinessPartnerLegalEntity[]>;
  resolveIssuerLegalEntityFromPartner: (organizationId: string, partnerLegalEntityId: string) => Promise<LegalEntity>;
  createPartnerLegalEntity: (input: unknown) => Promise<BusinessPartnerLegalEntity>;
  updatePartnerLegalEntity: (id: string, input: unknown) => Promise<BusinessPartnerLegalEntity>;
  linkPartnerLegalEntity: (legalEntityId: string, businessPartnerId: string) => Promise<BusinessPartnerLegalEntity>;
  unlinkPartnerLegalEntity: (legalEntityId: string, businessPartnerId?: string) => Promise<BusinessPartnerLegalEntity>;
  activatePartnerLegalEntity: (id: string) => Promise<BusinessPartnerLegalEntity>;
  deactivatePartnerLegalEntity: (id: string) => Promise<BusinessPartnerLegalEntity>;
  lookupCnpj: (cnpj: string) => Promise<CnpjLookupResult>;
  listPartnerContacts: (businessPartnerId: string) => Promise<PartnerContact[]>;
  createPartnerContact: (input: unknown) => Promise<PartnerContact>;
  updatePartnerContact: (id: string, input: unknown) => Promise<PartnerContact>;
  activatePartnerContact: (id: string) => Promise<PartnerContact>;
  deactivatePartnerContact: (id: string) => Promise<PartnerContact>;
  listProducts: (filters?: { search?: string; organizationId?: string; category?: string; status?: "active" | "inactive" | "all" }) => Promise<Product[]>;
  getProduct: (id: string) => Promise<Product>;
  createProduct: (input: unknown) => Promise<Product>;
  updateProduct: (id: string, input: unknown) => Promise<Product>;
  activateProduct: (id: string) => Promise<Product>;
  deactivateProduct: (id: string) => Promise<Product>;
  permanentlyDeleteProduct: (id: string) => Promise<null>;
  getBillingProfile: (businessPartnerId: string) => Promise<ClientBillingProfile | null>;
  upsertBillingProfile: (input: unknown) => Promise<ClientBillingProfile>;
  activateBillingProfile: (id: string) => Promise<ClientBillingProfile>;
  deactivateBillingProfile: (id: string) => Promise<ClientBillingProfile>;
  listServiceRateRules: (filters?: { businessPartnerId?: string; organizationId?: string; operationScope?: string; productId?: string; ownLegalEntityId?: string; counterpartyPartnerLegalEntityId?: string; status?: "active" | "inactive" | "all" }) => Promise<ServiceRateRule[]>;
  getServiceRateRule: (id: string) => Promise<ServiceRateRule>;
  createServiceRateRule: (input: unknown) => Promise<ServiceRateRule>;
  updateServiceRateRule: (id: string, input: unknown) => Promise<ServiceRateRule>;
  deleteServiceRateRule: (id: string) => Promise<void>;
  activateServiceRateRule: (id: string) => Promise<ServiceRateRule>;
  deactivateServiceRateRule: (id: string) => Promise<ServiceRateRule>;
  resolveServiceRateRule: (input: unknown) => Promise<ResolveRateResult>;
  listPurchaseRateRules: (filters?: { businessPartnerId?: string; organizationId?: string; operationScope?: string; productId?: string; ownLegalEntityId?: string; counterpartyPartnerLegalEntityId?: string; status?: "active" | "inactive" | "all" }) => Promise<PurchaseRateRule[]>;
  getPurchaseRateRule: (id: string) => Promise<PurchaseRateRule>;
  createPurchaseRateRule: (input: unknown) => Promise<PurchaseRateRule>;
  updatePurchaseRateRule: (id: string, input: unknown) => Promise<PurchaseRateRule>;
  deletePurchaseRateRule: (id: string) => Promise<void>;
  activatePurchaseRateRule: (id: string) => Promise<PurchaseRateRule>;
  deactivatePurchaseRateRule: (id: string) => Promise<PurchaseRateRule>;
  resolvePurchaseRateRule: (input: unknown) => Promise<ResolveRateResult>;
  listFiscalDocuments: (filters?: { organizationId?: string; ownLegalEntityId?: string; search?: string; status?: "DRAFT" | "PENDING" | "CONFIRMED" | "CANCELED" | "all"; includeThirdParty?: boolean; includeIssuedElsewhere?: boolean }) => Promise<FiscalDocument[]>;
  getFiscalDocument: (id: string) => Promise<FiscalDocumentDetail>;
  // Sacas, tarifa e servico de varias notas numa chamada so (lista de notas).
  // Numeros de nota emitida que faltam no sistema, por serie, numa empresa e periodo.
  getFiscalNumberingAudit: (input: { ownLegalEntityId: string; periodStart: string; periodEnd: string }) => Promise<{ cnpj: string; series: Array<{ series: string; first: number; last: number; firstDate: string; lastDate: string; launched: number; canceled: number[]; ignored: number[]; missing: Array<{ number: number; reason: string; actionable: boolean }> }> }>;
  listFiscalDocumentServiceSummaries: (ids: string[]) => Promise<Record<string, { sacks: string; rateCents: number | null; serviceCents: number; missingRate: boolean }>>;
  addFiscalDocumentReturn: (input: { fiscalDocumentId: string; returnDate: string; inputUnit: "SACKS" | "KG"; inputQuantity: string; reason: string }) => Promise<FiscalDocumentDetail>;
  deleteFiscalDocumentReturn: (id: string) => Promise<FiscalDocumentDetail>;
  createFiscalDocument: (input: unknown) => Promise<FiscalDocumentDetail>;
  updateFiscalDocument: (id: string, input: unknown) => Promise<FiscalDocumentDetail>;
  deleteFiscalDocument: (id: string) => Promise<void>;
  completeFiscalDocumentTriangulation: (id: string, input: { secondaryResponsiblePartnerId: string }) => Promise<FiscalDocumentDetail>;
  addFiscalDocumentItem: (input: unknown) => Promise<FiscalDocumentItem>;
  listOperations: (filters?: { organizationId?: string; ownLegalEntityId?: string; responsiblePartnerId?: string; periodStart?: string; periodEnd?: string; status?: "DRAFT" | "PENDING" | "CONFIRMED" | "CANCELED" | "all"; billingStatus?: "UNBILLED" | "RESERVED" | "BILLED" | "all" }) => Promise<Operation[]>;
  addOperation: (input: unknown) => Promise<Operation>;
  updateOperationManualRate: (id: string, manualRateValueCents: number, reason: string) => Promise<Operation>;
  markLoanCollected: (id: string) => Promise<ClientLedgerEntry>;
  confirmFiscalDocument: (id: string) => Promise<FiscalDocumentDetail>;
  cancelFiscalDocument: (id: string, reason: string) => Promise<FiscalDocumentDetail>;
  getOperationalIndicators: (input: string | { organizationId: string; ownLegalEntityId?: string | null; periodStart?: string | null; periodEnd?: string | null }) => Promise<{ documents: number; pending: number; confirmed: number; operations: number; sacksDecimal: string; fiscalAmountCents: number; serviceAmountCents: number; allCompaniesServiceAmountCents: number }>;
  getMonthlyOperationTotals: (input: { organizationId: string; ownLegalEntityId?: string | null; year: number }) => Promise<Array<{ month: number; sacksDecimal: string; amountCents: number; operationCount: number }>>;
  getPartnerPeriodSackSummary: (input: { organizationId: string; ownLegalEntityId?: string | null; businessPartnerId: string; periodStart?: string | null; periodEnd?: string | null }) => Promise<{ sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number }>;
  getCompanyPeriodSackSummary: (input: { organizationId: string; ownLegalEntityId?: string | null; partnerLegalEntityId: string; periodStart?: string | null; periodEnd?: string | null }) => Promise<{ sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number }>;
  listSkippedXmlNotes: (input: { organizationId: string; periodStart?: string | null; periodEnd?: string | null }) => Promise<import("../../src/shared/types/domain.js").SkippedXmlNote[]>;
  restoreSkippedXmlNote: (accessKey: string) => Promise<{ restored: number; collectorReopened: number; warning: string | null }>;
  listCompanyPeriodNotes: (input: { organizationId?: string | null; contextOrganizationId?: string | null; ownLegalEntityId?: string | null; search: string; periodStart: string; periodEnd: string; dateField?: "ISSUE" | "IMPORT" | null }) => Promise<import("../../src/shared/types/domain.js").CompanyPeriodNotesResult>;
  listWarehouseMovements: (filters: { organizationId: string; ownLegalEntityId?: string | null; warehouseCnpj?: string | null; periodStart?: string | null; periodEnd?: string | null; status?: "ALL" | "ACTIVE" | "CANCELED" | "PENDING_REVIEW" }) => Promise<WarehouseMovement[]>;
  getWarehouseSummary: (filters: { organizationId: string; ownLegalEntityId?: string | null }) => Promise<WarehouseSummary>;
  reviewWarehouseMovement: (input: { id: string; referencedDocumentNumber: string; notes?: string | null }) => Promise<WarehouseMovement>;
  createWarehouseAdjustment: (input: CreateWarehouseAdjustmentInput) => Promise<WarehouseMovement>;
  selectSpreadsheetFile: () => Promise<WorkbookInspection | null>;
  inspectSpreadsheetWorkbook: (token: string) => Promise<WorkbookInspection>;
  previewSpreadsheetSheet: (input: { token: string; sheetName: string; headerRow: number }) => Promise<SheetPreview>;
  listSpreadsheetMappingTemplates: (organizationId: string) => Promise<SpreadsheetMappingTemplate[]>;
  createSpreadsheetMappingTemplate: (input: unknown) => Promise<SpreadsheetMappingTemplate>;
  updateSpreadsheetMappingTemplate: (id: string, input: unknown) => Promise<SpreadsheetMappingTemplate>;
  duplicateSpreadsheetMappingTemplate: (id: string) => Promise<SpreadsheetMappingTemplate>;
  activateSpreadsheetMappingTemplate: (id: string) => Promise<SpreadsheetMappingTemplate>;
  deactivateSpreadsheetMappingTemplate: (id: string) => Promise<SpreadsheetMappingTemplate>;
  createSpreadsheetImportDraft: (input: unknown) => Promise<SpreadsheetImportJob>;
  validateSpreadsheetImportRows: (input: unknown) => Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>;
  executeSpreadsheetImport: (input: { jobId: string; token?: string; importWarnings?: boolean }) => Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>;
  getSpreadsheetImportJob: (id: string) => Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>;
  listSpreadsheetImportJobs: (organizationId: string) => Promise<SpreadsheetImportJob[]>;
  cancelSpreadsheetImportJob: (id: string) => Promise<SpreadsheetImportJob>;
  revertSpreadsheetImportJob: (id: string, reason: string) => Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>;
  listPartnerAliases: (organizationId: string) => Promise<PartnerAlias[]>;
  createPartnerAlias: (input: unknown) => Promise<PartnerAlias>;
  deactivatePartnerAlias: (id: string) => Promise<PartnerAlias>;
  resolvePartnerAlias: (organizationId: string, value: string) => Promise<PartnerAlias | null>;
  selectXmlFile: () => Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>;
  selectXmlFiles: () => Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>;
  selectXmlFolder: (includeSubfolders?: boolean) => Promise<{ folder: string | null; files: Array<{ token: string; fileName: string; sizeBytes: number }> }>;
  getVulpeDevStatus: () => Promise<{ available: boolean; sources: Array<{ source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL"; label: string; available: boolean }>; collectors: CollectorMonitorStatus[]; collectorMonitorError: string | null }>;
  sendCollectorCommand: (input: { sourceCode: string; machineId: string; command: "SCAN_NOW" | "UPDATE_NOW" | "RESTART" | "BACKFILL"; periodStart?: string; periodEnd?: string }) => Promise<{ id: string; status: "PENDING"; command: string }>;
  getPendingCollectorNotes: () => Promise<{ emitted: number; inbound: number; periodStart: string; periodEnd: string } | null>;
  scanVulpeDevXml: (input: { source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL"; direction: "INBOUND" | "OUTBOUND" | "BOTH"; periodStart: string; periodEnd: string }) => Promise<{
    source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL";
    label: string;
    direction: "INBOUND" | "OUTBOUND" | "BOTH";
    period: string;
    periodStart: string;
    periodEnd: string;
    authorized: number;
    alreadyImported: number;
    pendingReview: number;
    ignored: number;
    ignoredByUser: number;
    cancellationEvents: number;
    cancellationsAlreadyApplied: number;
    canceledInvoicesHidden: number;
    files: Array<{ token: string; fileName: string; sizeBytes: number; suggestedPartnerName?: string | null }>;
  }>;
  registerDroppedXmlFiles: (paths: string[]) => Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>;
  getDroppedFilePaths: (files: File[]) => string[];
  inspectXmlFiles: (tokens: string[]) => Promise<XmlFileInspection[]>;
  createXmlImportDraft: (input: unknown) => Promise<XmlImportJob>;
  addXmlImportFiles: (input: { jobId: string; tokens: string[] }) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  updateXmlImportSettings: (id: string, settings: Record<string, unknown>) => Promise<XmlImportJob>;
  validateXmlImportJob: (id: string) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  updateXmlImportFileResolution: (id: string, resolution: unknown) => Promise<XmlImportFile>;
  applyXmlBulkResolution: (jobId: string, fileIds: string[], resolution: unknown) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  executeXmlImportJob: (input: { jobId: string; tokens?: string[] }) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  setXmlImportFileDeferred: (input: { jobId: string; fileId: string; deferred: boolean }) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  getXmlImportJobProgress: (id: string) => Promise<XmlImportJob>;
  listXmlImportJobs: (organizationId: string) => Promise<XmlImportJob[]>;
  getXmlImportJob: (id: string) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  cancelXmlImportJob: (id: string) => Promise<XmlImportJob>;
  revertXmlImportJob: (id: string, reason: string) => Promise<{ job: XmlImportJob; files: XmlImportFile[] }>;
  listFiscalDocumentEvents: (organizationId: string) => Promise<FiscalDocumentEvent[]>;
  getFiscalDocumentEvent: (id: string) => Promise<FiscalDocumentEvent>;
  linkPendingFiscalDocumentEvents: (accessKey: string) => Promise<number>;
  listProductAliases: (organizationId: string) => Promise<ProductAlias[]>;
  createProductAlias: (input: unknown) => Promise<ProductAlias>;
  updateProductAlias: (id: string, input: unknown) => Promise<ProductAlias>;
  activateProductAlias: (id: string) => Promise<ProductAlias>;
  deactivateProductAlias: (id: string) => Promise<ProductAlias>;
  resolveProductAlias: (organizationId: string, criteria: unknown) => Promise<ProductAlias | null>;
  listOperationClassificationRules: (organizationId: string) => Promise<OperationClassificationRule[]>;
  createOperationClassificationRule: (input: unknown) => Promise<OperationClassificationRule>;
  updateOperationClassificationRule: (id: string, input: unknown) => Promise<OperationClassificationRule>;
  activateOperationClassificationRule: (id: string) => Promise<OperationClassificationRule>;
  deactivateOperationClassificationRule: (id: string) => Promise<OperationClassificationRule>;
  resolveOperationClassificationRule: (input: unknown) => Promise<OperationClassificationRule | null>;
  compareXmlWithExisting: (fileId: string) => Promise<Record<string, unknown>>;
  mergeXmlIntoExisting: (fileId: string, decision: string) => Promise<FiscalDocumentDetail>;
  getFiscalDocumentMergeHistory: (fiscalDocumentId: string) => Promise<FiscalDocumentMergeHistory[]>;
  suggestChargePeriods: (input: unknown) => Promise<Array<{ periodicity: string; periodStart: string; periodEnd: string; label: string }>>;
  findEligibleChargeOperations: (input: unknown) => Promise<Operation[]>;
  getPartnerRateSummary: (input: unknown) => Promise<PartnerRateSummaryRow[]>;
  exportPartnerPeriodReport: (input: unknown) => Promise<boolean>;
  getPeriodComparison: (input: PeriodComparisonInput) => Promise<{ report: PeriodComparisonReport; svg: string }>;
  exportPeriodComparisonImage: (input: PeriodComparisonInput) => Promise<boolean>;
  copyPeriodComparisonImage: (input: PeriodComparisonInput) => Promise<void>;
  exportChargeControlWorkbook: (input: { chargeIds: string[]; filterDescription?: string }) => Promise<boolean>;
  printChargeControl: (input: { chargeIds: string[]; filterDescription?: string }) => Promise<boolean>;
  createClientChargeDraft: (input: unknown) => Promise<ClientChargeDetail>;
  reserveChargeOperations: (clientChargeId: string, operationIds: string[]) => Promise<ClientChargeDetail>;
  releaseChargeOperations: (clientChargeId: string, operationIds?: string[]) => Promise<ClientChargeDetail>;
  addChargeAdjustment: (input: unknown) => Promise<ClientChargeDetail>;
  removeChargeAdjustment: (id: string) => Promise<ClientChargeDetail>;
  applyChargeCredit: (input: unknown) => Promise<ClientChargeDetail>;
  submitClientChargeForReview: (id: string) => Promise<ClientChargeDetail>;
  issueClientCharge: (id: string) => Promise<ClientChargeDetail>;
  cancelClientCharge: (id: string, reason: string) => Promise<ClientChargeDetail>;
  deleteClientCharge: (id: string) => Promise<void>;
  listClientCharges: (filters?: { organizationId?: string; clientPartnerId?: string; status?: string; readOnly?: boolean }) => Promise<ClientCharge[]>;
  getClientCharge: (id: string) => Promise<ClientChargeDetail>;
  regenerateChargeDocuments: (id: string) => Promise<ClientChargeDetail>;
  nfeConsultSearch: (input: { search?: string | null; status?: "ALL" | "ACTIVE" | "CANCELED"; organizationId?: string | null; ownLegalEntityId?: string | null; periodStart?: string | null; periodEnd?: string | null; limit?: number }) => Promise<NfeConsultSearchResult>;
  nfeConsultDossier: (id: string) => Promise<NfeDossier>;
  nfeConsultDownloadXml: (id: string) => Promise<boolean>;
  nfeConsultDownloadDanfe: (id: string) => Promise<boolean>;
  nfeConsultDownloadAttachment: (id: string) => Promise<boolean>;
  nfeConsultDownloadDealDocument: (id: string) => Promise<boolean>;
  nfeConsultDownloadCollectorDocument: (id: string) => Promise<boolean>;
  nfeConsultDownloadZip: (id: string) => Promise<boolean>;
  nfeConsultAddAttachments: (input: { fiscalDocumentId: string; kind: FiscalDocumentAttachmentKind; notes?: string | null }) => Promise<FiscalDocumentAttachment[]>;
  nfeConsultRemoveAttachment: (input: { id: string; reason?: string | null }) => Promise<void>;
  linkMissingXmlCompanies: (input: { organizationId?: string | null; dryRun?: boolean }) => Promise<{ documents: number; linkedExisting: number; created: number; skipped: number; createdCompanies: string[] }>;
  removeDuplicateFiscalDocumentItems: (input: { fiscalDocumentId: string; dryRun?: boolean }) => Promise<{ fiscalDocumentId: string; documentNumber: string; status: "FIXED" | "WOULD_FIX" | "NOTHING" | "BLOCKED"; removedItems: number; removedOperations: number; reason: string | null }>;
  exportChargeCteSheet: (input: { chargeId: string; format: "pdf" | "xlsx" }) => Promise<boolean>;
  createChargeCteReceivable: (chargeId: string) => Promise<ClientChargeDetail>;
  exportChargePartnerVersion: (input: { chargeId: string; excludedOperationIds: string[]; excludedAdjustmentIds: string[]; internalRateCents: number | null; externalRateCents: number | null; companyRates?: Array<{ company: string; rateCents: number }>; clientName?: string | null; format: "pdf" | "xlsx" }) => Promise<boolean>;
  openChargeDocument: (input: { chargeId: string; kind: "pdf" | "image" }) => Promise<boolean>;
  listLedgerEntries: (filters: { organizationId: string; ownLegalEntityId?: string; clientPartnerId?: string; periodStart?: string | null; periodEnd?: string | null }) => Promise<ClientLedgerEntry[]>;
  createLedgerEntry: (input: unknown) => Promise<ClientLedgerEntry>;
  cancelLedgerEntry: (id: string, reason: string) => Promise<ClientLedgerEntry>;
  rescheduleLedgerEntry: (id: string, entryDate: string) => Promise<ClientLedgerEntry>;
  updateLedgerEntry: (input: { id: string; description: string; notes: string | null; amountCents: number; applyToFollowing?: boolean }) => Promise<{ updated: ClientLedgerEntry[]; skipped: number }>;
  createAdvance: (input: unknown) => Promise<ClientLedgerEntry>;
  createCredit: (input: unknown) => Promise<ClientLedgerEntry>;
  getAvailableCredits: (organizationId: string, ownLegalEntityId: string, clientPartnerId: string) => Promise<ClientLedgerEntry[]>;
  createClientPayment: (input: unknown) => Promise<ClientPayment>;
  allocateClientPayment: (input: unknown) => Promise<ClientChargeDetail>;
  cancelClientPayment: (id: string, reason: string) => Promise<ClientPayment>;
  generateClientPaymentReceipt: (id: string) => Promise<ClientPayment>;
  openClientPaymentReceipt: (input: { paymentId: string; kind: "pdf" | "image" }) => Promise<boolean>;
  getBillingSummary: (input: string | { organizationId: string; ownLegalEntityId?: string | null; includeAllCompanies?: boolean; periodStart?: string | null; periodEnd?: string | null }) => Promise<BillingSummary>;
  getDashboardAlerts: (input: { organizationId: string; ownLegalEntityId?: string | null }) => Promise<DashboardAlerts>;
  ignorePreviousPeriodBillingAlert: (input: { organizationId: string; ownLegalEntityId: string; clientPartnerId: string; periodStart: string; periodEnd: string; reason: string }) => Promise<DashboardAlerts>;
  listTransferReconciliations: (filters: { organizationId: string; clientPartnerId?: string; status?: "ALL" | "DRAFT" | "COMPLETED" | "CANCELLED" }) => Promise<TransferReconciliation[]>;
  listTransferReconciliationInvoices: (input: { organizationId: string; clientPartnerId: string; counterpartyRole?: "CLIENT" | "SUPPLIER"; reconciliationId?: string; partyDocuments?: string[] }) => Promise<TransferReconciliationAvailableInvoice[]>;
  getTransferReconciliation: (id: string) => Promise<TransferReconciliationDetail>;
  saveTransferReconciliation: (input: unknown) => Promise<TransferReconciliationDetail>;
  cancelTransferReconciliation: (id: string) => Promise<TransferReconciliationDetail>;
  deleteTransferReconciliation: (id: string) => Promise<void>;
  listTransferReconciliationClientBalances: (organizationId: string) => Promise<TransferReconciliationClientBalance[]>;
  listExpenseCategories: (organizationId: string) => Promise<ExpenseCategory[]>;
  createExpenseCategory: (input: unknown) => Promise<ExpenseCategory>;
  updateExpenseCategory: (id: string, input: unknown) => Promise<ExpenseCategory>;
  activateExpenseCategory: (id: string) => Promise<ExpenseCategory>;
  deactivateExpenseCategory: (id: string) => Promise<ExpenseCategory>;
  listCostCenters: (filters: { organizationId: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" }) => Promise<CostCenter[]>;
  createCostCenter: (input: unknown) => Promise<CostCenter>;
  updateCostCenter: (id: string, input: unknown) => Promise<CostCenter>;
  activateCostCenter: (id: string) => Promise<CostCenter>;
  deactivateCostCenter: (id: string) => Promise<CostCenter>;
  listFinancialAccounts: (filters: { organizationId: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" }) => Promise<FinancialAccount[]>;
  createFinancialAccount: (input: unknown) => Promise<FinancialAccount>;
  updateFinancialAccount: (id: string, input: unknown) => Promise<FinancialAccount>;
  activateFinancialAccount: (id: string) => Promise<FinancialAccount>;
  deactivateFinancialAccount: (id: string) => Promise<FinancialAccount>;
  listAccountsPayable: (filters: { organizationId: string; ownLegalEntityId?: string; status?: string; supplierPartnerId?: string; readOnly?: boolean }) => Promise<AccountPayable[]>;
  getAccountPayable: (id: string) => Promise<AccountPayableDetail>;
  listAccountPayableOperations: (accountPayableId: string) => Promise<AccountPayableOperation[]>;
  createAccountPayableDraft: (input: unknown) => Promise<AccountPayableDetail>;
  updateAccountPayable: (id: string, input: unknown) => Promise<AccountPayableDetail>;
  confirmAccountPayable: (id: string) => Promise<AccountPayableDetail>;
  duplicateAccountPayable: (id: string) => Promise<AccountPayableDetail>;
  findPossiblePayableDuplicates: (input: unknown) => Promise<AccountPayable[]>;
  addPayableAllocation: (input: unknown) => Promise<AccountPayableDetail>;
  removePayableAllocation: (id: string) => Promise<AccountPayableDetail>;
  contestAccountPayable: (id: string, reason: string) => Promise<AccountPayableDetail>;
  cancelAccountPayable: (id: string, reason: string) => Promise<AccountPayableDetail>;
  getSupplierPurchaseSummary: (input: unknown) => Promise<PartnerRateSummaryRow[]>;
  findEligiblePurchaseOperations: (input: unknown) => Promise<Operation[]>;
  generatePurchaseSettlement: (input: unknown) => Promise<AccountPayableDetail>;
  listPayableRecurringTemplates: (organizationId: string) => Promise<PayableRecurringTemplate[]>;
  createPayableRecurringTemplate: (input: unknown) => Promise<PayableRecurringTemplate>;
  previewPayableRecurringGeneration: (templateId: string, monthsAhead?: number) => Promise<Array<{ competenceDate: string; dueDate: string; amountCents: number | null; amountStatus: string }>>;
  generatePayableRecurringPeriod: (templateId: string, monthsAhead?: number, payment?: { plannedPaymentMethod?: string | null; pixKey?: string | null }) => Promise<AccountPayable[]>;
  createPayableInstallmentGroup: (input: unknown) => Promise<{ group: PayableInstallmentGroup; payables: AccountPayable[] }>;
  getPayableInstallmentGroup: (id: string) => Promise<PayableInstallmentGroup>;
  createPayablePayment: (input: unknown) => Promise<PayablePayment>;
  allocatePayablePayment: (input: unknown) => Promise<AccountPayableDetail>;
  cancelPayablePayment: (id: string, reason: string) => Promise<PayablePayment>;
  listPayablePayments: (filters: { organizationId: string; ownLegalEntityId?: string }) => Promise<PayablePayment[]>;
  getFinancialSummary: (organizationId: string) => Promise<FinancialSummary>;
  selectPayableAttachment: () => Promise<{ token: string; fileName: string; sizeBytes: number } | null>;
  addPayableAttachment: (input: { token: string; accountPayableId: string; attachmentType: string; description: string | null }) => Promise<PayableDocumentAttachment>;
  addPayablePaymentAttachment: (input: { token: string; payablePaymentId: string; attachmentType: string; description: string | null }) => Promise<PayableDocumentAttachment>;
  listPayableAttachments: (accountPayableId: string) => Promise<PayableDocumentAttachment[]>;
  listPayablePaymentAttachments: (payablePaymentId: string) => Promise<PayableDocumentAttachment[]>;
  openPayableAttachment: (id: string) => Promise<boolean>;
  removePayableAttachment: (id: string, reason: string | null) => Promise<PayableDocumentAttachment>;
  previewFinancialReport: (filters: unknown) => Promise<FinancialReportPreview>;
  generateFinancialReport: (input: unknown) => Promise<FinancialReportGeneration | null>;
  listFinancialReports: (filters: { organizationId: string; ownLegalEntityId?: string | null }) => Promise<FinancialReportGeneration[]>;
  openFinancialReport: (id: string) => Promise<boolean>;
  listDealConfirmations: (filters?: unknown) => Promise<DealConfirmation[]>;
  getDealConfirmation: (id: string) => Promise<DealConfirmationDetail>;
  createDealConfirmationDraft: (input: unknown) => Promise<DealConfirmationDetail>;
  createDealConfirmationFromOperations: (input: unknown) => Promise<DealConfirmationDetail>;
  createDealConfirmationFromFiscalDocuments: (input: unknown) => Promise<DealConfirmationDetail>;
  duplicateDealConfirmationAsDraft: (id: string) => Promise<DealConfirmationDetail>;
  deleteDealConfirmation: (id: string) => Promise<boolean>;
  updateDealConfirmationDraft: (id: string, input: unknown) => Promise<DealConfirmationDetail>;
  addDealConfirmationItem: (input: unknown) => Promise<DealConfirmationItem>;
  updateDealConfirmationItem: (id: string, input: unknown) => Promise<DealConfirmationItem>;
  removeDealConfirmationItem: (id: string) => Promise<DealConfirmationDetail>;
  addDealConfirmationParty: (input: unknown) => Promise<DealConfirmationParty>;
  updateDealConfirmationParty: (id: string, input: unknown) => Promise<DealConfirmationParty>;
  removeDealConfirmationParty: (id: string) => Promise<DealConfirmationDetail>;
  linkDealOperation: (dealConfirmationId: string, operationId: string) => Promise<DealConfirmationDetail>;
  unlinkDealOperation: (dealConfirmationId: string, operationId: string) => Promise<DealConfirmationDetail>;
  linkDealFiscalDocument: (dealConfirmationId: string, fiscalDocumentId: string) => Promise<DealConfirmationDetail>;
  unlinkDealFiscalDocument: (dealConfirmationId: string, fiscalDocumentId: string) => Promise<DealConfirmationDetail>;
  addDealConfirmationClause: (input: unknown) => Promise<DealConfirmationClause>;
  updateDealConfirmationClause: (id: string, input: unknown) => Promise<DealConfirmationClause>;
  removeDealConfirmationClause: (id: string) => Promise<DealConfirmationDetail>;
  reorderDealConfirmationClauses: (dealConfirmationId: string, clauseIds: string[]) => Promise<DealConfirmationDetail>;
  addDealPaymentTerm: (input: unknown) => Promise<DealPaymentTerm>;
  updateDealPaymentTerm: (id: string, input: unknown) => Promise<DealPaymentTerm>;
  removeDealPaymentTerm: (id: string) => Promise<DealConfirmationDetail>;
  addDealSigner: (input: unknown) => Promise<DealConfirmationSigner>;
  updateDealSigner: (id: string, input: unknown) => Promise<DealConfirmationSigner>;
  removeDealSigner: (id: string) => Promise<DealConfirmationDetail>;
  calculateDealTotals: (id: string) => Promise<{ totalQuantitySacksDecimal: string; totalCommercialAmountCents: number }>;
  validateDealForIssue: (id: string) => Promise<DealConfirmationDetail["pendingIssues"]>;
  submitDealConfirmationForReview: (id: string) => Promise<DealConfirmationDetail>;
  generateDealConfirmationPreview: (id: string, draftInput?: unknown) => Promise<DealConfirmationDetail | null>;
  issueDealConfirmation: (id: string, draftInput?: unknown, options?: { skipDigitalSignature?: boolean }) => Promise<DealConfirmationDetail | null>;
  markDealConfirmationSentForSignature: (id: string) => Promise<DealConfirmationDetail>;
  listLegalEntityCertificates: () => Promise<Array<{ legalEntityId: string; tradeName: string; legalName: string; cnpj: string | null; certificate: { legalEntityId: string; subjectName: string; cnpj: string | null; issuerName: string; validFrom: string; validTo: string; uploadedAt: string; uploadedBy: string | null } | null }>>;
  saveLegalEntityCertificate: (input: { legalEntityId: string; password: string }) => Promise<boolean>;
  removeLegalEntityCertificate: (legalEntityId: string) => Promise<void>;
  listReceivedContracts: (input: { organizationId: string; search?: string | null; ownLegalEntityId?: string | null }) => Promise<import("../../src/shared/types/domain.js").ReceivedContract[]>;
  getReceivedContract: (id: string) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>;
  createReceivedContract: (input: { organizationId: string; ownLegalEntityId: string; counterpartyName: string; contractNumber?: string | null; title?: string | null; contractDate: string; notes?: string | null }) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail | null>;
  updateReceivedContract: (input: { id: string; ownLegalEntityId?: string; counterpartyName?: string; contractNumber?: string | null; title?: string | null; contractDate?: string; notes?: string | null }) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>;
  deleteReceivedContract: (id: string) => Promise<void>;
  linkReceivedContractFiscalDocument: (input: { id: string; fiscalDocumentId: string }) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>;
  unlinkReceivedContractFiscalDocument: (input: { id: string; fiscalDocumentId: string }) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>;
  getReceivedContractPdfBytes: (input: { id: string; version?: "current" | "original" }) => Promise<string>;
  downloadReceivedContract: (input: { id: string; version?: "current" | "original" }) => Promise<boolean>;
  signReceivedContract: (input: { id: string; pageIndex: number; rect: { x: number; y: number; width: number; height: number } }) => Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>;
  importSignedDealConfirmationDocument: (id: string, input: unknown) => Promise<DealConfirmationDetail>;
  updateDealSignatureStatus: (id: string, signatureStatus: string) => Promise<DealConfirmationDetail>;
  cancelDealConfirmation: (id: string, reason: string) => Promise<DealConfirmationDetail>;
  replaceDealConfirmation: (id: string, reason: string) => Promise<DealConfirmationDetail>;
  listDealPendingIssues: (id: string) => Promise<DealConfirmationDetail["pendingIssues"]>;
  listDealConfirmationTemplates: (filters?: { organizationId?: string; ownLegalEntityId?: string; status?: "active" | "inactive" | "all" }) => Promise<DealConfirmationTemplate[]>;
  getDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  createDealConfirmationTemplate: (input: unknown) => Promise<DealConfirmationTemplate>;
  updateDealConfirmationTemplate: (id: string, input: unknown) => Promise<DealConfirmationTemplate>;
  duplicateDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  setDefaultDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  activateDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  deactivateDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  previewDealConfirmationTemplate: (id: string) => Promise<DealConfirmationTemplate>;
  listDealClauseTemplates: (organizationId: string) => Promise<DealClauseTemplate[]>;
  getDealClauseTemplate: (id: string) => Promise<DealClauseTemplate>;
  createDealClauseTemplate: (input: unknown) => Promise<DealClauseTemplate>;
  updateDealClauseTemplate: (id: string, input: unknown) => Promise<DealClauseTemplate>;
  duplicateDealClauseTemplate: (id: string) => Promise<DealClauseTemplate>;
  activateDealClauseTemplate: (id: string) => Promise<DealClauseTemplate>;
  deactivateDealClauseTemplate: (id: string) => Promise<DealClauseTemplate>;
  listDealDocumentVersions: (id: string) => Promise<DealConfirmationDocumentVersion[]>;
  getDealDocumentVersion: (id: string) => Promise<DealConfirmationDocumentVersion>;
  openDealDocument: (id: string) => Promise<boolean>;
  getDealDocumentBytes: (id: string) => Promise<string>;
  revealDealDocumentFolder: (id: string) => Promise<boolean>;
  validateSignedDealPdf: (id: string) => Promise<{ validPdfStored: boolean; cryptographicSignatureValidated: false; message: string }>;
  calculateDealDocumentHash: (id: string) => Promise<string>;
  previewDealConfirmationNumber: (organizationId: string, ownLegalEntityId: string) => Promise<string>;
  reserveDealConfirmationNumber: (organizationId: string, ownLegalEntityId: string) => Promise<string>;
  listDealConfirmationSequenceStatus: () => Promise<DealConfirmationSequenceStatus[]>;
  setDealConfirmationSequenceFloor: (ownLegalEntityId: string, floor: number) => Promise<DealConfirmationSequenceStatus>;
  setDealConfirmationSequenceFloorForAllEntities: (floor: number) => Promise<DealConfirmationSequenceStatus[]>;
  generateConfirmationReport: (input: unknown) => Promise<ConfirmationReportGeneration | null>;
  getDealConfirmationSummary: (input: unknown) => Promise<DealConfirmationSummary>;
  selectSignedDealPdf: () => Promise<{ token: string; fileName: string; sizeBytes: number } | null>;
}

const api: OperationsCafeApi = {
  authNeedsBootstrap: () => ipcRenderer.invoke(IPC_CHANNELS.authNeedsBootstrap) as Promise<boolean>,
  authCentralConnectionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.authCentralConnectionStatus) as Promise<{ configured: boolean }>,
  authBootstrapAdmin: (input) => ipcRenderer.invoke(IPC_CHANNELS.authBootstrapAdmin, input) as Promise<AuthSession>,
  authLogin: (input) => ipcRenderer.invoke(IPC_CHANNELS.authLogin, input) as Promise<AuthSession>,
  authCurrentSession: () => ipcRenderer.invoke(IPC_CHANNELS.authCurrentSession) as Promise<AuthSession | null>,
  authLock: () => ipcRenderer.invoke(IPC_CHANNELS.authLock) as Promise<AuthSession | null>,
  authUnlock: (password) => ipcRenderer.invoke(IPC_CHANNELS.authUnlock, password) as Promise<AuthSession>,
  authLogout: () => ipcRenderer.invoke(IPC_CHANNELS.authLogout) as Promise<void>,
  authChangePassword: (input) => ipcRenderer.invoke(IPC_CHANNELS.authChangePassword, input) as Promise<void>,
  askAssistant: (input) => ipcRenderer.invoke(IPC_CHANNELS.askAssistant, input) as Promise<AssistantChatResponse>,
  listUsers: () => ipcRenderer.invoke(IPC_CHANNELS.listUsers) as Promise<AppUser[]>,
  createUser: (input) => ipcRenderer.invoke(IPC_CHANNELS.createUser, input) as Promise<AppUser>,
  updateUser: (input) => ipcRenderer.invoke(IPC_CHANNELS.updateUser, input) as Promise<AppUser>,
  deleteUser: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteUser, id) as Promise<void>,
  listRoles: () => ipcRenderer.invoke(IPC_CHANNELS.listRoles) as Promise<AppRole[]>,
  listPermissions: () => ipcRenderer.invoke(IPC_CHANNELS.listPermissions) as Promise<AppPermission[]>,
  assignUserRole: (input) => ipcRenderer.invoke(IPC_CHANNELS.assignUserRole, input) as Promise<AppUser>,
  listAuditEvents: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listAuditEvents, filters) as Promise<AuditEvent[]>,
  verifyAuditChain: () => ipcRenderer.invoke(IPC_CHANNELS.verifyAuditChain) as Promise<AuditIntegrityResult>,
  listBackups: () => ipcRenderer.invoke(IPC_CHANNELS.listBackups) as Promise<BackupJob[]>,
  getBackup: (id) => ipcRenderer.invoke(IPC_CHANNELS.getBackup, id) as Promise<BackupJob>,
  estimateBackup: (backupType) => ipcRenderer.invoke(IPC_CHANNELS.estimateBackup, { backupType }) as Promise<{ estimatedFiles: number; estimatedBytes: number; documentCount: number }>,
  selectBackupDestination: () => ipcRenderer.invoke(IPC_CHANNELS.selectBackupDestination) as Promise<string | null>,
  createBackup: (input) => ipcRenderer.invoke(IPC_CHANNELS.createBackup, input) as Promise<BackupJob>,
  cancelBackup: (id) => ipcRenderer.invoke(IPC_CHANNELS.cancelBackup, id) as Promise<BackupJob>,
  verifyBackup: (input) => ipcRenderer.invoke(IPC_CHANNELS.verifyBackup, input) as Promise<BackupInspection>,
  protectBackup: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.protectBackup, { id, reason }) as Promise<BackupJob>,
  unprotectBackup: (id) => ipcRenderer.invoke(IPC_CHANNELS.unprotectBackup, id) as Promise<BackupJob>,
  deleteBackup: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteBackup, id) as Promise<BackupJob>,
  openBackupLocation: (id) => ipcRenderer.invoke(IPC_CHANNELS.openBackupLocation, id) as Promise<boolean>,
  getBackupSettings: () => ipcRenderer.invoke(IPC_CHANNELS.getBackupSettings) as Promise<BackupSettings>,
  updateBackupSettings: (input) => ipcRenderer.invoke(IPC_CHANNELS.updateBackupSettings, input) as Promise<BackupSettings>,
  runPendingBackup: () => ipcRenderer.invoke(IPC_CHANNELS.runPendingBackup) as Promise<BackupJob | null>,
  selectRestoreFile: () => ipcRenderer.invoke(IPC_CHANNELS.selectRestoreFile) as Promise<string | null>,
  inspectRestoreBackup: (path, password) => ipcRenderer.invoke(IPC_CHANNELS.inspectRestoreBackup, { path, password }) as Promise<BackupInspection>,
  validateRestoreBackup: (path, password) => ipcRenderer.invoke(IPC_CHANNELS.validateRestoreBackup, { path, password }) as Promise<BackupInspection>,
  executeRestore: (input) => ipcRenderer.invoke(IPC_CHANNELS.executeRestore, input) as Promise<unknown>,
  getRestoreStatus: () => ipcRenderer.invoke(IPC_CHANNELS.getRestoreStatus) as Promise<unknown>,
  cancelRestore: () => ipcRenderer.invoke(IPC_CHANNELS.cancelRestore) as Promise<boolean>,
  getIntegritySummary: () => ipcRenderer.invoke(IPC_CHANNELS.getIntegritySummary) as Promise<unknown>,
  runQuickIntegrityCheck: () => ipcRenderer.invoke(IPC_CHANNELS.runQuickIntegrityCheck) as Promise<unknown>,
  runFullIntegrityCheck: () => ipcRenderer.invoke(IPC_CHANNELS.runFullIntegrityCheck) as Promise<unknown>,
  checkDocumentIntegrity: () => ipcRenderer.invoke(IPC_CHANNELS.checkDocumentIntegrity) as Promise<unknown>,
  findOrphanFiles: () => ipcRenderer.invoke(IPC_CHANNELS.findOrphanFiles) as Promise<unknown>,
  generateIntegrityReport: () => ipcRenderer.invoke(IPC_CHANNELS.generateIntegrityReport) as Promise<unknown>,
  cleanupTemporaries: () => ipcRenderer.invoke(IPC_CHANNELS.cleanupTemporaries) as Promise<unknown>,
  listIntegrityHistory: () => ipcRenderer.invoke(IPC_CHANNELS.listIntegrityHistory) as Promise<unknown[]>,
  getBootstrapData: () => ipcRenderer.invoke(IPC_CHANNELS.getBootstrapData) as Promise<BootstrapData>,
  saveInstallationProfile: (profile) =>
    ipcRenderer.invoke(IPC_CHANNELS.saveInstallationProfile, profile) as Promise<InstallationProfile>,
  updateInstallationProfile: (profile) =>
    ipcRenderer.invoke(IPC_CHANNELS.updateInstallationProfile, profile) as Promise<InstallationProfile>,
  getActiveContext: () => ipcRenderer.invoke(IPC_CHANNELS.getActiveContext) as Promise<ActiveContext>,
  getDiagnostics: () => ipcRenderer.invoke(IPC_CHANNELS.getDiagnostics) as Promise<Diagnostics>,
  copyText: (text) => ipcRenderer.invoke(IPC_CHANNELS.copyText, text) as Promise<void>,
  getUpdateStatus: () => ipcRenderer.invoke(IPC_CHANNELS.getUpdateStatus) as Promise<UpdateStatus>,
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.checkForUpdates) as Promise<UpdateStatus>,
  quitAndInstallUpdate: () => ipcRenderer.invoke(IPC_CHANNELS.quitAndInstallUpdate) as Promise<null>,
  onUpdateStatusChanged: (listener) => {
    const channel = "app:updateStatusChanged";
    const handler = (_event: IpcRendererEvent, status: UpdateStatus): void => listener(status);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
  setActiveLegalEntity: (legalEntityId) =>
    ipcRenderer.invoke(IPC_CHANNELS.setActiveLegalEntity, legalEntityId) as Promise<InstallationProfile>,
  setActiveOrganization: (organizationId) =>
    ipcRenderer.invoke(IPC_CHANNELS.setActiveOrganization, organizationId) as Promise<InstallationProfile>,
  listOrganizations: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listOrganizations, filters) as Promise<OrganizationListItem[]>,
  getOrganization: (id) => ipcRenderer.invoke(IPC_CHANNELS.getOrganization, id) as Promise<Organization>,
  createOrganization: (input) => ipcRenderer.invoke(IPC_CHANNELS.createOrganization, input) as Promise<Organization>,
  updateOrganization: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateOrganization, { id, input }) as Promise<Organization>,
  activateOrganization: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateOrganization, id) as Promise<Organization>,
  deactivateOrganization: (id, replacementOrganizationId) =>
    ipcRenderer.invoke(IPC_CHANNELS.deactivateOrganization, { id, replacementOrganizationId }) as Promise<Organization>,
  deleteOrganization: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteOrganization, id) as Promise<null>,
  selectOrganizationBrandingAsset: (organizationId, kind) =>
    ipcRenderer.invoke(IPC_CHANNELS.selectOrganizationBrandingAsset, { organizationId, kind }) as Promise<Organization>,
  updateOrganizationColors: (organizationId, colors) =>
    ipcRenderer.invoke(IPC_CHANNELS.updateOrganizationColors, { organizationId, ...colors }) as Promise<Organization>,
  listLegalEntities: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listLegalEntities, filters) as Promise<LegalEntity[]>,
  getLegalEntity: (id) => ipcRenderer.invoke(IPC_CHANNELS.getLegalEntity, id) as Promise<LegalEntity>,
  createLegalEntity: (input) => ipcRenderer.invoke(IPC_CHANNELS.createLegalEntity, input) as Promise<LegalEntity>,
  updateLegalEntity: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateLegalEntity, { id, input }) as Promise<LegalEntity>,
  activateLegalEntity: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateLegalEntity, id) as Promise<LegalEntity>,
  deactivateLegalEntity: (id, replacementLegalEntityId) =>
    ipcRenderer.invoke(IPC_CHANNELS.deactivateLegalEntity, { id, replacementLegalEntityId }) as Promise<LegalEntity>,
  deleteLegalEntity: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteLegalEntity, id) as Promise<null>,
  listLocations: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listLocations, filters) as Promise<Location[]>,
  getLocation: (id) => ipcRenderer.invoke(IPC_CHANNELS.getLocation, id) as Promise<Location>,
  createLocation: (input) => ipcRenderer.invoke(IPC_CHANNELS.createLocation, input) as Promise<Location>,
  updateLocation: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateLocation, { id, input }) as Promise<Location>,
  activateLocation: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateLocation, id) as Promise<Location>,
  deactivateLocation: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateLocation, id) as Promise<Location>,
  listBusinessPartners: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listBusinessPartners, filters) as Promise<BusinessPartner[]>,
  getBusinessPartner: (id) => ipcRenderer.invoke(IPC_CHANNELS.getBusinessPartner, id) as Promise<BusinessPartner>,
  createBusinessPartner: (input) => ipcRenderer.invoke(IPC_CHANNELS.createBusinessPartner, input) as Promise<BusinessPartner>,
  updateBusinessPartner: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateBusinessPartner, { id, input }) as Promise<BusinessPartner>,
  deleteBusinessPartner: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteBusinessPartner, id) as Promise<void>,
  permanentlyDeleteBusinessPartner: (id) => ipcRenderer.invoke(IPC_CHANNELS.permanentlyDeleteBusinessPartner, id) as Promise<null>,
  activateBusinessPartner: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateBusinessPartner, id) as Promise<BusinessPartner>,
  deactivateBusinessPartner: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateBusinessPartner, id) as Promise<BusinessPartner>,
  addBusinessPartnerRole: (id, role) => ipcRenderer.invoke(IPC_CHANNELS.addBusinessPartnerRole, { id, role }) as Promise<BusinessPartner>,
  removeBusinessPartnerRole: (id, role) => ipcRenderer.invoke(IPC_CHANNELS.removeBusinessPartnerRole, { id, role }) as Promise<BusinessPartner>,
  listPartnerLegalEntities: (businessPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.listPartnerLegalEntities, businessPartnerId) as Promise<BusinessPartnerLegalEntity[]>,
  listPartnerLegalEntitiesForPartners: (businessPartnerIds) => ipcRenderer.invoke(IPC_CHANNELS.listPartnerLegalEntitiesForPartners, businessPartnerIds) as Promise<BusinessPartnerLegalEntity[]>,
  listInvoiceReceiptInvoices: (input) => ipcRenderer.invoke(IPC_CHANNELS.listInvoiceReceiptInvoices, input) as Promise<import("../../src/shared/types/domain.js").InvoiceReceiptInvoice[]>,
  getInvoiceReceiptDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.getInvoiceReceiptDraft, input) as Promise<import("../../src/shared/types/domain.js").InvoiceReceiptDraft>,
  exportInvoiceReceiptPdf: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportInvoiceReceiptPdf, input) as Promise<boolean>,
  listUnlinkedPartnerLegalEntities: (organizationId, search) => ipcRenderer.invoke(IPC_CHANNELS.listUnlinkedPartnerLegalEntities, { organizationId, search }) as Promise<BusinessPartnerLegalEntity[]>,
  resolveIssuerLegalEntityFromPartner: (organizationId, partnerLegalEntityId) => ipcRenderer.invoke(IPC_CHANNELS.resolveIssuerLegalEntityFromPartner, { organizationId, partnerLegalEntityId }) as Promise<LegalEntity>,
  createPartnerLegalEntity: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPartnerLegalEntity, input) as Promise<BusinessPartnerLegalEntity>,
  updatePartnerLegalEntity: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updatePartnerLegalEntity, { id, input }) as Promise<BusinessPartnerLegalEntity>,
  linkPartnerLegalEntity: (legalEntityId, businessPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.linkPartnerLegalEntity, { legalEntityId, businessPartnerId }) as Promise<BusinessPartnerLegalEntity>,
  unlinkPartnerLegalEntity: (legalEntityId, businessPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.unlinkPartnerLegalEntity, { legalEntityId, businessPartnerId }) as Promise<BusinessPartnerLegalEntity>,
  activatePartnerLegalEntity: (id) => ipcRenderer.invoke(IPC_CHANNELS.activatePartnerLegalEntity, id) as Promise<BusinessPartnerLegalEntity>,
  deactivatePartnerLegalEntity: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivatePartnerLegalEntity, id) as Promise<BusinessPartnerLegalEntity>,
  lookupCnpj: (cnpj) => ipcRenderer.invoke(IPC_CHANNELS.lookupCnpj, cnpj) as Promise<CnpjLookupResult>,
  listPartnerContacts: (businessPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.listPartnerContacts, businessPartnerId) as Promise<PartnerContact[]>,
  createPartnerContact: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPartnerContact, input) as Promise<PartnerContact>,
  updatePartnerContact: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updatePartnerContact, { id, input }) as Promise<PartnerContact>,
  activatePartnerContact: (id) => ipcRenderer.invoke(IPC_CHANNELS.activatePartnerContact, id) as Promise<PartnerContact>,
  deactivatePartnerContact: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivatePartnerContact, id) as Promise<PartnerContact>,
  listProducts: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listProducts, filters) as Promise<Product[]>,
  getProduct: (id) => ipcRenderer.invoke(IPC_CHANNELS.getProduct, id) as Promise<Product>,
  createProduct: (input) => ipcRenderer.invoke(IPC_CHANNELS.createProduct, input) as Promise<Product>,
  updateProduct: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateProduct, { id, input }) as Promise<Product>,
  activateProduct: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateProduct, id) as Promise<Product>,
  deactivateProduct: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateProduct, id) as Promise<Product>,
  permanentlyDeleteProduct: (id) => ipcRenderer.invoke(IPC_CHANNELS.permanentlyDeleteProduct, id) as Promise<null>,
  getBillingProfile: (businessPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.getBillingProfile, businessPartnerId) as Promise<ClientBillingProfile | null>,
  upsertBillingProfile: (input) => ipcRenderer.invoke(IPC_CHANNELS.upsertBillingProfile, input) as Promise<ClientBillingProfile>,
  activateBillingProfile: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateBillingProfile, id) as Promise<ClientBillingProfile>,
  deactivateBillingProfile: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateBillingProfile, id) as Promise<ClientBillingProfile>,
  listServiceRateRules: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listServiceRateRules, filters) as Promise<ServiceRateRule[]>,
  getServiceRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.getServiceRateRule, id) as Promise<ServiceRateRule>,
  createServiceRateRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.createServiceRateRule, input) as Promise<ServiceRateRule>,
  updateServiceRateRule: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateServiceRateRule, { id, input }) as Promise<ServiceRateRule>,
  deleteServiceRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteServiceRateRule, id) as Promise<void>,
  activateServiceRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateServiceRateRule, id) as Promise<ServiceRateRule>,
  deactivateServiceRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateServiceRateRule, id) as Promise<ServiceRateRule>,
  resolveServiceRateRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.resolveServiceRateRule, input) as Promise<ResolveRateResult>,
  listPurchaseRateRules: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listPurchaseRateRules, filters) as Promise<PurchaseRateRule[]>,
  getPurchaseRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.getPurchaseRateRule, id) as Promise<PurchaseRateRule>,
  createPurchaseRateRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPurchaseRateRule, input) as Promise<PurchaseRateRule>,
  updatePurchaseRateRule: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updatePurchaseRateRule, { id, input }) as Promise<PurchaseRateRule>,
  deletePurchaseRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.deletePurchaseRateRule, id) as Promise<void>,
  activatePurchaseRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.activatePurchaseRateRule, id) as Promise<PurchaseRateRule>,
  deactivatePurchaseRateRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivatePurchaseRateRule, id) as Promise<PurchaseRateRule>,
  resolvePurchaseRateRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.resolvePurchaseRateRule, input) as Promise<ResolveRateResult>,
  listFiscalDocuments: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listFiscalDocuments, filters) as Promise<FiscalDocument[]>,
  getFiscalDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.getFiscalDocument, id) as Promise<FiscalDocumentDetail>,
  getFiscalNumberingAudit: (input) => ipcRenderer.invoke(IPC_CHANNELS.getFiscalNumberingAudit, input) as ReturnType<OperationsCafeApi["getFiscalNumberingAudit"]>,
  listFiscalDocumentServiceSummaries: (ids) => ipcRenderer.invoke(IPC_CHANNELS.listFiscalDocumentServiceSummaries, ids) as Promise<Record<string, { sacks: string; rateCents: number | null; serviceCents: number; missingRate: boolean }>>,
  addFiscalDocumentReturn: (input) => ipcRenderer.invoke(IPC_CHANNELS.addFiscalDocumentReturn, input) as Promise<FiscalDocumentDetail>,
  deleteFiscalDocumentReturn: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteFiscalDocumentReturn, id) as Promise<FiscalDocumentDetail>,
  createFiscalDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.createFiscalDocument, input) as Promise<FiscalDocumentDetail>,
  updateFiscalDocument: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateFiscalDocument, { id, input }) as Promise<FiscalDocumentDetail>,
  deleteFiscalDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteFiscalDocument, id) as Promise<void>,
  completeFiscalDocumentTriangulation: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.completeFiscalDocumentTriangulation, { id, input }) as Promise<FiscalDocumentDetail>,
  addFiscalDocumentItem: (input) => ipcRenderer.invoke(IPC_CHANNELS.addFiscalDocumentItem, input) as Promise<FiscalDocumentItem>,
  listOperations: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listOperations, filters) as Promise<Operation[]>,
  addOperation: (input) => ipcRenderer.invoke(IPC_CHANNELS.addOperation, input) as Promise<Operation>,
  updateOperationManualRate: (id, manualRateValueCents, reason) =>
    ipcRenderer.invoke(IPC_CHANNELS.updateOperationManualRate, { id, manualRateValueCents, reason }) as Promise<Operation>,
  markLoanCollected: (id) => ipcRenderer.invoke(IPC_CHANNELS.markLoanCollected, id) as Promise<ClientLedgerEntry>,
  confirmFiscalDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.confirmFiscalDocument, id) as Promise<FiscalDocumentDetail>,
  cancelFiscalDocument: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelFiscalDocument, { id, reason }) as Promise<FiscalDocumentDetail>,
  getOperationalIndicators: (organizationId) =>
    ipcRenderer.invoke(IPC_CHANNELS.getOperationalIndicators, organizationId) as Promise<{
      documents: number;
      pending: number;
      confirmed: number;
      operations: number;
      sacksDecimal: string;
      fiscalAmountCents: number;
      serviceAmountCents: number;
      allCompaniesServiceAmountCents: number;
    }>,
  getMonthlyOperationTotals: (input) => ipcRenderer.invoke(IPC_CHANNELS.getMonthlyOperationTotals, input) as Promise<Array<{ month: number; sacksDecimal: string; amountCents: number; operationCount: number }>>,
  getPartnerPeriodSackSummary: (input) => ipcRenderer.invoke(IPC_CHANNELS.getPartnerPeriodSackSummary, input) as Promise<{ sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number }>,
  getCompanyPeriodSackSummary: (input) => ipcRenderer.invoke(IPC_CHANNELS.getCompanyPeriodSackSummary, input) as Promise<{ sacksDecimal: string; operationCount: number; documentCount: number; serviceAmountCents: number }>,
  listSkippedXmlNotes: (input) => ipcRenderer.invoke(IPC_CHANNELS.listSkippedXmlNotes, input) as Promise<import("../../src/shared/types/domain.js").SkippedXmlNote[]>,
  restoreSkippedXmlNote: (accessKey) => ipcRenderer.invoke(IPC_CHANNELS.restoreSkippedXmlNote, accessKey) as Promise<{ restored: number; collectorReopened: number; warning: string | null }>,
  listCompanyPeriodNotes: (input) => ipcRenderer.invoke(IPC_CHANNELS.listCompanyPeriodNotes, input) as Promise<import("../../src/shared/types/domain.js").CompanyPeriodNotesResult>,
  listWarehouseMovements: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listWarehouseMovements, filters) as Promise<WarehouseMovement[]>,
  getWarehouseSummary: (filters) => ipcRenderer.invoke(IPC_CHANNELS.getWarehouseSummary, filters) as Promise<WarehouseSummary>,
  reviewWarehouseMovement: (input) => ipcRenderer.invoke(IPC_CHANNELS.reviewWarehouseMovement, input) as Promise<WarehouseMovement>,
  createWarehouseAdjustment: (input) => ipcRenderer.invoke(IPC_CHANNELS.createWarehouseAdjustment, input) as Promise<WarehouseMovement>,
  selectSpreadsheetFile: () => ipcRenderer.invoke(IPC_CHANNELS.selectSpreadsheetFile) as Promise<WorkbookInspection | null>,
  inspectSpreadsheetWorkbook: (token) => ipcRenderer.invoke(IPC_CHANNELS.inspectSpreadsheetWorkbook, token) as Promise<WorkbookInspection>,
  previewSpreadsheetSheet: (input) => ipcRenderer.invoke(IPC_CHANNELS.previewSpreadsheetSheet, input) as Promise<SheetPreview>,
  listSpreadsheetMappingTemplates: (organizationId) =>
    ipcRenderer.invoke(IPC_CHANNELS.listSpreadsheetMappingTemplates, organizationId) as Promise<SpreadsheetMappingTemplate[]>,
  createSpreadsheetMappingTemplate: (input) => ipcRenderer.invoke(IPC_CHANNELS.createSpreadsheetMappingTemplate, input) as Promise<SpreadsheetMappingTemplate>,
  updateSpreadsheetMappingTemplate: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateSpreadsheetMappingTemplate, { id, input }) as Promise<SpreadsheetMappingTemplate>,
  duplicateSpreadsheetMappingTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.duplicateSpreadsheetMappingTemplate, id) as Promise<SpreadsheetMappingTemplate>,
  activateSpreadsheetMappingTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateSpreadsheetMappingTemplate, id) as Promise<SpreadsheetMappingTemplate>,
  deactivateSpreadsheetMappingTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateSpreadsheetMappingTemplate, id) as Promise<SpreadsheetMappingTemplate>,
  createSpreadsheetImportDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.createSpreadsheetImportDraft, input) as Promise<SpreadsheetImportJob>,
  validateSpreadsheetImportRows: (input) => ipcRenderer.invoke(IPC_CHANNELS.validateSpreadsheetImportRows, input) as Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>,
  executeSpreadsheetImport: (input) => ipcRenderer.invoke(IPC_CHANNELS.executeSpreadsheetImport, input) as Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>,
  getSpreadsheetImportJob: (id) => ipcRenderer.invoke(IPC_CHANNELS.getSpreadsheetImportJob, id) as Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>,
  listSpreadsheetImportJobs: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listSpreadsheetImportJobs, organizationId) as Promise<SpreadsheetImportJob[]>,
  cancelSpreadsheetImportJob: (id) => ipcRenderer.invoke(IPC_CHANNELS.cancelSpreadsheetImportJob, id) as Promise<SpreadsheetImportJob>,
  revertSpreadsheetImportJob: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.revertSpreadsheetImportJob, { id, reason }) as Promise<{ job: SpreadsheetImportJob; rows: SpreadsheetImportRow[] }>,
  listPartnerAliases: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listPartnerAliases, organizationId) as Promise<PartnerAlias[]>,
  createPartnerAlias: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPartnerAlias, input) as Promise<PartnerAlias>,
  deactivatePartnerAlias: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivatePartnerAlias, id) as Promise<PartnerAlias>,
  resolvePartnerAlias: (organizationId, value) => ipcRenderer.invoke(IPC_CHANNELS.resolvePartnerAlias, { organizationId, value }) as Promise<PartnerAlias | null>,
  selectXmlFile: () => ipcRenderer.invoke(IPC_CHANNELS.selectXmlFile) as Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>,
  selectXmlFiles: () => ipcRenderer.invoke(IPC_CHANNELS.selectXmlFiles) as Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>,
  selectXmlFolder: (includeSubfolders) => ipcRenderer.invoke(IPC_CHANNELS.selectXmlFolder, { includeSubfolders }) as Promise<{ folder: string | null; files: Array<{ token: string; fileName: string; sizeBytes: number }> }>,
  getVulpeDevStatus: () => ipcRenderer.invoke(IPC_CHANNELS.getVulpeDevStatus) as Promise<{ available: boolean; sources: Array<{ source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL"; label: string; available: boolean }>; collectors: CollectorMonitorStatus[]; collectorMonitorError: string | null }>,
  sendCollectorCommand: (input) => ipcRenderer.invoke(IPC_CHANNELS.sendCollectorCommand, input) as Promise<{ id: string; status: "PENDING"; command: string }>,
  getPendingCollectorNotes: () => ipcRenderer.invoke(IPC_CHANNELS.getPendingCollectorNotes) as Promise<{ emitted: number; inbound: number; periodStart: string; periodEnd: string } | null>,
  scanVulpeDevXml: (input) => ipcRenderer.invoke(IPC_CHANNELS.scanVulpeDevXml, input) as Promise<{
    source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL";
    label: string;
    direction: "INBOUND" | "OUTBOUND" | "BOTH";
    period: string;
    periodStart: string;
    periodEnd: string;
    authorized: number;
    alreadyImported: number;
    pendingReview: number;
    ignored: number;
    ignoredByUser: number;
    cancellationEvents: number;
    cancellationsAlreadyApplied: number;
    canceledInvoicesHidden: number;
    files: Array<{ token: string; fileName: string; sizeBytes: number; suggestedPartnerName?: string | null }>;
  }>,
  registerDroppedXmlFiles: (paths) => ipcRenderer.invoke(IPC_CHANNELS.registerDroppedXmlFiles, { paths }) as Promise<Array<{ token: string; fileName: string; sizeBytes: number }>>,
  getDroppedFilePaths: (files) => files.map((file) => webUtils.getPathForFile(file)).filter((path) => path.length > 0),
  inspectXmlFiles: (tokens) => ipcRenderer.invoke(IPC_CHANNELS.inspectXmlFiles, tokens) as Promise<XmlFileInspection[]>,
  createXmlImportDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.createXmlImportDraft, input) as Promise<XmlImportJob>,
  addXmlImportFiles: (input) => ipcRenderer.invoke(IPC_CHANNELS.addXmlImportFiles, input) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  updateXmlImportSettings: (id, settings) => ipcRenderer.invoke(IPC_CHANNELS.updateXmlImportSettings, { id, settings }) as Promise<XmlImportJob>,
  validateXmlImportJob: (id) => ipcRenderer.invoke(IPC_CHANNELS.validateXmlImportJob, id) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  updateXmlImportFileResolution: (id, resolution) => ipcRenderer.invoke(IPC_CHANNELS.updateXmlImportFileResolution, { id, resolution }) as Promise<XmlImportFile>,
  applyXmlBulkResolution: (jobId, fileIds, resolution) => ipcRenderer.invoke(IPC_CHANNELS.applyXmlBulkResolution, { jobId, fileIds, resolution }) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  executeXmlImportJob: (input) => ipcRenderer.invoke(IPC_CHANNELS.executeXmlImportJob, input) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  setXmlImportFileDeferred: (input) => ipcRenderer.invoke(IPC_CHANNELS.setXmlImportFileDeferred, input) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  getXmlImportJobProgress: (id) => ipcRenderer.invoke(IPC_CHANNELS.getXmlImportJobProgress, id) as Promise<XmlImportJob>,
  listXmlImportJobs: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listXmlImportJobs, organizationId) as Promise<XmlImportJob[]>,
  getXmlImportJob: (id) => ipcRenderer.invoke(IPC_CHANNELS.getXmlImportJob, id) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  cancelXmlImportJob: (id) => ipcRenderer.invoke(IPC_CHANNELS.cancelXmlImportJob, id) as Promise<XmlImportJob>,
  revertXmlImportJob: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.revertXmlImportJob, { id, reason }) as Promise<{ job: XmlImportJob; files: XmlImportFile[] }>,
  listFiscalDocumentEvents: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listFiscalDocumentEvents, organizationId) as Promise<FiscalDocumentEvent[]>,
  getFiscalDocumentEvent: (id) => ipcRenderer.invoke(IPC_CHANNELS.getFiscalDocumentEvent, id) as Promise<FiscalDocumentEvent>,
  linkPendingFiscalDocumentEvents: (accessKey) => ipcRenderer.invoke(IPC_CHANNELS.linkPendingFiscalDocumentEvents, accessKey) as Promise<number>,
  listProductAliases: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listProductAliases, organizationId) as Promise<ProductAlias[]>,
  createProductAlias: (input) => ipcRenderer.invoke(IPC_CHANNELS.createProductAlias, input) as Promise<ProductAlias>,
  updateProductAlias: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateProductAlias, { id, input }) as Promise<ProductAlias>,
  activateProductAlias: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateProductAlias, id) as Promise<ProductAlias>,
  deactivateProductAlias: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateProductAlias, id) as Promise<ProductAlias>,
  resolveProductAlias: (organizationId, criteria) => ipcRenderer.invoke(IPC_CHANNELS.resolveProductAlias, { organizationId, criteria }) as Promise<ProductAlias | null>,
  listOperationClassificationRules: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listOperationClassificationRules, organizationId) as Promise<OperationClassificationRule[]>,
  createOperationClassificationRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.createOperationClassificationRule, input) as Promise<OperationClassificationRule>,
  updateOperationClassificationRule: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateOperationClassificationRule, { id, input }) as Promise<OperationClassificationRule>,
  activateOperationClassificationRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateOperationClassificationRule, id) as Promise<OperationClassificationRule>,
  deactivateOperationClassificationRule: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateOperationClassificationRule, id) as Promise<OperationClassificationRule>,
  resolveOperationClassificationRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.resolveOperationClassificationRule, input) as Promise<OperationClassificationRule | null>,
  compareXmlWithExisting: (fileId) => ipcRenderer.invoke(IPC_CHANNELS.compareXmlWithExisting, fileId) as Promise<Record<string, unknown>>,
  mergeXmlIntoExisting: (fileId, decision) => ipcRenderer.invoke(IPC_CHANNELS.mergeXmlIntoExisting, { fileId, decision }) as Promise<FiscalDocumentDetail>,
  getFiscalDocumentMergeHistory: (fiscalDocumentId) => ipcRenderer.invoke(IPC_CHANNELS.getFiscalDocumentMergeHistory, fiscalDocumentId) as Promise<FiscalDocumentMergeHistory[]>,
  suggestChargePeriods: (input) => ipcRenderer.invoke(IPC_CHANNELS.suggestChargePeriods, input) as Promise<Array<{ periodicity: string; periodStart: string; periodEnd: string; label: string }>>,
  findEligibleChargeOperations: (input) => ipcRenderer.invoke(IPC_CHANNELS.findEligibleChargeOperations, input) as Promise<Operation[]>,
  getPartnerRateSummary: (input) => ipcRenderer.invoke(IPC_CHANNELS.getPartnerRateSummary, input) as Promise<PartnerRateSummaryRow[]>,
  exportPartnerPeriodReport: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportPartnerPeriodReport, input) as Promise<boolean>,
  getPeriodComparison: (input) => ipcRenderer.invoke(IPC_CHANNELS.getPeriodComparison, input) as Promise<{ report: PeriodComparisonReport; svg: string }>,
  exportPeriodComparisonImage: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportPeriodComparisonImage, input) as Promise<boolean>,
  copyPeriodComparisonImage: (input) => ipcRenderer.invoke(IPC_CHANNELS.copyPeriodComparisonImage, input) as Promise<void>,
  exportChargeControlWorkbook: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportChargeControlWorkbook, input) as Promise<boolean>,
  printChargeControl: (input) => ipcRenderer.invoke(IPC_CHANNELS.printChargeControl, input) as Promise<boolean>,
  createClientChargeDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.createClientChargeDraft, input) as Promise<ClientChargeDetail>,
  reserveChargeOperations: (clientChargeId, operationIds) => ipcRenderer.invoke(IPC_CHANNELS.reserveChargeOperations, { clientChargeId, operationIds }) as Promise<ClientChargeDetail>,
  releaseChargeOperations: (clientChargeId, operationIds) => ipcRenderer.invoke(IPC_CHANNELS.releaseChargeOperations, { clientChargeId, operationIds }) as Promise<ClientChargeDetail>,
  addChargeAdjustment: (input) => ipcRenderer.invoke(IPC_CHANNELS.addChargeAdjustment, input) as Promise<ClientChargeDetail>,
  removeChargeAdjustment: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeChargeAdjustment, id) as Promise<ClientChargeDetail>,
  applyChargeCredit: (input) => ipcRenderer.invoke(IPC_CHANNELS.applyChargeCredit, input) as Promise<ClientChargeDetail>,
  submitClientChargeForReview: (id) => ipcRenderer.invoke(IPC_CHANNELS.submitClientChargeForReview, id) as Promise<ClientChargeDetail>,
  issueClientCharge: (id) => ipcRenderer.invoke(IPC_CHANNELS.issueClientCharge, id) as Promise<ClientChargeDetail>,
  cancelClientCharge: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelClientCharge, { id, reason }) as Promise<ClientChargeDetail>,
  deleteClientCharge: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteClientCharge, id) as Promise<void>,
  listClientCharges: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listClientCharges, filters) as Promise<ClientCharge[]>,
  getClientCharge: (id) => ipcRenderer.invoke(IPC_CHANNELS.getClientCharge, id) as Promise<ClientChargeDetail>,
  regenerateChargeDocuments: (id) => ipcRenderer.invoke(IPC_CHANNELS.regenerateChargeDocuments, id) as Promise<ClientChargeDetail>,
  nfeConsultSearch: (input) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultSearch, input) as Promise<NfeConsultSearchResult>,
  nfeConsultDossier: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDossier, id) as Promise<NfeDossier>,
  nfeConsultDownloadXml: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadXml, id) as Promise<boolean>,
  nfeConsultDownloadDanfe: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadDanfe, id) as Promise<boolean>,
  nfeConsultDownloadAttachment: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadAttachment, id) as Promise<boolean>,
  nfeConsultDownloadDealDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadDealDocument, id) as Promise<boolean>,
  nfeConsultDownloadCollectorDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadCollectorDocument, id) as Promise<boolean>,
  nfeConsultDownloadZip: (id) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultDownloadZip, id) as Promise<boolean>,
  nfeConsultAddAttachments: (input) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultAddAttachments, input) as Promise<FiscalDocumentAttachment[]>,
  nfeConsultRemoveAttachment: (input) => ipcRenderer.invoke(IPC_CHANNELS.nfeConsultRemoveAttachment, input) as Promise<void>,
  linkMissingXmlCompanies: (input) => ipcRenderer.invoke(IPC_CHANNELS.linkMissingXmlCompanies, input) as Promise<{ documents: number; linkedExisting: number; created: number; skipped: number; createdCompanies: string[] }>,
  removeDuplicateFiscalDocumentItems: (input) => ipcRenderer.invoke(IPC_CHANNELS.removeDuplicateFiscalDocumentItems, input) as Promise<{ fiscalDocumentId: string; documentNumber: string; status: "FIXED" | "WOULD_FIX" | "NOTHING" | "BLOCKED"; removedItems: number; removedOperations: number; reason: string | null }>,
  exportChargeCteSheet: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportChargeCteSheet, input) as Promise<boolean>,
  createChargeCteReceivable: (chargeId) => ipcRenderer.invoke(IPC_CHANNELS.createChargeCteReceivable, chargeId) as Promise<ClientChargeDetail>,
  exportChargePartnerVersion: (input) => ipcRenderer.invoke(IPC_CHANNELS.exportChargePartnerVersion, input) as Promise<boolean>,
  openChargeDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.openChargeDocument, input) as Promise<boolean>,
  listLedgerEntries: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listLedgerEntries, filters) as Promise<ClientLedgerEntry[]>,
  createLedgerEntry: (input) => ipcRenderer.invoke(IPC_CHANNELS.createLedgerEntry, input) as Promise<ClientLedgerEntry>,
  cancelLedgerEntry: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelLedgerEntry, { id, reason }) as Promise<ClientLedgerEntry>,
  rescheduleLedgerEntry: (id, entryDate) => ipcRenderer.invoke(IPC_CHANNELS.rescheduleLedgerEntry, { id, entryDate }) as Promise<ClientLedgerEntry>,
  updateLedgerEntry: (input) => ipcRenderer.invoke(IPC_CHANNELS.updateLedgerEntry, input) as Promise<{ updated: ClientLedgerEntry[]; skipped: number }>,
  createAdvance: (input) => ipcRenderer.invoke(IPC_CHANNELS.createAdvance, input) as Promise<ClientLedgerEntry>,
  createCredit: (input) => ipcRenderer.invoke(IPC_CHANNELS.createCredit, input) as Promise<ClientLedgerEntry>,
  getAvailableCredits: (organizationId, ownLegalEntityId, clientPartnerId) => ipcRenderer.invoke(IPC_CHANNELS.getAvailableCredits, { organizationId, ownLegalEntityId, clientPartnerId }) as Promise<ClientLedgerEntry[]>,
  createClientPayment: (input) => ipcRenderer.invoke(IPC_CHANNELS.createClientPayment, input) as Promise<ClientPayment>,
  allocateClientPayment: (input) => ipcRenderer.invoke(IPC_CHANNELS.allocateClientPayment, input) as Promise<ClientChargeDetail>,
  cancelClientPayment: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelClientPayment, { id, reason }) as Promise<ClientPayment>,
  generateClientPaymentReceipt: (id) => ipcRenderer.invoke(IPC_CHANNELS.generateClientPaymentReceipt, id) as Promise<ClientPayment>,
  openClientPaymentReceipt: (input) => ipcRenderer.invoke(IPC_CHANNELS.openClientPaymentReceipt, input) as Promise<boolean>,
  getBillingSummary: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.getBillingSummary, organizationId) as Promise<BillingSummary>,
  getDashboardAlerts: (input) => ipcRenderer.invoke(IPC_CHANNELS.getDashboardAlerts, input) as Promise<DashboardAlerts>,
  ignorePreviousPeriodBillingAlert: (input) => ipcRenderer.invoke(IPC_CHANNELS.ignorePreviousPeriodBillingAlert, input) as Promise<DashboardAlerts>,
  listTransferReconciliations: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listTransferReconciliations, filters) as Promise<TransferReconciliation[]>,
  listTransferReconciliationInvoices: (input) => ipcRenderer.invoke(IPC_CHANNELS.listTransferReconciliationInvoices, input) as Promise<TransferReconciliationAvailableInvoice[]>,
  getTransferReconciliation: (id) => ipcRenderer.invoke(IPC_CHANNELS.getTransferReconciliation, id) as Promise<TransferReconciliationDetail>,
  saveTransferReconciliation: (input) => ipcRenderer.invoke(IPC_CHANNELS.saveTransferReconciliation, input) as Promise<TransferReconciliationDetail>,
  cancelTransferReconciliation: (id) => ipcRenderer.invoke(IPC_CHANNELS.cancelTransferReconciliation, id) as Promise<TransferReconciliationDetail>,
  deleteTransferReconciliation: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteTransferReconciliation, id) as Promise<void>,
  listTransferReconciliationClientBalances: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listTransferReconciliationClientBalances, organizationId) as Promise<TransferReconciliationClientBalance[]>,
  listExpenseCategories: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listExpenseCategories, organizationId) as Promise<ExpenseCategory[]>,
  createExpenseCategory: (input) => ipcRenderer.invoke(IPC_CHANNELS.createExpenseCategory, input) as Promise<ExpenseCategory>,
  updateExpenseCategory: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateExpenseCategory, { id, input }) as Promise<ExpenseCategory>,
  activateExpenseCategory: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateExpenseCategory, id) as Promise<ExpenseCategory>,
  deactivateExpenseCategory: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateExpenseCategory, id) as Promise<ExpenseCategory>,
  listCostCenters: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listCostCenters, filters) as Promise<CostCenter[]>,
  createCostCenter: (input) => ipcRenderer.invoke(IPC_CHANNELS.createCostCenter, input) as Promise<CostCenter>,
  updateCostCenter: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateCostCenter, { id, input }) as Promise<CostCenter>,
  activateCostCenter: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateCostCenter, id) as Promise<CostCenter>,
  deactivateCostCenter: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateCostCenter, id) as Promise<CostCenter>,
  listFinancialAccounts: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listFinancialAccounts, filters) as Promise<FinancialAccount[]>,
  createFinancialAccount: (input) => ipcRenderer.invoke(IPC_CHANNELS.createFinancialAccount, input) as Promise<FinancialAccount>,
  updateFinancialAccount: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateFinancialAccount, { id, input }) as Promise<FinancialAccount>,
  activateFinancialAccount: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateFinancialAccount, id) as Promise<FinancialAccount>,
  deactivateFinancialAccount: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateFinancialAccount, id) as Promise<FinancialAccount>,
  listAccountsPayable: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listAccountsPayable, filters) as Promise<AccountPayable[]>,
  getAccountPayable: (id) => ipcRenderer.invoke(IPC_CHANNELS.getAccountPayable, id) as Promise<AccountPayableDetail>,
  listAccountPayableOperations: (accountPayableId) => ipcRenderer.invoke(IPC_CHANNELS.listAccountPayableOperations, accountPayableId) as Promise<AccountPayableOperation[]>,
  createAccountPayableDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.createAccountPayableDraft, input) as Promise<AccountPayableDetail>,
  updateAccountPayable: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateAccountPayable, { id, input }) as Promise<AccountPayableDetail>,
  confirmAccountPayable: (id) => ipcRenderer.invoke(IPC_CHANNELS.confirmAccountPayable, id) as Promise<AccountPayableDetail>,
  duplicateAccountPayable: (id) => ipcRenderer.invoke(IPC_CHANNELS.duplicateAccountPayable, id) as Promise<AccountPayableDetail>,
  findPossiblePayableDuplicates: (input) => ipcRenderer.invoke(IPC_CHANNELS.findPossiblePayableDuplicates, input) as Promise<AccountPayable[]>,
  addPayableAllocation: (input) => ipcRenderer.invoke(IPC_CHANNELS.addPayableAllocation, input) as Promise<AccountPayableDetail>,
  removePayableAllocation: (id) => ipcRenderer.invoke(IPC_CHANNELS.removePayableAllocation, id) as Promise<AccountPayableDetail>,
  contestAccountPayable: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.contestAccountPayable, { id, reason }) as Promise<AccountPayableDetail>,
  cancelAccountPayable: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelAccountPayable, { id, reason }) as Promise<AccountPayableDetail>,
  getSupplierPurchaseSummary: (input) => ipcRenderer.invoke(IPC_CHANNELS.getSupplierPurchaseSummary, input) as Promise<PartnerRateSummaryRow[]>,
  findEligiblePurchaseOperations: (input) => ipcRenderer.invoke(IPC_CHANNELS.findEligiblePurchaseOperations, input) as Promise<Operation[]>,
  generatePurchaseSettlement: (input) => ipcRenderer.invoke(IPC_CHANNELS.generatePurchaseSettlement, input) as Promise<AccountPayableDetail>,
  listPayableRecurringTemplates: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listPayableRecurringTemplates, organizationId) as Promise<PayableRecurringTemplate[]>,
  createPayableRecurringTemplate: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPayableRecurringTemplate, input) as Promise<PayableRecurringTemplate>,
  previewPayableRecurringGeneration: (templateId, monthsAhead) => ipcRenderer.invoke(IPC_CHANNELS.previewPayableRecurringGeneration, { templateId, monthsAhead }) as Promise<Array<{ competenceDate: string; dueDate: string; amountCents: number | null; amountStatus: string }>>,
  generatePayableRecurringPeriod: (templateId, monthsAhead, payment) => ipcRenderer.invoke(IPC_CHANNELS.generatePayableRecurringPeriod, { templateId, monthsAhead, ...(payment ?? {}) }) as Promise<AccountPayable[]>,
  createPayableInstallmentGroup: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPayableInstallmentGroup, input) as Promise<{ group: PayableInstallmentGroup; payables: AccountPayable[] }>,
  getPayableInstallmentGroup: (id) => ipcRenderer.invoke(IPC_CHANNELS.getPayableInstallmentGroup, id) as Promise<PayableInstallmentGroup>,
  createPayablePayment: (input) => ipcRenderer.invoke(IPC_CHANNELS.createPayablePayment, input) as Promise<PayablePayment>,
  allocatePayablePayment: (input) => ipcRenderer.invoke(IPC_CHANNELS.allocatePayablePayment, input) as Promise<AccountPayableDetail>,
  cancelPayablePayment: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelPayablePayment, { id, reason }) as Promise<PayablePayment>,
  listPayablePayments: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listPayablePayments, filters) as Promise<PayablePayment[]>,
  getFinancialSummary: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.getFinancialSummary, organizationId) as Promise<FinancialSummary>,
  selectPayableAttachment: () => ipcRenderer.invoke(IPC_CHANNELS.selectPayableAttachment) as Promise<{ token: string; fileName: string; sizeBytes: number } | null>,
  addPayableAttachment: (input) => ipcRenderer.invoke(IPC_CHANNELS.addPayableAttachment, input) as Promise<PayableDocumentAttachment>,
  addPayablePaymentAttachment: (input) => ipcRenderer.invoke(IPC_CHANNELS.addPayablePaymentAttachment, input) as Promise<PayableDocumentAttachment>,
  listPayableAttachments: (accountPayableId) => ipcRenderer.invoke(IPC_CHANNELS.listPayableAttachments, accountPayableId) as Promise<PayableDocumentAttachment[]>,
  listPayablePaymentAttachments: (payablePaymentId) => ipcRenderer.invoke(IPC_CHANNELS.listPayablePaymentAttachments, payablePaymentId) as Promise<PayableDocumentAttachment[]>,
  openPayableAttachment: (id) => ipcRenderer.invoke(IPC_CHANNELS.openPayableAttachment, id) as Promise<boolean>,
  removePayableAttachment: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.removePayableAttachment, { id, reason }) as Promise<PayableDocumentAttachment>,
  previewFinancialReport: (filters) => ipcRenderer.invoke(IPC_CHANNELS.previewFinancialReport, filters) as Promise<FinancialReportPreview>,
  generateFinancialReport: (input) => ipcRenderer.invoke(IPC_CHANNELS.generateFinancialReport, input) as Promise<FinancialReportGeneration | null>,
  listFinancialReports: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listFinancialReports, filters) as Promise<FinancialReportGeneration[]>,
  openFinancialReport: (id) => ipcRenderer.invoke(IPC_CHANNELS.openFinancialReport, id) as Promise<boolean>,
  listDealConfirmations: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listDealConfirmations, filters) as Promise<DealConfirmation[]>,
  getDealConfirmation: (id) => ipcRenderer.invoke(IPC_CHANNELS.getDealConfirmation, id) as Promise<DealConfirmationDetail>,
  createDealConfirmationDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.createDealConfirmationDraft, input) as Promise<DealConfirmationDetail>,
  createDealConfirmationFromOperations: (input) => ipcRenderer.invoke(IPC_CHANNELS.createDealConfirmationFromOperations, input) as Promise<DealConfirmationDetail>,
  createDealConfirmationFromFiscalDocuments: (input) => ipcRenderer.invoke(IPC_CHANNELS.createDealConfirmationFromFiscalDocuments, input) as Promise<DealConfirmationDetail>,
  duplicateDealConfirmationAsDraft: (id) => ipcRenderer.invoke(IPC_CHANNELS.duplicateDealConfirmationAsDraft, id) as Promise<DealConfirmationDetail>,
  deleteDealConfirmation: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteDealConfirmation, id) as Promise<boolean>,
  updateDealConfirmationDraft: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealConfirmationDraft, { id, input }) as Promise<DealConfirmationDetail>,
  addDealConfirmationItem: (input) => ipcRenderer.invoke(IPC_CHANNELS.addDealConfirmationItem, input) as Promise<DealConfirmationItem>,
  updateDealConfirmationItem: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealConfirmationItem, { id, input }) as Promise<DealConfirmationItem>,
  removeDealConfirmationItem: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeDealConfirmationItem, id) as Promise<DealConfirmationDetail>,
  addDealConfirmationParty: (input) => ipcRenderer.invoke(IPC_CHANNELS.addDealConfirmationParty, input) as Promise<DealConfirmationParty>,
  updateDealConfirmationParty: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealConfirmationParty, { id, input }) as Promise<DealConfirmationParty>,
  removeDealConfirmationParty: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeDealConfirmationParty, id) as Promise<DealConfirmationDetail>,
  linkDealOperation: (dealConfirmationId, operationId) => ipcRenderer.invoke(IPC_CHANNELS.linkDealOperation, { dealConfirmationId, operationId }) as Promise<DealConfirmationDetail>,
  unlinkDealOperation: (dealConfirmationId, operationId) => ipcRenderer.invoke(IPC_CHANNELS.unlinkDealOperation, { dealConfirmationId, operationId }) as Promise<DealConfirmationDetail>,
  linkDealFiscalDocument: (dealConfirmationId, fiscalDocumentId) => ipcRenderer.invoke(IPC_CHANNELS.linkDealFiscalDocument, { dealConfirmationId, fiscalDocumentId }) as Promise<DealConfirmationDetail>,
  unlinkDealFiscalDocument: (dealConfirmationId, fiscalDocumentId) => ipcRenderer.invoke(IPC_CHANNELS.unlinkDealFiscalDocument, { dealConfirmationId, fiscalDocumentId }) as Promise<DealConfirmationDetail>,
  addDealConfirmationClause: (input) => ipcRenderer.invoke(IPC_CHANNELS.addDealConfirmationClause, input) as Promise<DealConfirmationClause>,
  updateDealConfirmationClause: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealConfirmationClause, { id, input }) as Promise<DealConfirmationClause>,
  removeDealConfirmationClause: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeDealConfirmationClause, id) as Promise<DealConfirmationDetail>,
  reorderDealConfirmationClauses: (dealConfirmationId, clauseIds) => ipcRenderer.invoke(IPC_CHANNELS.reorderDealConfirmationClauses, { dealConfirmationId, clauseIds }) as Promise<DealConfirmationDetail>,
  addDealPaymentTerm: (input) => ipcRenderer.invoke(IPC_CHANNELS.addDealPaymentTerm, input) as Promise<DealPaymentTerm>,
  updateDealPaymentTerm: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealPaymentTerm, { id, input }) as Promise<DealPaymentTerm>,
  removeDealPaymentTerm: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeDealPaymentTerm, id) as Promise<DealConfirmationDetail>,
  addDealSigner: (input) => ipcRenderer.invoke(IPC_CHANNELS.addDealSigner, input) as Promise<DealConfirmationSigner>,
  updateDealSigner: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealSigner, { id, input }) as Promise<DealConfirmationSigner>,
  removeDealSigner: (id) => ipcRenderer.invoke(IPC_CHANNELS.removeDealSigner, id) as Promise<DealConfirmationDetail>,
  calculateDealTotals: (id) => ipcRenderer.invoke(IPC_CHANNELS.calculateDealTotals, id) as Promise<{ totalQuantitySacksDecimal: string; totalCommercialAmountCents: number }>,
  validateDealForIssue: (id) => ipcRenderer.invoke(IPC_CHANNELS.validateDealForIssue, id) as Promise<DealConfirmationDetail["pendingIssues"]>,
  submitDealConfirmationForReview: (id) => ipcRenderer.invoke(IPC_CHANNELS.submitDealConfirmationForReview, id) as Promise<DealConfirmationDetail>,
  generateDealConfirmationPreview: (id, draftInput) => ipcRenderer.invoke(IPC_CHANNELS.generateDealConfirmationPreview, { id, draftInput }) as Promise<DealConfirmationDetail | null>,
  issueDealConfirmation: (id, draftInput, options) => ipcRenderer.invoke(IPC_CHANNELS.issueDealConfirmation, { id, draftInput, skipDigitalSignature: options?.skipDigitalSignature === true }) as Promise<DealConfirmationDetail | null>,
  markDealConfirmationSentForSignature: (id) => ipcRenderer.invoke(IPC_CHANNELS.markDealConfirmationSentForSignature, id) as Promise<DealConfirmationDetail>,
  listLegalEntityCertificates: () => ipcRenderer.invoke(IPC_CHANNELS.listLegalEntityCertificates) as Promise<Array<{ legalEntityId: string; tradeName: string; legalName: string; cnpj: string | null; certificate: { legalEntityId: string; subjectName: string; cnpj: string | null; issuerName: string; validFrom: string; validTo: string; uploadedAt: string; uploadedBy: string | null } | null }>>,
  saveLegalEntityCertificate: (input) => ipcRenderer.invoke(IPC_CHANNELS.saveLegalEntityCertificate, input) as Promise<boolean>,
  removeLegalEntityCertificate: (legalEntityId) => ipcRenderer.invoke(IPC_CHANNELS.removeLegalEntityCertificate, legalEntityId) as Promise<void>,
  listReceivedContracts: (input) => ipcRenderer.invoke(IPC_CHANNELS.listReceivedContracts, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContract[]>,
  getReceivedContract: (id) => ipcRenderer.invoke(IPC_CHANNELS.getReceivedContract, id) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>,
  createReceivedContract: (input) => ipcRenderer.invoke(IPC_CHANNELS.createReceivedContract, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail | null>,
  updateReceivedContract: (input) => ipcRenderer.invoke(IPC_CHANNELS.updateReceivedContract, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>,
  deleteReceivedContract: (id) => ipcRenderer.invoke(IPC_CHANNELS.deleteReceivedContract, id) as Promise<void>,
  linkReceivedContractFiscalDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.linkReceivedContractFiscalDocument, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>,
  unlinkReceivedContractFiscalDocument: (input) => ipcRenderer.invoke(IPC_CHANNELS.unlinkReceivedContractFiscalDocument, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>,
  getReceivedContractPdfBytes: (input) => ipcRenderer.invoke(IPC_CHANNELS.getReceivedContractPdfBytes, input) as Promise<string>,
  downloadReceivedContract: (input) => ipcRenderer.invoke(IPC_CHANNELS.downloadReceivedContract, input) as Promise<boolean>,
  signReceivedContract: (input) => ipcRenderer.invoke(IPC_CHANNELS.signReceivedContract, input) as Promise<import("../../src/shared/types/domain.js").ReceivedContractDetail>,
  importSignedDealConfirmationDocument: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.importSignedDealConfirmationDocument, { id, input }) as Promise<DealConfirmationDetail>,
  updateDealSignatureStatus: (id, signatureStatus) => ipcRenderer.invoke(IPC_CHANNELS.updateDealSignatureStatus, { id, signatureStatus }) as Promise<DealConfirmationDetail>,
  cancelDealConfirmation: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.cancelDealConfirmation, { id, reason }) as Promise<DealConfirmationDetail>,
  replaceDealConfirmation: (id, reason) => ipcRenderer.invoke(IPC_CHANNELS.replaceDealConfirmation, { id, reason }) as Promise<DealConfirmationDetail>,
  listDealPendingIssues: (id) => ipcRenderer.invoke(IPC_CHANNELS.listDealPendingIssues, id) as Promise<DealConfirmationDetail["pendingIssues"]>,
  listDealConfirmationTemplates: (filters) => ipcRenderer.invoke(IPC_CHANNELS.listDealConfirmationTemplates, filters) as Promise<DealConfirmationTemplate[]>,
  getDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.getDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  createDealConfirmationTemplate: (input) => ipcRenderer.invoke(IPC_CHANNELS.createDealConfirmationTemplate, input) as Promise<DealConfirmationTemplate>,
  updateDealConfirmationTemplate: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealConfirmationTemplate, { id, input }) as Promise<DealConfirmationTemplate>,
  duplicateDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.duplicateDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  setDefaultDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.setDefaultDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  activateDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  deactivateDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  previewDealConfirmationTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.previewDealConfirmationTemplate, id) as Promise<DealConfirmationTemplate>,
  listDealClauseTemplates: (organizationId) => ipcRenderer.invoke(IPC_CHANNELS.listDealClauseTemplates, organizationId) as Promise<DealClauseTemplate[]>,
  getDealClauseTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.getDealClauseTemplate, id) as Promise<DealClauseTemplate>,
  createDealClauseTemplate: (input) => ipcRenderer.invoke(IPC_CHANNELS.createDealClauseTemplate, input) as Promise<DealClauseTemplate>,
  updateDealClauseTemplate: (id, input) => ipcRenderer.invoke(IPC_CHANNELS.updateDealClauseTemplate, { id, input }) as Promise<DealClauseTemplate>,
  duplicateDealClauseTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.duplicateDealClauseTemplate, id) as Promise<DealClauseTemplate>,
  activateDealClauseTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.activateDealClauseTemplate, id) as Promise<DealClauseTemplate>,
  deactivateDealClauseTemplate: (id) => ipcRenderer.invoke(IPC_CHANNELS.deactivateDealClauseTemplate, id) as Promise<DealClauseTemplate>,
  listDealDocumentVersions: (id) => ipcRenderer.invoke(IPC_CHANNELS.listDealDocumentVersions, id) as Promise<DealConfirmationDocumentVersion[]>,
  getDealDocumentVersion: (id) => ipcRenderer.invoke(IPC_CHANNELS.getDealDocumentVersion, id) as Promise<DealConfirmationDocumentVersion>,
  openDealDocument: (id) => ipcRenderer.invoke(IPC_CHANNELS.openDealDocument, id) as Promise<boolean>,
  getDealDocumentBytes: (id) => ipcRenderer.invoke(IPC_CHANNELS.getDealDocumentBytes, id) as Promise<string>,
  revealDealDocumentFolder: (id) => ipcRenderer.invoke(IPC_CHANNELS.revealDealDocumentFolder, id) as Promise<boolean>,
  validateSignedDealPdf: (id) => ipcRenderer.invoke(IPC_CHANNELS.validateSignedDealPdf, id) as Promise<{ validPdfStored: boolean; cryptographicSignatureValidated: false; message: string }>,
  calculateDealDocumentHash: (id) => ipcRenderer.invoke(IPC_CHANNELS.calculateDealDocumentHash, id) as Promise<string>,
  previewDealConfirmationNumber: (organizationId, ownLegalEntityId) => ipcRenderer.invoke(IPC_CHANNELS.previewDealConfirmationNumber, { organizationId, ownLegalEntityId }) as Promise<string>,
  reserveDealConfirmationNumber: (organizationId, ownLegalEntityId) => ipcRenderer.invoke(IPC_CHANNELS.reserveDealConfirmationNumber, { organizationId, ownLegalEntityId }) as Promise<string>,
  listDealConfirmationSequenceStatus: () => ipcRenderer.invoke(IPC_CHANNELS.listDealConfirmationSequenceStatus) as Promise<DealConfirmationSequenceStatus[]>,
  setDealConfirmationSequenceFloor: (ownLegalEntityId, floor) => ipcRenderer.invoke(IPC_CHANNELS.setDealConfirmationSequenceFloor, { ownLegalEntityId, floor }) as Promise<DealConfirmationSequenceStatus>,
  setDealConfirmationSequenceFloorForAllEntities: (floor) => ipcRenderer.invoke(IPC_CHANNELS.setDealConfirmationSequenceFloorForAllEntities, { floor }) as Promise<DealConfirmationSequenceStatus[]>,
  generateConfirmationReport: (input) => ipcRenderer.invoke(IPC_CHANNELS.generateConfirmationReport, input) as Promise<ConfirmationReportGeneration | null>,
  getDealConfirmationSummary: (input) => ipcRenderer.invoke(IPC_CHANNELS.getDealConfirmationSummary, input) as Promise<DealConfirmationSummary>,
  selectSignedDealPdf: () => ipcRenderer.invoke(IPC_CHANNELS.selectSignedDealPdf) as Promise<{ token: string; fileName: string; sizeBytes: number } | null>
};

// Loading global: qualquer chamada de window.operationsCafe que demora
// (rede/disco) conta aqui -- o renderer usa isso pra acender um overlay na
// tela e bloquear clique duplo enquanto uma acao ainda esta em andamento (ver
// GlobalLoadingOverlay). So' Promises sao rastreadas -- os poucos metodos
// on* (assinatura de evento, ex: onUpdateStatusChanged) devolvem uma
// funcao de cancelamento na hora, nao uma Promise, entao passam direto.
export interface OperationsCafeLoadingApi {
  subscribe: (listener: (pendingCount: number) => void) => () => void;
  // Consultas (listar, buscar, ver) em andamento: nao bloqueiam a tela, so
  // acendem uma barra fina no topo. No site cada consulta atravessa a internet;
  // travar a tela inteira a cada leitura deixava a navegacao lenta.
  subscribeReads?: (listener: (pendingCount: number) => void) => () => void;
}

let pendingCallCount = 0;
let pendingReadCount = 0;
const loadingListeners = new Set<(pendingCount: number) => void>();
const readListeners = new Set<(pendingCount: number) => void>();
// Metodos que so leem dados. O overlay que bloqueia a tela fica para as acoes
// que gravam (salvar, excluir, importar, emitir...), onde clique duplo duplicaria.
const READ_ONLY_METHOD = /^(list|get|find|preview|calculate|suggest|search|lookup|compare)/;
// Consultas periodicas atualizam indicadores em segundo plano. Inclui-las no
// contador global cobre a janela com o overlay a cada ciclo e impede o uso do
// Dashboard enquanto o banco responde.
// authCurrentSession: conferencia de login a cada minuto no site. Esperando na
// fila do servidor, ligava o "Processando..." sem ninguem ter clicado (medido:
// 7,7 s de tela travada).
const nonBlockingLoadingMethods = new Set(["getDiagnostics", "getBillingSummary", "getVulpeDevStatus", "getPendingCollectorNotes", "authCurrentSession"]);

function notifyLoadingListeners(): void {
  for (const listener of loadingListeners) listener(pendingCallCount);
  for (const listener of readListeners) listener(pendingReadCount);
}

function withLoadingTracking(target: OperationsCafeApi): OperationsCafeApi {
  const wrapped: Record<string, unknown> = {};
  for (const key of Object.keys(target)) {
    const value = (target as unknown as Record<string, unknown>)[key];
    if (typeof value !== "function") {
      wrapped[key] = value;
      continue;
    }
    if (nonBlockingLoadingMethods.has(key)) {
      wrapped[key] = (...args: unknown[]) => (value as (...fnArgs: unknown[]) => unknown)(...args);
      continue;
    }
    const readOnly = READ_ONLY_METHOD.test(key);
    wrapped[key] = (...args: unknown[]) => {
      const result = (value as (...fnArgs: unknown[]) => unknown)(...args);
      if (result instanceof Promise && readOnly) {
        pendingReadCount += 1;
        notifyLoadingListeners();
        const done = () => { pendingReadCount = Math.max(0, pendingReadCount - 1); notifyLoadingListeners(); };
        void result.then(done, done);
        return result;
      }
      if (result instanceof Promise) {
        pendingCallCount += 1;
        notifyLoadingListeners();
        // Nao use `result.finally(...)` sem consumir a Promise devolvida por
        // finally: quando o IPC rejeita, ela cria uma segunda rejeicao nao
        // tratada e o renderer pode terminar em tela branca mesmo que a pagina
        // tenha seu proprio catch.
        void result.then(() => {
          pendingCallCount = Math.max(0, pendingCallCount - 1);
          notifyLoadingListeners();
        }, () => {
          pendingCallCount = Math.max(0, pendingCallCount - 1);
          notifyLoadingListeners();
        });
      }
      return result;
    };
  }
  return wrapped as unknown as OperationsCafeApi;
}

const loadingApi: OperationsCafeLoadingApi = {
  subscribe: (listener) => {
    loadingListeners.add(listener);
    listener(pendingCallCount);
    return () => loadingListeners.delete(listener);
  },
  subscribeReads: (listener) => {
    readListeners.add(listener);
    listener(pendingReadCount);
    return () => readListeners.delete(listener);
  }
};

contextBridge.exposeInMainWorld("operationsCafe", withLoadingTracking(api));
contextBridge.exposeInMainWorld("operationsCafeLoading", loadingApi);

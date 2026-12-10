import { BrowserWindow, clipboard, dialog, shell, type IpcMain, type IpcMainInvokeEvent } from "electron";
import log from "electron-log/main.js";
import { z } from "zod";
import { brandingAssetKindSchema, businessPartnerRoleSchema } from "../../../src/shared/schemas/domainSchemas.js";
import { IPC_CHANNELS } from "../../../src/shared/ipc/channels.js";
import type { BrandingAssetKind } from "../../../src/shared/types/domain.js";
import type { Diagnostics } from "../../../src/shared/types/domain.js";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { buildPartnerPeriodReportPdf, getPartnerPeriodReport } from "../services/partnerPeriodReport.js";
import { buildChargeControlPrintHtml, buildChargeControlWorkbook } from "../services/chargeControlWorkbook.js";
import { chargePeriodFileLabel } from "../services/chargePeriodFileLabel.js";
import { buildPeriodComparisonSvg, periodComparisonInputSchema, periodComparisonThemeForOrganization, renderPeriodComparisonImage } from "../services/periodComparison.js";
import { basename, dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { getCurrentMigration } from "../database/database.js";
import type { AppRepository } from "../services/appRepository.js";
import { copyBrandingAssetFromPath, getBrandingDialogFilters } from "../services/brandingAssets.js";
import type { AppContext } from "../services/context.js";
import { inspectWorkbook, previewSheet, readSheetRows, validateSpreadsheetPath } from "../services/spreadsheetService.js";
import { multiplyDecimalByCents } from "../../../src/shared/utils/decimal.js";
import { ownEntityShortLabel } from "../../../src/shared/utils/chargeIssuerLabel.js";
import { inspectXmlFile, safeXmlTargetName } from "../services/xmlNfeService.js";
import { lookupCnpj } from "../services/cnpjLookupService.js";
import { AuthError, AuthService, getIpcPolicy } from "../services/security.js";
import { BackupService } from "../services/backupService.js";
import { checkForUpdates, getUpdateStatus, quitAndInstallUpdate } from "../services/updaterService.js";
import type { CentralSyncService, CollectorMonitorStatus } from "../services/centralSyncService.js";
import { CentralCredentialStore } from "../services/centralCredentialStore.js";
import { resolveBrandingLogoBytes } from "../services/chargeDocuments.js";
import { buildInvoiceReceiptPdf } from "../services/invoiceReceipt.js";

const spreadsheetTokens = new Map<string, string>();
const xmlTokens = new Map<string, string>();
const collectorInboxTokens = new Map<string, string>();
// Contagem de notas a lancar (rodape), guardada por 2 min.
let pendingNotesCache: { at: number; value: { emitted: number; inbound: number; periodStart: string; periodEnd: string } } | null = null;
const payableAttachmentTokens = new Map<string, string>();
const signedDealPdfTokens = new Map<string, string>();
// Villa MG/ES: o computador principal le as pastas da Vulpe direto. Onde elas
// nao existem (site, outros computadores), as notas vem dos coletores listados.
const vulpeDevSources = {
  // Desde 24/11/2026 as notas da Villa MG vem do coletor do PC do Grao (GRAO_GRAO);
  // o VILLA_MG_ES continua na lista por causa das notas antigas que ainda estao na fila.
  VILLA_MG: { label: "Villa MG", root: "C:\\Vulpe\\NFe\\VILLA_COFFEE_MG\\EMITIDO", cnpj: "44963370000523", collectorSourceCodes: ["VILLA_MG_ES", "GRAO_GRAO"] },
  VILLA_ES: { label: "Villa ES", root: "C:\\Vulpe\\NFe\\VILLA_COFFEE\\EMITIDO", cnpj: "44963370000280", collectorSourceCodes: ["VILLA_MG_ES"] }
} as const;
const remoteCollectorSources = {
  GRAO_MG: { label: "Grao & Grao MG", cnpj: "16594876000224", sourceCode: "GRAO_GRAO" },
  GRAO_SP: { label: "Grao & Grao SP", cnpj: "16594876000496", sourceCode: "GRAO_GRAO" },
  VILLA_SP: { label: "Villa SP", cnpj: "44963370000108", sourceCode: "VILLA_SP" }
} as const;
// Notas capturadas pelo bot do WhatsApp no PC do Gabriel (app de conferencia,
// fora deste projeto). Ja chegam com o cliente decidido por ele, entao a busca
// nao filtra por CNPJ proprio nem por entrada/saida: notas de terceiros entram.
const whatsappBotSource = { label: "WhatsApp (bot)", sourceCode: "WHATSAPP" } as const;
type VulpeDevSource = keyof typeof vulpeDevSources | keyof typeof remoteCollectorSources | "WHATSAPP" | "ALL";

function getChargeControlRows(repository: AppRepository, chargeIds: string[]) {
  return [...new Set(chargeIds)].map((chargeId) => {
    const detail = repository.getClientCharge(chargeId);
    const allocations = new Map<string, number>();
    detail.payments.filter((allocation) => !allocation.cancelledAt).forEach((allocation) => {
      allocations.set(allocation.clientPaymentId, (allocations.get(allocation.clientPaymentId) ?? 0) + allocation.amountCents);
    });
    return {
      charge: detail.charge,
      clientName: repository.getBusinessPartner(detail.charge.clientPartnerId).displayName,
      // Nome curto (VILLA MG, GRAO SP) para a folha de controle.
      companyName: ownEntityShortLabel(repository.getLegalEntity(detail.charge.ownLegalEntityId)),
      payments: [...allocations.entries()].map(([paymentId, allocatedAmountCents]) => ({
        payment: repository.getClientPaymentForReport(paymentId),
        allocatedAmountCents
      }))
    };
  }).filter((row) => row.charge.openAmountCents > 0 && !["DRAFT", "CANCELLED", "REPLACED", "PAID"].includes(row.charge.status));
}

// Sem este aviso, a alteracao so chega aos outros computadores na varredura de
// seguranca (ate 10 minutos). Uma lista de verbos de escrita sempre fica
// incompleta (xmlImports:execute, clientCharges:issue...), entao tudo o que nao
// for claramente leitura conta como alteracao; o excesso custa so uma varredura.
export function isLikelyDataMutation(channel: string): boolean {
  if (/^(auth|backups|restore|integrity|app|updates|files|dialogs):/.test(channel)) return false;
  const action = channel.slice(channel.indexOf(":") + 1);
  return !/^(list|get|preview|select|inspect|validate|calculate|find|export|print|open|bytes|reveal|lookup|ask|compare|history|progress|verify|suggest|alerts|indicators|monthlyTotals|summary|copyImage|vulpeDev|collectorCommand|pendingCollectorNotes|companyPeriodNotes)|Summary$/.test(action);
}

export function createDiagnostics(context: AppContext, repository: AppRepository, centralSync?: CentralSyncService): Diagnostics {
  const profile = repository.getInstallationProfile();
  const bootstrap = repository.getBootstrapData(context.version);
  const organization = bootstrap.organizations.find((item) => item.id === profile?.defaultOrganizationId);
  const legalEntity = bootstrap.legalEntities.find((item) => item.id === profile?.defaultLegalEntityId);
  const sync = centralSync?.getStatus();
  return {
    appVersion: context.version,
    productName: context.buildVariant?.productName,
    executableName: context.buildVariant?.executableName,
    appId: context.buildVariant?.appId,
    buildVariant: context.buildVariant?.variant,
    architecture: process.arch,
    electronVersion: process.versions.electron,
    signatureStatus: "UNSIGNED",
    databasePath: context.directories.databasePath,
    documentsPath: context.directories.documentsDir,
    activeVariant: profile?.appVariant ?? null,
    activeOrganization: organization?.displayName ?? null,
    activeLegalEntity: legalEntity?.tradeName ?? null,
    currentMigration: getCurrentMigration(context.db),
    databaseStatus: "ok",
    centralSyncStatus: sync?.status,
    centralSyncRevision: sync?.revision,
    centralSyncLastSuccessAt: sync?.lastSuccessAt,
    centralSyncError: sync?.error
  };
}

export function registerIpcHandlers(ipcMain: IpcMain, context: AppContext, repository: AppRepository, centralSync: CentralSyncService, options: { auth?: AuthService } = {}): void {
  const auth = options.auth ?? new AuthService(context.db);
  const backups = new BackupService(context, auth);
  const centralCredentials = new CentralCredentialStore(context.directories.settingsDir);

  const loginCentral = async (username: string, suppliedPassword?: string, localPassword?: string): Promise<void> => {
    const storedCredential = centralCredentials.load(username);
    const centralUsername = storedCredential?.username ?? username;
    const centralPassword = suppliedPassword?.trim() ? suppliedPassword : storedCredential?.password ?? localPassword;
    if (!centralPassword) {
      throw new AuthError(
        "Informe a senha do servidor central neste primeiro acesso. Ela ficara protegida pelo Windows.",
        "CENTRAL_CREDENTIAL_REQUIRED"
      );
    }
    try {
      await centralSync.login(centralUsername, centralPassword);
      if (suppliedPassword?.trim() || !storedCredential) centralCredentials.save(centralUsername, centralPassword);
    } catch (error) {
      const invalidStoredCredential = !suppliedPassword?.trim() && localPassword && error instanceof Error && error.message.includes("(401)");
      if (!invalidStoredCredential) throw error;
      await centralSync.login(username, localPassword);
      centralCredentials.save(username, localPassword);
    }
  };
  const handle = <T>(channel: string, listener: (event: IpcMainInvokeEvent, payload?: unknown) => T | Promise<T>): void => {
    ipcMain.handle(channel, async (event, payload) => {
      const policy = getIpcPolicy(channel);
      try {
        if (policy.mode === "authenticated") auth.requireSession();
        if (policy.mode === "permission") auth.requireSession(policy.permission);
        const result = await listener(event, payload);
        if (isLikelyDataMutation(channel)) centralSync.scheduleSynchronization();
        return result;
      } catch (error) {
        if (error instanceof AuthError) {
          const session = auth.getCurrentSession();
          auth.writeAudit({
            actorUserId: session?.user.id ?? null,
            sessionId: session?.id ?? null,
            action: `ipc.${channel}`,
            result: error.code === "ACCESS_DENIED" || error.code === "SESSION_REQUIRED" ? "DENIED" : "FAILED",
            severity: error.code === "ACCESS_DENIED" ? "WARNING" : "INFO",
            reason: error.code
          });
        }
        throw error;
      }
    });
  };

  handle(IPC_CHANNELS.authNeedsBootstrap, () => auth.needsBootstrap());
  handle(IPC_CHANNELS.authCentralConnectionStatus, () => ({ configured: centralCredentials.isConfigured() }));
  handle(IPC_CHANNELS.authBootstrapAdmin, async (_event, payload: unknown) => {
    const credentials = z.object({ username: z.string().min(1), password: z.string().min(1), centralPassword: z.string().optional() }).passthrough().parse(payload);
    const session = await auth.bootstrapAdministrator(payload);
    try {
      await loginCentral(credentials.username, credentials.centralPassword, credentials.password);
      return session;
    } catch (error) {
      centralSync.stop();
      auth.logout();
      throw error;
    }
  });
  handle(IPC_CHANNELS.authLogin, async (_event, payload: unknown) => {
    const credentials = z.object({ username: z.string().min(1), password: z.string().min(1), centralPassword: z.string().optional() }).passthrough().parse(payload);
    let session;
    let centralAuthenticated = false;
    try {
      session = await auth.login(payload);
    } catch (error) {
      if (!(error instanceof AuthError) || !["INVALID_CREDENTIALS", "USER_LOCKED"].includes(error.code)) throw error;
      const profile = await centralSync.login(credentials.username, credentials.password);
      if (!profile) throw error;
      centralAuthenticated = true;
      await auth.provisionCentralUser(profile, credentials.password);
      centralCredentials.save(credentials.username, credentials.password);
      session = await auth.login(payload);
    }
    try {
      if (!centralAuthenticated) await loginCentral(credentials.username, credentials.centralPassword, credentials.password);
      return session;
    } catch (error) {
      centralSync.stop();
      auth.logout();
      throw error;
    }
  });
  handle(IPC_CHANNELS.authCurrentSession, () => auth.getCurrentSession());
  handle(IPC_CHANNELS.authLock, () => auth.lock());
  handle(IPC_CHANNELS.authUnlock, (_event, payload: unknown) => auth.unlock(z.string().parse(payload)));
  handle(IPC_CHANNELS.authLogout, () => {
    centralSync.stop();
    return auth.logout();
  });
  handle(IPC_CHANNELS.authChangePassword, async (_event, payload: unknown) => {
    const passwords = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(1) }).parse(payload);
    const session = auth.requireSession();
    await centralSync.changePassword(passwords.currentPassword, passwords.newPassword);
    await auth.changePassword(payload);
    centralCredentials.save(session.user.username, passwords.newPassword);
  });
  handle(IPC_CHANNELS.listUsers, () => auth.listUsers());
  handle(IPC_CHANNELS.createUser, async (_event, payload: unknown) => {
    const user = await auth.createUser(payload);
    await centralSync.publishLocalUsers();
    return user;
  });
  handle(IPC_CHANNELS.updateUser, async (_event, payload: unknown) => {
    const user = await auth.updateUser(payload);
    await centralSync.publishLocalUsers();
    return user;
  });
  handle(IPC_CHANNELS.deleteUser, (_event, payload: unknown) => auth.deleteUser(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listRoles, () => auth.listRoles());
  handle(IPC_CHANNELS.listPermissions, () => auth.listPermissions());
  handle(IPC_CHANNELS.assignUserRole, async (_event, payload: unknown) => {
    const user = await auth.assignRole(payload);
    await centralSync.publishLocalUsers();
    return user;
  });
  handle(IPC_CHANNELS.listAuditEvents, (_event, payload: unknown) => {
    const data = z.object({ limit: z.number().int().min(1).max(1000).optional() }).optional().parse(payload);
    return auth.listAuditEvents(data?.limit ?? 200);
  });
  handle(IPC_CHANNELS.verifyAuditChain, () => auth.verifyAuditChain());
  handle(IPC_CHANNELS.listBackups, () => backups.list());
  handle(IPC_CHANNELS.getBackup, (_event, payload: unknown) => backups.get(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.estimateBackup, (_event, payload: unknown) => {
    const data = z.object({ backupType: z.enum(["FULL", "DATABASE_ONLY", "DOCUMENTS_ONLY"]).optional() }).optional().parse(payload);
    return backups.estimate(data?.backupType);
  });
  handle(IPC_CHANNELS.selectBackupDestination, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });
  handle(IPC_CHANNELS.createBackup, (_event, payload: unknown) => backups.create(payload));
  handle(IPC_CHANNELS.cancelBackup, (_event, payload: unknown) => backups.get(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.verifyBackup, (_event, payload: unknown) => backups.verify(payload));
  handle(IPC_CHANNELS.protectBackup, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().nullable().optional() }).parse(payload);
    return backups.protect(data.id, data.reason ?? null);
  });
  handle(IPC_CHANNELS.unprotectBackup, (_event, payload: unknown) => backups.unprotect(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deleteBackup, (_event, payload: unknown) => backups.delete(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.openBackupLocation, (_event, payload: unknown) => {
    const backup = backups.get(z.string().uuid().parse(payload));
    if (!backup.storedFilePath) return false;
    shell.showItemInFolder(backup.storedFilePath);
    return true;
  });
  handle(IPC_CHANNELS.getBackupSettings, () => backups.getSettings());
  handle(IPC_CHANNELS.updateBackupSettings, (_event, payload: unknown) => backups.updateSettings(payload));
  handle(IPC_CHANNELS.runPendingBackup, () => backups.runPendingAutomaticBackup());
  handle(IPC_CHANNELS.selectRestoreFile, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Backups do Operacoes Cafe", extensions: ["cafebackup"] }] });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });
  handle(IPC_CHANNELS.inspectRestoreBackup, (_event, payload: unknown) => {
    const data = z.object({ path: z.string().min(1), password: z.string().nullable().optional() }).parse(payload);
    return backups.inspectRestoreFile(data.path, data.password ?? null);
  });
  handle(IPC_CHANNELS.validateRestoreBackup, (_event, payload: unknown) => {
    const data = z.object({ path: z.string().min(1), password: z.string().nullable().optional() }).parse(payload);
    return backups.inspectRestoreFile(data.path, data.password ?? null);
  });
  handle(IPC_CHANNELS.executeRestore, (_event, payload: unknown) => backups.executeRestore(payload));
  handle(IPC_CHANNELS.getRestoreStatus, () => null);
  handle(IPC_CHANNELS.cancelRestore, () => false);
  handle(IPC_CHANNELS.getIntegritySummary, () => ({ database: backups.runQuickDatabaseCheck(), documents: backups.checkDocumentFiles() }));
  handle(IPC_CHANNELS.runQuickIntegrityCheck, () => backups.runQuickDatabaseCheck());
  handle(IPC_CHANNELS.runFullIntegrityCheck, () => backups.runQuickDatabaseCheck());
  handle(IPC_CHANNELS.checkDocumentIntegrity, () => backups.checkDocumentFiles());
  handle(IPC_CHANNELS.findOrphanFiles, () => backups.findOrphans());
  handle(IPC_CHANNELS.generateIntegrityReport, () => backups.generateIntegrityReport());
  handle(IPC_CHANNELS.cleanupTemporaries, () => backups.findOrphans());
  handle(IPC_CHANNELS.listIntegrityHistory, () => backups.history());

  handle(IPC_CHANNELS.getBootstrapData, () => repository.getBootstrapData(context.version));
  handle(IPC_CHANNELS.saveInstallationProfile, (_event, payload: unknown) => repository.saveInstallationProfile(payload));
  handle(IPC_CHANNELS.updateInstallationProfile, (_event, payload: unknown) => repository.updateInstallationProfile(payload));
  handle(IPC_CHANNELS.getActiveContext, () => repository.getActiveContext());
  handle(IPC_CHANNELS.getDiagnostics, () => createDiagnostics(context, repository, centralSync));
  handle(IPC_CHANNELS.copyText, (_event, payload: unknown) => {
    clipboard.writeText(z.string().max(1_000_000).parse(payload));
  });
  handle(IPC_CHANNELS.getUpdateStatus, () => getUpdateStatus());
  handle(IPC_CHANNELS.checkForUpdates, () => {
    checkForUpdates();
    return getUpdateStatus();
  });
  handle(IPC_CHANNELS.quitAndInstallUpdate, () => {
    quitAndInstallUpdate();
    return null;
  });
  handle(IPC_CHANNELS.setActiveLegalEntity, (_event, payload: unknown) => {
    const legalEntityId = z.string().uuid().parse(payload);
    return repository.setActiveLegalEntity(legalEntityId);
  });
  handle(IPC_CHANNELS.setActiveOrganization, (_event, payload: unknown) => {
    const organizationId = z.string().uuid().parse(payload);
    return repository.setActiveOrganization(organizationId);
  });
  handle(IPC_CHANNELS.listOrganizations, (_event, payload: unknown) =>
    repository.listOrganizations(z.object({ search: z.string().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getOrganization, (_event, payload: unknown) => repository.getOrganization(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createOrganization, (_event, payload: unknown) => repository.createOrganization(payload));
  handle(IPC_CHANNELS.updateOrganization, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateOrganization(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateOrganization, (_event, payload: unknown) => repository.activateOrganization(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateOrganization, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), replacementOrganizationId: z.string().uuid().optional() }).parse(payload);
    return repository.deactivateOrganization(data.id, data.replacementOrganizationId);
  });
  handle(IPC_CHANNELS.deleteOrganization, async (_event, payload: unknown) => {
    await repository.deleteOrganization(z.string().uuid().parse(payload));
    return null;
  });
  handle(IPC_CHANNELS.selectOrganizationBrandingAsset, async (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), kind: brandingAssetKindSchema }).parse(payload);
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: getBrandingDialogFilters() });
    if (result.canceled || !result.filePaths[0]) {
      return repository.getOrganization(data.organizationId);
    }
    const copiedPath = copyBrandingAssetFromPath(context.directories, data.organizationId, data.kind as BrandingAssetKind, result.filePaths[0]);
    const field = data.kind === "logo" ? "logoPath" : data.kind === "compactLogo" ? "compactLogoPath" : "iconPath";
    return repository.updateOrganizationBranding(data.organizationId, { [field]: copiedPath });
  });
  handle(IPC_CHANNELS.updateOrganizationColors, async (_event, payload: unknown) => {
    const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
    const data = z.object({
      organizationId: z.string().uuid(),
      primaryColor: hex.optional(),
      secondaryColor: hex.optional(),
      accentColor: hex.optional()
    }).parse(payload);
    const { organizationId, ...colors } = data;
    return repository.updateOrganizationColors(organizationId, colors);
  });
  handle(IPC_CHANNELS.listLegalEntities, (_event, payload: unknown) =>
    repository.listLegalEntities(
      z
        .object({
          search: z.string().optional(),
          organizationId: z.string().uuid().optional(),
          state: z.string().optional(),
          status: z.enum(["active", "inactive", "all"]).optional()
        })
        .optional()
        .parse(payload) ?? {}
    )
  );
  handle(IPC_CHANNELS.getLegalEntity, (_event, payload: unknown) => repository.getLegalEntity(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createLegalEntity, (_event, payload: unknown) => repository.createLegalEntity(payload));
  handle(IPC_CHANNELS.updateLegalEntity, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateLegalEntity(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateLegalEntity, (_event, payload: unknown) => repository.activateLegalEntity(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateLegalEntity, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), replacementLegalEntityId: z.string().uuid().optional() }).parse(payload);
    return repository.deactivateLegalEntity(data.id, data.replacementLegalEntityId);
  });
  handle(IPC_CHANNELS.deleteLegalEntity, async (_event, payload: unknown) => {
    await repository.deleteLegalEntity(z.string().uuid().parse(payload));
    return null;
  });
  handle(IPC_CHANNELS.listLocations, (_event, payload: unknown) =>
    repository.listLocations(
      z
        .object({
          search: z.string().optional(),
          organizationId: z.string().uuid().optional(),
          legalEntityId: z.string().uuid().optional(),
          type: z.string().optional(),
          status: z.enum(["active", "inactive", "all"]).optional()
        })
        .optional()
        .parse(payload) ?? {}
    )
  );
  handle(IPC_CHANNELS.getLocation, (_event, payload: unknown) => repository.getLocation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createLocation, (_event, payload: unknown) => repository.createLocation(payload));
  handle(IPC_CHANNELS.updateLocation, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateLocation(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateLocation, (_event, payload: unknown) => repository.activateLocation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateLocation, (_event, payload: unknown) => repository.deactivateLocation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listBusinessPartners, (_event, payload: unknown) =>
    repository.listBusinessPartners(z.object({ search: z.string().optional(), role: businessPartnerRoleSchema.optional(), organizationId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getBusinessPartner, (_event, payload: unknown) => repository.getBusinessPartner(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createBusinessPartner, (_event, payload: unknown) => repository.createBusinessPartner(payload));
  handle(IPC_CHANNELS.updateBusinessPartner, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateBusinessPartner(data.id, data.input);
  });
  handle(IPC_CHANNELS.deleteBusinessPartner, (_event, payload: unknown) => repository.deleteBusinessPartner(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.permanentlyDeleteBusinessPartner, async (_event, payload: unknown) => {
    await repository.permanentlyDeleteBusinessPartner(z.string().uuid().parse(payload));
    return null;
  });
  handle(IPC_CHANNELS.activateBusinessPartner, (_event, payload: unknown) => repository.activateBusinessPartner(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateBusinessPartner, (_event, payload: unknown) => repository.deactivateBusinessPartner(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.addBusinessPartnerRole, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), role: businessPartnerRoleSchema }).parse(payload);
    return repository.addBusinessPartnerRole(data.id, data.role);
  });
  handle(IPC_CHANNELS.removeBusinessPartnerRole, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), role: businessPartnerRoleSchema }).parse(payload);
    return repository.removeBusinessPartnerRole(data.id, data.role);
  });
  handle(IPC_CHANNELS.listPartnerLegalEntities, (_event, payload: unknown) => repository.listPartnerLegalEntities(z.string().uuid().parse(payload)));
  // Recibo de pagamento de notas (modelo "Recibo de Pagamento DLG 652").
  handle(IPC_CHANNELS.listInvoiceReceiptInvoices, (_event, payload: unknown) => repository.listInvoiceReceiptInvoices(z.object({
    ownLegalEntityId: z.string().uuid(), mode: z.enum(["SELLER", "BUYER"]), search: z.string().trim().max(120).nullable().optional(),
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
  }).parse(payload)));
  handle(IPC_CHANNELS.getInvoiceReceiptDraft, (_event, payload: unknown) => repository.getInvoiceReceiptDraft(z.object({
    ownLegalEntityId: z.string().uuid(), fiscalDocumentIds: z.array(z.string().uuid()).min(1).max(200)
  }).parse(payload)));
  handle(IPC_CHANNELS.exportInvoiceReceiptPdf, async (_event, payload: unknown) => {
    const data = z.object({
      ownLegalEntityId: z.string().uuid(), fiscalDocumentIds: z.array(z.string().uuid()).min(1).max(200),
      sacks: z.string().trim().min(1).max(30), goodsDescription: z.string().trim().min(1).max(160),
      amountCents: z.number().int().positive(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    }).parse(payload);
    const draft = repository.getInvoiceReceiptDraft({ ownLegalEntityId: data.ownLegalEntityId, fiscalDocumentIds: data.fiscalDocumentIds });
    if (draft.problems.length) throw new Error(draft.problems[0]);
    const own = repository.getLegalEntity(data.ownLegalEntityId);
    const logo = resolveBrandingLogoBytes(repository.getOrganization(own.organizationId));
    const bytes = await buildInvoiceReceiptPdf({ ...draft, sacks: data.sacks, goodsDescription: data.goodsDescription, amountCents: data.amountCents, date: data.date }, logo);
    // Nome curto da outra empresa (ex.: "DLG"), como no arquivo do modelo.
    const other = draft.seller.isOwn ? draft.buyer : draft.seller;
    const words = other.name.trim().split(/\s+/);
    const otherShort = words.find((word) => word.replace(/[^\p{L}\p{N}]/gu, "").length >= 3 && !/^(DE|DA|DO|DOS|DAS|LTDA|EIRELI|COMERCIO|COMERCIAL)$/i.test(word)) ?? words[0] ?? "";
    const fileName = `Recibo de Pagamento ${otherShort}${draft.documentNumbers.join("-")}.pdf`.replace(/[\\/:*?"<>|]+/g, "-");
    const result = await dialog.showSaveDialog({ title: "Salvar recibo de pagamento", defaultPath: fileName, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (result.canceled || !result.filePath) return false;
    writeFileSync(result.filePath, bytes);
    const error = await shell.openPath(result.filePath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.listPartnerLegalEntitiesForPartners, (_event, payload: unknown) => repository.listPartnerLegalEntitiesForPartners(z.array(z.string().uuid()).max(5000).parse(payload)));
  handle(IPC_CHANNELS.listUnlinkedPartnerLegalEntities, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), search: z.string().optional() }).parse(payload);
    return repository.listUnlinkedPartnerLegalEntities(data.organizationId, data.search);
  });
  handle(IPC_CHANNELS.resolveIssuerLegalEntityFromPartner, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), partnerLegalEntityId: z.string().uuid() }).parse(payload);
    return repository.resolveIssuerLegalEntityFromPartner(data.organizationId, data.partnerLegalEntityId);
  });
  handle(IPC_CHANNELS.createPartnerLegalEntity, (_event, payload: unknown) => repository.createPartnerLegalEntity(payload));
  handle(IPC_CHANNELS.lookupCnpj, (_event, payload: unknown) => lookupCnpj(z.string().min(1).parse(payload)));
  handle(IPC_CHANNELS.updatePartnerLegalEntity, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updatePartnerLegalEntity(data.id, data.input);
  });
  handle(IPC_CHANNELS.linkPartnerLegalEntity, (_event, payload: unknown) => {
    const data = z.object({ legalEntityId: z.string().uuid(), businessPartnerId: z.string().uuid() }).parse(payload);
    return repository.linkPartnerLegalEntityToPartner(data.legalEntityId, data.businessPartnerId);
  });
  handle(IPC_CHANNELS.unlinkPartnerLegalEntity, (_event, payload: unknown) => {
    const value = typeof payload === "string" ? { legalEntityId: payload } : payload;
    const input = z.object({ legalEntityId: z.string().uuid(), businessPartnerId: z.string().uuid().optional() }).parse(value);
    return repository.unlinkPartnerLegalEntityFromPartner(input.legalEntityId, input.businessPartnerId);
  });
  handle(IPC_CHANNELS.activatePartnerLegalEntity, (_event, payload: unknown) => repository.activatePartnerLegalEntity(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivatePartnerLegalEntity, (_event, payload: unknown) => repository.deactivatePartnerLegalEntity(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listPartnerContacts, (_event, payload: unknown) => repository.listPartnerContacts(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createPartnerContact, (_event, payload: unknown) => repository.createPartnerContact(payload));
  handle(IPC_CHANNELS.updatePartnerContact, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updatePartnerContact(data.id, data.input);
  });
  handle(IPC_CHANNELS.activatePartnerContact, (_event, payload: unknown) => repository.activatePartnerContact(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivatePartnerContact, (_event, payload: unknown) => repository.deactivatePartnerContact(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listProducts, (_event, payload: unknown) =>
    repository.listProducts(z.object({ search: z.string().optional(), organizationId: z.string().uuid().optional(), category: z.string().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getProduct, (_event, payload: unknown) => repository.getProduct(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createProduct, (_event, payload: unknown) => repository.createProduct(payload));
  handle(IPC_CHANNELS.updateProduct, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateProduct(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateProduct, (_event, payload: unknown) => repository.activateProduct(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateProduct, (_event, payload: unknown) => repository.deactivateProduct(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.permanentlyDeleteProduct, async (_event, payload: unknown) => {
    const id = z.string().uuid().parse(payload);
    repository.permanentlyDeleteProduct(id);
    return null;
  });
  handle(IPC_CHANNELS.getBillingProfile, (_event, payload: unknown) => repository.getBillingProfile(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.upsertBillingProfile, (_event, payload: unknown) => repository.upsertBillingProfile(payload));
  handle(IPC_CHANNELS.activateBillingProfile, (_event, payload: unknown) => repository.activateBillingProfile(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateBillingProfile, (_event, payload: unknown) => repository.deactivateBillingProfile(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listServiceRateRules, (_event, payload: unknown) =>
    repository.listServiceRateRules(z.object({ businessPartnerId: z.string().uuid().optional(), organizationId: z.string().uuid().optional(), operationScope: z.string().optional(), productId: z.string().uuid().optional(), ownLegalEntityId: z.string().uuid().optional(), counterpartyPartnerLegalEntityId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getServiceRateRule, (_event, payload: unknown) => repository.getServiceRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createServiceRateRule, (_event, payload: unknown) => repository.createServiceRateRule(payload));
  handle(IPC_CHANNELS.updateServiceRateRule, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateServiceRateRule(data.id, data.input);
  });
  handle(IPC_CHANNELS.deleteServiceRateRule, (_event, payload: unknown) => repository.deleteServiceRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.activateServiceRateRule, (_event, payload: unknown) => repository.activateServiceRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateServiceRateRule, (_event, payload: unknown) => repository.deactivateServiceRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.resolveServiceRateRule, (_event, payload: unknown) => repository.resolveServiceRateRule(payload));
  handle(IPC_CHANNELS.listPurchaseRateRules, (_event, payload: unknown) =>
    repository.listPurchaseRateRules(z.object({ businessPartnerId: z.string().uuid().optional(), organizationId: z.string().uuid().optional(), operationScope: z.string().optional(), productId: z.string().uuid().optional(), ownLegalEntityId: z.string().uuid().optional(), counterpartyPartnerLegalEntityId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getPurchaseRateRule, (_event, payload: unknown) => repository.getPurchaseRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createPurchaseRateRule, (_event, payload: unknown) => repository.createPurchaseRateRule(payload));
  handle(IPC_CHANNELS.updatePurchaseRateRule, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updatePurchaseRateRule(data.id, data.input);
  });
  handle(IPC_CHANNELS.deletePurchaseRateRule, (_event, payload: unknown) => repository.deletePurchaseRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.activatePurchaseRateRule, (_event, payload: unknown) => repository.activatePurchaseRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivatePurchaseRateRule, (_event, payload: unknown) => repository.deactivatePurchaseRateRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.resolvePurchaseRateRule, (_event, payload: unknown) => repository.resolvePurchaseRateRule(payload));
  handle(IPC_CHANNELS.listFiscalDocuments, (_event, payload: unknown) =>
    repository.listFiscalDocuments(
      z
        .object({
          organizationId: z.string().uuid().optional(),
          ownLegalEntityId: z.string().uuid().optional(),
          search: z.string().optional(),
          status: z.enum(["DRAFT", "PENDING", "CONFIRMED", "CANCELED", "all"]).optional(),
          includeThirdParty: z.boolean().optional(),
          includeIssuedElsewhere: z.boolean().optional()
        })
        .optional()
        .parse(payload) ?? {}
    )
  );
  handle(IPC_CHANNELS.getFiscalDocument, (_event, payload: unknown) => repository.getFiscalDocument(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.getFiscalNumberingAudit, (_event, payload: unknown) => repository.getFiscalNumberingAudit(z.object({
    ownLegalEntityId: z.string().uuid(),
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  }).parse(payload)));
  handle(IPC_CHANNELS.listFiscalDocumentServiceSummaries, (_event, payload: unknown) => repository.listFiscalDocumentServiceSummaries(z.array(z.string().uuid()).max(50_000).parse(payload)));
  handle(IPC_CHANNELS.addFiscalDocumentReturn, (_event, payload: unknown) => repository.addFiscalDocumentReturn(payload));
  handle(IPC_CHANNELS.deleteFiscalDocumentReturn, (_event, payload: unknown) => repository.deleteFiscalDocumentReturn(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createFiscalDocument, async (_event, payload: unknown) => {
    const result = repository.createFiscalDocument(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateFiscalDocument, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateFiscalDocument(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.deleteFiscalDocument, async (_event, payload: unknown) => {
    const id = z.string().uuid().parse(payload);
    repository.deleteFiscalDocument(id);
  });
  handle(IPC_CHANNELS.completeFiscalDocumentTriangulation, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.completeFiscalDocumentTriangulation(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.addFiscalDocumentItem, async (_event, payload: unknown) => {
    const result = repository.addFiscalDocumentItem(payload);
    return result;
  });
  handle(IPC_CHANNELS.listOperations, (_event, payload: unknown) =>
    repository.listOperations(
      z
        .object({
          organizationId: z.string().uuid().optional(),
          ownLegalEntityId: z.string().uuid().optional(),
          responsiblePartnerId: z.string().uuid().optional(),
          periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          status: z.enum(["DRAFT", "PENDING", "CONFIRMED", "CANCELED", "all"]).optional(),
          billingStatus: z.enum(["UNBILLED", "RESERVED", "BILLED", "all"]).optional()
        })
        .optional()
        .parse(payload) ?? {}
    )
  );
  handle(IPC_CHANNELS.addOperation, async (_event, payload: unknown) => {
    const result = repository.addOperation(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateOperationManualRate, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), manualRateValueCents: z.number().int().min(0), reason: z.string().min(1) }).parse(payload);
    const result = repository.updateOperationManualRate(data.id, data.manualRateValueCents, data.reason);
    return result;
  });
  handle(IPC_CHANNELS.markLoanCollected, async (_event, payload: unknown) => repository.markLoanCollected(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.confirmFiscalDocument, async (_event, payload: unknown) => {
    const result = repository.confirmFiscalDocument(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.cancelFiscalDocument, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    const result = repository.cancelFiscalDocument(data.id, data.reason);
    return result;
  });
  handle(IPC_CHANNELS.getOperationalIndicators, (_event, payload: unknown) =>
    repository.getOperationalIndicators(z.union([z.string().uuid(), z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), periodStart: z.string().nullable().optional(), periodEnd: z.string().nullable().optional() })]).parse(payload))
  );
  handle(IPC_CHANNELS.getMonthlyOperationTotals, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), year: z.number().int().min(2000).max(2100) }).parse(payload);
    return repository.getMonthlyOperationTotals(data.organizationId, data.year, data.ownLegalEntityId);
  });
  handle(IPC_CHANNELS.getPartnerPeriodSackSummary, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), businessPartnerId: z.string().uuid(), periodStart: z.string().nullable().optional(), periodEnd: z.string().nullable().optional() }).parse(payload);
    return repository.getPartnerPeriodSackSummary(data);
  });
  handle(IPC_CHANNELS.getCompanyPeriodSackSummary, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), partnerLegalEntityId: z.string().uuid(), periodStart: z.string().nullable().optional(), periodEnd: z.string().nullable().optional() }).parse(payload);
    return repository.getCompanyPeriodSackSummary(data);
  });
  handle(IPC_CHANNELS.listCompanyPeriodNotes, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid().nullable().optional(), contextOrganizationId: z.string().uuid().nullable().optional(), ownLegalEntityId: z.string().uuid().nullable().optional(), search: z.string().max(120), periodStart: z.string(), periodEnd: z.string(), dateField: z.enum(["ISSUE", "IMPORT"]).nullable().optional() }).parse(payload);
    return repository.listCompanyPeriodNotes(data);
  });
  handle(IPC_CHANNELS.listWarehouseMovements, (_event, payload: unknown) => repository.listWarehouseMovements(
    z.object({
      organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(),
      warehouseCnpj: z.string().nullable().optional(), periodStart: z.string().nullable().optional(),
      periodEnd: z.string().nullable().optional(), status: z.enum(["ALL", "ACTIVE", "CANCELED", "PENDING_REVIEW"]).optional()
    }).parse(payload)
  ));
  handle(IPC_CHANNELS.getWarehouseSummary, (_event, payload: unknown) => repository.getWarehouseSummary(
    z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional() }).parse(payload)
  ));
  handle(IPC_CHANNELS.reviewWarehouseMovement, (_event, payload: unknown) => {
    const data = z.object({
      id: z.string().uuid(),
      referencedDocumentNumber: z.string().trim().min(1).max(30),
      notes: z.string().trim().max(500).nullable().optional()
    }).parse(payload);
    return repository.reviewWarehouseMovement(data.id, data.referencedDocumentNumber, data.notes ?? null);
  });
  handle(IPC_CHANNELS.createWarehouseAdjustment, (_event, payload: unknown) => {
    const data = z.object({
      organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid(), warehouseName: z.string().trim().min(2).max(160),
      warehouseCnpj: z.string().trim().max(20).nullable().optional(), productDescription: z.string().trim().min(2).max(200),
      adjustmentMode: z.enum(["SET_BALANCE", "ADD", "REMOVE"]), unit: z.enum(["SACK", "KG"]),
      quantity: z.string().trim().min(1).max(30), issueDate: z.string().date(), reason: z.string().trim().min(3).max(500)
    }).parse(payload);
    const session = auth.getCurrentSession();
    const result = repository.createWarehouseAdjustment(data, session?.user.id ?? null);
    auth.writeAudit({
      actorUserId: session?.user.id ?? null, sessionId: session?.id ?? null,
      action: "warehouse_stock.manual_adjustment", entityType: "warehouse_movement", entityId: result.id,
      result: "SUCCESS", severity: "WARNING",
      metadata: { adjustmentMode: data.adjustmentMode, quantity: data.quantity, unit: data.unit, reason: data.reason }
    });
    return result;
  });
  handle(IPC_CHANNELS.selectSpreadsheetFile, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Planilhas Excel", extensions: ["xlsx"] }] });
    if (result.canceled || !result.filePaths[0]) return null;
    validateSpreadsheetPath(result.filePaths[0]);
    const token = randomUUID();
    spreadsheetTokens.set(token, result.filePaths[0]);
    return inspectWorkbook(result.filePaths[0], token);
  });
  handle(IPC_CHANNELS.inspectSpreadsheetWorkbook, (_event, payload: unknown) => {
    const token = z.string().uuid().parse(payload);
    const filePath = spreadsheetTokens.get(token);
    if (!filePath) throw new Error("Arquivo temporario nao encontrado.");
    return inspectWorkbook(filePath, token);
  });
  handle(IPC_CHANNELS.previewSpreadsheetSheet, (_event, payload: unknown) => {
    const data = z.object({ token: z.string().uuid(), sheetName: z.string().min(1), headerRow: z.number().int().min(1) }).parse(payload);
    const filePath = spreadsheetTokens.get(data.token);
    if (!filePath) throw new Error("Arquivo temporario nao encontrado.");
    return previewSheet(filePath, data.sheetName, data.headerRow);
  });
  handle(IPC_CHANNELS.listSpreadsheetMappingTemplates, (_event, payload: unknown) => repository.listSpreadsheetMappingTemplates(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createSpreadsheetMappingTemplate, (_event, payload: unknown) => repository.createSpreadsheetMappingTemplate(payload));
  handle(IPC_CHANNELS.updateSpreadsheetMappingTemplate, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateSpreadsheetMappingTemplate(data.id, data.input);
  });
  handle(IPC_CHANNELS.duplicateSpreadsheetMappingTemplate, (_event, payload: unknown) => repository.duplicateSpreadsheetMappingTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.activateSpreadsheetMappingTemplate, (_event, payload: unknown) => repository.activateSpreadsheetMappingTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateSpreadsheetMappingTemplate, (_event, payload: unknown) => repository.deactivateSpreadsheetMappingTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createSpreadsheetImportDraft, (_event, payload: unknown) => repository.createSpreadsheetImportDraft(payload));
  handle(IPC_CHANNELS.validateSpreadsheetImportRows, async (_event, payload: unknown) => {
    const data = z.object({
      token: z.string().uuid(),
      jobId: z.string().uuid(),
      sheetName: z.string().min(1),
      headerRow: z.number().int().min(1),
      mapping: z.record(z.string(), z.string()),
      defaults: z.record(z.string(), z.unknown())
    }).parse(payload);
    const filePath = spreadsheetTokens.get(data.token);
    if (!filePath) throw new Error("Arquivo temporario nao encontrado.");
    const rows = await readSheetRows(filePath, data.sheetName, data.headerRow);
    rows.forEach((row) => {
      const customerName = row.data[data.mapping.clientName ?? ""]?.trim();
      const normalizedName = (value: string): string => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toUpperCase();
      const candidates = customerName ? repository.listBusinessPartners({ status: "active" }).filter((partner) => normalizedName(partner.displayName) === normalizedName(customerName)) : [];
      const defaults = customerName ? { ...data.defaults, defaultPartnerId: candidates.length === 1 ? candidates[0].id : "" } : data.defaults;
      const normalized = normalizeSpreadsheetRow(row.data, data.mapping, defaults);
      if (customerName && candidates.length !== 1) normalized.errorMessage = `Cliente "${customerName}" nao identificado de forma unica. Confira o cadastro antes de importar.`;
      repository.addSpreadsheetImportRow({
        importJobId: data.jobId,
        sheetName: data.sheetName,
        sourceRowNumber: row.rowNumber,
        rawData: row.data,
        normalizedData: normalized.data,
        status: normalized.status,
        errorCode: normalized.errorCode,
        errorMessage: normalized.errorMessage,
        warningCodes: normalized.warningCodes
      });
    });
    return repository.getSpreadsheetImportJob(data.jobId);
  });
  handle(IPC_CHANNELS.executeSpreadsheetImport, (_event, payload: unknown) => {
    const data = z.object({ jobId: z.string().uuid(), token: z.string().uuid().optional(), importWarnings: z.boolean().optional() }).parse(payload);
    const filePath = data.token ? spreadsheetTokens.get(data.token) : undefined;
    if (filePath) {
      const targetDir = join(context.directories.spreadsheetImportsDir, data.jobId);
      mkdirSync(targetDir, { recursive: true });
      const targetPath = join(targetDir, basename(filePath));
      copyFileSync(filePath, targetPath);
      repository.setSpreadsheetImportStoredFilePath(data.jobId, targetPath);
    }
    return repository.executeSpreadsheetImport(data.jobId, { importWarnings: data.importWarnings });
  });
  handle(IPC_CHANNELS.getSpreadsheetImportJob, (_event, payload: unknown) => repository.getSpreadsheetImportJob(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listSpreadsheetImportJobs, (_event, payload: unknown) => repository.listSpreadsheetImportJobs(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.cancelSpreadsheetImportJob, (_event, payload: unknown) => repository.cancelSpreadsheetImportJob(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.revertSpreadsheetImportJob, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    return repository.revertSpreadsheetImportJob(data.id, data.reason);
  });
  handle(IPC_CHANNELS.listPartnerAliases, (_event, payload: unknown) => repository.listPartnerAliases(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createPartnerAlias, (_event, payload: unknown) => repository.createPartnerAlias(payload));
  handle(IPC_CHANNELS.deactivatePartnerAlias, (_event, payload: unknown) => repository.deactivatePartnerAlias(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.resolvePartnerAlias, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), value: z.string().min(1) }).parse(payload);
    return repository.resolvePartnerAlias(data.organizationId, data.value);
  });
  handle(IPC_CHANNELS.selectXmlFile, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "XML NF-e", extensions: ["xml"] }] });
    if (result.canceled || !result.filePaths[0]) return [];
    return registerXmlPaths(result.filePaths);
  });
  handle(IPC_CHANNELS.selectXmlFiles, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile", "multiSelections"], filters: [{ name: "XML NF-e", extensions: ["xml"] }] });
    if (result.canceled) return [];
    return registerXmlPaths(result.filePaths);
  });
  handle(IPC_CHANNELS.selectXmlFolder, async (_event, payload: unknown) => {
    const data = z.object({ includeSubfolders: z.boolean().optional() }).optional().parse(payload) ?? {};
    const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
    if (result.canceled || !result.filePaths[0]) return { folder: null, files: [] };
    const files = findXmlFiles(result.filePaths[0], data.includeSubfolders === true);
    return { folder: result.filePaths[0], files: registerXmlPaths(files) };
  });
  handle(IPC_CHANNELS.getVulpeDevStatus, async () => {
    const collectorAvailable = centralSync.hasSession();
    let collectors: CollectorMonitorStatus[] = [];
    let collectorMonitorError: string | null = collectorAvailable ? null : "Entre no servidor central para consultar o coletor.";
    if (collectorAvailable) {
      try {
        collectors = await centralSync.listCollectorStatuses();
      } catch (error) {
        log.warn("Falha ao consultar o monitor dos coletores", error instanceof Error ? error.message : String(error));
        collectorMonitorError = "Nao foi possivel consultar o servidor agora. Uma nova tentativa sera feita em 30 segundos.";
      }
    }
    const localSources = Object.entries(vulpeDevSources).map(([source, config]) => ({
      source: source as keyof typeof vulpeDevSources,
      label: config.label,
      available: existsSync(config.root) || collectorAvailable
    }));
    const collectorSources = Object.entries(remoteCollectorSources).map(([source, config]) => ({
      source: source as keyof typeof remoteCollectorSources,
      label: config.label,
      available: collectorAvailable
    }));
    return {
      available: true,
      collectors,
      collectorMonitorError,
      sources: [
        ...localSources,
        ...collectorSources,
        { source: "WHATSAPP" as const, label: whatsappBotSource.label, available: collectorAvailable },
        {
          source: "ALL" as const,
          label: "Todas as empresas",
          available: collectorAvailable && localSources.every((item) => item.available)
        }
      ]
    };
  });
  handle(IPC_CHANNELS.sendCollectorCommand, async (_event, payload: unknown) => {
    const data = z.object({
      sourceCode: z.string().trim().regex(/^[A-Z0-9_-]{2,60}$/),
      machineId: z.string().trim().min(4).max(200),
      command: z.enum(["SCAN_NOW", "UPDATE_NOW", "RESTART", "BACKFILL"]),
      periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
    }).parse(payload);
    if (!centralSync.hasSession()) throw new Error("Entre no servidor central para controlar o coletor.");
    if (data.command === "BACKFILL" && (!data.periodStart || !data.periodEnd || data.periodStart > data.periodEnd)) {
      throw new Error("Escolha um periodo valido para enviar as notas antigas.");
    }
    const period = data.command === "BACKFILL" ? { periodStart: data.periodStart as string, periodEnd: data.periodEnd as string } : null;
    return centralSync.sendCollectorCommand(data.sourceCode, data.machineId, data.command, period);
  });
  handle(IPC_CHANNELS.askAssistant, async (_event, payload: unknown) => {
    const data = z.object({
      question: z.string().trim().min(2).max(2000),
      organizationId: z.string().uuid(),
      ownLegalEntityId: z.string().uuid().nullable().optional(),
      history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) })).max(8).optional()
    }).parse(payload);
    if (!centralSync.hasSession()) throw new Error("Entre no servidor central para usar o Assistente.");
    await centralSync.synchronize().catch(() => undefined);
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = `${today.slice(0, 8)}01`;
    const ownLegalEntityId = data.ownLegalEntityId ?? null;
    const billing = repository.getBillingSummary({
      organizationId: data.organizationId,
      ownLegalEntityId,
      periodStart: monthStart,
      periodEnd: today
    });
    const operational = repository.getOperationalIndicators({
      organizationId: data.organizationId,
      ownLegalEntityId,
      periodStart: monthStart,
      periodEnd: today
    });
    const alerts = repository.getDashboardAlerts(data.organizationId, ownLegalEntityId);
    const financial = repository.getFinancialSummary(data.organizationId);
    const openCharges = repository.listClientCharges({ organizationId: data.organizationId })
      .filter((charge) => charge.openAmountCents > 0 && !["DRAFT", "CANCELLED", "REPLACED", "PAID"].includes(charge.status))
      .slice(0, 60)
      .map((charge) => ({
        number: charge.chargeNumber,
        client: repository.getBusinessPartner(charge.clientPartnerId).displayName,
        periodStart: charge.periodStart,
        periodEnd: charge.periodEnd,
        dueDate: charge.dueDate,
        status: charge.status,
        openAmountCents: charge.openAmountCents
      }));
    const openPayables = repository.listAccountsPayable({ organizationId: data.organizationId })
      .filter((payable) => Number(payable.openAmountCents ?? 0) > 0 && !["DRAFT", "CANCELLED", "PAID"].includes(payable.status))
      .slice(0, 40)
      .map((payable) => ({ description: payable.description, dueDate: payable.dueDate, status: payable.status, openAmountCents: Number(payable.openAmountCents ?? 0) }));
    const collectors = await centralSync.listCollectorStatuses().catch(() => []);
    const activeContext = repository.getActiveContext();
    const activeLegalEntity = ownLegalEntityId || activeContext.legalEntityId
      ? repository.getLegalEntity(ownLegalEntityId ?? activeContext.legalEntityId ?? "")
      : null;
    return centralSync.askAssistant({
      question: data.question,
      history: data.history ?? [],
      context: {
        generatedAt: new Date().toISOString(),
        period: { start: monthStart, end: today },
        activeCompany: activeLegalEntity ? { name: activeLegalEntity.tradeName, cnpj: activeLegalEntity.cnpj } : null,
        operational,
        billing,
        financial,
        alerts,
        openCharges,
        openPayables,
        collectors: collectors.map((collector) => ({
          name: collector.sourceLabel,
          online: collector.online,
          status: collector.status,
          lastScanAt: collector.lastScanAt,
          lastSuccessAt: collector.lastSuccessAt,
          lastError: collector.lastError,
          pendingFiles: collector.pendingFiles
        }))
      }
    });
  });
  handle(IPC_CHANNELS.scanVulpeDevXml, async (_event, payload: unknown) => {
    const data = z.object({
      source: z.enum(["VILLA_MG", "VILLA_ES", "VILLA_SP", "GRAO_MG", "GRAO_SP", "WHATSAPP", "ALL"]),
      direction: z.enum(["INBOUND", "OUTBOUND", "BOTH"]),
      periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    }).parse(payload);
    if (data.periodStart > data.periodEnd) throw new Error("A data inicial nao pode ser posterior a data final.");

    const source = data.source as VulpeDevSource;
    const selectedLocalSources = source === "ALL"
      ? (Object.keys(vulpeDevSources) as Array<keyof typeof vulpeDevSources>)
      : source in vulpeDevSources ? [source as keyof typeof vulpeDevSources] : [];
    const selectedCollectorSources = source === "ALL"
      ? (Object.keys(remoteCollectorSources) as Array<keyof typeof remoteCollectorSources>)
      : source in remoteCollectorSources ? [source as keyof typeof remoteCollectorSources] : [];
    const allowedCnpjs = new Set<string>([
      ...selectedLocalSources.map((key) => vulpeDevSources[key].cnpj),
      ...selectedCollectorSources.map((key) => remoteCollectorSources[key].cnpj)
    ]);
    const fromWhatsappBot = source === "WHATSAPP";
    const label = source === "ALL"
      ? "Todas as empresas"
      : fromWhatsappBot
        ? whatsappBotSource.label
      : source in vulpeDevSources
        ? vulpeDevSources[source as keyof typeof vulpeDevSources].label
        : remoteCollectorSources[source as keyof typeof remoteCollectorSources].label;

    const hasAccessKey = context.db.prepare(`
      SELECT 1 FROM fiscal_documents WHERE access_key = ?
      UNION ALL
      SELECT 1 FROM warehouse_movements WHERE access_key = ?
      LIMIT 1
    `);
    const hasAcceptedCancellation = context.db.prepare(`
      SELECT 1 FROM fiscal_document_events
      WHERE access_key = ? AND event_type = 'CANCELLATION' AND status_code IN ('135', '155')
        AND COALESCE(protocol_number, '') <> ''
      LIMIT 1
    `);
    const wasIgnoredByUser = context.db.prepare("SELECT 1 FROM xml_import_files WHERE access_key = ? AND status = 'SKIPPED' AND json_extract(resolution_data_json, '$.ignore') = 1 LIMIT 1");
    const hasFiscalEvent = context.db.prepare(`
      SELECT 1 FROM fiscal_document_events
      WHERE access_key = ? AND event_type = ? AND sequence_number = ? AND COALESCE(protocol_number, '') = COALESCE(?, '')
      LIMIT 1
    `);
    const pending: Array<{ filePath: string; remoteId: string | null; accessKey: string; xmlType: "NFE" | "CANCELLATION" }> = [];
    // Cliente/fornecedor que o bot do WhatsApp sugeriu (chave de acesso -> nome). Por chave, para
    // valer tambem quando a mesma nota chega pelo coletor da empresa e pelo bot.
    const suggestedPartnerByAccessKey = new Map<string, string>();
    // Arquivos da fila do bot: entram sem o filtro de CNPJ proprio e de entrada/saida.
    const whatsappRemoteIds = new Set<string>();
    // "Todas as empresas" traz tambem as notas do bot (pedido do Gabriel, 09/12/2026).
    const includeWhatsapp = fromWhatsappBot || (source === "ALL" && centralSync.hasSession());
    const acceptedCancellationKeys = new Set<string>();
    let authorized = 0;
    let alreadyImported = 0;
    let ignored = 0;
    let ignoredByUser = 0;
    let cancellationEvents = 0;
    let cancellationsAlreadyApplied = 0;
    let canceledInvoicesHidden = 0;
    // XMLs da fila do servidor que ja estao resolvidos neste banco (importados
    // antes, ignorados pelo usuario ou cancelamento ja aplicado). Sem marcar no
    // servidor, voltariam em toda busca e ocupariam o limite da fila.
    const settledRemote: Array<{ id: string; status: "IMPORTED" | "IGNORED"; note: string }> = [];

    const inspectCandidate = (filePath: string, remoteId: string | null): void => {
      const inspection = inspectXmlFile(filePath, randomUUID());
      const extracted = inspection.extractedData as Record<string, unknown> | null;
      const issuer = extracted?.issuer as Record<string, unknown> | undefined;
      const recipient = extracted?.recipient as Record<string, unknown> | undefined;
      const issuerCnpj = inspection.xmlType === "EVENT_CANCELLATION"
        ? inspection.accessKey?.slice(6, 20) ?? ""
        : String(issuer?.cnpjCpf ?? "").replace(/\D/g, "");
      const recipientCnpj = inspection.xmlType === "EVENT_CANCELLATION"
        ? ""
        : String(recipient?.cnpjCpf ?? "").replace(/\D/g, "");
      const documentDate = String(
        inspection.xmlType === "EVENT_CANCELLATION" ? extracted?.eventDate ?? "" : extracted?.issuedAt ?? ""
      ).slice(0, 10);
      const knownDocument = inspection.accessKey ? Boolean(hasAccessKey.get(inspection.accessKey, inspection.accessKey)) : false;
      const acceptedForeignCancellation = inspection.xmlType === "EVENT_CANCELLATION" && knownDocument;
      const belongsToSelectedDirection = fromWhatsappBot || (remoteId !== null && whatsappRemoteIds.has(remoteId)) || (data.direction === "INBOUND"
        ? allowedCnpjs.has(recipientCnpj)
        : data.direction === "OUTBOUND"
          ? allowedCnpjs.has(issuerCnpj)
          : allowedCnpjs.has(recipientCnpj) || allowedCnpjs.has(issuerCnpj));
      if ((!belongsToSelectedDirection && !acceptedForeignCancellation) || documentDate < data.periodStart || documentDate > data.periodEnd) return;

      if (inspection.xmlType === "EVENT_CANCELLATION") {
        const statusCode = String(extracted?.statusCode ?? "");
        const protocolNumber = String(extracted?.protocolNumber ?? "");
        if (inspection.status === "ERROR" || !inspection.accessKey || !["135", "155"].includes(statusCode) || !protocolNumber) {
          ignored += 1;
          return;
        }
        cancellationEvents += 1;
        acceptedCancellationKeys.add(inspection.accessKey);
        const existing = hasFiscalEvent.get(
          inspection.accessKey,
          "CANCELLATION",
          String(extracted?.sequenceNumber ?? "1"),
          protocolNumber
        );
        if (existing) {
          cancellationsAlreadyApplied += 1;
          if (remoteId) settledRemote.push({ id: remoteId, status: "IMPORTED", note: "Cancelamento ja aplicado no Operacoes Cafe" });
        } else pending.push({ filePath, remoteId, accessKey: inspection.accessKey, xmlType: "CANCELLATION" });
        return;
      }
      if (inspection.xmlType !== "NFE_PROC" && inspection.xmlType !== "NFE") {
        ignored += 1;
        return;
      }
      const protocol = extracted?.protocol as Record<string, unknown> | undefined;
      const statusCode = String(protocol?.statusCode ?? "");
      if (inspection.status === "ERROR" || !inspection.accessKey || !["100", "150"].includes(statusCode)) {
        ignored += 1;
        return;
      }
      authorized += 1;
      if (hasAcceptedCancellation.get(inspection.accessKey)) canceledInvoicesHidden += 1;
      else if (wasIgnoredByUser.get(inspection.accessKey)) {
        ignoredByUser += 1;
        if (remoteId) settledRemote.push({ id: remoteId, status: "IGNORED", note: "Marcado como nao cadastrar" });
      } else if (hasAccessKey.get(inspection.accessKey, inspection.accessKey)) {
        alreadyImported += 1;
        if (remoteId) settledRemote.push({ id: remoteId, status: "IMPORTED", note: "Nota ja cadastrada no Operacoes Cafe" });
      }
      else pending.push({ filePath, remoteId, accessKey: inspection.accessKey, xmlType: "NFE" });
    };

    const fallbackCollectorCodes = new Set<string>();
    for (const localSource of selectedLocalSources) {
      const config = vulpeDevSources[localSource];
      if (!existsSync(config.root)) {
        if (centralSync.hasSession()) { config.collectorSourceCodes.forEach((code) => fallbackCollectorCodes.add(code)); continue; }
        if (source !== "ALL") throw new Error(`Pasta da ${config.label} nao encontrada neste computador.`);
        continue;
      }
      for (const period of brazilYearMonthsBetween(data.periodStart, data.periodEnd)) {
        // A Vulpe pode separar XMLs emitidos e recebidos em pastas irmas. Procurar
        // apenas EMITIDO impediria o reconhecimento dos retornos feitos pelo armazem.
        const periodFolders = findNamedDirectories(dirname(config.root), period, 3);
        for (const periodFolder of periodFolders) {
          const candidates = findXmlFiles(periodFolder, true).filter((filePath) => {
            const name = basename(filePath);
            // -procEventoNFe.xml: copia do cancelamento com nome unico (o -eve.xml
            // usa so o minuto e se sobrescreve; ver isCandidateFileName no coletor).
            return /^\d{44}-nfe\.xml$/i.test(name)
              || (/-eve\.xml$/i.test(name) && !/-ped-eve\.xml$/i.test(name))
              || /-procEventoNFe\.xml$/i.test(name);
          });
          candidates.forEach((filePath) => inspectCandidate(filePath, null));
        }
      }
    }

    if (fromWhatsappBot && !centralSync.hasSession()) throw new Error("Entre no servidor central para buscar as notas do WhatsApp.");
    if (selectedCollectorSources.length > 0 || fallbackCollectorCodes.size > 0 || includeWhatsapp) {
      const sourceCodes = [...new Set([
        ...selectedCollectorSources.map((key) => remoteCollectorSources[key].sourceCode),
        ...fallbackCollectorCodes
      ])];
      const remoteFiles = (await Promise.all(sourceCodes.map((sourceCode) => centralSync.listCollectorInbox(sourceCode, data.periodStart, data.periodEnd)))).flat();
      if (includeWhatsapp) {
        // Em "Todas as empresas" uma falha na fila do bot nao derruba a busca das empresas.
        const whatsappFiles = fromWhatsappBot
          ? await centralSync.listCollectorInbox(whatsappBotSource.sourceCode, data.periodStart, data.periodEnd)
          : await centralSync.listCollectorInbox(whatsappBotSource.sourceCode, data.periodStart, data.periodEnd).catch(() => []);
        whatsappFiles.forEach((remoteFile) => whatsappRemoteIds.add(remoteFile.id));
        remoteFiles.push(...whatsappFiles);
      }
      const downloadDir = join(context.directories.xmlImportsDir, "collector-inbox");
      mkdirSync(downloadDir, { recursive: true });
      const allowedYearMonths = new Set(brazilYearMonthsBetween(data.periodStart, data.periodEnd).map((period) => period.slice(2)));
      for (const remoteFile of remoteFiles) {
        if (remoteFile.suggestedPartnerName && remoteFile.accessKey) suggestedPartnerByAccessKey.set(remoteFile.accessKey, remoteFile.suggestedPartnerName);
      }
      const matchingRemoteFiles = remoteFiles.filter((remoteFile) => {
        const accessKey = remoteFile.accessKey ?? "";
        return accessKey.length === 44 && allowedYearMonths.has(accessKey.slice(2, 6));
      });
      for (let offset = 0; offset < matchingRemoteFiles.length; offset += 12) {
        const batch = matchingRemoteFiles.slice(offset, offset + 12);
        const downloaded = await Promise.all(batch.map(async (remoteFile) => {
          const content = await centralSync.downloadCollectorInboxFile(remoteFile.id);
          const targetPath = join(downloadDir, `${remoteFile.id}-${basename(remoteFile.originalFileName)}`);
          writeFileSync(targetPath, content);
          return { targetPath, remoteId: remoteFile.id };
        }));
        downloaded.forEach(({ targetPath, remoteId }) => inspectCandidate(targetPath, remoteId));
      }
    }

    for (let offset = 0; offset < settledRemote.length; offset += 12) {
      await Promise.allSettled(settledRemote.slice(offset, offset + 12)
        .map((item) => centralSync.resolveCollectorInboxFile(item.id, item.status, item.note)));
    }

    // A mesma nota pode vir do coletor da empresa e do bot: entra uma vez so na revisao.
    // A copia que sobra continua na fila do servidor e e baixada como "ja cadastrada"
    // na proxima busca, depois que a nota for lancada.
    const seenPending = new Set<string>();
    const visiblePending = pending.filter((candidate) => {
      const pendingKey = `${candidate.xmlType}:${candidate.accessKey}`;
      if (seenPending.has(pendingKey)) return false;
      seenPending.add(pendingKey);
      if (candidate.xmlType !== "NFE" || !acceptedCancellationKeys.has(candidate.accessKey)) return true;
      canceledInvoicesHidden += 1;
      return false;
    });
    const files = visiblePending.flatMap(({ filePath, remoteId, accessKey, xmlType }) => {
      const [registered] = registerXmlPaths([filePath]);
      if (!registered) return [];
      if (remoteId) collectorInboxTokens.set(registered.token, remoteId);
      return [{ ...registered, suggestedPartnerName: xmlType === "NFE" ? suggestedPartnerByAccessKey.get(accessKey) ?? null : null }];
    });
    return {
      source,
      label,
      direction: data.direction,
      period: data.periodStart.slice(0, 7).replace("-", ""),
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      authorized,
      alreadyImported,
      pendingReview: files.length,
      ignored,
      ignoredByUser,
      cancellationEvents,
      cancellationsAlreadyApplied,
      canceledInvoicesHidden,
      files
    };
  });
  // Aviso discreto no rodape: quantas notas que os coletores ja mandaram ao
  // servidor ainda nao foram lancadas (emitidas pelas empresas proprias e de
  // entrada). So olha a chave de acesso (sem baixar os XMLs) e so notas
  // emitidas no mes atual (decisao do Gabriel, 04/12/2026: pendencias de meses
  // anteriores continuam na busca completa de Notas e operacoes).
  handle(IPC_CHANNELS.getPendingCollectorNotes, async () => {
    if (!centralSync.hasSession()) return null;
    if (pendingNotesCache && Date.now() - pendingNotesCache.at < 2 * 60_000) return pendingNotesCache.value;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const periodStart = `${today.slice(0, 7)}-01`;
    // A chave traz o AAMM da emissao: o servidor ja filtra por ele, e aqui se confere de novo.
    const currentYearMonth = today.slice(2, 4) + today.slice(5, 7);
    const sourceCodes = [...new Set([
      ...Object.values(vulpeDevSources).flatMap((config) => config.collectorSourceCodes),
      ...Object.values(remoteCollectorSources).map((config) => config.sourceCode)
    ])];
    const ownCnpjs = new Set<string>([
      ...Object.values(vulpeDevSources).map((config) => config.cnpj),
      ...Object.values(remoteCollectorSources).map((config) => config.cnpj)
    ]);
    const files = (await Promise.all(sourceCodes.map((sourceCode) => centralSync.listCollectorInbox(sourceCode, periodStart, today).catch(() => [])))).flat();
    const isKnown = context.db.prepare(`
      SELECT 1 FROM fiscal_documents WHERE access_key = ?
      UNION ALL SELECT 1 FROM warehouse_movements WHERE access_key = ?
      UNION ALL SELECT 1 FROM fiscal_document_events WHERE access_key = ? AND event_type = 'CANCELLATION' AND status_code IN ('135', '155')
      UNION ALL SELECT 1 FROM xml_import_files WHERE access_key = ? AND status = 'SKIPPED' AND json_extract(resolution_data_json, '$.ignore') = 1
      LIMIT 1
    `);
    const emitted = new Set<string>();
    const inbound = new Set<string>();
    for (const file of files) {
      const accessKey = String(file.accessKey ?? "");
      if (file.xmlType !== "NFE" || !/^\d{44}$/.test(accessKey) || accessKey.slice(20, 22) !== "55") continue;
      if (accessKey.slice(2, 6) !== currentYearMonth) continue;
      if (emitted.has(accessKey) || inbound.has(accessKey)) continue;
      if (isKnown.get(accessKey, accessKey, accessKey, accessKey)) continue;
      // O coletor so envia nota em que uma empresa propria e emitente ou destinataria.
      (ownCnpjs.has(accessKey.slice(6, 20)) ? emitted : inbound).add(accessKey);
    }
    const value = { emitted: emitted.size, inbound: inbound.size, periodStart, periodEnd: today };
    pendingNotesCache = { at: Date.now(), value };
    return value;
  });
  handle(IPC_CHANNELS.registerDroppedXmlFiles, (_event, payload: unknown) => {
    const data = z.object({ paths: z.array(z.string().min(1)).min(1).max(100) }).parse(payload);
    const xmlPaths = data.paths.filter((filePath) => filePath.toLowerCase().endsWith(".xml"));
    if (xmlPaths.length === 0) throw new Error("Arraste somente arquivos XML.");
    return registerXmlPaths(xmlPaths);
  });
  handle(IPC_CHANNELS.inspectXmlFiles, (_event, payload: unknown) => {
    const tokens = z.array(z.string().uuid()).parse(payload);
    return tokens.map((token) => {
      const filePath = xmlTokens.get(token);
      if (!filePath) throw new Error("Arquivo XML temporario nao encontrado.");
      return inspectXmlFile(filePath, token);
    });
  });
  handle(IPC_CHANNELS.createXmlImportDraft, (_event, payload: unknown) => repository.createXmlImportDraft(payload));
  handle(IPC_CHANNELS.addXmlImportFiles, (_event, payload: unknown) => {
    const data = z.object({ jobId: z.string().uuid(), tokens: z.array(z.string().uuid()) }).parse(payload);
    data.tokens.forEach((token) => {
      const filePath = xmlTokens.get(token);
      if (!filePath) throw new Error("Arquivo XML temporario nao encontrado.");
      const inspection = inspectXmlFile(filePath, token);
      repository.addXmlImportFile({
        importJobId: data.jobId,
        originalFileName: inspection.originalFileName,
        fileHash: inspection.fileHash,
        fileSize: inspection.fileSize,
        xmlType: inspection.xmlType,
        accessKey: inspection.accessKey,
        status: inspection.status,
        errorCode: inspection.errorCode,
        errorMessage: inspection.errorMessage,
        warningCodes: inspection.warnings,
        extractedData: inspection.extractedData,
        resolutionData: null
      });
    });
    return repository.getXmlImportJob(data.jobId);
  });
  handle(IPC_CHANNELS.updateXmlImportSettings, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), settings: z.record(z.string(), z.unknown()) }).parse(payload);
    return repository.updateXmlImportSettings(data.id, data.settings);
  });
  handle(IPC_CHANNELS.validateXmlImportJob, (_event, payload: unknown) => repository.validateXmlImportJob(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.updateXmlImportFileResolution, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), resolution: z.unknown() }).parse(payload);
    return repository.updateXmlImportFileResolution(data.id, data.resolution);
  });
  handle(IPC_CHANNELS.applyXmlBulkResolution, (_event, payload: unknown) => {
    const data = z.object({ jobId: z.string().uuid(), fileIds: z.array(z.string().uuid()), resolution: z.unknown() }).parse(payload);
    return repository.applyXmlBulkResolution(data.jobId, data.fileIds, data.resolution);
  });
  handle(IPC_CHANNELS.executeXmlImportJob, async (_event, payload: unknown) => {
    const data = z.object({ jobId: z.string().uuid(), tokens: z.array(z.string().uuid()).optional() }).parse(payload);
    pendingNotesCache = null; // a contagem do rodape volta a ser conferida
    const details = repository.getXmlImportJob(data.jobId);
    const filesByHash = new Map(details.files.map((file) => [file.fileHash, file]));
    (data.tokens ?? []).forEach((token) => {
      const filePath = xmlTokens.get(token);
      if (!filePath) return;
      const inspection = inspectXmlFile(filePath, token);
      const file = filesByHash.get(inspection.fileHash);
      if (!file) return;
      const targetDir = join(context.directories.xmlImportsDir, data.jobId);
      mkdirSync(targetDir, { recursive: true });
      const targetPath = join(targetDir, safeXmlTargetName(inspection));
      copyFileSync(filePath, targetPath);
      repository.setXmlImportFileStoredPath(file.id, targetPath);
    });
    const result = await repository.executeXmlImportJob(data.jobId);
    const completedByHash = new Map(result.files.map((file) => [file.fileHash, file]));
    const resolutions: Array<Promise<void>> = [];
    for (const token of data.tokens ?? []) {
      const collectorId = collectorInboxTokens.get(token);
      const filePath = xmlTokens.get(token);
      if (!collectorId || !filePath) continue;
      const inspection = inspectXmlFile(filePath, token);
      const completed = completedByHash.get(inspection.fileHash);
      if (completed?.status === "IMPORTED") {
        resolutions.push(centralSync.resolveCollectorInboxFile(collectorId, "IMPORTED", "Processado pelo Operacoes Cafe"));
        collectorInboxTokens.delete(token);
      } else if (completed?.status === "SKIPPED") {
        resolutions.push(centralSync.resolveCollectorInboxFile(collectorId, "IGNORED", "Marcado como nao cadastrar"));
        collectorInboxTokens.delete(token);
      }
    }
    await Promise.allSettled(resolutions);
    return result;
  });
  handle(IPC_CHANNELS.listSkippedXmlNotes, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), periodStart: z.string().nullable().optional(), periodEnd: z.string().nullable().optional() }).parse(payload);
    return repository.listSkippedXmlNotes(data);
  });
  // "Voltar a mostrar": tira a marca neste banco e devolve o XML do coletor para
  // a fila (pendente) no servidor, para a nota aparecer na proxima busca da Vulpe.
  handle(IPC_CHANNELS.restoreSkippedXmlNote, async (_event, payload: unknown) => {
    const accessKey = z.string().regex(/^\d{44}$/).parse(payload);
    const { restored } = repository.restoreSkippedXmlNote(accessKey);
    let collectorReopened = 0;
    let warning: string | null = null;
    if (centralSync.hasSession()) {
      try {
        collectorReopened = (await centralSync.reopenCollectorInboxFiles(accessKey)).reopened;
      } catch (error) {
        warning = `A marca foi tirada, mas o arquivo do coletor nao voltou para a fila: ${error instanceof Error ? error.message : "erro desconhecido"}.`;
      }
    }
    return { restored, collectorReopened, warning };
  });
  handle(IPC_CHANNELS.setXmlImportFileDeferred, (_event, payload: unknown) => {
    const data = z.object({ jobId: z.string().uuid(), fileId: z.string().uuid(), deferred: z.boolean() }).parse(payload);
    return repository.setXmlImportFileDeferred(data.jobId, data.fileId, data.deferred);
  });
  handle(IPC_CHANNELS.getXmlImportJobProgress, (_event, payload: unknown) => repository.getXmlImportJobProgress(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listXmlImportJobs, (_event, payload: unknown) => repository.listXmlImportJobs(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.getXmlImportJob, (_event, payload: unknown) => repository.getXmlImportJob(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.cancelXmlImportJob, (_event, payload: unknown) => repository.cancelXmlImportJob(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.revertXmlImportJob, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    return repository.revertXmlImportJob(data.id, data.reason);
  });
  handle(IPC_CHANNELS.listFiscalDocumentEvents, (_event, payload: unknown) => repository.listFiscalDocumentEvents(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.getFiscalDocumentEvent, (_event, payload: unknown) => repository.getFiscalDocumentEvent(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.linkPendingFiscalDocumentEvents, (_event, payload: unknown) => repository.linkPendingFiscalDocumentEvents(z.string().regex(/^\d{44}$/).parse(payload)));
  handle(IPC_CHANNELS.listProductAliases, (_event, payload: unknown) => repository.listProductAliases(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createProductAlias, (_event, payload: unknown) => repository.createProductAlias(payload));
  handle(IPC_CHANNELS.updateProductAlias, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateProductAlias(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateProductAlias, (_event, payload: unknown) => repository.activateProductAlias(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateProductAlias, (_event, payload: unknown) => repository.deactivateProductAlias(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.resolveProductAlias, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), criteria: z.object({ issuerPartnerLegalEntityId: z.string().uuid().nullable().optional(), sourceProductCode: z.string().nullable().optional(), sourceDescription: z.string().min(1), ncm: z.string().nullable().optional() }) }).parse(payload);
    return repository.resolveProductAlias(data.organizationId, data.criteria);
  });
  handle(IPC_CHANNELS.listOperationClassificationRules, (_event, payload: unknown) => repository.listOperationClassificationRules(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createOperationClassificationRule, (_event, payload: unknown) => repository.createOperationClassificationRule(payload));
  handle(IPC_CHANNELS.updateOperationClassificationRule, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateOperationClassificationRule(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateOperationClassificationRule, (_event, payload: unknown) => repository.activateOperationClassificationRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateOperationClassificationRule, (_event, payload: unknown) => repository.deactivateOperationClassificationRule(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.resolveOperationClassificationRule, (_event, payload: unknown) => repository.resolveOperationClassificationRule(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), issuerPartnerLegalEntityId: z.string().uuid().nullable().optional(), recipientPartnerLegalEntityId: z.string().uuid().nullable().optional(), productId: z.string().uuid().nullable().optional() }).parse(payload)));
  handle(IPC_CHANNELS.compareXmlWithExisting, (_event, payload: unknown) => repository.compareXmlWithExisting(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.mergeXmlIntoExisting, async (_event, payload: unknown) => {
    const data = z.object({ fileId: z.string().uuid(), decision: z.string().min(1) }).parse(payload);
    const result = repository.mergeXmlIntoExisting(data.fileId, data.decision);
    return result;
  });
  handle(IPC_CHANNELS.getFiscalDocumentMergeHistory, (_event, payload: unknown) => repository.getFiscalDocumentMergeHistory(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.suggestChargePeriods, (_event, payload: unknown) => repository.suggestChargePeriods(payload));
  handle(IPC_CHANNELS.findEligibleChargeOperations, (_event, payload: unknown) => repository.findEligibleOperations(payload));
  handle(IPC_CHANNELS.getPartnerRateSummary, (_event, payload: unknown) => repository.getPartnerRateSummary(payload));
  handle(IPC_CHANNELS.createClientChargeDraft, async (_event, payload: unknown) => {
    const result = repository.createClientChargeDraft(payload);
    return result;
  });
  handle(IPC_CHANNELS.reserveChargeOperations, async (_event, payload: unknown) => {
    const data = z.object({ clientChargeId: z.string().uuid(), operationIds: z.array(z.string().uuid()) }).parse(payload);
    const result = repository.reserveOperations(data.clientChargeId, data.operationIds);
    return result;
  });
  handle(IPC_CHANNELS.releaseChargeOperations, async (_event, payload: unknown) => {
    const data = z.object({ clientChargeId: z.string().uuid(), operationIds: z.array(z.string().uuid()).optional() }).parse(payload);
    const result = repository.releaseOperations(data.clientChargeId, data.operationIds);
    return result;
  });
  handle(IPC_CHANNELS.addChargeAdjustment, async (_event, payload: unknown) => {
    const result = repository.addChargeAdjustment(payload);
    return result;
  });
  handle(IPC_CHANNELS.removeChargeAdjustment, async (_event, payload: unknown) => {
    const result = repository.removeChargeAdjustment(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.applyChargeCredit, async (_event, payload: unknown) => {
    const result = repository.applyCredit(payload);
    return result;
  });
  handle(IPC_CHANNELS.submitClientChargeForReview, async (_event, payload: unknown) => {
    const result = repository.submitClientChargeForReview(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.issueClientCharge, async (_event, payload: unknown) => {
    const result = await repository.issueClientCharge(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.createChargeCteReceivable, (_event, payload: unknown) => repository.createCteSheetReceivableCharge(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.cancelClientCharge, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    const result = repository.cancelClientCharge(data.id, data.reason);
    return result;
  });
  handle(IPC_CHANNELS.deleteClientCharge, async (_event, payload: unknown) => {
    const id = z.string().uuid().parse(payload);
    repository.deleteClientCharge(id);
  });
  handle(IPC_CHANNELS.listClientCharges, (_event, payload: unknown) => repository.listClientCharges(z.object({ organizationId: z.string().uuid().optional(), clientPartnerId: z.string().uuid().optional(), status: z.string().optional(), readOnly: z.boolean().optional() }).optional().parse(payload) ?? {}));
  handle(IPC_CHANNELS.getClientCharge, (_event, payload: unknown) => repository.getClientCharge(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.regenerateChargeDocuments, async (_event, payload: unknown) => {
    return repository.regenerateChargeDocuments(z.string().uuid().parse(payload));
  });
  const periodComparison = (payload: unknown) => {
    const report = repository.getPeriodComparison(payload);
    const { themeOrganizationId } = periodComparisonInputSchema.parse(payload);
    const organization = repository.getOrganization(themeOrganizationId ?? repository.listOrganizations()[0].id);
    return { report, svg: buildPeriodComparisonSvg(report, periodComparisonThemeForOrganization(organization)) };
  };
  handle(IPC_CHANNELS.getPeriodComparison, async (_event, payload: unknown) => {
    // Mesmo criterio do Resumo: tenta trazer a revisao central mais recente,
    // mas continua com os dados locais se o computador estiver offline.
    await centralSync.synchronize().catch(() => undefined);
    return periodComparison(payload);
  });
  handle(IPC_CHANNELS.exportPeriodComparisonImage, async (_event, payload: unknown) => {
    const { report, svg } = periodComparison(payload);
    const image = await renderPeriodComparisonImage(svg);
    if (image.isEmpty()) throw new Error("Nao foi possivel gerar a imagem do comparativo.");
    const labels = report.periods.map((period) => period.label.replace(/\//g, "-")).join(" x ");
    const destination = await dialog.showSaveDialog({
      title: "Salvar comparativo em imagem",
      defaultPath: `Comparativo ${labels}.png`,
      filters: [{ name: "Imagem PNG", extensions: ["png"] }]
    });
    if (destination.canceled || !destination.filePath) return false;
    writeFileSync(destination.filePath, image.toPNG());
    const error = await shell.openPath(destination.filePath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.copyPeriodComparisonImage, async (_event, payload: unknown) => {
    const image = await renderPeriodComparisonImage(periodComparison(payload).svg);
    if (image.isEmpty()) throw new Error("Nao foi possivel gerar a imagem do comparativo.");
    clipboard.writeImage(image);
  });
  handle(IPC_CHANNELS.exportPartnerPeriodReport, async (_event, payload: unknown) => {
    const report = getPartnerPeriodReport(repository, payload);
    if (!report.rows.length) throw new Error("Nenhuma nota encontrada para esse cliente e periodo com os filtros selecionados.");
    const name = buildChargeExportFileName(report.clientName, report.filters.periodStart, report.filters.periodEnd, "pdf");
    const result = await dialog.showSaveDialog({ title: "Salvar controle de notas do periodo", defaultPath: `Controle-${name}`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (result.canceled || !result.filePath) return false;
    writeFileSync(result.filePath, await buildPartnerPeriodReportPdf(report));
    const error = await shell.openPath(result.filePath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.exportChargeControlWorkbook, async (event, payload: unknown) => {
    const data = z.object({
      chargeIds: z.array(z.string().uuid()).min(1).max(10_000),
      filterDescription: z.string().trim().max(500).optional()
    }).parse(payload);
    const rows = getChargeControlRows(repository, data.chargeIds);
    const workbook = await buildChargeControlWorkbook({ rows, filterDescription: data.filterDescription });
    const today = new Date().toISOString().slice(0, 10);
    const dialogOptions = {
      title: "Salvar controle interno de cobrancas",
      defaultPath: `Controle-interno-cobrancas-${today}.xlsx`,
      filters: [{ name: "Planilha Excel", extensions: ["xlsx"] }]
    };
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    const destination = parentWindow
      ? await dialog.showSaveDialog(parentWindow, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions);
    if (destination.canceled || !destination.filePath) return false;
    writeFileSync(destination.filePath, workbook);
    const openError = await shell.openPath(destination.filePath);
    if (openError) throw new Error(openError);
    return true;
  });
  handle(IPC_CHANNELS.printChargeControl, async (event, payload: unknown) => {
    const data = z.object({
      chargeIds: z.array(z.string().uuid()).min(1).max(10_000),
      filterDescription: z.string().trim().max(500).optional()
    }).parse(payload);
    const rows = getChargeControlRows(repository, data.chargeIds);
    const html = buildChargeControlPrintHtml({ rows, filterDescription: data.filterDescription });
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    const printWindow = new BrowserWindow({
      show: false,
      parent: parentWindow ?? undefined,
      webPreferences: { sandbox: true }
    });
    try {
      await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      return await new Promise<boolean>((resolve, reject) => {
        printWindow.webContents.print(
          { silent: false, printBackground: true, landscape: false },
          (success, failureReason) => {
            if (!success && failureReason && !/cancel/i.test(failureReason)) {
              reject(new Error(failureReason));
              return;
            }
            resolve(success);
          }
        );
      });
    } finally {
      if (!printWindow.isDestroyed()) printWindow.destroy();
    }
  });
  // ---------- Consulta de NF-e ----------
  const nfeDownload = async (fileName: string, data: Buffer): Promise<boolean> => {
    const dir = mkdtempSync(join(tmpdir(), "nfe-"));
    const target = join(dir, fileName.replace(/[\\/:*?"<>|]/g, "-"));
    writeFileSync(target, data);
    const result = await shell.openPath(target);
    if (result) throw new Error(result);
    return true;
  };
  const nfeCopyDownload = async (file: { path: string; name: string }): Promise<boolean> => nfeDownload(file.name, readFileSync(file.path));
  handle(IPC_CHANNELS.nfeConsultSearch, (_event, payload: unknown) => {
    const data = z.object({
      search: z.string().max(200).nullable().optional(),
      status: z.enum(["ALL", "ACTIVE", "CANCELED"]).optional(),
      organizationId: z.string().uuid().nullable().optional(),
      ownLegalEntityId: z.string().uuid().nullable().optional(),
      periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      limit: z.number().int().min(1).max(1000).optional()
    }).parse(payload ?? {});
    return repository.searchNfeConsult(data);
  });
  handle(IPC_CHANNELS.nfeConsultDossier, (_event, payload: unknown) => repository.getNfeDossier(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.nfeConsultDownloadCollectorDocument, async (_event, payload: unknown) => {
    const file = await repository.readCollectorDocumentForNfe(z.string().uuid().parse(payload));
    return nfeDownload(file.name, file.data);
  });
  handle(IPC_CHANNELS.nfeConsultDownloadXml, async (_event, payload: unknown) => {
    const files = await repository.readFiscalDocumentXmls(z.string().uuid().parse(payload));
    if (!files.length) throw new Error("O XML desta nota nao esta guardado.");
    for (const file of files) await nfeDownload(file.name, file.data);
    return true;
  });
  handle(IPC_CHANNELS.nfeConsultDownloadDanfe, async (_event, payload: unknown) => {
    const pdf = await repository.buildNfeDanfe(z.string().uuid().parse(payload));
    return nfeDownload(pdf.fileName, pdf.data);
  });
  handle(IPC_CHANNELS.nfeConsultDownloadAttachment, (_event, payload: unknown) => nfeCopyDownload(repository.getFiscalDocumentAttachmentFile(z.string().uuid().parse(payload))));
  handle(IPC_CHANNELS.nfeConsultDownloadDealDocument, (_event, payload: unknown) => nfeCopyDownload(repository.getDealDocumentFileForNfe(z.string().uuid().parse(payload))));
  handle(IPC_CHANNELS.nfeConsultDownloadZip, async (_event, payload: unknown) => {
    const zip = await repository.buildNfeDossierZip(z.string().uuid().parse(payload));
    return nfeDownload(zip.fileName, zip.data);
  });
  handle(IPC_CHANNELS.nfeConsultAddAttachments, async (_event, payload: unknown) => {
    const data = z.object({
      fiscalDocumentId: z.string().uuid(),
      kind: z.enum(["PAYMENT_PROOF", "DEAL_CONFIRMATION", "NFE_PDF", "MDFE_XML", "MDFE_PDF", "OTHER"]),
      notes: z.string().max(300).nullable().optional()
    }).parse(payload);
    const result = await dialog.showOpenDialog({
      title: "Escolha os arquivos da nota",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Documentos", extensions: ["pdf", "png", "jpg", "jpeg", "webp", "xml", "txt", "doc", "docx", "xls", "xlsx", "zip"] }]
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    const session = auth.requireSession("operations.manage");
    return repository.addFiscalDocumentAttachments({ ...data, sourcePaths: result.filePaths, username: session.user.username });
  });
  handle(IPC_CHANNELS.nfeConsultRemoveAttachment, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().max(300).nullable().optional() }).parse(payload);
    const session = auth.requireSession("operations.manage");
    repository.removeFiscalDocumentAttachment({ ...data, username: session.user.username });
  });
  handle(IPC_CHANNELS.linkMissingXmlCompanies, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid().nullable().optional(), dryRun: z.boolean().optional() }).parse(payload ?? {});
    return repository.linkMissingXmlCompanies({ organizationId: data.organizationId ?? null, dryRun: data.dryRun ?? true });
  });
  handle(IPC_CHANNELS.removeDuplicateFiscalDocumentItems, (_event, payload: unknown) => {
    const data = z.object({ fiscalDocumentId: z.string().uuid(), dryRun: z.boolean().optional() }).parse(payload);
    return repository.removeDuplicateFiscalDocumentItems(data.fiscalDocumentId, data.dryRun ?? true);
  });
  handle(IPC_CHANNELS.exportChargePartnerVersion, async (_event, payload: unknown) => {
    const data = z.object({
      chargeId: z.string().uuid(), excludedOperationIds: z.array(z.string().uuid()).max(5000), excludedAdjustmentIds: z.array(z.string().uuid()).max(5000),
      internalRateCents: z.number().int().min(0).nullable(), externalRateCents: z.number().int().min(0).nullable(),
      companyRates: z.array(z.object({ company: z.string().trim().min(1).max(300), rateCents: z.number().int().min(0) })).max(500).optional(),
      clientName: z.string().trim().max(200).nullable().optional(), format: z.enum(["pdf", "xlsx"])
    }).parse(payload);
    const { bytes, detail, clientName } = await repository.buildChargePartnerVersion(data);
    const baseName = buildChargeExportFileName(clientName, detail.charge.periodStart, detail.charge.periodEnd, "pdf").replace(/\.pdf$/i, "");
    const fileName = `${baseName} - versao parceiro.${data.format}`;
    const result = await dialog.showSaveDialog({ title: "Salvar versão para o parceiro", defaultPath: fileName, filters: [{ name: data.format === "pdf" ? "PDF" : "Planilha Excel", extensions: [data.format] }] });
    if (result.canceled || !result.filePath) return false;
    writeFileSync(result.filePath, bytes);
    const error = await shell.openPath(result.filePath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.exportChargeCteSheet, async (_event, payload: unknown) => {
    const data = z.object({ chargeId: z.string().uuid(), format: z.enum(["pdf", "xlsx"]) }).parse(payload);
    const { bytes } = await repository.buildChargeCteDocument(data.chargeId, data.format);
    const isPdf = data.format === "pdf";
    const result = await dialog.showSaveDialog({ title: isPdf ? "Salvar PDF PHT (CT-e)" : "Salvar planilha PHT (CT-e)", defaultPath: isPdf ? "PHT.pdf" : "PHT.xlsx", filters: [{ name: isPdf ? "PDF" : "Planilha Excel", extensions: [data.format] }] });
    if (result.canceled || !result.filePath) return false;
    writeFileSync(result.filePath, bytes);
    const error = await shell.openPath(result.filePath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.openChargeDocument, async (event, payload: unknown) => {
    const data = z.object({ chargeId: z.string().uuid(), kind: z.enum(["pdf", "image"]) }).parse(payload);
    const regenerated = await repository.regenerateChargeDocuments(data.chargeId);
    const filePath = repository.getChargeDocumentPath(regenerated.charge.id, data.kind);
    const client = repository.getBusinessPartner(regenerated.charge.clientPartnerId);
    const exportFileName = buildChargeExportFileName(client.displayName, regenerated.charge.periodStart, regenerated.charge.periodEnd, data.kind);
    const dialogOptions = { title: "Salvar cobranca por periodo", defaultPath: exportFileName, filters: [{ name: data.kind === "pdf" ? "PDF" : "Imagem PNG", extensions: [data.kind === "pdf" ? "pdf" : "png"] }] };
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    // A geracao da imagem usa uma janela Electron oculta. Sem vincular o
    // dialogo de salvamento a janela principal, o Windows pode abri-lo atras
    // do aplicativo e o clique parece nao ter funcionado.
    const destination = parentWindow
      ? await dialog.showSaveDialog(parentWindow, dialogOptions)
      : await dialog.showSaveDialog(dialogOptions);
    if (destination.canceled || !destination.filePath) return false;
    const exportedPath = copyGeneratedFileToPath(filePath, destination.filePath);
    const result = await shell.openPath(exportedPath);
    if (result) throw new Error(result);
    return true;
  });
  handle(IPC_CHANNELS.listLedgerEntries, (_event, payload: unknown) => repository.listLedgerEntries(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().optional(), clientPartnerId: z.string().uuid().optional(), periodStart: z.string().nullable().optional(), periodEnd: z.string().nullable().optional() }).parse(payload)));
  handle(IPC_CHANNELS.createLedgerEntry, async (_event, payload: unknown) => {
    const result = repository.createLedgerEntry(payload);
    return result;
  });
  handle(IPC_CHANNELS.cancelLedgerEntry, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().trim().min(1) }).parse(payload);
    return repository.cancelLedgerEntry(data.id, data.reason);
  });
  handle(IPC_CHANNELS.rescheduleLedgerEntry, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(payload);
    return repository.rescheduleLedgerEntry(data.id, data.entryDate);
  });
  handle(IPC_CHANNELS.updateLedgerEntry, async (_event, payload: unknown) => {
    const data = z.object({
      id: z.string().uuid(), description: z.string().trim().min(1).max(300), notes: z.string().trim().max(2000).nullable(),
      amountCents: z.number().int().positive(), applyToFollowing: z.boolean().optional()
    }).parse(payload);
    return repository.updateLedgerEntry(data);
  });
  handle(IPC_CHANNELS.createAdvance, async (_event, payload: unknown) => {
    const result = repository.createAdvance(payload);
    return result;
  });
  handle(IPC_CHANNELS.createCredit, async (_event, payload: unknown) => {
    const result = repository.createCredit(payload);
    return result;
  });
  handle(IPC_CHANNELS.getAvailableCredits, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid(), clientPartnerId: z.string().uuid() }).parse(payload);
    return repository.getAvailableCredits(data.organizationId, data.ownLegalEntityId, data.clientPartnerId);
  });
  handle(IPC_CHANNELS.createClientPayment, async (_event, payload: unknown) => {
    const result = repository.createClientPayment(payload);
    return result;
  });
  handle(IPC_CHANNELS.allocateClientPayment, async (_event, payload: unknown) => {
    const result = repository.allocatePayment(payload);
    return result;
  });
  handle(IPC_CHANNELS.cancelClientPayment, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().trim().min(1) }).parse(payload);
    return repository.cancelClientPayment(data.id, data.reason);
  });
  handle(IPC_CHANNELS.generateClientPaymentReceipt, (_event, payload: unknown) => repository.generateClientPaymentReceipt(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.openClientPaymentReceipt, async (_event, payload: unknown) => {
    const data = z.object({ paymentId: z.string().uuid(), kind: z.enum(["pdf", "image"]) }).parse(payload);
    const payment = await repository.generateClientPaymentReceipt(data.paymentId);
    const filePath = repository.getClientPaymentReceiptPath(payment.id, data.kind);
    const client = repository.getBusinessPartner(payment.clientPartnerId);
    const extension = data.kind === "pdf" ? "pdf" : "png";
    const generatedDateParts = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const datePart = (type: Intl.DateTimeFormatPartTypes) => generatedDateParts.find((part) => part.type === type)?.value ?? "";
    const year = datePart("year");
    const month = datePart("month");
    const day = datePart("day");
    const fileName = `${formatExportName(client.displayName)} ${day}-${month}-${year}.${extension}`;
    const destination = await dialog.showSaveDialog({
      title: data.kind === "pdf" ? "Salvar recibo em PDF" : "Salvar recibo em imagem",
      defaultPath: fileName,
      filters: [{ name: data.kind === "pdf" ? "Documento PDF" : "Imagem PNG", extensions: [extension] }]
    });
    if (destination.canceled || !destination.filePath) return false;
    const exportedPath = copyGeneratedFileToPath(filePath, destination.filePath);
    const error = await shell.openPath(exportedPath);
    if (error) throw new Error(error);
    return true;
  });
  handle(IPC_CHANNELS.getBillingSummary, async (_event, payload: unknown) => {
    const input = z.union([z.string().uuid(), z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional(), includeAllCompanies: z.boolean().optional(), periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() })]).parse(payload);
    // Tenta trazer a revisao mais recente antes do calculo. Se o computador
    // estiver offline, o modo local continua disponivel e o rodape exibe o erro.
    await centralSync.synchronize().catch(() => undefined);
    return repository.getBillingSummary(input);
  });
  handle(IPC_CHANNELS.getDashboardAlerts, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional() }).parse(payload);
    return repository.getDashboardAlerts(data.organizationId, data.ownLegalEntityId);
  });
  handle(IPC_CHANNELS.ignorePreviousPeriodBillingAlert, (_event, payload: unknown) => {
    const data = z.object({
      organizationId: z.string().uuid(),
      ownLegalEntityId: z.string().uuid(),
      clientPartnerId: z.string().uuid(),
      periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().trim().min(3).max(500)
    }).parse(payload);
    return repository.ignorePreviousPeriodBillingAlert(data);
  });
  handle(IPC_CHANNELS.listTransferReconciliations, (_event, payload: unknown) => repository.listTransferReconciliations(
    z.object({ organizationId: z.string().uuid(), clientPartnerId: z.string().uuid().optional(), status: z.enum(["ALL", "DRAFT", "COMPLETED", "CANCELLED"]).optional() }).parse(payload)
  ));
  handle(IPC_CHANNELS.listTransferReconciliationInvoices, (_event, payload: unknown) => repository.listTransferReconciliationInvoices(
    z.object({ organizationId: z.string().uuid(), clientPartnerId: z.string().uuid(), counterpartyRole: z.enum(["CLIENT", "SUPPLIER"]).optional(), reconciliationId: z.string().uuid().optional(), partyDocuments: z.array(z.string().max(20)).max(20).optional() }).parse(payload)
  ));
  handle(IPC_CHANNELS.getTransferReconciliation, (_event, payload: unknown) => repository.getTransferReconciliation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.saveTransferReconciliation, (_event, payload: unknown) => repository.saveTransferReconciliation(
    z.object({
      id: z.string().uuid().optional(), organizationId: z.string().uuid(), clientPartnerId: z.string().uuid(),
      counterpartyRole: z.enum(["CLIENT", "SUPPLIER"]).optional(),
      sourceMode: z.enum(["INVOICES", "MANUAL"]).optional(), manualSourceCents: z.number().int().positive().nullable().optional(),
      referenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), title: z.string().nullable().optional(), notes: z.string().nullable().optional(),
      status: z.enum(["DRAFT", "COMPLETED"]).optional(),
      invoices: z.array(z.object({ fiscalDocumentId: z.string().uuid(), sourceAmountCents: z.number().int().positive() })),
      payments: z.array(z.object({ id: z.string().uuid().optional(), beneficiaryName: z.string().trim().min(1), beneficiaryDocument: z.string().nullable().optional(), description: z.string().nullable().optional(), paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), amountCents: z.number().int().positive(), notes: z.string().nullable().optional() }))
    }).parse(payload)
  ));
  handle(IPC_CHANNELS.cancelTransferReconciliation, (_event, payload: unknown) => repository.cancelTransferReconciliation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deleteTransferReconciliation, (_event, payload: unknown) => repository.deleteTransferReconciliation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listTransferReconciliationClientBalances, (_event, payload: unknown) => repository.listTransferReconciliationClientBalances(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listExpenseCategories, (_event, payload: unknown) => repository.listExpenseCategories(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createExpenseCategory, (_event, payload: unknown) => repository.createExpenseCategory(payload));
  handle(IPC_CHANNELS.updateExpenseCategory, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateExpenseCategory(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateExpenseCategory, (_event, payload: unknown) => repository.activateExpenseCategory(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateExpenseCategory, (_event, payload: unknown) => repository.deactivateExpenseCategory(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listCostCenters, (_event, payload: unknown) => repository.listCostCenters(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).parse(payload)));
  handle(IPC_CHANNELS.createCostCenter, (_event, payload: unknown) => repository.createCostCenter(payload));
  handle(IPC_CHANNELS.updateCostCenter, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateCostCenter(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateCostCenter, (_event, payload: unknown) => repository.activateCostCenter(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateCostCenter, (_event, payload: unknown) => repository.deactivateCostCenter(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listFinancialAccounts, (_event, payload: unknown) => repository.listFinancialAccounts(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).parse(payload)));
  handle(IPC_CHANNELS.createFinancialAccount, (_event, payload: unknown) => repository.createFinancialAccount(payload));
  handle(IPC_CHANNELS.updateFinancialAccount, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    return repository.updateFinancialAccount(data.id, data.input);
  });
  handle(IPC_CHANNELS.activateFinancialAccount, (_event, payload: unknown) => repository.activateFinancialAccount(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.deactivateFinancialAccount, (_event, payload: unknown) => repository.deactivateFinancialAccount(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listAccountsPayable, (_event, payload: unknown) => repository.listAccountsPayable(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().optional(), status: z.string().optional(), supplierPartnerId: z.string().uuid().optional(), readOnly: z.boolean().optional() }).parse(payload)));
  handle(IPC_CHANNELS.getAccountPayable, (_event, payload: unknown) => repository.getAccountPayable(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listAccountPayableOperations, (_event, payload: unknown) => repository.listAccountPayableOperations(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createAccountPayableDraft, async (_event, payload: unknown) => {
    const result = repository.createAccountPayableDraft(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateAccountPayable, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateAccountPayable(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.confirmAccountPayable, async (_event, payload: unknown) => {
    const result = repository.confirmAccountPayable(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.duplicateAccountPayable, async (_event, payload: unknown) => {
    const result = repository.duplicateAccountPayable(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.findPossiblePayableDuplicates, (_event, payload: unknown) => repository.findPossiblePayableDuplicates(payload));
  handle(IPC_CHANNELS.addPayableAllocation, (_event, payload: unknown) => repository.addPayableAllocation(payload));
  handle(IPC_CHANNELS.removePayableAllocation, (_event, payload: unknown) => repository.removePayableAllocation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.contestAccountPayable, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    const result = repository.contestAccountPayable(data.id, data.reason);
    return result;
  });
  handle(IPC_CHANNELS.cancelAccountPayable, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    const result = repository.cancelAccountPayable(data.id, data.reason);
    return result;
  });
  handle(IPC_CHANNELS.getSupplierPurchaseSummary, (_event, payload: unknown) => repository.getSupplierPurchaseSummary(payload));
  handle(IPC_CHANNELS.findEligiblePurchaseOperations, (_event, payload: unknown) => repository.findEligiblePurchaseOperations(payload));
  handle(IPC_CHANNELS.generatePurchaseSettlement, (_event, payload: unknown) => repository.generatePurchaseSettlement(payload));
  handle(IPC_CHANNELS.listPayableRecurringTemplates, (_event, payload: unknown) => repository.listPayableRecurringTemplates(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createPayableRecurringTemplate, (_event, payload: unknown) => repository.createPayableRecurringTemplate(payload));
  handle(IPC_CHANNELS.previewPayableRecurringGeneration, (_event, payload: unknown) => {
    const data = z.object({ templateId: z.string().uuid(), monthsAhead: z.number().int().min(1).max(24).optional() }).parse(payload);
    return repository.previewPayableRecurringGeneration(data.templateId, data.monthsAhead);
  });
  handle(IPC_CHANNELS.generatePayableRecurringPeriod, (_event, payload: unknown) => {
    const data = z.object({ templateId: z.string().uuid(), monthsAhead: z.number().int().min(1).max(24).optional(), plannedPaymentMethod: z.string().nullable().optional(), pixKey: z.string().nullable().optional() }).parse(payload);
    return repository.generatePayableRecurringPeriod(data.templateId, data.monthsAhead, data.plannedPaymentMethod !== undefined || data.pixKey !== undefined ? { plannedPaymentMethod: data.plannedPaymentMethod ?? null, pixKey: data.pixKey ?? null } : undefined);
  });
  handle(IPC_CHANNELS.createPayableInstallmentGroup, (_event, payload: unknown) => repository.createPayableInstallmentGroup(payload));
  handle(IPC_CHANNELS.getPayableInstallmentGroup, (_event, payload: unknown) => repository.getPayableInstallmentGroup(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createPayablePayment, async (_event, payload: unknown) => {
    const result = repository.createPayablePayment(payload);
    return result;
  });
  handle(IPC_CHANNELS.allocatePayablePayment, (_event, payload: unknown) => repository.allocatePayablePayment(payload));
  handle(IPC_CHANNELS.cancelPayablePayment, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    return repository.cancelPayablePayment(data.id, data.reason);
  });
  handle(IPC_CHANNELS.listPayablePayments, (_event, payload: unknown) => repository.listPayablePayments(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().optional() }).parse(payload)));
  handle(IPC_CHANNELS.getFinancialSummary, (_event, payload: unknown) => repository.getFinancialSummary(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.selectPayableAttachment, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Documentos", extensions: ["pdf", "png", "jpg", "jpeg", "webp"] }] });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const token = randomUUID();
    payableAttachmentTokens.set(token, filePath);
    return { token, fileName: basename(filePath), sizeBytes: statSync(filePath).size };
  });
  handle(IPC_CHANNELS.addPayableAttachment, (_event, payload: unknown) => {
    const data = z.object({ token: z.string().uuid(), accountPayableId: z.string().uuid(), attachmentType: z.string(), description: z.string().nullable() }).parse(payload);
    const sourcePath = payableAttachmentTokens.get(data.token);
    if (!sourcePath) throw new Error("Arquivo selecionado expirou.");
    return repository.addPayableAttachment({ ...data, sourcePath });
  });
  handle(IPC_CHANNELS.addPayablePaymentAttachment, (_event, payload: unknown) => {
    const data = z.object({ token: z.string().uuid(), payablePaymentId: z.string().uuid(), attachmentType: z.string(), description: z.string().nullable() }).parse(payload);
    const sourcePath = payableAttachmentTokens.get(data.token);
    if (!sourcePath) throw new Error("Arquivo selecionado expirou.");
    return repository.addPayablePaymentAttachment({ ...data, sourcePath });
  });
  handle(IPC_CHANNELS.listPayableAttachments, (_event, payload: unknown) => repository.listPayableAttachments(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listPayablePaymentAttachments, (_event, payload: unknown) => repository.listPayablePaymentAttachments(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.openPayableAttachment, async (_event, payload: unknown) => {
    const filePath = repository.getPayableAttachmentPath(z.string().uuid().parse(payload));
    const result = await shell.openPath(filePath);
    if (result) throw new Error(result);
    return true;
  });
  handle(IPC_CHANNELS.removePayableAttachment, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().nullable() }).parse(payload);
    return repository.removePayableAttachment(data.id, data.reason);
  });
  handle(IPC_CHANNELS.previewFinancialReport, (_event, payload: unknown) => repository.previewFinancialReport(payload));
  handle(IPC_CHANNELS.generateFinancialReport, async (_event, payload: unknown) => {
    const destinationDir = await selectExportDirectory("Escolha a pasta para salvar o relatorio financeiro");
    if (!destinationDir) return null;
    const report = await repository.generateFinancialReport(payload);
    const exportedPath = copyGeneratedFileToDirectory(report.storedFilePath, destinationDir, report.fileName);
    return { ...report, fileName: basename(exportedPath), storedFilePath: exportedPath };
  });
  handle(IPC_CHANNELS.listFinancialReports, (_event, payload: unknown) => repository.listFinancialReportGenerations(z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid().nullable().optional() }).parse(payload)));
  handle(IPC_CHANNELS.openFinancialReport, async (_event, payload: unknown) => {
    const filePath = repository.getFinancialReportPath(z.string().uuid().parse(payload));
    const result = await shell.openPath(filePath);
    if (result) throw new Error(result);
    return true;
  });
  handle(IPC_CHANNELS.listDealConfirmations, (_event, payload: unknown) => repository.listDealConfirmations(payload));
  handle(IPC_CHANNELS.getDealConfirmation, (_event, payload: unknown) => repository.getDealConfirmation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createDealConfirmationDraft, async (_event, payload: unknown) => {
    const result = repository.createDealConfirmationDraft(payload);
    return result;
  });
  handle(IPC_CHANNELS.createDealConfirmationFromOperations, async (_event, payload: unknown) => {
    const result = repository.createDealConfirmationFromOperations(payload);
    return result;
  });
  handle(IPC_CHANNELS.createDealConfirmationFromFiscalDocuments, (_event, payload: unknown) => repository.createDealConfirmationFromFiscalDocuments(payload));
  handle(IPC_CHANNELS.duplicateDealConfirmationAsDraft, async (_event, payload: unknown) => {
    const result = repository.duplicateDealConfirmationAsDraft(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.deleteDealConfirmation, (_event, payload: unknown) => repository.deleteDealConfirmation(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.updateDealConfirmationDraft, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealConfirmationDraft(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.addDealConfirmationItem, async (_event, payload: unknown) => {
    const result = repository.addDealConfirmationItem(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealConfirmationItem, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealConfirmationItem(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.removeDealConfirmationItem, async (_event, payload: unknown) => {
    const result = repository.removeDealConfirmationItem(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.addDealConfirmationParty, async (_event, payload: unknown) => {
    const result = repository.addDealConfirmationParty(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealConfirmationParty, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealConfirmationParty(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.removeDealConfirmationParty, async (_event, payload: unknown) => {
    const result = repository.removeDealConfirmationParty(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.linkDealOperation, async (_event, payload: unknown) => {
    const data = z.object({ dealConfirmationId: z.string().uuid(), operationId: z.string().uuid() }).parse(payload);
    const result = repository.linkDealOperation(data.dealConfirmationId, data.operationId);
    return result;
  });
  handle(IPC_CHANNELS.unlinkDealOperation, async (_event, payload: unknown) => {
    const data = z.object({ dealConfirmationId: z.string().uuid(), operationId: z.string().uuid() }).parse(payload);
    const result = repository.unlinkDealOperation(data.dealConfirmationId, data.operationId);
    return result;
  });
  handle(IPC_CHANNELS.linkDealFiscalDocument, async (_event, payload: unknown) => {
    const data = z.object({ dealConfirmationId: z.string().uuid(), fiscalDocumentId: z.string().uuid() }).parse(payload);
    repository.linkDealFiscalDocument(data.dealConfirmationId, data.fiscalDocumentId);
    return repository.getDealConfirmation(data.dealConfirmationId);
  });
  handle(IPC_CHANNELS.unlinkDealFiscalDocument, async (_event, payload: unknown) => {
    const data = z.object({ dealConfirmationId: z.string().uuid(), fiscalDocumentId: z.string().uuid() }).parse(payload);
    const result = await repository.unlinkDealFiscalDocument(data.dealConfirmationId, data.fiscalDocumentId);
    return result;
  });
  handle(IPC_CHANNELS.addDealConfirmationClause, async (_event, payload: unknown) => {
    const result = repository.addDealConfirmationClause(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealConfirmationClause, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealConfirmationClause(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.removeDealConfirmationClause, async (_event, payload: unknown) => {
    const result = repository.removeDealConfirmationClause(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.reorderDealConfirmationClauses, async (_event, payload: unknown) => {
    const data = z.object({ dealConfirmationId: z.string().uuid(), clauseIds: z.array(z.string().uuid()) }).parse(payload);
    const result = repository.reorderDealConfirmationClauses(data.dealConfirmationId, data.clauseIds);
    return result;
  });
  handle(IPC_CHANNELS.addDealPaymentTerm, async (_event, payload: unknown) => {
    const result = repository.addDealPaymentTerm(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealPaymentTerm, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealPaymentTerm(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.removeDealPaymentTerm, async (_event, payload: unknown) => {
    const result = repository.removeDealPaymentTerm(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.addDealSigner, async (_event, payload: unknown) => {
    const result = repository.addDealSigner(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealSigner, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealSigner(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.removeDealSigner, async (_event, payload: unknown) => {
    const result = repository.removeDealSigner(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.calculateDealTotals, (_event, payload: unknown) => repository.calculateDealTotals(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.validateDealForIssue, (_event, payload: unknown) => repository.listDealPendingIssues(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.submitDealConfirmationForReview, async (_event, payload: unknown) => {
    const result = repository.submitDealConfirmationForReview(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.generateDealConfirmationPreview, async (_event, payload: unknown) => {
    const data = z.union([
      z.string().uuid().transform((id) => ({ id, draftInput: undefined as unknown })),
      z.object({ id: z.string().uuid(), draftInput: z.unknown().optional() })
    ]).parse(payload);
    const { id } = data;
    const current = repository.getDealConfirmation(id);
    const suggestedName = buildDealExportFileName(repository, current, true);
    const targetPath = await selectExportPdfPath("Salvar previa do fechamento", suggestedName);
    if (!targetPath) return null;

    const detail = await repository.generateDealConfirmationPreview(id, data.draftInput);
    copyCurrentDealDocumentToPath(
      repository,
      detail.confirmation.issuedDocumentVersionId ?? detail.documents.at(-1)?.id ?? null,
      targetPath
    );
    return detail;
  });
  handle(IPC_CHANNELS.issueDealConfirmation, async (_event, payload: unknown) => {
    const data = z.union([
      z.string().uuid().transform((id) => ({ id, draftInput: undefined as unknown })),
      z.object({ id: z.string().uuid(), draftInput: z.unknown().optional(), skipDigitalSignature: z.boolean().optional() })
    ]).parse(payload);
    const { id } = data;
    const current = repository.getDealConfirmation(id);
    const suggestedName = buildDealExportFileName(repository, current, false);
    const targetPath = await selectExportPdfPath("Salvar fechamento emitido", suggestedName);
    if (!targetPath) return null;

    const detail = await repository.issueDealConfirmation(id, data.draftInput, { skipDigitalSignature: "skipDigitalSignature" in data ? data.skipDigitalSignature === true : false });
    copyCurrentDealDocumentToPath(repository, detail.confirmation.issuedDocumentVersionId, targetPath);
    return detail;
  });
  // Certificado digital A1 (.pfx) de cada empresa: assina a confirmacao ao emitir.
  handle(IPC_CHANNELS.listLegalEntityCertificates, () => repository.listLegalEntityCertificates());
  handle(IPC_CHANNELS.saveLegalEntityCertificate, async (_event, payload: unknown) => {
    const data = z.object({ legalEntityId: z.string().uuid(), password: z.string().min(1).max(200) }).parse(payload);
    const result = await dialog.showOpenDialog({ title: "Certificado digital (.pfx)", properties: ["openFile"], filters: [{ name: "Certificado digital A1", extensions: ["pfx", "p12"] }] });
    if (result.canceled || result.filePaths.length === 0) return false;
    const session = auth.getCurrentSession();
    const saved = repository.saveLegalEntityCertificate({ legalEntityId: data.legalEntityId, filePath: result.filePaths[0], password: data.password, uploadedBy: session?.user.displayName ?? session?.user.username ?? null });
    auth.writeAudit({
      actorUserId: session?.user.id ?? null, sessionId: session?.id ?? null,
      action: "certificates.save", entityType: "legal_entity", entityId: data.legalEntityId,
      result: "SUCCESS", severity: "WARNING",
      metadata: { subjectName: saved.subjectName, cnpj: saved.cnpj, validTo: saved.validTo }
    });
    return true;
  });
  handle(IPC_CHANNELS.removeLegalEntityCertificate, (_event, payload: unknown) => {
    const legalEntityId = z.string().uuid().parse(payload);
    repository.removeLegalEntityCertificate(legalEntityId);
    const session = auth.getCurrentSession();
    auth.writeAudit({ actorUserId: session?.user.id ?? null, sessionId: session?.id ?? null, action: "certificates.remove", entityType: "legal_entity", entityId: legalEntityId, result: "SUCCESS", severity: "WARNING" });
  });
  // Contratos recebidos de outras empresas: guarda o PDF e assina pelo site
  // (atualizacao incremental: a assinatura da outra empresa continua valida).
  const receivedContractFields = {
    ownLegalEntityId: z.string().uuid(),
    counterpartyName: z.string().trim().min(1).max(200),
    contractNumber: z.string().trim().max(120).nullable().optional(),
    title: z.string().trim().max(200).nullable().optional(),
    contractDate: z.string().date(),
    notes: z.string().trim().max(2000).nullable().optional()
  };
  const receivedPdfInput = z.object({ id: z.string().uuid(), version: z.enum(["current", "original"]).optional() });
  const actorName = (): string | null => {
    const session = auth.getCurrentSession();
    return session?.user.displayName ?? session?.user.username ?? null;
  };
  const auditReceivedContract = (action: string, entityId: string, metadata?: Record<string, unknown>): void => {
    const session = auth.getCurrentSession();
    auth.writeAudit({ actorUserId: session?.user.id ?? null, sessionId: session?.id ?? null, action, entityType: "received_contract", entityId, result: "SUCCESS", severity: action.endsWith("sign") || action.endsWith("delete") ? "WARNING" : "INFO", metadata });
  };
  handle(IPC_CHANNELS.listReceivedContracts, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), search: z.string().max(200).nullable().optional(), ownLegalEntityId: z.string().uuid().nullable().optional() }).parse(payload);
    return repository.listReceivedContracts(data);
  });
  handle(IPC_CHANNELS.getReceivedContract, (_event, payload: unknown) => repository.getReceivedContract(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createReceivedContract, async (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ...receivedContractFields }).parse(payload);
    const result = await dialog.showOpenDialog({ title: "Contrato recebido (PDF)", properties: ["openFile"], filters: [{ name: "Contrato em PDF", extensions: ["pdf"] }] });
    if (result.canceled || result.filePaths.length === 0) return null;
    const created = repository.createReceivedContract({ ...data, filePath: result.filePaths[0], originalFileName: basename(result.filePaths[0]), createdBy: actorName() });
    auditReceivedContract("received_contracts.create", created.contract.id, { counterpartyName: data.counterpartyName, contractNumber: data.contractNumber ?? null });
    return created;
  });
  handle(IPC_CHANNELS.updateReceivedContract, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), ...Object.fromEntries(Object.entries(receivedContractFields).map(([key, schema]) => [key, schema.optional()])) }).parse(payload) as { id: string } & Record<string, string | null | undefined>;
    const { id, ...fields } = data;
    return repository.updateReceivedContract(id, fields);
  });
  handle(IPC_CHANNELS.deleteReceivedContract, (_event, payload: unknown) => {
    const id = z.string().uuid().parse(payload);
    repository.deleteReceivedContract(id);
    auditReceivedContract("received_contracts.delete", id);
  });
  handle(IPC_CHANNELS.linkReceivedContractFiscalDocument, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), fiscalDocumentId: z.string().uuid() }).parse(payload);
    return repository.linkReceivedContractFiscalDocument(data.id, data.fiscalDocumentId);
  });
  handle(IPC_CHANNELS.unlinkReceivedContractFiscalDocument, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), fiscalDocumentId: z.string().uuid() }).parse(payload);
    return repository.unlinkReceivedContractFiscalDocument(data.id, data.fiscalDocumentId);
  });
  handle(IPC_CHANNELS.getReceivedContractPdfBytes, (_event, payload: unknown) => {
    const data = receivedPdfInput.parse(payload);
    return repository.getReceivedContractPdf(data.id, data.version ?? "current").bytes.toString("base64");
  });
  handle(IPC_CHANNELS.downloadReceivedContract, async (_event, payload: unknown) => {
    const data = receivedPdfInput.parse(payload);
    const pdf = repository.getReceivedContractPdf(data.id, data.version ?? "current");
    // Copia com o nome do contrato: o download sai com nome legivel.
    const dir = mkdtempSync(join(tmpdir(), "contrato-"));
    const target = join(dir, pdf.fileName.replace(/[\\/:*?"<>|]/g, "-"));
    copyFileSync(pdf.path, target);
    const result = await shell.openPath(target);
    if (result) throw new Error(result);
    return true;
  });
  handle(IPC_CHANNELS.signReceivedContract, async (_event, payload: unknown) => {
    const data = z.object({
      id: z.string().uuid(),
      pageIndex: z.number().int().min(0).max(5000),
      rect: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() })
    }).parse(payload);
    const signed = await repository.signReceivedContract(data.id, { pageIndex: data.pageIndex, rect: data.rect, signedBy: actorName() });
    auditReceivedContract("received_contracts.sign", data.id, { pageIndex: data.pageIndex, certificate: signed.contract.certificateSubject });
    return signed;
  });
  handle(IPC_CHANNELS.markDealConfirmationSentForSignature, async (_event, payload: unknown) => {
    const result = repository.markDealConfirmationSentForSignature(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.importSignedDealConfirmationDocument, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.object({ token: z.string().uuid().optional(), sourcePath: z.string().optional(), notes: z.string().nullable().optional() }) }).parse(payload);
    const sourcePath = data.input.sourcePath ?? (data.input.token ? signedDealPdfTokens.get(data.input.token) : undefined);
    if (!sourcePath) throw new Error("PDF assinado selecionado expirou.");
    const result = repository.importSignedDealConfirmationDocument(data.id, { ...data.input, sourcePath });
    return result;
  });
  handle(IPC_CHANNELS.updateDealSignatureStatus, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), signatureStatus: z.string() }).parse(payload);
    const result = repository.updateDealSignatureStatus(data.id, data.signatureStatus);
    return result;
  });
  handle(IPC_CHANNELS.cancelDealConfirmation, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    return repository.cancelDealConfirmation(data.id, data.reason);
  });
  handle(IPC_CHANNELS.replaceDealConfirmation, (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), reason: z.string().min(1) }).parse(payload);
    return repository.replaceDealConfirmation(data.id, data.reason);
  });
  handle(IPC_CHANNELS.listDealPendingIssues, (_event, payload: unknown) => repository.listDealPendingIssues(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listDealConfirmationTemplates, (_event, payload: unknown) =>
    repository.listDealConfirmationTemplates(z.object({ organizationId: z.string().uuid().optional(), ownLegalEntityId: z.string().uuid().optional(), status: z.enum(["active", "inactive", "all"]).optional() }).optional().parse(payload) ?? {})
  );
  handle(IPC_CHANNELS.getDealConfirmationTemplate, (_event, payload: unknown) => repository.getDealConfirmationTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createDealConfirmationTemplate, async (_event, payload: unknown) => {
    const result = repository.createDealConfirmationTemplate(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealConfirmationTemplate, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealConfirmationTemplate(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.duplicateDealConfirmationTemplate, async (_event, payload: unknown) => {
    const result = repository.duplicateDealConfirmationTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.setDefaultDealConfirmationTemplate, async (_event, payload: unknown) => {
    const result = repository.setDefaultDealConfirmationTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.activateDealConfirmationTemplate, async (_event, payload: unknown) => {
    const result = repository.activateDealConfirmationTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.deactivateDealConfirmationTemplate, async (_event, payload: unknown) => {
    const result = repository.deactivateDealConfirmationTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.previewDealConfirmationTemplate, (_event, payload: unknown) => repository.previewDealConfirmationTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.listDealClauseTemplates, (_event, payload: unknown) => repository.listDealClauseTemplates(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.getDealClauseTemplate, (_event, payload: unknown) => repository.getDealClauseTemplate(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.createDealClauseTemplate, async (_event, payload: unknown) => {
    const result = repository.createDealClauseTemplate(payload);
    return result;
  });
  handle(IPC_CHANNELS.updateDealClauseTemplate, async (_event, payload: unknown) => {
    const data = z.object({ id: z.string().uuid(), input: z.unknown() }).parse(payload);
    const result = repository.updateDealClauseTemplate(data.id, data.input);
    return result;
  });
  handle(IPC_CHANNELS.duplicateDealClauseTemplate, async (_event, payload: unknown) => {
    const result = repository.duplicateDealClauseTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.activateDealClauseTemplate, async (_event, payload: unknown) => {
    const result = repository.activateDealClauseTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.deactivateDealClauseTemplate, async (_event, payload: unknown) => {
    const result = repository.deactivateDealClauseTemplate(z.string().uuid().parse(payload));
    return result;
  });
  handle(IPC_CHANNELS.listDealDocumentVersions, (_event, payload: unknown) => repository.listDealDocumentVersions(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.getDealDocumentVersion, (_event, payload: unknown) => repository.getDealDocumentVersion(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.openDealDocument, async (_event, payload: unknown) => {
    const localPath = await repository.ensureDealDocumentLocalPath(z.string().uuid().parse(payload));
    const result = await shell.openPath(localPath);
    if (result) throw new Error(result);
    return true;
  });
  handle(IPC_CHANNELS.getDealDocumentBytes, async (_event, payload: unknown) =>
    readFileSync(await repository.ensureDealDocumentLocalPath(z.string().uuid().parse(payload))).toString("base64")
  );
  handle(IPC_CHANNELS.revealDealDocumentFolder, async (_event, payload: unknown) => {
    shell.showItemInFolder(await repository.ensureDealDocumentLocalPath(z.string().uuid().parse(payload)));
    return true;
  });
  handle(IPC_CHANNELS.validateSignedDealPdf, (_event, payload: unknown) => repository.validateSignedDealPdf(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.calculateDealDocumentHash, (_event, payload: unknown) => repository.calculateDealDocumentHash(z.string().uuid().parse(payload)));
  handle(IPC_CHANNELS.previewDealConfirmationNumber, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid() }).parse(payload);
    return repository.previewDealConfirmationNumber(data.organizationId, data.ownLegalEntityId);
  });
  handle(IPC_CHANNELS.reserveDealConfirmationNumber, (_event, payload: unknown) => {
    const data = z.object({ organizationId: z.string().uuid(), ownLegalEntityId: z.string().uuid() }).parse(payload);
    return repository.reserveDealConfirmationNumber(data.organizationId, data.ownLegalEntityId);
  });
  handle(IPC_CHANNELS.listDealConfirmationSequenceStatus, () => repository.listDealConfirmationSequenceStatus());
  handle(IPC_CHANNELS.setDealConfirmationSequenceFloor, (_event, payload: unknown) => {
    const data = z.object({ ownLegalEntityId: z.string().uuid(), floor: z.number().int().min(0) }).parse(payload);
    return repository.setDealConfirmationSequenceFloor(data.ownLegalEntityId, data.floor);
  });
  handle(IPC_CHANNELS.setDealConfirmationSequenceFloorForAllEntities, (_event, payload: unknown) => {
    const data = z.object({ floor: z.number().int().min(0) }).parse(payload);
    return repository.setDealConfirmationSequenceFloorForAllEntities(data.floor);
  });
  handle(IPC_CHANNELS.generateConfirmationReport, async (_event, payload: unknown) => {
    const destinationDir = await selectExportDirectory("Escolha a pasta para salvar o relatorio de fechamentos");
    if (!destinationDir) return null;
    const report = await repository.generateConfirmationReport(payload);
    const exportedPath = copyGeneratedFileToDirectory(report.storedFilePath, destinationDir, report.fileName);
    return { ...report, fileName: basename(exportedPath), storedFilePath: exportedPath };
  });
  handle(IPC_CHANNELS.getDealConfirmationSummary, (_event, payload: unknown) => repository.getDealConfirmationSummary(payload));
  handle(IPC_CHANNELS.selectSignedDealPdf, async () => {
    const result = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "PDF assinado", extensions: ["pdf"] }] });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    const token = randomUUID();
    signedDealPdfTokens.set(token, filePath);
    return { token, fileName: basename(filePath), sizeBytes: statSync(filePath).size };
  });
}

function registerXmlPaths(paths: string[]): Array<{ token: string; fileName: string; sizeBytes: number }> {
  return paths.map((filePath) => {
    const token = randomUUID();
    xmlTokens.set(token, filePath);
    return { token, fileName: basename(filePath), sizeBytes: statSync(filePath).size };
  });
}

function findXmlFiles(folder: string, includeSubfolders: boolean): string[] {
  const result: string[] = [];
  readdirSync(folder, { withFileTypes: true }).forEach((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory() && includeSubfolders) result.push(...findXmlFiles(full, true));
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".xml")) result.push(full);
  });
  return result;
}

function findNamedDirectories(root: string, targetName: string, maxDepth: number): string[] {
  if (!existsSync(root)) return [];
  const found: string[] = [];
  const visit = (folder: string, depth: number): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(folder, entry.name);
      if (entry.name.toLowerCase() === targetName.toLowerCase()) {
        found.push(full);
        continue;
      }
      if (depth < maxDepth) visit(full, depth + 1);
    }
  };
  visit(root, 0);
  return [...new Set(found)];
}

function brazilYearMonthsBetween(periodStart: string, periodEnd: string): string[] {
  const [startYear, startMonth] = periodStart.split("-").map(Number);
  const [endYear, endMonth] = periodEnd.split("-").map(Number);
  const startIndex = startYear * 12 + startMonth - 1;
  const endIndex = endYear * 12 + endMonth - 1;
  if (endIndex - startIndex > 35) throw new Error("Escolha um periodo de no maximo 36 meses.");
  const periods: string[] = [];
  for (let index = startIndex; index <= endIndex; index += 1) {
    const year = Math.floor(index / 12);
    const month = index % 12 + 1;
    periods.push(`${year}${String(month).padStart(2, "0")}`);
  }
  return periods;
}

async function selectExportDirectory(title: string): Promise<string | null> {
  const result = await dialog.showOpenDialog({ title, properties: ["openDirectory", "createDirectory"] });
  return result.canceled ? null : result.filePaths[0] ?? null;
}

async function selectExportPdfPath(title: string, suggestedFileName: string): Promise<string | null> {
  const result = await dialog.showSaveDialog({
    title,
    defaultPath: suggestedFileName,
    filters: [{ name: "Documento PDF", extensions: ["pdf"] }]
  });
  return result.canceled ? null : result.filePath ?? null;
}

function buildDealExportFileName(
  repository: AppRepository,
  detail: ReturnType<AppRepository["getDealConfirmation"]>,
  draft: boolean
): string {
  const buyer = detail.parties.find((party) => party.partyRole === "BUYER");
  const seller = detail.parties.find((party) => party.partyRole === "SELLER");
  const ownIsBuyer = buyer?.ownLegalEntityId === detail.confirmation.ownLegalEntityId;
  const counterpartyName = resolveDealPartyFileName(ownIsBuyer ? seller : buyer);
  const documentNumber = detail.confirmation.confirmationNumber?.trim()
    || repository.previewDealConfirmationNumber(detail.confirmation.organizationId, detail.confirmation.ownLegalEntityId);
  const baseName = counterpartyName ? `${documentNumber} - ${counterpartyName}` : documentNumber;
  return `${draft ? "PREVIA - " : ""}${sanitizeExportFileName(baseName)}.pdf`;
}

function resolveDealPartyFileName(
  party: ReturnType<AppRepository["getDealConfirmation"]>["parties"][number] | undefined
): string | null {
  if (!party) return null;
  if (party.manualName?.trim()) return simplifyDealPartyName(party.manualName);

  try {
    const snapshot = JSON.parse(party.snapshotJson) as Record<string, unknown>;
    const candidate = [
      snapshot.tradeName,
      snapshot.legalName,
      snapshot.name,
      snapshot.partnerName
    ].find((value): value is string => typeof value === "string" && value.trim().length > 0);
    return candidate ? simplifyDealPartyName(candidate) : null;
  } catch {
    return null;
  }
}

function simplifyDealPartyName(value: string): string {
  const cleaned = value
    .replace(/\b(LTDA|S\/A|SA|EIRELI|ME|EPP)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Para nomes longos, usa as duas primeiras palavras relevantes no arquivo.
  return cleaned.split(" ").slice(0, 2).join(" ") || value.trim();
}

function copyGeneratedFileToDirectory(sourcePath: string | null | undefined, destinationDir: string, fileName?: string | null): string {
  if (!sourcePath) throw new Error("Arquivo gerado nao encontrado.");
  mkdirSync(destinationDir, { recursive: true });
  const targetPath = join(destinationDir, sanitizeExportFileName(fileName || basename(sourcePath)));
  copyFileSync(sourcePath, targetPath);
  return targetPath;
}

function copyGeneratedFileToPath(sourcePath: string | null | undefined, targetPath: string): string {
  if (!sourcePath) throw new Error("Arquivo gerado nao encontrado.");
  mkdirSync(join(targetPath, ".."), { recursive: true });
  copyFileSync(sourcePath, targetPath);
  if (!existsSync(targetPath)) throw new Error("O PDF foi gerado, mas nao foi encontrado no local escolhido.");
  return targetPath;
}

function copyCurrentDealDocumentToPath(repository: AppRepository, documentVersionId: string | null | undefined, targetPath: string): void {
  if (!documentVersionId) throw new Error("Documento gerado nao encontrado.");
  const document = repository.getDealDocumentVersion(documentVersionId);
  copyGeneratedFileToPath(document.storedFilePath, targetPath);
}

function buildChargeExportFileName(clientName: string, periodStart: string, periodEnd: string, kind: "pdf" | "image"): string {
  const extension = kind === "pdf" ? "pdf" : "png";
  return `${formatExportName(clientName)} ${chargePeriodFileLabel(periodStart, periodEnd)}.${extension}`;
}

function formatExportName(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "Cliente";
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  const lowerCaseWords = new Set(["da", "de", "do", "das", "dos", "e"]);
  return trimmed
    .toLowerCase()
    .split(" ")
    .map((word) => {
      if (lowerCaseWords.has(word)) return word;
      if (word.length <= 3) return word.toUpperCase();
      return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
    })
    .join(" ");
}

function sanitizeExportFileName(fileName: string): string {
  const sanitized = Array.from(fileName)
    .map((char) => (char.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(char) ? "-" : char))
    .join("")
    .trim();
  return sanitized || "arquivo-gerado";
}

function normalizeSpreadsheetRow(raw: Record<string, string>, mapping: Record<string, string>, defaults: Record<string, unknown>): {
  data: Record<string, string>;
  status: "VALID" | "WARNING" | "ERROR" | "DUPLICATE";
  errorCode: string | null;
  errorMessage: string | null;
  warningCodes: string[];
} {
  const pick = (field: string): string => raw[mapping[field] ?? ""]?.trim() ?? "";
  const warnings: string[] = [];
  const date = normalizeDate(pick("date") || String(defaults.defaultDate ?? ""));
  const sacks = normalizeBrazilianDecimal(pick("sacks"));
  const documentNumber = pick("documentNumber");
  const clientPartnerId = String(defaults.defaultPartnerId ?? "");
  const operationScope = normalizeScope(pick("operationScope")) ?? String(defaults.defaultOperationScope ?? "");
  if (!date || !sacks || !documentNumber || !clientPartnerId || !operationScope) {
    return { data: {}, status: "ERROR", errorCode: "MISSING_REQUIRED", errorMessage: "Data, sacas, NF, cliente e classificacao sao obrigatorios.", warningCodes: warnings };
  }
  if (!pick("clientName")) warnings.push("CLIENT_FROM_DEFAULT");
  if (!pick("operationScope")) warnings.push("SCOPE_FROM_DEFAULT");
  return {
    data: {
      date,
      sacks,
      documentNumber,
      contractNumber: pick("contractNumber"),
      clientPartnerId,
      operationScope,
      productId: String(defaults.defaultProductId ?? ""),
      series: pick("series"),
      issuerName: pick("issuerName"),
      destinationName: pick("destinationName"),
      commercialUnitPrice: normalizeBrazilianDecimal(pick("commercialUnitPrice") || "0") ?? "0",
      totalAmountCents: String(parseMoneyToCents(pick("totalCommercialAmount") || "0")),
      notes: pick("notes")
    },
    status: warnings.length > 0 ? "WARNING" : "VALID",
    errorCode: null,
    errorMessage: null,
    warningCodes: warnings
  };
}

function normalizeDate(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!match) return null;
  return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

function normalizeBrazilianDecimal(value: string): string | null {
  const clean = value.replace(/[R$\s]/g, "").replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(clean) ? clean : null;
}

function parseMoneyToCents(value: string): number {
  const decimal = normalizeBrazilianDecimal(value) ?? "0";
  return multiplyDecimalByCents(decimal, 100);
}

function normalizeScope(value: string): "INTERNAL" | "EXTERNAL" | null {
  const upper = value.trim().toUpperCase();
  if (["INTERNO", "INT", "I"].includes(upper)) return "INTERNAL";
  if (["EXTERNO", "EXT", "E"].includes(upper)) return "EXTERNAL";
  return null;
}

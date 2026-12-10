import { useCallback, useEffect, useState } from "react";
import type { AuthSession, BootstrapData, InstallationProfile, LegalEntity } from "../../shared/types/domain";
import { AppLayout } from "../layouts/AppLayout";
import { isWebSite } from "../layouts/CompanySwitcher";
import "../styles/index.css";
import { AuditPage } from "../pages/audit/AuditPage";
import { FirstAdminSetupPage, LockScreen, LoginPage } from "../pages/auth/AuthPages";
import { OrganizationPickerPage, setRememberedOrganizationId } from "../pages/auth/OrganizationPickerPage";
import { DiscountLettersPage } from "../pages/discountLetters/DiscountLettersPage";
import { FinanceSheetPage } from "../pages/financeSheet/FinanceSheetPage";
import { ConfirmationsPage } from "../pages/confirmations/ConfirmationsPage";
import { ConfirmationReportsPage } from "../pages/confirmations/ConfirmationReportsPage";
import { ClauseLibraryPage } from "../pages/confirmations/ClauseLibraryPage";
import { ConfirmationTemplatesPage } from "../pages/confirmations/ConfirmationTemplatesPage";
import { SpreadsheetImportHistoryPage } from "../pages/imports/spreadsheet/SpreadsheetImportHistoryPage";
import { SpreadsheetImportPage } from "../pages/imports/spreadsheet/SpreadsheetImportPage";
import { SpreadsheetMappingTemplatesPage } from "../pages/imports/spreadsheet/SpreadsheetMappingTemplatesPage";
import { ClassificationRulesPage } from "../pages/imports/xml/ClassificationRulesPage";
import { ProductAliasesPage } from "../pages/imports/xml/ProductAliasesPage";
import { XmlImportHistoryPage } from "../pages/imports/xml/XmlImportHistoryPage";
import { XmlImportPage } from "../pages/imports/xml/XmlImportPage";
import { ChargesPage } from "../pages/charges/ChargesPage";
import { TransferReconciliationsPage } from "../pages/transferReconciliations/TransferReconciliationsPage";
import { InvoiceReceiptsPage } from "../pages/invoiceReceipts/InvoiceReceiptsPage";
import { AccountsPayablePage } from "../pages/finance/AccountsPayablePage";
import { PeriodComparisonPage } from "../pages/comparison/PeriodComparisonPage";
import { ClientLedgerPage } from "../pages/clientLedger/ClientLedgerPage";
import { CompanyNotesPage } from "../pages/companyNotes/CompanyNotesPage";
import { NfeConsultPage } from "../pages/nfeConsult/NfeConsultPage";
import { Dashboard, NotFoundPage, SetupWizard, Splash } from "../pages/appStates/AppStatePages";
import { AssistantPage } from "../pages/assistant/AssistantPage";
import { CostCentersPage } from "../pages/finance/CostCentersPage";
import { ExpenseCategoriesPage } from "../pages/finance/ExpenseCategoriesPage";
import { FinanceOverviewPage } from "../pages/finance/FinanceOverviewPage";
import { FinancialAccountsPage } from "../pages/finance/FinancialAccountsPage";
import { FinancialCalendarPage } from "../pages/finance/FinancialCalendarPage";
import { FinancialReportHistoryPage } from "../pages/finance/FinancialReportHistoryPage";
import { FinancialReportsPage } from "../pages/finance/FinancialReportsPage";
import { InstallmentGroupDetailsPage } from "../pages/finance/InstallmentGroupDetailsPage";
import { InstallmentGroupsPage } from "../pages/finance/InstallmentGroupsPage";
import { PayableDetailsPage } from "../pages/finance/PayableDetailsPage";
import { PayablePaymentDetailsPage } from "../pages/finance/PayablePaymentDetailsPage";
import { PayablePaymentsPage } from "../pages/finance/PayablePaymentsPage";
import { RecurringPayableDetailsPage } from "../pages/finance/RecurringPayableDetailsPage";
import { RecurringPayablesPage } from "../pages/finance/RecurringPayablesPage";
import { OperationsPage } from "../pages/operations/OperationsPage";
import { WarehouseStockPage } from "../pages/warehouses/WarehouseStockPage";
import { PartnersPage } from "../pages/partners/PartnersPage";
import { ProductsPage } from "../pages/products/ProductsPage";
import { PurchaseRateRulesPage } from "../pages/purchaseRates/PurchaseRateRulesPage";
import { PurchaseSettlementsPage } from "../pages/purchaseSettlements/PurchaseSettlementsPage";
import { ServiceRateRulesPage } from "../pages/serviceRates/ServiceRateRulesPage";
import { BrandingSettingsPage } from "../pages/settings/branding/BrandingSettingsPage";
import { BackupCreatePage, BackupDetailsPage, BackupsPage, BackupSettingsPage, IntegrityPage, RestorePage, RetentionPage } from "../pages/settings/backups/BackupPages";
import { AboutPage } from "../pages/settings/about/AboutPage";
import { DiagnosticsPage } from "../pages/settings/diagnostics/DiagnosticsPage";
import { DirectoriesPage } from "../pages/settings/directories/DirectoriesPage";
import { InstallationProfilePage } from "../pages/settings/installation/InstallationProfilePage";
import { LegalEntitiesPage } from "../pages/settings/legalEntities/LegalEntitiesPage";
import { CertificatesPage } from "../pages/settings/certificates/CertificatesPage";
import { LegalEntityCreatePage } from "../pages/settings/legalEntities/LegalEntityCreatePage";
import { LegalEntityDetailsPage } from "../pages/settings/legalEntities/LegalEntityDetailsPage";
import { LocationCreatePage } from "../pages/settings/locations/LocationCreatePage";
import { LocationDetailsPage } from "../pages/settings/locations/LocationDetailsPage";
import { LocationsPage } from "../pages/settings/locations/LocationsPage";
import { OrganizationCreatePage } from "../pages/settings/organizations/OrganizationCreatePage";
import { OrganizationDetailsPage } from "../pages/settings/organizations/OrganizationDetailsPage";
import { OrganizationsPage } from "../pages/settings/organizations/OrganizationsPage";
import { DocumentSequencesPage } from "../pages/settings/sequences/DocumentSequencesPage";
import { SettingsHomePage } from "../pages/settings/SettingsHomePage";
import { SystemSettingsPage } from "../pages/settings/SystemSettingsPage";
import { RolesPage } from "../pages/settings/roles/RolesPage";
import { UsersPage } from "../pages/settings/users/UsersPage";
import { ChangePasswordPage } from "../pages/settings/ChangePasswordPage";
import { legacyMenuFromPath, pathFromLegacyMenu } from "./navigation";
import { AppProviders } from "./providers";

function isOperationalLegalEntity(entity: { documentPrefix: string | null }): boolean {
  return entity.documentPrefix !== "TERC-XML";
}

export default function App(): JSX.Element {
  return (
    <AppProviders>
      <RoutedApp />
    </AppProviders>
  );
}

function RoutedApp(): JSX.Element {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [profile, setProfile] = useState<InstallationProfile | null>(null);
  const [needsBootstrap, setNeedsBootstrap] = useState<boolean | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [path, setPath] = useState(() => currentPath());
  const [orgPickerDismissed, setOrgPickerDismissed] = useState(false);

  const refresh = useCallback(async (): Promise<BootstrapData> => {
    const bootstrap = await window.operationsCafe.getBootstrapData();
    setData(bootstrap);
    setProfile(bootstrap.profile);
    return bootstrap;
  }, []);

  useEffect(() => {
    // authNeedsBootstrap/authCurrentSession decidem qual tela aparece
    // (Splash -> login/primeiro-admin) e NUNCA podem ficar reves de mais
    // nada -- ate' 1.0.44 estavam dentro do mesmo Promise.all() que
    // refresh(), entao uma falha em getBootstrapData (ex: erro carregando
    // organizations/legalEntities) derrubava o Promise.all inteiro e o app
    // ficava preso na tela de carregamento pra sempre, sem sequer chegar no
    // login (bug real reportado em producao logo apos a 1.0.44 sair).
    void Promise.all([window.operationsCafe.authNeedsBootstrap(), window.operationsCafe.authCurrentSession()]).then(([bootstrapRequired, currentSession]) => {
      setNeedsBootstrap(bootstrapRequired);
      setSession(currentSession);
    });
    // getBootstrapData() nao exige sessao (le so' organizations/legalEntities
    // locais) -- busca em paralelo, mesmo antes do login, pra telas de
    // login/bloqueio/primeiro-admin poderem mostrar a logo/cor reais da
    // organizacao (ver AuthPages.tsx) -- mas so' de forma best-effort: se
    // falhar, essas telas simplesmente caem no fallback Villa/Grao, nunca
    // travam o app.
    void refresh().catch((error) => console.warn("Falha ao carregar dados iniciais (organizacoes/CNPJs) -- telas de login usarao a marca padrao", error));
  }, [refresh]);

  // Site: bloqueia (pede senha) depois de 30 min sem uso e confere a sessao a cada minuto
  // (expirada em 12h ou bloqueada pelo servidor). A sessao so' e' considerada usada quando
  // o usuario mexe na tela, entao a checagem nao impede o bloqueio.
  useEffect(() => {
    if (!session || session.status !== "ACTIVE" || !isWebSite()) return;
    let timer: number | undefined;
    const lockForIdle = (): void => { void window.operationsCafe.authLock().then((next) => setSession(next)).catch(() => undefined); };
    const arm = (): void => { window.clearTimeout(timer); timer = window.setTimeout(lockForIdle, 30 * 60 * 1000); };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((name) => window.addEventListener(name, arm, { passive: true }));
    arm();
    return () => { window.clearTimeout(timer); events.forEach((name) => window.removeEventListener(name, arm)); };
  }, [session?.status]);

  useEffect(() => {
    if (!session || !isWebSite()) return;
    const id = window.setInterval(() => {
      void window.operationsCafe.authCurrentSession().then((current) => setSession(current)).catch(() => undefined);
    }, 60 * 1000);
    return () => window.clearInterval(id);
  }, [session?.id]);

  useEffect(() => {
    const handlePopState = (): void => setPath(currentPath());
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("hashchange", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("hashchange", handlePopState);
    };
  }, []);

  const brandingOrganization = data?.organizations.find((item) => item.id === profile?.defaultOrganizationId) ?? data?.organizations[0] ?? null;
  const brandingVariant = profile?.appVariant ?? "multiempresa";

  if (needsBootstrap === null) return <Splash />;
  if (needsBootstrap) return <FirstAdminSetupPage organization={brandingOrganization} variant={brandingVariant} onSession={(nextSession) => { setNeedsBootstrap(false); setSession(nextSession); void refresh(); }} />;
  if (!session) return <LoginPage organization={brandingOrganization} variant={brandingVariant} onSession={(nextSession) => { setSession(nextSession); void refresh(); }} />;
  if (session.user.mustChangePassword) return <ChangePasswordPage session={session} onSession={setSession} mandatory />;
  if (!data) return <Splash />;
  if (!profile?.completedSetup) return <SetupWizard data={data} onSaved={setProfile} />;

  const activeOrganizations = data.organizations.filter((item) => item.isActive);
  const canPickOrganization = profile.appVariant === "multiempresa" && activeOrganizations.length > 1;
  // Sessao bloqueada: a tela de senha (LockScreen) vem antes do seletor de empresa.
  if (canPickOrganization && !orgPickerDismissed && session.status !== "LOCKED") {
    return (
      <OrganizationPickerPage
        organizations={data.organizations}
        legalEntities={data.legalEntities}
        defaultOrganizationId={profile.defaultOrganizationId}
        defaultLegalEntityId={profile.defaultLegalEntityId}
        onSelect={async (organizationId, legalEntityId) => {
          await window.operationsCafe.setActiveOrganization(organizationId);
          const nextProfile = await window.operationsCafe.setActiveLegalEntity(legalEntityId);
          setProfile(nextProfile);
          setRememberedOrganizationId(null);
          setOrgPickerDismissed(true);
          await refresh();
        }}
      />
    );
  }

  const organization = data.organizations.find((item) => item.id === profile.defaultOrganizationId) ?? data.organizations[0] ?? null;
  const legalEntity = data.legalEntities.find((item) => item.id === profile.defaultLegalEntityId) ?? null;
  const orgEntities = data.legalEntities.filter((item) => item.organizationId === organization?.id && item.isActive && isOperationalLegalEntity(item));
  const activeMenu = legacyMenuFromPath(path);
  const canSwitchOrg = Boolean(profile.allowOrganizationSwitch && profile.appVariant === "multiempresa");

  async function changeLegalEntity(id: string): Promise<void> {
    if (!id) return;
    setProfile(await window.operationsCafe.setActiveLegalEntity(id));
    await refresh();
  }

  // Site: troca grupo e empresa de uma vez pelo seletor unico do topo.
  async function changeCompany(entity: LegalEntity): Promise<void> {
    if (entity.organizationId !== profile?.defaultOrganizationId) await window.operationsCafe.setActiveOrganization(entity.organizationId);
    setProfile(await window.operationsCafe.setActiveLegalEntity(entity.id));
    await refresh();
  }

  async function changeOrganization(id: string): Promise<void> {
    if (!id) return;
    setProfile(await window.operationsCafe.setActiveOrganization(id));
    await refresh();
  }

  function navigate(menu: string): void {
    const nextPath = pathFromLegacyMenu(menu);
    window.history.pushState(null, "", `#${nextPath}`);
    setPath(nextPath);
  }

  const page = renderRoute(path, data, profile, refresh, setProfile, session, setSession);

  return (
    <AppLayout
      variant={profile.appVariant}
      organization={organization}
      organizations={data.organizations}
      legalEntity={legalEntity}
      legalEntities={orgEntities}
      activeMenu={activeMenu}
      canSwitchOrganization={canSwitchOrg}
      canSwitchLegalEntity={Boolean(profile.allowLegalEntitySwitch)}
      version={data.version}
      session={session}
      onNavigate={navigate}
      onOrganizationChange={(id) => void changeOrganization(id)}
      onLegalEntityChange={(id) => void changeLegalEntity(id)}
      companySwitcher={isWebSite() ? {
        entities: data.legalEntities.filter((item) => item.isActive && isOperationalLegalEntity(item)),
        onSelect: (entity) => void changeCompany(entity)
      } : undefined}
      onLock={() => void window.operationsCafe.authLock().then((nextSession) => setSession(nextSession))}
      onLogout={() => void window.operationsCafe.authLogout().then(() => { setSession(null); setOrgPickerDismissed(false); })}
    >
      {page}
      {session.status === "LOCKED" ? <LockScreen session={session} onSession={setSession} organization={organization} variant={profile.appVariant} /> : null}
    </AppLayout>
  );
}

function renderRoute(
  path: string,
  data: BootstrapData,
  profile: InstallationProfile,
  refresh: () => Promise<BootstrapData>,
  setProfile: (profile: InstallationProfile) => void,
  session: AuthSession,
  setSession: (session: AuthSession) => void
): JSX.Element {
  if (path.startsWith("/settings/change-password")) return <ChangePasswordPage session={session} onSession={setSession} />;
  if (path.startsWith("/assistant")) {
    const organizationId = data.profile?.defaultOrganizationId ?? "";
    const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? null;
    const companyName = data.legalEntities.find((entity) => entity.id === ownLegalEntityId)?.tradeName
      ?? data.organizations.find((organization) => organization.id === organizationId)?.name ?? "Empresa atual";
    const openClosing = new URLSearchParams(path.split("?")[1]).get("consulta") === "fechamento";
    return <AssistantPage key={JSON.stringify([organizationId, ownLegalEntityId, openClosing])} organizationId={organizationId} ownLegalEntityId={ownLegalEntityId} companyName={companyName} openClosing={openClosing} />;
  }
  if (path.startsWith("/operations")) return <OperationsPage data={data} />;
  if (path.startsWith("/warehouse-stock")) return <WarehouseStockPage data={data} />;
  if (path.startsWith("/company-notes")) return <CompanyNotesPage data={data} />;
  if (path.startsWith("/nfe-consult")) return <NfeConsultPage data={data} />;
  if (path.startsWith("/imports/spreadsheets/history")) return <SpreadsheetImportHistoryPage />;
  if (path.startsWith("/imports/spreadsheets/templates")) return <SpreadsheetMappingTemplatesPage />;
  if (path.startsWith("/imports/spreadsheets")) return <SpreadsheetImportPage data={data} />;
  if (path.startsWith("/imports/xml/classification-rules")) return <ClassificationRulesPage />;
  if (path.startsWith("/imports/xml/product-aliases")) return <ProductAliasesPage data={data} />;
  if (path.startsWith("/imports/xml/history")) return <XmlImportHistoryPage />;
  if (path.startsWith("/imports/xml")) return <XmlImportPage data={data} />;
  if (isWebSite() && path.startsWith("/planilha-financeiro")) return <FinanceSheetPage />;
  if (isWebSite() && path.startsWith("/discount-letters")) return <DiscountLettersPage key={profile.defaultLegalEntityId ?? ""} initialNote={new URLSearchParams(path.split("?")[1]).get("nota")} />;
  if (path.startsWith("/confirmations/templates")) return <ConfirmationTemplatesPage templates={[]} />;
  if (path.startsWith("/confirmations/clauses")) return <ClauseLibraryPage clauses={[]} />;
  if (path.startsWith("/confirmations/reports")) return <ConfirmationReportsPage />;
  if (path.startsWith("/confirmations")) return <ConfirmationsPage data={data} />;
  if (path.startsWith("/partners")) return <PartnersPage data={data} refresh={refresh} />;
  if (path.startsWith("/products")) return <ProductsPage data={data} refresh={refresh} />;
  if (path.startsWith("/billing/rates") || path.startsWith("/rates")) return <ServiceRateRulesPage data={data} />;
  if (path.startsWith("/charges")) return <ChargesPage data={data} />;
  if (path.startsWith("/transfer-reconciliations")) return <TransferReconciliationsPage data={data} />;
  if (path.startsWith("/invoice-receipts")) return <InvoiceReceiptsPage data={data} />;
  if (path.startsWith("/comparison")) return <PeriodComparisonPage data={data} />;
  if (path.startsWith("/client-ledger")) return <ClientLedgerPage data={data} />;
  if (path.startsWith("/finance/purchase-settlements")) return <PurchaseSettlementsPage data={data} />;
  if (path.startsWith("/finance/purchase-rates")) return <PurchaseRateRulesPage data={data} />;
  // Lancar conta agora e na janela da lista; o endereco antigo abre a lista.
  if (path.startsWith("/finance/payables/new")) return <AccountsPayablePage data={data} />;
  if (/^\/finance\/payables\/[^/]+\/edit$/.test(path)) return <PayableDetailsPage data={data} id={path.split("/")[3] ?? null} initialEditing />;
  if (path.startsWith("/finance/payables/")) return <PayableDetailsPage data={data} id={routeTail(path, "/finance/payables/")} />;
  if (path.startsWith("/finance/payables")) return <AccountsPayablePage data={data} />;
  if (path.startsWith("/finance/recurring/new")) return <RecurringPayablesPage data={data} />;
  if (path.startsWith("/finance/recurring/")) return <RecurringPayableDetailsPage data={data} id={routeTail(path, "/finance/recurring/")} />;
  if (path.startsWith("/finance/recurring")) return <RecurringPayablesPage data={data} />;
  if (path.startsWith("/finance/installments/")) return <InstallmentGroupDetailsPage data={data} id={routeTail(path, "/finance/installments/")} />;
  if (path.startsWith("/finance/installments")) return <InstallmentGroupsPage data={data} />;
  if (path.startsWith("/finance/payments/")) return <PayablePaymentDetailsPage data={data} id={routeTail(path, "/finance/payments/")} />;
  if (path.startsWith("/finance/payments")) return <PayablePaymentsPage data={data} />;
  if (path.startsWith("/finance/calendar")) return <FinancialCalendarPage data={data} />;
  if (path.startsWith("/finance/categories")) return <ExpenseCategoriesPage data={data} />;
  if (path.startsWith("/finance/cost-centers")) return <CostCentersPage data={data} />;
  if (path.startsWith("/finance/accounts")) return <FinancialAccountsPage data={data} />;
  if (path.startsWith("/finance/reports/history")) return <FinancialReportHistoryPage data={data} />;
  if (path.startsWith("/finance/reports/")) return <FinancialReportHistoryPage data={data} id={routeTail(path, "/finance/reports/")} />;
  if (path.startsWith("/finance/reports") || path.startsWith("/reports")) return <FinancialReportsPage data={data} />;
  if (path.startsWith("/finance")) return <FinanceOverviewPage data={data} />;
  const settingsProps = { data, profile, refresh, onProfile: setProfile };
  if (path.startsWith("/settings/organizations/new")) return <OrganizationCreatePage {...settingsProps} />;
  if (path.startsWith("/settings/organizations/")) return <OrganizationDetailsPage {...settingsProps} />;
  if (path.startsWith("/settings/organizations")) return <OrganizationsPage {...settingsProps} />;
  if (path.startsWith("/settings/legal-entities/new")) return <LegalEntityCreatePage {...settingsProps} />;
  if (path.startsWith("/settings/legal-entities/")) return <LegalEntityDetailsPage {...settingsProps} />;
  if (path.startsWith("/settings/legal-entities")) return <LegalEntitiesPage {...settingsProps} />;
  if (path.startsWith("/settings/locations/new")) return <LocationCreatePage {...settingsProps} />;
  if (path.startsWith("/settings/locations/")) return <LocationDetailsPage {...settingsProps} />;
  if (path.startsWith("/settings/locations")) return <LocationsPage {...settingsProps} />;
  if (path.startsWith("/settings/branding")) return <BrandingSettingsPage {...settingsProps} />;
  if (path.startsWith("/settings/installation")) return <InstallationProfilePage {...settingsProps} />;
  if (path.startsWith("/settings/about")) return <AboutPage />;
  if (path.startsWith("/settings/diagnostics")) return <DiagnosticsPage />;
  if (path.startsWith("/settings/directories")) return <DirectoriesPage />;
  if (path.startsWith("/settings/users")) return <UsersPage />;
  if (path.startsWith("/settings/roles")) return <RolesPage />;
  if (path.startsWith("/settings/backups/new")) return <BackupCreatePage />;
  if (path.startsWith("/settings/backups/settings")) return <BackupSettingsPage />;
  if (path.startsWith("/settings/backups/")) return <BackupDetailsPage id={routeTail(path, "/settings/backups/")} />;
  if (path.startsWith("/settings/backups")) return <BackupsPage />;
  if (path.startsWith("/settings/restore")) return <RestorePage />;
  if (path.startsWith("/settings/integrity")) return <IntegrityPage />;
  if (path.startsWith("/settings/retention")) return <RetentionPage />;
  if (path.startsWith("/settings/document-sequences")) return <DocumentSequencesPage />;
  if (path.startsWith("/settings/import-templates")) return <SpreadsheetMappingTemplatesPage />;
  if (path.startsWith("/settings/confirmation-templates")) return <ConfirmationTemplatesPage templates={[]} />;
  if (path.startsWith("/settings/clauses")) return <ClauseLibraryPage clauses={[]} />;
  if (path.startsWith("/settings/certificates")) return <CertificatesPage />;
  if (path.startsWith("/settings/system")) return <SystemSettingsPage />;
  if (path.startsWith("/audit")) return <AuditPage />;
  if (path.startsWith("/settings")) return <SettingsHomePage />;
  if (path === "/dashboard" || path === "/") return <Dashboard organizations={data.organizations} legalEntities={data.legalEntities} locations={data.locations} organizationId={data.profile?.defaultOrganizationId ?? undefined} ownLegalEntityId={data.profile?.defaultLegalEntityId ?? null} />;
  return <NotFoundPage />;
}

function currentPath(): string {
  return window.location.hash.replace(/^#/, "") || "/dashboard";
}

function routeTail(path: string, prefix: string): string | null {
  return path.slice(prefix.length).split("/")[0] || null;
}

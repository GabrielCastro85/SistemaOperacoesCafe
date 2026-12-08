import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppVariant, AuthSession, Diagnostics, LegalEntity, Organization } from "../../shared/types/domain";
import { isDesktopOnlyPath, navigationGroups, routeIdFromLegacyMenu } from "../app/navigation";
import { buildUiTheme, themeToCssVariables } from "../design-system";
import { UserAdminIcon } from "../design-system/components/Icons";
import { NavIcon } from "./navIcons";
import { formatCnpj } from "../../shared/utils/format";
import { resolveOrganizationLogoSrc } from "../../shared/branding/branding";
import type { NavigationItem } from "../app/navigation";
import { CompanySwitcher, isWebSite, stateFlagSrc } from "./CompanySwitcher";
import { CENTRAL_DATA_UPDATED_EVENT } from "../hooks/useCentralDataRefresh";

export interface AppLayoutProps {
  variant: AppVariant;
  organization: Organization | null;
  organizations: Organization[];
  legalEntity: LegalEntity | null;
  legalEntities: LegalEntity[];
  activeMenu: string;
  canSwitchOrganization: boolean;
  canSwitchLegalEntity: boolean;
  version: string;
  session: AuthSession;
  onNavigate: (menu: string) => void;
  onOrganizationChange: (organizationId: string) => void;
  onLegalEntityChange: (legalEntityId: string) => void;
  // Site: um seletor unico com todas as empresas no lugar de Grupo + Empresa/CNPJ.
  companySwitcher?: { entities: LegalEntity[]; onSelect: (entity: LegalEntity) => void };
  onLock: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_USAGE_KEY = "nav-usage-counts";
const QUICK_MIN_USES = 3;
const QUICK_MAX_ITEMS = 4;

function readNavUsage(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(NAV_USAGE_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" ? parsed as Record<string, number> : {};
  } catch {
    return {};
  }
}

function stateFlagClass(state: string | null | undefined): string {
  const normalized = (state ?? "").trim().toUpperCase();
  if (["MG", "ES", "SP"].includes(normalized)) return `context-pill--state-${normalized.toLowerCase()}`;
  return "context-pill--state-generic";
}

export function AppLayout({
  variant,
  organization,
  organizations,
  legalEntity,
  legalEntities,
  activeMenu,
  canSwitchOrganization,
  canSwitchLegalEntity,
  version,
  session,
  onNavigate,
  onOrganizationChange,
  onLegalEntityChange,
  companySwitcher,
  onLock,
  onLogout,
  children
}: AppLayoutProps): JSX.Element {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [pendingNotes, setPendingNotes] = useState<{ emitted: number; inbound: number } | null>(null);
  const lastCentralRevisionRef = useRef<number | null>(null);
  const activeRoute = routeIdFromLegacyMenu(activeMenu);
  const theme = useMemo(() => buildUiTheme(variant, organization), [variant, organization]);
  const logoSrc = resolveOrganizationLogoSrc(organization, variant);
  const activeStateFlagSrc = stateFlagSrc(legalEntity?.state);
  const legalEntityLabel = legalEntity ? `${legalEntity.tradeName} - ${formatCnpj(legalEntity.cnpj)}` : "Nenhum CNPJ ativo";
  const userLabel = session.permissions.includes("users.manage") ? "Administrador" : "Usuário";
  const activeScreenLabel = navigationGroups.flatMap((group) => group.items).find((item) => item.id === activeRoute)?.label;
  const isNavItemVisible = (item: NavigationItem): boolean =>
    !(isWebSite() && isDesktopOnlyPath(item.path))
    && (item.id !== "discountLetters" || (isWebSite() && session.permissions.includes("confirmations.manage")))
    && (item.id !== "financeSheet" || (isWebSite() && session.permissions.includes("finance_sheet.view")));
  // "Mais usados": as telas que esta pessoa mais abre neste navegador ficam no topo do menu.
  const [navUsage, setNavUsage] = useState<Record<string, number>>(readNavUsage);
  useEffect(() => {
    setNavUsage((current) => {
      const next = { ...current, [activeRoute]: (current[activeRoute] ?? 0) + 1 };
      try { localStorage.setItem(NAV_USAGE_KEY, JSON.stringify(next)); } catch { /* sem armazenamento */ }
      return next;
    });
  }, [activeRoute]);
  const quickItems = navigationGroups
    .flatMap((group) => group.items.filter(isNavItemVisible).map((item) => ({ item, tone: group.tone, uses: navUsage[item.id] ?? 0 })))
    .filter((entry) => entry.uses >= QUICK_MIN_USES && (entry.item.id !== "users" && entry.item.id !== "roles" && entry.item.id !== "audit" && entry.item.id !== "settings"))
    .sort((left, right) => right.uses - left.uses)
    .slice(0, QUICK_MAX_ITEMS);

  // No site, a aba do navegador e o histórico mostram o nome da tela aberta (antes todas se chamavam "Grãonex").
  useEffect(() => {
    if (!isWebSite()) return;
    document.title = activeScreenLabel ? `${activeScreenLabel} · Grãonex` : "Grãonex";
  }, [activeScreenLabel]);

  useEffect(() => {
    let active = true;
    // Uma consulta por vez: se a anterior ainda nao voltou (no site ela passa
    // pela internet e pela fila do servidor), pula este ciclo em vez de empilhar.
    let inFlight = false;
    const refresh = () => {
      if (document.visibilityState !== "visible" || inFlight) return;
      inFlight = true;
      void window.operationsCafe.getDiagnostics()
      .finally(() => { inFlight = false; })
      .then((result) => {
        if (!active) return;
        const nextRevision = result.centralSyncRevision ?? 0;
        const previousRevision = lastCentralRevisionRef.current;
        lastCentralRevisionRef.current = nextRevision;
        setDiagnostics(result);
        if (previousRevision !== null && nextRevision > previousRevision) {
          window.dispatchEvent(new CustomEvent(CENTRAL_DATA_UPDATED_EVENT, {
            detail: { previousRevision, revision: nextRevision }
          }));
        }
      })
      .catch(() => { if (active) setDiagnostics(null); });
    };
    refresh();
    // A consulta e' apenas ao estado SQLite local e e' barata. O intervalo
    // curto faz a interface reagir logo depois do ciclo central de 30 s.
    // No site o servidor sincroniza a cada 30 s; perguntar a cada 15 s basta.
    const timer = window.setInterval(refresh, isWebSite() ? 15_000 : 5_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  // Aviso discreto no rodape: notas que os coletores ja trouxeram e ainda nao
  // foram lancadas. Confere ao abrir, a cada 5 min e ao trocar de tela.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void window.operationsCafe.getPendingCollectorNotes?.()
        .then((result) => { if (active) setPendingNotes(result ? { emitted: result.emitted, inbound: result.inbound } : null); })
        .catch(() => { if (active) setPendingNotes(null); });
    };
    refresh();
    const timer = window.setInterval(refresh, 5 * 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [activeRoute]);

  const pendingNotesLabel = pendingNotes && (pendingNotes.emitted > 0 || pendingNotes.inbound > 0)
    ? [
        pendingNotes.emitted > 0 ? `${pendingNotes.emitted} ${pendingNotes.emitted === 1 ? "nota emitida" : "notas emitidas"}` : "",
        pendingNotes.inbound > 0 ? `${pendingNotes.inbound} ${pendingNotes.inbound === 1 ? "nota de entrada" : "notas de entrada"}` : ""
      ].filter(Boolean).join(" e ") + " a lançar"
    : null;

  const syncLabel = diagnostics?.centralSyncStatus === "ONLINE"
    ? `Servidor central sincronizado · revisão ${diagnostics.centralSyncRevision ?? 0}`
    : diagnostics?.centralSyncStatus === "ERROR"
      ? "Falha na sincronização central"
      : "Servidor central desconectado";

  return (
    <main className={`app-shell professional-shell ${collapsed ? "is-collapsed" : ""}`} style={themeToCssVariables(theme)}>
      {/* Só aparece ao navegar pelo teclado (Tab): pula o menu e vai direto para a tela. */}
      <a className="skip-link" href="#" onClick={(event) => {
        event.preventDefault();
        const target = document.querySelector<HTMLElement>(".app-topbar ~ *");
        if (!target) return;
        target.tabIndex = -1;
        target.focus();
      }}>Pular para o conteúdo</a>
      <aside className="sidebar app-sidebar" aria-label="Navegação principal">
        <div className="app-sidebar__brand">
          {logoSrc ? <img src={logoSrc} alt="" /> : <div className="brand-mark">{theme.organizationName.slice(0, 2).toUpperCase()}</div>}
          <div>
            <strong>{theme.appName}</strong>
            <span>{theme.organizationName}</span>
          </div>
        </div>
        <button className="sidebar-collapse" type="button" aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed((value) => !value)}>
          {collapsed ? "→" : "←"}
        </button>
        <nav className="app-sidebar__nav">
          <button type="button" aria-label={showAdvanced ? "Ocultar administração" : "Mostrar administração"} title={showAdvanced ? "Ocultar administração" : "Mostrar administração"} aria-expanded={showAdvanced} onClick={() => setShowAdvanced((value) => !value)}>
            <span className="nav-icon" aria-hidden="true"><UserAdminIcon /></span>
            <span className="nav-label">{showAdvanced ? "Ocultar administração" : "Mostrar administração"}</span>
          </button>
          {quickItems.length && !collapsed ? (
            <section className="nav-quick" data-tone="gold" aria-label="Mais usados">
              <span className="nav-group-title">Mais usados</span>
              {quickItems.map(({ item, tone }) => (
                <button
                  key={`quick-${item.id}`}
                  data-tone={tone}
                  className={activeRoute === item.id ? "active" : ""}
                  title={item.hint}
                  aria-label={item.label}
                  onClick={() => onNavigate(item.legacyMenu)}
                >
                  <span className="nav-icon" aria-hidden="true"><NavIcon id={item.id} /></span>
                  <span className="nav-label">{item.label}</span>
                </button>
              ))}
            </section>
          ) : null}
          {navigationGroups.filter((group) => group.title !== "Administração" || showAdvanced || group.items.some((item) => item.id === activeRoute)).map((group) => (
            <section key={group.title} data-tone={group.tone}>
              <span className="nav-group-title">{group.title}</span>
              {group.items.filter(isNavItemVisible).map((item) => (
                <button
                  key={item.id}
                  data-tone={group.tone}
                  className={activeRoute === item.id ? "active" : ""}
                  title={collapsed ? `${item.label}: ${item.hint}` : item.hint}
                  aria-label={item.label}
                  aria-current={activeRoute === item.id ? "page" : undefined}
                  onClick={() => onNavigate(item.legacyMenu)}
                >
                  <span className="nav-icon" aria-hidden="true">
                    <NavIcon id={item.id} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                </button>
              ))}
            </section>
          ))}
        </nav>
        <footer className="app-sidebar__footer">
          <button type="button" onClick={() => onNavigate("Configuracoes")} title="Configuracoes e atualizacoes" aria-label="Configuracoes e atualizacoes">
            {collapsed ? "⚙" : "Configuracoes e atualizacoes"}
          </button>
          <span>Backup automático ativo</span>
          <span>Versão</span>
          <strong>{version}</strong>
        </footer>
      </aside>
      <section className="main-area app-main">
        <header className="topbar app-topbar">
          <div className="app-topbar__brandline">
            {logoSrc ? <img src={logoSrc} alt="" /> : <div className="brand-mark">{theme.organizationName.slice(0, 2).toUpperCase()}</div>}
            <div className="page-context">
              <span>{theme.appName}</span>
              <strong>{activeMenu}</strong>
              <small>Início / {activeMenu}</small>
            </div>
          </div>
          {companySwitcher ? (
            <CompanySwitcher
              organizations={organizations}
              entities={companySwitcher.entities}
              activeEntity={legalEntity}
              canSwitchOrganization={canSwitchOrganization}
              canSwitchLegalEntity={canSwitchLegalEntity}
              onSelect={companySwitcher.onSelect}
            />
          ) : <>
          <label className="context-select">
            <span>Grupo</span>
            <select value={organization?.id ?? ""} disabled={!canSwitchOrganization} onChange={(event) => onOrganizationChange(event.target.value)}>
              {/* Instalacao "empresa unica" (allowOrganizationSwitch: false) nunca lista
                  outras organizacoes -- so' o campo travado com a atual, mesmo que
                  existam outras linhas no banco local (ex: dado de migracao/teste). */}
              {(canSwitchOrganization ? organizations : organizations.filter((item) => item.id === organization?.id)).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName}
                </option>
              ))}
            </select>
          </label>
          <div className={`context-pill context-pill--active-company ${stateFlagClass(legalEntity?.state)}`}>
            {activeStateFlagSrc ? <img className="context-pill__state-flag" src={activeStateFlagSrc} alt="" aria-hidden="true" /> : null}
            <span>Operando em</span>
            <strong>{legalEntity?.tradeName ?? organization?.displayName ?? "Empresa nao selecionada"}</strong>
            <small>{legalEntity ? formatCnpj(legalEntity.cnpj) : "CNPJ pendente"}</small>
          </div>
          <label className="context-select">
            <span>Empresa/CNPJ</span>
            <select value={legalEntity?.id ?? ""} disabled={!canSwitchLegalEntity} onChange={(event) => onLegalEntityChange(event.target.value)}>
              {legalEntities.map((entity) => (
                <option key={entity.id} value={entity.id}>
                  {entity.tradeName}
                </option>
              ))}
            </select>
            <small>{legalEntityLabel}</small>
          </label>
          </>}
          <div className="context-pill context-pill--user">
            <span>Usuário</span>
            <strong>{session.user.displayName}</strong>
            <small>{userLabel}</small>
          </div>
          <div className="topbar-actions">
            <button type="button" onClick={() => { window.location.hash = "#/settings/change-password"; }}>Trocar senha</button>
            <button type="button" onClick={onLock}>Bloquear</button>
            <button type="button" onClick={onLogout}>Sair</button>
          </div>
        </header>
        {children}
        <footer className="app-statusbar">
          <span title={diagnostics?.centralSyncError ?? undefined}>{syncLabel}</span>
          {pendingNotesLabel ? (
            <button
              type="button"
              className="app-statusbar__pending-notes"
              title="Notas deste mês que os coletores já trouxeram e ainda não foram lançadas. Meses anteriores: use Buscar notas com o período desejado. Clique para abrir Notas e operações."
              onClick={() => onNavigate("Notas e operacoes")}
            >
              {pendingNotesLabel}
            </button>
          ) : null}
          <strong>{theme.appName} {version}</strong>
        </footer>
      </section>
    </main>
  );
}

import { Card, PageHeader } from "../../design-system";
import { isDesktopOnlyPath } from "../../app/navigation";
import { isWebSite } from "../../layouts/CompanySwitcher";

const groups = [
  { title: "Empresa", items: [["Organizações", "/settings/organizations"], ["Empresas e CNPJs", "/settings/legal-entities"], ["Locais", "/settings/locations"], ["Identidade visual", "/settings/branding"]] },
  { title: "Operação", items: [["Produtos", "/products"], ["Regras por saca", "/billing/rates"], ["Modelos de importação", "/settings/import-templates"]] },
  { title: "Financeiro", items: [["Categorias", "/finance/categories"], ["Centros de custo", "/finance/cost-centers"], ["Contas financeiras", "/finance/accounts"]] },
  { title: "Documentos", items: [["Modelos de confirmação", "/settings/confirmation-templates"], ["Cláusulas", "/settings/clauses"], ["Numerações", "/settings/document-sequences"], ["Certificados digitais", "/settings/certificates"]] },
  { title: "Sistema", items: [["Perfil da instalação", "/settings/installation"], ["Diretórios", "/settings/directories"], ["Sobre", "/settings/about"], ["Diagnóstico", "/settings/diagnostics"], ["Sistema", "/settings/system"]] },
  { title: "Segurança e recuperação", items: [["Backups", "/settings/backups"], ["Criar backup", "/settings/backups/new"], ["Restaurar", "/settings/restore"], ["Integridade", "/settings/integrity"], ["Retenção", "/settings/retention"]] }
];

export function SettingsHomePage(): JSX.Element {
  // No site, as telas de arquivos locais (backups, integridade, diretórios) não aparecem.
  const web = isWebSite();
  const visibleGroups = groups
    .map((group) => ({ ...group, items: group.items.filter(([, route]) => !(web && isDesktopOnlyPath(route))) }))
    .filter((group) => group.items.length > 0);
  return <section className="content-section"><PageHeader eyebrow="Administração" title="Configurações" description="Escolha um cadastro ou ajuste administrativo." /><div className="cards">{visibleGroups.map((group) => <Card key={group.title} title={group.title}>{group.items.map(([label, route]) => <button key={route} onClick={() => { window.location.hash = `#${route}`; }}>{label}</button>)}</Card>)}</div></section>;
}

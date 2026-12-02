import { useEffect, useState } from "react";
import type { AppPermission, AppRole, PermissionRiskLevel, RoleScopeType } from "../../../../shared/types/domain";
import { PageHeader } from "../../../design-system";

// Rótulos em português; o código técnico continua no "title" (passe o mouse para ver).
const scopeLabels: Record<RoleScopeType, string> = { GLOBAL: "Todas as empresas", ORGANIZATION: "Uma organização", LEGAL_ENTITY: "Um CNPJ" };
const riskLabels: Record<PermissionRiskLevel, string> = { LOW: "Baixo", MEDIUM: "Médio", HIGH: "Alto", CRITICAL: "Crítico" };
const moduleLabels: Record<string, string> = {
  access: "Acesso", audit: "Auditoria", backups: "Backups", billing: "Cobranças", commercial: "Comercial",
  confirmations: "Confirmações", finance: "Financeiro", integrity: "Integridade", operations: "Operações",
  settings: "Configurações", system: "Sistema"
};

export function RolesPage(): JSX.Element {
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [permissions, setPermissions] = useState<AppPermission[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void Promise.all([window.operationsCafe.listRoles(), window.operationsCafe.listPermissions()]).then(([roleRows, permissionRows]) => {
      setRoles(roleRows);
      setPermissions(permissionRows);
    }).finally(() => setLoaded(true));
  }, []);

  return (
    <section className="content-section settings">
      <PageHeader eyebrow="Configurações" title="Perfis de acesso" description="O que cada perfil pode fazer no sistema. Uma permissão que não aparece no perfil fica bloqueada." />
      {!loaded ? <p className="muted" role="status">Carregando perfis…</p> : null}
      <div className="cards">
        {roles.map((role) => (
          <article className="card" key={role.id}>
            <h3>{role.name}</h3>
            <p>{role.description}</p>
            <small title={`${role.code} · ${role.scopeType}`}>{scopeLabels[role.scopeType] ?? role.scopeType} · {role.isSystem ? "Perfil padrão" : "Perfil personalizado"}</small>
          </article>
        ))}
      </div>
      <div className="table">
        <div className="table-head permissions-grid"><span>Área</span><span>Permissão</span><span>Risco</span><span>Descrição</span></div>
        {permissions.map((permission) => (
          <div key={permission.id} className="table-row permissions-grid">
            <span>{moduleLabels[permission.module] ?? permission.module}</span>
            <span title={permission.code}>{permission.name}</span>
            <span>{riskLabels[permission.riskLevel] ?? permission.riskLevel}</span>
            <span>{permission.description ?? permission.name}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

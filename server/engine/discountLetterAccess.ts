import type Database from "better-sqlite3";

// Quem pode gerenciar Cartas de Desagio na empresa ativa: a mesma permissao
// das confirmacoes, respeitando o escopo de empresas do perfil.
export function canManageDiscountLetters(db: Database.Database, userId: string, organizationId: string, legalEntityId: string, now = new Date()) {
  return Boolean(db.prepare(`
    SELECT 1 FROM user_role_assignments a
    JOIN roles r ON r.id = a.role_id AND r.is_active = 1
    JOIN role_permissions rp ON rp.role_id = r.id
    JOIN permissions p ON p.id = rp.permission_id AND p.is_active = 1
    WHERE a.user_id = ? AND a.is_active = 1
      AND (a.expires_at IS NULL OR a.expires_at > ?)
      AND (a.organization_id IS NULL OR a.organization_id = ?)
      AND (a.legal_entity_id IS NULL OR a.legal_entity_id = ?)
      AND p.code = 'confirmations.manage'
      AND (
        (r.id = 'role-system-admin' AND a.organization_id IS NULL AND a.legal_entity_id IS NULL)
        OR EXISTS (SELECT 1 FROM user_role_legal_entity_access e
          WHERE e.user_id = a.user_id AND e.organization_id = ?
            AND (e.legal_entity_id = ? OR (e.legal_entity_id IS NULL AND e.access_mode = 'ALL')))
        OR (a.organization_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM user_role_legal_entity_access e WHERE e.user_id = a.user_id))
      )
  `).get(userId, now.toISOString(), organizationId, legalEntityId, organizationId, legalEntityId));
}

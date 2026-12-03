// Grupos de empresas proprias. Villa e Grao & Grao formam o grupo principal:
// uma ve as notas da outra como "entre empresas proprias" e os totais
// corporativos somam as duas. A Prime Coffee (2026-12-03) e' operada pelo
// sistema, mas fica "a parte": e' propria so' quando se esta operando nela.
// Na Villa e na Grao ela continua fornecedora/terceira, e vice-versa.

export const PRINCIPAL_COMPANY_GROUP = "principal";

export const PRIME_ORGANIZATION_ID = "55555555-5555-4555-8555-555555555555";
export const PRIME_MG_CNPJ = "38136546000228";

export function companyGroupOf(organization: { companyGroup?: string | null } | null | undefined): string {
  return organization?.companyGroup?.trim() || PRINCIPAL_COMPANY_GROUP;
}

export const THIRD_PARTY_DOCUMENT_PREFIX = "TERC-XML";

// Visao das empresas a partir da organizacao em que se esta operando: as de
// outro grupo passam a valer como terceiras (prefixo TERC-XML), para as telas
// que decidem "empresa propria" pelo prefixo. So' para leitura: nunca grave
// um cadastro que passou por aqui.
export function legalEntitiesFromCompanyContext<T extends { organizationId: string; documentPrefix: string | null }>(
  entities: T[],
  organizations: Array<{ id: string; companyGroup?: string | null }>,
  organizationId: string | null | undefined
): T[] {
  const groupById = new Map(organizations.map((organization) => [organization.id, companyGroupOf(organization)]));
  const contextGroup = (organizationId && groupById.get(organizationId)) || PRINCIPAL_COMPANY_GROUP;
  return entities.map((entity) => {
    if (entity.documentPrefix === THIRD_PARTY_DOCUMENT_PREFIX) return entity;
    const group = groupById.get(entity.organizationId) ?? PRINCIPAL_COMPANY_GROUP;
    return group === contextGroup ? entity : { ...entity, documentPrefix: THIRD_PARTY_DOCUMENT_PREFIX };
  });
}

import type { DealConfirmationParty } from "../types/domain.js";

// Local de coleta / local de descarga da confirmacao de negocio. Sem local
// escolhido (ou quando e a mesma empresa do vendedor/comprador), o PDF mostra
// "O mesmo do vendedor" / "O mesmo do comprador" em vez de repetir os dados.
export type DealLocationRole = "DELIVERY_RECIPIENT" | "PICKUP_LOCATION";

export const DEAL_LOCATION_SAME_TEXT: Record<DealLocationRole, string> = {
  DELIVERY_RECIPIENT: "O mesmo do comprador",
  PICKUP_LOCATION: "O mesmo do vendedor"
};

export function isSameDealEntity(a: DealConfirmationParty, b: DealConfirmationParty): boolean {
  if (a.ownLegalEntityId || b.ownLegalEntityId) return Boolean(a.ownLegalEntityId) && a.ownLegalEntityId === b.ownLegalEntityId;
  if (a.partnerLegalEntityId || b.partnerLegalEntityId) return Boolean(a.partnerLegalEntityId) && a.partnerLegalEntityId === b.partnerLegalEntityId;
  if (a.businessPartnerId || b.businessPartnerId) return Boolean(a.businessPartnerId) && a.businessPartnerId === b.businessPartnerId;
  const nameA = a.manualName?.trim().toLowerCase();
  return Boolean(nameA) && nameA === b.manualName?.trim().toLowerCase();
}

export function resolveDealLocation(parties: DealConfirmationParty[], role: DealLocationRole): { party: DealConfirmationParty | null; sameAsText: string | null } {
  const chosen = parties.find((party) => party.partyRole === role) ?? null;
  const reference = role === "DELIVERY_RECIPIENT"
    ? parties.find((party) => party.partyRole === "BUYER")
    : parties.find((party) => party.partyRole === "SELLER") ?? parties.find((party) => party.partyRole === "ISSUER");
  if (!chosen || (reference && isSameDealEntity(chosen, reference))) return { party: null, sameAsText: DEAL_LOCATION_SAME_TEXT[role] };
  return { party: chosen, sameAsText: null };
}

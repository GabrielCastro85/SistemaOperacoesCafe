import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";

async function setup(): Promise<{ repo: AppRepository; db: ReturnType<typeof initializeDatabase>; partnerId: string; productId: string }> {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-uf-rate-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db, dirs);
  repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: villaId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
  const partner = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Artur Cafes", notes: null, roles: ["CLIENT"], isActive: true });
  const product = repo.listProducts({ organizationId: villaId })[0];
  return { repo, db, partnerId: partner.id, productId: product.id };
}

// Venda confirmada cujo destinatario esta na UF informada (snapshot fiscal, como na importacao de XML).
function createSale(repo: AppRepository, db: ReturnType<typeof initializeDatabase>, partnerId: string, productId: string, documentNumber: string, recipientState: string | null): void {
  const sacks = "10";
  const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: null, documentNumber, series: "1", issueDate: "2026-07-16", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
  db.prepare("UPDATE fiscal_documents SET direction = 'OUTBOUND', fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({
    issuer: { legalName: "VILLA COFFEE COMERCIO LTDA", cnpjCpf: "44963370000523", state: "MG" },
    recipient: { legalName: `ARTUR CAFES ${recipientState ?? "SEM UF"}`, cnpjCpf: "11222333000144", state: recipientState }
  }), doc.document.id);
  const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId, description: "Cafe", quantity: sacks, unit: "SACK", unitPriceDecimal: "1000.000", totalAmountCents: 100000, sacksQuantity: sacks });
  repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-16", quantitySacks: sacks, manualRateValueCents: null, manualOverrideReason: null, notes: null });
  repo.confirmFiscalDocument(doc.document.id);
}

function rule(partnerId: string, productId: string, destinationStateUf: string | null, rateValueCents: number, priority = 1): Parameters<AppRepository["createServiceRateRule"]>[0] {
  return { organizationId: villaId, businessPartnerId: partnerId, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId: null, operationScope: "ALL", rateType: "PER_SACK", rateValueCents, effectiveFrom: "2026-07-01", effectiveTo: null, priority, notes: null, isActive: true, destinationStateUf } as Parameters<AppRepository["createServiceRateRule"]>[0];
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

// Venda externa MG x RJ cujo XML diz (informacoes complementares) se o ICMS foi recolhido integralmente.
function createExternalSale(repo: AppRepository, db: ReturnType<typeof initializeDatabase>, partnerId: string, productId: string, documentNumber: string, date: string, complementary: string): void {
  const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: null, documentNumber, series: "1", issueDate: date, totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
  db.prepare("UPDATE fiscal_documents SET direction = 'OUTBOUND', fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({
    issuer: { legalName: "VILLA COFFEE COMERCIO LTDA", cnpjCpf: "44963370000523", state: "MG" },
    recipient: { legalName: "CAFE GLORIA DA BARRA LTDA", cnpjCpf: "11222333000144", state: "RJ" },
    additionalInfo: { complementary, fiscal: "" }
  }), doc.document.id);
  const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId, description: "Cafe", quantity: "10", unit: "SACK", unitPriceDecimal: "1000.000", totalAmountCents: 100000, sacksQuantity: "10" });
  repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: date, quantitySacks: "10", manualRateValueCents: null, manualOverrideReason: null, notes: null });
  repo.confirmFiscalDocument(doc.document.id);
}

const FULL = "MERCADORIA DESTINADA A INDUSTRIALIZACAO. ICMS APURADO PELO REGIME NORMAL E RECOLHIDO INTEGRALMENTE POR MEIO DE DAE, NOS TERMOS DO ART. 110, 2 , DA PARTE 1 DO ANEXO VIII DO RICMS/MG.";
const PARTIAL = "MERCADORIA DESTINADA A INDUSTRIALIZACAO. ICMS APURADO PELO REGIME NORMAL, COM DAE EMITIDO NOS TERMOS DO ART. 115, 2 , PARTE 1 DO ANEXO IX DO RICMS/MG.";

function scopeRule(partnerId: string, operationScope: "INTERNAL" | "EXTERNAL", rateValueCents: number): Parameters<AppRepository["createServiceRateRule"]>[0] {
  return { organizationId: villaId, businessPartnerId: partnerId, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId: null, operationScope, rateType: "PER_SACK", rateValueCents, effectiveFrom: "2026-07-01", effectiveTo: null, priority: 1, notes: null, isActive: true, destinationStateUf: null } as Parameters<AppRepository["createServiceRateRule"]>[0];
}

describe("venda externa com ICMS recolhido integralmente", () => {
  it("cobra o valor da venda interna so' para o cliente marcado e so' em notas a partir da data marcada", async () => {
    const { repo, db, partnerId, productId } = await setup();
    try {
      await repo.createServiceRateRule(scopeRule(partnerId, "INTERNAL", 400));
      await repo.createServiceRateRule(scopeRule(partnerId, "EXTERNAL", 900));
      const partner = repo.getBusinessPartner(partnerId);
      await repo.updateBusinessPartner(partnerId, { organizationId: villaId, displayName: partner.displayName, notes: null, roles: ["CLIENT"], isActive: true, icmsFullInternalSince: "2026-07-10" });
      expect(repo.getBusinessPartner(partnerId).icmsFullInternalSince).toBe("2026-07-10");

      createExternalSale(repo, db, partnerId, productId, "RJ-ANTES", "2026-07-05", FULL);
      createExternalSale(repo, db, partnerId, productId, "RJ-DEPOIS", "2026-07-16", FULL);
      createExternalSale(repo, db, partnerId, productId, "SP-DAE", "2026-07-16", PARTIAL);

      const operations = repo.findEligibleOperations({ organizationId: villaId, ownLegalEntityId, clientPartnerId: partnerId, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
      const rateByNote = Object.fromEntries(operations.map((operation) => [repo.getFiscalDocument(operation.fiscalDocumentId).document.documentNumber, operation.appliedRateValueCents]));
      expect(rateByNote).toEqual({ "RJ-ANTES": 900, "RJ-DEPOIS": 400, "SP-DAE": 900 });
      expect(operations.every((operation) => operation.operationScope === "EXTERNAL")).toBe(true);

      // Desligando a opcao, a venda volta para o valor externo.
      await repo.updateBusinessPartner(partnerId, { organizationId: villaId, displayName: partner.displayName, notes: null, roles: ["CLIENT"], isActive: true, icmsFullInternalSince: null });
      expect(repo.resolveServiceRateRule({ organizationId: villaId, businessPartnerId: partnerId, ownLegalEntityId, productId, operationScope: "EXTERNAL", operationDate: "2026-07-20", icmsFullyCollected: true }).rateValueCents).toBe(900);
    } finally { db.close(); }
  });
});

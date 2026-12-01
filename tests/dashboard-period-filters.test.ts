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
const graoId = "22222222-2222-4222-8222-222222222222";
const graoLegalEntityId = "44444444-4444-4444-8444-444444444441";

async function setup(): Promise<{ repo: AppRepository; db: ReturnType<typeof initializeDatabase>; productId: string; partnerAId: string; partnerBId: string }> {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-dashboard-periodo-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db);
  repo.saveInstallationProfile({
    installationName: "Villa",
    appVariant: "villa",
    defaultOrganizationId: villaId,
    defaultLegalEntityId: ownLegalEntityId,
    allowOrganizationSwitch: false,
    allowLegalEntitySwitch: true,
    completedSetup: true
  });
  const partnerA = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Corretor Periodo A", notes: null, roles: ["CLIENT"], isActive: true });
  const partnerB = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Corretor Periodo B", notes: null, roles: ["CLIENT"], isActive: true });
  const product = repo.listProducts({ organizationId: villaId })[0];
  for (const partnerId of [partnerA.id, partnerB.id]) {
    await repo.createServiceRateRule({
      organizationId: villaId,
      businessPartnerId: partnerId,
      ownLegalEntityId: null,
      productId: product.id,
      operationScope: "EXTERNAL",
      rateType: "PER_SACK",
      rateValueCents: 500,
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      priority: 10,
      notes: null,
      isActive: true
    });
  }
  return { repo, db, productId: product.id, partnerAId: partnerA.id, partnerBId: partnerB.id };
}

function sampleDocument(partnerId: string, documentNumber: string, issueDate: string) {
  return {
    organizationId: villaId,
    ownLegalEntityId,
    responsiblePartnerId: partnerId,
    partnerLegalEntityId: null,
    accessKey: null,
    documentNumber,
    series: "1",
    issueDate,
    totalAmountCents: 100000,
    hasPendingIssues: false,
    pendingNotes: null,
    notes: null
  };
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("filtros de periodo e cliente do Dashboard", () => {
  it("sacas vendidas somam so' notas emitidas pela Villa/Grao: fora nota de terceiro e copia manual", async () => {
    const { repo, db, productId, partnerAId, partnerBId } = await setup();
    const ownCnpj = repo.listLegalEntities({ status: "all" }).find((entity) => entity.id === ownLegalEntityId)!.cnpj!.replace(/D/g, "");
    const key = (cnpj: string, number: string) => `312612${cnpj}55001${number.padStart(9, "0")}1123456780`;
    const sale = (partnerId: string, number: string, accessKey: string | null, sacks: string) => {
      const doc = repo.createFiscalDocument({ ...sampleDocument(partnerId, number, "2026-12-01"), accessKey });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId, description: "Cafe", quantity: sacks, unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: sacks });
      repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-12-01", quantitySacks: sacks, manualRateValueCents: null, manualOverrideReason: null, notes: null });
      repo.confirmFiscalDocument(doc.document.id);
    };
    sale(partnerAId, "700", key(ownCnpj, "700"), "10"); // emitida pela Villa MG
    sale(partnerAId, "164", key("70286146000120", "164"), "20"); // emitida por terceiro
    sale(partnerBId, "700", null, "30"); // copia manual da NF 700 para outro cliente
    sale(partnerAId, "800", null, "40"); // nota manual propria, sem copia com chave
    const indicators = repo.getOperationalIndicators({ organizationId: villaId, ownLegalEntityId, periodStart: "2026-12-01", periodEnd: "2026-12-01" });
    expect(indicators.sacksDecimal).toBe("50");
    expect(indicators.serviceAmountCents).toBe(50000);
    expect(repo.getMonthlyOperationTotals(villaId, 2026, ownLegalEntityId)[11]).toMatchObject({ sacksDecimal: "50", amountCents: 50000, operationCount: 4 });
    db.close();
  });

  it("soma no card bruto servicos cobrados e nao cobrados de todas as empresas", async () => {
    const { repo, db, productId, partnerAId } = await setup();
    const villaDoc = repo.createFiscalDocument(sampleDocument(partnerAId, "490", "2026-06-10"));
    const villaItem = repo.addFiscalDocumentItem({ fiscalDocumentId: villaDoc.document.id, productId, description: "Cafe", quantity: "10", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "10" });
    const villaOperation = repo.addOperation({ fiscalDocumentId: villaDoc.document.id, fiscalDocumentItemId: villaItem.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-06-10", quantitySacks: "10", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(villaDoc.document.id);
    repo.createClientChargeDraft({ organizationId: villaId, ownLegalEntityId, clientPartnerId: partnerAId, billingProfileId: null, periodicity: "MONTHLY", periodStart: "2026-06-01", periodEnd: "2026-06-30", dueDate: "2026-07-05", notes: null, internalNotes: null, operationIds: [villaOperation.id] });

    const graoPartner = await repo.createBusinessPartner({ organizationId: graoId, displayName: "Cliente Grao Global", notes: null, roles: ["CLIENT"], isActive: true });
    const graoProduct = repo.listProducts({ organizationId: graoId })[0];
    await repo.createServiceRateRule({ organizationId: graoId, businessPartnerId: graoPartner.id, ownLegalEntityId: null, productId: graoProduct.id, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
    const graoDoc = repo.createFiscalDocument({ ...sampleDocument(graoPartner.id, "491", "2026-06-11"), organizationId: graoId, ownLegalEntityId: graoLegalEntityId });
    const graoItem = repo.addFiscalDocumentItem({ fiscalDocumentId: graoDoc.document.id, productId: graoProduct.id, description: "Cafe", quantity: "20", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "20" });
    repo.addOperation({ fiscalDocumentId: graoDoc.document.id, fiscalDocumentItemId: graoItem.id, ownLegalEntityId: graoLegalEntityId, responsiblePartnerId: graoPartner.id, productId: graoProduct.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-06-11", quantitySacks: "20", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(graoDoc.document.id);

    const indicators = repo.getOperationalIndicators({ organizationId: villaId, ownLegalEntityId, periodStart: "2026-06-01", periodEnd: "2026-06-30" });
    expect(indicators.serviceAmountCents).toBe(5000);
    expect(indicators.allCompaniesServiceAmountCents).toBe(15000);
    db.close();
  });

  it("getOperationalIndicators so' soma operacoes dentro do periodo informado", async () => {
    const { repo, db, productId, partnerAId } = await setup();

    const insideDoc = repo.createFiscalDocument(sampleDocument(partnerAId, "500", "2026-06-15"));
    const insideItem = repo.addFiscalDocumentItem({ fiscalDocumentId: insideDoc.document.id, productId, description: "Cafe", quantity: "100", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "100" });
    repo.addOperation({ fiscalDocumentId: insideDoc.document.id, fiscalDocumentItemId: insideItem.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-06-15", quantitySacks: "100", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(insideDoc.document.id);

    const outsideDoc = repo.createFiscalDocument(sampleDocument(partnerAId, "501", "2026-08-15"));
    const outsideItem = repo.addFiscalDocumentItem({ fiscalDocumentId: outsideDoc.document.id, productId, description: "Cafe", quantity: "40", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "40" });
    repo.addOperation({ fiscalDocumentId: outsideDoc.document.id, fiscalDocumentItemId: outsideItem.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-08-15", quantitySacks: "40", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(outsideDoc.document.id);

    const purchaseDoc = repo.createFiscalDocument(sampleDocument(partnerAId, "502", "2026-08-16"));
    const purchaseItem = repo.addFiscalDocumentItem({ fiscalDocumentId: purchaseDoc.document.id, productId, description: "Cafe comprado", quantity: "900", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "900" });
    const purchaseOperation = repo.addOperation({ fiscalDocumentId: purchaseDoc.document.id, fiscalDocumentItemId: purchaseItem.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-08-16", quantitySacks: "900", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    db.prepare("UPDATE operations SET operation_type = 'PURCHASE' WHERE id = ?").run(purchaseOperation.id);
    repo.confirmFiscalDocument(purchaseDoc.document.id);

    const noFilter = repo.getOperationalIndicators({ organizationId: villaId, ownLegalEntityId });
    // O volume principal e' somente de vendas; a compra de 900 sacas nao entra.
    expect(noFilter.sacksDecimal).toBe("140");

    const filtered = repo.getOperationalIndicators({ organizationId: villaId, ownLegalEntityId, periodStart: "2026-06-01", periodEnd: "2026-06-30" });
    expect(filtered.sacksDecimal).toBe("100");
    expect(filtered.documents).toBe(1);

    const juneReceivable = repo.getBillingSummary({ organizationId: villaId, includeAllCompanies: true, periodStart: "2026-06-01", periodEnd: "2026-06-30" });
    expect(juneReceivable.openCents).toBe(50000);
    expect(juneReceivable.unbilledOperations).toBe(1);
    expect(repo.getBillingSummary({ organizationId: villaId }).openCents).toBe(70000);
    const julyReceivable = repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(julyReceivable.openCents).toBe(0);
    expect(julyReceivable.unbilledOperations).toBe(0);
    const augustOperations = repo.getFiscalDocument(outsideDoc.document.id).operations;
    const augustCharge = repo.createClientChargeDraft({ organizationId: villaId, ownLegalEntityId, clientPartnerId: partnerAId, billingProfileId: null, periodicity: "MONTHLY", periodStart: "2026-08-01", periodEnd: "2026-08-31", dueDate: "2026-09-05", notes: null, internalNotes: null, operationIds: augustOperations.map((op) => op.id) });
    const augustPayment = repo.createClientPayment({ organizationId: villaId, ownLegalEntityId, clientPartnerId: partnerAId, paymentDate: "2026-09-05", amountCents: 5000, paymentMethod: "PIX", bankAccountDescription: null, transactionReference: null, notes: null, attachmentPath: null });
    repo.allocatePayment({ clientPaymentId: augustPayment.id, clientChargeId: augustCharge.charge.id, amountCents: 5000 });
    const augustSummary = repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-08-01", periodEnd: "2026-08-31" });
    expect(augustSummary.openCents).toBe(15000);
    expect(augustSummary.receivedCents).toBe(5000);
    expect(augustSummary.receivedForOperationsPeriodCents).toBe(0);
    expect(augustSummary.cashReceivedCents).toBe(0);
    expect(repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-09-01", periodEnd: "2026-09-30" }).openCents).toBe(0);
    expect(repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-09-01", periodEnd: "2026-09-30" }).receivedCents).toBe(0);
    expect(repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-09-01", periodEnd: "2026-09-30" }).cashReceivedCents).toBe(5000);
    db.prepare("UPDATE operations SET status = 'DRAFT' WHERE fiscal_document_id = ?").run(insideDoc.document.id);
    expect(repo.getBillingSummary({ organizationId: villaId, periodStart: "2026-06-01", periodEnd: "2026-06-30" }).openCents).toBe(50000);

    db.close();
  });

  it("getPartnerPeriodSackSummary isola sacas por cliente/corretor e por periodo", async () => {
    const { repo, db, productId, partnerAId, partnerBId } = await setup();

    const docA = repo.createFiscalDocument(sampleDocument(partnerAId, "600", "2026-07-10"));
    const itemA = repo.addFiscalDocumentItem({ fiscalDocumentId: docA.document.id, productId, description: "Cafe", quantity: "60", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "60" });
    repo.addOperation({ fiscalDocumentId: docA.document.id, fiscalDocumentItemId: itemA.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-10", quantitySacks: "60", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docA.document.id);

    const docAOutside = repo.createFiscalDocument(sampleDocument(partnerAId, "601", "2026-09-10"));
    const itemAOutside = repo.addFiscalDocumentItem({ fiscalDocumentId: docAOutside.document.id, productId, description: "Cafe", quantity: "15", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "15" });
    repo.addOperation({ fiscalDocumentId: docAOutside.document.id, fiscalDocumentItemId: itemAOutside.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-09-10", quantitySacks: "15", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docAOutside.document.id);

    const docB = repo.createFiscalDocument(sampleDocument(partnerBId, "602", "2026-07-12"));
    const itemB = repo.addFiscalDocumentItem({ fiscalDocumentId: docB.document.id, productId, description: "Cafe", quantity: "25", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "25" });
    repo.addOperation({ fiscalDocumentId: docB.document.id, fiscalDocumentItemId: itemB.id, ownLegalEntityId, responsiblePartnerId: partnerBId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-12", quantitySacks: "25", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docB.document.id);

    const summaryA = repo.getPartnerPeriodSackSummary({ organizationId: villaId, ownLegalEntityId, businessPartnerId: partnerAId, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(summaryA.sacksDecimal).toBe("60");
    expect(summaryA.operationCount).toBe(1);
    expect(summaryA.documentCount).toBe(1);

    const summaryB = repo.getPartnerPeriodSackSummary({ organizationId: villaId, ownLegalEntityId, businessPartnerId: partnerBId, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(summaryB.sacksDecimal).toBe("25");

    const summaryAAllTime = repo.getPartnerPeriodSackSummary({ organizationId: villaId, ownLegalEntityId, businessPartnerId: partnerAId });
    expect(summaryAAllTime.sacksDecimal).toBe("75");

    db.close();
  });

  it("getCompanyPeriodSackSummary isola sacas por empresa/CNPJ da nota, independente do corretor responsavel", async () => {
    const { repo, db, productId, partnerAId, partnerBId } = await setup();

    const companyX = await repo.createPartnerLegalEntity({
      organizationId: villaId, businessPartnerId: null, legalName: "Empresa X Ltda", tradeName: "Empresa X", cnpj: "11222333000181",
      stateRegistration: null, municipalRegistration: null, email: null, phone: null, addressLine: null, addressNumber: null, addressComplement: null,
      district: null, city: null, state: null, postalCode: null, isPrimary: false, isActive: true, isDraft: false
    });
    const companyY = await repo.createPartnerLegalEntity({
      organizationId: villaId, businessPartnerId: null, legalName: "Empresa Y Ltda", tradeName: "Empresa Y", cnpj: "22333444000181",
      stateRegistration: null, municipalRegistration: null, email: null, phone: null, addressLine: null, addressNumber: null, addressComplement: null,
      district: null, city: null, state: null, postalCode: null, isPrimary: false, isActive: true, isDraft: false
    });

    // Nota da Empresa X, responsavel = corretor A.
    const docX = repo.createFiscalDocument({ ...sampleDocument(partnerAId, "700", "2026-07-15"), partnerLegalEntityId: companyX.id });
    const itemX = repo.addFiscalDocumentItem({ fiscalDocumentId: docX.document.id, productId, description: "Cafe", quantity: "40", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "40" });
    repo.addOperation({ fiscalDocumentId: docX.document.id, fiscalDocumentItemId: itemX.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-15", quantitySacks: "40", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docX.document.id);

    // Outra nota da MESMA empresa X, mas responsavel = corretor B (troca de corretor nao deve afetar a busca por empresa).
    const docX2 = repo.createFiscalDocument({ ...sampleDocument(partnerBId, "701", "2026-07-18"), partnerLegalEntityId: companyX.id });
    const itemX2 = repo.addFiscalDocumentItem({ fiscalDocumentId: docX2.document.id, productId, description: "Cafe", quantity: "10", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "10" });
    repo.addOperation({ fiscalDocumentId: docX2.document.id, fiscalDocumentItemId: itemX2.id, ownLegalEntityId, responsiblePartnerId: partnerBId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-18", quantitySacks: "10", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docX2.document.id);

    // Nota de outra empresa (Y), fora do periodo filtrado.
    const docY = repo.createFiscalDocument({ ...sampleDocument(partnerAId, "702", "2026-07-20"), partnerLegalEntityId: companyY.id });
    const itemY = repo.addFiscalDocumentItem({ fiscalDocumentId: docY.document.id, productId, description: "Cafe", quantity: "99", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: "99" });
    repo.addOperation({ fiscalDocumentId: docY.document.id, fiscalDocumentItemId: itemY.id, ownLegalEntityId, responsiblePartnerId: partnerAId, productId, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-20", quantitySacks: "99", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(docY.document.id);

    const summaryX = repo.getCompanyPeriodSackSummary({ organizationId: villaId, ownLegalEntityId, partnerLegalEntityId: companyX.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(summaryX.sacksDecimal).toBe("50");
    expect(summaryX.operationCount).toBe(2);
    expect(summaryX.documentCount).toBe(2);

    const summaryY = repo.getCompanyPeriodSackSummary({ organizationId: villaId, ownLegalEntityId, partnerLegalEntityId: companyY.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(summaryY.sacksDecimal).toBe("99");

    db.close();
  });
});

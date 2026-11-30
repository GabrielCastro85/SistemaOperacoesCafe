import { existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const graoId = "22222222-2222-4222-8222-222222222222";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";

function setup(): { repo: AppRepository; db: ReturnType<typeof initializeDatabase> } {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-payable-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db, dirs);
  repo.saveInstallationProfile({ installationName: "Villa", appVariant: "villa", defaultOrganizationId: villaId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: false, allowLegalEntitySwitch: true, completedSetup: true });
  return { repo, db };
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("accounts payable", () => {
  it("creates categories, cost centers and financial accounts with scope validation", async () => {
    const { repo, db } = setup();
    const categories = await repo.listExpenseCategories(villaId);
    expect(categories.map((item) => item.name)).toContain("Aluguel");
    const center = repo.createCostCenter({ organizationId: villaId, ownLegalEntityId, locationId: null, parentCostCenterId: null, name: "Escritorio Manhuacu", code: "MANHUACU", description: null, isActive: true });
    expect(center.isActive).toBe(true);
    const account = repo.createFinancialAccount({ organizationId: villaId, ownLegalEntityId, name: "Caixa interno", accountType: "CASH", bankName: null, branch: null, accountIdentifierMasked: null, pixKeyDescription: null, notes: null, isActive: true });
    expect(account.accountType).toBe("CASH");
    db.close();
  });

  it("creates, confirms, allocates and pays an account payable", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const center = repo.createCostCenter({ organizationId: villaId, ownLegalEntityId, locationId: null, parentCostCenterId: null, name: "Administrativo", code: null, description: null, isActive: true });
    const futureDueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const draft = repo.createAccountPayableDraft({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Imobiliaria", payeeTaxIdSnapshot: null, categoryId: category.id, defaultCostCenterId: center.id, defaultLocationId: null, source: "MANUAL", description: "Aluguel", documentType: "BOLETO", documentNumber: "A-1", competenceDate: "2026-08-01", issueDate: null, dueDate: futureDueDate, originalAmountCents: 100000, discountCents: 5000, interestCents: 1000, penaltyCents: 0, otherAdditionsCents: 0, amountStatus: "CONFIRMED", plannedPaymentMethod: "PIX", pixKey: "financeiro@imobiliaria.com.br", notes: null, internalNotes: null });
    expect(draft.payable.finalAmountCents).toBe(96000);
    expect(draft.payable.plannedPaymentMethod).toBe("PIX");
    expect(draft.payable.pixKey).toBe("financeiro@imobiliaria.com.br");
    const edited = repo.updateAccountPayable(draft.payable.id, { organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Imobiliaria", payeeTaxIdSnapshot: null, categoryId: category.id, defaultCostCenterId: center.id, defaultLocationId: null, source: "MANUAL", description: "Aluguel corrigido", documentType: "BOLETO", documentNumber: "A-1", competenceDate: "2026-08-01", issueDate: null, dueDate: futureDueDate, originalAmountCents: 100000, discountCents: 5000, interestCents: 1000, penaltyCents: 0, otherAdditionsCents: 0, amountStatus: "CONFIRMED", plannedPaymentMethod: "BOLETO", pixKey: null, notes: null, internalNotes: null });
    expect(edited.payable.description).toBe("Aluguel corrigido");
    expect(edited.payable.plannedPaymentMethod).toBe("BOLETO");
    expect(edited.payable.pixKey).toBeNull();
    repo.addPayableAllocation({ accountPayableId: draft.payable.id, costCenterId: center.id, locationId: null, allocationAmountCents: 96000, allocationBasisPoints: 10000, description: "Administrativo" });
    const confirmed = repo.confirmAccountPayable(draft.payable.id);
    expect(confirmed.payable.status).toBe("OPEN");
    const payment = repo.createPayablePayment({ organizationId: villaId, ownLegalEntityId, financialAccountId: null, paymentDate: "2026-07-09", amountCents: 40000, paymentMethod: "PIX", transactionReference: null, payeeNameSnapshot: "Imobiliaria", notes: null, attachmentPath: null, attachmentHash: null });
    const partial = repo.allocatePayablePayment({ payablePaymentId: payment.id, accountPayableId: draft.payable.id, amountCents: 40000 });
    expect(partial.payable.status).toBe("PARTIALLY_PAID");
    expect(partial.payable.openAmountCents).toBe(56000);
    db.close();
  });

  it("creates an account payable with a shared supplier from another organization", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const supplier = await repo.createBusinessPartner({ organizationId: graoId, displayName: "Fornecedor Compartilhado", notes: null, roles: ["SUPPLIER"], isActive: true });
    const draft = repo.createAccountPayableDraft({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, supplierLegalEntityId: null, payeeNameSnapshot: supplier.displayName, payeeTaxIdSnapshot: null, categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null, source: "MANUAL", description: "Servico compartilhado", documentType: "BOLETO", documentNumber: "SUP-1", competenceDate: "2026-08-01", issueDate: null, dueDate: "2026-08-10", originalAmountCents: 45000, discountCents: 0, interestCents: 0, penaltyCents: 0, otherAdditionsCents: 0, amountStatus: "CONFIRMED", notes: null, internalNotes: null });
    expect(draft.payable.supplierPartnerId).toBe(supplier.id);
    db.close();
  });

  it("generates recurring payables and exact installments", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const template = repo.createPayableRecurringTemplate({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Energia", categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null, description: "Energia mensal", amountMode: "VARIABLE", fixedAmountCents: null, estimatedAmountCents: 75000, frequency: "MONTHLY", dueDay: 31, generationLeadDays: 7, startDate: "2026-01-01", endDate: null, autoGenerateOnOpen: false, isActive: true });
    const preview = repo.previewPayableRecurringGeneration(template.id, 2);
    expect(preview[1].dueDate).toBe("2026-02-28");
    const generated = repo.generatePayableRecurringPeriod(template.id, 2);
    expect(generated).toHaveLength(2);
    expect(repo.generatePayableRecurringPeriod(template.id, 2)).toHaveLength(2);
    const installment = repo.createPayableInstallmentGroup({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Fornecedor", categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null, description: "Compra parcelada", totalAmountCents: 10000, installmentCount: 3, firstDueDate: "2026-07-31", intervalType: "MONTHLY" });
    expect(installment.payables.map((item) => item.originalAmountCents)).toEqual([3333, 3333, 3334]);
    db.close();
  });

  it("continua parcelamento em andamento com o numero certo e leva o PIX; mensal copia o PIX do mes anterior", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const base = { organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Loteadora", categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null };
    // Carne na 17 de 22: lanca 18 a 22, cada uma de R$ 10.000.
    const lote = repo.createPayableInstallmentGroup({ ...base, description: "LOTE 14", installmentAmountCents: 1_000_000, installmentCount: 22, firstInstallmentNumber: 18, firstDueDate: "2026-12-01", intervalType: "MONTHLY", plannedPaymentMethod: "PIX", pixKey: "27999842417" });
    expect(lote.payables.map((item) => item.description)).toEqual(["LOTE 14 18/22", "LOTE 14 19/22", "LOTE 14 20/22", "LOTE 14 21/22", "LOTE 14 22/22"]);
    expect(lote.payables.map((item) => [item.installmentNumber, item.installmentCount, item.originalAmountCents, item.pixKey, item.dueDate])[4]).toEqual([22, 22, 1_000_000, "27999842417", "2027-04-01"]);
    expect(lote.group.totalAmountCents).toBe(5_000_000);
    expect(() => repo.createPayableInstallmentGroup({ ...base, description: "X", installmentCount: 3, firstInstallmentNumber: 4, installmentAmountCents: 100, firstDueDate: "2026-12-01", intervalType: "MONTHLY" })).toThrow();
    expect(() => repo.createPayableInstallmentGroup({ ...base, description: "X", installmentCount: 3, firstDueDate: "2026-12-01", intervalType: "MONTHLY" })).toThrow();

    const salario = repo.createPayableRecurringTemplate({ ...base, payeeNameSnapshot: "THADEU", description: "SALARIO THADEU", amountMode: "FIXED", fixedAmountCents: 600_000, estimatedAmountCents: null, frequency: "MONTHLY", dueDay: 10, generationLeadDays: 7, startDate: "2026-12-01", endDate: null, autoGenerateOnOpen: true, isActive: true });
    const first = repo.generatePayableRecurringPeriod(salario.id, 2, { plannedPaymentMethod: "PIX", pixKey: "(33) 98457-9588" });
    expect(first.map((item) => [item.plannedPaymentMethod, item.pixKey])).toEqual([["PIX", "(33) 98457-9588"], ["PIX", "(33) 98457-9588"]]);
    // Geracao automatica seguinte (sem informar nada) copia do mes anterior.
    const next = repo.generatePayableRecurringPeriod(salario.id, 3);
    expect(next.at(-1)?.pixKey).toBe("(33) 98457-9588");
    expect(next.at(-1)?.plannedPaymentMethod).toBe("PIX");
    db.close();
  });

  it("copies payable and payment attachments, rejects invalid files and keeps internal copy", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const sourcePdf = join(tempDirs[0], "boleto.pdf");
    const invalid = join(tempDirs[0], "script.exe");
    writeFileSync(sourcePdf, "%PDF-1.4 teste");
    writeFileSync(invalid, "nope");
    const detail = repo.createAccountPayableDraft({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Fornecedor", payeeTaxIdSnapshot: null, categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null, source: "MANUAL", description: "Boleto com anexo", documentType: "BOLETO", documentNumber: "B-1", competenceDate: "2026-08-01", issueDate: null, dueDate: "2026-08-20", originalAmountCents: 12000, discountCents: 0, interestCents: 0, penaltyCents: 0, otherAdditionsCents: 0, amountStatus: "CONFIRMED", notes: null, internalNotes: null });
    const attachment = repo.addPayableAttachment({ sourcePath: sourcePdf, accountPayableId: detail.payable.id, attachmentType: "BILL", description: "Boleto" });
    expect(attachment.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(existsSync(attachment.storedFilePath)).toBe(true);
    unlinkSync(sourcePdf);
    expect(existsSync(attachment.storedFilePath)).toBe(true);
    expect(() => repo.addPayableAttachment({ sourcePath: invalid, accountPayableId: detail.payable.id, attachmentType: "OTHER", description: null })).toThrow(/Formato/);
    repo.confirmAccountPayable(detail.payable.id);
    const payment = repo.createPayablePayment({ organizationId: villaId, ownLegalEntityId, financialAccountId: null, paymentDate: "2026-08-15", amountCents: 12000, paymentMethod: "PIX", transactionReference: null, payeeNameSnapshot: "Fornecedor", notes: null, attachmentPath: null, attachmentHash: null });
    repo.allocatePayablePayment({ payablePaymentId: payment.id, accountPayableId: detail.payable.id, amountCents: 12000 });
    const proof = join(tempDirs[0], "comprovante.png");
    writeFileSync(proof, Buffer.from([137, 80, 78, 71]));
    const paymentAttachment = repo.addPayablePaymentAttachment({ sourcePath: proof, payablePaymentId: payment.id, attachmentType: "RECEIPT", description: "Comprovante" });
    expect(repo.listPayablePaymentAttachments(payment.id)).toHaveLength(1);
    expect(paymentAttachment.attachmentKind).toBe("PAYMENT_PROOF");
    expect(() => repo.removePayableAttachment(attachment.id, null)).toThrow(/motivo/);
    repo.removePayableAttachment(attachment.id, "Documento substituido");
    expect(repo.listPayableAttachments(detail.payable.id)).toHaveLength(0);
    db.close();
  });

  it("generates financial PDF and Excel reports with persisted history", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const detail = repo.createAccountPayableDraft({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: null, supplierLegalEntityId: null, payeeNameSnapshot: "Contabilidade", payeeTaxIdSnapshot: null, categoryId: category.id, defaultCostCenterId: null, defaultLocationId: null, source: "MANUAL", description: "Honorarios contabeis", documentType: null, documentNumber: null, competenceDate: "2026-08-01", issueDate: null, dueDate: "2026-08-25", originalAmountCents: 30000, discountCents: 0, interestCents: 0, penaltyCents: 0, otherAdditionsCents: 0, amountStatus: "CONFIRMED", notes: null, internalNotes: null });
    repo.confirmAccountPayable(detail.payable.id);
    const filters = { organizationId: villaId, ownLegalEntityId, dateStart: "2026-08-01", dateEnd: "2026-08-31", categoryId: null, locationId: null, costCenterId: null, supplierPartnerId: null, status: null };
    const preview = repo.previewFinancialReport(filters);
    expect(preview.recordCount).toBeGreaterThanOrEqual(1);
    const pdf = await repo.generateFinancialReport({ reportType: "ACCOUNTS_PAYABLE", format: "PDF", filters });
    const excel = await repo.generateFinancialReport({ reportType: "ACCOUNTS_PAYABLE", format: "EXCEL", filters });
    expect(existsSync(pdf.storedFilePath)).toBe(true);
    expect(existsSync(excel.storedFilePath)).toBe(true);
    expect(pdf.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(repo.listFinancialReportGenerations({ organizationId: villaId, ownLegalEntityId })).toHaveLength(2);
    db.close();
  });

  it("generates a purchase settlement from a supplier-only partner and keeps the note-by-note record readable afterwards", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const supplier = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Leo do Espirito Santo", notes: null, roles: ["SUPPLIER"], isActive: true });
    await repo.createPurchaseRateRule({ organizationId: villaId, businessPartnerId: supplier.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId: null, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 1, notes: null, isActive: true });

    const doc = repo.createFiscalDocument({
      organizationId: villaId,
      ownLegalEntityId,
      responsiblePartnerId: supplier.id,
      partnerLegalEntityId: null,
      operationType: "PURCHASE",
      accessKey: null,
      documentNumber: "ENT-1",
      series: "1",
      issueDate: "2026-07-16",
      totalAmountCents: 500000,
      hasPendingIssues: false,
      pendingNotes: null,
      notes: null
    });
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: null, description: "Cafe", quantity: "1000", unit: "SACK", unitPriceDecimal: "5.00", totalAmountCents: 500000, sacksQuantity: "1000" });
    const operation = repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: supplier.id, productId: null, operationType: "PURCHASE", operationScope: "EXTERNAL", operationDate: "2026-07-16", quantitySacks: "1000", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    expect(operation.serviceAmountCents).toBe(500000);
    repo.confirmFiscalDocument(doc.document.id);

    const eligible = repo.findEligiblePurchaseOperations({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(eligible.map((item) => item.id)).toEqual([operation.id]);

    const settled = await repo.generatePurchaseSettlement({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, operationIds: [operation.id], categoryId: category.id, dueDate: "2027-09-25", notes: "Acerto semanal" });
    expect(settled.payable.finalAmountCents).toBe(500000);
    expect(settled.payable.source).toBe("IMPORT");
    expect(settled.payable.status).toBe("OPEN");

    const settledOperation = repo.getFiscalDocument(doc.document.id).operations.find((item) => item.id === operation.id);
    expect(settledOperation?.purchaseSettlementStatus).toBe("SETTLED");
    expect(settledOperation?.accountPayableId).toBe(settled.payable.id);

    const noteByNote = repo.listAccountPayableOperations(settled.payable.id);
    expect(noteByNote).toHaveLength(1);
    expect(noteByNote[0].fiscalDocumentNumberSnapshot).toBe("ENT-1");
    expect(noteByNote[0].quantitySacksDecimalSnapshot).toBe("1000");
    expect(noteByNote[0].purchaseAmountCentsSnapshot).toBe(500000);

    expect(repo.listAccountsPayable({ organizationId: villaId }).some((item) => item.id === settled.payable.id && item.source === "IMPORT")).toBe(true);

    // Cancelar um acerto errado precisa devolver as operacoes pra UNSETTLED
    // -- senao elas ficam presas pra sempre presas a um accounts_payable
    // cancelado, sem poder entrar em nenhum acerto novo.
    const cancelled = repo.cancelAccountPayable(settled.payable.id, "Fornecedor errado, refazer acerto");
    expect(cancelled.payable.status).toBe("CANCELLED");
    const releasedOperation = repo.getFiscalDocument(doc.document.id).operations.find((item) => item.id === operation.id);
    expect(releasedOperation?.purchaseSettlementStatus).toBe("UNSETTLED");
    expect(releasedOperation?.accountPayableId).toBeNull();

    const eligibleAgain = repo.findEligiblePurchaseOperations({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" });
    expect(eligibleAgain.map((item) => item.id)).toEqual([operation.id]);

    const resettled = await repo.generatePurchaseSettlement({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, operationIds: [operation.id], categoryId: category.id, dueDate: "2026-09-25", notes: "Acerto refeito" });
    expect(resettled.payable.finalAmountCents).toBe(500000);
    db.close();
  });

  // ENTRADAS SP x Grao & Grao SP: a regra passou de R$ 0,01 para R$ 0,50 e as
  // compras ja importadas continuavam a R$ 0,01.
  it("recalcula as compras em aberto quando a regra de entrada muda, sem mexer nas ja acertadas", async () => {
    const { repo, db } = setup();
    const category = (await repo.listExpenseCategories(villaId))[0];
    const supplier = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Entradas SP", notes: null, roles: ["SUPPLIER"], isActive: true });
    const rule = await repo.createPurchaseRateRule({ organizationId: villaId, businessPartnerId: supplier.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId: null, operationScope: "INTERNAL", rateType: "PER_SACK", rateValueCents: 1, effectiveFrom: "1900-01-01", effectiveTo: null, priority: 1, notes: null, isActive: true });
    const purchase = (number: string) => {
      const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: supplier.id, partnerLegalEntityId: null, operationType: "PURCHASE", accessKey: null, documentNumber: number, series: "1", issueDate: "2026-08-04", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: null, description: "Cafe", quantity: "500", unit: "SACK", unitPriceDecimal: "2.00", totalAmountCents: 100000, sacksQuantity: "500" });
      const operation = repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: supplier.id, productId: null, operationType: "PURCHASE", operationScope: "INTERNAL", operationDate: "2026-08-04", quantitySacks: "500", manualRateValueCents: null, manualOverrideReason: null, notes: null });
      repo.confirmFiscalDocument(doc.document.id);
      return { doc, operation };
    };
    const open = purchase("3666");
    const settled = purchase("3667");
    expect(open.operation.serviceAmountCents).toBe(500);
    await repo.generatePurchaseSettlement({ organizationId: villaId, ownLegalEntityId, supplierPartnerId: supplier.id, operationIds: [settled.operation.id], categoryId: category.id, dueDate: "2026-12-10", notes: null });

    await repo.updatePurchaseRateRule(rule.id, { organizationId: villaId, businessPartnerId: supplier.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId: null, operationScope: "INTERNAL", rateType: "PER_SACK", rateValueCents: 50, effectiveFrom: "1900-01-01", effectiveTo: null, priority: 1, notes: null, isActive: true });

    const openAfter = repo.getFiscalDocument(open.doc.document.id).operations[0];
    expect(openAfter.appliedRateValueCents).toBe(50);
    expect(openAfter.serviceAmountCents).toBe(25000);
    const settledAfter = repo.getFiscalDocument(settled.doc.document.id).operations[0];
    expect(settledAfter.appliedRateValueCents).toBe(1);
    expect(settledAfter.serviceAmountCents).toBe(500);
    db.close();
  });
});

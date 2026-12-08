import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { formatFiscalDocumentReferences } from "../electron/main/services/dealConfirmationFiles";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import type { FiscalDocument } from "../src/shared/types/domain";
import { resolveDealLocation } from "../src/shared/utils/dealLocations";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const graoId = "22222222-2222-4222-8222-222222222222";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
const graoLegalEntityId = "44444444-4444-4444-8444-444444444441";

async function setup() {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-deals-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db, dirs);
  repo.saveInstallationProfile({ installationName: "Villa", appVariant: "multiempresa", defaultOrganizationId: villaId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
  const seller = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Villa Coffee Vendedora", notes: null, roles: ["SELLER"], isActive: true });
  const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Empresa IF Compradora", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
  const graoPartner = await repo.createBusinessPartner({ organizationId: graoId, displayName: "Parceiro Grao", notes: null, roles: ["BUYER"], isActive: true });
  const product = repo.listProducts({ organizationId: villaId })[0];
  return { repo, db, dirs, seller, buyer, graoPartner, product };
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("deal confirmations", () => {
  it("uses complete NF company data without associating it to a client", async () => {
    const { repo, db } = await setup();
    try {
      const standaloneCompany = await repo.createPartnerLegalEntity({
        organizationId: villaId,
        businessPartnerId: null,
        legalName: "GARDINGO TRADE IMPORTACAO E EXPORTACAO LTDA",
        tradeName: "GARDINGO TRADE",
        cnpj: "00681184000100",
        stateRegistration: "4099632320017",
        municipalRegistration: null,
        email: null,
        phone: null,
        addressLine: "FAZENDA SANTA MARIA",
        addressNumber: "03",
        addressComplement: null,
        district: "ZONA RURAL",
        city: "MATIPO",
        state: "MG",
        postalCode: "35367000",
        isPrimary: false,
        isActive: true,
        isDraft: false
      });
      const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-09-28" });

      const buyer = repo.addDealConfirmationParty({
        dealConfirmationId: draft.confirmation.id,
        partyRole: "BUYER",
        businessPartnerId: null,
        partnerLegalEntityId: standaloneCompany.id,
        ownLegalEntityId: null,
        manualName: null,
        representativeName: null,
        sortOrder: 2
      });

      expect(buyer.businessPartnerId).toBeNull();
      expect(buyer.partnerLegalEntityId).toBe(standaloneCompany.id);
      expect(JSON.parse(buyer.snapshotJson)).toMatchObject({
        legalName: "GARDINGO TRADE IMPORTACAO E EXPORTACAO LTDA",
        taxId: "00681184000100",
        stateRegistration: "4099632320017",
        addressLine: "FAZENDA SANTA MARIA",
        addressNumber: "03",
        district: "ZONA RURAL",
        city: "MATIPO",
        state: "MG",
        postalCode: "35367000"
      });

      const replacementDraft = repo.duplicateDealConfirmationAsDraft(draft.confirmation.id);
      const duplicatedBuyer = replacementDraft.parties.find((party) => party.partyRole === "BUYER");
      expect(JSON.parse(duplicatedBuyer?.snapshotJson ?? "{}")).toMatchObject({
        taxId: "00681184000100",
        stateRegistration: "4099632320017",
        addressLine: "FAZENDA SANTA MARIA",
        city: "MATIPO",
        state: "MG"
      });
    } finally { db.close(); }
  });

  it("uses the NF company registered in another organization (note launched there) without linking to it", async () => {
    const { repo, db } = await setup();
    try {
      const base = { businessPartnerId: null, tradeName: "BOM DO GRAOS", stateRegistration: "123", municipalRegistration: null, email: null, phone: null, addressLine: "RUA A", addressNumber: "1", addressComplement: null, district: "CENTRO", city: "VITORIA", state: "ES", postalCode: "29000000", isPrimary: false, isActive: true, isDraft: false };
      const foreign = await repo.createPartnerLegalEntity({ ...base, organizationId: graoId, legalName: "BOM DO GRAOS EXPORTACAO LTDA", cnpj: "11222333000181" });
      const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-12-08" });
      const party = { dealConfirmationId: draft.confirmation.id, businessPartnerId: null, ownLegalEntityId: null, manualName: null, representativeName: null };
      const copied = repo.addDealConfirmationParty({ ...party, partyRole: "BUYER", partnerLegalEntityId: foreign.id, sortOrder: 2 });
      expect(copied.partnerLegalEntityId).toBeNull();
      expect(JSON.parse(copied.snapshotJson)).toMatchObject({ legalName: "BOM DO GRAOS EXPORTACAO LTDA", taxId: "11222333000181", city: "VITORIA", role: "BUYER" });

    } finally { db.close(); }
  });

  it("creates a confirmation from a Villa note classified with a Grao product", async () => {
    const { repo, db, buyer, product } = await setup();
    try {
      const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: buyer.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "1193", series: "1", issueDate: "2026-09-08", totalAmountCents: 109780000, hasPendingIssues: false, pendingNotes: null, notes: null });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe arabica da NF", quantity: "550", unit: "SACK", unitPriceDecimal: "1996", totalAmountCents: 109780000, sacksQuantity: "550" });
      const otherProduct = repo.listProducts({ organizationId: graoId })[0];
      db.prepare("UPDATE fiscal_document_items SET product_id = ? WHERE id = ?").run(otherProduct.id, item.id);
      const result = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({ productId: null, productNameSnapshot: "Cafe arabica da NF", quantitySacksDecimal: "550", totalAmountCents: 109780000 });
      repo.addDealConfirmationParty({ dealConfirmationId: result.confirmation.id, partyRole: "SELLER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 1 });
      repo.addDealConfirmationParty({ dealConfirmationId: result.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
      expect(repo.listDealConfirmations({ organizationId: villaId }).find((item) => item.id === result.confirmation.id)).toMatchObject({
        counterpartyName: "Empresa IF Compradora",
        counterpartyRole: "BUYER"
      });
      expect(repo.getFiscalDocument(doc.document.id).items[0].productId).toBe(otherProduct.id);
      const another = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
      expect(another.confirmation.id).not.toBe(result.confirmation.id);
      expect(another.fiscalDocuments.map((document) => document.id)).toEqual([doc.document.id]);
    } finally { db.close(); }
  });

  it("creates a confirmation without a fiscal document and issues an immutable PDF", async () => {
    const { repo, db, seller, buyer, product } = await setup();
    const template = repo.createDealConfirmationTemplate(templateInput());
    const draft = repo.createDealConfirmationDraft({
      organizationId: villaId,
      ownLegalEntityId,
      templateId: template.id,
      confirmationDate: "2026-07-17",
      negotiationDate: "2026-07-16",
      deliveryLocationSnapshot: "Armazem Sul",
      deliveryStartDate: "2026-07-20",
      deliveryEndDate: "2026-07-30",
      paymentTermsSnapshot: "Pagamento a vista apos descarga",
      qualityTermsSnapshot: "Bebida dura, tipo 6",
      generalTermsSnapshot: "Termos comerciais revisados pela empresa",
      publicNotes: "Negocio demonstrativo",
      internalNotes: null
    });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: "Sr. Vendedor", sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: "Sra. Compradora", sortOrder: 2 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Lote 1", "685", "1000.0000", 0));
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Lote 2", "426", "1000.0000", 1));
    repo.addDealConfirmationClause({ dealConfirmationId: draft.confirmation.id, clauseNumber: "1", title: "Clausula demonstrativa", clauseText: "Texto demonstrativo; revisar juridicamente antes de uso real.", sortOrder: 0, isVisible: true });
    repo.addDealPaymentTerm({ dealConfirmationId: draft.confirmation.id, sortOrder: 0, description: "100% apos descarga", percentageBasisPoints: 10000, amountCents: 111100000, dueDate: null, daysAfterEvent: 0, eventReference: "DESCARGA" });
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", name: "Sr. Vendedor", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 1, signatureStatus: "PENDING", signedAt: null, notes: null });
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", name: "Sra. Compradora", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 2, signatureStatus: "PENDING", signedAt: null, notes: null });
    expect(repo.calculateDealTotals(draft.confirmation.id)).toEqual({ totalQuantitySacksDecimal: "1111", totalCommercialAmountCents: 111100000 });
    const preview = await repo.generateDealConfirmationPreview(draft.confirmation.id, { publicNotes: "Observacao digitada imediatamente antes da previa" });
    expect(preview.fiscalDocuments).toHaveLength(0);
    expect(preview.confirmation.publicNotes).toBe("Observacao digitada imediatamente antes da previa");
    expect(preview.documents[0].documentType).toBe("GENERATED_DRAFT");
    expect(preview.confirmation.confirmationNumber).toBe("VCMG 0001");
    const issued = await repo.issueDealConfirmation(draft.confirmation.id);
    expect(issued.confirmation.confirmationNumber).toBe("VCMG 0001");
    expect(issued.confirmation.status).toBe("ISSUED");
    const official = issued.documents.find((doc) => doc.documentType === "ISSUED_ORIGINAL");
    expect(official?.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(official?.storedFilePath && existsSync(official.storedFilePath)).toBe(true);
    expect(() => repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Bloqueado", "1", "1", 3))).toThrow(/nao pode ser editado/);
    db.close();
  });

  it("local de coleta e de descarga: 'O mesmo do vendedor/comprador' sem escolha ou quando e a mesma empresa", async () => {
    const { repo, db, seller, buyer, product } = await setup();
    const template = repo.createDealConfirmationTemplate(templateInput());
    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, templateId: template.id, confirmationDate: "2026-07-17", negotiationDate: "2026-07-16", deliveryLocationSnapshot: null, deliveryStartDate: null, deliveryEndDate: null, paymentTermsSnapshot: null, qualityTermsSnapshot: null, generalTermsSnapshot: null, publicNotes: null, internalNotes: null });
    const id = draft.confirmation.id;
    repo.addDealConfirmationParty({ dealConfirmationId: id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    // Descarga igual ao comprador (como a tela cria) e coleta sem escolha.
    repo.addDealConfirmationParty({ dealConfirmationId: id, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 3 });
    repo.addDealConfirmationItem(itemInput(id, product.id, "Lote 1", "10", "1000.0000", 0));
    let detail = repo.getDealConfirmation(id);
    expect(resolveDealLocation(detail.parties, "DELIVERY_RECIPIENT")).toEqual({ party: null, sameAsText: "O mesmo do comprador" });
    expect(resolveDealLocation(detail.parties, "PICKUP_LOCATION")).toEqual({ party: null, sameAsText: "O mesmo do vendedor" });
    // Coleta em outro lugar: o banco aceita o papel novo e o PDF mostra o local.
    repo.addDealConfirmationParty({ dealConfirmationId: id, partyRole: "PICKUP_LOCATION", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: "Armazem de Coleta", representativeName: null, sortOrder: 4 });
    detail = repo.getDealConfirmation(id);
    expect(resolveDealLocation(detail.parties, "PICKUP_LOCATION").party?.manualName).toBe("Armazem de Coleta");
    const preview = await repo.generateDealConfirmationPreview(id);
    expect(preview.documents[0].documentType).toBe("GENERATED_DRAFT");
    db.close();
  });

  it("rascunho novo vem com os dados manuais em branco (sem os textos do modelo)", async () => {
    const { repo, db } = await setup();
    const template = repo.createDealConfirmationTemplate(templateInput());
    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, templateId: template.id, confirmationDate: "2026-07-17" });
    expect(draft.confirmation).toMatchObject({ deliveryLocationSnapshot: null, paymentTermsSnapshot: null, qualityTermsSnapshot: null, generalTermsSnapshot: null });
    db.close();
  });

  it("imports signed PDF externally, preserves original and does not claim crypto validation", async () => {
    const { repo, db, dirs, seller, buyer, product } = await setup();
    const issued = await issueMinimal(repo, seller.id, buyer.id, product.id);
    repo.markDealConfirmationSentForSignature(issued.confirmation.id);
    const signedPath = join(dirs.userData, "assinado.pdf");
    writeFileSync(signedPath, "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer <<>>\n%%EOF");
    const signed = repo.importSignedDealConfirmationDocument(issued.confirmation.id, { sourcePath: signedPath, notes: "Assinado fora do sistema" });
    expect(signed.confirmation.status).toBe("SIGNED");
    expect(signed.documents.filter((doc) => doc.documentType === "ISSUED_ORIGINAL")).toHaveLength(1);
    const signedVersion = signed.documents.find((doc) => doc.documentType === "SIGNED_EXTERNAL");
    expect(signedVersion?.fileHash).toMatch(/^[a-f0-9]{64}$/);
    expect(repo.validateSignedDealPdf(signedVersion?.id as string)).toMatchObject({ validPdfStored: true, cryptographicSignatureValidated: false });
    expect(() => repo.importSignedDealConfirmationDocument(issued.confirmation.id, { sourcePath: signedPath, notes: null })).toThrow(/ja esta registrado/);
    db.close();
  });

  it("deletes an unnumbered draft with linked data and stored documents", async () => {
    // Um rascunho ainda sem numero (nenhuma previa/emissao gerada) continua
    // podendo ser excluido de verdade -- so' confirmacoes numeradas (ver
    // proximo teste) sao protegidas.
    const { repo, db, seller, buyer, product } = await setup();
    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-07-17", paymentTermsSnapshot: "A vista", deliveryLocationSnapshot: "Armazem", qualityTermsSnapshot: "Padrao", generalTermsSnapshot: "Revisado" });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Cafe", "1.111", "1000.1234", 0));
    expect(draft.confirmation.confirmationNumber).toBeNull();

    expect(repo.deleteDealConfirmation(draft.confirmation.id)).toBe(true);

    expect(repo.listDealConfirmations({ organizationId: villaId }).some((item) => item.id === draft.confirmation.id)).toBe(false);
    expect(() => repo.getDealConfirmation(draft.confirmation.id)).toThrow(/nao encontrado/);
    db.close();
  });

  it("blocks deletion of a numbered/issued confirmation and never reuses its number", async () => {
    // Req do usuario: "nenhuma confirmacao emitida seja apagada ou renumerada".
    // deleteDealConfirmation agora recusa qualquer confirmacao numerada ou
    // fora de rascunho -- o unico jeito de encerrar e' cancelar (preserva
    // historico e numero).
    const { repo, db, seller, buyer, product } = await setup();
    const first = await issueMinimal(repo, seller.id, buyer.id, product.id);
    const second = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(first.confirmation.confirmationNumber).toBe("VCMG 0001");
    expect(second.confirmation.confirmationNumber).toBe("VCMG 0002");

    expect(() => repo.deleteDealConfirmation(second.confirmation.id)).toThrow(/numerado ou fora de rascunho/i);
    // O numero e o registro continuam intactos depois da tentativa bloqueada.
    expect(repo.getDealConfirmation(second.confirmation.id).confirmation.confirmationNumber).toBe("VCMG 0002");

    const third = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(third.confirmation.confirmationNumber).toBe("VCMG 0003");
    expect(repo.listDealConfirmations({ organizationId: villaId }).map((item) => item.confirmationNumber).sort()).toEqual(["VCMG 0001", "VCMG 0002", "VCMG 0003"]);
    db.close();
  });

  it("never reuses numbers below a manually set floor, nor an issued number even if deletion is attempted", async () => {
    const { repo, db, seller, buyer, product } = await setup();
    const first = await issueMinimal(repo, seller.id, buyer.id, product.id);
    const prefix = first.confirmation.confirmationNumber?.replace(/\d+$/, "") ?? "";
    expect(first.confirmation.confirmationNumber).toBe(`${prefix}0001`);

    const status = await repo.setDealConfirmationSequenceFloor(ownLegalEntityId, 20);
    expect(status.currentNumber).toBe(20);
    expect(status.nextNumber).toBe(`${prefix}0021`);

    // Setting a lower floor afterwards must be a no-op (never decreases).
    const noop = await repo.setDealConfirmationSequenceFloor(ownLegalEntityId, 5);
    expect(noop.currentNumber).toBe(20);

    const afterFloor = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(afterFloor.confirmation.confirmationNumber).toBe(`${prefix}0021`);

    const next = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(next.confirmation.confirmationNumber).toBe(`${prefix}0022`);

    // Uma confirmacao emitida nunca pode ser apagada nem tem seu numero
    // reaproveitado -- mesma regra do teste "blocks deletion..." acima,
    // valendo tambem pra numeros acima do piso.
    expect(() => repo.deleteDealConfirmation(next.confirmation.id)).toThrow(/numerado ou fora de rascunho/i);
    const another = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(another.confirmation.confirmationNumber).toBe(`${prefix}0023`);

    // The number below the floor stays orphaned forever -- never reused.
    expect(repo.listDealConfirmations({ organizationId: villaId }).map((item) => item.confirmationNumber).sort()).toEqual([`${prefix}0001`, `${prefix}0021`, `${prefix}0022`, `${prefix}0023`]);
    db.close();
  });

  it("applies a floor to every own legal entity at once", async () => {
    const { repo, db } = await setup();
    const before = repo.listDealConfirmationSequenceStatus().find((item) => item.ownLegalEntityId === ownLegalEntityId);
    const results = await repo.setDealConfirmationSequenceFloorForAllEntities(20);
    expect(results.some((item) => item.ownLegalEntityId === ownLegalEntityId && item.nextNumber === `${before?.prefix}0021`)).toBe(true);
    expect(results.some((item) => item.ownLegalEntityId === graoLegalEntityId)).toBe(true);
    const status = repo.listDealConfirmationSequenceStatus();
    expect(status.find((item) => item.ownLegalEntityId === ownLegalEntityId)?.currentNumber).toBe(20);
    db.close();
  });

  it("creates from operation and fiscal document without changing billing status", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "DIAMANTE CAFE", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    await repo.createServiceRateRule({ organizationId: villaId, businessPartnerId: buyer.id, ownLegalEntityId: null, productId: product.id, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-07-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
    const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: buyer.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "NF-900", series: "1", issueDate: "2026-07-17", totalAmountCents: 500000, hasPendingIssues: false, pendingNotes: null, notes: null });
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "5", unit: "SACK", unitPriceDecimal: "1000.1234", totalAmountCents: 500062, sacksQuantity: "5" });
    const operation = repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: buyer.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-17", quantitySacks: "5", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(doc.document.id);
    const fromOperation = repo.createDealConfirmationFromOperations({ organizationId: villaId, ownLegalEntityId, operationIds: [operation.id], fiscalDocumentIds: [] });
    const fromDocument = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(fromOperation.operations).toHaveLength(1);
    expect(fromDocument.fiscalDocuments).toHaveLength(1);
    expect(repo.getFiscalDocument(doc.document.id).operations[0].billingStatus).toBe("UNBILLED");
    db.close();
  });

  it("allows the same fiscal document in different active confirmations", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Reaproveitamento Cafe", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: buyer.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "NF-950", series: "1", issueDate: "2026-07-17", totalAmountCents: 500000, hasPendingIssues: false, pendingNotes: null, notes: null });
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "5", unit: "SACK", unitPriceDecimal: "1000", totalAmountCents: 500000, sacksQuantity: "5" });
    repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: buyer.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-17", quantitySacks: "5", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(doc.document.id);

    const first = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(first.items).toHaveLength(1);
    // O mesmo documento pode representar etapas/fechamentos comerciais
    // independentes, e cada selecao deve criar seu proprio rascunho.
    const second = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(second.confirmation.id).not.toBe(first.confirmation.id);
    expect(second.items).toHaveLength(1);
    expect(first.fiscalDocuments.map((document) => document.id)).toEqual([doc.document.id]);
    expect(second.fiscalDocuments.map((document) => document.id)).toEqual([doc.document.id]);
    expect(repo.listDealConfirmations({ organizationId: villaId })).toHaveLength(2);
    db.close();
  });

  it("releases the fiscal document for a new confirmation once the previous one is cancelled", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Liberacao Cafe", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: buyer.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "NF-951", series: "1", issueDate: "2026-07-17", totalAmountCents: 500000, hasPendingIssues: false, pendingNotes: null, notes: null });
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "5", unit: "SACK", unitPriceDecimal: "1000", totalAmountCents: 500000, sacksQuantity: "5" });
    repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: buyer.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-17", quantitySacks: "5", manualRateValueCents: null, manualOverrideReason: null, notes: null });
    repo.confirmFiscalDocument(doc.document.id);

    const first = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    repo.cancelDealConfirmation(first.confirmation.id, "Desistencia");

    const second = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(second.confirmation.id).not.toBe(first.confirmation.id);
    expect(second.fiscalDocuments.map((document) => document.id)).toEqual([doc.document.id]);
    db.close();
  });

  it("allows changing the billing client without altering linked confirmations, while keeping the delete lock", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Cliente Original", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    const newBuyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Cliente Novo", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    await repo.createServiceRateRule({ organizationId: villaId, businessPartnerId: newBuyer.id, ownLegalEntityId: null, productId: product.id, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-07-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
    const createDocument = (documentNumber: string) => {
      const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: buyer.id, partnerLegalEntityId: null, accessKey: null, documentNumber, series: "1", issueDate: "2026-07-17", totalAmountCents: 500000, hasPendingIssues: false, pendingNotes: null, notes: null });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "5", unit: "SACK", unitPriceDecimal: "1000", totalAmountCents: 500000, sacksQuantity: "5" });
      const operation = repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: buyer.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-07-17", quantitySacks: "5", manualRateValueCents: null, manualOverrideReason: null, notes: null });
      repo.confirmFiscalDocument(doc.document.id);
      return { doc, operation };
    };
    const reassign = (id: string, responsiblePartnerId: string) => repo.updateFiscalDocument(id, { ...repo.getFiscalDocument(id).document, responsiblePartnerId, operationType: "SALE" });

    const edited = createDocument("NF-960");
    const first = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [edited.operation.id], fiscalDocumentIds: [edited.doc.document.id] });
    const second = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [edited.operation.id], fiscalDocumentIds: [edited.doc.document.id] });
    const reassigned = reassign(edited.doc.document.id, newBuyer.id);
    expect(reassigned.document.responsiblePartnerId).toBe(newBuyer.id);
    expect(reassigned.document.status).toBe("CONFIRMED");
    expect(repo.getDealConfirmation(first.confirmation.id).parties).toEqual(first.parties);
    expect(repo.getDealConfirmation(second.confirmation.id).parties).toEqual(second.parties);
    expect(reassigned.operations.map((operation) => operation.responsiblePartnerId)).toEqual([newBuyer.id]);
    expect(reassigned.operations.map((operation) => operation.status)).toEqual(["CONFIRMED"]);
    expect(repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: buyer.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" })).toHaveLength(0);
    expect(repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: newBuyer.id, periodStart: "2026-07-01", periodEnd: "2026-07-31" }).map((operation) => operation.id)).toEqual([edited.operation.id]);
    expect(() => repo.deleteFiscalDocument(edited.doc.document.id)).toThrow(/fechamento ativo/);
    repo.cancelDealConfirmation(first.confirmation.id, "Desistencia");
    expect(() => repo.deleteFiscalDocument(edited.doc.document.id)).toThrow(/fechamento ativo/);
    repo.cancelDealConfirmation(second.confirmation.id, "Desistencia");
    expect(repo.getDealConfirmation(first.confirmation.id).fiscalDocuments.map((document) => document.id)).toEqual([edited.doc.document.id]);

    const removed = createDocument("NF-961");
    const cancelled = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [removed.operation.id], fiscalDocumentIds: [removed.doc.document.id] });
    repo.cancelDealConfirmation(cancelled.confirmation.id, "Desistencia");
    repo.deleteFiscalDocument(removed.doc.document.id);
    const afterDelete = repo.getDealConfirmation(cancelled.confirmation.id);
    expect(afterDelete.confirmation.status).toBe("CANCELLED");
    expect(afterDelete.fiscalDocuments).toEqual([]);
    expect(afterDelete.operations).toEqual([]);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    db.close();
  });

  it("recomputes the aggregate signature status after a signer is removed", async () => {
    const { repo, db, seller, buyer, product } = await setup();
    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-07-17", paymentTermsSnapshot: "A vista", deliveryLocationSnapshot: "Armazem", qualityTermsSnapshot: "Padrao", generalTermsSnapshot: "Revisado" });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Cafe", "100", "1000", 0));
    const signedSigner = repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", name: "Vendedor", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 1, signatureStatus: "SIGNED_EXTERNALLY", signedAt: "2026-07-18T00:00:00.000Z", notes: null });
    const pendingSigner = repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", name: "Comprador", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 2, signatureStatus: "PENDING", signedAt: null, notes: null });
    // Um signatario ja assinado + um pendente: o agregado fica PARTIALLY_SIGNED.
    expect(repo.getDealConfirmation(draft.confirmation.id).confirmation.signatureStatus).toBe("PARTIALLY_SIGNED");

    // O signatario pendente era so um representante interino que acabou nao sendo necessario; o
    // vendedor remove esse signatario em vez de esperar ele assinar. Antes da correcao, removeDealSigner
    // nao recalculava o status agregado e a confirmacao ficava presa em PARTIALLY_SIGNED para sempre.
    repo.removeDealSigner(pendingSigner.id);
    expect(repo.getDealConfirmation(draft.confirmation.id).confirmation.signatureStatus).toBe("SIGNED");
    expect(repo.getDealConfirmation(draft.confirmation.id).signers.map((item) => item.id)).toEqual([signedSigner.id]);
    db.close();
  });

  it("creates confirmation using the own legal entity from the selected fiscal document", async () => {
    const { repo, db, buyer, product } = await setup();
    const otherVillaLegalEntity = repo.listLegalEntities({ organizationId: villaId }).find((entity) => entity.id !== ownLegalEntityId);
    expect(otherVillaLegalEntity).toBeDefined();
    const doc = repo.createFiscalDocument({
      organizationId: villaId,
      ownLegalEntityId: otherVillaLegalEntity?.id as string,
      responsiblePartnerId: buyer.id,
      partnerLegalEntityId: null,
      accessKey: null,
      documentNumber: "NF-901",
      series: "1",
      issueDate: "2026-07-17",
      totalAmountCents: 53010000,
      hasPendingIssues: false,
      pendingNotes: null,
      notes: null
    });
    const item = repo.addFiscalDocumentItem({
      fiscalDocumentId: doc.document.id,
      productId: product.id,
      description: "Cafe em graos",
      quantity: "310",
      unit: "SACK",
      unitPriceDecimal: "1710",
      totalAmountCents: 53010000,
      sacksQuantity: "310"
    });
    repo.addOperation({
      fiscalDocumentId: doc.document.id,
      fiscalDocumentItemId: item.id,
      ownLegalEntityId: otherVillaLegalEntity?.id as string,
      responsiblePartnerId: buyer.id,
      productId: product.id,
      operationType: "SALE",
      operationScope: "EXTERNAL",
      operationDate: "2026-07-17",
      quantitySacks: "310",
      manualRateValueCents: null,
      manualOverrideReason: null,
      notes: null
    });
    repo.confirmFiscalDocument(doc.document.id);
    const confirmation = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(confirmation.confirmation.ownLegalEntityId).toBe(otherVillaLegalEntity?.id);
    expect(confirmation.fiscalDocuments[0].id).toBe(doc.document.id);
    db.close();
  });

  it("creates confirmation from a fiscal document linked to a shared client from another organization", async () => {
    const { repo, db, seller, product } = await setup();
    const sharedBuyer = await repo.createBusinessPartner({ organizationId: graoId, displayName: "Cliente Compartilhado Grao", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    const doc = repo.createFiscalDocument({
      organizationId: villaId,
      ownLegalEntityId,
      responsiblePartnerId: sharedBuyer.id,
      partnerLegalEntityId: null,
      accessKey: null,
      documentNumber: "NF-SHARED-1",
      series: "1",
      issueDate: "2026-07-18",
      totalAmountCents: 100000,
      hasPendingIssues: false,
      pendingNotes: null,
      notes: null
    });
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "10", unit: "SACK", unitPriceDecimal: "1000", totalAmountCents: 100000, sacksQuantity: "10" });
    repo.addOperation({
      fiscalDocumentId: doc.document.id,
      fiscalDocumentItemId: item.id,
      ownLegalEntityId,
      responsiblePartnerId: sharedBuyer.id,
      productId: product.id,
      operationType: "SALE",
      operationScope: "EXTERNAL",
      operationDate: "2026-07-18",
      quantitySacks: "10",
      manualRateValueCents: null,
      manualOverrideReason: null,
      notes: null
    });
    repo.confirmFiscalDocument(doc.document.id);
    const confirmation = repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    repo.addDealConfirmationParty({ dealConfirmationId: confirmation.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    const withBuyer = repo.addDealConfirmationParty({ dealConfirmationId: confirmation.confirmation.id, partyRole: "BUYER", businessPartnerId: sharedBuyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    expect(withBuyer.businessPartnerId).toBe(sharedBuyer.id);
    repo.updateDealConfirmationDraft(confirmation.confirmation.id, { deliveryLocationSnapshot: "Armazem", paymentTermsSnapshot: "A vista", generalTermsSnapshot: "Padrao" });
    repo.addDealConfirmationClause({ dealConfirmationId: confirmation.confirmation.id, clauseNumber: "1", title: "Conferencia", clauseText: "Clausula revisada.", sortOrder: 0, isVisible: true });
    const preview = await repo.generateDealConfirmationPreview(confirmation.confirmation.id);
    // Data retroativa escolhida na tela: vale na emissao (emissao e negociacao).
    const issued = await repo.issueDealConfirmation(confirmation.confirmation.id, { confirmationDate: "2026-01-08", negotiationDate: "2026-01-08" });
    expect(issued.confirmation.confirmationNumber).toBe(preview.confirmation.confirmationNumber);
    expect(issued.confirmation).toMatchObject({ confirmationDate: "2026-01-08", negotiationDate: "2026-01-08" });
    db.close();
  });

  it("blocks another organization, duplicated links and handles cancel/replace/report/dashboard", async () => {
    const { repo, db, seller, buyer, graoPartner, product } = await setup();
    const issued = await issueMinimal(repo, seller.id, buyer.id, product.id);
    expect(() => repo.addDealConfirmationParty({ dealConfirmationId: issued.confirmation.id, partyRole: "OTHER", businessPartnerId: graoPartner.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 5 })).toThrow(/editado|outra organizacao/);
    // Substituicao so' e' permitida a partir de uma confirmacao emitida (ISSUED/
    // SENT_FOR_SIGNATURE/SIGNED) -- preserva o numero original ligado ao
    // historico em vez de criar uma substituicao a partir de algo ja encerrado.
    const replacement = repo.replaceDealConfirmation(issued.confirmation.id, "Nova negociacao");
    expect(replacement.confirmation.status).toBe("DRAFT");
    expect(repo.getDealConfirmation(issued.confirmation.id).confirmation.status).toBe("REPLACED");

    const anotherIssued = await issueMinimal(repo, seller.id, buyer.id, product.id);
    const cancelled = repo.cancelDealConfirmation(anotherIssued.confirmation.id, "Desistencia formal");
    expect(cancelled.confirmation.status).toBe("CANCELLED");
    expect(() => repo.replaceDealConfirmation(cancelled.confirmation.id, "Tentativa invalida")).toThrow(/emitido ou em processo de assinatura/i);
    const summary = repo.getDealConfirmationSummary({ organizationId: villaId, ownLegalEntityId: null, dateStart: null, dateEnd: null, sellerPartnerId: null, buyerPartnerId: null, productId: null, status: null, signatureStatus: null });
    expect(summary.confirmations).toBeGreaterThanOrEqual(2);
    const report = await repo.generateConfirmationReport({ reportType: "CONFIRMATIONS_PERIOD", format: "EXCEL", filters: { organizationId: villaId, ownLegalEntityId: null, dateStart: null, dateEnd: null, sellerPartnerId: null, buyerPartnerId: null, productId: null, status: null, signatureStatus: null } });
    expect(existsSync(report.storedFilePath)).toBe(true);
    expect(() => repo.reserveDealConfirmationNumber(graoId, graoLegalEntityId)).not.toThrow();
    db.close();
  });

  it("persists brokerage percentage, bank/PIX data and a delivery-recipient party through create, update and PDF generation", async () => {
    const { repo, db, seller, buyer, product } = await setup();
    const draft = repo.createDealConfirmationDraft({
      organizationId: villaId,
      ownLegalEntityId,
      confirmationDate: "2026-07-17",
      paymentTermsSnapshot: "A prazo",
      brokeragePercentageBasisPoints: 250,
      bankName: "Santander",
      bankCode: "033",
      bankAgency: "3318",
      bankAccount: "13.0021347",
      pixKey: "44.963.370/0005-23"
    });
    expect(draft.confirmation.brokeragePercentageBasisPoints).toBe(250);
    expect(draft.confirmation.bankName).toBe("Santander");
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 3 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Lote unico", "350", "1997", 0));

    const updated = repo.updateDealConfirmationDraft(draft.confirmation.id, { bankAgency: "9999", pixKey: "chave-nova@pix.com" });
    expect(updated.confirmation.bankAgency).toBe("9999");
    expect(updated.confirmation.pixKey).toBe("chave-nova@pix.com");
    expect(updated.confirmation.bankName).toBe("Santander");
    expect(updated.parties.filter((party) => party.partyRole === "DELIVERY_RECIPIENT")).toHaveLength(1);

    const preview = await repo.generateDealConfirmationPreview(draft.confirmation.id);
    const version = preview.documents.find((doc) => doc.documentType === "GENERATED_DRAFT");
    expect(version?.storedFilePath && existsSync(version.storedFilePath)).toBe(true);
    expect(version?.storedFilePath ? statSync(version.storedFilePath).size : 0).toBeGreaterThan(500);
    db.close();
  });

  it("keeps the compact confirmation PDF in one A4 page with long names, six items and the larger signature boxes", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({
      organizationId: villaId,
      displayName: "COOPERATIVA REGIONAL DOS PRODUTORES EXPORTADORES DE CAFE ESPECIAL DO SUL DE MINAS E MATAS DE MINAS",
      notes: null,
      roles: ["BUYER", "CLIENT"],
      isActive: true
    });
    const draft = repo.createDealConfirmationDraft({
      organizationId: villaId,
      ownLegalEntityId,
      confirmationDate: "2026-07-17",
      negotiationDate: "2026-07-16",
      paymentTermsSnapshot: "Pagamento a prazo na descarga com conferencia fiscal e liberacao financeira apos validacao comercial.",
      deliveryLocationSnapshot: "Local rural com acesso pela Rodovia MG 455, km 40, zona rural, Andradadas - MG",
      generalTermsSnapshot: "Fechamento sujeito a conferencia de qualidade e quantidade no recebimento.",
      bankName: "Santander",
      bankCode: "033",
      bankAgency: "3318",
      bankAccount: "13.0021347-9 / operacao cafe safra 2026",
      pixKey: "chave-pix-comercial-muito-longa-44.963.370/0005-23@sistema-operacoes-cafe.local"
    });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: "ARMAZEM RURAL SERRA ALTA - RODOVIA MG 455 KM 40 ZONA RURAL ANDRADAS MINAS GERAIS", representativeName: null, sortOrder: 3 });
    ["Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo A", "Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo B", "Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo C", "Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo D", "Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo E", "Cafe arabica bebida dura tipo 6/7 safra 2026 lote longo F"].forEach((label, index) => {
      repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, label, index === 0 ? "310" : "267", index === 0 ? "1710.00" : "1000.0000", index));
    });
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", name: "Villa Coffee Minas Gerais", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 1, signatureStatus: "PENDING", signedAt: null, notes: null });
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", name: "Cooperativa Regional dos Produtores Exportadores de Cafe Especial", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 2, signatureStatus: "PENDING", signedAt: null, notes: null });
    const preview = await repo.generateDealConfirmationPreview(draft.confirmation.id);
    const version = preview.documents.find((doc) => doc.documentType === "GENERATED_DRAFT");
    expect(version?.storedFilePath).toBeTruthy();
    const bytes = version?.storedFilePath ? readFileSync(version.storedFilePath) : Buffer.from([]);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89, 1);
    db.close();
  });

  it("falls back to the paginated PDF layout (instead of rejecting) with more than six items", async () => {
    // O modelo compacto de uma pagina cobre ate 6 itens (ver
    // dealConfirmationFiles.ts); acima disso a geracao nao falha, ela usa o
    // modelo paginado como protecao. Nao ha limite que rejeite a previa.
    const { repo, db, buyer, product } = await setup();
    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-07-17", paymentTermsSnapshot: "A vista" });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    for (let index = 0; index < 7; index += 1) {
      repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, `Cafe ${index + 1}`, "10", "1000", index));
    }
    const preview = await repo.generateDealConfirmationPreview(draft.confirmation.id);
    const version = preview.documents.find((doc) => doc.documentType === "GENERATED_DRAFT");
    expect(version?.storedFilePath && existsSync(version.storedFilePath)).toBe(true);
    db.close();
  });

  it("names issued PDF with seller, buyer and confirmation sequence", async () => {
    const { repo, db, product } = await setup();
    const buyer = await repo.createBusinessPartner({ organizationId: villaId, displayName: "DIAMANTE CAFE", notes: null, roles: ["BUYER", "CLIENT"], isActive: true });
    const draft = repo.createDealConfirmationDraft({
      organizationId: villaId,
      ownLegalEntityId,
      confirmationDate: "2026-07-17",
      paymentTermsSnapshot: "A vista"
    });
    expect(draft.confirmation.bankName).toBe("Santander");
    expect(draft.confirmation.pixKey).toBe("44.963.370/0005-23");
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyer.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Cafe", "15", "1000", 0));
    const issued = await repo.issueDealConfirmation(draft.confirmation.id);
    const document = issued.documents.find((item) => item.documentType === "ISSUED_ORIGINAL");
    expect(document?.originalFileName).toMatch(/^VILLA MG X DIAMANTE VCMG 0001\.pdf$/);
    expect(document?.storedFilePath ? basename(document.storedFilePath) : "").toBe(document?.originalFileName);
    db.close();
  });

  it("creates a manual purchase with the supplier as seller and the own company as buyer", async () => {
    const { repo, db, product } = await setup();
    const supplier = await repo.createPartnerLegalEntity({
      organizationId: villaId,
      businessPartnerId: null,
      legalName: "FAZENDA FORNECEDORA LTDA",
      tradeName: "FAZENDA FORNECEDORA",
      cnpj: "00681184000100",
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: "Rodovia do Cafe",
      addressNumber: "100",
      addressComplement: null,
      district: "Zona Rural",
      city: "Varginha",
      state: "MG",
      postalCode: "37000000",
      isPrimary: false,
      isActive: true,
      isDraft: false
    });
    const draft = repo.createDealConfirmationDraft({
      organizationId: villaId,
      ownLegalEntityId,
      confirmationDate: "2026-10-06",
      paymentTermsSnapshot: "A combinar",
      deliveryLocationSnapshot: "Villa Coffee Minas Gerais"
    });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: null, partnerLegalEntityId: supplier.id, ownLegalEntityId: null, manualName: "FAZENDA FORNECEDORA LTDA", representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "DELIVERY_RECIPIENT", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 3 });
    repo.addDealConfirmationItem(itemInput(draft.confirmation.id, product.id, "Cafe", "320", "1850", 0));
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", name: "FAZENDA FORNECEDORA LTDA", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 1, signatureStatus: "PENDING", signedAt: null, notes: null });
    repo.addDealSigner({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", name: "VILLA COFFEE COMERCIO E EXP. LTDA", documentNumber: null, positionTitle: null, email: null, phone: null, signatureOrder: 2, signatureStatus: "PENDING", signedAt: null, notes: null });

    await repo.setDealConfirmationSequenceFloor(ownLegalEntityId, 90);
    const issued = await repo.issueDealConfirmation(draft.confirmation.id);
    expect(issued.fiscalDocuments).toHaveLength(0);
    expect(issued.parties.find((party) => party.partyRole === "SELLER")?.partnerLegalEntityId).toBe(supplier.id);
    expect(issued.parties.find((party) => party.partyRole === "BUYER")?.ownLegalEntityId).toBe(ownLegalEntityId);
    expect(issued.signers.map((signer) => [signer.partyRole, signer.name])).toEqual([
      ["SELLER", "FAZENDA FORNECEDORA LTDA"],
      ["BUYER", "VILLA COFFEE COMERCIO E EXP. LTDA"]
    ]);
    expect(issued.confirmation.confirmationNumber).toBe("VCMG 0091");
    expect(repo.listDealConfirmations({ organizationId: villaId }).find((item) => item.id === draft.confirmation.id)).toMatchObject({
      counterpartyName: "FAZENDA FORNECEDORA LTDA",
      counterpartyRole: "SELLER"
    });
    expect(issued.documents.find((item) => item.documentType === "ISSUED_ORIGINAL")?.originalFileName).toMatch(/^FORNECEDORA X VILLA VCMG 0091\.pdf$/);
    db.close();
  });

  it("mensagem clara (nao mais 'sem previa gerada' silencioso) quando o documento nao existe mais localmente", async () => {
    // Aplicativo single-PC: sem nenhum armazenamento compartilhado, um arquivo
    // apagado do disco (ou uma linha vinda de um banco restaurado de outro PC)
    // e' irrecuperavel -- a mensagem precisa orientar a gerar uma nova previa.
    const { repo, db, seller, buyer, product } = await setup();
    const issued = await issueMinimal(repo, seller.id, buyer.id, product.id);
    const document = issued.documents.find((item) => item.documentType === "ISSUED_ORIGINAL");
    rmSync(document!.storedFilePath, { force: true });
    await expect(repo.ensureDealDocumentLocalPath(document!.id)).rejects.toThrow(/nao esta mais disponivel neste computador/);
    db.close();
  });

  it("formats the linked fiscal document numbers so the PDF references which notes are being settled", () => {
    expect(formatFiscalDocumentReferences([])).toBe("Manual");
    expect(formatFiscalDocumentReferences([fiscalDocument({ documentNumber: "375", series: "1" })])).toBe("375/1");
    expect(formatFiscalDocumentReferences([fiscalDocument({ documentNumber: "375", series: "1" }), fiscalDocument({ documentNumber: "402", series: "1" })])).toBe("375/1, 402/1");
    expect(formatFiscalDocumentReferences([fiscalDocument({ documentNumber: "900", series: null })])).toBe("900");
  });

  it("manages templates and clause library with defaults", async () => {
    const { repo, db } = await setup();
    const template = repo.createDealConfirmationTemplate(templateInput());
    const duplicated = repo.duplicateDealConfirmationTemplate(template.id);
    repo.setDefaultDealConfirmationTemplate(duplicated.id);
    expect(repo.listDealConfirmationTemplates({ organizationId: villaId }).filter((item) => item.isDefault)).toHaveLength(1);
    expect(repo.deactivateDealConfirmationTemplate(template.id).isActive).toBe(false);
    const clause = repo.createDealClauseTemplate({ organizationId: villaId, name: "Pagamento padrao", title: "Pagamento", clauseText: "Texto demonstrativo.", category: "PAYMENT", isActive: true });
    expect(repo.duplicateDealClauseTemplate(clause.id).name).toContain("copia");
    expect(repo.deactivateDealClauseTemplate(clause.id).isActive).toBe(false);
    db.close();
  });
});

function templateInput() {
  return {
    organizationId: villaId,
    ownLegalEntityId: null,
    name: "Padrao",
    description: null,
    title: "Confirmacao de Negocio",
    subtitle: "Cafe",
    layoutMode: "STANDARD",
    defaultPaymentTerms: "Conforme combinado entre as partes.",
    defaultDeliveryTerms: "Local a definir.",
    defaultQualityTerms: "Qualidade conforme amostra.",
    defaultGeneralTerms: "Textos devem ser revisados pela empresa.",
    showBroker: true,
    showCommercialValues: true,
    showItemOrigins: true,
    showSignatureBlocks: true,
    signatureBlockCount: 2,
    isDefault: true,
    isActive: true
  };
}

function itemInput(dealConfirmationId: string, productId: string, label: string, quantity: string, price: string, sortOrder: number) {
  return {
    dealConfirmationId,
    sortOrder,
    productId,
    productNameSnapshot: label,
    productDescriptionSnapshot: "Cafe arabica",
    cropSnapshot: "2026",
    qualitySnapshot: "Bebida dura",
    packagingSnapshot: "Sacas de juta",
    originSnapshot: "Sul de Minas",
    destinationSnapshot: "Armazem Sul",
    quantitySacksDecimal: quantity,
    sackWeightKgDecimal: "60",
    unitPriceDecimal: price,
    totalAmountCents: null,
    totalOverrideReason: null,
    deliveryStartDate: "2026-07-20",
    deliveryEndDate: "2026-07-30",
    deliveryLocationSnapshot: "Armazem Sul",
    notes: null
  };
}

function fiscalDocument(overrides: Partial<FiscalDocument>): FiscalDocument {
  return {
    id: "doc",
    organizationId: villaId,
    ownLegalEntityId,
    responsiblePartnerId: "partner",
    partnerLegalEntityId: null,
    secondaryResponsiblePartnerId: null,
    secondaryOperationType: null,
    documentType: "MANUAL_INVOICE",
    accessKey: null,
    documentNumber: "1",
    series: "1",
    issueDate: "2026-07-17",
    totalAmountCents: 0,
    status: "CONFIRMED",
    hasPendingIssues: false,
    pendingNotes: null,
    duplicateWarning: null,
    notes: null,
    confirmedAt: null,
    canceledAt: null,
    cancelReason: null,
    source: "XML",
    importJobId: null,
    importRowId: null,
    xmlFilePath: null,
    xmlFileHash: null,
    protocolNumber: null,
    protocolDate: null,
    authorizationStatusCode: null,
    authorizationStatusMessage: null,
    xmlImportJobId: null,
    mergedFromSource: null,
    mergedAt: null,
    direction: "OUTBOUND",
    fiscalSnapshotJson: null,
    createdAt: "2026-07-17T00:00:00.000Z",
    updatedAt: "2026-07-17T00:00:00.000Z",
    ...overrides
  };
}

async function issueMinimal(repo: AppRepository, sellerId: string, buyerId: string, productId: string) {
  const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-07-17", paymentTermsSnapshot: "A vista", deliveryLocationSnapshot: "Armazem", qualityTermsSnapshot: "Padrao", generalTermsSnapshot: "Revisado" });
  repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: sellerId, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
  repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: buyerId, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 2 });
  repo.addDealConfirmationItem(itemInput(draft.confirmation.id, productId, "Cafe", "1.111", "1000.1234", 0));
  repo.addDealConfirmationClause({ dealConfirmationId: draft.confirmation.id, clauseNumber: "1", title: "Demo", clauseText: "<script>alert(1)</script> deve sair como texto escapado.", sortOrder: 0, isVisible: true });
  return repo.issueDealConfirmation(draft.confirmation.id);
}

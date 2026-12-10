import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFPage } from "pdf-lib";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { makeTestPfx } from "./helpers/testCertificate";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";

beforeAll(() => {
  process.env.CERTIFICATE_ENCRYPTION_KEY = "chave-de-teste-dos-certificados-0123456789";
});

afterEach(() => {
  vi.restoreAllMocks();
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("confirmacao assinada com certificado", () => {
  it("emite a confirmacao ja assinada com o certificado da empresa e o carimbo no quadro dela", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-deal-cert-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    repo.saveInstallationProfile({ installationName: "Villa", appVariant: "multiempresa", defaultOrganizationId: villaId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
    const seller = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Rodrigues Armazem", notes: null, roles: ["SELLER"], isActive: true });
    const product = repo.listProducts({ organizationId: villaId })[0];

    // Sem certificado cadastrado a lista mostra a empresa sem certificado.
    const before = repo.listLegalEntityCertificates().find((item) => item.legalEntityId === ownLegalEntityId);
    expect(before?.certificate).toBeNull();

    const cnpj = repo.getLegalEntity(ownLegalEntityId).cnpj!.replace(/\D/g, "");
    const pfxPath = join(userData, "villa.pfx");
    writeFileSync(pfxPath, makeTestPfx(cnpj, "senha-villa"));
    expect(() => repo.saveLegalEntityCertificate({ legalEntityId: ownLegalEntityId, filePath: pfxPath, password: "errada", uploadedBy: null })).toThrow(/senha/);
    repo.saveLegalEntityCertificate({ legalEntityId: ownLegalEntityId, filePath: pfxPath, password: "senha-villa", uploadedBy: "gabriel" });
    expect(repo.listLegalEntityCertificates().find((item) => item.legalEntityId === ownLegalEntityId)?.certificate?.cnpj).toBe(cnpj);

    const draft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-12-02", paymentTermsSnapshot: "A vista", deliveryLocationSnapshot: "Armazem", qualityTermsSnapshot: "Padrao", generalTermsSnapshot: "Revisado" });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: draft.confirmation.id, partyRole: "BUYER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationItem({
      dealConfirmationId: draft.confirmation.id, sortOrder: 0, productId: product.id, productNameSnapshot: "Cafe", productDescriptionSnapshot: "Cafe arabica", cropSnapshot: "2026",
      qualitySnapshot: "Bebida dura", packagingSnapshot: "Sacas", originSnapshot: "Sul de Minas", destinationSnapshot: "Armazem", quantitySacksDecimal: "500", sackWeightKgDecimal: "60",
      unitPriceDecimal: "930", totalAmountCents: null, totalOverrideReason: null, deliveryStartDate: "2026-12-03", deliveryEndDate: "2026-12-10", deliveryLocationSnapshot: "Armazem", notes: null
    });

    // A previa nao e' assinada.
    const draw = vi.spyOn(PDFPage.prototype, "drawText");
    const preview = await repo.generateDealConfirmationPreview(draft.confirmation.id, {});
    expect(draw.mock.calls.some(([value]) => String(value) === "Assinado digitalmente por")).toBe(false);
    expect(readFileSync(preview.documents[0].storedFilePath!).toString("latin1")).not.toContain("/ByteRange");

    draw.mockClear();
    const issued = await repo.issueDealConfirmation(draft.confirmation.id);
    const official = issued.documents.find((doc) => doc.documentType === "ISSUED_ORIGINAL")!;
    if (process.env.CONF_PDF_SAMPLE) copyFileSync(official.storedFilePath!, process.env.CONF_PDF_SAMPLE);
    const pdfText = readFileSync(official.storedFilePath!).toString("latin1");
    expect(pdfText).toContain("/ByteRange");
    expect(pdfText).toContain("/SubFilter /adbe.pkcs7.detached");
    const texts = draw.mock.calls.map(([value]) => String(value));
    expect(texts).toContain("Assinado digitalmente por");
    expect(texts).toContain("VILLA COFFEE COMERCIO E EXP LTDA");
    // Link clicavel para o validador oficial (ITI) dentro do carimbo.
    expect(texts).toContain("Verifique em validar.iti.gov.br");
    expect(pdfText).toMatch(/\/URI\s*\(https:\/\/validar\.iti\.gov\.br\/\)/);
    expect(issued.confirmation.status).toBe("ISSUED");

    // Com o certificado cadastrado, da para emitir sem assinatura (caixa desmarcada na tela).
    const unsignedDraft = repo.createDealConfirmationDraft({ organizationId: villaId, ownLegalEntityId, confirmationDate: "2026-12-03", paymentTermsSnapshot: "A vista", deliveryLocationSnapshot: "Armazem", qualityTermsSnapshot: "Padrao", generalTermsSnapshot: "Revisado" });
    repo.addDealConfirmationParty({ dealConfirmationId: unsignedDraft.confirmation.id, partyRole: "SELLER", businessPartnerId: seller.id, partnerLegalEntityId: null, ownLegalEntityId: null, manualName: null, representativeName: null, sortOrder: 1 });
    repo.addDealConfirmationParty({ dealConfirmationId: unsignedDraft.confirmation.id, partyRole: "BUYER", businessPartnerId: null, partnerLegalEntityId: null, ownLegalEntityId, manualName: null, representativeName: null, sortOrder: 2 });
    repo.addDealConfirmationItem({
      dealConfirmationId: unsignedDraft.confirmation.id, sortOrder: 0, productId: product.id, productNameSnapshot: "Cafe", productDescriptionSnapshot: "Cafe arabica", cropSnapshot: "2026",
      qualitySnapshot: "Bebida dura", packagingSnapshot: "Sacas", originSnapshot: "Sul de Minas", destinationSnapshot: "Armazem", quantitySacksDecimal: "100", sackWeightKgDecimal: "60",
      unitPriceDecimal: "930", totalAmountCents: null, totalOverrideReason: null, deliveryStartDate: "2026-12-03", deliveryEndDate: "2026-12-10", deliveryLocationSnapshot: "Armazem", notes: null
    });
    draw.mockClear();
    const unsigned = await repo.issueDealConfirmation(unsignedDraft.confirmation.id, undefined, { skipDigitalSignature: true });
    const unsignedDoc = unsigned.documents.find((doc) => doc.documentType === "ISSUED_ORIGINAL")!;
    expect(readFileSync(unsignedDoc.storedFilePath!).toString("latin1")).not.toContain("/ByteRange");
    expect(draw.mock.calls.some(([value]) => String(value) === "Assinado digitalmente por")).toBe(false);
    expect(unsignedDoc.notes ?? "").not.toContain("assinado digitalmente");
    expect(unsigned.confirmation.status).toBe("ISSUED");

    // Certificado removido: a proxima emissao sai sem assinatura (empresa sem certificado).
    repo.removeLegalEntityCertificate(ownLegalEntityId);
    expect(repo.listLegalEntityCertificates().find((item) => item.legalEntityId === ownLegalEntityId)?.certificate).toBeNull();
    db.close();
  }, 120_000);
});

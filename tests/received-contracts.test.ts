import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { makeTestPfx } from "./helpers/testCertificate";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const villaMgId = "33333333-3333-4333-8333-333333333331";

beforeAll(() => {
  process.env.CERTIFICATE_ENCRYPTION_KEY = "chave-de-teste-dos-certificados-0123456789";
});

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("contratos recebidos", () => {
  it("guarda o PDF, busca por empresa/numero/nome, liga notas e assina sem mexer no original", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-contratos-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    repo.saveInstallationProfile({ installationName: "Villa", appVariant: "multiempresa", defaultOrganizationId: villaId, defaultLegalEntityId: villaMgId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });

    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]).drawText("CONTRATO DE COMPRA E VENDA DE CAFE", { x: 50, y: 800 });
    const pdfPath = join(userData, "contrato.pdf");
    writeFileSync(pdfPath, Buffer.from(await pdf.save()));
    const notPdf = join(userData, "nota.txt");
    writeFileSync(notPdf, "texto");

    const base = { organizationId: villaId, ownLegalEntityId: villaMgId, contractDate: "2026-12-03", createdBy: "Gabriel" };
    expect(() => repo.createReceivedContract({ ...base, counterpartyName: "Prime", filePath: notPdf, originalFileName: "nota.txt" })).toThrow(/PDF/);
    const created = repo.createReceivedContract({ ...base, counterpartyName: "PRIME COFFEE COMÉRCIO", contractNumber: "CT-2026/118", title: "Café arábica safra 26", filePath: pdfPath, originalFileName: "Contrato Prime 118.pdf" });
    expect(created.contract).toMatchObject({ status: "RECEIVED", ownEntityLabel: "VILLA MG", previousSignatures: 0, contractNumber: "CT-2026/118" });
    repo.createReceivedContract({ ...base, counterpartyName: "Massimo Zanetti", title: "Conilon", filePath: pdfPath, originalFileName: "Massimo.pdf" });

    // Busca sem diferenciar acento/maiuscula, por numero e por nome do contrato.
    const search = (term: string) => repo.listReceivedContracts({ organizationId: villaId, search: term }).map((item) => item.counterpartyName);
    expect(search("prime comercio")).toEqual(["PRIME COFFEE COMÉRCIO"]);
    expect(search("2026/118")).toEqual(["PRIME COFFEE COMÉRCIO"]);
    expect(search("arabica")).toEqual(["PRIME COFFEE COMÉRCIO"]);
    expect(search("")).toHaveLength(2);

    // Liga a uma nota fiscal.
    const partner = await repo.createBusinessPartner({ organizationId: villaId, displayName: "PRIME", notes: null, roles: ["CLIENT"], isActive: true });
    const note = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId: villaMgId, responsiblePartnerId: partner.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "4321", series: "1", issueDate: "2026-12-02", totalAmountCents: 500000, hasPendingIssues: false, pendingNotes: null, notes: null });
    const linked = repo.linkReceivedContractFiscalDocument(created.contract.id, note.document.id);
    expect(linked.fiscalDocuments.map((item) => item.documentNumber)).toEqual(["4321"]);
    expect(linked.contract.fiscalDocumentCount).toBe(1);

    // Sem certificado nao assina; com certificado assina e guarda as duas versoes.
    const area = { pageIndex: 0, rect: { x: 330, y: 100, width: 210, height: 64 }, signedBy: "Gabriel" };
    await expect(repo.signReceivedContract(created.contract.id, area)).rejects.toThrow(/certificado/);
    const cnpj = repo.getLegalEntity(villaMgId).cnpj!.replace(/\D/g, "");
    const pfxPath = join(userData, "villa.pfx");
    writeFileSync(pfxPath, makeTestPfx(cnpj, "senha"));
    repo.saveLegalEntityCertificate({ legalEntityId: villaMgId, filePath: pfxPath, password: "senha", uploadedBy: "Gabriel" });
    const signed = await repo.signReceivedContract(created.contract.id, area);
    expect(signed.contract).toMatchObject({ status: "SIGNED", signedBy: "Gabriel" });
    const current = repo.getReceivedContractPdf(created.contract.id);
    const original = repo.getReceivedContractPdf(created.contract.id, "original");
    expect(current.fileName).toBe("Contrato Prime 118 - assinado.pdf");
    expect(current.bytes.subarray(0, original.bytes.length).equals(original.bytes)).toBe(true);
    expect(current.bytes.toString("latin1")).toContain("/adbe.pkcs7.detached");
    await expect(repo.signReceivedContract(created.contract.id, area)).rejects.toThrow(/ja foi assinado/);

    // Excluir apaga o registro, o vinculo e os arquivos.
    repo.deleteReceivedContract(created.contract.id);
    expect(existsSync(current.path)).toBe(false);
    expect(search("")).toEqual(["Massimo Zanetti"]);
    db.close();
  }, 120_000);
});

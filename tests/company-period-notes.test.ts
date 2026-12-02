import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const villaMgId = "33333333-3333-4333-8333-333333333331";
const PRIME = { legalName: "PRIME COFFEE COMERCIO E EXPORTACAO DE CAFE LTDA", cnpjCpf: "11222333000144" };

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("Notas por fornecedor", () => {
  it("separa as notas que a PRIME emitiu para a Villa e para outras empresas, com sacas e valor total", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-notas-entrada-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db);
    repo.saveInstallationProfile({ installationName: "Villa", appVariant: "villa", defaultOrganizationId: villaId, defaultLegalEntityId: villaMgId, allowOrganizationSwitch: false, allowLegalEntitySwitch: true, completedSetup: true });
    const partner = await repo.createBusinessPartner({ organizationId: villaId, displayName: "CORRETOR PRIME", notes: null, roles: ["CLIENT", "SUPPLIER"], isActive: true });
    const product = repo.listProducts({ organizationId: villaId })[0];
    const villaCnpj = repo.listLegalEntities({ status: "all" }).find((entity) => entity.id === villaMgId)!.cnpj!.replace(/\D/g, "");
    const villa = { legalName: "VILLA COFFEE COMERCIO E EXP. LTDA", cnpjCpf: villaCnpj };

    const note = (number: string, date: string, sacks: string, totalCents: number, issuer: typeof PRIME, recipient: typeof PRIME, type: "SALE" | "PURCHASE") => {
      const accessKey = `312611${issuer.cnpjCpf}55001${number.padStart(9, "0")}1123456780`;
      const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId: villaMgId, responsiblePartnerId: partner.id, partnerLegalEntityId: null, accessKey, documentNumber: number, series: "1", issueDate: date, totalAmountCents: totalCents, hasPendingIssues: false, pendingNotes: null, notes: null });
      db.prepare("UPDATE fiscal_documents SET fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({ issuer, recipient }), doc.document.id);
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: sacks, unit: "SACK", unitPriceDecimal: "100", totalAmountCents: totalCents, sacksQuantity: sacks });
      repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId: villaMgId, responsiblePartnerId: partner.id, productId: product.id, operationType: type, operationScope: "EXTERNAL", operationDate: date, quantitySacks: sacks, manualRateValueCents: 500, manualOverrideReason: "teste", notes: null });
      repo.confirmFiscalDocument(doc.document.id);
    };
    note("500", "2026-11-20", "100", 1000000, PRIME, villa, "PURCHASE"); // PRIME -> Villa: entrada
    note("502", "2026-11-20", "30", 300000, PRIME, villa, "PURCHASE"); // PRIME -> Villa: entrada
    note("900", "2026-11-20", "40", 400000, villa, PRIME, "SALE"); // Villa -> PRIME: saida, fica fora
    note("501", "2026-11-21", "70", 700000, PRIME, villa, "PURCHASE"); // entrada de outro dia
    note("503", "2026-11-20", "55", 550000, PRIME, { legalName: "MASSIMO ZANETE CAFE LTDA", cnpjCpf: "55666777000188" }, "SALE"); // PRIME -> MASSIMO: outras empresas
    note("504", "2026-11-22", "60", 600000, { ...PRIME, cnpjCpf: "11222333000225", state: "SP" } as typeof PRIME, villa, "PURCHASE"); // outra unidade: PRIME SP -> Villa
    // Como no sistema: nota de terceiro para terceiro fica com o cadastro do terceiro (TERC-XML) no lugar da nossa empresa.
    const primeEntity = (repo as unknown as { getOrCreateThirdPartyLegalEntityFromXml: (organizationId: string, party: unknown, fallbackOwn: unknown) => { id: string } })
      .getOrCreateThirdPartyLegalEntityFromXml(villaId, PRIME, repo.listLegalEntities({ status: "all" }).find((entity) => entity.id === villaMgId));
    db.prepare("UPDATE fiscal_documents SET own_legal_entity_id = ? WHERE document_number = '503'").run(primeEntity.id);
    db.prepare("UPDATE operations SET own_legal_entity_id = ? WHERE fiscal_document_id = (SELECT id FROM fiscal_documents WHERE document_number = '503')").run(primeEntity.id);

    const day = repo.listCompanyPeriodNotes({ organizationId: villaId, ownLegalEntityId: villaMgId, search: "prime", periodStart: "2026-11-20", periodEnd: "2026-11-20" });
    expect(day.rows.map((row) => [row.documentNumber, row.toOwnCompany, row.operationLabel, row.scopeLabel, row.sacksDecimal, row.totalAmountCents])).toEqual([
      ["500", true, "Compra", "Externo", "100", 1000000],
      ["502", true, "Compra", "Externo", "30", 300000],
      ["503", false, "Venda", "Externo", "55", 550000]
    ]);
    expect(day.totals).toEqual({
      documents: 3, sacksDecimal: "185", totalAmountCents: 1850000,
      toOwn: { documents: 2, sacksDecimal: "130", totalAmountCents: 1300000 },
      toOthers: { documents: 1, sacksDecimal: "55", totalAmountCents: 550000 }
    });
    expect(day.rows[2].recipientLabel).toBe("MASSIMO ZANETE");
    expect(day.rows.map((row) => row.ownEntityLabel)).toEqual(["VILLA MG", "VILLA MG", "Terceiro"]);
    expect(day.matchedNames).toEqual([PRIME.legalName]);
    // Sem UF no XML, o estado vem da chave (31 = MG).
    expect([day.rows[0].issuerLabel, day.rows[0].issuerCnpj, day.rows[0].recipientLabel]).toEqual(["PRIME COFFEE MG", "11222333000144", "VILLA MG"]);

    // Pelo CNPJ (raiz de 8 numeros), em todas as empresas e no mes: entra a NF 501.
    const month = repo.listCompanyPeriodNotes({ organizationId: null, ownLegalEntityId: null, search: "11.222.333", periodStart: "2026-11-01", periodEnd: "2026-11-30" });
    expect(month.rows.map((row) => row.documentNumber)).toEqual(["500", "502", "503", "501", "504"]);
    expect(month.totals.toOwn).toEqual({ documents: 4, sacksDecimal: "260", totalAmountCents: 2600000 });
    // As duas unidades da PRIME aparecem separadas, cada uma com o estado.
    expect(month.issuers.map((unit) => [unit.label, unit.cnpj, unit.documents])).toEqual([
      ["PRIME COFFEE MG", "11222333000144", 4],
      ["PRIME COFFEE SP", "11222333000225", 1]
    ]);
    expect(month.rows.find((row) => row.documentNumber === "504")?.issuerLabel).toBe("PRIME COFFEE SP");

    // Buscar a propria Villa nao traz nada: ela nunca e' fornecedora aqui.
    expect(repo.listCompanyPeriodNotes({ organizationId: villaId, search: "villa coffee", periodStart: "2026-11-01", periodEnd: "2026-11-30" }).rows).toEqual([]);
    expect(() => repo.listCompanyPeriodNotes({ organizationId: villaId, search: "pr", periodStart: "2026-11-20", periodEnd: "2026-11-20" })).toThrow(/3 letras/);

    // Pela data de importacao (horario de Brasilia): a NF 500, emitida em 20/11,
    // entrou em 01/12 as 21h30 (02/12 00:30 em UTC); a 502 entrou em 01/12 as
    // 00h30 (01/12 03:30 UTC); a 501 entrou em 30/11 as 23h (02:00 UTC de 01/12).
    const setCreated = (number: string, createdAt: string) => db.prepare("UPDATE fiscal_documents SET created_at = ? WHERE document_number = ?").run(createdAt, number);
    setCreated("500", "2026-12-02T00:30:00.000Z");
    setCreated("502", "2026-12-01T03:30:00.000+00:00");
    setCreated("501", "2026-12-01T02:00:00.000Z");
    const imported = repo.listCompanyPeriodNotes({ organizationId: null, ownLegalEntityId: null, search: "prime", periodStart: "2026-12-01", periodEnd: "2026-12-01", dateField: "IMPORT" });
    expect(imported.rows.map((row) => [row.documentNumber, row.issueDate, row.importedAt])).toEqual([
      ["500", "2026-11-20", "2026-12-02T00:30:00.000Z"],
      ["502", "2026-11-20", "2026-12-01T03:30:00.000+00:00"]
    ]);
    // Pela emissao (padrao), 01/12 nao tem nota.
    expect(repo.listCompanyPeriodNotes({ organizationId: null, ownLegalEntityId: null, search: "prime", periodStart: "2026-12-01", periodEnd: "2026-12-01" }).rows).toEqual([]);
    db.close();
  });
});

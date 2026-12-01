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

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("Notas marcadas para nao cadastrar", () => {
  it("lista as notas ignoradas na busca da Vulpe e 'Voltar a mostrar' tira a marca", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-nao-cadastrar-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db);
    repo.saveInstallationProfile({ installationName: "Villa", appVariant: "villa", defaultOrganizationId: villaId, defaultLegalEntityId: villaMgId, allowOrganizationSwitch: false, allowLegalEntitySwitch: true, completedSetup: true });

    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FOLDER", selectedFolder: null, includeSubfolders: false, settings: { ownLegalEntityId: villaMgId, operationScope: "INTERNAL", operationType: "SALE", createOperations: true } });
    const keyOf = (number: string) => `3126114496337000052355001${number.padStart(9, "0")}1123456780`;
    const add = (number: string, issuedAt: string, ignore: boolean) => repo.addXmlImportFile({
      importJobId: job.id, originalFileName: `${keyOf(number)}-nfe.xml`, fileHash: number.padStart(64, "a"), fileSize: 100, xmlType: "NFE_PROC", accessKey: keyOf(number), status: "VALID",
      errorCode: null, errorMessage: null, warningCodes: [],
      extractedData: { number, issuedAt, nature: "COMPRA PARA COMERCIALIZACAO", issuer: { legalName: "VILLA COFFEE", cnpjCpf: "44963370000523" }, recipient: { legalName: "JOAO PRODUTOR", cnpjCpf: "12345678901" }, items: [{ description: "CAFE", cfop: "1102" }] },
      resolutionData: { ignore }
    });
    add("1582", "2026-10-19", true);
    add("1583", "2026-11-05", true);
    await repo.executeXmlImportJob(job.id);

    const october = repo.listSkippedXmlNotes({ organizationId: villaId, periodStart: "2026-10-01", periodEnd: "2026-10-31" });
    expect(october.map((note) => [note.accessKey, note.issueDate])).toEqual([[keyOf("1582"), "2026-10-19"]]);
    expect(repo.listSkippedXmlNotes({ organizationId: villaId }).map((note) => note.extractedData?.number)).toEqual(["1582", "1583"]);

    expect(repo.restoreSkippedXmlNote(keyOf("1582"))).toEqual({ restored: 1 });
    expect(repo.listSkippedXmlNotes({ organizationId: villaId }).map((note) => note.extractedData?.number)).toEqual(["1583"]);
    // A busca da Vulpe so esconde quem tem ignore = 1: a NF 1582 volta a aparecer.
    const stillIgnored = db.prepare("SELECT COUNT(*) AS total FROM xml_import_files WHERE access_key = ? AND status = 'SKIPPED' AND json_extract(resolution_data_json, '$.ignore') = 1").get(keyOf("1582")) as { total: number };
    expect(stillIgnored.total).toBe(0);
    expect(repo.restoreSkippedXmlNote(keyOf("1582"))).toEqual({ restored: 0 });
    expect(() => repo.restoreSkippedXmlNote("123")).toThrow(/Chave/);
    db.close();
  });
});

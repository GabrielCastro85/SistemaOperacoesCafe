import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterAll, describe, expect, it } from "vitest";
import { registerCollectorDocumentRoutes, readCollectorDocument } from "../server/src/collectorDocuments";

const require = createRequire(import.meta.url);
const documents = require("../collector/documents.cjs") as {
  classifyDocumentFile(name: string): { kind: string; accessKey: string; eventType: string | null } | null;
  inspectMdfeXml(content: string): { accessKey: string; documentNumber: string | null; issuedAt: string | null; nfeKeys: string[] } | null;
  inspectMdfeEventXml(content: string): { accessKey: string; eventType: string | null } | null;
  mdfeRootsFor(xmlRoots: string[], configured?: string[]): string[];
  listDocumentCandidates(roots: string[]): Array<{ path: string; kind: string; accessKey: string }>;
};

const nfeKey = "32261244963370000280550010000010201287167555";
const mdfeKey = "32261244963370000280580000000003571154888878";
const tempDirs: string[] = [];
afterAll(() => tempDirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function tempDir(): string { const dir = mkdtempSync(join(tmpdir(), "coletor-docs-")); tempDirs.push(dir); return dir; }

const mdfeXml = (status = "100") => `<?xml version="1.0" encoding="UTF-8"?><mdfeProc xmlns="http://www.portalfiscal.inf.br/mdfe" versao="3.00"><MDFe><infMDFe Id="MDFe${mdfeKey}" versao="3.00">
<ide><nMDF>357</nMDF><dhEmi>2026-12-08T10:00:00-03:00</dhEmi></ide>
<infDoc><infMunDescarga><cMunDescarga>1</cMunDescarga><infNFe><chNFe>${nfeKey}</chNFe></infNFe><infNFe><chNFe>32261244963370000280550010000010211287167556</chNFe></infNFe></infMunDescarga></infDoc>
</infMDFe></MDFe><protMDFe versao="3.00"><infProt><chMDFe>${mdfeKey}</chMDFe><cStat>${status}</cStat></infProt></protMDFe></mdfeProc>`;
const cancelXml = `<?xml version="1.0"?><procEventoMDFe versao="3.00"><eventoMDFe><infEvento><chMDFe>${mdfeKey}</chMDFe><tpEvento>110111</tpEvento></infEvento></eventoMDFe>
<retEventoMDFe><infEvento><cStat>135</cStat><tpEvento>110111</tpEvento><dhRegEvento>2026-12-08T11:00:00-03:00</dhRegEvento></infEvento></retEventoMDFe></procEventoMDFe>`;

describe("coletor: PDF da nota e MDF-e", () => {
  it("reconhece os nomes que a Vulpe grava", () => {
    expect(documents.classifyDocumentFile(`${nfeKey}-nfe.pdf`)).toEqual({ kind: "NFE_PDF", accessKey: nfeKey, eventType: null });
    expect(documents.classifyDocumentFile(`110111${nfeKey}01-procEventoNFe.pdf`)).toEqual({ kind: "NFE_EVENT_PDF", accessKey: nfeKey, eventType: "110111" });
    expect(documents.classifyDocumentFile(`${mdfeKey}-mdfe.xml`)?.kind).toBe("MDFE_XML");
    expect(documents.classifyDocumentFile(`${mdfeKey}-mdfe.pdf`)?.kind).toBe("MDFE_PDF");
    expect(documents.classifyDocumentFile(`110111${mdfeKey}01-procEventoMDFe.xml`)).toEqual({ kind: "MDFE_EVENT_XML", accessKey: mdfeKey, eventType: "110111" });
    expect(documents.classifyDocumentFile(`110112${mdfeKey}01-procEventoMDFe.pdf`)?.kind).toBe("MDFE_EVENT_PDF");
    // Modelo errado na chave, arquivos auxiliares da Vulpe e o XML da NF-e (esse vai pela fila de importacao).
    expect(documents.classifyDocumentFile(`${mdfeKey}-nfe.pdf`)).toBeNull();
    expect(documents.classifyDocumentFile(`${mdfeKey}-sit.xml`)).toBeNull();
    expect(documents.classifyDocumentFile(`${mdfeKey}-MDFeDFe.xml`)).toBeNull();
    expect(documents.classifyDocumentFile(`${nfeKey}-nfe.xml`)).toBeNull();
  });

  it("le o MDF-e autorizado com as NF-e que ele leva e o evento de cancelamento", () => {
    expect(documents.inspectMdfeXml(mdfeXml())).toEqual({ accessKey: mdfeKey, documentNumber: "357", issuedAt: "2026-12-08T10:00:00-03:00", nfeKeys: [nfeKey, "32261244963370000280550010000010211287167556"] });
    expect(documents.inspectMdfeXml(mdfeXml("204"))).toBeNull();
    expect(documents.inspectMdfeEventXml(cancelXml)).toMatchObject({ accessKey: mdfeKey, eventType: "110111" });
  });

  it("acha a pasta do MDF-e ao lado da pasta de NF-e e lista os arquivos", () => {
    const base = tempDir();
    const nfeRoot = join(base, "NFe");
    const mdfeRoot = join(base, "MDFe");
    mkdirSync(join(nfeRoot, "VILLA", "PDF"), { recursive: true });
    mkdirSync(join(mdfeRoot, "VILLA", "Emitido", "202612", "MDFe"), { recursive: true });
    writeFileSync(join(nfeRoot, "VILLA", "PDF", `${nfeKey}-nfe.pdf`), "%PDF-1.4");
    writeFileSync(join(mdfeRoot, "VILLA", "Emitido", "202612", "MDFe", `${mdfeKey}-mdfe.xml`), mdfeXml());
    writeFileSync(join(mdfeRoot, "VILLA", "Emitido", "202612", "MDFe", `${mdfeKey}-sit.xml`), "<x/>");
    const roots = documents.mdfeRootsFor([nfeRoot]);
    expect(roots).toEqual([mdfeRoot]);
    expect(documents.mdfeRootsFor([join(base, "VILLA_MG nfe")])).toEqual([]);
    const found = documents.listDocumentCandidates([nfeRoot, ...roots]).map((item) => item.kind).sort();
    expect(found).toEqual(["MDFE_XML", "NFE_PDF"]);
  });

  it("o coletor empacota o modulo novo e envia na varredura", () => {
    expect(readFileSync("collector/electron-builder.yml", "utf8")).toContain("collector/documents.cjs");
    const main = readFileSync("collector/main.cjs", "utf8");
    expect(main).toContain("/v1/collector/documents");
    expect(main).toContain("scanDocuments(config, state");
  });
});

describe("servidor: recebe documentos do coletor", () => {
  function fakePool() {
    const documentsRows: Array<Record<string, unknown>> = [];
    const links: Array<[string, string]> = [];
    return {
      documentsRows,
      links,
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("INSERT INTO collector_documents")) {
          if (documentsRows.some((row) => row.file_hash === params[10])) return { rows: [] };
          documentsRows.push({ id: params[0], kind: params[4], access_key: params[5], original_file_name: params[9], file_hash: params[10], storage_path: params[12] });
          return { rows: [{ id: params[0] }] };
        }
        if (sql.includes("INSERT INTO collector_mdfe_nfe")) { (params[1] as string[]).forEach((key) => { if (!links.some(([mdfe, nfe]) => mdfe === params[0] && nfe === key)) links.push([params[0] as string, key]); }); return { rows: [] }; }
        if (sql.includes("FROM collector_documents WHERE id")) return { rows: documentsRows.filter((row) => row.id === params[0]) };
        if (sql.includes("FROM collector_mdfe_nfe WHERE mdfe_access_key")) return { rows: links.filter(([mdfe]) => mdfe === params[0]).map(([, nfe]) => ({ nfe_access_key: nfe })) };
        throw new Error(`consulta inesperada: ${sql}`);
      }
    };
  }

  it("guarda o arquivo no volume, liga o MDF-e as NF-e e nao duplica", async () => {
    const dir = tempDir();
    process.env.COLLECTOR_DOCUMENTS_DIR = dir;
    const pool = fakePool();
    const app = Fastify();
    registerCollectorDocumentRoutes(app, pool as never, (request) => request.headers.authorization === "Bearer segredo");
    const content = Buffer.from(mdfeXml());
    const body = {
      sourceCode: "VILLA", sourceLabel: "Villa", machineId: "pc-villa-1", originalFileName: `${mdfeKey}-mdfe.xml`,
      fileHash: createHash("sha256").update(content).digest("hex"), fileSize: content.length, kind: "MDFE_XML", accessKey: mdfeKey,
      documentNumber: "357", issuedAt: "2026-12-08T10:00:00-03:00", linkedNfeKeys: [nfeKey], contentBase64: content.toString("base64")
    };
    expect((await app.inject({ method: "POST", url: "/v1/collector/documents", payload: body })).statusCode).toBe(401);
    const first = await app.inject({ method: "POST", url: "/v1/collector/documents", payload: body, headers: { authorization: "Bearer segredo" } });
    expect(first.statusCode).toBe(201);
    const again = await app.inject({ method: "POST", url: "/v1/collector/documents", payload: body, headers: { authorization: "Bearer segredo" } });
    expect(again.json()).toMatchObject({ reused: true });
    expect(pool.documentsRows).toHaveLength(1);
    expect(pool.links).toContainEqual([mdfeKey, nfeKey]);
    expect(existsSync(join(dir, String(pool.documentsRows[0].storage_path)))).toBe(true);

    const read = await readCollectorDocument(pool as never, String(pool.documentsRows[0].id));
    expect(read?.content.toString()).toBe(mdfeXml());
    expect(read?.nfeKeys).toEqual([nfeKey]);

    // Conteudo que nao bate com o tipo e chave de outro modelo sao recusados.
    const fake = Buffer.from("nao e pdf");
    const wrongType = await app.inject({ method: "POST", url: "/v1/collector/documents", headers: { authorization: "Bearer segredo" },
      payload: { ...body, kind: "MDFE_PDF", fileHash: createHash("sha256").update(fake).digest("hex"), fileSize: fake.length, contentBase64: fake.toString("base64") } });
    expect(wrongType.json()).toMatchObject({ error: "FILE_TYPE_MISMATCH" });
    const wrongModel = await app.inject({ method: "POST", url: "/v1/collector/documents", headers: { authorization: "Bearer segredo" }, payload: { ...body, kind: "NFE_EVENT_PDF" } });
    expect(wrongModel.statusCode).toBe(400);
    await app.close();
    delete process.env.COLLECTOR_DOCUMENTS_DIR;
  });
});

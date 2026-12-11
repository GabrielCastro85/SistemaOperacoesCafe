import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { CODE128_PATTERNS, buildDanfePdf, code128cModules, parseNfeXml } from "../electron/main/services/danfePdf";
import { buildZip } from "../electron/main/services/fiscalDocumentFiles";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
const ownCnpj = "11222333000181";
const primeKey = "31261238136546000228550010000013271693294678";

export function sampleNfeXml(key = primeKey, items = 1): string {
  const det = Array.from({ length: items }, (_, index) => `
    <det nItem="${index + 1}"><prod><cProd>${index + 2}</cProd><cEAN>SEM GTIN</cEAN><xProd>CAFE EM GRAO CRU ARABICA${index ? ` LOTE ${index}` : ""}</xProd><NCM>09011110</NCM><CFOP>5102</CFOP>
      <uCom>SC</uCom><qCom>80.0000</qCom><vUnCom>1615.0000000000</vUnCom><vProd>129200.00</vProd><uTrib>SC</uTrib><qTrib>80.0000</qTrib><vUnTrib>1615.00</vUnTrib><indTot>1</indTot></prod>
      <imposto><ICMS><ICMS51><orig>0</orig><CST>51</CST></ICMS51></ICMS><IPI><cEnq>999</cEnq><IPINT><CST>53</CST></IPINT></IPI></imposto></det>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${key}" versao="4.00">
  <ide><cUF>31</cUF><natOp>VENDA DE MERCADORIA ADQUIRIDA OU RECEB.DE TERCEIROS</natOp><mod>55</mod><serie>1</serie><nNF>1327</nNF>
    <dhEmi>2026-12-10T12:45:40-03:00</dhEmi><dhSaiEnt>2026-12-10T12:45:40-03:00</dhSaiEnt><tpNF>1</tpNF></ide>
  <emit><CNPJ>38136546000228</CNPJ><xNome>PRIME COFFEE COMERCIO E EXPORTACAO DE CAFE LTDA</xNome><enderEmit><xLgr>R CAP TEOFILO DIAS BRANCO</xLgr><nro>175</nro>
    <xBairro>JARDIM SAO FRANCISCO</xBairro><xMun>Monte Santo de Minas</xMun><UF>MG</UF><CEP>37968000</CEP><fone>3598866096</fone></enderEmit><IE>0055356760060</IE></emit>
  <dest><CNPJ>63587722000104</CNPJ><xNome>PAIVA COMERCIO DE CAFE LTDA</xNome><enderDest><xLgr>CRG DO MONO</xLgr><nro>SEM NUMERO</nro><xBairro>SAO JOAO DO JACUTINGA</xBairro>
    <xMun>Caratinga</xMun><UF>MG</UF><CEP>35322000</CEP><fone>3340428599</fone></enderDest><IE>0053532330059</IE></dest>
  ${det}
  <total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vBCST>0.00</vBCST><vST>0.00</vST><vProd>129200.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc>
    <vIPI>0.00</vIPI><vOutro>0.00</vOutro><vNF>129200.00</vNF><vTotTrib>40633.40</vTotTrib></ICMSTot></total>
  <transp><modFrete>0</modFrete><vol><qVol>80</qVol><esp>SACAS</esp><marca>CAFE</marca><pesoL>4800.000</pesoL><pesoB>4840.000</pesoB></vol></transp>
  <infAdic><infCpl>ICMS DIFERIDO CONFORME ART 111, ANEXO IX DO RICMS/MG/02. MOTORISTA: FULANO Placas: OVL7449</infCpl></infAdic>
</infNFe></NFe><protNFe versao="4.00"><infProt><chNFe>${key}</chNFe><dhRecbto>2026-12-10T12:46:36-03:00</dhRecbto><nProt>131268187283154</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
}

async function setup() {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-nfe-consult-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db, dirs);
  repo.saveInstallationProfile({ installationName: "Villa", appVariant: "villa", defaultOrganizationId: villaId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: false, allowLegalEntitySwitch: true, completedSetup: true });
  await repo.updateLegalEntity(ownLegalEntityId, {
    organizationId: villaId, legalName: "Villa Coffee MG", tradeName: "Villa MG", cnpj: ownCnpj, stateRegistration: null, municipalRegistration: null, email: null, phone: null,
    addressLine: "Rua A", addressNumber: "1", addressComplement: null, district: "Centro", state: "MG", city: "Varginha", postalCode: "37000000", documentPrefix: null, isActive: true, isDraft: false
  });
  const partner = await repo.createBusinessPartner({ organizationId: villaId, displayName: "PEDRO CLIENTE", notes: null, roles: ["CLIENT"], isActive: true });
  const makeDoc = (number: string, recipient: { legalName: string; cnpjCpf: string }, accessKey: string | null = null) => {
    const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: partner.id, partnerLegalEntityId: null, accessKey, documentNumber: number, series: "1", issueDate: "2026-12-01", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
    db.prepare("UPDATE fiscal_documents SET fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({ issuer: { legalName: "Villa Coffee MG", cnpjCpf: ownCnpj }, recipient }), doc.document.id);
    return doc.document.id;
  };
  return { repo, db, dir: userData, makeDoc };
}

afterEach(() => { tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })); });

describe("Consulta de NF-e", () => {
  it("acha a nota por empresa, CNPJ, numero e cliente, inclusive cancelada", async () => {
    const { repo, db, makeDoc } = await setup();
    try {
      const barreiras = makeDoc("3129", { legalName: "BARREIRAS CAFE LTDA", cnpjCpf: "12775208000161" });
      const other = makeDoc("4000", { legalName: "OUTRA EMPRESA SA", cnpjCpf: "22333444000181" });
      db.prepare("UPDATE fiscal_documents SET status = 'CANCELED' WHERE id = ?").run(other);
      expect(repo.searchNfeConsult({ search: "barreiras" }).rows.map((row) => row.id)).toEqual([barreiras]);
      expect(repo.searchNfeConsult({ search: "12.775.208/0001-61" }).rows.map((row) => row.id)).toEqual([barreiras]);
      expect(repo.searchNfeConsult({ search: "0003129" }).rows.map((row) => row.id)).toEqual([barreiras]);
      expect(repo.searchNfeConsult({ search: "pedro" }).total).toBe(2);
      // Numero curto e so o numero da nota: "1000" nao acha pela chave/CNPJ que tem "1000" no meio.
      const keyWith1000 = "32261244963370000280550010000010201287167555";
      const nf1020 = makeDoc("1020", { legalName: "TESTE &amp; CIA LTDA", cnpjCpf: "11000222000133" }, keyWith1000);
      const nf1000 = makeDoc("1000", { legalName: "MIL LTDA", cnpjCpf: "33444555000166" });
      expect(repo.searchNfeConsult({ search: "1000" }).rows.map((row) => row.id)).toEqual([nf1000]);
      expect(repo.searchNfeConsult({ search: "001000" }).rows.map((row) => row.id)).toEqual([nf1000]);
      expect(repo.searchNfeConsult({ search: keyWith1000 }).rows.map((row) => row.id)).toEqual([nf1020]);
      expect(repo.searchNfeConsult({ search: "11.000.222" }).rows.map((row) => row.id)).toEqual([nf1020]);
      expect(repo.searchNfeConsult({ search: "1020" }).rows[0].recipientName).toBe("TESTE & CIA LTDA");
      const canceled = repo.searchNfeConsult({ status: "CANCELED" });
      expect(canceled.rows.map((row) => [row.id, row.status])).toEqual([[other, "CANCELED"]]);
      expect(repo.searchNfeConsult({ status: "ACTIVE" }).rows.map((row) => row.id)).not.toContain(other);
    } finally { db.close(); }
  });

  it("anexa varios arquivos de uma vez, lista, remove e recusa formato estranho", async () => {
    const { repo, db, dir, makeDoc } = await setup();
    try {
      const id = makeDoc("3129", { legalName: "BARREIRAS CAFE LTDA", cnpjCpf: "12775208000161" });
      const files = ["parcela 1.pdf", "parcela 2.pdf", "parcela 3.jpg"].map((name) => { const path = join(dir, name); writeFileSync(path, `conteudo ${name}`); return path; });
      const added = repo.addFiscalDocumentAttachments({ fiscalDocumentId: id, kind: "PAYMENT_PROOF", notes: "parcelas 1 a 3", sourcePaths: files, username: "gabriel" });
      expect(added.map((item) => item.originalFileName)).toEqual(["parcela 1.pdf", "parcela 2.pdf", "parcela 3.jpg"]);
      expect(added.every((item) => item.kind === "PAYMENT_PROOF" && item.notes === "parcelas 1 a 3" && item.createdByUsername === "gabriel")).toBe(true);
      expect(repo.searchNfeConsult({ search: "3129" }).rows[0].attachmentCount).toBe(3);

      const exe = join(dir, "virus.exe");
      writeFileSync(exe, "x");
      expect(() => repo.addFiscalDocumentAttachments({ fiscalDocumentId: id, kind: "OTHER", sourcePaths: [files[0], exe] })).toThrow(/Formato nao permitido/);
      expect((await repo.getNfeDossier(id)).attachments).toHaveLength(3);

      repo.removeFiscalDocumentAttachment({ id: added[1].id, username: "gabriel" });
      expect((await repo.getNfeDossier(id)).attachments.map((item) => item.originalFileName)).toEqual(["parcela 1.pdf", "parcela 3.jpg"]);
      expect(() => repo.getFiscalDocumentAttachmentFile(added[1].id)).toThrow(/Anexo nao encontrado/);
    } finally { db.close(); }
  });

  it("usa o XML do central, gera o DANFE e junta tudo num ZIP", async () => {
    const { repo, db, dir, makeDoc } = await setup();
    try {
      const id = makeDoc("1327", { legalName: "PAIVA COMERCIO DE CAFE LTDA", cnpjCpf: "63587722000104" }, primeKey);
      expect((await repo.getNfeDossier(id)).xmlAvailable).toBe(false);
      repo.setFiscalXmlProvider(async (key) => (key === primeKey ? [{ xmlType: "NFE", content: Buffer.from(sampleNfeXml()) }] : []));
      expect((await repo.getNfeDossier(id)).xmlAvailable).toBe(true);
      const xmls = await repo.readFiscalDocumentXmls(id);
      expect(xmls.map((item) => item.name)).toEqual([`NF 1327 - ${primeKey}.xml`]);

      const danfe = await repo.buildNfeDanfe(id);
      expect(danfe.fileName).toBe("NF 1327 - DANFE.pdf");
      expect(danfe.data.subarray(0, 5).toString()).toBe("%PDF-");

      const proof = join(dir, "comprovante.pdf");
      writeFileSync(proof, "%PDF-1.4 comprovante");
      repo.addFiscalDocumentAttachments({ fiscalDocumentId: id, kind: "PAYMENT_PROOF", sourcePaths: [proof] });
      const zip = await repo.buildNfeDossierZip(id);
      const names = Object.keys((await JSZip.loadAsync(zip.data)).files).sort();
      expect(names).toEqual(["Comprovantes/comprovante.pdf", "PDF da nota/NF 1327 - DANFE.pdf", `XML/NF 1327 - ${primeKey}.xml`]);
      expect(await (await JSZip.loadAsync(zip.data)).file("Comprovantes/comprovante.pdf")!.async("string")).toBe("%PDF-1.4 comprovante");
    } finally { db.close(); }
  });
});

describe("Consulta de NF-e: documentos do coletor", () => {
  it("mostra o PDF do Vulpe e o MDF-e cancelado, baixa so de nota visivel e junta no ZIP", async () => {
    const { repo, db, makeDoc } = await setup();
    try {
      const id = makeDoc("1327", { legalName: "PAIVA COMERCIO DE CAFE LTDA", cnpjCpf: "63587722000104" }, primeKey);
      const mdfeKey = "32261244963370000280580000000003571154888878";
      const at = "2026-12-08T13:00:00.000Z";
      const docs = [
        { id: "aaaaaaaa-0000-4000-8000-000000000001", kind: "NFE_PDF" as const, accessKey: primeKey, eventType: null, documentNumber: null, issuedAt: null, originalFileName: `${primeKey}-nfe.pdf`, fileSize: 10, receivedAt: at },
        { id: "aaaaaaaa-0000-4000-8000-000000000002", kind: "MDFE_XML" as const, accessKey: mdfeKey, eventType: null, documentNumber: "357", issuedAt: "2026-12-08T13:00:00.000Z", originalFileName: `${mdfeKey}-mdfe.xml`, fileSize: 10, receivedAt: at },
        { id: "aaaaaaaa-0000-4000-8000-000000000003", kind: "MDFE_EVENT_XML" as const, accessKey: mdfeKey, eventType: "110111", documentNumber: null, issuedAt: null, originalFileName: `110111${mdfeKey}01-procEventoMDFe.xml`, fileSize: 10, receivedAt: at }
      ];
      const contents: Record<string, { name: string; content: Buffer; nfeKeys: string[] }> = {
        [docs[0].id]: { name: docs[0].originalFileName, content: Buffer.from("%PDF-vulpe"), nfeKeys: [primeKey] },
        [docs[1].id]: { name: docs[1].originalFileName, content: Buffer.from("<mdfe/>"), nfeKeys: [primeKey] },
        [docs[2].id]: { name: docs[2].originalFileName, content: Buffer.from("<cancelamento/>"), nfeKeys: [primeKey] },
        "bbbbbbbb-0000-4000-8000-000000000009": { name: "outra.pdf", content: Buffer.from("x"), nfeKeys: ["32261244963370000280550010000099991287167555"] }
      };
      repo.setCollectorDocumentsProvider({ list: async (key) => (key === primeKey ? docs : []), read: async (docId) => contents[docId] ?? null });
      const dossier = await repo.getNfeDossier(id);
      expect(dossier.collectorPdf?.id).toBe(docs[0].id);
      expect(dossier.mdfes).toEqual([expect.objectContaining({ accessKey: mdfeKey, number: "357", status: "CANCELED" })]);
      expect(dossier.mdfes[0].files).toHaveLength(2);
      expect((await repo.readCollectorDocumentForNfe(docs[0].id)).data.toString()).toBe("%PDF-vulpe");
      await expect(repo.readCollectorDocumentForNfe("bbbbbbbb-0000-4000-8000-000000000009")).rejects.toThrow(/nao encontrado/);

      repo.setFiscalXmlProvider(async (key) => (key === primeKey ? [{ xmlType: "NFE", content: Buffer.from(sampleNfeXml()) }] : []));
      const zip = await JSZip.loadAsync((await repo.buildNfeDossierZip(id)).data);
      const names = Object.keys(zip.files).filter((name) => !name.endsWith("/")).sort();
      // Com o PDF do Vulpe, o DANFE gerado nao entra.
      expect(names).toEqual([`MDF-e 357/${docs[2].originalFileName}`, `MDF-e 357/${docs[1].originalFileName}`, `PDF da nota/${primeKey}-nfe.pdf`, `XML/NF 1327 - ${primeKey}.xml`].sort());
    } finally { db.close(); }
  });
});

describe("DANFE e ZIP", () => {
  it("tabela do Code 128 e coerente e a chave vira barras", () => {
    CODE128_PATTERNS.forEach((pattern, index) => {
      expect(pattern.split("").reduce((sum, digit) => sum + Number(digit), 0)).toBe(index === 106 ? 13 : 11);
    });
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    const modules = code128cModules(primeKey);
    // inicio + 22 pares + verificador = 24 simbolos de 11 modulos, mais o fim (13).
    expect(modules.reduce((sum, value) => sum + value, 0)).toBe(24 * 11 + 13);
  });

  it("le o XML e gera PDF com varias folhas quando ha muitos itens", async () => {
    expect(parseNfeXml(sampleNfeXml()).accessKey).toBe(primeKey);
    const pdf = await buildDanfePdf({ xml: sampleNfeXml(primeKey, 90), canceled: true });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);
    if (process.env.DANFE_OUT) {
      writeFileSync(join(process.env.DANFE_OUT, "danfe-1-item.pdf"), await buildDanfePdf({ xml: sampleNfeXml() }));
      writeFileSync(join(process.env.DANFE_OUT, "danfe-90-itens-cancelada.pdf"), pdf);
    }
    expect(() => parseNfeXml("<outro/>")).toThrow(/NF-e/);
  });

  it("ZIP com nomes repetidos e acentos abre certo", async () => {
    const zip = await JSZip.loadAsync(buildZip([{ name: "Comprovantes/a.pdf", data: Buffer.from("1") }, { name: "Comprovantes/a.pdf", data: Buffer.from("2") }, { name: "Notas/ação.txt", data: Buffer.from("ç") }]));
    expect(Object.keys(zip.files).sort()).toEqual(["Comprovantes/a (2).pdf", "Comprovantes/a.pdf", "Notas/ação.txt"]);
    expect(await zip.file("Comprovantes/a (2).pdf")!.async("string")).toBe("2");
  });
});

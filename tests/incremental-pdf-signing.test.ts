import { createHash } from "node:crypto";
import forge from "node-forge";
import { PDFArray, PDFDict, PDFDocument, PDFName } from "pdf-lib";
import { P12Signer } from "@signpdf/signer-p12";
import { describe, expect, it } from "vitest";
import { countExistingSignatures, signPdfIncrementally } from "../electron/main/services/incrementalPdfSigning";
import { makeTestPfx } from "./helpers/testCertificate";

// Confere cada assinatura do PDF: o trecho assinado (ByteRange) bate com o
// messageDigest do CMS e a assinatura RSA confere com o certificado.
function verifySignatures(pdf: Buffer): Array<{ coversWholeFile: boolean; signer: string }> {
  const text = pdf.toString("latin1");
  return [...text.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)].map((match) => {
    const range = match.slice(1).map(Number);
    const signed = Buffer.concat([pdf.subarray(range[0], range[0] + range[1]), pdf.subarray(range[2], range[2] + range[3])]);
    // O espaco reservado sobra com zeros no fim: o leitor DER para no tamanho real.
    const hex = text.slice(range[0] + range[1] + 1, range[2] - 1);
    const p7 = forge.pkcs7.messageFromAsn1((forge.asn1.fromDer as unknown as (bytes: string, options: { parseAllBytes: boolean }) => forge.asn1.Asn1)(forge.util.hexToBytes(hex), { parseAllBytes: false })) as forge.pkcs7.PkcsSignedData & { rawCapture: { authenticatedAttributes: forge.asn1.Asn1[]; signature: string } };
    const attrs = p7.rawCapture.authenticatedAttributes;
    const digestAttr = attrs.find((attr) => forge.asn1.derToOid((attr.value as forge.asn1.Asn1[])[0].value as string) === forge.pki.oids.messageDigest)!;
    const digest = Buffer.from(((digestAttr.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0].value as string, "binary").toString("hex");
    expect(digest).toBe(createHash("sha256").update(signed).digest("hex"));
    const set = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
    const md = forge.md.sha256.create().update(forge.asn1.toDer(set).getBytes());
    const certificate = p7.certificates[0];
    expect((certificate.publicKey as forge.pki.rsa.PublicKey).verify(md.digest().getBytes(), p7.rawCapture.signature)).toBe(true);
    return { coversWholeFile: range[2] + range[3] === pdf.length, signer: String(certificate.subject.getField("CN")?.value) };
  });
}

async function contract(useObjectStreams: boolean, pages = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let index = 0; index < pages; index += 1) doc.addPage([595, 842]).drawText(`Contrato de compra e venda - pagina ${index + 1}`, { x: 50, y: 800, size: 12 });
  return Buffer.from(await doc.save({ useObjectStreams }));
}

const stamp = (pageIndex: number) => ({
  pageIndex,
  rect: { x: 330, y: 120, width: 200, height: 62 },
  lines: ["Assinado digitalmente por", "VILLA COFFEE COMERCIO E EXP. LTDA", "CNPJ 44.963.370/0005-23", "em 03/12/2026, 10:00 (ICP-Brasil)"],
  linkText: "Verifique em validar.iti.gov.br",
  linkUrl: "https://validar.iti.gov.br/"
});

describe("assinatura incremental de contrato recebido", () => {
  // O P12Signer consome o certificado ao assinar: um assinador novo a cada assinatura (como no sistema).
  const villaPfx = makeTestPfx("44963370000523", "v");
  const details = { reason: "Contrato recebido", location: "Monte Santo de Minas/MG", name: "VILLA COFFEE COMERCIO E EXP. LTDA", get signer() { return new P12Signer(villaPfx, { passphrase: "v" }); } };

  for (const useObjectStreams of [false, true]) {
    it(`assina PDF sem assinatura (${useObjectStreams ? "xref compactada" : "xref comum"}) sem mexer nos bytes originais`, async () => {
      const original = await contract(useObjectStreams);
      expect(countExistingSignatures(original)).toBe(0);
      const signed = await signPdfIncrementally(original, stamp(1), details);
      // O arquivo original continua inteiro no comeco do assinado.
      expect(signed.subarray(0, original.length).equals(original)).toBe(true);
      expect(verifySignatures(signed)).toEqual([{ coversWholeFile: true, signer: "VILLA COFFEE COMERCIO E EXP LTDA:44963370000523" }]);
      // Outro leitor (pdf-lib) abre o PDF e acha o campo de assinatura e o link na pagina 2.
      const reread = await PDFDocument.load(signed);
      expect(reread.getPageCount()).toBe(2);
      const annots = reread.getPage(1).node.lookup(PDFName.of("Annots"), PDFArray);
      const subtypes = annots.asArray().map((ref) => String((reread.context.lookup(ref) as PDFDict).get(PDFName.of("Subtype"))));
      expect(subtypes).toEqual(["/Widget", "/Link"]);
      expect(signed.toString("latin1")).toContain("(https://validar.iti.gov.br/)");
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const loaded = await pdfjs.getDocument({ data: new Uint8Array(signed), isEvalSupported: false }).promise;
      const annotations = await (await loaded.getPage(2)).getAnnotations();
      expect(annotations.map((annotation: { fieldType?: string; url?: string }) => annotation.fieldType ?? annotation.url).sort()).toEqual(["Sig", "https://validar.iti.gov.br/"]);
      await loaded.destroy();
    }, 60_000);
  }

  it("contrato ja assinado pela outra empresa: a assinatura dela continua valida e a nossa entra depois", async () => {
    // A outra empresa assina primeiro (por atualizacao incremental tambem).
    const otherCompany = new P12Signer(makeTestPfx("11222333000144", "o"), { passphrase: "o" });
    const signedByOther = await signPdfIncrementally(await contract(true), stamp(0), { reason: details.reason, location: details.location, name: "OUTRA EMPRESA", signer: otherCompany });
    expect(countExistingSignatures(signedByOther)).toBe(1);

    const signedByBoth = await signPdfIncrementally(signedByOther, { ...stamp(1), rect: { x: 60, y: 120, width: 200, height: 62 } }, details);
    expect(signedByBoth.subarray(0, signedByOther.length).equals(signedByOther)).toBe(true);
    const signatures = verifySignatures(signedByBoth);
    expect(signatures).toHaveLength(2);
    // A primeira continua valida (cobre so a versao dela); a nossa cobre o arquivo todo.
    expect(signatures[0]).toEqual({ coversWholeFile: false, signer: "VILLA COFFEE COMERCIO E EXP LTDA:11222333000144" });
    expect(signatures[1]).toEqual({ coversWholeFile: true, signer: "VILLA COFFEE COMERCIO E EXP LTDA:44963370000523" });
    const reread = await PDFDocument.load(signedByBoth);
    const form = reread.context.lookup(reread.catalog.get(PDFName.of("AcroForm")), PDFDict);
    expect(reread.context.lookup(form.get(PDFName.of("Fields")), PDFArray).size()).toBe(2);
    // Leitor independente (pdf.js, o mesmo do Firefox): abre e ve as duas assinaturas e o link.
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loaded = await pdfjs.getDocument({ data: new Uint8Array(signedByBoth), isEvalSupported: false }).promise;
    const firstPage = await (await loaded.getPage(1)).getAnnotations();
    const secondPage = await (await loaded.getPage(2)).getAnnotations();
    expect(firstPage.filter((annotation: { fieldType?: string }) => annotation.fieldType === "Sig")).toHaveLength(1);
    expect(secondPage.filter((annotation: { fieldType?: string }) => annotation.fieldType === "Sig")).toHaveLength(1);
    expect(secondPage.some((annotation: { url?: string }) => annotation.url === "https://validar.iti.gov.br/")).toBe(true);
    await loaded.destroy();
  }, 60_000);

  it("recusa arquivo que nao e PDF e pagina inexistente", async () => {
    await expect(signPdfIncrementally(Buffer.from("nao sou pdf"), stamp(0), details)).rejects.toThrow(/PDF/);
    await expect(signPdfIncrementally(await contract(false, 1), stamp(3), details)).rejects.toThrow(/Pagina/);
  }, 60_000);
});

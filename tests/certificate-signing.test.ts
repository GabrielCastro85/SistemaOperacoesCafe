import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { certificateStampLines, getCertificate, listCertificates, readPfxCertificate, removeCertificate, saveCertificate, signPdfWithCertificate } from "../electron/main/services/certificateSigning";

const tempDirs: string[] = [];
const legalEntityId = "33333333-3333-4333-8333-333333333331";

// Certificado de teste no formato ICP-Brasil ("NOME:CNPJ" no CN), gerado na hora.
export function makeTestPfx(cnpj: string, password: string, validDays = 365): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + validDays * 86_400_000);
  const attrs = [{ name: "commonName", value: `VILLA COFFEE COMERCIO E EXP LTDA:${cnpj}` }, { name: "countryName", value: "BR" }];
  cert.setSubject(attrs);
  cert.setIssuer([{ name: "commonName", value: "AC TESTE" }, { name: "countryName", value: "BR" }]);
  cert.setExtensions([{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true, nonRepudiation: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des" });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary");
}

beforeAll(() => {
  process.env.CERTIFICATE_ENCRYPTION_KEY = "chave-de-teste-dos-certificados-0123456789";
});

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("certificado digital A1", () => {
  it("le o .pfx, guarda criptografado e assina o PDF com assinatura valida", async () => {
    const settingsDir = mkdtempSync(join(tmpdir(), "operacoes-certificados-"));
    tempDirs.push(settingsDir);
    const pfx = makeTestPfx("44963370000523", "senha123");

    expect(readPfxCertificate(pfx, "senha123")).toMatchObject({ subjectName: "VILLA COFFEE COMERCIO E EXP LTDA:44963370000523", cnpj: "44963370000523", issuerName: "AC TESTE" });
    expect(() => readPfxCertificate(pfx, "errada")).toThrow(/senha/);
    // Certificado de outra empresa e' recusado.
    expect(() => saveCertificate(settingsDir, { legalEntityId, pfx, password: "senha123", expectedCnpj: "44963370000280", uploadedBy: null })).toThrow(/CNPJ 44\.963\.370\/0005-23/);

    const info = saveCertificate(settingsDir, { legalEntityId, pfx, password: "senha123", expectedCnpj: "44.963.370/0005-23", uploadedBy: "gabriel" });
    expect(info.cnpj).toBe("44963370000523");
    expect(listCertificates(settingsDir).map((item) => item.legalEntityId)).toEqual([legalEntityId]);
    // Nada da senha nem do arquivo fica legivel no disco.
    const storedText = readFileSync(join(settingsDir, "certificates", readdirSync(join(settingsDir, "certificates"))[0]), "utf8");
    expect(storedText).not.toContain("senha123");
    expect(storedText).not.toContain(pfx.toString("base64").slice(0, 40));

    const doc = await PDFDocument.create();
    doc.addPage([595, 842]).drawText("Confirmacao de teste", { x: 50, y: 800 });
    const signed = await signPdfWithCertificate(settingsDir, legalEntityId, await doc.save(), { reason: "Confirmacao VCES 0001", location: "IUNA/ES" });

    // Confere a assinatura: o hash do ByteRange bate com o messageDigest do CMS
    // e a assinatura RSA confere com o certificado.
    const text = signed.toString("latin1");
    const range = text.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/)!.slice(1).map(Number);
    const signedData = Buffer.concat([signed.subarray(range[0], range[0] + range[1]), signed.subarray(range[2], range[2] + range[3])]);
    const contentsHex = text.slice(range[0] + range[1] + 1, range[2] - 1).replace(/0+$/, "");
    const p7 = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(forge.util.hexToBytes(contentsHex.length % 2 ? `${contentsHex}0` : contentsHex))) as forge.pkcs7.PkcsSignedData & { rawCapture: { authenticatedAttributes: forge.asn1.Asn1[]; signature: string } };
    const attrs = p7.rawCapture.authenticatedAttributes;
    const digestAttr = attrs.find((attr) => forge.asn1.derToOid((attr.value as forge.asn1.Asn1[])[0].value as string) === forge.pki.oids.messageDigest)!;
    const messageDigest = Buffer.from(((digestAttr.value as forge.asn1.Asn1[])[1].value as forge.asn1.Asn1[])[0].value as string, "binary").toString("hex");
    expect(messageDigest).toBe(createHash("sha256").update(signedData).digest("hex"));
    const setAsn1 = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attrs);
    const attrsDigest = forge.md.sha256.create().update(forge.asn1.toDer(setAsn1).getBytes());
    expect((p7.certificates[0].publicKey as forge.pki.rsa.PublicKey).verify(attrsDigest.digest().getBytes(), p7.rawCapture.signature)).toBe(true);
    expect(text).toContain("/SubFilter /adbe.pkcs7.detached");

    expect(certificateStampLines(info, new Date("2026-12-02T15:30:00-03:00"))).toEqual([
      "Assinado digitalmente por", "VILLA COFFEE COMERCIO E EXP LTDA", "CNPJ 44.963.370/0005-23", "em 02/12/2026, 15:30 (ICP-Brasil)"
    ]);
    removeCertificate(settingsDir, legalEntityId);
    expect(getCertificate(settingsDir, legalEntityId)).toBeNull();
  }, 60_000);

  it("recusa certificado vencido", () => {
    const settingsDir = mkdtempSync(join(tmpdir(), "operacoes-certificados-"));
    tempDirs.push(settingsDir);
    expect(() => saveCertificate(settingsDir, { legalEntityId, pfx: makeTestPfx("44963370000523", "x", -2), password: "x", expectedCnpj: null, uploadedBy: null })).toThrow(/venceu/);
  }, 60_000);
});

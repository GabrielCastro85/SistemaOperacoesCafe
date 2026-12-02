import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import forge from "node-forge";
import { PDFDocument } from "pdf-lib";
import { SignPdf } from "@signpdf/signpdf";
import { P12Signer } from "@signpdf/signer-p12";
import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";

// Certificado digital A1 (.pfx) de cada empresa propria, para assinar a
// confirmacao de negocio ao emitir. O arquivo e a senha ficam criptografados
// (AES-256-GCM) numa pasta do motor; a chave vem do ambiente do servidor
// (CERTIFICATE_ENCRYPTION_KEY, ou um dos segredos que o servidor ja tem).

export interface CertificateInfo {
  legalEntityId: string;
  subjectName: string;
  cnpj: string | null;
  issuerName: string;
  validFrom: string;
  validTo: string;
  uploadedAt: string;
  uploadedBy: string | null;
}

interface StoredCertificate extends CertificateInfo {
  version: 1;
  pfx: EncryptedBlob;
  password: EncryptedBlob;
}

interface EncryptedBlob { iv: string; tag: string; data: string }

function encryptionKey(): Buffer {
  const secret = process.env.CERTIFICATE_ENCRYPTION_KEY || process.env.COLLECTOR_INGEST_SECRET || process.env.BOOTSTRAP_SECRET;
  if (!secret || secret.length < 24) throw new Error("A chave para guardar certificados nao esta configurada no servidor.");
  return createHash("sha256").update(`graonex-certificados:${secret}`).digest();
}

function encrypt(value: Buffer): EncryptedBlob {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(value), cipher.final()]);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

function decrypt(blob: EncryptedBlob): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(blob.iv, "base64"));
  decipher.setAuthTag(Buffer.from(blob.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(blob.data, "base64")), decipher.final()]);
}

// Le o .pfx com a senha e devolve nome, CNPJ (ICP-Brasil: "NOME:CNPJ" no CN ou
// OID 2.16.76.1.3.3 no SAN) e validade. Erro claro se a senha estiver errada
// ou se o arquivo nao tiver a chave privada.
export function readPfxCertificate(pfx: Buffer, password: string): Omit<CertificateInfo, "legalEntityId" | "uploadedAt" | "uploadedBy"> {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(pfx.toString("binary")));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch {
    throw new Error("Nao foi possivel abrir o certificado: confira a senha e se o arquivo e .pfx/.p12.");
  }
  const keyBags = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [])
  ];
  if (!keyBags.some((bag) => bag.key)) throw new Error("O arquivo nao tem a chave privada do certificado (exporte com \"Sim, exportar a chave privada\").");
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  // O certificado do titular e' o que nao assina outros (nao e' AC).
  const certificates = certBags.map((bag) => bag.cert).filter((cert): cert is forge.pki.Certificate => Boolean(cert));
  const certificate = certificates.find((cert) => {
    const basic = cert.getExtension("basicConstraints") as { cA?: boolean } | null;
    return !basic?.cA;
  }) ?? certificates[0];
  if (!certificate) throw new Error("Certificado nao encontrado dentro do arquivo.");
  const subjectName = String(certificate.subject.getField("CN")?.value ?? "");
  const issuerName = String(certificate.issuer.getField("CN")?.value ?? "");
  return {
    subjectName,
    cnpj: certificateCnpj(certificate, subjectName),
    issuerName,
    validFrom: certificate.validity.notBefore.toISOString(),
    validTo: certificate.validity.notAfter.toISOString()
  };
}

function certificateCnpj(certificate: forge.pki.Certificate, subjectName: string): string | null {
  const fromName = subjectName.match(/:(\d{14})\s*$/)?.[1];
  if (fromName) return fromName;
  const san = certificate.getExtension("subjectAltName") as { value?: string } | null;
  const raw = san?.value ?? "";
  // otherName 2.16.76.1.3.3 (CNPJ) -> o valor e' uma sequencia de 14 digitos.
  const oid = forge.asn1.oidToDer("2.16.76.1.3.3").getBytes();
  const at = raw.indexOf(oid);
  if (at >= 0) {
    const digits = raw.slice(at + oid.length).match(/\d{14}/)?.[0];
    if (digits) return digits;
  }
  return null;
}

function certificatesDir(settingsDir: string): string {
  return join(settingsDir, "certificates");
}

function certificateFile(settingsDir: string, legalEntityId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(legalEntityId)) throw new Error("Empresa invalida.");
  return join(certificatesDir(settingsDir), `${legalEntityId}.json`);
}

export function saveCertificate(settingsDir: string, input: { legalEntityId: string; pfx: Buffer; password: string; expectedCnpj: string | null; uploadedBy: string | null }): CertificateInfo {
  const info = readPfxCertificate(input.pfx, input.password);
  const expected = (input.expectedCnpj ?? "").replace(/\D/g, "");
  if (expected && info.cnpj && info.cnpj !== expected) {
    throw new Error(`Este certificado e do CNPJ ${formatCnpj(info.cnpj)}, mas a empresa e ${formatCnpj(expected)}. Envie o certificado da empresa certa.`);
  }
  if (new Date(info.validTo).getTime() < Date.now()) throw new Error(`Este certificado venceu em ${info.validTo.slice(0, 10).split("-").reverse().join("/")}.`);
  const stored: StoredCertificate = {
    version: 1,
    ...info,
    legalEntityId: input.legalEntityId,
    uploadedAt: new Date().toISOString(),
    uploadedBy: input.uploadedBy,
    pfx: encrypt(input.pfx),
    password: encrypt(Buffer.from(input.password, "utf8"))
  };
  mkdirSync(certificatesDir(settingsDir), { recursive: true });
  writeFileSync(certificateFile(settingsDir, input.legalEntityId), JSON.stringify(stored), { mode: 0o600 });
  return publicInfo(stored);
}

export function removeCertificate(settingsDir: string, legalEntityId: string): void {
  const file = certificateFile(settingsDir, legalEntityId);
  if (existsSync(file)) rmSync(file);
}

export function listCertificates(settingsDir: string): CertificateInfo[] {
  const dir = certificatesDir(settingsDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".json")).flatMap((name) => {
    try { return [publicInfo(JSON.parse(readFileSync(join(dir, name), "utf8")) as StoredCertificate)]; } catch { return []; }
  });
}

export function getCertificate(settingsDir: string, legalEntityId: string): CertificateInfo | null {
  const file = certificateFile(settingsDir, legalEntityId);
  if (!existsSync(file)) return null;
  return publicInfo(JSON.parse(readFileSync(file, "utf8")) as StoredCertificate);
}

function publicInfo(stored: StoredCertificate): CertificateInfo {
  const { legalEntityId, subjectName, cnpj, issuerName, validFrom, validTo, uploadedAt, uploadedBy } = stored;
  return { legalEntityId, subjectName, cnpj, issuerName, validFrom, validTo, uploadedAt, uploadedBy };
}

// Assina o PDF (PAdES, adbe.pkcs7.detached) com o certificado da empresa. A
// marca visivel ("Assinado digitalmente por...") e' desenhada pelo gerador do
// PDF; aqui fica so a assinatura criptografica.
export async function signPdfWithCertificate(settingsDir: string, legalEntityId: string, pdfBytes: Uint8Array, details: { reason: string; location: string }): Promise<Buffer> {
  const file = certificateFile(settingsDir, legalEntityId);
  if (!existsSync(file)) throw new Error("Esta empresa nao tem certificado digital cadastrado.");
  const stored = JSON.parse(readFileSync(file, "utf8")) as StoredCertificate;
  if (new Date(stored.validTo).getTime() < Date.now()) throw new Error(`O certificado digital desta empresa venceu em ${stored.validTo.slice(0, 10).split("-").reverse().join("/")}. Envie o certificado novo em Configuracoes > Certificados digitais.`);
  const pfx = decrypt(stored.pfx);
  const password = decrypt(stored.password).toString("utf8");
  const pdfDoc = await PDFDocument.load(pdfBytes);
  pdflibAddPlaceholder({
    pdfDoc,
    reason: details.reason,
    contactInfo: "",
    name: stored.subjectName,
    location: details.location,
    signatureLength: 16384,
    appName: "Graonex"
  });
  const withPlaceholder = await pdfDoc.save({ useObjectStreams: false });
  const signer = new P12Signer(pfx, { passphrase: password });
  return new SignPdf().sign(Buffer.from(withPlaceholder), signer);
}

// Assinador do certificado da empresa, para quem monta o PDF por conta propria
// (ex.: contrato recebido, assinado por atualizacao incremental).
export function loadCertificateSigner(settingsDir: string, legalEntityId: string): { signer: P12Signer; info: CertificateInfo } {
  const file = certificateFile(settingsDir, legalEntityId);
  if (!existsSync(file)) throw new Error("Esta empresa nao tem certificado digital cadastrado (Configuracoes > Certificados digitais).");
  const stored = JSON.parse(readFileSync(file, "utf8")) as StoredCertificate;
  if (new Date(stored.validTo).getTime() < Date.now()) throw new Error(`O certificado digital desta empresa venceu em ${stored.validTo.slice(0, 10).split("-").reverse().join("/")}. Envie o certificado novo em Configuracoes > Certificados digitais.`);
  const signer = new P12Signer(decrypt(stored.pfx), { passphrase: decrypt(stored.password).toString("utf8") });
  return { signer, info: publicInfo(stored) };
}

export function certificateStampLines(info: CertificateInfo, signedAt: Date): string[] {
  const name = info.subjectName.replace(/:\d{11,14}\s*$/, "");
  const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(signedAt);
  return [
    "Assinado digitalmente por",
    name,
    ...(info.cnpj ? [`CNPJ ${formatCnpj(info.cnpj)}`] : []),
    `em ${when} (ICP-Brasil)`
  ];
}

function formatCnpj(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length === 14 ? `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}` : value;
}

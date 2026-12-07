import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { certificateStampLines, type CertificateInfo } from "./certificateSigning.js";
import { signPdfIncrementally, type IncrementalStamp } from "./incrementalPdfSigning.js";
import type { Signer } from "@signpdf/utils";
import { currencyInWords } from "../../../src/shared/utils/currencyInWords.js";
import { addGraonexPdfFooter, GRAONEX_GENERATED_BY } from "./generatedDocumentBranding.js";

interface Party {
  legalName: string;
  cnpj: string;
  stateRegistration?: string;
  address: string;
}

export interface DiscountLetterPdfInput {
  number: string;
  date: string;
  place: string;
  issuer: string;
  logo?: { bytes: Uint8Array; type: "png" | "jpg" };
  grantor: Party;
  beneficiary: Party;
  bilateral: boolean;
  references: readonly string[];
  notes: readonly { number: string; series: string; accessKey?: string; coveredMilliSacks: number; discountCents: number }[];
  reasons: readonly string[];
  explanation?: string;
  application: string;
  deferredApplication: boolean;
  applicationDetails?: string;
  centsPerSack?: number;
  totals: { totalCents: number; originalCents: number; previousDiscountCents: number; adjustedCents: number; coveredMilliSacks: number };
  showAmounts: boolean;
}

const brl = new Intl.NumberFormat("pt-BR", { currency: "BRL", style: "currency" });
const sacks = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const money = (cents: number) => brl.format(cents / 100).replace(/\s/g, " ");
const weight = (milliSacks: number) => sacks.format(milliSacks / 1000);
// CNPJ ou CPF (carta manual com produtor pessoa fisica), ja com o rotulo.
function formatTaxId(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 14) return `CNPJ ${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  if (digits.length === 11) return `CPF ${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  return `CNPJ ${value}`;
}

export async function buildDiscountLetterPdf(input: DiscountLetterPdfInput) {
  const document = await PDFDocument.create();
  document.setTitle(`Carta de Deságio ${input.number}`);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const margin = 44;
  const pageSize: [number, number] = [595.28, 841.89];
  const color = rgb(0.12, 0.25, 0.20);
  let page = document.addPage(pageSize);
  let y = page.getHeight() - margin;
  const width = page.getWidth() - 2 * margin;

  function reserve(height: number) {
    if (y - height >= 50) return;
    page = document.addPage(pageSize);
    y = page.getHeight() - margin;
    page.drawText(`Carta de Deságio ${input.number} · continuação`, { x: margin, y: y - 10, font: bold, size: 10, color });
    y -= 24;
  }

  function text(value: string, heading = false, size = 10.5) {
    const typeface = heading ? bold : font;
    const printable = Array.from(value.normalize("NFC"), (character) => {
      if (/\s/u.test(character)) return " ";
      try {
        typeface.encodeText(character);
        return character;
      } catch {
        return "?";
      }
    }).join("");
    let line = "";
    const drawLine = () => {
      reserve(size + 4);
      page.drawText(line, { x: margin, y: y - size, font: typeface, size, color });
      y -= size + 4;
    };
    for (const word of printable.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (typeface.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) drawLine();
      line = "";
      for (const character of word) {
        if (typeface.widthOfTextAtSize(line + character, size) > width) {
          drawLine();
          line = "";
        }
        line += character;
      }
    }
    if (line) drawLine();
  }

  function section(title: string) {
    reserve(34);
    y -= 10;
    text(title, true);
  }

  function party(role: string, company: Party) {
    section(`${role} — ${company.legalName}`);
    text([formatTaxId(company.cnpj), company.stateRegistration && `IE ${company.stateRegistration}`, company.address].filter(Boolean).join("  |  "));
  }

  if (input.logo) {
    const image = input.logo.type === "png" ? await document.embedPng(input.logo.bytes) : await document.embedJpg(input.logo.bytes);
    const dimensions = image.scaleToFit(115, 40);
    page.drawImage(image, { x: margin, y: y - dimensions.height, ...dimensions });
    y -= dimensions.height + 7;
  }
  text(input.issuer, true);
  text("CARTA DE DESÁGIO", true, 22);
  text(`${input.number}  |  ${input.place}, ${input.date}`);
  party("Concedente", input.grantor);
  party("Beneficiário", input.beneficiary);
  if (input.references.length) {
    section("Fechamentos comerciais");
    for (const reference of input.references) text(reference);
  }
  section("Notas fiscais abrangidas");
  for (const note of input.notes) {
    reserve(32);
    text(`NF-e ${note.number} · série ${note.series} · ${weight(note.coveredMilliSacks)} sc · ${money(note.discountCents)}`);
    if (note.accessKey) text(`Chave ${note.accessKey}`, false, 9);
  }
  section("Deságio");
  const amount = money(input.totals.totalCents);
  const words = currencyInWords(input.totals.totalCents);
  text(`${weight(input.totals.coveredMilliSacks)} sc · ${input.centsPerSack === undefined
    ? "Valor total" : `${money(input.centsPerSack)} por saca`} · ${amount} (${words})`, true);
  if (input.showAmounts) {
    text(`Valor original ${money(input.totals.originalCents)} · Deságios anteriores ${money(input.totals.previousDiscountCents)}`);
    text(`Valor comercial ajustado ${money(input.totals.adjustedCents)}`);
  }
  if (input.explanation) text(input.explanation);
  section("Aplicação");
  text(input.deferredApplication
    ? "A forma de aplicação do abatimento será definida posteriormente mediante acordo entre as partes."
    : input.application);
  if (input.applicationDetails) text(input.applicationDetails);
  reserve(input.bilateral ? 380 : 265);
  section("Declaração comercial");
  const declaration = input.bilateral
    ? "As empresas acima identificadas concordam expressamente com o abatimento"
    : "A concedente acima identificada autoriza expressamente a beneficiária a realizar o abatimento";
  text(`${declaration} no valor de ${amount} (${words}), referente às operações identificadas neste documento, em razão de ${input.reasons.join("; ")}.`);
  y -= 5;
  text("O abatimento fica limitado ao valor e às operações expressamente identificados nesta Carta de Deságio. As demais condições comerciais permanecem em vigor, salvo acordo expresso entre as partes.");
  y -= 5;
  text("Este documento formaliza o ajuste comercial e financeiro, sem substituir os documentos fiscais eventualmente exigidos pela legislação aplicável.");

  reserve(input.bilateral ? 256 : 140);
  section("Assinaturas");
  const signatureSlots = [];
  // Cada parte: espaco do carimbo da assinatura digital e, logo abaixo, a linha
  // de assinatura com o nome e o CNPJ de quem assina (serve tambem para assinar a mao).
  const signatureWidth = Math.min(width, 330);
  const signers: [string, Party][] = input.bilateral
    ? [["Concedente", input.grantor], ["Beneficiário", input.beneficiary]]
    : [["Concedente", input.grantor]];
  for (const [role, signer] of signers) {
    text(role, true, 9);
    signatureSlots.push({ pageIndex: document.getPageCount() - 1, rect: { x: margin, y: y - 65, width: signatureWidth, height: 62 } });
    y -= 66;
    y -= 12;
    page.drawLine({ start: { x: margin, y }, end: { x: margin + signatureWidth, y }, thickness: 0.8, color });
    y -= 3;
    text(signer.legalName, true, 9);
    text(formatTaxId(signer.cnpj), false, 8.5);
    y -= 8;
  }
  await addGraonexPdfFooter(document, font, { text: GRAONEX_GENERATED_BY, textSize: 7.2, iconSize: 15, opacity: 0.78 });
  return { bytes: await document.save({ useObjectStreams: false }), signatureSlots };
}

export async function signDiscountLetterPdf(
  current: Buffer,
  slot: Pick<IncrementalStamp, "pageIndex" | "rect">,
  party: Party,
  certificate: { info: CertificateInfo; signer: Signer },
  place: string,
  signedAt: Date
): Promise<Buffer> {
  const cnpj = party.cnpj.replace(/\D/g, "");
  if (cnpj.length !== 14 || certificate.info.cnpj?.replace(/\D/g, "") !== cnpj) {
    throw new Error("O CNPJ do certificado deve corresponder ao CNPJ da parte signatária.");
  }

  return signPdfIncrementally(current, {
    ...slot,
    lines: certificateStampLines(certificate.info, signedAt).map((line) => line.replace(/ \(ICP-Brasil\)$/, "")),
    linkText: "Verificar assinatura no VALIDAR",
    linkUrl: "https://validar.iti.gov.br/"
  }, { name: certificate.info.subjectName, location: place, reason: "Carta de Deságio", signer: certificate.signer, signingTime: signedAt });
}

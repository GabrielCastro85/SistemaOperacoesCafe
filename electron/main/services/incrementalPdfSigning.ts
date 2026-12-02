import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, type PDFObject, PDFRef, PDFString, StandardFonts } from "pdf-lib";
import { SignPdf } from "@signpdf/signpdf";
import type { Signer } from "@signpdf/utils";

// Assina um PDF recebido (contrato de outra empresa) por ATUALIZACAO
// INCREMENTAL: os bytes do arquivo original ficam intactos e tudo o que e' novo
// (carimbo visivel, campo de assinatura, link do validador, nova revisao da
// pagina e do formulario, tabela xref) vai depois do %%EOF. Assim as
// assinaturas que o PDF ja tinha continuam validas. Reescrever o arquivo
// (pdf-lib save) invalidaria a assinatura da outra empresa.

export interface IncrementalStamp {
  pageIndex: number;
  // Retangulo em pontos do PDF, origem no canto inferior esquerdo da pagina.
  rect: { x: number; y: number; width: number; height: number };
  lines: string[];
  linkText: string;
  linkUrl: string;
}

const SIGNATURE_BYTES = 16384;
const BYTE_RANGE_PLACEHOLDER = "/ByteRange [0 /********** /********** /**********]";

export function countExistingSignatures(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/ByteRange\s*\[/g) ?? []).length;
}

export async function signPdfIncrementally(original: Buffer, stamp: IncrementalStamp, details: { reason: string; location: string; name: string; signer: Signer; signingTime?: Date }): Promise<Buffer> {
  if (!original.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new Error("O arquivo nao e' um PDF.");
  const doc = await PDFDocument.load(original, { updateMetadata: false, ignoreEncryption: true });
  if (doc.context.trailerInfo.Encrypt) throw new Error("PDF protegido por senha: peça o arquivo sem senha para assinar.");
  const pages = doc.getPages();
  const page = pages[stamp.pageIndex];
  if (!page) throw new Error("Pagina escolhida para a assinatura nao existe no PDF.");
  const context = doc.context;
  const signingTime = details.signingTime ?? new Date();

  // Estrutura atual do arquivo: onde esta a ultima tabela xref, se ela e'
  // compactada (xref stream) e quantos numeros de objeto ja existem (/Size).
  const originalText = original.toString("latin1");
  const prevStartXref = Number(originalText.slice(originalText.lastIndexOf("startxref") + 9).trim().split(/\s+/)[0]);
  if (!Number.isFinite(prevStartXref) || prevStartXref <= 0) throw new Error("Nao foi possivel ler a estrutura do PDF (startxref).");
  const usesXrefStream = !originalText.slice(prevStartXref, prevStartXref + 4).startsWith("xref");
  const previousSize = Number(originalText.slice(prevStartXref).match(/\/Size\s+(\d+)/)?.[1] ?? 0);
  // O pdf-lib nao conta os numeros dos pacotes de objetos (ObjStm) nem da
  // propria xref stream: sem isso os objetos novos reaproveitariam esses
  // numeros e corromperiam o PDF. Os novos comecam depois do /Size.
  context.largestObjectNumber = Math.max(context.largestObjectNumber, previousSize - 1);

  const written = new Map<number, PDFObject>();
  const rewrite = (ref: PDFRef, object: PDFObject): void => { written.set(ref.objectNumber, object); };

  // 1) Aparencia do carimbo (Form XObject) com as fontes padrao do PDF.
  const metricsDoc = await PDFDocument.create();
  const regular = await metricsDoc.embedFont(StandardFonts.Helvetica);
  const bold = await metricsDoc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = stamp.rect;
  const lineCount = stamp.lines.length + 1;
  const fontSize = Math.max(4.5, Math.min(7.5, (height - 8) / (lineCount * 1.35)));
  const lineGap = fontSize * 1.35;
  const fit = (text: string, font: typeof regular, size: number): string => {
    let value = winAnsi(text);
    while (value.length > 1 && font.widthOfTextAtSize(value, size) > width - 10) value = `${value.slice(0, -2)}…`;
    return value;
  };
  const ops: string[] = [
    "q", "0.93 0.97 0.94 rg", `0 0 ${num(width)} ${num(height)} re f`,
    "0.035 0.36 0.24 RG 0.7 w", `0.35 0.35 ${num(width - 0.7)} ${num(height - 0.7)} re S`, "BT"
  ];
  let cursor = height - 4 - fontSize;
  stamp.lines.forEach((line, index) => {
    const isName = index === 1;
    const size = isName ? fontSize * 1.08 : fontSize;
    const color = index === 0 ? "0.035 0.36 0.24 rg" : "0.12 0.1 0.08 rg";
    ops.push(color, `/${isName ? "F2" : "F1"} ${num(size)} Tf`, `1 0 0 1 5 ${num(cursor)} Tm`, `(${escapePdfString(fit(line, isName ? bold : regular, size))}) Tj`);
    cursor -= lineGap;
  });
  const linkText = fit(stamp.linkText, regular, fontSize);
  const linkY = cursor;
  ops.push("0.06 0.32 0.6 rg", `/F1 ${num(fontSize)} Tf`, `1 0 0 1 5 ${num(linkY)} Tm`, `(${escapePdfString(linkText)}) Tj`, "ET");
  const linkWidth = regular.widthOfTextAtSize(linkText, fontSize);
  ops.push("0.06 0.32 0.6 RG 0.4 w", `5 ${num(linkY - 1)} m ${num(5 + linkWidth)} ${num(linkY - 1)} l S`, "Q");
  const fonts = context.obj({
    F1: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" },
    F2: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica-Bold", Encoding: "WinAnsiEncoding" }
  });
  const appearance = context.stream(ops.join("\n"), { Type: "XObject", Subtype: "Form", BBox: [0, 0, width, height], Resources: { Font: fonts } });
  const appearanceRef = context.register(appearance);
  written.set(appearanceRef.objectNumber, appearance);

  // 2) Dicionario da assinatura (com reserva para o @signpdf) - escrito a mao.
  const signatureRef = context.nextRef();
  const signatureText = [
    `<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached ${BYTE_RANGE_PLACEHOLDER}`,
    `/Contents <${"0".repeat(SIGNATURE_BYTES * 2)}>`,
    `/Reason (${escapePdfString(winAnsi(details.reason))}) /Location (${escapePdfString(winAnsi(details.location))})`,
    `/Name (${escapePdfString(winAnsi(details.name))}) /M (${pdfDate(signingTime)}) >>`
  ].join("\n");

  // 3) Campo de assinatura visivel + link para o validador.
  const { x, y } = stamp.rect;
  const existingFields = acroFormFields(doc);
  const widget = context.obj({
    Type: "Annot", Subtype: "Widget", FT: "Sig", F: 132,
    Rect: [x, y, x + width, y + height],
    T: PDFString.of(`Assinatura ${existingFields + 1}`),
    V: signatureRef, P: page.ref,
    AP: { N: appearanceRef }
  });
  const widgetRef = context.register(widget);
  written.set(widgetRef.objectNumber, widget);
  const link = context.obj({
    Type: "Annot", Subtype: "Link", F: 4, Border: [0, 0, 0],
    Rect: [x + 3, y + linkY - 3, x + 7 + linkWidth, y + linkY + fontSize + 1],
    A: { Type: "Action", S: "URI", URI: PDFString.of(stamp.linkUrl) }
  });
  const linkRef = context.register(link);
  written.set(linkRef.objectNumber, link);

  // 4) Nova revisao da pagina (lista de anotacoes) e do formulario (AcroForm).
  const annots = page.node.get(PDFName.of("Annots"));
  if (annots instanceof PDFRef) {
    const array = context.lookup(annots, PDFArray);
    array.push(widgetRef);
    array.push(linkRef);
    rewrite(annots, array);
  } else if (annots instanceof PDFArray) {
    annots.push(widgetRef);
    annots.push(linkRef);
    rewrite(page.ref, page.node);
  } else {
    page.node.set(PDFName.of("Annots"), context.obj([widgetRef, linkRef]));
    rewrite(page.ref, page.node);
  }
  const catalogRef = context.trailerInfo.Root as PDFRef;
  const catalog = context.lookup(catalogRef, PDFDict);
  const acroEntry = catalog.get(PDFName.of("AcroForm"));
  const addField = (form: PDFDict): void => {
    const fields = form.get(PDFName.of("Fields"));
    if (fields instanceof PDFRef) {
      const array = context.lookup(fields, PDFArray);
      array.push(widgetRef);
      rewrite(fields, array);
    } else if (fields instanceof PDFArray) {
      fields.push(widgetRef);
    } else {
      form.set(PDFName.of("Fields"), context.obj([widgetRef]));
    }
    form.set(PDFName.of("SigFlags"), PDFNumber.of(3));
  };
  if (acroEntry instanceof PDFRef) {
    const form = context.lookup(acroEntry, PDFDict);
    addField(form);
    rewrite(acroEntry, form);
  } else if (acroEntry instanceof PDFDict) {
    addField(acroEntry);
    rewrite(catalogRef, catalog);
  } else {
    const form = context.obj({ Fields: [widgetRef], SigFlags: 3 });
    const formRef = context.register(form);
    written.set(formRef.objectNumber, form);
    catalog.set(PDFName.of("AcroForm"), formRef);
    rewrite(catalogRef, catalog);
  }

  // 5) Monta a atualizacao incremental (objetos + xref + trailer).
  const chunks: Buffer[] = [Buffer.from("\n", "latin1")];
  let length = original.length + 1;
  const offsets = new Map<number, number>();
  const push = (part: Buffer): void => { chunks.push(part); length += part.length; };
  const entries = [...written.entries(), [signatureRef.objectNumber, null] as const].sort((a, b) => a[0] - b[0]);
  for (const [objectNumber, object] of entries) {
    offsets.set(objectNumber, length);
    push(Buffer.from(`${objectNumber} 0 obj\n`, "latin1"));
    push(object ? serialize(object) : Buffer.from(signatureText, "latin1"));
    push(Buffer.from("\nendobj\n", "latin1"));
  }

  const trailer = context.trailerInfo;
  const trailerExtras = [
    `/Root ${catalogRef.objectNumber} ${catalogRef.generationNumber} R`,
    trailer.Info instanceof PDFRef ? `/Info ${trailer.Info.objectNumber} ${trailer.Info.generationNumber} R` : "",
    trailer.ID ? `/ID ${serialize(trailer.ID).toString("latin1")}` : "",
    `/Prev ${prevStartXref}`
  ].filter(Boolean).join(" ");

  if (usesXrefStream) {
    const xrefNumber = context.nextRef().objectNumber;
    const size = Math.max(previousSize, xrefNumber + 1);
    offsets.set(xrefNumber, length);
    const numbers = [...offsets.keys()].sort((a, b) => a - b);
    const data = Buffer.alloc(numbers.length * 7);
    numbers.forEach((objectNumber, index) => {
      data.writeUInt8(1, index * 7);
      data.writeUInt32BE(offsets.get(objectNumber)!, index * 7 + 1);
      data.writeUInt16BE(0, index * 7 + 5);
    });
    const xrefStart = length;
    push(Buffer.from(`${xrefNumber} 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] /Index [${subsections(numbers).map(([start, count]) => `${start} ${count}`).join(" ")}] ${trailerExtras} /Length ${data.length} >>\nstream\n`, "latin1"));
    push(data);
    push(Buffer.from(`\nendstream\nendobj\nstartxref\n${xrefStart}\n%%EOF\n`, "latin1"));
  } else {
    const size = Math.max(previousSize, context.largestObjectNumber + 1);
    const numbers = [...offsets.keys()].sort((a, b) => a - b);
    const xrefStart = length;
    const lines = ["xref"];
    for (const [start, count] of subsections(numbers)) {
      lines.push(`${start} ${count}`);
      for (let objectNumber = start; objectNumber < start + count; objectNumber += 1) lines.push(`${String(offsets.get(objectNumber)).padStart(10, "0")} 00000 n `);
    }
    push(Buffer.from(`${lines.join("\n")}\ntrailer\n<< /Size ${size} ${trailerExtras} >>\nstartxref\n${xrefStart}\n%%EOF\n`, "latin1"));
  }

  const unsigned = Buffer.concat([original, ...chunks]);
  return new SignPdf().sign(unsigned, details.signer, signingTime);
}

// Conta os campos do formulario sem usar doc.getForm() (que criaria um
// AcroForm vazio na memoria e bagunçaria a revisao incremental).
function acroFormFields(doc: PDFDocument): number {
  const catalog = doc.context.lookup(doc.context.trailerInfo.Root as PDFRef, PDFDict);
  const form = doc.context.lookup(catalog.get(PDFName.of("AcroForm")));
  if (!(form instanceof PDFDict)) return 0;
  const fields = doc.context.lookup(form.get(PDFName.of("Fields")));
  return fields instanceof PDFArray ? fields.size() : 0;
}

function serialize(object: PDFObject): Buffer {
  const bytes = new Uint8Array(object.sizeInBytes());
  object.copyBytesInto(bytes, 0);
  return Buffer.from(bytes);
}

// Agrupa numeros de objeto consecutivos: [[inicio, quantidade], ...].
function subsections(numbers: number[]): Array<[number, number]> {
  const result: Array<[number, number]> = [];
  for (const value of numbers) {
    const last = result.at(-1);
    if (last && last[0] + last[1] === value) last[1] += 1;
    else result.push([value, 1]);
  }
  return result;
}

function num(value: number): string {
  return Number(value.toFixed(2)).toString();
}

// Texto para as fontes padrao (WinAnsi): troca o que nao existe nelas.
function winAnsi(value: string): string {
  return value.replace(/[‐-―]/g, "-").replace(/[“”]/g, "\"").replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\xa0-\xff…]/g, "?");
}

function escapePdfString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/…/g, "\\205");
}

function pdfDate(value: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `D:${value.getUTCFullYear()}${pad(value.getUTCMonth() + 1)}${pad(value.getUTCDate())}${pad(value.getUTCHours())}${pad(value.getUTCMinutes())}${pad(value.getUTCSeconds())}Z`;
}

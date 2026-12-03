import { readChargeCte } from "../../../src/shared/utils/chargeCte.js";
import { isPackagingChargeLine, packagingUnits } from "../../../src/shared/utils/packagingBilling.js";
import { chargeIssuerLabelFromNames } from "../../../src/shared/utils/chargeIssuerLabel.js";
import { chargeAdjustmentEffectLabel, chargeAdjustmentTypeLabel, chargeDaeLines, isGeneratedDaeReason, parseChargeDaeAdjustment } from "../../../src/shared/utils/chargeDaeAdjustment.js";
import { chargePeriodLabel } from "../../../src/shared/utils/chargeLabel.js";
import { CTE_SHEET_EMPTY_MESSAGE, type ChargeCteData } from "./chargeCteSheet.js";
import { multiplyDecimalByCents, sumDecimalTexts } from "../../../src/shared/utils/decimal.js";
import { chargeBankDetails } from "../../../src/shared/utils/chargeBankDetails.js";
import ExcelJS from "exceljs";
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { AppDirectories, ClientChargeDetail, LegalEntity, Organization, BusinessPartner, BusinessPartnerLegalEntity } from "../../../src/shared/types/domain.js";
import { addGraonexPdfFooter, GRAONEX_FOOTER_TEXT, graonexSvgFooter } from "./generatedDocumentBranding.js";

export interface ChargeDocumentResult {
  pdfFilePath: string;
  pdfFileHash: string;
  excelFilePath: string;
  excelFileHash: string;
  imageFilePath: string;
  imageFileHash: string;
}

export type ChargeDocumentsInput = {
  directories: AppDirectories;
  organization: Organization;
  ownLegalEntity: LegalEntity;
  client: BusinessPartner;
  clientLegalEntity?: BusinessPartnerLegalEntity | null;
  detail: ClientChargeDetail;
  relatedOpenChargeDetails?: ClientChargeDetail[];
  relatedPaidChargeDetails?: ClientChargeDetail[];
};

type ChargeOperationSnapshot = ClientChargeDetail["operations"][number];
type ChargeAdjustmentSnapshot = ClientChargeDetail["adjustments"][number];

function contractLines(value?: string | null, observations?: string | null): string[] {
  return [value ? `Contrato: ${value}` : "", observations ? `Observacoes: ${observations}` : ""].filter(Boolean)
    .flatMap((text) => text.split(/\r?\n/).flatMap((line) => line.match(/.{1,70}/gu) ?? [""]));
}

function chargeOperationCompanyName(operation: ChargeOperationSnapshot): string {
  return operation.destinationNameSnapshot?.trim()
    || operation.issuerNameSnapshot?.trim()
    || operation.ownLegalEntityNameSnapshot?.trim()
    || "-";
}

// "VILLA MG", "GRAO SP", "PRIME COFFEE": quem emitiu a nota.
function chargeIssuerLabel(operation: ChargeOperationSnapshot): string {
  return operation.issuerShortLabel?.trim() || chargeIssuerLabelFromNames(operation.issuerNameSnapshot, operation.ownLegalEntityNameSnapshot);
}

function isPackagingSnapshot(operation: ChargeOperationSnapshot): boolean {
  return isPackagingChargeLine({ quantitySacks: operation.quantitySacksDecimalSnapshot, amountCents: operation.serviceAmountCentsSnapshot, rateCents: operation.serviceRateCentsSnapshot });
}

// Sacaria (big bag vazio) e' cobrada por unidade: mostra unidades em vez de sacas.
function chargeQuantityText(operation: ChargeOperationSnapshot): string {
  return isPackagingSnapshot(operation)
    ? `${packagingUnits(operation.serviceAmountCentsSnapshot, operation.serviceRateCentsSnapshot)} un`
    : decimalTextBr(operation.quantitySacksDecimalSnapshot);
}

function sectionSubtotalLabel(section: { packaging: boolean; sacks: number; amountCents: number; rateCents: number }): string {
  return section.packaging
    ? `TOTAL: ${packagingUnits(section.amountCents, section.rateCents)} UN - R$ ${formatCents(section.rateCents)}/un`
    : `TOTAL SACAS: ${formatDecimal(section.sacks)} - R$ ${formatCents(section.rateCents)}/saca`;
}

function formatChargeOperationScope(scope: ChargeOperationSnapshot["operationScopeSnapshot"]): string {
  return scope === "INTERNAL" ? "Interno" : "Externo";
}

export async function generateChargeDocuments(input: ChargeDocumentsInput): Promise<ChargeDocumentResult> {
  const number = sanitizeSegment(input.detail.charge.id);
  const year = (input.detail.charge.issueDate ?? input.detail.charge.createdAt).slice(0, 4);
  const baseDir = join(input.directories.chargesDir, input.organization.id, input.ownLegalEntity.id, year, number);
  mkdirSync(baseDir, { recursive: true });
  const version = input.detail.documents.length + 1;
  const pdfFilePath = join(baseDir, `cobranca-v${version}.pdf`);
  const excelFilePath = join(baseDir, `cobranca-v${version}.xlsx`);
  const imageBasePath = join(baseDir, `resumo-v${version}`);
  writeFileSync(pdfFilePath, await buildChargePdf(input));
  await writeChargeWorkbook(excelFilePath, input);
  const imageFilePath = await writeSummaryImage(imageBasePath, input);
  return {
    pdfFilePath,
    pdfFileHash: hashFile(pdfFilePath),
    excelFilePath,
    excelFileHash: hashFile(excelFilePath),
    imageFilePath,
    imageFileHash: hashFile(imageFilePath)
  };
}

type PdfColor = ReturnType<typeof rgb>;
const SUMMARY_IMAGE_WIDTH = 1100;

export async function buildChargePdf(input: ChargeDocumentsInput): Promise<Uint8Array> {
  const { organization, ownLegalEntity, client, clientLegalEntity, detail } = input;
  const { charge } = detail;
  const isInternalPreview = charge.status === "DRAFT" && charge.notes === "PREVIA INTERNA";
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 28;
  const contentWidth = pageWidth - margin * 2;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([pageWidth, pageHeight]);
  const dark = rgb(0.07, 0.055, 0.04);
  const ink = rgb(0.1, 0.08, 0.06);
  const muted = rgb(0.36, 0.32, 0.26);
  const border = rgb(0.73, 0.63, 0.49);
  const soft = rgb(0.965, 0.94, 0.885);
  const paper = rgb(1, 0.99, 0.965);
  const gold = rgb(0.69, 0.49, 0.29);
  const green = rgb(0.035, 0.36, 0.24);
  const headerText = rgb(1, 0.96, 0.88);
  const isGraoBrand = `${organization.slug} ${organization.displayName} ${ownLegalEntity.tradeName}`.toLowerCase().includes("grao");
  const headerColor = isGraoBrand ? rgb(0.015, 0.19, 0.13) : dark;

  page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: rgb(0.985, 0.965, 0.925) });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 88, width: contentWidth, height: 88, color: headerColor });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 90, width: contentWidth, height: 2, color: gold });

  const logo = await embedLogo(doc, organization);
  if (logo) {
    const logoBox = fitImage(logo.width, logo.height, 58, 58);
    page.drawImage(logo.image, { x: margin + 12, y: pageHeight - margin - 72, width: logoBox.width, height: logoBox.height });
  }
  const headerX = margin + 82;
  page.drawText(isInternalPreview ? "PRÉVIA INTERNA - FECHAMENTO" : "FECHAMENTO DE SERVIÇOS", { x: headerX, y: pageHeight - margin - 24, size: 14, font: bold, color: headerText });
  page.drawText(ownLegalEntity.tradeName, { x: headerX, y: pageHeight - margin - 42, size: 9, font: bold, color: rgb(0.84, 0.75, 0.63) });
  drawTextBox(page, `${ownLegalEntity.legalName}\nCNPJ: ${formatTaxId(ownLegalEntity.cnpj)}${ownLegalEntity.stateRegistration ? ` | IE: ${ownLegalEntity.stateRegistration}` : ""}`, headerX, pageHeight - margin - 49, 265, 30, { font, bold, size: 7.1, minSize: 5.8, lineHeight: 1.14, maxLines: 2, color: headerText });
  drawRightText(page, isInternalPreview ? "NÃO EMITIDA" : chargePeriodLabel(charge, true), pageWidth - margin - 145, pageHeight - margin - 24, 130, bold, 9, headerText);
  drawRightText(page, `Emissão: ${formatDate(charge.issueDate ?? charge.createdAt)}`, pageWidth - margin - 145, pageHeight - margin - 42, 130, font, 7, rgb(0.82, 0.76, 0.67));
  drawRightText(page, `Vencimento: ${formatDate(charge.dueDate)}`, pageWidth - margin - 145, pageHeight - margin - 56, 130, font, 7, rgb(0.82, 0.76, 0.67));

  let y = pageHeight - margin - 110;
  const boxGap = 10;
  const boxWidth = (contentWidth - boxGap) / 2;
  const infoHeight = clientLines(client, clientLegalEntity).length > 3 ? 72 : 54;
  drawInfoBox(page, "CLIENTE", clientLines(client, clientLegalEntity), margin, y, boxWidth, infoHeight, { font, bold, ink, muted, border, paper, gold });
  drawInfoBox(page, "PERÍODO", [`${formatDate(charge.periodStart)} a ${formatDate(charge.periodEnd)}`, `Periodicidade: ${translatePeriodicity(charge.periodicity)}`], margin + boxWidth + boxGap, y, boxWidth, infoHeight, { font, bold, ink, muted, border, paper, gold });

  y -= infoHeight + 14;
  const chargeCount = 1;
  const totalOpenCents = detail.charge.openAmountCents;
  // Previa de controle interno sem nota em aberto (cliente que paga nota por
  // nota): pula a tabela vazia e comeca pelas notas ja pagas no periodo.
  const skipEmptyOwnSection = isInternalPreview && detail.operations.length === 0 && detail.adjustments.length === 0 && (input.relatedPaidChargeDetails ?? []).length > 0;
  if (!skipEmptyOwnSection) drawSectionTitle(page, detail.charge.openAmountCents > 0 ? "Notas em aberto desta cobrança" : detail.charge.finalAmountCents < 0 ? "Notas desta cobrança" : "Notas desta cobrança (pagas)", margin, y, bold, ink, green);
  if (!skipEmptyOwnSection) y -= 16;
  const sections = summaryImageSections({ ...input, relatedOpenChargeDetails: [] });
  const columns = [
    { title: "DATA NF", x: margin + 8, width: 50 },
    { title: "NF", x: margin + 60, width: 34 },
    { title: "EMPRESA", x: margin + 166, width: 180 },
    { title: "TIPO", x: margin + 350, width: 36 },
    { title: "SACAS", x: margin + 384, width: 52 },
    { title: "VALOR", x: margin + 452, width: 78 },
    // Fica no fim da lista para nao mudar os indices usados nos ajustes.
    { title: "EMITENTE", x: margin + 98, width: 64 }
  ];
  // TIPO so' aparece quando a cobranca mistura interno e externo (o titulo da
  // secao ja diz "ALCA INTERNO"); sem ela, a EMPRESA ganha o espaco.
  const allScopes = new Set([detail, ...(input.relatedPaidChargeDetails ?? [])].flatMap((item) => item.operations.map((operation) => operation.operationScopeSnapshot)));
  if (allScopes.size <= 1) {
    columns[3] = { ...columns[3], title: "" };
    columns[2] = { ...columns[2], width: columns[4].x - columns[2].x - 8 };
  }
  if (!skipEmptyOwnSection) ({ page, y } = drawChargeOperationSectionsPdf(doc, page, sections, detail.adjustments, chargePeriodLabel(charge, true), columns, margin, y, contentWidth, {
    font,
    bold,
    ink,
    muted,
    soft,
    paper,
    border,
    gold,
    green
  }));

  const paidChargeDetails = input.relatedPaidChargeDetails ?? [];
  if (paidChargeDetails.length > 0) {
    if (y < 110) {
      page = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, headerColor, gold, bold, headerText);
      y = pageHeight - margin - 70;
    }
    y -= 10;
    drawSectionTitle(page, "Notas já pagas no período (informativo)", margin, y, bold, ink, green);
    y -= 16;
    const [firstPaidCharge, ...otherPaidCharges] = paidChargeDetails;
    const paidSections = summaryImageSections({
      ...input,
      detail: firstPaidCharge,
      relatedOpenChargeDetails: otherPaidCharges,
      relatedPaidChargeDetails: []
    });
    ({ page, y } = drawChargeOperationSectionsPdf(doc, page, paidSections, [], chargePeriodLabel(charge, true), columns, margin, y, contentWidth, {
      font,
      bold,
      ink,
      muted,
      soft,
      paper,
      border,
      gold,
      green
    }, " - PAGA"));
    // Quanto ja foi pago e quando, por cobranca.
    const paidLines = paidChargeDetails.map((paid) => {
      const dates = [...new Set(paid.payments.map((payment) => payment.paymentDate ?? payment.allocatedAt?.slice(0, 10)).filter(Boolean) as string[])].sort().map((value) => formatDate(value));
      const paidCents = paid.payments.reduce((sum, payment) => sum + payment.amountCents, 0) || paid.charge.paidAmountCents;
      return { label: `Cobrança ${chargePeriodLabel(paid.charge, true)}: R$ ${formatCents(paidCents)}${dates.length ? ` pago em ${dates.join(", ")}` : ""}`, paidCents };
    });
    const paidTotal = paidLines.reduce((sum, line) => sum + line.paidCents, 0);
    const linesHeight = 16 + paidLines.length * 11;
    if (y - linesHeight < 70) {
      page = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, headerColor, gold, bold, headerText);
      y = pageHeight - margin - 70;
    }
    paidLines.forEach((line) => {
      page.drawText(truncate(line.label, font, 6.6, contentWidth - 20), { x: margin + 10, y: y - 2, size: 6.6, font, color: muted });
      y -= 11;
    });
    drawRightText(page, `TOTAL JÁ PAGO NO PERÍODO: R$ ${formatCents(paidTotal)}`, margin + 10, y - 4, contentWidth - 20, bold, 7, green);
    y -= 14;
  }
  y -= 20;

  const issuerSummary = chargeIssuerSummary(detail.operations);
  if (issuerSummary.length > 0) {
    const summaryHeight = 36 + issuerSummary.length * 13;
    if (y - summaryHeight < 60) {
      page = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, headerColor, gold, bold, headerText);
      y = pageHeight - margin - 70;
    }
    drawIssuerSummaryBox(page, issuerSummary, margin, y, contentWidth, summaryHeight, { font, bold, ink, muted, border, paper, gold, green });
    y -= summaryHeight + 14;
  }

  if (y < 182) {
    page = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, headerColor, gold, bold, headerText);
    y = pageHeight - margin - 70;
  }

  const summaryWidth = 250;
  const paymentWidth = contentWidth - summaryWidth - boxGap;
  drawPaymentBox(page, ownLegalEntity, margin, y, paymentWidth, 118, { font, bold, ink, muted, border, paper, gold, green });
  drawTotalsBox(page, detail, margin + paymentWidth + boxGap, y, summaryWidth, 118, { font, bold, ink, muted, border, paper, gold, green }, { chargeCount, totalOpenCents });

  if (detail.payments.length > 0) {
    y -= 136;
    drawSectionTitle(page, "Pagamentos", margin, y, bold, ink, green);
    y -= 16;
    const paymentLines = detail.payments.slice(0, 5).map((item) => `Pagamento alocado: R$ ${formatCents(item.amountCents)}`);
    drawInfoBox(page, "PAGAMENTOS", paymentLines, margin, y, contentWidth, 64, { font, bold, ink, muted, border, paper, gold });
  }

  page.drawText(`Gerado pelo Sistema de Operações de Café em ${formatDateTime(new Date().toISOString())}`, { x: margin, y: 22, size: 6.5, font, color: muted });
  page.drawText(isInternalPreview ? `${organization.appDisplayName} | PRÉVIA INTERNA - NÃO ENVIAR COMO COBRANÇA` : `${organization.appDisplayName} | Documento local`, { x: pageWidth - margin - 250, y: 22, size: 6.5, font: bold, color: gold });
  await addGraonexPdfFooter(doc, font);
  doc.getPages().forEach((currentPage, index, pages) => {
    drawRightText(currentPage, `${index + 1} / ${pages.length}`, pageWidth - margin - 60, 7.2, 60, font, 6.5, muted);
  });
  return doc.save();
}

async function writeChargeWorkbook(filePath: string, input: ChargeDocumentsInput): Promise<void> {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, await buildChargeWorkbook(input));
}

// Planilha da cobranca em memoria: o app grava em arquivo; o site envia para download.
export async function buildChargeWorkbook(input: ChargeDocumentsInput): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Grãonex";
  const charge = input.detail.charge;
  const summary = workbook.addWorksheet("Resumo");
  summary.addRows([
    ["Identificacao", `${input.client.displayName} - ${chargePeriodLabel(charge)}`],
    ["Cliente", input.client.displayName],
    ["Periodo", `${charge.periodStart} a ${charge.periodEnd}`],
    ["Vencimento", charge.dueDate],
    ["Operacoes", input.detail.operations.length],
    ["Subtotal", charge.subtotalServicesCents / 100],
    ["Ajustes", (charge.additionsCents - charge.deductionsCents) / 100],
    ["Total final", charge.finalAmountCents / 100],
    ["Pago", charge.paidAmountCents / 100],
    ["Aberto", charge.openAmountCents / 100]
  ]);
  const operations = workbook.addWorksheet("Operacoes");
  operations.addRow(["Emitente", "Empresa", "Data de emissao da NF", "NF", "Serie", "Produto", "Tipo", "Sacas", "R$/saca", "Total", "Contrato", "Observacoes"]);
  input.detail.operations.forEach((item) => operations.addRow([chargeIssuerLabel(item), chargeOperationCompanyName(item), item.operationDateSnapshot, item.fiscalDocumentNumberSnapshot, item.fiscalDocumentSeriesSnapshot, item.productNameSnapshot, formatChargeOperationScope(item.operationScopeSnapshot), item.quantitySacksDecimalSnapshot, item.serviceRateCentsSnapshot / 100, item.serviceAmountCentsSnapshot / 100, item.contractNumberSnapshot ?? "", item.billingObservationsSnapshot ?? ""]));
  // Ajustes: DAE em colunas (NF, emitente, referencia), sem repetir a frase
  // gravada em cada linha; demais ajustes com tipo/efeito em portugues.
  const adjustments = workbook.addWorksheet("Ajustes");
  adjustments.addRow(["Data", "NF", "Emitente", "Empresa", "Ajuste", "Efeito", "Valor", "Observacoes"]);
  const operationByNumber = new Map(input.detail.operations.map((operation) => [operation.fiscalDocumentNumberSnapshot ?? "", operation] as const));
  const sortedAdjustments = [...input.detail.adjustments].sort((left, right) => {
    const leftDae = parseChargeDaeAdjustment(left);
    const rightDae = parseChargeDaeAdjustment(right);
    if (Boolean(leftDae) !== Boolean(rightDae)) return leftDae ? 1 : -1;
    return leftDae && rightDae ? (Number(leftDae.documentNumber) || 0) - (Number(rightDae.documentNumber) || 0) : 0;
  });
  let adjustmentsTotal = 0;
  sortedAdjustments.forEach((item) => {
    const signed = (item.effect === "REDUCE_RECEIVABLE" ? -1 : 1) * item.amountCents / 100;
    adjustmentsTotal += signed;
    const dae = parseChargeDaeAdjustment(item);
    if (dae) {
      const operation = operationByNumber.get(dae.documentNumber);
      const observation = isGeneratedDaeReason(item.reason) ? "" : item.reason ?? "";
      chargeDaeLines(item).forEach((line, index) => adjustments.addRow([operation?.operationDateSnapshot ?? item.ledgerEntryDate ?? "", dae.documentNumber, operation ? chargeIssuerLabel(operation) : "", operation ? chargeOperationCompanyName(operation) : "", line.label, chargeAdjustmentEffectLabel(item.effect), line.amountCents / 100, index === 0 ? observation : ""]));
      return;
    }
    adjustments.addRow([item.ledgerEntryDate ?? "", "", "", "", item.description || chargeAdjustmentTypeLabel(item.adjustmentType), chargeAdjustmentEffectLabel(item.effect), signed, item.reason ?? ""]);
  });
  if (sortedAdjustments.length) {
    const totalRow = adjustments.addRow(["Total", "", "", "", "", "", adjustmentsTotal, ""]);
    totalRow.font = { bold: true };
  }
  const payments = workbook.addWorksheet("Pagamentos");
  payments.addRow(["Pagamento", "Valor"]);
  input.detail.payments.forEach((item) => payments.addRow([item.clientPaymentId, item.amountCents / 100]));
  const paidNotes = workbook.addWorksheet("Notas pagas");
  paidNotes.addRow(["Periodo da cobranca", "Nota fiscal", "Cliente", "Valor"]);
  (input.relatedPaidChargeDetails ?? []).forEach((paidDetail) => {
    paidDetail.operations.forEach((operation) => paidNotes.addRow([
      chargePeriodLabel(paidDetail.charge, true),
      operation.fiscalDocumentNumberSnapshot ?? "-",
      input.client.displayName,
      operation.serviceAmountCentsSnapshot / 100
    ]));
  });
  workbook.eachSheet((sheet) => {
    sheet.columns.forEach((column) => { column.width = 18; });
    sheet.headerFooter.oddFooter = `&L${GRAONEX_FOOTER_TEXT}&RPagina &P de &N`;
    sheet.headerFooter.evenFooter = `&L${GRAONEX_FOOTER_TEXT}&RPagina &P de &N`;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function drawSectionTitle(page: PDFPage, title: string, x: number, topY: number, bold: PDFFont, ink: PdfColor, green: PdfColor): void {
  page.drawRectangle({ x, y: topY - 10, width: 3, height: 10, color: green });
  page.drawText(title, { x: x + 8, y: topY - 8, size: 8.2, font: bold, color: ink });
}

function addChargeContinuationPage(
  doc: PDFDocument,
  pageWidth: number,
  pageHeight: number,
  margin: number,
  contentWidth: number,
  headerColor: PdfColor,
  gold: PdfColor,
  bold: PDFFont,
  headerText: PdfColor
): PDFPage {
  const page = doc.addPage([pageWidth, pageHeight]);
  page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: rgb(0.985, 0.965, 0.925) });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 36, width: contentWidth, height: 36, color: headerColor });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 38, width: contentWidth, height: 2, color: gold });
  page.drawText("FECHAMENTO DE SERVIÇOS - CONTINUAÇÃO", { x: margin + 12, y: pageHeight - margin - 23, size: 10, font: bold, color: headerText });
  return page;
}

function drawChargeOperationSectionsPdf(
  doc: PDFDocument,
  page: PDFPage,
  sections: SummarySection[],
  adjustments: ChargeAdjustmentSnapshot[],
  periodLabel: string,
  columns: Array<{ title: string; x: number; width: number }>,
  margin: number,
  startY: number,
  contentWidth: number,
  style: { font: PDFFont; bold: PDFFont; ink: PdfColor; muted: PdfColor; soft: PdfColor; paper: PdfColor; border: PdfColor; gold: PdfColor; green: PdfColor },
  sectionTitleSuffix = ""
): { page: PDFPage; y: number } {
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const bottomY = 54;
  let currentPage = page;
  let cursorY = startY;

  const drawHeader = () => {
    currentPage.drawRectangle({ x: margin, y: cursorY - 20, width: contentWidth, height: 20, color: style.soft, borderColor: style.border, borderWidth: 0.45 });
    columns.forEach((column) => currentPage.drawText(column.title, { x: column.x, y: cursorY - 13, size: 6.5, font: style.bold, color: style.muted }));
    cursorY -= 32;
  };

  const ensureSpace = (height: number, tableHeader = true): boolean => {
    if (cursorY - height >= bottomY) return false;
    currentPage = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, rgb(0.07, 0.055, 0.04), style.gold, style.bold, rgb(1, 0.96, 0.88));
    cursorY = pageHeight - margin - 56;
    if (tableHeader) drawHeader();
    return true;
  };

  drawHeader();
  if (sections.length === 0 && adjustments.length === 0) {
    currentPage.drawRectangle({ x: margin, y: cursorY - 22, width: contentWidth, height: 34, color: style.paper, borderColor: style.border, borderWidth: 0.45 });
    currentPage.drawText("Nenhuma operação vinculada a esta cobrança.", { x: margin + 8, y: cursorY - 4, size: 6.8, font: style.font, color: style.ink });
    return { page: currentPage, y: cursorY - 34 };
  }

  sections.forEach((section) => {
    ensureSpace(35);
    currentPage.drawRectangle({ x: margin + 4, y: cursorY - 5, width: contentWidth - 8, height: 13, color: style.soft });
    currentPage.drawText(truncate(`${section.title}${sectionTitleSuffix}`, style.bold, 6.8, contentWidth - 20), { x: margin + 10, y: cursorY - 1, size: 6.8, font: style.bold, color: style.ink });
    cursorY -= 13;

    section.rows.forEach((row, rowIndex) => {
      const item = row.operation;
      const contract = contractLines(item.contractNumberSnapshot, item.billingObservationsSnapshot);
      // A ultima nota do grupo vai junto com a linha "TOTAL SACAS ... R$/saca":
      // sem isso o total podia ficar sozinho no topo da pagina seguinte.
      const isLastRow = rowIndex === section.rows.length - 1;
      const rowHeight = isLastRow && contract.length <= 8 ? 14 + contract.length * 11 + 18 : 18 + Math.min(contract.length, 8) * 11;
      ensureSpace(rowHeight);
      const companyName = chargeOperationCompanyName(item);
      const brandColors = chargeBrandPdfColors(item.issuerNameSnapshot || item.ownLegalEntityNameSnapshot);
      if (brandColors) {
        currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: contentWidth - 8, height: 13, color: brandColors.background });
        currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: 2.2, height: 13, color: brandColors.stripe });
      }
      currentPage.drawText(row.issueDate, { x: columns[0].x, y: cursorY, size: 6.8, font: style.font, color: style.ink });
      currentPage.drawText(truncate(item.fiscalDocumentNumberSnapshot ?? "-", style.font, 6.8, columns[1].width), { x: columns[1].x, y: cursorY, size: 6.8, font: style.font, color: style.ink });
      if (columns[6]) currentPage.drawText(truncate(chargeIssuerLabel(item), style.bold, 6.8, columns[6].width), { x: columns[6].x, y: cursorY, size: 6.8, font: style.bold, color: style.ink });
      currentPage.drawText(truncate(companyName, style.font, 6.8, columns[2].width), { x: columns[2].x, y: cursorY, size: 6.8, font: style.font, color: style.ink });
      if (columns[3].title) currentPage.drawText(formatChargeOperationScope(item.operationScopeSnapshot), { x: columns[3].x, y: cursorY, size: 6.8, font: style.font, color: style.ink });
      drawRightText(currentPage, chargeQuantityText(item), columns[4].x, cursorY, columns[4].width, style.font, 6.8, style.ink);
      drawRightText(currentPage, `R$ ${formatCents(item.serviceAmountCentsSnapshot)}`, columns[5].x, cursorY, columns[5].width, style.bold, 6.8, style.ink);
      cursorY -= 14;
      for (const line of contract) {
        ensureSpace(11);
        currentPage.drawText(line, { x: margin + 10, y: cursorY, size: 6, font: style.font, color: style.ink });
        cursorY -= 11;
      }
    });

    ensureSpace(18);
    const subtotalY = cursorY - 1;
    const subtotalLabel = sectionSubtotalLabel(section);
    drawRightText(currentPage, subtotalLabel, columns[2].x, subtotalY, columns[5].x - 6 - columns[2].x, style.bold, 5.8, style.gold);
    drawRightText(currentPage, `R$ ${formatCents(section.amountCents)}`, columns[5].x, subtotalY, columns[5].width, style.bold, 5.8, style.ink);
    cursorY -= 15;
  });

  const daeAdjustments = adjustments.filter((adjustment) => !readChargeCte(adjustment) && parseChargeDaeAdjustment(adjustment));
  if (adjustments.some((adjustment) => !readChargeCte(adjustment) && !parseChargeDaeAdjustment(adjustment))) {
    ensureSpace(35);
    currentPage.drawRectangle({ x: margin + 4, y: cursorY - 5, width: contentWidth - 8, height: 13, color: style.soft });
    currentPage.drawText("AJUSTES", { x: margin + 10, y: cursorY - 1, size: 6.8, font: style.bold, color: style.ink });
    cursorY -= 13;
  }

  if (adjustments.length > 0) {
    adjustments.forEach((adjustment) => {
      const cte = readChargeCte(adjustment);
      if (cte) {
        ensureSpace(128, false);
        cursorY -= 5;
        const left = margin + 4;
        const width = contentWidth - 8;
        currentPage.drawRectangle({ x: left, y: cursorY - 24, width, height: 24, color: style.green });
        currentPage.drawText("CT-e | TRANSPORTE POR SACA", { x: left + 10, y: cursorY - 16, size: 9, font: style.bold, color: rgb(1, 1, 1) });
        drawRightText(currentPage, `R$ ${formatCents(adjustment.amountCents)}`, left + width - 135, cursorY - 16, 125, style.bold, 12, rgb(1, 1, 1));
        cursorY -= 24;
        currentPage.drawRectangle({ x: left, y: cursorY - 37, width, height: 37, color: rgb(0.93, 0.965, 0.94) });
        const metrics = [
          ["NOTAS VINCULADAS", `${cte.notes.length} notas`],
          ["QUANTIDADE DE SACAS", formatDecimal(decimalNumber(cte.sacks))],
          ["VALOR POR SACA", `R$ ${formatCents(cte.unitValueCents)}`]
        ];
        metrics.forEach(([label, value], index) => {
          const x = left + 10 + index * width / 3;
          currentPage.drawText(label, { x, y: cursorY - 12, size: 6, font: style.bold, color: style.muted });
          currentPage.drawText(value, { x, y: cursorY - 27, size: 10, font: style.bold, color: style.green });
        });
        cursorY -= 42;
        const companies = [...new Set(cte.notes.map((note) => note.company))];
        for (const company of companies) {
          const notes = cte.notes.filter((note) => note.company === company);
          const drawCompany = () => {
            currentPage.drawText(truncate(company, style.bold, 7.2, width - 20), { x: left + 10, y: cursorY - 10, size: 7.2, font: style.bold, color: style.ink });
            cursorY -= 19;
          };
          ensureSpace(44, false);
          drawCompany();
          for (let index = 0; index < notes.length; index += 2) {
            if (ensureSpace(44, false)) {
              currentPage.drawText("CT-e | NOTAS DE REFERÊNCIA - CONTINUAÇÃO", { x: left + 10, y: cursorY - 10, size: 8, font: style.bold, color: style.green });
              cursorY -= 19;
              drawCompany();
            }
            for (let column = 0; column < 2; column++) {
              const note = notes[index + column];
              if (!note) continue;
              const x = left + column * width / 2;
              currentPage.drawRectangle({ x, y: cursorY - 16, width: width / 2 - 3, height: 16, color: index % 4 === 0 ? style.paper : style.soft });
              currentPage.drawText(`NF ${note.number}`, { x: x + 10, y: cursorY - 11, size: 7.4, font: style.bold, color: style.ink });
              drawRightText(currentPage, `${formatDecimal(decimalNumber(note.sacks))} sacas`, x + width / 2 - 111, cursorY - 11, 98, style.font, 7.4, style.muted);
            }
            cursorY -= 16;
          }
          cursorY -= 5;
        }
        cursorY -= 6;
        return;
      }
      if (parseChargeDaeAdjustment(adjustment)) return;
      const reasonLines = adjustment.reason?.trim()
        ? wrapText(`Obs.: ${adjustment.reason.trim()}`, style.font, 5.8, contentWidth - 20)
        : [];
      ensureSpace(reasonLines.length ? 25 : 15);
      currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: contentWidth - 8, height: 11, color: rgb(0.985, 0.965, 0.89) });
      currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: 2.2, height: 11, color: style.gold });
      currentPage.drawText(truncate(adjustment.ledgerEntryDate ? formatDate(adjustment.ledgerEntryDate) : periodLabel, style.font, 5.8, columns[0].width), { x: columns[0].x, y: cursorY, size: 5.8, font: style.font, color: style.ink });
      currentPage.drawText("AJUSTE", { x: columns[1].x, y: cursorY, size: 5.8, font: style.bold, color: style.ink });
      currentPage.drawText(truncate(adjustment.description, style.font, 5.8, columns[2].width), { x: columns[2].x, y: cursorY, size: 5.8, font: style.font, color: style.ink });
      currentPage.drawText(adjustment.effect === "INCREASE_RECEIVABLE" ? "Acréscimo" : "Desconto", { x: columns[3].x, y: cursorY, size: 5.8, font: style.font, color: style.ink });
      drawRightText(currentPage, "-", columns[4].x, cursorY, columns[4].width, style.font, 5.8, style.ink);
      const sign = adjustment.effect === "INCREASE_RECEIVABLE" ? "+" : "-";
      drawRightText(currentPage, `R$ ${sign} ${formatCents(adjustment.amountCents)}`, columns[5].x, cursorY, columns[5].width, style.bold, 5.8, style.ink);
      cursorY -= 12;
      reasonLines.forEach((line) => {
        ensureSpace(10);
        currentPage.drawText(line, { x: margin + 10, y: cursorY, size: 5.8, font: style.font, color: style.ink });
        cursorY -= 10;
      });
    });
  }

  // DAE: um bloco so', uma linha por guia com o proprio valor ("DAE 2059",
  // "DAE FRETE 2059"), sem a frase "DAE ... registrado na nota fiscal" repetida.
  if (daeAdjustments.length > 0) {
    const operationByNumber = new Map(sections.flatMap((section) => section.rows.map((row) => [row.operation.fiscalDocumentNumberSnapshot ?? "", row] as const)));
    const rows = daeAdjustments.map((adjustment) => ({ adjustment, dae: parseChargeDaeAdjustment(adjustment)! }))
      .sort((left, right) => (Number(left.dae.documentNumber) || 0) - (Number(right.dae.documentNumber) || 0));
    ensureSpace(35);
    currentPage.drawRectangle({ x: margin + 4, y: cursorY - 5, width: contentWidth - 8, height: 13, color: style.soft });
    currentPage.drawText(`DAE - ${rows.length} ${rows.length === 1 ? "NOTA" : "NOTAS"}`, { x: margin + 10, y: cursorY - 1, size: 6.8, font: style.bold, color: style.ink });
    cursorY -= 13;
    let totalCents = 0;
    rows.forEach(({ adjustment, dae }) => {
      const custom = isGeneratedDaeReason(adjustment.reason) ? [] : wrapText(`Obs.: ${adjustment.reason!.trim()}`, style.font, 5.8, contentWidth - 20);
      ensureSpace(custom.length ? 25 : 15);
      const source = operationByNumber.get(dae.documentNumber);
      for (const line of chargeDaeLines(adjustment)) {
        ensureSpace(15);
        currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: contentWidth - 8, height: 12, color: rgb(0.985, 0.965, 0.89) });
        currentPage.drawRectangle({ x: margin + 4, y: cursorY - 4, width: 2.2, height: 12, color: style.gold });
        currentPage.drawText(source?.issueDate ?? (adjustment.ledgerEntryDate ? formatDate(adjustment.ledgerEntryDate) : "-"), { x: columns[0].x, y: cursorY, size: 6.4, font: style.font, color: style.ink });
        currentPage.drawText(truncate(dae.documentNumber, style.font, 6.4, columns[1].width), { x: columns[1].x, y: cursorY, size: 6.4, font: style.font, color: style.ink });
        if (columns[6] && source) currentPage.drawText(truncate(chargeIssuerLabel(source.operation), style.bold, 6.4, columns[6].width), { x: columns[6].x, y: cursorY, size: 6.4, font: style.bold, color: style.ink });
        currentPage.drawText(truncate(line.label, style.font, 6.4, columns[2].width + columns[3].width), { x: columns[2].x, y: cursorY, size: 6.4, font: style.font, color: style.ink });
        drawRightText(currentPage, `R$ ${formatCents(line.amountCents)}`, columns[5].x, cursorY, columns[5].width, style.bold, 6.4, style.ink);
        totalCents += line.amountCents;
        cursorY -= 13;
      }
      custom.forEach((line) => {
        ensureSpace(10);
        currentPage.drawText(line, { x: margin + 10, y: cursorY, size: 5.8, font: style.font, color: style.ink });
        cursorY -= 10;
      });
    });
    ensureSpace(18);
    drawRightText(currentPage, `TOTAL DAE: ${rows.length} ${rows.length === 1 ? "nota" : "notas"}`, columns[2].x, cursorY - 1, columns[5].x - 6 - columns[2].x, style.bold, 5.8, style.gold);
    drawRightText(currentPage, `R$ ${formatCents(totalCents)}`, columns[5].x, cursorY - 1, columns[5].width, style.bold, 5.8, style.ink);
    cursorY -= 15;
  }
  return { page: currentPage, y: cursorY };
}

interface IssuerSummaryRow { label: string; notes: number; sacks: number; units: number; amountCents: number }

// Notas, sacas e valor por emitente (VILLA MG, VILLA ES...) das notas desta cobranca.
function chargeIssuerSummary(operations: ChargeOperationSnapshot[]): IssuerSummaryRow[] {
  const rows = new Map<string, IssuerSummaryRow & { documents: Set<string> }>();
  for (const operation of operations) {
    const label = chargeIssuerLabel(operation);
    const row = rows.get(label) ?? { label, notes: 0, sacks: 0, units: 0, amountCents: 0, documents: new Set<string>() };
    row.documents.add(operation.fiscalDocumentNumberSnapshot ?? operation.id);
    if (isPackagingSnapshot(operation)) row.units += Number(packagingUnits(operation.serviceAmountCentsSnapshot, operation.serviceRateCentsSnapshot)) || 0;
    else row.sacks += decimalNumber(operation.quantitySacksDecimalSnapshot);
    row.amountCents += operation.serviceAmountCentsSnapshot;
    rows.set(label, row);
  }
  return [...rows.values()].map(({ documents, ...row }) => ({ ...row, notes: documents.size }))
    .sort((left, right) => right.amountCents - left.amountCents || left.label.localeCompare(right.label, "pt-BR"));
}

function drawIssuerSummaryBox(
  page: PDFPage,
  rows: IssuerSummaryRow[],
  x: number,
  topY: number,
  width: number,
  height: number,
  style: { font: PDFFont; bold: PDFFont; ink: PdfColor; muted: PdfColor; border: PdfColor; paper: PdfColor; gold: PdfColor; green: PdfColor }
): void {
  page.drawRectangle({ x, y: topY - height, width, height, color: style.paper, borderColor: style.border, borderWidth: 0.55 });
  page.drawText("RESUMO POR EMITENTE", { x: x + 10, y: topY - 13, size: 7, font: style.bold, color: style.gold });
  const notesX = x + 230;
  const sacksX = x + 330;
  const valueX = x + width - 130;
  const headY = topY - 26;
  page.drawText("EMITENTE", { x: x + 10, y: headY, size: 6, font: style.bold, color: style.muted });
  drawRightText(page, "NOTAS", notesX, headY, 50, style.bold, 6, style.muted);
  drawRightText(page, "SACAS", sacksX, headY, 70, style.bold, 6, style.muted);
  drawRightText(page, "VALOR", valueX, headY, 120, style.bold, 6, style.muted);
  rows.forEach((row, index) => {
    const rowY = headY - 13 - index * 13;
    const brand = chargeBrandPdfColors(row.label);
    if (brand) page.drawRectangle({ x: x + 6, y: rowY - 3.5, width: 2.2, height: 11, color: brand.stripe });
    page.drawText(truncate(row.label, style.bold, 7.4, 200), { x: x + 12, y: rowY, size: 7.4, font: style.bold, color: style.ink });
    drawRightText(page, String(row.notes), notesX, rowY, 50, style.font, 7.4, style.ink);
    const quantity = [row.sacks ? formatDecimal(row.sacks) : "", row.units ? `${row.units} un` : ""].filter(Boolean).join(" + ") || "-";
    drawRightText(page, quantity, sacksX, rowY, 70, style.font, 7.4, style.ink);
    drawRightText(page, `R$ ${formatCents(row.amountCents)}`, valueX, rowY, 120, style.bold, 7.4, style.ink);
  });
}

function drawInfoBox(
  page: PDFPage,
  title: string,
  lines: string[],
  x: number,
  topY: number,
  width: number,
  height: number,
  style: { font: PDFFont; bold: PDFFont; ink: PdfColor; muted: PdfColor; border: PdfColor; paper: PdfColor; gold: PdfColor }
): void {
  page.drawRectangle({ x, y: topY - height, width, height, color: style.paper, borderColor: style.border, borderWidth: 0.55 });
  page.drawText(title, { x: x + 8, y: topY - 11, size: 6.6, font: style.bold, color: style.gold });
  drawTextBox(page, lines.join("\n"), x + 8, topY - 18, width - 16, height - 22, { font: style.font, bold: style.bold, size: 8, minSize: 5.8, lineHeight: 1.08, maxLines: 5, color: style.ink });
}

function drawPaymentBox(
  page: PDFPage,
  ownLegalEntity: LegalEntity,
  x: number,
  topY: number,
  width: number,
  height: number,
  style: { font: PDFFont; bold: PDFFont; ink: PdfColor; muted: PdfColor; border: PdfColor; paper: PdfColor; gold: PdfColor; green: PdfColor }
): void {
  const bank = chargeBankDetails(ownLegalEntity);
  // Favorecido: titular da conta da cobranca; sem titular cadastrado, a empresa.
  // CNPJ: do titular; sem ele, a chave PIX quando e' um CNPJ; senao o da empresa.
  const pixDigits = (bank.pixKey ?? "").replace(/\D/g, "");
  const pixIsCnpj = pixDigits.length === 14 && !/@/.test(bank.pixKey ?? "");
  const holderName = bank.bankHolderName?.trim() || ownLegalEntity.legalName || ownLegalEntity.tradeName;
  const holderDocument = bank.bankHolderDocument?.trim() || (pixIsCnpj ? pixDigits : ownLegalEntity.cnpj);
  const bankLines = [
    `Favorecido: ${holderName}`,
    holderDocument ? `CNPJ/CPF: ${formatTaxId(holderDocument)}` : "",
    bank.bankName ? `Banco: ${bank.bankName}${bank.bankCode ? ` (${bank.bankCode})` : ""}` : "Banco: não informado",
    `Agência: ${bank.bankAgency || "não informada"}  |  Conta: ${bank.bankAccount || "não informada"}`,
    bank.pixKey ? `PIX: ${bank.pixKey}` : "PIX: não informado"
  ].filter(Boolean);
  page.drawRectangle({ x, y: topY - height, width, height, color: style.paper, borderColor: style.border, borderWidth: 0.55 });
  page.drawText("DADOS PARA PAGAMENTO", { x: x + 10, y: topY - 13, size: 7, font: style.bold, color: style.gold });
  drawTextBox(page, bankLines.join("\n"), x + 10, topY - 24, width - 20, height - 32, { font: style.font, bold: style.bold, size: 7.5, minSize: 5.8, lineHeight: 1.3, maxLines: 6, color: style.ink });
}

function clientLines(client: BusinessPartner, _entity?: BusinessPartnerLegalEntity | null): string[] {
  return [client.displayName];
}

function drawTotalsBox(
  page: PDFPage,
  detail: ClientChargeDetail,
  x: number,
  topY: number,
  width: number,
  height: number,
  style: { font: PDFFont; bold: PDFFont; ink: PdfColor; muted: PdfColor; border: PdfColor; paper: PdfColor; gold: PdfColor; green: PdfColor },
  combined?: { chargeCount: number; totalOpenCents: number }
): void {
  const { charge } = detail;
  const openAmountCents = combined && combined.chargeCount > 1 ? combined.totalOpenCents : charge.openAmountCents;
  page.drawRectangle({ x, y: topY - height, width, height, color: style.paper, borderColor: style.border, borderWidth: 0.55 });
  page.drawText("RESUMO DA COBRANÇA", { x: x + 10, y: topY - 13, size: 7, font: style.bold, color: style.gold });
  // Quantas notas e sacas esta cobranca tem (sacaria em unidades nao soma sacas).
  const noteCount = new Set(detail.operations.map((operation) => operation.fiscalDocumentNumberSnapshot ?? operation.id)).size;
  const sacks = detail.operations.filter((operation) => !isPackagingSnapshot(operation)).reduce((sum, operation) => sum + decimalNumber(operation.quantitySacksDecimalSnapshot), 0);
  if (noteCount) drawRightText(page, `${noteCount} ${noteCount === 1 ? "nota" : "notas"}${sacks ? ` · ${formatDecimal(sacks)} sacas` : ""}`, x + width - 160, topY - 13, 150, style.bold, 6.8, style.muted);
  const rows = [
    ["Subtotal", charge.subtotalServicesCents],
    ["Acréscimos", charge.additionsCents],
    ["Deduções", -charge.deductionsCents],
    combined && combined.chargeCount > 1 ? ["Outras abertas", Math.max(0, combined.totalOpenCents - charge.openAmountCents)] : ["Pago", -charge.paidAmountCents]
  ] as Array<readonly [string, number]>;
  rows.forEach(([label, amount], index) => {
    const rowY = topY - 30 - index * 14;
    page.drawText(label, { x: x + 10, y: rowY, size: 7.2, font: style.font, color: style.muted });
    drawRightText(page, `R$ ${formatSignedCents(amount)}`, x + width - 102, rowY, 90, style.font, 7.2, style.ink);
  });
  page.drawLine({ start: { x: x + 10, y: topY - 88 }, end: { x: x + width - 10, y: topY - 88 }, thickness: 0.55, color: style.border });
  // Cobranca negativa: mostra o saldo a favor do cliente (vira credito na proxima).
  const negative = !(combined && combined.chargeCount > 1) && charge.finalAmountCents < 0;
  page.drawText(combined && combined.chargeCount > 1 ? "Total aberto geral" : negative ? "Saldo a favor do cliente" : "Total em aberto", { x: x + 10, y: topY - 103, size: 7.4, font: style.bold, color: style.ink });
  drawRightText(page, `R$ ${negative ? formatSignedCents(charge.finalAmountCents) : formatCents(openAmountCents)}`, x + width - 124, topY - 104, 112, style.bold, 12, style.green);
  if (negative) page.drawText("Desconta na próxima cobrança", { x: x + 10, y: topY - 114, size: 6.2, font: style.font, color: style.muted });
}

async function embedLogo(doc: PDFDocument, organization: Organization): Promise<{ image: Awaited<ReturnType<PDFDocument["embedPng"]>>; width: number; height: number } | null> {
  const logo = resolveBrandingLogoBytes(organization);
  if (!logo) return null;
  try {
    const image = logo.ext === "png" ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes);
    return { image, width: image.width, height: image.height };
  } catch {
    return null;
  }
}

export function resolveBrandingLogoBytes(organization: Organization): { bytes: Buffer; ext: "png" | "jpeg" } | null {
  if (organization.logoPath?.startsWith("data:")) {
    const match = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(organization.logoPath);
    if (match) return { bytes: Buffer.from(match[2], "base64"), ext: match[1] === "png" ? "png" : "jpeg" };
  } else if (organization.logoPath && existsSync(organization.logoPath)) {
    const ext = extname(organization.logoPath).replace(".", "").toLowerCase();
    if (ext === "png" || ext === "jpg" || ext === "jpeg") return { bytes: readFileSync(organization.logoPath), ext: ext === "png" ? "png" : "jpeg" };
  }
  const name = `${organization.slug} ${organization.displayName} ${organization.appDisplayName}`.toLowerCase();
  const variant = name.includes("villa") ? "villa" : name.includes("grao") || name.includes("grão") ? "grao" : name.includes("prime") ? "prime" : null;
  if (!variant) return null;
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const appRoot = join(moduleDir, "..", "..", "..", "..");
  // process.cwd(): no servidor (site) o motor roda empacotado em dist-engine.
  const candidates = [join(appRoot, "dist", "assets", "branding", variant, "logo.png"), join(appRoot, "public", "assets", "branding", variant, "logo.png"), join(process.cwd(), "public", "assets", "branding", variant, "logo.png")];
  const found = candidates.find((candidate) => existsSync(candidate));
  return found ? { bytes: readFileSync(found), ext: "png" } : null;
}

function fitImage(width: number, height: number, maxWidth: number, maxHeight: number): { width: number; height: number } {
  const ratio = Math.min(maxWidth / width, maxHeight / height);
  return { width: width * ratio, height: height * ratio };
}

function drawTextBox(page: PDFPage, value: string, x: number, topY: number, width: number, height: number, options: { font: PDFFont; bold?: PDFFont; size: number; minSize: number; lineHeight: number; maxLines: number; color: PdfColor }): number {
  let size = options.size;
  let lines = wrapText(value, options.bold ?? options.font, size, width).slice(0, options.maxLines);
  while ((lines.length * size * options.lineHeight > height || lines.some((line) => (options.bold ?? options.font).widthOfTextAtSize(line, size) > width)) && size > options.minSize) {
    size -= 0.2;
    lines = wrapText(value, options.bold ?? options.font, size, width).slice(0, options.maxLines);
  }
  lines.forEach((line, index) => {
    const usedFont = index === 0 && options.bold ? options.bold : options.font;
    page.drawText(truncate(line, usedFont, size, width), { x, y: topY - size - index * size * options.lineHeight, size, font: usedFont, color: options.color });
  });
  return topY - lines.length * size * options.lineHeight;
}

function drawRightText(page: PDFPage, value: string, x: number, y: number, width: number, usedFont: PDFFont, size: number, color: PdfColor): void {
  const label = truncate(value, usedFont, size, width);
  page.drawText(label, { x: x + width - usedFont.widthOfTextAtSize(label, size), y, size, font: usedFont, color });
}

function chargeBrandKey(value: string | null | undefined): "grao" | "villa" | "thirdParty" | null {
  const normalized = (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!normalized.trim()) return null;
  // "Grao & Grao", "GRAO MG", "Grão SP" etc. sao do grupo Grao (a regra antiga so pegava "Grao & Grao").
  if (/\bgrao\b/.test(normalized)) return "grao";
  if (normalized.includes("villa")) return "villa";
  return "thirdParty";
}

function chargeBrandPdfColors(value: string | null | undefined): { background: PdfColor; stripe: PdfColor } | null {
  const key = chargeBrandKey(value);
  if (key === "grao") return { background: rgb(0.93, 0.975, 0.94), stripe: rgb(0.16, 0.55, 0.35) };
  if (key === "villa") return { background: rgb(0.985, 0.935, 0.86), stripe: rgb(0.61, 0.42, 0.24) };
  if (key === "thirdParty") return { background: rgb(0.92, 0.95, 0.98), stripe: rgb(0.28, 0.43, 0.62) };
  return null;
}

function chargeBrandSvgColors(value: string | null | undefined): { background: string; stripe: string } | null {
  const key = chargeBrandKey(value);
  if (key === "grao") return { background: "#eaf7ee", stripe: "#2a8f5a" };
  if (key === "villa") return { background: "#f7ecdd", stripe: "#9b6b3c" };
  if (key === "thirdParty") return { background: "#eaf1f8", stripe: "#476f9f" };
  return null;
}

function wrapText(value: string, usedFont: PDFFont, size: number, maxWidth: number): string[] {
  const result: string[] = [];
  value.split(/\r?\n/).forEach((paragraph) => {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push("");
      return;
    }
    let line = "";
    words.forEach((word) => {
      const next = line ? `${line} ${word}` : word;
      if (usedFont.widthOfTextAtSize(next, size) <= maxWidth) {
        line = next;
      } else {
        if (line) result.push(line);
        line = word;
      }
    });
    if (line) result.push(line);
  });
  return result;
}

async function writeSummaryImage(basePath: string, input: ChargeDocumentsInput): Promise<string> {
  mkdirSync(dirname(basePath), { recursive: true });
  const svg = buildSummarySvg(input);
  const height = summaryImageHeight(input);
  if (process.versions.electron) {
    try {
      const { BrowserWindow } = await import("electron");
      const pngPath = `${basePath}.png`;
      const win = new BrowserWindow({
        show: false,
        width: SUMMARY_IMAGE_WIDTH,
        height,
        backgroundColor: "#f8f5ed",
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      });
      try {
        const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${SUMMARY_IMAGE_WIDTH}px;height:${height}px;overflow:hidden;background:#f8f5ed}</style></head><body>${svg}</body></html>`;
        await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
        const image = await win.capturePage({ x: 0, y: 0, width: SUMMARY_IMAGE_WIDTH, height });
        writeFileSync(pngPath, image.toPNG());
        return pngPath;
      } finally {
        win.destroy();
      }
    } catch {
      // In tests or restricted environments, keep an SVG fallback so document generation still completes.
    }
  }
  const svgPath = `${basePath}.svg`;
  writeFileSync(svgPath, svg, "utf8");
  return svgPath;
}

type SummaryOperationRow = {
  issueDate: string;
  operation: ClientChargeDetail["operations"][number];
};

type SummarySection = {
  title: string;
  rows: SummaryOperationRow[];
  sacks: number;
  amountCents: number;
  rateCents: number;
  scope: "INTERNAL" | "EXTERNAL";
  packaging: boolean;
};

function summaryImageOperationRows(input: ChargeDocumentsInput): SummaryOperationRow[] {
  return [input.detail, ...(input.relatedOpenChargeDetails ?? [])].flatMap((detail) =>
    detail.operations.map((operation) => ({
      issueDate: formatDate(operation.operationDateSnapshot),
      operation
    }))
  );
}

function summaryImageHeight(input: ChargeDocumentsInput): number {
  const sections = summaryImageSections(input);
  const visualRows = sections.reduce((sum, section) => sum + 2 + section.rows.length + section.rows.reduce((count, row) => count + contractLines(row.operation.contractNumberSnapshot, row.operation.billingObservationsSnapshot).length, 0), 0);
  return Math.max(620, 370 + Math.max(visualRows, 1) * 27 + 150);
}

// Resumo em SVG (o app converte em PNG pela janela do Electron; o site, pelo navegador).
export function buildChargeSummarySvg(input: ChargeDocumentsInput): { svg: string; width: number; height: number } {
  return { svg: buildSummarySvg(input), width: SUMMARY_IMAGE_WIDTH, height: summaryImageHeight(input) };
}

function buildSummarySvg(input: ChargeDocumentsInput): string {
  const width = SUMMARY_IMAGE_WIDTH;
  const height = summaryImageHeight(input);
  const innerX = 34;
  const innerWidth = width - innerX * 2;
  const rightX = width - 48;
  const primary = safeHexColor(input.organization.primaryColor, "#17130f");
  const accent = safeHexColor(input.organization.accentColor, "#1d7a4c");
  const charge = input.detail.charge;
  const sections = summaryImageSections(input);
  const totalOpenCents = [input.detail, ...(input.relatedOpenChargeDetails ?? [])].reduce((sum, detail) => sum + detail.charge.openAmountCents, 0);
  const chargeCount = 1 + (input.relatedOpenChargeDetails?.length ?? 0);
  let cursorY = 256;
  const sectionMarkup = sections.map((section) => {
    const sectionY = cursorY;
    cursorY += 25;
    const rowsMarkup = section.rows.map((item) => {
      const y = cursorY;
      const operation = item.operation;
      const contract = contractLines(operation.contractNumberSnapshot, operation.billingObservationsSnapshot);
      cursorY += 25 + contract.length * 19;
      const companyName = chargeOperationCompanyName(operation);
      const brandColors = chargeBrandSvgColors(operation.issuerNameSnapshot || operation.ownLegalEntityNameSnapshot);
      const rowBackground = brandColors
        ? `<rect x="${innerX}" y="${y - 16}" width="${innerWidth}" height="22" rx="3" fill="${brandColors.background}"/><rect x="${innerX}" y="${y - 16}" width="4" height="22" rx="2" fill="${brandColors.stripe}"/>`
        : "";
      return `
      ${rowBackground}
      ${contract.map((line, index) => `<text x="236" y="${y + 17 + index * 19}" class="cell">${escapeXml(line)}</text>`).join("")}
      <text x="48" y="${y}" class="cell">${escapeXml(item.issueDate)}</text>
      <text x="166" y="${y}" class="cell">${escapeXml(operation.fiscalDocumentNumberSnapshot ?? "-")}</text>
      <text x="236" y="${y}" class="cell issuer">${escapeXml(clipText(chargeIssuerLabel(operation), 14))}</text>
      <text x="350" y="${y}" class="cell">${escapeXml(clipText(companyName, 36))}</text>
      <text x="622" y="${y}" class="cell">${escapeXml(formatChargeOperationScope(operation.operationScopeSnapshot))}</text>
      <text x="760" y="${y}" class="cell right">${escapeXml(chargeQuantityText(operation))}</text>
      <text x="${rightX}" y="${y}" class="cell right">R$ ${escapeXml(formatCents(operation.serviceAmountCentsSnapshot))} x NF ${escapeXml(operation.fiscalDocumentNumberSnapshot ?? "-")}</text>
    `;
    }).join("");
    const subtotalY = cursorY + 3;
    cursorY += 30;
    return `
      <rect x="${innerX}" y="${sectionY - 17}" width="${innerWidth}" height="22" rx="5" fill="#efe5d2"/>
      <text x="48" y="${sectionY}" class="section">${escapeXml(section.title)}</text>
      ${rowsMarkup}
      <text x="930" y="${subtotalY}" class="subtotal-label right">${escapeXml(sectionSubtotalLabel(section))}</text>
      <text x="${rightX}" y="${subtotalY}" class="subtotal right">R$ ${escapeXml(formatCents(section.amountCents))}</text>
    `;
  }).join("");
  const emptyRows = sections.length === 0 ? `<text x="48" y="266" class="cell">Nenhuma operacao vinculada a esta cobranca.</text>` : "";
  const tableFooterY = sections.length ? cursorY : 292;
  const totalBoxY = tableFooterY + 16;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    .title{font:700 25px Arial,sans-serif;fill:#fff8ec}
    .sub{font:700 14px Arial,sans-serif;fill:#d9c6a8}
    .muted{font:12px Arial,sans-serif;fill:#6e6253}
    .label{font:700 12px Arial,sans-serif;fill:#9a7044;text-transform:uppercase}
    .value{font:700 20px Arial,sans-serif;fill:#17130f}
    .cell{font:12px Arial,sans-serif;fill:#17130f}
    .head{font:700 12px Arial,sans-serif;fill:#5d5144}
    .issuer{font-weight:700}
    .section{font:700 13px Arial,sans-serif;fill:#17130f}
    .subtotal{font:700 12px Arial,sans-serif;fill:#17130f}
    .subtotal-label{font:700 11px Arial,sans-serif;fill:#9a7044}
    .charge-number{font:700 16px Arial,sans-serif;fill:#fff8ec;text-anchor:end}
    .charge-date{font:700 13px Arial,sans-serif;fill:#d9c6a8;text-anchor:end}
    .right{text-anchor:end}
  </style>
  <rect width="${width}" height="${height}" fill="#f8f5ed"/>
  <rect x="0" y="0" width="${width}" height="88" fill="${primary}"/>
  <rect x="0" y="88" width="${width}" height="4" fill="${accent}"/>
  <text x="34" y="38" class="title">${charge.status === "DRAFT" && charge.notes === "PREVIA INTERNA" ? "PRÉVIA INTERNA - FECHAMENTO" : "FECHAMENTO DE SERVIÇOS"}</text>
  <text x="34" y="64" class="sub">${escapeXml(clipText(input.organization.appDisplayName, 52))}</text>
  <text x="${rightX}" y="38" class="charge-number">${charge.status === "DRAFT" && charge.notes === "PREVIA INTERNA" ? "NÃO EMITIDA" : escapeXml(chargePeriodLabel(charge, true))}</text>
  <text x="${rightX}" y="63" class="charge-date">Vencimento: ${escapeXml(formatDate(charge.dueDate))}</text>

  <rect x="34" y="118" width="486" height="58" rx="8" fill="#fffdf8" stroke="#cbb895"/>
  <text x="52" y="142" class="label">Cliente</text>
  <text x="52" y="166" class="value">${escapeXml(clipText(input.client.displayName, 40))}</text>

  <rect x="546" y="118" width="${width - 580}" height="58" rx="8" fill="#fffdf8" stroke="#cbb895"/>
  <text x="564" y="142" class="label">Periodo</text>
  <text x="564" y="166" class="value">${escapeXml(formatDate(charge.periodStart))} a ${escapeXml(formatDate(charge.periodEnd))}</text>

  <text x="34" y="202" class="label">${chargeCount > 1 ? `Operacoes em ${chargeCount} cobrancas abertas` : "Operacoes cobradas"}</text>
  <rect x="${innerX}" y="216" width="${innerWidth}" height="1" fill="#d8c8aa"/>
  <text x="48" y="236" class="head">DATA NF</text>
  <text x="166" y="236" class="head">NF</text>
  <text x="236" y="236" class="head">EMITENTE</text>
  <text x="350" y="236" class="head">EMPRESA</text>
  <text x="622" y="236" class="head">TIPO</text>
  <text x="760" y="236" class="head right">SACAS</text>
  <text x="${rightX}" y="236" class="head right">VALOR X NF</text>
  ${sectionMarkup}
  ${emptyRows}

  <rect x="${innerX}" y="${totalBoxY}" width="${innerWidth}" height="58" rx="8" fill="#edf7ed" stroke="${accent}"/>
  <text x="52" y="${totalBoxY + 21}" class="label">${chargeCount > 1 ? "Valor total em aberto" : charge.finalAmountCents < 0 ? "Saldo a favor do cliente (desconta na proxima cobranca)" : charge.paidAmountCents > 0 ? "Valor em aberto" : "Valor final a cobrar"}</text>
  ${chargeCount > 1 ? `<text x="52" y="${totalBoxY + 42}" class="muted">Inclui a cobranca atual e outras cobrancas abertas do mesmo cliente no periodo.</text>` : charge.paidAmountCents > 0 ? `<text x="52" y="${totalBoxY + 42}" class="muted">Pago: R$ ${escapeXml(formatCents(charge.paidAmountCents))} de R$ ${escapeXml(formatCents(charge.finalAmountCents))}</text>` : ""}
  <text x="${rightX}" y="${totalBoxY + 35}" class="value right">R$ ${escapeXml(chargeCount === 1 && charge.finalAmountCents < 0 ? formatSignedCents(charge.finalAmountCents) : formatCents(totalOpenCents))}</text>
  ${graonexSvgFooter(width, height - 15)}
</svg>`;
  return svg;
}

function summaryImageSections(input: ChargeDocumentsInput): SummarySection[] {
  const clientShort = clientShortName(input.client.displayName);
  const sections = new Map<string, SummarySection>();
  for (const row of summaryImageOperationRows(input)) {
    const operation = row.operation;
    const packaging = isPackagingSnapshot(operation);
    const key = `${packaging ? "PACKAGING" : operation.operationScopeSnapshot}|${operation.serviceRateCentsSnapshot}`;
    if (!sections.has(key)) {
      const scopeText = operation.operationScopeSnapshot === "INTERNAL" ? "INTERNO" : "EXTERNO";
      sections.set(key, { title: `${clientShort} ${scopeText}`, rows: [], sacks: 0, amountCents: 0, rateCents: operation.serviceRateCentsSnapshot, scope: operation.operationScopeSnapshot, packaging });
    }
    const section = sections.get(key);
    if (!section) continue;
    section.rows.push(row);
    section.sacks += decimalNumber(operation.quantitySacksDecimalSnapshot);
    section.amountCents += operation.serviceAmountCentsSnapshot;
  }
  const rawSections = Array.from(sections.values());
  const defaultInternalRateCents = Math.max(0, ...rawSections.filter((section) => section.scope === "INTERNAL" && !section.packaging).map((section) => section.rateCents));
  return rawSections.map((section) => {
    if (section.packaging) return { ...section, title: `${clientShort} SACARIA (BIG BAG)` };
    const scopeText = section.scope === "INTERNAL" ? "INTERNO" : "EXTERNO";
    const destinations = Array.from(new Set(section.rows.map((row) => chargeOperationCompanyName(row.operation).trim()).filter((value) => value && value !== "-")));
    if (section.scope === "INTERNAL") {
      if (destinations.length === 1 && section.rateCents !== defaultInternalRateCents) {
        return {
          ...section,
          title: `${clientShort} ${destinationShortName(destinations[0])}`
        };
      }
      return {
        ...section,
        title: `${clientShort} ${scopeText}`
      };
    }
    return {
      ...section,
      title: destinations.length === 1 ? `${clientShort} VENDAS ${destinations[0].toUpperCase()}` : `${clientShort} ${scopeText}`
    };
  }).sort((a, b) => sectionRank(a.title) - sectionRank(b.title) || a.title.localeCompare(b.title, "pt-BR"));
}

function sectionRank(title: string): number {
  if (title.includes("INTERNO")) return 0;
  if (title.includes("VENDAS")) return 1;
  if (title.includes("EXTERNO")) return 2;
  return 3;
}

function clientShortName(value: string): string {
  const first = value.trim().split(/\s+/)[0];
  return first ? first.toUpperCase() : "CLIENTE";
}

function destinationShortName(value: string): string {
  const first = value.trim().split(/\s+/)[0];
  return first ? first.toUpperCase() : value.toUpperCase();
}

function decimalNumber(value: string): number {
  return Number(value.replace(",", ".")) || 0;
}

function formatDecimal(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
}

function hashFile(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function sanitizeSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80);
}

function formatCents(value: number): string {
  const abs = Math.abs(value);
  return `${Math.floor(abs / 100).toLocaleString("pt-BR")},${String(abs % 100).padStart(2, "0")}`;
}

function formatSignedCents(value: number): string {
  if (value < 0) return `- ${formatCents(value)}`;
  return formatCents(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatDateTime(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return formatDate(value);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false
  }).format(parsed);
}

function formatTaxId(value: string | null | undefined): string {
  const digits = value?.replace(/\D/g, "") ?? "";
  if (digits.length !== 14) return value ?? "-";
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function decimalTextBr(value: string): string {
  return value.replace(".", ",");
}

function translatePeriodicity(value: string): string {
  const labels: Record<string, string> = {
    WEEKLY: "Semanal",
    BIWEEKLY: "Quinzenal",
    MONTHLY: "Mensal",
    QUARTERLY: "Trimestral",
    CUSTOM: "Personalizada"
  };
  return labels[value] ?? value;
}

function truncate(value: string, usedFont: PDFFont, size: number, maxWidth: number): string {
  if (usedFont.widthOfTextAtSize(value, size) <= maxWidth) return value;
  let text = value;
  while (text.length > 1 && usedFont.widthOfTextAtSize(`${text}...`, size) > maxWidth) {
    text = text.slice(0, -1);
  }
  return `${text}...`;
}

function safeHexColor(value: string | null | undefined, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value ?? "") ? String(value) : fallback;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function clipText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, Math.max(1, maxLength - 3))}...`;
}

// PHT: notas do CT-e (frete) da cobranca, no padrao visual da cobranca (PDF e planilha).
export async function buildChargeCtePdf(input: ChargeDocumentsInput, data: ChargeCteData): Promise<Uint8Array> {
  if (!data.rows.length) throw new Error(CTE_SHEET_EMPTY_MESSAGE);
  const { organization, ownLegalEntity, client, clientLegalEntity, detail } = input;
  const { charge } = detail;
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 28;
  const contentWidth = pageWidth - margin * 2;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const dark = rgb(0.07, 0.055, 0.04);
  const ink = rgb(0.1, 0.08, 0.06);
  const muted = rgb(0.36, 0.32, 0.26);
  const border = rgb(0.73, 0.63, 0.49);
  const soft = rgb(0.965, 0.94, 0.885);
  const paper = rgb(1, 0.99, 0.965);
  const gold = rgb(0.69, 0.49, 0.29);
  const green = rgb(0.035, 0.36, 0.24);
  const headerText = rgb(1, 0.96, 0.88);
  const isGraoBrand = `${organization.slug} ${organization.displayName} ${ownLegalEntity.tradeName}`.toLowerCase().includes("grao");
  const headerColor = isGraoBrand ? rgb(0.015, 0.19, 0.13) : dark;
  const style = { font, bold, ink, muted, border, paper, gold, green };

  let page = doc.addPage([pageWidth, pageHeight]);
  page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: rgb(0.985, 0.965, 0.925) });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 88, width: contentWidth, height: 88, color: headerColor });
  page.drawRectangle({ x: margin, y: pageHeight - margin - 90, width: contentWidth, height: 2, color: gold });
  const logo = await embedLogo(doc, organization);
  if (logo) {
    const logoBox = fitImage(logo.width, logo.height, 58, 58);
    page.drawImage(logo.image, { x: margin + 12, y: pageHeight - margin - 72, width: logoBox.width, height: logoBox.height });
  }
  const headerX = margin + 82;
  page.drawText("NOTAS DO CT-e (FRETE)", { x: headerX, y: pageHeight - margin - 24, size: 14, font: bold, color: headerText });
  page.drawText(ownLegalEntity.tradeName, { x: headerX, y: pageHeight - margin - 42, size: 9, font: bold, color: rgb(0.84, 0.75, 0.63) });
  drawTextBox(page, `${ownLegalEntity.legalName}\nCNPJ: ${formatTaxId(ownLegalEntity.cnpj)}`, headerX, pageHeight - margin - 49, 265, 30, { font, bold, size: 7.1, minSize: 5.8, lineHeight: 1.14, maxLines: 2, color: headerText });
  drawRightText(page, chargePeriodLabel(charge, true), pageWidth - margin - 145, pageHeight - margin - 24, 130, bold, 9, headerText);
  drawRightText(page, `Emissão: ${formatDate(charge.issueDate ?? charge.createdAt)}`, pageWidth - margin - 145, pageHeight - margin - 42, 130, font, 7, rgb(0.82, 0.76, 0.67));

  let y = pageHeight - margin - 110;
  const boxGap = 10;
  const boxWidth = (contentWidth - boxGap) / 2;
  drawInfoBox(page, "CLIENTE", clientLines(client, clientLegalEntity), margin, y, boxWidth, 54, style);
  drawInfoBox(page, "PERÍODO", [`${formatDate(charge.periodStart)} a ${formatDate(charge.periodEnd)}`, `Periodicidade: ${translatePeriodicity(charge.periodicity)}`], margin + boxWidth + boxGap, y, boxWidth, 54, style);
  y -= 54 + 14;

  const columns = [
    { title: "DATA", x: margin + 8, width: 60, right: false },
    { title: "EMPRESA", x: margin + 74, width: 170, right: false },
    { title: "NF", x: margin + 250, width: 44, right: false },
    { title: "DESTINO", x: margin + 300, width: 120, right: false },
    { title: "SACAS", x: margin + 400, width: 70, right: true },
    { title: "VALOR CT-e", x: margin + contentWidth - 100, width: 90, right: true }
  ];
  const drawTableHeader = (): void => {
    page.drawRectangle({ x: margin, y: y - 20, width: contentWidth, height: 20, color: headerColor });
    columns.forEach((column) => {
      if (column.right) drawRightText(page, column.title, column.x, y - 13, column.width, bold, 6.5, headerText);
      else page.drawText(column.title, { x: column.x, y: y - 13, size: 6.5, font: bold, color: headerText });
    });
    y -= 26;
  };
  drawSectionTitle(page, "Notas de referência do CT-e", margin, y, bold, ink, green);
  y -= 16;
  drawTableHeader();
  data.rows.forEach((row, index) => {
    if (y - 16 < 190) {
      page = addChargeContinuationPage(doc, pageWidth, pageHeight, margin, contentWidth, headerColor, gold, bold, headerText);
      y = pageHeight - margin - 70;
      drawTableHeader();
    }
    if (index % 2 === 1) page.drawRectangle({ x: margin, y: y - 14, width: contentWidth, height: 16, color: paper });
    const [year, month, day] = row.date.split("-");
    const rowCents = multiplyDecimalByCents(row.sacks, data.unitValueCents);
    page.drawText(`${day}/${month}/${year}`, { x: columns[0].x, y: y - 10, size: 7.5, font, color: ink });
    page.drawText(truncate(row.company, font, 7.5, 166), { x: columns[1].x, y: y - 10, size: 7.5, font, color: ink });
    page.drawText(row.nf, { x: columns[2].x, y: y - 10, size: 7.5, font: bold, color: ink });
    page.drawText(truncate(row.destination, font, 7.5, 116), { x: columns[3].x, y: y - 10, size: 7.5, font, color: ink });
    drawRightText(page, formatDecimal(decimalNumber(row.sacks)), columns[4].x, y - 10, columns[4].width, font, 7.5, ink);
    drawRightText(page, `R$ ${formatCents(rowCents)}`, columns[5].x, y - 10, columns[5].width, font, 7.5, ink);
    y -= 16;
  });

  const totalSacks = sumDecimalTexts(data.rows.map((row) => row.sacks));
  const totalCents = multiplyDecimalByCents(totalSacks, data.unitValueCents);
  page.drawRectangle({ x: margin, y: y - 20, width: contentWidth, height: 20, color: headerColor });
  page.drawText("TOTAL", { x: columns[0].x, y: y - 13, size: 8.5, font: bold, color: headerText });
  drawRightText(page, formatDecimal(decimalNumber(totalSacks)), columns[4].x, y - 13, columns[4].width, bold, 8.5, headerText);
  drawRightText(page, `R$ ${formatCents(totalCents)}`, columns[5].x, y - 13, columns[5].width, bold, 8.5, headerText);
  y -= 20;
  y -= 14;
  drawInfoBox(page, "CT-e", ["Frete (transporte por saca) referente às notas listadas acima."], margin, y, contentWidth - 260 - boxGap, 60, style);
  // Caixa de destaque do valor total (mesmo destaque das linhas de total das planilhas).
  const totalBoxX = margin + contentWidth - 260;
  page.drawRectangle({ x: totalBoxX, y: y - 84, width: 260, height: 84, color: headerColor });
  page.drawRectangle({ x: totalBoxX, y: y - 84, width: 260, height: 2, color: gold });
  page.drawText("VALOR TOTAL DO CT-e", { x: totalBoxX + 12, y: y - 20, size: 7, font: bold, color: gold });
  page.drawText(`R$ ${formatCents(totalCents)}`, { x: totalBoxX + 12, y: y - 50, size: 22, font: bold, color: headerText });
  page.drawText(`${data.rows.length} notas · ${formatDecimal(decimalNumber(totalSacks))} sacas × R$ ${formatCents(data.unitValueCents)}`, { x: totalBoxX + 12, y: y - 72, size: 7.5, font, color: headerText });

  page.drawText(`Gerado pelo Sistema de Operações de Café em ${formatDateTime(new Date().toISOString())}`, { x: margin, y: 22, size: 6.5, font, color: muted });
  page.drawText(`${organization.appDisplayName} | PHT - notas do CT-e`, { x: pageWidth - margin - 250, y: 22, size: 6.5, font: bold, color: gold });
  await addGraonexPdfFooter(doc, font);
  doc.getPages().forEach((currentPage, index, pages) => {
    drawRightText(currentPage, `${index + 1} / ${pages.length}`, pageWidth - margin - 60, 7.2, 60, font, 6.5, muted);
  });
  return doc.save();
}

// Planilha PHT no padrao das planilhas de cobranca: cabecalho escuro, linhas listradas,
// rodape Grãonex, e no fim o total de sacas x valor por saca (formulas).
export async function buildChargeCteWorkbook(input: ChargeDocumentsInput, data: ChargeCteData): Promise<Buffer> {
  if (!data.rows.length) throw new Error(CTE_SHEET_EMPTY_MESSAGE);
  const charge = input.detail.charge;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Grãonex";
  const sheet = workbook.addWorksheet("PHT");
  sheet.columns = [
    { key: "date", width: 14 },
    { key: "company", width: 26 },
    { key: "nf", width: 12 },
    { key: "destination", width: 26 },
    { key: "sacks", width: 14 }
  ];
  sheet.mergeCells("A1:E1");
  sheet.getCell("A1").value = "NOTAS DO CT-e (FRETE)";
  sheet.getCell("A1").font = { bold: true, size: 13, color: { argb: "FF08503D" } };
  sheet.mergeCells("A2:E2");
  sheet.getCell("A2").value = `PHT · ${chargePeriodLabel(charge, true)}`;
  sheet.getCell("A2").font = { italic: true, color: { argb: "FF5C5242" } };

  const headerRow = sheet.getRow(4);
  headerRow.values = ["DATA", "EMPRESA", "NF", "DESTINO", "SACAS"];
  headerRow.font = { bold: true, color: { argb: "FFFFF5E0" } };
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF08503D" } };
    cell.alignment = { vertical: "middle" };
  });
  data.rows.forEach((row, index) => {
    const [year, month, day] = row.date.split("-").map(Number);
    const added = sheet.addRow({ date: new Date(Date.UTC(year, month - 1, day)), company: row.company, nf: Number(row.nf), destination: row.destination, sacks: Number(row.sacks) });
    added.getCell("date").numFmt = "dd/mm/yyyy";
    added.getCell("sacks").numFmt = "#,##0.00";
    if (index % 2 === 1) added.eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFBF6EA" } }; });
  });
  const first = 5;
  const last = data.rows.length + 4;
  const totalSacks = data.rows.reduce((sum, row) => sum + Number(row.sacks), 0);
  const totalValue = (totalSacks * data.unitValueCents) / 100;
  sheet.addRow([]);
  const totalLabel = sheet.addRow(["TOTAL DE SACAS", "", "", "", { formula: `SUM(E${first}:E${last})`, result: totalSacks }]);
  totalLabel.font = { bold: true };
  totalLabel.getCell("E").numFmt = "#,##0.00";
  const unitRow = sheet.addRow(["VALOR POR SACA", "", "", "", data.unitValueCents / 100]);
  unitRow.getCell("E").numFmt = "R$ #,##0.00";
  const valueRow = sheet.addRow(["VALOR DO CT-e", "", "", "", { formula: `E${totalLabel.number}*E${unitRow.number}`, result: totalValue }]);
  valueRow.font = { bold: true };
  valueRow.getCell("E").numFmt = "R$ #,##0.00";
  valueRow.eachCell((cell) => { cell.border = { top: { style: "thin", color: { argb: "FF08503D" } } }; });
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  sheet.headerFooter.oddFooter = `&L${GRAONEX_FOOTER_TEXT}&RPagina &P de &N`;
  sheet.headerFooter.evenFooter = `&L${GRAONEX_FOOTER_TEXT}&RPagina &P de &N`;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

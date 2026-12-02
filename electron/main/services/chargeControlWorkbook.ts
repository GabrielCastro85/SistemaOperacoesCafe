import ExcelJS from "exceljs";
import type { ClientCharge, ClientPayment } from "../../../src/shared/types/domain.js";
import { GRAONEX_FOOTER_TEXT, graonexIconDataUrl } from "./generatedDocumentBranding.js";

export interface ChargeControlPaymentAllocation {
  payment: ClientPayment;
  allocatedAmountCents: number;
}

export interface ChargeControlRow {
  charge: ClientCharge;
  clientName: string;
  companyName: string;
  payments: ChargeControlPaymentAllocation[];
}

export interface ChargeControlWorkbookInput {
  rows: ChargeControlRow[];
  filterDescription?: string | null;
  generatedAt?: Date;
}

const darkGreen = "063F2E";
const paleGreen = "EFF8F2";
const cream = "FBF6EB";
const gold = "C9A66B";
const ink = "261D16";
const muted = "6E5D50";
const border = "CDBEAA";

export async function buildChargeControlWorkbook(input: ChargeControlWorkbookInput): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const generatedAt = input.generatedAt ?? new Date();
  const rows = openChargeRows(input.rows);
  workbook.creator = "Grãonex";
  workbook.created = generatedAt;
  workbook.modified = generatedAt;

  const sheet = workbook.addWorksheet("Controle para impressao", {
    views: [{ state: "frozen", ySplit: 4, activeCell: "A5" }],
    pageSetup: {
      orientation: "portrait",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.15, right: 0.15, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.15 }
    }
  });

  sheet.columns = [
    { width: 25 },
    { width: 20 },
    { width: 15 },
    { width: 18 },
    { width: 17 },
    { width: 11 }
  ];

  sheet.mergeCells("A1:F1");
  const title = sheet.getCell("A1");
  title.value = "CONTROLE INTERNO DE PAGAMENTOS";
  title.font = { name: "Aptos Display", size: 18, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = solidFill(darkGreen);
  title.alignment = { vertical: "middle", horizontal: "center" };
  sheet.getRow(1).height = 27;

  sheet.mergeCells("A2:F2");
  const subtitle = sheet.getCell("A2");
  subtitle.value = `Preencha o valor e a data de cada pagamento. Gerado em ${formatDateTimeBr(generatedAt)}.`;
  subtitle.font = { name: "Aptos", size: 10, italic: true, color: { argb: `FF${muted}` } };
  subtitle.fill = solidFill(cream);
  subtitle.alignment = { vertical: "middle", horizontal: "center" };
  sheet.getRow(2).height = 18;

  sheet.addRow([]);
  const header = sheet.addRow([
    "Cliente/corretor",
    "Periodo da planilha",
    "Saldo em aberto",
    "Valor pago (R$)",
    "Data do pagamento",
    "Conferido"
  ]);
  styleHeaderRow(header);

  rows.forEach((item, index) => {
    const firstRowNumber = sheet.rowCount + 1;
    const first = sheet.addRow([
      item.clientName,
      `${formatDateOnlyBr(item.charge.periodStart)} a ${formatDateOnlyBr(item.charge.periodEnd)}`,
      item.charge.openAmountCents / 100,
      "1º pagamento: __________________",
      "",
      "☐"
    ]);
    const second = sheet.addRow(["", "", "", "2º pagamento: __________________", "", "☐"]);
    const secondRowNumber = sheet.rowCount;

    sheet.mergeCells(`A${firstRowNumber}:A${secondRowNumber}`);
    sheet.mergeCells(`B${firstRowNumber}:B${secondRowNumber}`);
    sheet.mergeCells(`C${firstRowNumber}:C${secondRowNumber}`);
    stylePaymentPair(first, second, index % 2 === 0);
  });

  const lastRow = Math.max(4, sheet.rowCount);
  sheet.autoFilter = { from: "A4", to: "F4" };
  sheet.pageSetup.printArea = `A1:F${lastRow}`;
  sheet.pageSetup.printTitlesRow = "1:4";
  sheet.headerFooter.oddFooter = `&L${GRAONEX_FOOTER_TEXT}&RPágina &P de &N`;
  sheet.headerFooter.evenFooter = `&L${GRAONEX_FOOTER_TEXT}&RPágina &P de &N`;
  sheet.properties.defaultRowHeight = 20;

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// Folha para imprimir e anotar os pagamentos das cobrancas em aberto: resumo no
// topo (cobrancas, clientes, vencidas, total), uma faixa por cobranca com
// cliente/empresa/periodicidade, periodo e vencimento (marca "Vencida"), saldo
// (e quanto ja foi pago) e dois campos para anotar valor, data e conferido.
// Continua compacta (A4 em pe) para caber muitas cobrancas por folha.
export function buildChargeControlPrintHtml(input: ChargeControlWorkbookInput): string {
  const generatedAt = input.generatedAt ?? new Date();
  const today = isoDateInSaoPaulo(generatedAt);
  const graonexIcon = graonexIconDataUrl();
  const charges = openChargeRows(input.rows).sort((left, right) =>
    left.clientName.localeCompare(right.clientName, "pt-BR", { sensitivity: "base" })
    || left.charge.periodStart.localeCompare(right.charge.periodStart));
  const isOverdue = (charge: ClientCharge) => Boolean(charge.dueDate && charge.dueDate.slice(0, 10) < today) || charge.status === "OVERDUE";
  const totalOpenCents = charges.reduce((sum, item) => sum + item.charge.openAmountCents, 0);
  const overdue = charges.filter((item) => isOverdue(item.charge));
  const overdueCents = overdue.reduce((sum, item) => sum + item.charge.openAmountCents, 0);
  const clients = new Set(charges.map((item) => item.clientName.trim().toLocaleUpperCase("pt-BR"))).size;

  const rows = charges.map((item, index) => {
    const { charge } = item;
    const late = isOverdue(charge);
    const details = [item.companyName, PERIODICITY_LABELS[charge.periodicity] ?? ""].filter(Boolean).map(escapeHtml).join(" · ");
    const due = charge.dueDate
      ? late
        ? `<span class="tag tag--late">Vencida ${escapeHtml(formatDayMonthBr(charge.dueDate))}</span>`
        : `<small>Vence ${escapeHtml(formatDayMonthBr(charge.dueDate))}</small>`
      : "";
    const paidNote = charge.paidAmountCents > 0
      ? `<small>de ${escapeHtml(formatCurrencyBr(charge.finalAmountCents))}</small><small>já pago ${escapeHtml(formatCurrencyBr(charge.paidAmountCents))}</small>`
      : "";
    const writeRow = (number: number) => `
          <td class="write"><span class="n">${number}º</span><span class="line">R$</span></td>
          <td class="write date"><span class="line">&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;/</span></td>
          <td class="check"><span class="box"></span></td>`;
    return `
      <tbody class="charge${index % 2 === 1 ? " charge--alt" : ""}${late ? " charge--late" : ""}">
        <tr>
          <td rowspan="2" class="client"><strong>${escapeHtml(item.clientName)}</strong>${details ? `<small>${details}</small>` : ""}</td>
          <td rowspan="2" class="period"><span>${escapeHtml(formatPeriodBr(charge.periodStart, charge.periodEnd))}</span>${due}</td>
          <td rowspan="2" class="money"><strong>${escapeHtml(formatCurrencyBr(charge.openAmountCents))}</strong>${paidNote}</td>${writeRow(1)}
        </tr>
        <tr>${writeRow(2)}
        </tr>
      </tbody>`;
  }).join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Controle interno de pagamentos</title>
  <style>
    @page { size: A4 portrait; margin: 8mm 7mm 11mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #231b14; font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; font-size: 7.8pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .top { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; padding: 0 2px 6px; border-bottom: 2px solid #063f2e; }
    .eyebrow { color: #a07a3f; font-size: 6.8pt; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
    h1 { margin: 1px 0 0; color: #063f2e; font-size: 14pt; font-weight: 700; letter-spacing: -.01em; }
    .meta { color: #6e5d50; font-size: 7pt; line-height: 1.45; text-align: right; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 7px 0 8px; }
    .kpi { padding: 5px 8px; border: 1px solid #e3d8c6; border-radius: 6px; background: #fbf8f2; }
    .kpi span { display: block; color: #6e5d50; font-size: 6.5pt; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
    .kpi strong { display: block; margin-top: 1px; font-size: 11pt; }
    .kpi small { color: #6e5d50; font-size: 6.8pt; }
    .kpi--late { border-color: #f0c9c4; background: #fdf3f2; }
    .kpi--late strong { color: #a3261b; }
    .kpi--total { border-color: #063f2e; background: #063f2e; color: #fff; }
    .kpi--total span { color: #cfe3d8; }
    table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    th { padding: 5px 6px; background: #063f2e; color: #fff; font-size: 6.6pt; font-weight: 700; letter-spacing: .05em; text-align: left; text-transform: uppercase; }
    th:first-child { border-top-left-radius: 5px; }
    th:last-child { border-top-right-radius: 5px; text-align: center; }
    th.num { text-align: right; }
    tbody.charge { break-inside: avoid; page-break-inside: avoid; }
    td { height: 20px; padding: 2px 6px; border-bottom: 1px solid #ece3d5; vertical-align: middle; }
    tbody.charge tr:last-child td { border-bottom: 1px solid #d8cab4; }
    tbody.charge--alt td.client, tbody.charge--alt td.period, tbody.charge--alt td.money { background: #f7faf8; }
    tbody.charge--late td.client { box-shadow: inset 3px 0 0 #c0392b; }
    td.client strong { display: block; font-size: 8.2pt; line-height: 1.2; }
    td small { display: block; color: #7a6a5c; font-size: 6.6pt; line-height: 1.3; }
    td.period span { white-space: nowrap; }
    td.money { padding-right: 10px; text-align: right; white-space: nowrap; }
    td.money strong { font-size: 8.8pt; }
    .tag { display: inline-block; margin-top: 1px; padding: 0 5px; border-radius: 8px; font-size: 6.4pt; font-weight: 700; }
    .tag--late { background: #fbe3e0; color: #a3261b; }
    td.write { padding-top: 4px; }
    td.write .n { display: inline-block; width: 15px; color: #a07a3f; font-weight: 700; }
    td.write .line { display: inline-block; width: calc(100% - 17px); padding-left: 2px; border-bottom: 1px dotted #a99a86; color: #9b8b78; font-size: 7pt; }
    td.write.date .line { width: 100%; text-align: center; }
    td.check { text-align: center; }
    td.check .box { display: inline-block; width: 10px; height: 10px; border: 1.3px solid #063f2e; border-radius: 2px; }
    tfoot td { height: 24px; padding: 4px 6px; border: 0; background: #eef5f1; font-weight: 700; }
    tfoot td.label { border-bottom-left-radius: 5px; }
    tfoot td.total { color: #063f2e; font-size: 10pt; text-align: right; white-space: nowrap; }
    tfoot td.rest { border-bottom-right-radius: 5px; color: #6e5d50; font-size: 6.8pt; font-weight: 600; }
    .client-col { width: 27%; }
    .period-col { width: 19%; }
    .amount-col { width: 16%; }
    .paid-col { width: 19%; }
    .date-col { width: 12%; }
    .check-col { width: 7%; }
    .empty { margin: 18px 0; color: #6e5d50; text-align: center; }
    .graonex-footer { position: fixed; left: 0; right: 0; bottom: -7mm; display: flex; align-items: center; justify-content: center; gap: 5px; color: #43554a; font-size: 7pt; opacity: .72; }
    .graonex-footer img { width: 14px; height: 14px; object-fit: contain; }
  </style>
</head>
<body>
  <header class="top">
    <div>
      <div class="eyebrow">Controle interno</div>
      <h1>Pagamentos das cobranças em aberto</h1>
    </div>
    <div class="meta">${escapeHtml(input.filterDescription ?? "Todas as cobranças selecionadas")}<br>Gerado em ${escapeHtml(formatDateTimeBr(generatedAt))}</div>
  </header>
  <section class="summary">
    <div class="kpi"><span>Cobranças em aberto</span><strong>${charges.length}</strong></div>
    <div class="kpi"><span>Clientes</span><strong>${clients}</strong></div>
    <div class="kpi${overdue.length ? " kpi--late" : ""}"><span>Vencidas</span><strong>${overdue.length}</strong>${overdue.length ? `<small>${escapeHtml(formatCurrencyBr(overdueCents))}</small>` : ""}</div>
    <div class="kpi kpi--total"><span>Total em aberto</span><strong>${escapeHtml(formatCurrencyBr(totalOpenCents))}</strong></div>
  </section>
  ${charges.length ? `<table>
    <colgroup><col class="client-col"><col class="period-col"><col class="amount-col"><col class="paid-col"><col class="date-col"><col class="check-col"></colgroup>
    <thead>
      <tr>
        <th>Cliente / corretor</th>
        <th>Período e vencimento</th>
        <th class="num">Saldo em aberto</th>
        <th>Valor recebido</th>
        <th>Data</th>
        <th>OK</th>
      </tr>
    </thead>
    ${rows}
    <tfoot>
      <tr>
        <td class="label" colspan="2">Total em aberto · ${charges.length} cobrança(s)</td>
        <td class="total">${escapeHtml(formatCurrencyBr(totalOpenCents))}</td>
        <td class="rest" colspan="3">Recebido no total: R$ ____________</td>
      </tr>
    </tfoot>
  </table>` : `<p class="empty">Nenhuma cobrança em aberto com esses filtros.</p>`}
  <footer class="graonex-footer">${graonexIcon ? `<img src="${graonexIcon}" alt="">` : ""}<span>Gerado por Grãonex · graonex.com.br</span></footer>
</body>
</html>`;
}

const PERIODICITY_LABELS: Record<string, string> = { WEEKLY: "Semanal", BIWEEKLY: "Quinzenal", MONTHLY: "Mensal", QUARTERLY: "Trimestral", CUSTOM: "Período livre" };

// "01/11 a 30/11/2026"; anos diferentes mostram os dois.
function formatPeriodBr(start: string, end: string): string {
  const startText = formatDateOnlyBr(start);
  const endText = formatDateOnlyBr(end);
  return start.slice(0, 4) === end.slice(0, 4) ? `${startText.slice(0, 5)} a ${endText}` : `${startText} a ${endText}`;
}

function formatDayMonthBr(value: string): string {
  return formatDateOnlyBr(value).slice(0, 5);
}

function isoDateInSaoPaulo(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  return parts.slice(0, 10);
}

function openChargeRows(rows: ChargeControlRow[]): ChargeControlRow[] {
  return rows.filter((item) => item.charge.openAmountCents > 0 && !["DRAFT", "CANCELLED", "REPLACED", "PAID"].includes(item.charge.status));
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = solidFill(darkGreen);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = thinBorder(gold);
  });
}

function stylePaymentPair(first: ExcelJS.Row, second: ExcelJS.Row, highlighted: boolean): void {
  const fill = solidFill(highlighted ? paleGreen : "FFFDF8");
  [first, second].forEach((row) => {
    row.height = 23;
    for (let column = 1; column <= 6; column += 1) {
      const cell = row.getCell(column);
      cell.font = { name: "Aptos", size: 8, color: { argb: `FF${ink}` } };
      cell.fill = fill;
      cell.alignment = {
        vertical: "middle",
        horizontal: column === 1 ? "left" : "center",
        wrapText: true
      };
      cell.border = thinBorder(border);
    }
  });
  first.getCell(1).font = { name: "Aptos", size: 8, bold: true, color: { argb: `FF${ink}` } };
  first.getCell(3).font = { name: "Aptos", size: 9, bold: true, color: { argb: `FF${ink}` } };
  first.getCell(3).numFmt = 'R$ #,##0.00;[Red]-R$ #,##0.00';
  first.getCell(6).font = { name: "Aptos", size: 13, color: { argb: `FF${darkGreen}` } };
  second.getCell(6).font = { name: "Aptos", size: 13, color: { argb: `FF${darkGreen}` } };
}

function solidFill(color: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb: `FF${color}` } };
}

function thinBorder(color: string): Partial<ExcelJS.Borders> {
  const side = { style: "thin" as const, color: { argb: `FF${color}` } };
  return { top: side, left: side, bottom: side, right: side };
}

function formatDateOnlyBr(value: string | null | undefined): string {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function formatDateTimeBr(value: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(value);
}

function formatCurrencyBr(valueCents: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valueCents / 100);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

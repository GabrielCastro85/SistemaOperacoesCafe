import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";

// pdf.js (o leitor de PDF do Firefox) para mostrar as paginas do contrato,
// posicionar o carimbo e sugerir o local da assinatura pelo texto do PDF.
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

export type PdfDocumentProxy = PDFDocumentProxy;
const activeRenders = new WeakMap<HTMLCanvasElement, { cancel: () => void; promise: Promise<void> }>();
export interface PdfRect { x: number; y: number; width: number; height: number }
export interface CanvasBox { left: number; top: number; width: number; height: number }

export async function loadPdf(bytes: Uint8Array): Promise<PdfDocumentProxy> {
  return pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise;
}

// Desenha a pagina no canvas e devolve as conversoes entre o quadro na tela
// (pixels) e o retangulo no PDF (pontos), que funcionam com pagina girada.
export async function renderPdfPage(pdf: PdfDocumentProxy, pageIndex: number, canvas: HTMLCanvasElement, scale: number): Promise<{
  pdfWidth: number;
  pdfHeight: number;
  toCanvasBox: (rect: PdfRect) => CanvasBox;
  toPdfRect: (box: CanvasBox) => PdfRect;
}> {
  const page = await pdf.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale: Math.max(0.4, scale) });
  // O pdf.js nao aceita dois desenhos ao mesmo tempo no mesmo canvas (ex.: o
  // usuario troca de pagina antes de terminar): cancela o anterior.
  activeRenders.get(canvas)?.cancel();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;
  const context = canvas.getContext("2d")!;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  const task = page.render({ canvasContext: context, viewport });
  activeRenders.set(canvas, task);
  try {
    await task.promise;
  } finally {
    if (activeRenders.get(canvas) === task) activeRenders.delete(canvas);
  }
  const [x0, y0, x1, y1] = page.view;
  return {
    pdfWidth: x1 - x0,
    pdfHeight: y1 - y0,
    toCanvasBox: (rect) => {
      const [ax, ay, bx, by] = viewport.convertToViewportRectangle([rect.x, rect.y, rect.x + rect.width, rect.y + rect.height]);
      return { left: Math.min(ax, bx), top: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
    },
    toPdfRect: (box) => {
      const [ax, ay] = viewport.convertToPdfPoint(box.left, box.top);
      const [bx, by] = viewport.convertToPdfPoint(box.left + box.width, box.top + box.height);
      return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
    }
  };
}

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

// Procura o nome ou o CNPJ da nossa empresa no texto, da ultima pagina para a
// primeira, preferindo a metade de baixo (onde ficam as assinaturas). Sugere o
// carimbo logo acima do texto encontrado; sem achar, fim da ultima pagina.
export async function suggestSignatureArea(pdf: PdfDocumentProxy, own: { legalName: string; tradeName: string; cnpj: string }): Promise<{ pageIndex: number; rect: PdfRect; reason: string }> {
  const cnpj = own.cnpj.replace(/\D/g, "");
  const nameWords = normalize(own.legalName || own.tradeName).replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["LTDA", "COMERCIO", "EXP", "EXPORTACAO", "IMPORTACAO"].includes(word)).slice(0, 2);
  const width = 210;
  const height = 66;
  let fallback: { pageIndex: number; rect: PdfRect; reason: string } | null = null;
  for (let pageIndex = pdf.numPages - 1; pageIndex >= 0; pageIndex -= 1) {
    const page = await pdf.getPage(pageIndex + 1);
    const [x0, y0, x1, y1] = page.view;
    const content = await page.getTextContent();
    const items = content.items.filter((item): item is typeof item & { str: string; transform: number[] } => "str" in item && typeof item.str === "string");
    const matches = items.filter((item) => {
      const text = normalize(item.str);
      const digits = item.str.replace(/\D/g, "");
      return (cnpj.length === 14 && digits.includes(cnpj)) || (nameWords.length > 0 && nameWords.every((word) => text.includes(word)));
    });
    for (const item of matches.sort((a, b) => a.transform[5] - b.transform[5])) {
      const tx = item.transform[4];
      // Bloco de assinatura: nome, CNPJ e papel ficam empilhados logo abaixo da
      // linha. Sobe ate a linha de texto mais alta do mesmo bloco (ate ~40 pt
      // acima, mesma coluna) e poe o carimbo acima dela, sobre a linha.
      const topItem = items
        .filter((other) => Math.abs(other.transform[4] - tx) < 160 && other.transform[5] >= item.transform[5] && other.transform[5] - item.transform[5] <= 40 && other.str.trim())
        .reduce((top, other) => (other.transform[5] > top.transform[5] ? other : top), item);
      const blockTop = topItem.transform[5];
      const rect = {
        x: Math.max(x0 + 8, Math.min(x1 - width - 8, tx - 6)),
        y: Math.max(y0 + 8, Math.min(y1 - height - 8, blockTop + 16)),
        width,
        height
      };
      const reason = `Sugestão: acima de "${topItem.str.trim().slice(0, 60)}" na página ${pageIndex + 1}.`;
      if (item.transform[5] < y0 + (y1 - y0) * 0.55) return { pageIndex, rect, reason };
      fallback ??= { pageIndex, rect, reason };
    }
  }
  if (fallback) return fallback;
  const last = await pdf.getPage(pdf.numPages);
  const [x0, y0, x1] = last.view;
  return {
    pageIndex: pdf.numPages - 1,
    rect: { x: Math.max(x0 + 8, x1 - width - 30), y: y0 + 50, width, height },
    reason: "Não achei o nome nem o CNPJ da nossa empresa no texto do PDF: coloquei o carimbo no fim da última página."
  };
}

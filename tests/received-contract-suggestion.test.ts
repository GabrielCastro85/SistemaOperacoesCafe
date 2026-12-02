import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

// O modulo da tela usa o pdf.js do navegador; no teste vale o mesmo pdf.js
// (versao "legacy", feita para Node).
vi.mock("pdfjs-dist", async () => await import("pdfjs-dist/legacy/build/pdf.mjs"));

// O modulo aponta o worker para o caminho do navegador; no Node, o do node_modules.
async function load() {
  const module = await import("../src/renderer/pages/confirmations/components/receivedContractPdf");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs", import.meta.url).href;
  return module;
}

async function contractPdf(withOwnName: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const first = doc.addPage([595, 842]);
  // Nome da nossa empresa na qualificacao (topo da 1a pagina) nao deve ganhar.
  first.drawText("COMPRADORA: VILLA COFFEE COMERCIO E EXP. LTDA, CNPJ 44.963.370/0005-23", { x: 60, y: 735, size: 8, font });
  const last = doc.addPage([595, 842]);
  last.drawText("PRIME COFFEE COMERCIO E EXPORTACAO DE CAFE LTDA", { x: 60, y: 236, size: 8, font });
  if (withOwnName) {
    last.drawText("VILLA COFFEE COMERCIO E EXP. LTDA", { x: 320, y: 236, size: 8, font });
    last.drawText("CNPJ 44.963.370/0005-23 - Compradora", { x: 320, y: 224, size: 8, font });
  }
  return doc.save();
}

describe("sugestao do local da assinatura no contrato recebido", () => {
  const own = { legalName: "VILLA COFFEE COMERCIO E EXP. LTDA", tradeName: "Villa Coffee Minas Gerais", cnpj: "44.963.370/0005-23" };

  it("acha o nome da nossa empresa no quadro de assinaturas (ultima pagina, metade de baixo)", async () => {
    const { loadPdf, suggestSignatureArea } = await load();
    const pdf = await loadPdf(await contractPdf(true));
    const suggestion = await suggestSignatureArea(pdf, own);
    expect(suggestion.pageIndex).toBe(1);
    expect(suggestion.rect.x).toBeCloseTo(314, 0);
    // Acima do nome (236) e da linha de assinatura: 236 + 16.
    expect(suggestion.rect.y).toBeCloseTo(252, 0);
    expect(suggestion.reason).toContain("VILLA COFFEE");
  }, 60_000);

  it("sem o nome no fim, usa a mencao que achou (qualificacao) e avisa; sem nada, fim da ultima pagina", async () => {
    const { loadPdf, suggestSignatureArea } = await load();
    const fromHeader = await suggestSignatureArea(await loadPdf(await contractPdf(false)), own);
    expect(fromHeader.pageIndex).toBe(0);
    const empty = await suggestSignatureArea(await loadPdf(await contractPdf(false)), { legalName: "OUTRA EMPRESA QUALQUER", tradeName: "", cnpj: "" });
    expect(empty.pageIndex).toBe(1);
    expect(empty.reason).toContain("Não achei");
  }, 60_000);
});

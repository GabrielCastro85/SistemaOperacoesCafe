import { P12Signer } from "@signpdf/signer-p12";
import { countExistingSignatures } from "../electron/main/services/incrementalPdfSigning";
import { readPfxCertificate } from "../electron/main/services/certificateSigning";
import { makeTestPfx } from "./helpers/testCertificate";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildDiscountLetterPdf, signDiscountLetterPdf, type DiscountLetterPdfInput } from "../electron/main/services/discountLetterPdf";

const party = { legalName: "Café de Teste Ltda.", cnpj: "00.000.000/0001-00", address: "Iúna, ES" };
const note = { number: "851", series: "1", accessKey: "1".repeat(44), coveredMilliSacks: 500_000, discountCents: 7_700_000 };
const input: DiscountLetterPdfInput = {
  number: "DES-0001",
  date: "04/12/2026",
  place: "Iúna, ES",
  issuer: party.legalName,
  grantor: party,
  beneficiary: { ...party, legalName: "Compradora de Teste Ltda." },
  bilateral: false,
  references: [],
  notes: [note],
  reasons: ["divergências de qualidade e peso"],
  application: "A combinar",
  deferredApplication: true,
  totals: { totalCents: 7_700_000, originalCents: 10_000_000, previousDiscountCents: 0, adjustedCents: 2_300_000, coveredMilliSacks: 500_000 },
  showAmounts: true
};

describe("PDF da Carta de Deságio", () => {
  it("gera uma carta unilateral em A4 sem exigir referência a fechamento", async () => {
    const result = await buildDiscountLetterPdf(input);
    const document = await PDFDocument.load(result.bytes);
    expect(document.getTitle()).toBe("Carta de Deságio DES-0001");
    expect(document.getPageCount()).toBe(1);
    expect(document.getPage(0).getWidth()).toBeCloseTo(595.28);
    expect(result.signatureSlots).toHaveLength(1);
  });

  it("pagina muitas notas e reserva dois campos na última página da carta bilateral", async () => {
    const result = await buildDiscountLetterPdf({
      ...input,
      bilateral: true,
      references: ["NR-3711"],
      notes: Array.from({ length: 60 }, (_, index) => ({ ...note, number: String(index + 1) }))
    });
    const document = await PDFDocument.load(result.bytes);
    expect(document.getPageCount()).toBeGreaterThan(1);
    expect(result.signatureSlots).toHaveLength(2);
    for (const slot of result.signatureSlots) {
      expect(slot.pageIndex).toBe(document.getPageCount() - 1);
      expect(slot.rect.y).toBeGreaterThan(30);
    }
  });
});

describe("certificado da Carta de Deságio", () => {
  function certificate(cnpj: string) {
    const password = "carta-teste";
    const pfx = makeTestPfx(cnpj, password);
    return {
      signer: new P12Signer(pfx, { passphrase: password }),
      info: { ...readPfxCertificate(pfx, password), legalEntityId: cnpj, uploadedAt: "", uploadedBy: null }
    };
  }

  it("vincula a assinatura à parte e preserva a revisão assinada ao adicionar a segunda assinatura", async () => {
    const grantor = { ...input.grantor, cnpj: "44.963.370/0005-23" };
    const beneficiary = { ...input.beneficiary, cnpj: "11.222.333/0001-44" };
    const result = await buildDiscountLetterPdf({ ...input, grantor, beneficiary, bilateral: true });
    const original = Buffer.from(result.bytes);
    const signedAt = new Date("2026-12-04T13:00:00Z");
    const grantorCertificate = certificate("44963370000523");
    await expect(signDiscountLetterPdf(original, result.signatureSlots[0], beneficiary,
      grantorCertificate, input.place, signedAt)).rejects.toThrow(/CNPJ/);
    const first = await signDiscountLetterPdf(original, result.signatureSlots[0], grantor,
      grantorCertificate, input.place, signedAt);
    const second = await signDiscountLetterPdf(first, result.signatureSlots[1], beneficiary,
      certificate("11222333000144"), input.place, signedAt);
    expect(countExistingSignatures(first)).toBe(1);
    expect(countExistingSignatures(second)).toBe(2);
    expect(second.subarray(0, first.length)).toEqual(first);
  }, 60_000);
});

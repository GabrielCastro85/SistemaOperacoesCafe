import { describe, expect, it } from "vitest";
import { calculateCommercialDiscount, type DiscountNoteInput } from "../src/shared/utils/commercialDiscount";
import { currencyInWords } from "../src/shared/utils/currencyInWords";

const note: DiscountNoteInput = {
  id: "851",
  originalCents: 10_000_000,
  availableMilliSacks: 500_000,
  coveredMilliSacks: 500_000,
  previousDiscountCents: 0
};

describe("cálculo comercial da Carta de Deságio", () => {
  it("calcula o deságio total e o valor por extenso", () => {
    const result = calculateCommercialDiscount([note], { mode: "TOTAL", totalCents: 7_700_000 });
    expect(result.adjustedCents).toBe(2_300_000);
    expect(currencyInWords(result.totalCents)).toBe("setenta e sete mil reais");
  });

  it("calcula o valor por saca para uma quantidade parcial", () => {
    const result = calculateCommercialDiscount([{ ...note, coveredMilliSacks: 250_000 }], {
      mode: "PER_SACK", centsPerSack: 2_000
    });
    expect(result.totalCents).toBe(500_000);
  });

  it("arredonda meio centavo para cima sem ponto flutuante", () => {
    const result = calculateCommercialDiscount([{ ...note, coveredMilliSacks: 1_500 }], {
      mode: "PER_SACK", centsPerSack: 101
    });
    expect(result.totalCents).toBe(152);
  });

  it("distribui os centavos proporcionais entre várias notas", () => {
    const result = calculateCommercialDiscount([note, { ...note, id: "852" }, { ...note, id: "860" }], {
      mode: "TOTAL", totalCents: 100
    });
    expect(result.allocations.map(({ discountCents }) => discountCents)).toEqual([34, 33, 33]);
  });

  it("valida a soma e respeita o limite por nota no rateio manual", () => {
    const lines = [{ ...note, allocatedCents: 40 }, { ...note, id: "852", allocatedCents: 60 }];
    expect(calculateCommercialDiscount(lines, { mode: "TOTAL", totalCents: 100 }).allocations)
      .toMatchObject([{ discountCents: 40 }, { discountCents: 60 }]);
    expect(() => calculateCommercialDiscount(lines, { mode: "TOTAL", totalCents: 101 })).toThrow(/soma/i);
    expect(() => calculateCommercialDiscount([{ ...note, allocatedCents: 100, previousDiscountCents: 9_999_999 },
      lines[1]], { mode: "TOTAL", totalCents: 160 })).toThrow(/rateio/i);
  });

  it("considera os deságios anteriores no limite e no valor comercial ajustado", () => {
    const lines = [{ ...note, previousDiscountCents: 8_000_000 }];
    expect(calculateCommercialDiscount(lines, { mode: "TOTAL", totalCents: 1_000_000 }).adjustedCents).toBe(1_000_000);
    expect(() => calculateCommercialDiscount(lines, { mode: "TOTAL", totalCents: 2_000_001 })).toThrow(/disponível/i);
  });

  it("rejeita notas repetidas, quantidades excedentes e deságios sem valor", () => {
    expect(() => calculateCommercialDiscount([note, note], { mode: "TOTAL", totalCents: 100 })).toThrow(/distintas/i);
    expect(() => calculateCommercialDiscount([{ ...note, coveredMilliSacks: 500_001 }],
      { mode: "TOTAL", totalCents: 100 })).toThrow(/quantidade/i);
    expect(() => calculateCommercialDiscount([note], { mode: "TOTAL", totalCents: 0 })).toThrow(/inválido/i);
  });
});

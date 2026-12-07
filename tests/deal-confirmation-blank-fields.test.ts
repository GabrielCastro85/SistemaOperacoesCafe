import { describe, expect, it } from "vitest";
import { brokerageText, paymentLinesFor } from "../electron/main/services/dealConfirmationFiles";
import type { DealConfirmationDetail } from "../src/shared/types/domain";

function detailWith(confirmation: Partial<DealConfirmationDetail["confirmation"]>, paymentTerms: Array<{ description: string | null }> = []): DealConfirmationDetail {
  return { confirmation: { paymentTermsSnapshot: null, brokeragePercentageBasisPoints: null, ...confirmation }, paymentTerms } as unknown as DealConfirmationDetail;
}

describe("PDF do fechamento com campos em branco", () => {
  it("sem condicao de pagamento mostra so 'A definir', sem a linha de prazo", () => {
    expect(paymentLinesFor(detailWith({}), true)).toEqual(["Forma de pagamento: A definir"]);
    expect(paymentLinesFor(detailWith({ paymentTermsSnapshot: "   " }), false)).toEqual(["Forma de pagamento: A definir"]);
  });

  it("com condicao de pagamento preenchida mostra o que foi negociado", () => {
    expect(paymentLinesFor(detailWith({ paymentTermsSnapshot: "30 dias apos a descarga" }), true)).toEqual(["Pagamento: 30 dias apos a descarga"]);
    expect(paymentLinesFor(detailWith({}, [{ description: "50% na coleta" }, { description: "50% em 15 dias" }]), false)).toEqual(["50% na coleta; 50% em 15 dias"]);
  });

  it("corretagem so aparece quando preenchida", () => {
    expect(brokerageText(detailWith({}).confirmation)).toBeNull();
    expect(brokerageText(detailWith({ brokeragePercentageBasisPoints: 50 }).confirmation)).toBe("0,50%");
    expect(brokerageText(detailWith({ brokeragePercentageBasisPoints: 0 }).confirmation)).toBe("0,00%");
  });
});

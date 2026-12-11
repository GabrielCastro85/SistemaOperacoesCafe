import { describe, expect, it } from "vitest";
import { extractContractNumber } from "../electron/main/services/xmlNfeService";

describe("referencia de contrato no XML", () => {
  it("reconhece rotulos completos e referencias alfanumericas", () => {
    expect(extractContractNumber(["Contrato número: AB-123/2026"])).toBe("AB-123/2026");
    expect(extractContractNumber(["CONTRATO N° 123", "Contrato: 123"])).toBe("123");
  });

  it("deixa referencias conflitantes e texto sem numero para revisao", () => {
    expect(extractContractNumber(["Contrato 123; contrato 456"])).toBeNull();
    expect(extractContractNumber(["Contrato nao informado; pedido 123"])).toBeNull();
    expect(extractContractNumber(["Pedido de compra 123"])).toBeNull();
  });
});

describe("contrato e lote das notas da Diamante", () => {
  it("le contrato de compra e lote", async () => {
    const { extractLotReference } = await import("../electron/main/services/xmlNfeService");
    const texto = "DADOS BANCARIOS: SANTANDER 033, CNPJ PIX 44.963.370/0005-23. CONTRATO DE COMPRA SM-104464. LOTE SM-025935. LOCAL DE DESCARGA: DIAMANTE ORIGENS";
    expect(extractContractNumber([texto])).toBe("SM-104464");
    expect(extractLotReference([texto])).toBe("LOTE SM-025935");
  });

  it("le o codigo antes do lote quando nao ha a palavra contrato", async () => {
    const { extractLotReference } = await import("../electron/main/services/xmlNfeService");
    expect(extractContractNumber(["PIX: 8e53ca7f. SM-104020, LOTE: SM-24866. NOTA FISCAL DE ACRESCIMO DE PESO, REFERENTE A NF 7110."])).toBe("SM-104020");
    expect(extractContractNumber(["PIX: x. MCU-104246 LOTE: MC-025452-C. NOTA"])).toBe("MCU-104246");
    expect(extractLotReference(["PIX: x. MCU-104246 LOTE: MC-025452-C. NOTA"])).toBe("LOTE MC-025452-C");
    expect(extractContractNumber(["SM-104303 - LOTE SM-025526 // 025540. NOTA"])).toBe("SM-104303");
    expect(extractLotReference(["SM-104303 - LOTE SM-025526 // 025540. NOTA"])).toBe("LOTES SM-025526 / 025540");
  });

  it("mantem contratos com barra e junta lotes dos itens", async () => {
    const { extractLotReference } = await import("../electron/main/services/xmlNfeService");
    expect(extractContractNumber(["CONTRATO CP-016/25"])).toBe("CP-016/25");
    expect(extractLotReference(["", "CAFE LOTE 12345", "CAFE LOTE 12346"])).toBe("LOTES 12345 / 12346");
    expect(extractLotReference(["LOTES: SM-025526/SM-025540"])).toBe("LOTES SM-025526 / SM-025540");
    expect(extractLotReference(["<idLote>123456</idLote> sem lote"])).toBeNull();
    expect(extractLotReference(["ICMS DIFERIDO CONFORME ARTIGO 106"])).toBeNull();
  });
});

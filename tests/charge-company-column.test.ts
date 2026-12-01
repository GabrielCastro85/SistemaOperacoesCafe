import { describe, expect, it } from "vitest";
import { refreshedOperationSnapshots } from "../server/src/viewer";

// Coluna EMPRESA da cobranca: a nota FRANCA x VILLA aparecia "FRANCA" no
// EMITENTE e na EMPRESA, porque a nota esta ligada ao cadastro da FRANCA.
describe("EMPRESA da cobranca em venda emitida por terceiro para a nossa empresa", () => {
  const own = { id: "own", cnpj: "44.963.370/0002-80", legal_name: "VILLA COFFEE COMERCIO E EXP. LTDA" };
  const snapshot = (issuer: [string, string], recipient: [string, string]) => JSON.stringify({
    issuer: { legalName: issuer[0], cnpjCpf: issuer[1] },
    recipient: { legalName: recipient[0], cnpjCpf: recipient[1] }
  });
  const run = (operationType: string, fiscalSnapshot: string) => refreshedOperationSnapshots(
    { operation_id: "op", issuer_name_snapshot: null, destination_name_snapshot: "ANTIGO" },
    new Map([["op", { id: "op", fiscal_document_id: "doc", own_legal_entity_id: "own", operation_type: operationType, responsible_partner_id: "alca" }]]),
    new Map([["doc", { id: "doc", direction: "INBOUND", partner_legal_entity_id: "franca", fiscal_snapshot_json: fiscalSnapshot }]]),
    new Map([["own", own]]),
    new Map(),
    new Map([["franca", { id: "franca", legal_name: "FRANCA CAFE LTDA" }]])
  );

  it("FRANCA x VILLA: EMITENTE FRANCA, EMPRESA VILLA", () => {
    expect(run("SALE", snapshot(["FRANCA CAFE LTDA", "19813454000100"], ["VILLA COFFEE COMERCIO E EXP. LTDA", "44963370000280"])))
      .toEqual({ issuer: "FRANCA CAFE LTDA", destination: "VILLA COFFEE COMERCIO E EXP. LTDA" });
  });

  it("VILLA x FRANCA continua com a FRANCA na EMPRESA", () => {
    expect(run("SALE", snapshot(["VILLA COFFEE COMERCIO E EXP. LTDA", "44963370000280"], ["FRANCA CAFE LTDA", "19813454000100"])).destination)
      .toBe("FRANCA CAFE LTDA");
  });

  it("compra da FRANCA continua mostrando o fornecedor", () => {
    expect(run("PURCHASE", snapshot(["FRANCA CAFE LTDA", "19813454000100"], ["VILLA COFFEE COMERCIO E EXP. LTDA", "44963370000280"])).destination)
      .toBe("FRANCA CAFE LTDA");
  });
});

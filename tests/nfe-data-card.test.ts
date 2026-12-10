import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { describe, expect, it } from "vitest";
import { NfeDataCard, formatAccessKey, formatDocumentId } from "../src/renderer/pages/operations/components/NfeDataCard.js";
import type { FiscalDocument } from "../src/shared/types/domain.js";

const key = "31261244963370000523550010000010111000010115";
const baseDocument = {
  id: "doc-1", documentNumber: "1011", series: "1", issueDate: "2026-11-30", totalAmountCents: 44325000, accessKey: key,
  protocolNumber: "131260000000001", protocolDate: "2026-11-30", authorizationStatusCode: "100", authorizationStatusMessage: "Autorizado o uso da NF-e",
  fiscalSnapshotJson: JSON.stringify({
    nature: "VENDA DE MERCADORIA",
    issuer: { legalName: "PRIMAVERA COFFEE LTDA", cnpjCpf: "12345678000190", stateRegistration: "0012345", city: "Varginha", state: "MG" },
    recipient: { legalName: "VALANI CAFES LTDA", tradeName: "VALANI", cnpjCpf: "98765432000110", city: "Vitoria", state: "ES" },
    totals: { productsAmountCents: 44325000, invoiceAmountCents: 44325000, freightCents: 120000, discountCents: 0 },
    transport: { carrierName: "TRANSPORTES SUL", plate: "ABC1D23", plateState: "MG", volumeQuantity: "375", species: "SACAS", grossWeight: "22500", netWeight: "22500" },
    additionalInfo: { complementary: "Contrato 123. Cafe arabica." }
  })
} as unknown as FiscalDocument;

describe("dados da NF-e no detalhe da nota", () => {
  it("formata chave em blocos de 4 e CNPJ/CPF", () => {
    expect(formatAccessKey(key)).toBe("3126 1244 9633 7000 0523 5500 1000 0010 1110 0001 0115");
    expect(formatDocumentId("12345678000190")).toBe("12.345.678/0001-90");
    expect(formatDocumentId("12345678901")).toBe("123.456.789-01");
  });

  it("mostra emitente, destinatario, chave com copiar, protocolo, valores e transporte", () => {
    const html = renderToStaticMarkup(React.createElement(NfeDataCard, { document: baseDocument }));
    expect(html).toContain("PRIMAVERA COFFEE LTDA");
    expect(html).toContain("VALANI CAFES LTDA");
    expect(html).toContain("Emitente");
    expect(html).toContain("Destinatário");
    expect(html).toContain("3126 1244 9633");
    expect(html).toContain("Copiar chave");
    expect(html).toContain("Consultar na SEFAZ");
    expect(html).toContain("131260000000001");
    expect(html).toContain("VENDA DE MERCADORIA");
    expect(html).toContain("Placa ABC1D23/MG");
    expect(html).toContain("Informações complementares");
    // Desconto zerado nao aparece.
    expect(html).not.toContain("Desconto");
  });

  it("nota sem XML mostra aviso e nao quebra", () => {
    const html = renderToStaticMarkup(React.createElement(NfeDataCard, { document: { ...baseDocument, accessKey: null, fiscalSnapshotJson: null } }));
    expect(html).toContain("Nota sem chave");
    expect(html).toContain("não tem XML guardado");
    expect(html).not.toContain("Copiar chave");
  });
});

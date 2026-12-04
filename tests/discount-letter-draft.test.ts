import { describe, expect, it } from "vitest";
import { discountLetterDraftSchema, prepareDiscountLetter, type DiscountFiscalSource } from "../server/src/discountLetterDraft";

const issuer = { legalName: "Emissora de Teste", cnpj: "44.963.370/0005-23", address: "Rua A", city: "Iúna", state: "ES" };
const recipient = { legalName: "Destinatária de Teste", cnpj: "11.222.333/0001-44", address: "Rua B", city: "Viçosa", state: "MG" };
const scope = { organizationId: "org", legalEntityId: "own", issuerCnpj: issuer.cnpj };
const note: DiscountFiscalSource = {
  id: "f7ebb1e3-aa52-4776-acc8-219cd6befd6e",
  organizationId: "org",
  ownLegalEntityId: "own",
  status: "CONFIRMED",
  number: "851",
  series: "1",
  issuer,
  recipient,
  milliSacks: 500_000,
  originalCents: 10_000_000,
  previousDiscountCents: 0
};
const base = {
  notes: [{ id: note.id }],
  grantorCnpj: "44963370000523",
  amount: { mode: "TOTAL", totalCents: 7_700_000 },
  reasons: ["WEIGHT", "QUALITY"],
  application: "TO_BE_AGREED",
  bilateral: false
};

describe("validação da Carta de Deságio", () => {
  it("identifica as empresas sem exigir confirmação nem fechamento", () => {
    const result = prepareDiscountLetter(discountLetterDraftSchema.parse(base), scope, [note], []);
    expect(result).toMatchObject({ grantor: issuer, beneficiary: recipient, references: [], place: "Iúna / ES" });
  });

  it("inverte os papéis comerciais sem modificar os dados fiscais e aceita fechamento externo", () => {
    const input = discountLetterDraftSchema.parse({ ...base, grantorCnpj: "11222333000144", externalReferences: ["NR-3711"] });
    const source = structuredClone(note);
    const result = prepareDiscountLetter(input, scope, [source], []);
    expect(result).toMatchObject({ grantor: recipient, beneficiary: issuer, references: ["NR-3711"], place: "Viçosa / MG" });
    expect(source).toEqual(note);
  });

  it("rejeita notas de outra organização, CNPJ ou relação comercial", () => {
    const draft = discountLetterDraftSchema.parse(base);
    expect(() => prepareDiscountLetter(draft, scope, [{ ...note, organizationId: "outra" }], [])).toThrow(/empresa emissora/i);
    expect(() => prepareDiscountLetter(draft, scope, [{ ...note, ownLegalEntityId: "outro" }], [])).toThrow(/empresa emissora/i);
    const second = { ...note, id: "b2edbd79-48b8-4ce6-ae8f-366416815856", recipient: { ...recipient, cnpj: "99.999.999/0001-77" } };
    const two = discountLetterDraftSchema.parse({ ...base, notes: [...base.notes, { id: second.id }] });
    expect(() => prepareDiscountLetter(two, scope, [note, second], [])).toThrow(/relação comercial/i);
  });

  it("valida organização, empresa, CNPJs e número da confirmação vinculada", () => {
    const confirmation = {
      id: "22b2f325-d140-4c85-9132-0455f30cb067", organizationId: "org", ownLegalEntityId: "own",
      number: "VC-0010", partyCnpjs: [recipient.cnpj, issuer.cnpj]
    };
    const draft = discountLetterDraftSchema.parse({ ...base, confirmationIds: [confirmation.id] });
    expect(prepareDiscountLetter(draft, scope, [note], [confirmation]).references).toEqual(["VC-0010"]);
    expect(() => prepareDiscountLetter(draft, scope, [note], [{ ...confirmation, organizationId: "outra" }])).toThrow(/confirmações/i);
  });

  it("exige descrição para Outros", () => {
    const result = discountLetterDraftSchema.safeParse({ ...base, reasons: ["OTHER"] });
    expect(result.success).toBe(false);
  });
});

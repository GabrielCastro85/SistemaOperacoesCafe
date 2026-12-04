import { z } from "zod";
import { calculateCommercialDiscount, type DiscountAmount } from "../../src/shared/utils/commercialDiscount.js";
import type { DiscountLetterPdfInput } from "../../electron/main/services/discountLetterPdf.js";

const reasons = {
  WEIGHT: "divergência de peso",
  QUALITY: "divergência de qualidade",
  CLASSIFICATION: "divergência de classificação",
  SCREEN: "divergência de peneira",
  TYPE: "divergência de tipo ou bebida",
  HUMIDITY: "umidade acima do acordado",
  IMPURITIES: "impurezas",
  DAMAGE: "avaria na mercadoria",
  RENEGOTIATION: "renegociação comercial",
  FINANCIAL: "desconto financeiro",
  OTHER: "outro motivo"
} as const;

const applications = {
  BALANCE: "Abatimento do saldo a pagar",
  INSTALLMENT: "Abatimento em parcela específica",
  FUTURE_OPERATION: "Compensação em operação futura",
  REFUND: "Restituição financeira",
  TO_BE_AGREED: "A combinar",
  OTHER: "Outra forma de aplicação"
} as const;

const positiveInteger = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const reason = z.enum(["WEIGHT", "QUALITY", "CLASSIFICATION", "SCREEN", "TYPE", "HUMIDITY", "IMPURITIES", "DAMAGE", "RENEGOTIATION", "FINANCIAL", "OTHER"]);
const application = z.enum(["BALANCE", "INSTALLMENT", "FUTURE_OPERATION", "REFUND", "TO_BE_AGREED", "OTHER"]);

export const discountLetterDraftSchema = z.object({
  notes: z.array(z.object({
    id: z.string().uuid(),
    coveredMilliSacks: positiveInteger.optional(),
    allocatedCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional()
  })).min(1).max(500),
  grantorCnpj: z.string().regex(/^\d{14}$/),
  issuePlace: z.string().trim().min(1).max(150).optional(),
  externalReferences: z.array(z.string().trim().min(1).max(120)).max(60).default([]),
  confirmationIds: z.array(z.string().uuid()).max(60).default([]),
  amount: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("TOTAL"), totalCents: positiveInteger }),
    z.object({ mode: z.literal("PER_SACK"), centsPerSack: positiveInteger })
  ]),
  reasons: z.array(reason).min(1).max(11),
  explanation: z.string().trim().max(3000).optional(),
  application,
  applicationDetails: z.string().trim().max(1500).optional(),
  bilateral: z.boolean(),
  showAmounts: z.boolean().default(true)
}).superRefine((draft, context) => {
  if (draft.reasons.includes("OTHER") && !draft.explanation) {
    context.addIssue({ code: "custom", path: ["explanation"], message: "Descreva o motivo do deságio." });
  }
  if (draft.application === "OTHER" && !draft.applicationDetails) {
    context.addIssue({ code: "custom", path: ["applicationDetails"], message: "Descreva a forma de aplicação." });
  }
});

export type DiscountLetterDraft = z.infer<typeof discountLetterDraftSchema>;

type FiscalParty = DiscountLetterPdfInput["grantor"] & {
  city: string;
  state: string;
};

export interface DiscountFiscalSource {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  status: string;
  number: string;
  series: string;
  accessKey?: string;
  issueDate?: string;
  products?: string[];
  netWeightKg?: string;
  issuer: FiscalParty;
  recipient: FiscalParty;
  milliSacks: number;
  originalCents: number;
  previousDiscountCents: number;
}

interface ConfirmationSource {
  id: string;
  organizationId: string;
  ownLegalEntityId: string;
  number: string;
  partyCnpjs: string[];
}

const digits = (value: string) => value.replace(/\D/g, "");
const pair = (items: string[]) => [...new Set(items.map(digits))].sort().join("/");

export function prepareDiscountLetter(
  draft: DiscountLetterDraft,
  scope: { organizationId: string; legalEntityId: string; issuerCnpj: string },
  fiscalSources: readonly DiscountFiscalSource[],
  confirmations: readonly ConfirmationSource[]
) {
  const notesById = new Map(fiscalSources.map((note) => [note.id, note]));
  const notes = draft.notes.map((line) => {
    const note = notesById.get(line.id);
    if (!note || note.organizationId !== scope.organizationId || note.ownLegalEntityId !== scope.legalEntityId
      || note.status !== "CONFIRMED") {
      throw new Error("Selecione notas fiscais confirmadas da empresa emissora.");
    }
    return { line, note };
  });
  const { issuer, recipient } = notes[0].note;
  const cnpjs = [digits(issuer.cnpj), digits(recipient.cnpj)];
  const fiscalPair = pair(cnpjs);
  if (cnpjs.some((cnpj) => !/^\d{14}$/.test(cnpj)) || cnpjs[0] === cnpjs[1]
    || !cnpjs.includes(digits(scope.issuerCnpj)) || !cnpjs.includes(draft.grantorCnpj)
    || notes.some(({ note }) => pair([note.issuer.cnpj, note.recipient.cnpj]) !== fiscalPair)) {
    throw new Error("Vincule somente notas da mesma relação comercial e confirme o CNPJ concedente.");
  }

  const grantorIsIssuer = draft.grantorCnpj === cnpjs[0];
  const grantor = grantorIsIssuer ? issuer : recipient;
  const beneficiary = grantorIsIssuer ? recipient : issuer;
  const confirmed = new Map(confirmations.map((confirmation) => [confirmation.id, confirmation]));
  const confirmationReferences = [...new Set(draft.confirmationIds)].map((id) => {
    const confirmation = confirmed.get(id);
    if (!confirmation || confirmation.organizationId !== scope.organizationId
      || confirmation.ownLegalEntityId !== scope.legalEntityId || !confirmation.number
      || pair(confirmation.partyCnpjs) !== fiscalPair) {
      throw new Error("Vincule somente confirmações emitidas da mesma relação comercial.");
    }
    return confirmation.number;
  });
  const amount: DiscountAmount = draft.amount;
  const totals = calculateCommercialDiscount(notes.map(({ line, note }) => ({
    id: note.id,
    originalCents: note.originalCents,
    availableMilliSacks: note.milliSacks,
    coveredMilliSacks: line.coveredMilliSacks ?? note.milliSacks,
    previousDiscountCents: note.previousDiscountCents,
    allocatedCents: line.allocatedCents
  })), amount);

  return {
    place: draft.issuePlace ?? [grantor.city, grantor.state].filter(Boolean).join(" / "),
    grantor,
    beneficiary,
    bilateral: draft.bilateral,
    references: [...new Set([...draft.externalReferences, ...confirmationReferences])],
    notes: notes.map(({ note }, index) => ({
      number: note.number,
      series: note.series,
      accessKey: note.accessKey,
      ...totals.allocations[index]
    })),
    reasons: [...new Set(draft.reasons)].map((code) => reasons[code]),
    explanation: draft.explanation,
    application: applications[draft.application],
    deferredApplication: draft.application === "TO_BE_AGREED",
    applicationDetails: draft.applicationDetails,
    centsPerSack: amount.mode === "PER_SACK" ? amount.centsPerSack : undefined,
    totals,
    showAmounts: draft.showAmounts
  } satisfies Omit<DiscountLetterPdfInput, "number" | "date" | "issuer" | "logo">;
}

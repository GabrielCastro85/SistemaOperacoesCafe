import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { certificateStampLines, loadCertificateSigner } from "../../electron/main/services/certificateSigning.js";
import { countExistingSignatures, signPdfIncrementally } from "../../electron/main/services/incrementalPdfSigning.js";

// Cartas de desagio que OUTRA empresa emitiu para nos: a pessoa sobe o PDF,
// marca onde vai o carimbo e assina com o certificado A1 da empresa ativa.
// A assinatura e' incremental: se a carta ja veio assinada, a assinatura da
// outra empresa continua valida. O original e o assinado ficam guardados.

export const RECEIVED_LETTER_ACTIONS = ["receivedList", "receivedCreate", "receivedUpdate", "receivedPdf", "receivedSign", "receivedDelete"] as const;
export type ReceivedLetterAction = typeof RECEIVED_LETTER_ACTIONS[number];

const MAX_BYTES = 10_485_760;

export const receivedLetterFieldsSchema = z.object({
  counterpartyName: z.string().trim().min(1, "Informe a empresa que emitiu a carta.").max(200),
  counterpartyCnpj: z.string().trim().max(20).nullish(),
  reference: z.string().trim().max(300).nullish(),
  letterDate: z.string().date("Informe a data da carta."),
  amountCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish(),
  notes: z.string().trim().max(1000).nullish()
});

export const receivedLetterInputSchema = z.object({
  action: z.enum(RECEIVED_LETTER_ACTIONS),
  id: z.string().uuid().optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  base64: z.string().max(14_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
  version: z.enum(["current", "original"]).optional(),
  pageIndex: z.number().int().nonnegative().max(2000).optional(),
  rect: z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().finite(), height: z.number().finite() }).optional(),
  fields: receivedLetterFieldsSchema.optional()
});

type Row = Record<string, unknown>;
export interface ReceivedLetterClient { query(sql: string, params?: unknown[]): Promise<{ rows: Row[]; rowCount?: number | null }> }
export interface ReceivedLetterContext {
  organizationId: string;
  legalEntityId: string;
  settingsDir: string;
  userId: string;
  issuer: Row;
}

const text = (value: unknown) => typeof value === "string" ? value : "";
const digits = (value: unknown) => text(value).replace(/\D/g, "");
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const SUMMARY_COLUMNS = `id, counterparty_name, counterparty_cnpj, reference, letter_date::text, amount_cents::text, notes, status,
  original_file_name, octet_length(original_pdf) AS original_size, previous_signatures, signed_at, certificate_subject,
  (SELECT normalized_username FROM app_users u WHERE u.id = l.signed_by_user_id) AS signed_by,
  (SELECT normalized_username FROM app_users u WHERE u.id = l.created_by_user_id) AS created_by, created_at, updated_at`;

export async function handleReceivedDiscountLetter(client: ReceivedLetterClient, ctx: ReceivedLetterContext, payload: unknown): Promise<unknown> {
  const input = receivedLetterInputSchema.parse(payload);
  const scope = [ctx.organizationId, ctx.legalEntityId];

  async function row(id: string | undefined, lock = false): Promise<Row> {
    if (!id) throw new Error("Selecione uma carta recebida.");
    const found = (await client.query(`SELECT *, letter_date::text FROM commercial_discount_received_letters
      WHERE organization_id = $1 AND legal_entity_id = $2 AND id = $3 ${lock ? "FOR UPDATE" : ""}`, [...scope, id])).rows[0];
    if (!found) throw new Error("Carta recebida indisponível para esta empresa.");
    return found;
  }
  async function summary(id: string): Promise<Row> {
    return (await client.query(`SELECT ${SUMMARY_COLUMNS} FROM commercial_discount_received_letters l
      WHERE organization_id = $1 AND legal_entity_id = $2 AND id = $3`, [...scope, id])).rows[0];
  }

  if (input.action === "receivedList") {
    return (await client.query(`SELECT ${SUMMARY_COLUMNS} FROM commercial_discount_received_letters l
      WHERE organization_id = $1 AND legal_entity_id = $2 ORDER BY letter_date DESC, created_at DESC LIMIT 300`, scope)).rows;
  }

  if (input.action === "receivedCreate") {
    if (!input.fields) throw new Error("Preencha os dados da carta.");
    if (!input.base64 || !input.fileName) throw new Error("Escolha o PDF da carta.");
    const bytes = Buffer.from(input.base64, "base64");
    if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-")) throw new Error("O arquivo escolhido não é um PDF.");
    if (bytes.length > MAX_BYTES) throw new Error("O PDF deve ter até 10 MB.");
    const id = randomUUID();
    const fields = input.fields;
    await client.query(`INSERT INTO commercial_discount_received_letters
      (id, organization_id, legal_entity_id, counterparty_name, counterparty_cnpj, reference, letter_date, amount_cents, notes,
       original_file_name, original_pdf, original_sha256, previous_signatures, created_by_user_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [id, ...scope, fields.counterpartyName, digits(fields.counterpartyCnpj) || null, fields.reference || null, fields.letterDate,
      fields.amountCents ?? null, fields.notes || null, input.fileName, bytes, sha256(bytes), countExistingSignatures(bytes), ctx.userId]);
    return summary(id);
  }

  if (input.action === "receivedUpdate") {
    if (!input.fields) throw new Error("Preencha os dados da carta.");
    await row(input.id, true);
    const fields = input.fields;
    await client.query(`UPDATE commercial_discount_received_letters SET counterparty_name = $4, counterparty_cnpj = $5, reference = $6,
      letter_date = $7, amount_cents = $8, notes = $9, updated_at = now() WHERE organization_id = $1 AND legal_entity_id = $2 AND id = $3`,
    [...scope, input.id, fields.counterpartyName, digits(fields.counterpartyCnpj) || null, fields.reference || null, fields.letterDate,
      fields.amountCents ?? null, fields.notes || null]);
    return summary(input.id!);
  }

  if (input.action === "receivedPdf") {
    const current = await row(input.id);
    const useSigned = input.version !== "original" && current.signed_pdf;
    const bytes = Buffer.from((useSigned ? current.signed_pdf : current.original_pdf) as Uint8Array);
    if (sha256(bytes) !== (useSigned ? current.signed_sha256 : current.original_sha256)) {
      throw new Error("A integridade do PDF armazenado não pôde ser verificada.");
    }
    const base = text(current.original_file_name).replace(/\.pdf$/i, "");
    return { name: useSigned ? `${base} - assinado.pdf` : `${base}.pdf`, bytes };
  }

  if (input.action === "receivedDelete") {
    const current = await row(input.id, true);
    // Carta ja assinada pela nossa empresa e' documento formal: fica guardada.
    if (current.status === "SIGNED") throw new Error("Carta já assinada não pode ser excluída.");
    await client.query("DELETE FROM commercial_discount_received_letters WHERE organization_id = $1 AND legal_entity_id = $2 AND id = $3", [...scope, input.id]);
    return { id: input.id, deleted: true };
  }

  // receivedSign
  const current = await row(input.id, true);
  if (current.status === "SIGNED") throw new Error("Esta carta já foi assinada pelo site.");
  const rect = input.rect;
  if (input.pageIndex === undefined || !rect || rect.width < 80 || rect.height < 36) {
    throw new Error("Área da assinatura inválida: aumente o quadro do carimbo.");
  }
  const { signer, info } = loadCertificateSigner(ctx.settingsDir, ctx.legalEntityId);
  const signingTime = new Date();
  const signed = await signPdfIncrementally(Buffer.from(current.original_pdf as Uint8Array), {
    pageIndex: input.pageIndex,
    rect,
    lines: certificateStampLines(info, signingTime),
    linkText: "Verifique em validar.iti.gov.br",
    linkUrl: "https://validar.iti.gov.br/"
  }, {
    reason: `Carta de deságio ${text(current.reference) || "recebida"} - ${text(current.counterparty_name)}`.slice(0, 200),
    location: [text(ctx.issuer.city), text(ctx.issuer.state)].filter(Boolean).join("/") || "Brasil",
    name: info.subjectName,
    signer,
    signingTime
  });
  await client.query(`UPDATE commercial_discount_received_letters SET status = 'SIGNED', signed_pdf = $4, signed_sha256 = $5,
    signed_at = $6, signed_by_user_id = $7, certificate_subject = $8, updated_at = now()
    WHERE organization_id = $1 AND legal_entity_id = $2 AND id = $3`,
  [...scope, input.id, signed, sha256(signed), signingTime.toISOString(), ctx.userId, info.subjectName]);
  return summary(input.id!);
}

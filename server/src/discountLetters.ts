import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type pg from "pg";
import { z } from "zod";
import { loadCertificateSigner } from "../../electron/main/services/certificateSigning.js";
import { buildDiscountLetterPdf, signDiscountLetterPdf } from "../../electron/main/services/discountLetterPdf.js";
import { countExistingSignatures } from "../../electron/main/services/incrementalPdfSigning.js";
import { decimalTextToScaled } from "../../src/shared/utils/decimal.js";
import { handleReceivedDiscountLetter, RECEIVED_LETTER_ACTIONS } from "./discountReceivedLetters.js";
import { discountLetterDraftSchema, prepareDiscountLetter, type DiscountFiscalSource, type ManualDiscount } from "./discountLetterDraft.js";

export interface DiscountActor {
  organizationId: string;
  legalEntityId: string;
  normalizedUsername: string;
  settingsDir: string;
}

const actions = z.object({
  action: z.enum(["list", "notes", "confirmations", "detail", "preview", "save", "issue", "sign", "pdf", "cancel", "duplicate", "forward", "applicationStatus", "attach", "attachment", "importSigned", "deleteDraft", "noteMarks", "issuer"]),
  id: z.string().uuid().optional(),
  noteId: z.string().uuid().optional(),
  attachmentId: z.string().uuid().optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  base64: z.string().max(14_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
  ids: z.array(z.string().uuid()).max(500).optional(),
  confirmationId: z.string().uuid().optional(),
  search: z.string().trim().max(160).optional(),
  noteDateFrom: z.string().date().optional(),
  noteDateTo: z.string().date().optional(),
  noteMinCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  noteMinMilliSacks: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  reason: z.string().trim().min(1).max(1000).optional(),
  applicationStatus: z.enum(["PENDING", "PARTIALLY_APPLIED", "APPLIED", "REFUNDED", "TO_BE_AGREED"]).optional(),
  draft: z.unknown()
});

type Row = Record<string, unknown>;
type Prepared = ReturnType<typeof prepareDiscountLetter>;
const asText = (value: unknown) => typeof value === "string" ? value : "";
const digits = (value: unknown) => asText(value).replace(/\D/g, "");
const object = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
function jsonObject(value: unknown): Row {
  if (typeof value !== "string") return object(value);
  try { return object(JSON.parse(value)); } catch { return {}; }
}

function company(xml: Row, registry: Row) {
  const city = asText(xml.city || registry.city);
  const state = asText(xml.state || registry.state);
  return {
    legalName: asText(xml.legalName || registry.legal_name),
    cnpj: digits(xml.cnpjCpf || registry.cnpj),
    stateRegistration: asText(xml.stateRegistration || registry.state_registration) || undefined,
    city,
    state,
    address: [xml.street || registry.address_line, xml.number || registry.address_number,
      xml.complement || registry.address_complement, xml.district || registry.district,
      [city, state].filter(Boolean).join(" / "), xml.cep || registry.postal_code].filter(Boolean).join(", ")
  };
}

export function createDiscountLetterService(pool: pg.Pool) {
  return async (actor: DiscountActor, payload: unknown): Promise<unknown> => {
    // Cartas recebidas de outras empresas tem validacao propria (discountReceivedLetters).
    const receivedAction = (RECEIVED_LETTER_ACTIONS as readonly string[]).includes(String(object(payload).action));
    const input = actions.parse(receivedAction ? { action: "list" } : payload);
    const scope = [actor.organizationId, actor.legalEntityId];
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const userId = (await client.query<{ id: string }>(
        "SELECT id FROM app_users WHERE normalized_username = $1 AND status = 'ACTIVE'", [actor.normalizedUsername]
      )).rows[0]?.id;
      if (!userId) throw new Error("Sessão inválida.");
      const entities = await client.query<{ row_data: Row }>(
        "SELECT row_data FROM central_records WHERE table_name = 'legal_entities' AND row_key = $2 AND row_data->>'organization_id' = $1 AND NOT deleted", scope
      );
      const issuer = entities.rows[0]?.row_data;
      if (!issuer || !digits(issuer.cnpj)) throw new Error("Selecione uma empresa emissora com CNPJ.");
      if (receivedAction) {
        const received = await handleReceivedDiscountLetter(client, { organizationId: actor.organizationId, legalEntityId: actor.legalEntityId,
          settingsDir: actor.settingsDir, userId, issuer }, payload);
        await client.query("COMMIT");
        return received;
      }

      async function record(table: string, key: unknown): Promise<Row> {
        if (!key) return {};
        const result = await client.query<{ row_data: Row }>(
          "SELECT row_data FROM central_records WHERE table_name = $1 AND row_key = $2 AND NOT deleted", [table, key]
        );
        return result.rows[0]?.row_data ?? {};
      }

      async function fiscal(ids: string[] | null, lock: boolean): Promise<DiscountFiscalSource[]> {
        const notes = await client.query<{ row_data: Row; row_key: string }>(`
          SELECT row_key, row_data FROM central_records
          -- Nota emitida pelo CNPJ ativo, mesmo lancada em outra organizacao (ex.: nota
          -- da Prime lancada na Villa para o cliente dela): a carta e' da empresa
          -- emissora. O EXISTS garante que o CNPJ ativo e' desta organizacao.
          WHERE table_name = 'fiscal_documents' AND NOT deleted
            AND row_data->>'own_legal_entity_id' = $2 AND row_data->>'status' = 'CONFIRMED'
            AND EXISTS (SELECT 1 FROM central_records own WHERE own.table_name = 'legal_entities' AND NOT own.deleted
              AND own.row_key = $2 AND own.row_data->>'organization_id' = $1)
            AND ($3::text[] IS NULL OR row_key = ANY($3::text[]))
            AND ($4 = '' OR concat_ws(' ', row_data->>'document_number', row_data->>'access_key',
              row_data->>'fiscal_snapshot_json') ILIKE '%' || $4 || '%'
              OR EXISTS (SELECT 1 FROM central_records item WHERE item.table_name = 'fiscal_document_items'
                AND NOT item.deleted AND item.row_data->>'fiscal_document_id' = central_records.row_key
                AND item.row_data->>'description' ILIKE '%' || $4 || '%'))
            AND ($5::text IS NULL OR row_data->>'issue_date' >= $5)
            AND ($6::text IS NULL OR row_data->>'issue_date' <= $6)
            AND ($7::bigint IS NULL OR (row_data->>'total_amount_cents')::bigint >= $7)
          ORDER BY CASE WHEN $3::text[] IS NULL THEN row_data->>'issue_date' END DESC, row_key
          LIMIT 500 ${lock ? "FOR UPDATE" : ""}`, [...scope, ids, ids ? "" : input.search ?? "", ids ? null : input.noteDateFrom ?? null,
          ids ? null : input.noteDateTo ?? null, ids ? null : input.noteMinCents ?? null]);
        const result: DiscountFiscalSource[] = [];
        const noteIds = notes.rows.map(({ row_key }) => row_key);
        const items = await client.query<{ note_id: string; quantity: string; description: string }>(`
          SELECT row_data->>'fiscal_document_id' AS note_id, row_data->>'sacks_quantity_decimal' AS quantity, row_data->>'description' AS description
          FROM central_records WHERE table_name = 'fiscal_document_items' AND NOT deleted
            AND row_data->>'fiscal_document_id' = ANY($1::text[])`, [noteIds]);
        const totals = new Map<string, bigint>();
        const products = new Map<string, Set<string>>();
        for (const { note_id, quantity, description } of items.rows) {
          if (description) {
            const names = products.get(note_id) ?? new Set<string>();
            names.add(description);
            products.set(note_id, names);
          }
          if (quantity) totals.set(note_id, (totals.get(note_id) ?? 0n) + decimalTextToScaled(quantity));
        }
        const previous = await client.query<{ id: string; cents: string }>(`
          SELECT n.fiscal_document_id AS id, SUM(n.discount_cents) AS cents
          FROM commercial_discount_letter_notes n JOIN commercial_discount_letters l
            ON l.id = n.letter_id AND l.organization_id = n.organization_id
          WHERE n.organization_id = $1 AND n.fiscal_document_id = ANY($2::text[])
            -- Carta cancelada (mesmo depois de assinada) devolve o valor reservado nas notas.
            AND l.status IN ('AWAITING_SIGNATURE','PARTIALLY_SIGNED','FORMALIZED')
          GROUP BY n.fiscal_document_id`, [actor.organizationId, noteIds]);
        const prior = new Map(previous.rows.map(({ id, cents }) => [id, Number(cents)]));
        const counterparties = await client.query<{ row_key: string; row_data: Row }>(`
          SELECT row_key,row_data FROM central_records WHERE table_name='partner_legal_entities' AND NOT deleted
            AND row_key=ANY($1::text[])`, [notes.rows.map(({ row_data }) => row_data.partner_legal_entity_id).filter(Boolean)]);
        const partners = new Map(counterparties.rows.map(({ row_key, row_data }) => [row_key, row_data]));
        for (const { row_key: id, row_data: note } of notes.rows) {
          const snapshot = jsonObject(note.fiscal_snapshot_json);
          const counterparty = partners.get(asText(note.partner_legal_entity_id)) ?? {};
          const inbound = note.direction === "INBOUND";
          const milliSacks = Number((totals.get(id) ?? 0n) / 1000n);
          if (!milliSacks || (!ids && milliSacks < (input.noteMinMilliSacks ?? 0)) || Number(note.total_amount_cents) <= 0) continue;
          result.push({
            id, organizationId: actor.organizationId, ownLegalEntityId: actor.legalEntityId,
            status: "CONFIRMED", number: asText(note.document_number), series: asText(note.series),
            accessKey: asText(note.access_key) || undefined, issueDate: asText(note.issue_date),
            products: [...(products.get(id) ?? [])], netWeightKg: asText(object(snapshot.transport).netWeight) || undefined,
            issuer: company(object(snapshot.issuer), inbound ? counterparty : issuer!),
            recipient: company(object(snapshot.recipient), inbound ? issuer! : counterparty),
            milliSacks, originalCents: Number(note.total_amount_cents), previousDiscountCents: prior.get(id) ?? 0
          });
        }
        return result;
      }

      // Notas digitadas a mao: a empresa ativa emite e a outra parte recebe (a
      // ordem nao importa para a carta, so quem concede o desagio).
      function manualSources(manual: ManualDiscount): DiscountFiscalSource[] {
        const own = company({}, issuer!);
        const other = manual.counterparty;
        const state = other.state.toUpperCase();
        const counterparty = {
          legalName: other.legalName, cnpj: other.taxId, stateRegistration: other.stateRegistration || undefined,
          city: other.city, state,
          address: [other.address, [other.city, state].filter(Boolean).join(" / ")].filter(Boolean).join(", ")
        };
        return manual.notes.map((note) => ({
          id: note.id, organizationId: actor.organizationId, ownLegalEntityId: actor.legalEntityId, status: "CONFIRMED",
          number: note.number, series: note.series, accessKey: note.accessKey, issueDate: note.issueDate,
          issuer: own, recipient: counterparty, milliSacks: note.milliSacks, originalCents: note.originalCents, previousDiscountCents: 0
        }));
      }

      async function confirmations(ids: string[] | null) {
        const result = await client.query<{ row_key: string; row_data: Row }>(`
          SELECT row_key, row_data FROM central_records
          WHERE table_name = 'deal_confirmations' AND NOT deleted AND row_data->>'organization_id' = $1
          AND row_data->>'own_legal_entity_id' = $2 AND NULLIF(row_data->>'confirmation_number','') IS NOT NULL
          AND row_data->>'status' NOT IN ('CANCELED','CANCELLED','REPLACED')
          AND ($3::text[] IS NULL OR row_key = ANY($3::text[]))
          AND ($4 = '' OR row_data->>'confirmation_number' ILIKE '%' || $4 || '%')
          ORDER BY row_data->>'confirmation_date' DESC LIMIT 100`, [...scope, ids, ids ? "" : input.search ?? ""]);
        // Partes de todos os fechamentos numa consulta so (antes: uma por fechamento).
        const parties = await client.query<{ row_data: Row }>(`
          SELECT row_data FROM central_records WHERE table_name = 'deal_confirmation_parties'
          AND NOT deleted AND row_data->>'deal_confirmation_id' = ANY($1::text[])
          AND row_data->>'party_role' IN ('BUYER','SELLER')`, [result.rows.map(({ row_key }) => row_key)]);
        const cnpjsByConfirmation = new Map<string, string[]>();
        for (const { row_data } of parties.rows) {
          const snapshot = jsonObject(row_data.snapshot_json);
          const key = asText(row_data.deal_confirmation_id);
          cnpjsByConfirmation.set(key, [...(cnpjsByConfirmation.get(key) ?? []),
            digits(snapshot.taxId || snapshot.cnpj || snapshot.document || snapshot.cnpjCpf)]);
        }
        return result.rows.map(({ row_key: id, row_data: row }) => ({
          id, organizationId: actor.organizationId, ownLegalEntityId: actor.legalEntityId,
          number: asText(row.confirmation_number), partyCnpjs: cnpjsByConfirmation.get(id) ?? []
        }));
      }

      async function audit(id: string, event: string, details: Row = {}) {
        await client.query(`INSERT INTO commercial_discount_letter_history
          (organization_id,letter_id,event,user_id,details) VALUES ($1,$2,$3,$4,$5)`,
        [actor.organizationId, id, event, userId, details]);
      }

      async function pdf(prepared: Prepared, number: string, date: string) {
        const organization = await record("organizations", actor.organizationId);
        const logo = /^data:image\/(png|jpe?g);base64,([\w+/=]+)$/.exec(asText(organization.logo_path));
        const brandName = [organization.slug, organization.display_name, issuer!.trade_name]
          .map(asText).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const brand = ["prime", "villa", "grao"].find((value) => brandName.includes(value));
        const fallbackLogo = brand
          ? await readFile(join(process.cwd(), "public", "assets", "branding", brand, "logo.png")).catch(() => null)
          : null;
        return buildDiscountLetterPdf({ ...prepared, number, date: date.split("-").reverse().join("/"),
          issuer: asText(issuer!.legal_name),
          logo: logo ? { type: logo[1] === "png" ? "png" : "jpg", bytes: Buffer.from(logo[2], "base64") } : fallbackLogo ? { type: "png", bytes: fallbackLogo } : undefined });
      }

      async function run() {
        if (input.action === "notes") return fiscal(input.ids ?? null, false);
        if (input.action === "issuer") return company({}, issuer);
        if (input.action === "confirmations") return confirmations(null);
        if (input.action === "list") {
          return (await client.query(`
            SELECT l.id, l.sequence_number::text, l.issue_date::text, l.status, l.total_cents::text, l.document_snapshot->'prepared' AS prepared, l.document_snapshot->'draft'->'reasons' AS reason_codes,
              (SELECT COALESCE(SUM(n.discount_cents),0) FROM commercial_discount_letter_notes n
                WHERE n.organization_id=l.organization_id AND n.letter_id=l.id AND n.fiscal_document_id=$3)::text AS linked_cents
            FROM commercial_discount_letters l
            WHERE l.organization_id = $1 AND (l.issuer_legal_entity_id = $2 OR l.document_snapshot->>'forwardedCnpj' = $5)
              AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM commercial_discount_letter_notes n
                WHERE n.organization_id = l.organization_id AND n.letter_id = l.id AND n.fiscal_document_id = $3))
              AND ($4::text IS NULL OR EXISTS (SELECT 1 FROM commercial_discount_letter_confirmations c
                WHERE c.organization_id = l.organization_id AND c.letter_id = l.id AND c.confirmation_id = $4))
            ORDER BY l.updated_at DESC LIMIT 300`, [...scope, input.noteId ?? null, input.confirmationId ?? null, digits(issuer.cnpj)])).rows;
        }

        if (input.action === "noteMarks") {
          // Selo na lista de notas: so cartas emitidas e ainda validas (nao conta
          // rascunho nem cancelada). Nao muda o valor da nota.
          return (await client.query(`
            SELECT n.fiscal_document_id AS note_id, l.id AS letter_id, l.sequence_number::text, l.status, n.discount_cents::text
            FROM commercial_discount_letter_notes n JOIN commercial_discount_letters l
              ON l.organization_id = n.organization_id AND l.id = n.letter_id
            WHERE n.organization_id = $1 AND (l.issuer_legal_entity_id = $2 OR l.document_snapshot->>'forwardedCnpj' = $3)
              AND l.status IN ('AWAITING_SIGNATURE','PARTIALLY_SIGNED','FORMALIZED')
            ORDER BY l.sequence_number`, [...scope, digits(issuer.cnpj)])).rows;
        }

        const id = input.id ?? randomUUID();
        const current = input.id ? (await client.query(`
          SELECT *, issue_date::text, sequence_number::text FROM commercial_discount_letters
          WHERE organization_id = $1 AND (issuer_legal_entity_id = $2 OR document_snapshot->>'forwardedCnpj' = $4) AND id = $3 FOR UPDATE`,
        [...scope, id, digits(issuer.cnpj)])).rows[0] : undefined;
        if (input.id && !current) throw new Error("Carta indisponível para esta empresa.");
        if (!current && !["save", "preview"].includes(input.action)) throw new Error("Selecione uma carta.");
        const stored = current?.document_snapshot;
        if (current && current.issuer_legal_entity_id !== actor.legalEntityId
          && !["detail", "pdf", "sign", "attachment"].includes(input.action)) {
          throw new Error("Esta ação é reservada à empresa emissora.");
        }
        if (input.action === "forward") {
          if (!["AWAITING_SIGNATURE", "PARTIALLY_SIGNED"].includes(current.status)) {
            throw new Error("A carta não está aguardando assinatura.");
          }
          const party = current.status === "AWAITING_SIGNATURE" ? stored.prepared.grantor : stored.prepared.beneficiary;
          const cnpj = digits(party.cnpj);
          if (cnpj === digits(issuer.cnpj)) throw new Error("A próxima assinatura pertence à empresa ativa.");
          const eligible = await client.query(`SELECT 1 FROM central_records WHERE table_name='legal_entities' AND NOT deleted
            AND row_data->>'organization_id'=$1 AND regexp_replace(row_data->>'cnpj','[^0-9]','','g')=$2`,
          [actor.organizationId, cnpj]);
          if (!eligible.rowCount) throw new Error("A contraparte externa não tem acesso ao GrãoBase desta organização. Baixe o PDF para encaminhá-lo pelo canal comercial acordado.");
          await client.query("UPDATE commercial_discount_letters SET document_snapshot=jsonb_set(document_snapshot,'{forwardedCnpj}',to_jsonb($2::text)),updated_at=now() WHERE id=$1", [id, cnpj]);
          await audit(id, "Encaminhada para assinatura", { cnpj });
          return { id };
        }
        if (input.action === "attach") {
          if (current.status !== "DRAFT" || !input.base64 || !input.fileName) {
            throw new Error("Anexe documentos a um rascunho antes da emissão.");
          }
          const bytes = Buffer.from(input.base64, "base64");
          const media = bytes.subarray(0, 5).toString() === "%PDF-" ? "application/pdf"
            : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
              : bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? "image/jpeg" : null;
          if (!media || bytes.length > 10_485_760) throw new Error("Envie um PDF, PNG ou JPEG de até 10 MB.");
          const attachmentId = randomUUID();
          const extension = media === "application/pdf" ? ".pdf" : media === "image/png" ? ".png" : ".jpg";
          const name = input.fileName.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "_") + extension;
          await client.query(`INSERT INTO commercial_discount_letter_attachments
            (organization_id,letter_id,id,file_name,content_type,content) VALUES ($1,$2,$3,$4,$5,$6)`,
          [actor.organizationId, id, attachmentId, name, media, bytes]);
          await audit(id, "Anexo adicionado", { name });
          return { id: attachmentId };
        }
        if (input.action === "attachment") {
          const file = (await client.query(`SELECT file_name, content FROM commercial_discount_letter_attachments
            WHERE organization_id=$1 AND letter_id=$2 AND id=$3`, [actor.organizationId, id, input.attachmentId])).rows[0];
          if (!file) throw new Error("Anexo indisponível.");
          return { name: file.file_name, bytes: Buffer.from(file.content) };
        }
        if (input.action === "duplicate") {
          const target = randomUUID();
          await client.query(`INSERT INTO commercial_discount_letters
            (id,organization_id,issuer_legal_entity_id,issue_place,bilateral,document_snapshot,total_cents,application_status,created_by_user_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [target, ...scope, current.issue_place, current.bilateral,
            { draft: stored.draft, prepared: stored.prepared }, current.total_cents,
            stored.prepared.deferredApplication ? "TO_BE_AGREED" : "PENDING", userId]);
          await client.query(`INSERT INTO commercial_discount_letter_notes
            (organization_id,letter_id,fiscal_document_id,covered_milli_sacks,discount_cents,fiscal_snapshot)
            SELECT organization_id,$3::uuid,fiscal_document_id,covered_milli_sacks,discount_cents,fiscal_snapshot
            FROM commercial_discount_letter_notes WHERE organization_id=$1 AND letter_id=$2`, [actor.organizationId, id, target]);
          await client.query(`INSERT INTO commercial_discount_letter_confirmations
            (organization_id,letter_id,confirmation_id,reference_snapshot)
            SELECT organization_id,$3::uuid,confirmation_id,reference_snapshot
            FROM commercial_discount_letter_confirmations WHERE organization_id=$1 AND letter_id=$2`, [actor.organizationId, id, target]);
          await audit(target, "Rascunho duplicado", { sourceLetterId: id });
          return { id: target };
        }
        if (input.action === "detail") {
          const history = await client.query(`SELECT event, details, occurred_at FROM commercial_discount_letter_history
            WHERE organization_id=$1 AND letter_id=$2 ORDER BY id DESC`, [actor.organizationId, id]);
          const attachments = await client.query(`SELECT id,file_name FROM commercial_discount_letter_attachments
            WHERE organization_id=$1 AND letter_id=$2 ORDER BY created_at`, [actor.organizationId, id]);
          return { ...current, history: history.rows, attachments: attachments.rows };
        }
        if (input.action === "applicationStatus") {
          if (!input.applicationStatus || current.status !== "FORMALIZED") {
            throw new Error("A situação da aplicação pode ser atualizada após a formalização.");
          }
          await client.query("UPDATE commercial_discount_letters SET application_status=$2, updated_at=now() WHERE id=$1",
            [id, input.applicationStatus]);
          await audit(id, "Situação da aplicação atualizada", { applicationStatus: input.applicationStatus });
          return { id };
        }
        if (input.action === "deleteDraft") {
          // Rascunho nao tem numero nem PDF: pode sair por inteiro. Carta emitida so pode ser cancelada.
          if (current.status !== "DRAFT") throw new Error("Só rascunhos podem ser excluídos. Uma carta emitida deve ser cancelada.");
          for (const table of ["commercial_discount_letter_notes", "commercial_discount_letter_confirmations",
            "commercial_discount_letter_attachments", "commercial_discount_letter_history", "commercial_discount_letter_pdfs"]) {
            await client.query(`DELETE FROM ${table} WHERE organization_id=$1 AND letter_id=$2`, [actor.organizationId, id]);
          }
          await client.query("DELETE FROM commercial_discount_letters WHERE organization_id=$1 AND id=$2", [actor.organizationId, id]);
          return { id, deleted: true };
        }
        if (input.action === "cancel") {
          if (!input.reason || current.status === "CANCELED") throw new Error("Informe a justificativa do cancelamento.");
          if (current.status === "DRAFT") throw new Error("Rascunho não é cancelado: use \"Excluir rascunho\".");
          // Carta ja assinada tambem pode ser cancelada (deve ter sido combinado com a
          // outra parte). O PDF assinado e o historico ficam guardados e o valor
          // reservado nas notas volta a ficar disponivel.
          const afterSignature = ((await client.query(`SELECT 1 FROM commercial_discount_letter_pdfs
            WHERE organization_id=$1 AND letter_id=$2 AND signed_role IS NOT NULL LIMIT 1`, [actor.organizationId, id])).rowCount ?? 0) > 0;
          await client.query("UPDATE commercial_discount_letters SET status='CANCELED', cancellation_reason=$2, updated_at=now() WHERE id=$1", [id, input.reason]);
          await audit(id, "Cancelada", { reason: input.reason, previousStatus: current.status, afterSignature });
          return { id };
        }
        const latestPdf = async () => (await client.query(`SELECT * FROM commercial_discount_letter_pdfs
          WHERE organization_id=$1 AND letter_id=$2 ORDER BY revision DESC LIMIT 1`, [actor.organizationId, id])).rows[0];
        const format = (sequence: string | number) => `DES-${String(sequence).padStart(4, "0")}`;
        const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
        const storePdf = async (revision: number, buffer: Uint8Array, role?: string, signer?: Row, at?: Date) => {
          await client.query(`INSERT INTO commercial_discount_letter_pdfs
            (organization_id,letter_id,revision,sha256,pdf,signed_role,signer_snapshot,signed_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [actor.organizationId, id, revision, createHash("sha256").update(buffer).digest("hex"), Buffer.from(buffer), role ?? null, signer ?? null, at ?? null]);
        };
        function verifiedPdf(version: { pdf: Uint8Array; sha256: string }) {
          const bytes = Buffer.from(version.pdf);
          if (createHash("sha256").update(bytes).digest("hex") !== version.sha256) {
            throw new Error("A integridade do PDF armazenado não pôde ser verificada.");
          }
          return bytes;
        }
        if (input.action === "pdf") {
          const latest = await latestPdf();
          if (!latest) throw new Error("Emita a carta para baixar o PDF.");
          return verifiedPdf(latest);
        }
        if (input.action === "importSigned") {
          // A outra parte nao usa o GraoBase: assina o PDF por fora (certificado
          // ou a mao) e o arquivo devolvido entra como a assinatura dela.
          if (!["AWAITING_SIGNATURE", "PARTIALLY_SIGNED"].includes(current.status)) throw new Error("A carta não está aguardando assinatura.");
          if (!input.base64) throw new Error("Envie o PDF assinado.");
          const bytes = Buffer.from(input.base64, "base64");
          if (!bytes.subarray(0, 1024).toString("latin1").includes("%PDF-") || bytes.length > 10_485_760) {
            throw new Error("Envie o PDF assinado (até 10 MB).");
          }
          const latest = await latestPdf();
          if (!latest) throw new Error("PDF emitido indisponível.");
          const role = latest.revision === 0 ? "GRANTOR" : "BENEFICIARY";
          const party = role === "GRANTOR" ? stored.prepared.grantor : stored.prepared.beneficiary;
          if (digits(party.cnpj) === digits(issuer!.cnpj)) {
            throw new Error("Esta assinatura é da empresa ativa: use \"Assinar com certificado A1\".");
          }
          const digitalSignatures = countExistingSignatures(bytes);
          const at = new Date();
          await storePdf(latest.revision + 1, bytes, role, {
            cnpj: digits(party.cnpj), name: asText(party.legalName), external: true,
            fileName: input.fileName ?? null, digitalSignatures
          }, at);
          const status = current.bilateral && role === "GRANTOR" ? "PARTIALLY_SIGNED" : "FORMALIZED";
          await client.query("UPDATE commercial_discount_letters SET status=$2, updated_at=now() WHERE id=$1", [id, status]);
          await audit(id, "PDF assinado pela outra parte importado", { role, digitalSignatures, fileName: input.fileName ?? null });
          return { id, status, digitalSignatures };
        }
        if (input.action === "sign") {
          if (!["AWAITING_SIGNATURE", "PARTIALLY_SIGNED"].includes(current.status)) throw new Error("A carta não está disponível para assinatura.");
          const latest = await latestPdf();
          if (!latest) throw new Error("PDF emitido indisponível.");
          const role = latest.revision === 0 ? "GRANTOR" : "BENEFICIARY";
          const party = role === "GRANTOR" ? stored.prepared.grantor : stored.prepared.beneficiary;
          if (digits(issuer!.cnpj) !== digits(party.cnpj)) throw new Error("O certificado da empresa ativa deve pertencer à parte que assina.");
          const cert = loadCertificateSigner(actor.settingsDir, actor.legalEntityId);
          const at = new Date();
          const signed = await signDiscountLetterPdf(verifiedPdf(latest), stored.slots[latest.revision], party, cert, stored.prepared.place, at);
          await storePdf(latest.revision + 1, signed, role, { cnpj: cert.info.cnpj, name: cert.info.subjectName }, at);
          const status = current.bilateral && role === "GRANTOR" ? "PARTIALLY_SIGNED" : "FORMALIZED";
          await client.query("UPDATE commercial_discount_letters SET status=$2, updated_at=now() WHERE id=$1", [id, status]);
          await audit(id, "Assinada", { role });
          return { id, status };
        }

        if (current && current.status !== "DRAFT") throw new Error("A carta emitida está bloqueada para edição.");
        if (input.action === "issue" && !current) throw new Error("Salve o rascunho antes de emitir.");
        const draft = discountLetterDraftSchema.parse(input.action === "issue" ? stored?.draft : input.draft ?? stored?.draft);
        if (input.action === "issue") {
          // Serializa todas as emissões da organização, inclusive estabelecimentos diferentes.
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [actor.organizationId]);
        }
        const sources = draft.manual ? manualSources(draft.manual) : await fiscal(draft.notes.map(({ id: key }) => key), input.action === "issue");
        const linked = await confirmations(draft.confirmationIds);
        const prepared = prepareDiscountLetter(draft, { organizationId: actor.organizationId, legalEntityId: actor.legalEntityId, issuerCnpj: digits(issuer!.cnpj) }, sources, linked);
        if (input.action === "preview") return (await pdf(prepared, "Prévia", date)).bytes;

        const target = id;
        const snapshot = { draft, prepared };
        if (input.action === "issue") {
          const sequence = (await client.query<{ number: string }>(`SELECT COALESCE(MAX(sequence_number),0)+1 AS number
            FROM commercial_discount_letters WHERE organization_id=$1 AND issuer_legal_entity_id=$2`, scope)).rows[0].number;
          const generated = await pdf(prepared, format(sequence), date);
          await client.query(`UPDATE commercial_discount_letters SET sequence_number=$2, issue_date=$3, issue_place=$4, total_cents=$5,
            document_snapshot=$6, status='AWAITING_SIGNATURE',updated_at=now() WHERE id=$1`,
          [id, sequence, date, prepared.place, prepared.totals.totalCents, { ...snapshot, slots: generated.signatureSlots }]);
          await storePdf(0, generated.bytes);
        } else if (current) {
          await client.query(`UPDATE commercial_discount_letters SET issue_place=$2,bilateral=$3,document_snapshot=$4,total_cents=$5,
            application_status=$6,updated_at=now() WHERE id=$1`, [id, prepared.place, draft.bilateral, snapshot,
            prepared.totals.totalCents, prepared.deferredApplication ? "TO_BE_AGREED" : "PENDING"]);
        } else {
          await client.query(`INSERT INTO commercial_discount_letters
            (id,organization_id,issuer_legal_entity_id,issue_place,bilateral,document_snapshot,total_cents,application_status,created_by_user_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [target, ...scope, prepared.place, draft.bilateral, snapshot,
            prepared.totals.totalCents, prepared.deferredApplication ? "TO_BE_AGREED" : "PENDING", userId]);
        }
        await client.query("DELETE FROM commercial_discount_letter_notes WHERE organization_id=$1 AND letter_id=$2", [actor.organizationId, target]);
        for (const line of prepared.totals.allocations) {
          await client.query(`INSERT INTO commercial_discount_letter_notes
            (organization_id,letter_id,fiscal_document_id,covered_milli_sacks,discount_cents,fiscal_snapshot)
            VALUES ($1,$2,$3,$4,$5,$6)`, [actor.organizationId, target, line.noteId, line.coveredMilliSacks,
            line.discountCents, { ...sources.find((source) => source.id === line.noteId), manual: Boolean(draft.manual) }]);
        }
        await client.query("DELETE FROM commercial_discount_letter_confirmations WHERE organization_id=$1 AND letter_id=$2", [actor.organizationId, target]);
        for (const reference of linked) {
          await client.query(`INSERT INTO commercial_discount_letter_confirmations
            (organization_id,letter_id,confirmation_id,reference_snapshot) VALUES ($1,$2,$3,$4)`,
          [actor.organizationId, target, reference.id, reference.number]);
        }
        await audit(target, input.action === "issue" ? "Emitida" : current ? "Editada" : "Rascunho criado");
        return { id: target };
      }

      const result = await run();
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  };
}

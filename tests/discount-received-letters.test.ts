import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveCertificate } from "../electron/main/services/certificateSigning";
import { countExistingSignatures } from "../electron/main/services/incrementalPdfSigning";
import { handleReceivedDiscountLetter, type ReceivedLetterClient } from "../server/src/discountReceivedLetters";
import { makeTestPfx } from "./helpers/testCertificate";

type Row = Record<string, unknown>;

// Banco falso com so o que a carta recebida usa (uma tabela, filtrada por
// organizacao + empresa + id).
function fakeClient(): ReceivedLetterClient & { rows: Row[] } {
  const rows: Row[] = [];
  const view = (row: Row) => ({ ...row, letter_date: row.letter_date, amount_cents: row.amount_cents === null ? null : String(row.amount_cents), original_size: (row.original_pdf as Buffer).length });
  const scoped = (params: unknown[]) => rows.filter((row) => row.organization_id === params[0] && row.legal_entity_id === params[1]);
  return {
    rows,
    async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith("INSERT INTO commercial_discount_received_letters")) {
        const [id, organization_id, legal_entity_id, counterparty_name, counterparty_cnpj, reference, letter_date, amount_cents, notes,
          original_file_name, original_pdf, original_sha256, previous_signatures, created_by_user_id] = params;
        rows.push({ id, organization_id, legal_entity_id, counterparty_name, counterparty_cnpj, reference, letter_date, amount_cents, notes,
          original_file_name, original_pdf, original_sha256, previous_signatures, created_by_user_id, status: "RECEIVED", signed_pdf: null, signed_sha256: null, signed_at: null });
        return { rows: [] };
      }
      if (sql.startsWith("UPDATE commercial_discount_received_letters SET status = 'SIGNED'")) {
        const row = scoped(params).find((item) => item.id === params[2])!;
        Object.assign(row, { status: "SIGNED", signed_pdf: params[3], signed_sha256: params[4], signed_at: params[5], signed_by_user_id: params[6], certificate_subject: params[7] });
        return { rows: [] };
      }
      if (sql.startsWith("UPDATE commercial_discount_received_letters SET counterparty_name")) {
        const row = scoped(params).find((item) => item.id === params[2])!;
        Object.assign(row, { counterparty_name: params[3], counterparty_cnpj: params[4], reference: params[5], letter_date: params[6], amount_cents: params[7], notes: params[8] });
        return { rows: [] };
      }
      if (sql.startsWith("DELETE FROM commercial_discount_received_letters")) {
        const index = rows.findIndex((row) => row.organization_id === params[0] && row.legal_entity_id === params[1] && row.id === params[2]);
        if (index >= 0) rows.splice(index, 1);
        return { rows: [] };
      }
      if (sql.includes("FROM commercial_discount_received_letters")) {
        const found = scoped(params).filter((row) => params[2] === undefined || row.id === params[2]);
        return { rows: found.map(view) };
      }
      throw new Error(`SQL inesperado: ${sql.slice(0, 80)}`);
    }
  };
}

async function letterPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("CARTA DE DESAGIO - VILLA COFFEE COMERCIO E EXP LTDA", { x: 60, y: 760, size: 12, font });
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

describe("Cartas de deságio recebidas de outras empresas", () => {
  const settingsDir = mkdtempSync(join(tmpdir(), "received-letter-"));
  const previousKey = process.env.CERTIFICATE_ENCRYPTION_KEY;
  const ctx = { organizationId: "org-a", legalEntityId: "20000000-0000-4000-8000-0000000000a1", settingsDir, userId: "00000000-0000-4000-8000-000000000001", issuer: { city: "Iúna", state: "ES" } };

  beforeAll(() => {
    process.env.CERTIFICATE_ENCRYPTION_KEY = "chave-de-teste-cartas-recebidas-0123456789";
    saveCertificate(settingsDir, { legalEntityId: ctx.legalEntityId, pfx: makeTestPfx("44963370000280", "senha123"), password: "senha123", expectedCnpj: "44963370000280", uploadedBy: null });
  });
  afterAll(() => {
    rmSync(settingsDir, { recursive: true, force: true });
    if (previousKey === undefined) delete process.env.CERTIFICATE_ENCRYPTION_KEY;
    else process.env.CERTIFICATE_ENCRYPTION_KEY = previousKey;
  });

  it("guarda o PDF recebido, assina com o certificado da empresa ativa e guarda o assinado", async () => {
    const client = fakeClient();
    const original = await letterPdf();
    const fields = { counterpartyName: "França Café", counterpartyCnpj: "19.813.454/0001-00", reference: "Fechamento 3788, NF 1046", letterDate: "2026-12-11", amountCents: 150000, notes: null };
    const created = await handleReceivedDiscountLetter(client, ctx, { action: "receivedCreate", fileName: "Carta França.pdf", base64: original.toString("base64"), fields }) as Row;
    expect(created.status).toBe("RECEIVED");
    expect(client.rows[0].counterparty_cnpj).toBe("19813454000100");

    const list = await handleReceivedDiscountLetter(client, ctx, { action: "receivedList" }) as Row[];
    expect(list).toHaveLength(1);
    // Outra empresa da mesma organizacao nao ve a carta.
    expect(await handleReceivedDiscountLetter(client, { ...ctx, legalEntityId: "20000000-0000-4000-8000-0000000000b2" }, { action: "receivedList" })).toHaveLength(0);

    await expect(handleReceivedDiscountLetter(client, ctx, { action: "receivedSign", id: created.id, pageIndex: 0, rect: { x: 10, y: 10, width: 40, height: 20 } }))
      .rejects.toThrow(/aumente o quadro/);
    const signed = await handleReceivedDiscountLetter(client, ctx, { action: "receivedSign", id: created.id, pageIndex: 0, rect: { x: 180, y: 200, width: 230, height: 70 } }) as Row;
    expect(signed.status).toBe("SIGNED");
    const file = await handleReceivedDiscountLetter(client, ctx, { action: "receivedPdf", id: created.id }) as { name: string; bytes: Buffer };
    expect(file.name).toBe("Carta França - assinado.pdf");
    expect(file.bytes.subarray(0, original.length).equals(original)).toBe(true);
    expect(countExistingSignatures(file.bytes)).toBe(1);
    const back = await handleReceivedDiscountLetter(client, ctx, { action: "receivedPdf", id: created.id, version: "original" }) as { bytes: Buffer };
    expect(back.bytes.equals(original)).toBe(true);

    await expect(handleReceivedDiscountLetter(client, ctx, { action: "receivedSign", id: created.id, pageIndex: 0, rect: { x: 180, y: 200, width: 230, height: 70 } }))
      .rejects.toThrow(/já foi assinada/);
    await expect(handleReceivedDiscountLetter(client, ctx, { action: "receivedDelete", id: created.id })).rejects.toThrow(/não pode ser excluída/);
  });

  it("recusa arquivo que não é PDF e permite excluir carta ainda não assinada", async () => {
    const client = fakeClient();
    const fields = { counterpartyName: "Prime Coffee", letterDate: "2026-12-11" };
    await expect(handleReceivedDiscountLetter(client, ctx, { action: "receivedCreate", fileName: "x.pdf", base64: Buffer.from("nao e pdf").toString("base64"), fields }))
      .rejects.toThrow(/não é um PDF/);
    const created = await handleReceivedDiscountLetter(client, ctx, { action: "receivedCreate", fileName: "y.pdf", base64: (await letterPdf()).toString("base64"), fields }) as Row;
    const updated = await handleReceivedDiscountLetter(client, ctx, { action: "receivedUpdate", id: created.id, fields: { ...fields, reference: "NF 55" } }) as Row;
    expect(updated.reference).toBe("NF 55");
    await handleReceivedDiscountLetter(client, ctx, { action: "receivedDelete", id: created.id });
    expect(client.rows).toHaveLength(0);
  });
});

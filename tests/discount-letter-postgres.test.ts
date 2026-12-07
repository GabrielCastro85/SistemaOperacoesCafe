import { randomUUID } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDiscountLetterService, type DiscountActor } from "../server/src/discountLetters";
import { saveCertificate } from "../electron/main/services/certificateSigning";
import { countExistingSignatures } from "../electron/main/services/incrementalPdfSigning";
import { makeTestPfx } from "./helpers/testCertificate";

const modulePath = process.env.DISCOUNT_TEST_POSTGRES_MODULE;
const connectionString = process.env.DISCOUNT_TEST_POSTGRES_URL;
const integration = modulePath || connectionString ? describe : describe.skip;
type Database = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[]; affectedRows?: number }>;
  exec(sql: string): Promise<unknown>;
  close(): Promise<void>;
};

integration("Cartas de Deságio no PostgreSQL", () => {
  let db: Database;
  let nativePool: pg.Pool | undefined;
  let service: ReturnType<typeof createDiscountLetterService>;
  const settings = mkdtempSync(join(tmpdir(), "discount-test-"));
  const previousKey = process.env.CERTIFICATE_ENCRYPTION_KEY;
  const grantor: DiscountActor = { organizationId: "org-a", legalEntityId: "20000000-0000-4000-8000-000000000001", normalizedUsername: "editor", settingsDir: settings };
  const beneficiary: DiscountActor = { ...grantor, legalEntityId: "20000000-0000-4000-8000-000000000002" };
  const other: DiscountActor = { ...grantor, organizationId: "org-b", legalEntityId: "20000000-0000-4000-8000-000000000003" };
  const firstNote = "10000000-0000-4000-8000-000000000001";
  const secondNote = "10000000-0000-4000-8000-000000000002";
  const purchaseNote = "10000000-0000-4000-8000-000000000003";

  async function insert(table: string, id: string, row: object) {
    await db.query("INSERT INTO central_records(table_name,row_key,row_data) VALUES ($1,$2,$3)", [table, id, row]);
  }

  beforeAll(async () => {
    if (connectionString) {
      const url = new URL(connectionString);
      if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
        throw new Error("Use um banco de testes local e descartável.");
      }
      const schema = "discount_" + randomUUID().replace(/-/g, "");
      nativePool = new pg.Pool({ connectionString, options: "-c search_path=" + schema });
      await nativePool.query(`CREATE SCHEMA "${schema}"`);
      db = {
        query: async (sql, params) => nativePool!.query(sql, params),
        exec: async (sql) => nativePool!.query(sql),
        close: async () => {
          await nativePool!.query(`DROP SCHEMA "${schema}" CASCADE`);
          await nativePool!.end();
        }
      };
    } else {
      const { PGlite } = await import(modulePath!) as { PGlite: new () => Database };
      db = new PGlite();
    }
    await db.exec(`
      CREATE TABLE app_users (id uuid PRIMARY KEY, normalized_username text, status text);
      INSERT INTO app_users VALUES ('00000000-0000-4000-8000-000000000001','editor','ACTIVE');
      CREATE TABLE central_records (table_name text, row_key text, row_data jsonb, deleted boolean DEFAULT false,
        PRIMARY KEY (table_name,row_key));
    `);
    await db.exec(readFileSync(new URL("../server/migrations/013_commercial_discount_letters.sql", import.meta.url), "utf8"));
    for (const [id, org, cnpj] of [
      ["20000000-0000-4000-8000-000000000001", "org-a", "44963370000523"], ["20000000-0000-4000-8000-000000000002", "org-a", "11222333000144"],
      ["20000000-0000-4000-8000-000000000003", "org-b", "99888777000155"]
    ]) {
      await insert("legal_entities", id, { organization_id: org, cnpj, legal_name: id, city: "Iúna", state: "ES" });
    }
    const fiscalSnapshot = {
      issuer: { legalName: "Concedente Teste", cnpjCpf: "44963370000523", city: "Iúna", state: "ES" },
      recipient: { legalName: "Beneficiária Teste", cnpjCpf: "11222333000144", city: "Viçosa", state: "MG" }
    };
    for (const [index, id] of [firstNote, secondNote, purchaseNote].entries()) {
      await insert("fiscal_documents", id, { organization_id: "org-a", own_legal_entity_id: "20000000-0000-4000-8000-000000000001", status: "CONFIRMED",
        issue_date: "2026-12-04", document_number: String(851 + index), total_amount_cents: 100_000,
        fiscal_snapshot_json: JSON.stringify(fiscalSnapshot) });
      await insert("fiscal_document_items", id, { fiscal_document_id: id, sacks_quantity_decimal: "500.25" });
    }
    // PGlite tem uma conexão, então o adaptador mantém transações inteiras na mesma fila.
    let last = Promise.resolve();
    const pool = { connect: async () => {
      const previous = last;
      let release = () => {};
      last = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      return {
        query: async (sql: string, params?: unknown[]) => {
          const result = await db.query(sql, params);
          return { ...result, rowCount: result.affectedRows || result.rows.length };
        },
        release
      };
    } };
    service = createDiscountLetterService(nativePool ?? pool as unknown as pg.Pool);
    process.env.CERTIFICATE_ENCRYPTION_KEY = "test-discount-letter-key";
    for (const [legalEntityId, cnpj] of [["20000000-0000-4000-8000-000000000001", "44963370000523"], ["20000000-0000-4000-8000-000000000002", "11222333000144"]]) {
      const password = "test-discount";
      saveCertificate(settings, { legalEntityId, expectedCnpj: cnpj, password, pfx: makeTestPfx(cnpj, password), uploadedBy: null });
    }
  }, 60_000);

  afterAll(async () => {
    if (previousKey === undefined) delete process.env.CERTIFICATE_ENCRYPTION_KEY;
    else process.env.CERTIFICATE_ENCRYPTION_KEY = previousKey;
    await db?.close();
    rmSync(settings, { recursive: true, force: true });
  });

  const draft = (notes: { id: string; coveredMilliSacks?: number }[], amount: object, bilateral = false) => ({
    notes, grantorCnpj: "44963370000523", amount, bilateral, reasons: ["WEIGHT"], application: "TO_BE_AGREED"
  });
  async function save(data: object) {
    return (await service(grantor, { action: "save", draft: data }) as { id: string }).id;
  }

  it("persiste carta com múltiplas notas, aplica assinatura unilateral e cancela a carta formalizada liberando o valor", async () => {
    const data = { ...draft([{ id: firstNote }, { id: secondNote }], { mode: "TOTAL", totalCents: 110_000 }), externalReferences: ["NR-3711"] };
    const id = await save(data);
    const preview = await service(grantor, { action: "preview", id }) as Uint8Array;
    expect(preview).toBeInstanceOf(Uint8Array);
    const attachment = await service(grantor, { action: "attach", id, fileName: "laudo.pdf",
      base64: Buffer.from(preview).toString("base64") }) as { id: string };
    await expect(service(other, { action: "attachment", id, attachmentId: attachment.id })).rejects.toThrow(/indisponível/i);
    expect(await service(grantor, { action: "attachment", id, attachmentId: attachment.id }))
      .toEqual({ name: "laudo.pdf", bytes: Buffer.from(preview) });
    await service(grantor, { action: "issue", id });
    await expect(service(other, { action: "detail", id })).rejects.toThrow(/indisponível/i);
    await expect(service(beneficiary, { action: "pdf", id })).rejects.toThrow(/indisponível/i);
    await expect(service(grantor, { action: "sign", id })).resolves.toMatchObject({ status: "FORMALIZED" });
    await expect(service(grantor, { action: "save", id, draft: data })).rejects.toThrow(/bloqueada/i);
    const pdf = await service(grantor, { action: "pdf", id }) as Buffer;
    expect(countExistingSignatures(pdf)).toBe(1);
    await service(grantor, { action: "applicationStatus", id, applicationStatus: "APPLIED" });
    await expect(service(grantor, { action: "deleteDraft", id })).rejects.toThrow(/rascunhos/i);
    // Enquanto formalizada, a carta segura o valor das notas.
    await expect(save(draft([{ id: firstNote }], { mode: "TOTAL", totalCents: 46_000 }))).rejects.toThrow(/disponível/i);
    const duplicated = await service(grantor, { action: "duplicate", id }) as { id: string };
    expect(await service(grantor, { action: "detail", id: duplicated.id })).toMatchObject({ status: "DRAFT", sequence_number: null });
    await expect(service(grantor, { action: "pdf", id: duplicated.id })).rejects.toThrow(/emita/i);
    await expect(service(grantor, { action: "issue", id: duplicated.id })).rejects.toThrow(/disponível/i);
    // Selo na lista de notas: a carta formalizada aparece; o rascunho duplicado nao.
    const marks = await service(grantor, { action: "noteMarks" }) as { note_id: string; letter_id: string; status: string }[];
    expect(marks).toEqual(expect.arrayContaining([expect.objectContaining({ note_id: firstNote, letter_id: id, status: "FORMALIZED" })]));
    expect(marks.some((mark) => mark.letter_id === duplicated.id)).toBe(false);
    await expect(service(grantor, { action: "cancel", id })).rejects.toThrow(/justificativa/i);
    await service(grantor, { action: "cancel", id, reason: "Solicitação comercial" });
    await expect(service(grantor, { action: "cancel", id, reason: "De novo" })).rejects.toThrow();
    expect(await service(grantor, { action: "pdf", id })).toEqual(pdf);
    expect(await service(grantor, { action: "detail", id })).toMatchObject({
      status: "CANCELED", application_status: "APPLIED", history: [
        { event: "Cancelada", details: { reason: "Solicitação comercial", previousStatus: "FORMALIZED", afterSignature: true } },
        { event: "Situação da aplicação atualizada" }, { event: "Assinada" }, { event: "Emitida" }, { event: "Anexo adicionado" }, { event: "Rascunho criado" }]
    });
    expect((await service(grantor, { action: "noteMarks" }) as { letter_id: string }[]).some((mark) => mark.letter_id === id)).toBe(false);
    // Cancelada, o valor volta: o rascunho duplicado agora pode ser emitido.
    await expect(service(grantor, { action: "issue", id: duplicated.id })).resolves.toBeTruthy();
  }, 60_000);

  it("emite por saca em quantidade parcial e preserva a assinatura da concedente ao receber a beneficiária", async () => {
    const id = await save(draft([{ id: purchaseNote, coveredMilliSacks: 100_500 }], { mode: "PER_SACK", centsPerSack: 11 }, true));
    await service(grantor, { action: "issue", id });
    await expect(service(grantor, { action: "sign", id })).resolves.toMatchObject({ status: "PARTIALLY_SIGNED" });
    const first = await service(grantor, { action: "pdf", id }) as Buffer;
    await service(grantor, { action: "forward", id });
    await expect(service(beneficiary, { action: "sign", id })).resolves.toMatchObject({ status: "FORMALIZED" });
    const second = await service(grantor, { action: "pdf", id }) as Buffer;
    expect(countExistingSignatures(second)).toBe(2);
    expect(second.subarray(0, first.length)).toEqual(first);
    expect(await service(grantor, { action: "list", noteId: purchaseNote }))
      .toMatchObject([{ id, status: "FORMALIZED", total_cents: "1106" }]);
  }, 60_000);

  it("importa o PDF assinado pela outra parte fora do GraoBase", async () => {
    const id = await save(draft([{ id: purchaseNote }], { mode: "TOTAL", totalCents: 10_000 }, true));
    await service(grantor, { action: "issue", id });
    const issued = await service(grantor, { action: "pdf", id }) as Buffer;
    // A primeira assinatura é da concedente, que é a empresa ativa.
    await expect(service(grantor, { action: "importSigned", id, fileName: "x.pdf", base64: issued.toString("base64") }))
      .rejects.toThrow(/empresa ativa/i);
    await expect(service(grantor, { action: "sign", id })).resolves.toMatchObject({ status: "PARTIALLY_SIGNED" });
    const signed = await service(grantor, { action: "pdf", id }) as Buffer;
    await expect(service(grantor, { action: "importSigned", id, fileName: "x.txt", base64: Buffer.from("texto").toString("base64") }))
      .rejects.toThrow(/PDF assinado/i);
    await expect(service(grantor, { action: "importSigned", id, fileName: "assinada.pdf", base64: signed.toString("base64") }))
      .resolves.toMatchObject({ status: "FORMALIZED", digitalSignatures: 1 });
    expect(await service(grantor, { action: "pdf", id })).toEqual(signed);
    expect(await service(grantor, { action: "detail", id })).toMatchObject({
      status: "FORMALIZED", history: [{ event: "PDF assinado pela outra parte importado", details: { role: "BENEFICIARY", fileName: "assinada.pdf" } }, { event: "Assinada" }, { event: "Emitida" }, { event: "Rascunho criado" }]
    });
    await expect(service(grantor, { action: "importSigned", id, base64: signed.toString("base64") })).rejects.toThrow(/aguardando/i);
  }, 60_000);

  it("exclui rascunho por inteiro e cancela carta emitida ainda não assinada", async () => {
    const draftId = await save(draft([{ id: purchaseNote }], { mode: "TOTAL", totalCents: 1_000 }));
    await service(grantor, { action: "attach", id: draftId, fileName: "laudo.pdf", base64: Buffer.from("%PDF-1.4 teste").toString("base64") });
    await expect(service(grantor, { action: "deleteDraft", id: draftId })).resolves.toMatchObject({ deleted: true });
    await expect(service(grantor, { action: "detail", id: draftId })).rejects.toThrow();
    const issuedId = await save(draft([{ id: purchaseNote }], { mode: "TOTAL", totalCents: 1_000 }));
    await service(grantor, { action: "issue", id: issuedId });
    await expect(service(grantor, { action: "deleteDraft", id: issuedId })).rejects.toThrow(/rascunhos/i);
    await service(grantor, { action: "cancel", id: issuedId, reason: "Emitida por engano" });
    expect(await service(grantor, { action: "detail", id: issuedId })).toMatchObject({
      status: "CANCELED", history: [{ event: "Cancelada", details: { reason: "Emitida por engano" } }, { event: "Emitida" }, { event: "Rascunho criado" }]
    });
  }, 60_000);

  it("acha nota emitida pelo CNPJ ativo mesmo lançada em outra organização (Prime lançada na Villa)", async () => {
    const primeNote = "10000000-0000-4000-8000-000000000009";
    await insert("fiscal_documents", primeNote, { organization_id: "org-a", own_legal_entity_id: "20000000-0000-4000-8000-000000000003", status: "CONFIRMED",
      issue_date: "2026-12-05", document_number: "990", total_amount_cents: 80_000,
      fiscal_snapshot_json: JSON.stringify({ issuer: { legalName: "Prime", cnpjCpf: "99888777000155" }, recipient: { legalName: "Cliente", cnpjCpf: "11222333000144" } }) });
    await insert("fiscal_document_items", primeNote, { fiscal_document_id: primeNote, sacks_quantity_decimal: "300" });
    const otherNotes = await service(other, { action: "notes" }) as { id: string }[];
    expect(otherNotes.map(({ id }) => id)).toEqual([primeNote]);
    const ownNotes = await service(grantor, { action: "notes" }) as { id: string }[];
    expect(ownNotes.some(({ id }) => id === primeNote)).toBe(false);
    const letter = await service(other, { action: "save", draft: { ...draft([{ id: primeNote }], { mode: "TOTAL", totalCents: 10_000 }), grantorCnpj: "99888777000155" } }) as { id: string };
    expect(await service(other, { action: "detail", id: letter.id })).toMatchObject({ status: "DRAFT" });
    await expect(service(grantor, { action: "save", draft: draft([{ id: primeNote }], { mode: "TOTAL", totalCents: 10_000 }) })).rejects.toThrow();
  }, 60_000);

  it("emite carta preenchida à mão, sem nota do sistema, com produtor pessoa física", async () => {
    const manualNote = "30000000-0000-4000-8000-000000000001";
    const manual = {
      counterparty: { legalName: "José Produtor", taxId: "12345678909", address: "Sítio Boa Vista", city: "Iúna", state: "es" },
      notes: [{ id: manualNote, number: "4521", series: "1", issueDate: "2026-11-20", milliSacks: 120_000, originalCents: 180_000_00 }]
    };
    const data = { ...draft([{ id: manualNote }], { mode: "PER_SACK", centsPerSack: 500 }), grantorCnpj: "12345678909", manual };
    const preview = await service(grantor, { action: "preview", draft: data }) as Uint8Array;
    expect(Buffer.from(preview).subarray(0, 5).toString()).toBe("%PDF-");
    const id = await save(data);
    await service(grantor, { action: "issue", id });
    const detail = await service(grantor, { action: "detail", id }) as { status: string; total_cents: string; document_snapshot: { prepared: { grantor: { legalName: string; cnpj: string; address: string }; beneficiary: { cnpj: string }; notes: { number: string }[] } } };
    expect(detail.status).toBe("AWAITING_SIGNATURE");
    expect(Number(detail.total_cents)).toBe(60_000);
    expect(detail.document_snapshot.prepared.grantor).toMatchObject({ legalName: "José Produtor", cnpj: "12345678909", address: "Sítio Boa Vista, Iúna / ES" });
    expect(detail.document_snapshot.prepared.beneficiary.cnpj).toBe("44963370000523");
    expect(detail.document_snapshot.prepared.notes.map(({ number }) => number)).toEqual(["4521"]);
    // Nao reserva valor em nenhuma nota do sistema: o selo da lista de notas nao muda.
    const marks = await service(grantor, { action: "noteMarks" }) as { note_id: string; letter_id: string }[];
    expect(marks.filter(({ letter_id }) => letter_id === id).map(({ note_id }) => note_id)).toEqual([manualNote]);
    expect(await service(grantor, { action: "issuer" })).toMatchObject({ cnpj: "44963370000523" });
    // Concedente precisa ser uma das duas partes; notas digitadas precisam bater com as linhas da carta.
    await expect(save({ ...data, grantorCnpj: "11222333000144" })).rejects.toThrow(/concedente/i);
    await expect(save({ ...data, notes: [{ id: firstNote }] })).rejects.toThrow();
    await expect(save({ ...data, manual: { ...manual, counterparty: { ...manual.counterparty, taxId: "123" } } })).rejects.toThrow();
  }, 60_000);

  it("revalida o valor reservado antes de emitir dois rascunhos sobre a mesma nota", async () => {
    const data = draft([{ id: purchaseNote }], { mode: "TOTAL", totalCents: 75_000 });
    const first = await save(data);
    const second = await save(data);
    const outcomes = await Promise.allSettled([first, second].map((id) => service(grantor, { action: "issue", id })));
    expect(outcomes.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const rows = await service(grantor, { action: "list" }) as { sequence_number: string | null }[];
    const issued = rows.flatMap((row) => row.sequence_number ? [row.sequence_number] : []);
    expect(new Set(issued).size).toBe(issued.length);
  }, 60_000);
});

import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { z } from "zod";

// Documentos da nota enviados pelo coletor (PDF da NF-e, MDF-e e eventos) para
// a Consulta de NF-e. O arquivo fica no volume do servidor, um por hash; o
// banco central guarda so os dados para achar e ligar (nao enche o Neon).

export const COLLECTOR_DOCUMENT_KINDS = ["NFE_PDF", "NFE_EVENT_PDF", "MDFE_XML", "MDFE_PDF", "MDFE_EVENT_XML", "MDFE_EVENT_PDF"] as const;
export type CollectorDocumentKind = typeof COLLECTOR_DOCUMENT_KINDS[number];
const MAX_BYTES = 10 * 1024 * 1024;

export function collectorDocumentsDir(): string {
  return process.env.COLLECTOR_DOCUMENTS_DIR ?? (existsSync("/data") ? "/data/collector-documents" : join(tmpdir(), "operacoes-cafe-collector-documents"));
}

const keySchema = z.string().regex(/^\d{44}$/);
const documentSchema = z.object({
  sourceCode: z.string().trim().regex(/^[A-Z0-9_-]{2,60}$/),
  sourceLabel: z.string().trim().min(2).max(120),
  machineId: z.string().trim().min(4).max(200),
  originalFileName: z.string().trim().min(1).max(260),
  fileHash: z.string().regex(/^[a-f0-9]{64}$/),
  fileSize: z.number().int().positive().max(MAX_BYTES),
  kind: z.enum(COLLECTOR_DOCUMENT_KINDS),
  accessKey: keySchema,
  eventType: z.string().regex(/^\d{6}$/).nullable().optional(),
  documentNumber: z.string().trim().max(20).nullable().optional(),
  issuedAt: z.string().trim().max(40).nullable().optional(),
  linkedNfeKeys: z.array(keySchema).max(2000).optional(),
  contentBase64: z.string().min(4).max(Math.ceil(MAX_BYTES * 4 / 3) + 16)
});

const isPdfKind = (kind: CollectorDocumentKind): boolean => kind.endsWith("_PDF");

export function registerCollectorDocumentRoutes(app: FastifyInstance, pool: pg.Pool, authorized: (request: FastifyRequest) => boolean): void {
  app.post("/v1/collector/documents", { bodyLimit: 15 * 1024 * 1024 }, async (request, reply) => {
    if (!authorized(request)) return reply.code(401).send({ error: "COLLECTOR_UNAUTHORIZED" });
    const input = documentSchema.parse(request.body);
    const content = Buffer.from(input.contentBase64, "base64");
    if (content.length !== input.fileSize || createHash("sha256").update(content).digest("hex") !== input.fileHash) {
      return reply.code(400).send({ error: "FILE_INTEGRITY_MISMATCH" });
    }
    const head = content.subarray(0, 64).toString("latin1").replace(/^﻿|^\xEF\xBB\xBF/, "").trimStart();
    if (isPdfKind(input.kind) ? !head.startsWith("%PDF-") : !head.startsWith("<")) {
      return reply.code(400).send({ error: "FILE_TYPE_MISMATCH" });
    }
    // Modelo na chave: 55 = NF-e, 58 = MDF-e.
    if (input.accessKey.slice(20, 22) !== (input.kind.startsWith("NFE") ? "55" : "58")) return reply.code(400).send({ error: "ACCESS_KEY_MODEL_MISMATCH" });

    const extension = isPdfKind(input.kind) ? ".pdf" : ".xml";
    const storagePath = `${input.fileHash.slice(0, 2)}/${input.fileHash}${extension}`;
    const target = join(collectorDocumentsDir(), storagePath);
    if (!existsSync(target)) {
      mkdirSync(dirname(target), { recursive: true });
      const temporary = `${target}.${randomUUID()}.tmp`;
      writeFileSync(temporary, content);
      renameSync(temporary, target);
    }
    const issuedAt = input.issuedAt && !Number.isNaN(Date.parse(input.issuedAt)) ? input.issuedAt : null;
    const id = randomUUID();
    const inserted = await pool.query<{ id: string }>(`
      INSERT INTO collector_documents(id, source_code, source_label, machine_id, kind, access_key, event_type, document_number, issued_at,
        original_file_name, file_hash, file_size, storage_path)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (file_hash) DO NOTHING RETURNING id
    `, [id, input.sourceCode, input.sourceLabel, input.machineId, input.kind, input.accessKey, input.eventType ?? null, input.documentNumber ?? null, issuedAt,
      input.originalFileName, input.fileHash, input.fileSize, storagePath]);
    if (input.kind === "MDFE_XML" && input.linkedNfeKeys?.length) {
      await pool.query(`
        INSERT INTO collector_mdfe_nfe(mdfe_access_key, nfe_access_key)
        SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING
      `, [input.accessKey, input.linkedNfeKeys]);
    }
    return reply.code(inserted.rows[0] ? 201 : 200).send({ id: inserted.rows[0]?.id ?? null, reused: !inserted.rows[0] });
  });
}

export interface CollectorDocumentInfo {
  id: string;
  kind: CollectorDocumentKind;
  accessKey: string;
  eventType: string | null;
  documentNumber: string | null;
  issuedAt: string | null;
  originalFileName: string;
  fileSize: number;
  receivedAt: string;
}

// Tudo o que o coletor mandou ligado a uma NF-e: o PDF dela e dos eventos e os
// MDF-e que a levaram (com o XML, o PDF e os eventos de cada MDF-e).
export async function listCollectorDocumentsForNfe(pool: pg.Pool, nfeKey: string): Promise<CollectorDocumentInfo[]> {
  if (!/^\d{44}$/.test(nfeKey)) return [];
  const result = await pool.query<{ id: string; kind: CollectorDocumentKind; access_key: string; event_type: string | null; document_number: string | null; issued_at: Date | null; original_file_name: string; file_size: number; received_at: Date }>(`
    SELECT id, kind, access_key, event_type, document_number, issued_at, original_file_name, file_size, received_at
    FROM collector_documents
    WHERE access_key = $1
       OR access_key IN (SELECT mdfe_access_key FROM collector_mdfe_nfe WHERE nfe_access_key = $1)
    ORDER BY received_at
  `, [nfeKey]);
  return result.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    accessKey: row.access_key,
    eventType: row.event_type,
    documentNumber: row.document_number,
    issuedAt: row.issued_at ? row.issued_at.toISOString() : null,
    originalFileName: row.original_file_name,
    fileSize: Number(row.file_size),
    receivedAt: row.received_at.toISOString()
  }));
}

// Conteudo de um documento e as NF-e a que ele pertence (o motor confere se o
// usuario ve alguma delas antes de entregar).
export async function readCollectorDocument(pool: pg.Pool, id: string): Promise<{ name: string; content: Buffer; nfeKeys: string[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = (await pool.query<{ kind: CollectorDocumentKind; access_key: string; original_file_name: string; storage_path: string }>(
    "SELECT kind, access_key, original_file_name, storage_path FROM collector_documents WHERE id = $1", [id]
  )).rows[0];
  if (!row) return null;
  const path = join(collectorDocumentsDir(), row.storage_path);
  if (!existsSync(path)) return null;
  const nfeKeys = row.kind.startsWith("NFE")
    ? [row.access_key]
    : (await pool.query<{ nfe_access_key: string }>("SELECT nfe_access_key FROM collector_mdfe_nfe WHERE mdfe_access_key = $1", [row.access_key])).rows.map((item) => item.nfe_access_key);
  const extension = extname(row.original_file_name) ? "" : extname(row.storage_path);
  return { name: `${row.original_file_name}${extension}`, content: readFileSync(path), nfeKeys };
}

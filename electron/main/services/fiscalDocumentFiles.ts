import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";

// Anexos da nota (Consulta de NF-e): comprovantes de pagamento, fechamentos,
// MDF-e e outros arquivos que o site nao relacionou sozinho. Ficam na pasta de
// documentos do app (no site, o volume do servidor), um diretorio por nota.

export const FISCAL_ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;
const allowedExtensions = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".xml", ".txt", ".doc", ".docx", ".xls", ".xlsx", ".zip"]);

const mimeByExtension: Record<string, string> = {
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".xml": "application/xml", ".txt": "text/plain", ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".zip": "application/zip"
};

export function safeFileName(value: string, fallback = "arquivo"): string {
  const name = basename(String(value ?? "").replace(/\\/g, "/")).replace(/[^\p{Letter}\p{Number} ._()-]+/gu, "-").replace(/\s+/g, " ").trim();
  return name || fallback;
}

export function storeFiscalDocumentAttachment(input: { sourcePath: string; baseDir: string; fiscalDocumentId: string; attachmentId: string }): {
  originalFileName: string; storedFilePath: string; fileHash: string; fileSize: number; mimeType: string;
} {
  if (!existsSync(input.sourcePath)) throw new Error("Arquivo nao encontrado.");
  const stats = statSync(input.sourcePath);
  if (!stats.isFile()) throw new Error("Selecao nao e um arquivo.");
  if (stats.size <= 0) throw new Error("Arquivo vazio nao pode ser anexado.");
  if (stats.size > FISCAL_ATTACHMENT_MAX_BYTES) throw new Error(`Arquivo ${basename(input.sourcePath)} acima do limite de 20 MB.`);
  const extension = extname(input.sourcePath).toLowerCase();
  if (!allowedExtensions.has(extension)) throw new Error(`Formato nao permitido (${basename(input.sourcePath)}). Use PDF, imagem, XML, Word, Excel ou ZIP.`);
  const targetDir = join(input.baseDir, input.fiscalDocumentId, input.attachmentId);
  mkdirSync(targetDir, { recursive: true });
  const originalFileName = safeFileName(basename(input.sourcePath), `arquivo${extension}`);
  const storedFilePath = join(targetDir, originalFileName);
  copyFileSync(input.sourcePath, storedFilePath);
  const content = readFileSync(storedFilePath);
  return {
    originalFileName,
    storedFilePath,
    fileHash: createHash("sha256").update(content).digest("hex"),
    fileSize: content.length,
    mimeType: mimeByExtension[extension] ?? "application/octet-stream"
  };
}

// ZIP simples (arquivos guardados sem compressao: PDF e imagem ja vem
// comprimidos), com nomes em UTF-8. Nomes repetidos ganham " (2)", " (3)"...
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZip(entries: Array<{ name: string; data: Buffer }>, now = new Date()): Buffer {
  const used = new Set<string>();
  const unique = (name: string): string => {
    let candidate = name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    for (let index = 2; used.has(candidate.toLowerCase()); index += 1) candidate = `${stem} (${index})${ext}`;
    used.add(candidate.toLowerCase());
    return candidate;
  };
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | (Math.floor(now.getSeconds() / 2) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(unique(entry.name), "utf8");
    const crc = crc32(entry.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(entry.data.length, 18); local.writeUInt32LE(entry.data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    locals.push(local, name, entry.data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(entry.data.length, 20); central.writeUInt32LE(entry.data.length, 24); central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30); central.writeUInt16LE(0, 32); central.writeUInt16LE(0, 34); central.writeUInt16LE(0, 36); central.writeUInt32LE(0, 38); central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + entry.data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function writeZipFile(target: string, entries: Array<{ name: string; data: Buffer }>): void {
  writeFileSync(target, buildZip(entries));
}

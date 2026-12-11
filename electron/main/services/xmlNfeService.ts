import { XMLParser, XMLValidator } from "fast-xml-parser";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, extname } from "node:path";
import type { XmlFileInspection, XmlType } from "../../../src/shared/types/domain.js";
import { normalizeDecimalText } from "../../../src/shared/utils/decimal.js";

const maxXmlBytes = 10 * 1024 * 1024;
const maxDepth = 80;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ["det", "dup", "vol", "NFref"].includes(name)
});

export interface ParsedXmlNfe {
  xmlType: XmlType;
  accessKey: string | null;
  extractedData: Record<string, unknown> | null;
  warnings: string[];
}

export function calculateFileHash(filePath: string): string {
  validateXmlPath(filePath);
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

export function validateXmlPath(filePath: string): void {
  if (!existsSync(filePath)) throw new Error("Arquivo XML nao encontrado.");
  const stats = statSync(filePath);
  if (!stats.isFile()) throw new Error("Caminho selecionado nao e arquivo.");
  if (stats.size === 0) throw new Error("Arquivo XML vazio.");
  if (stats.size > maxXmlBytes) throw new Error("XML maior que 10 MB.");
}

export function inspectXmlFile(filePath: string, token: string): XmlFileInspection {
  try {
    validateXmlPath(filePath);
    const content = readFileSync(filePath, "utf8");
    const hash = createHash("sha256").update(content).digest("hex");
    const parsed = parseXmlContent(content);
    return {
      token,
      originalFileName: basename(filePath),
      fileSize: statSync(filePath).size,
      fileHash: hash,
      xmlType: parsed.xmlType,
      accessKey: parsed.accessKey,
      status: parsed.warnings.length ? "WARNING" : "VALID",
      warnings: parsed.warnings,
      errorCode: null,
      errorMessage: null,
      extractedData: parsed.extractedData
    };
  } catch (error) {
    const size = existsSync(filePath) ? statSync(filePath).size : 0;
    return {
      token,
      originalFileName: basename(filePath),
      fileSize: size,
      fileHash: existsSync(filePath) && size > 0 && size <= maxXmlBytes ? createHash("sha256").update(readFileSync(filePath)).digest("hex") : "0".repeat(64),
      xmlType: "UNKNOWN",
      accessKey: null,
      status: "ERROR",
      warnings: [],
      errorCode: "XML_INVALID",
      errorMessage: error instanceof Error ? error.message : "Falha ao ler XML.",
      extractedData: null
    };
  }
}

export function parseXmlContent(content: string): ParsedXmlNfe {
  validateXmlContent(content);
  const validation = XMLValidator.validate(content, {
    allowBooleanAttributes: false
  });
  if (validation !== true) throw new Error(`XML malformado: ${validation.err.msg}`);
  const parsed = parser.parse(content) as Record<string, unknown>;
  if (objectDepth(parsed) > maxDepth) throw new Error("XML com estrutura profunda demais.");
  const root = firstKey(parsed);
  if (!root) throw new Error("XML sem elemento raiz.");
  if (root === "nfeProc") return parseNfeProc(asRecord(parsed[root]));
  if (root === "NFe") return parseNfe(asRecord(parsed[root]), null);
  if (root === "procEventoNFe") return parseProcEvento(asRecord(parsed[root]));
  if (root === "evento") return parseEvento(asRecord(parsed[root]), null);
  if (root === "retEnvEvento") return parseRetEnvEvento(asRecord(parsed[root]));
  return { xmlType: "UNKNOWN", accessKey: null, extractedData: { root }, warnings: ["XML_NFE_DESCONHECIDO"] };
}

function validateXmlContent(content: string): void {
  if (!content.trim()) throw new Error("Arquivo XML vazio.");
  if (Buffer.byteLength(content, "utf8") > maxXmlBytes) throw new Error("XML maior que 10 MB.");
  if (/<!DOCTYPE/i.test(content)) throw new Error("DTD/DOCTYPE nao permitido.");
  if (/<!ENTITY/i.test(content)) throw new Error("Entidades XML nao permitidas.");
  if (/SYSTEM\s+["']/i.test(content) || /PUBLIC\s+["']/i.test(content)) throw new Error("Entidade externa nao permitida.");
}

function parseNfeProc(data: Record<string, unknown>): ParsedXmlNfe {
  const prot = asRecord(data.protNFe);
  return parseNfe(asRecord(data.NFe), prot);
}

// Nota de estorno ("ESTORNO DE NF-E NAO CANCELADA NO PRAZO LEGAL"): a empresa emite uma nota
// que anula outra que ja nao podia ser cancelada. Autorizada e com uma unica nota referenciada,
// ela vale como o cancelamento da referenciada: vira um evento de cancelamento da chave
// referenciada (status 135, protocolo da propria nota de estorno), e todo o fluxo que ja
// existe para cancelamento (busca, importacao, nota importada depois) cancela a original.
function parseNfe(nfe: Record<string, unknown>, prot: Record<string, unknown> | null): ParsedXmlNfe {
  const parsed = parseNfeDocument(nfe, prot);
  const reversal = reversalOfNfe(parsed, prot);
  return reversal ?? parsed;
}

export function isReversalNature(nature: unknown): boolean {
  return /\bESTORNO\b/.test(String(nature ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase());
}

function reversalOfNfe(parsed: ParsedXmlNfe, prot: Record<string, unknown> | null): ParsedXmlNfe | null {
  const data = parsed.extractedData as Record<string, unknown>;
  const keys = Array.isArray(data.referencedAccessKeys) ? (data.referencedAccessKeys as string[]) : [];
  const protInf = prot ? asRecord(prot.infProt) : {};
  const authorized = ["100", "150"].includes(text(protInf.cStat)) && Boolean(text(protInf.nProt));
  if (!isReversalNature(data.nature) || keys.length !== 1 || !authorized || !parsed.accessKey) return null;
  const referencedKey = keys[0];
  if (referencedKey === parsed.accessKey || !isValidAccessKey(referencedKey)) return null;
  const number = String(data.number ?? "");
  return {
    xmlType: "EVENT_CANCELLATION",
    accessKey: referencedKey,
    warnings: parsed.warnings,
    extractedData: {
      accessKey: referencedKey,
      eventType: "EVENT_CANCELLATION",
      sequenceNumber: "1",
      eventDate: data.issuedAt ?? null,
      protocolNumber: text(protInf.nProt),
      statusCode: "135",
      statusMessage: `Estornada pela NF-e ${number} (chave ${parsed.accessKey}): ${String(data.nature ?? "")}`,
      correctionText: null,
      rawEventCode: "ESTORNO",
      reversalAccessKey: parsed.accessKey,
      reversalNumber: number,
      reversalNature: data.nature ?? null
    }
  };
}

function parseNfeDocument(nfe: Record<string, unknown>, prot: Record<string, unknown> | null): ParsedXmlNfe {
  const inf = asRecord(nfe.infNFe);
  const ide = asRecord(inf.ide);
  const emit = asRecord(inf.emit);
  const dest = asRecord(inf.dest);
  const total = asRecord(asRecord(inf.total).ICMSTot);
  const transp = asRecord(inf.transp);
  const infAdic = asRecord(inf.infAdic);
  const protInf = prot ? asRecord(prot.infProt) : {};
  const idKey = accessKeyFromId(String(inf["@_Id"] ?? ""));
  const protocolKey = digits(String(protInf.chNFe ?? ""));
  const warnings: string[] = [];
  if (idKey && !isValidAccessKey(idKey)) throw new Error("Digito verificador da chave de acesso invalido.");
  if (protocolKey && idKey && protocolKey !== idKey) throw new Error("Chave da NF-e diverge da chave do protocolo.");
  const referencedAccessKeys = arrayOf(ide.NFref)
    .map((reference) => digits(text(reference.refNFe)))
    .filter((key) => /^\d{44}$/.test(key));
  const items = arrayOf(inf.det).map((det) => {
    const prod = asRecord(det.prod);
    return {
      itemNumber: String(det["@_nItem"] ?? ""),
      productCode: text(prod.cProd),
      ean: text(prod.cEAN),
      description: text(prod.xProd),
      ncm: text(prod.NCM),
      cfop: text(prod.CFOP),
      cest: text(prod.CEST),
      commercialUnit: text(prod.uCom),
      commercialQuantity: decimal(prod.qCom),
      commercialUnitValue: decimal(prod.vUnCom),
      totalAmountCents: money(prod.vProd),
      taxableUnit: text(prod.uTrib),
      taxableQuantity: decimal(prod.qTrib),
      taxableUnitValue: decimal(prod.vUnTrib),
      discountCents: money(prod.vDesc),
      freightCents: money(prod.vFrete),
      insuranceCents: money(prod.vSeg),
      otherExpensesCents: money(prod.vOutro),
      additionalInfo: text(det.infAdProd),
      purchaseOrder: text(prod.xPed)
    };
  });
  if (!idKey) warnings.push("CHAVE_AUSENTE");
  return {
    xmlType: prot ? "NFE_PROC" : "NFE",
    accessKey: idKey,
    warnings,
    extractedData: {
      version: text(inf["@_versao"]),
      accessKey: idKey,
      model: text(ide.mod),
      series: text(ide.serie),
      number: text(ide.nNF),
      nature: text(ide.natOp),
      operationTypeCode: text(ide.tpNF),
      finality: text(ide.finNFe),
      environment: text(ide.tpAmb),
      issuedAt: dateOnly(text(ide.dhEmi) || text(ide.dEmi)),
      exitedAt: dateOnly(text(ide.dhSaiEnt) || text(ide.dSaiEnt)),
      occurrenceCityCode: text(ide.cMunFG),
      emissionType: text(ide.tpEmis),
      referencedAccessKeys,
      contractNumber: extractContractNumber([text(infAdic.infCpl), ...items.map((item) => item.additionalInfo)]),
      lotReference: extractLotReference([text(infAdic.infCpl), ...items.map((item) => item.additionalInfo)]),
      issuer: partySnapshot(emit),
      recipient: partySnapshot(dest),
      items,
      totals: {
        productsAmountCents: money(total.vProd),
        invoiceAmountCents: money(total.vNF),
        discountCents: money(total.vDesc),
        freightCents: money(total.vFrete),
        insuranceCents: money(total.vSeg),
        otherExpensesCents: money(total.vOutro),
        taxAmountCents: money(total.vTotTrib)
      },
      transport: transportSnapshot(transp),
      additionalInfo: {
        complementary: text(infAdic.infCpl),
        fiscal: text(infAdic.infAdFisco)
      },
      protocol: {
        number: text(protInf.nProt),
        receivedAt: dateOnly(text(protInf.dhRecbto)),
        statusCode: text(protInf.cStat),
        statusMessage: text(protInf.xMotivo)
      }
    }
  };
}

// Apenas referencias explicitamente identificadas como contrato; pedidos de compra
// e numeros soltos nao sao contratos. Multiplas referencias exigem revisao.
export function extractContractNumber(values: string[]): string | null {
  // "CONTRATO 123", "CONTRATO Nº 123", "CONTRATO DE COMPRA SM-104464" (Diamante).
  const labeled = values.flatMap((value) => Array.from(value.matchAll(/\bCONTRATO\b(?:\s+DE\s+(?:COMPRA|VENDA)\b)?\s*(?:(?:NUMERO\b|NÚMERO\b|N[º°.]|N\b)\s*)?[:#-]?\s*([A-Z]{1,4}-\s?\d+(?:[-/][A-Z0-9]+)*|[A-Z0-9]+(?:[-/][A-Z0-9]+)*)/gi), (match) => match[1])).filter((value) => /\d/.test(value));
  // Sem a palavra contrato, o codigo do contrato vem logo antes do lote:
  // "SM-104020, LOTE: SM-24866" / "MCU-104246 LOTE: ..." / "SM-104303 - LOTE ...".
  const beforeLot = labeled.length ? [] : values.flatMap((value) => Array.from(value.matchAll(/(?:^|[\s.,;])([A-Z]{1,4}-\s?\d{4,7})\s*[,;-]?\s*LOTES?\b/gi), (match) => match[1]));
  const unique = Array.from(new Set([...labeled, ...beforeLot].map((value) => value.toUpperCase().replace(/\s+/g, ""))));
  return unique.length === 1 ? unique[0] : null;
}

const LOT_CODE = String.raw`(?:[A-Z]{1,4}-?\s?)?\d{3,8}(?:-[A-Z0-9]{1,2}\b)?`;

// Lote(s) escritos na nota: "LOTE SM-025935", "LOTE: SM-25923", "LOTES SM-1 / SM-2",
// "LOTE MCU-026066-C", "LOTE 12345". Devolve o texto para as observacoes da cobranca
// ("LOTE SM-025935" / "LOTES SM-1 / SM-2") ou null se nao houver lote.
export function extractLotReference(values: string[]): string | null {
  const pattern = new RegExp(`\\bLOTES?\\b\\s*(?:N[º°.]?\\s*)?:?\\s*(${LOT_CODE}(?:\\s*(?:\\/{1,2}|,|\\bE\\b)\\s*${LOT_CODE})*)`, "gi");
  const lots: string[] = [];
  for (const value of values) {
    for (const match of value.matchAll(pattern)) {
      for (const code of match[1].split(/\s*(?:\/{1,2}|,|\bE\b)\s*/i)) {
        const normalized = code.toUpperCase().replace(/\s+/g, "");
        if (/\d/.test(normalized) && !lots.includes(normalized)) lots.push(normalized);
      }
    }
  }
  if (!lots.length) return null;
  return `${lots.length > 1 ? "LOTES" : "LOTE"} ${lots.join(" / ")}`;
}

function parseProcEvento(data: Record<string, unknown>): ParsedXmlNfe {
  return parseEvento(asRecord(data.evento), asRecord(data.retEvento));
}

function parseRetEnvEvento(data: Record<string, unknown>): ParsedXmlNfe {
  const returnedEvent = asRecord(data.retEvento);
  const ret = asRecord(returnedEvent.infEvento);
  const typeCode = text(ret.tpEvento);
  const eventType = typeCode === "110111" ? "EVENT_CANCELLATION" : typeCode === "110110" ? "EVENT_CORRECTION_LETTER" : "EVENT_OTHER";
  const accessKey = digits(text(ret.chNFe));
  if (accessKey && !isValidAccessKey(accessKey)) throw new Error("Digito verificador da chave de evento invalido.");
  return {
    xmlType: eventType,
    accessKey: accessKey || null,
    warnings: [],
    extractedData: {
      accessKey,
      eventType,
      sequenceNumber: text(ret.nSeqEvento) || "1",
      eventDate: dateOnly(text(ret.dhRegEvento)),
      protocolNumber: text(ret.nProt),
      statusCode: text(ret.cStat),
      statusMessage: text(ret.xMotivo),
      correctionText: null,
      rawEventCode: typeCode
    }
  };
}

function parseEvento(evento: Record<string, unknown>, retEvento: Record<string, unknown> | null): ParsedXmlNfe {
  const infEvento = asRecord(evento.infEvento);
  const ret = retEvento ? asRecord(retEvento.infEvento) : {};
  const typeCode = text(infEvento.tpEvento);
  const eventType = typeCode === "110111" ? "EVENT_CANCELLATION" : typeCode === "110110" ? "EVENT_CORRECTION_LETTER" : "EVENT_OTHER";
  const accessKey = digits(text(infEvento.chNFe));
  if (accessKey && !isValidAccessKey(accessKey)) throw new Error("Digito verificador da chave de evento invalido.");
  const detEvento = asRecord(infEvento.detEvento);
  return {
    xmlType: eventType,
    accessKey: accessKey || null,
    warnings: [],
    extractedData: {
      accessKey,
      eventType,
      sequenceNumber: text(infEvento.nSeqEvento) || "1",
      eventDate: dateOnly(text(infEvento.dhEvento)),
      protocolNumber: text(ret.nProt),
      statusCode: text(ret.cStat),
      statusMessage: text(ret.xMotivo),
      correctionText: text(detEvento.xCorrecao) || text(detEvento.xJust),
      rawEventCode: typeCode
    }
  };
}

export function isValidAccessKey(value: string): boolean {
  const key = digits(value);
  if (!/^\d{44}$/.test(key)) return false;
  const body = key.slice(0, 43);
  const expected = Number(key[43]);
  let weight = 2;
  let sum = 0;
  for (let index = body.length - 1; index >= 0; index -= 1) {
    sum += Number(body[index]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const mod = sum % 11;
  const digit = mod === 0 || mod === 1 ? 0 : 11 - mod;
  return digit === expected;
}

export function accessKeyFromId(value: string): string | null {
  const clean = value.replace(/^NFe/i, "");
  const key = digits(clean);
  return /^\d{44}$/.test(key) ? key : null;
}

function partySnapshot(data: Record<string, unknown>): Record<string, string | null> {
  const address = asRecord(data.enderEmit ?? data.enderDest);
  return {
    legalName: text(data.xNome) || null,
    tradeName: text(data.xFant) || null,
    cnpjCpf: digits(text(data.CNPJ) || text(data.CPF)) || null,
    stateRegistration: text(data.IE) || null,
    street: text(address.xLgr) || null,
    number: text(address.nro) || null,
    complement: text(address.xCpl) || null,
    district: text(address.xBairro) || null,
    city: text(address.xMun) || null,
    cityCode: text(address.cMun) || null,
    state: text(address.UF) || null,
    cep: digits(text(address.CEP)) || null,
    phone: digits(text(address.fone)) || null,
    email: text(data.email) || null
  };
}

function transportSnapshot(data: Record<string, unknown>): Record<string, unknown> {
  const carrier = asRecord(data.transporta);
  const vehicle = asRecord(data.veicTransp);
  const volume = arrayOf(data.vol)[0] ?? {};
  return {
    carrierName: text(carrier.xNome),
    carrierCnpjCpf: digits(text(carrier.CNPJ) || text(carrier.CPF)),
    plate: text(vehicle.placa),
    plateState: text(vehicle.UF),
    volumeQuantity: decimal(volume.qVol),
    species: text(volume.esp),
    brand: text(volume.marca),
    grossWeight: decimal(volume.pesoB),
    netWeight: decimal(volume.pesoL)
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function arrayOf(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.map(asRecord);
  return Object.keys(asRecord(value)).length ? [asRecord(value)] : [];
}

function firstKey(value: Record<string, unknown>): string | null {
  return Object.keys(value).find((key) => key !== "?xml") ?? null;
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function decimal(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  return normalizeDecimalText(roundDecimalString(raw.replace(",", "."), 6));
}

// Campos da NF-e como vUnCom/vUnTrib permitem ate 10 casas decimais por
// especificacao da SEFAZ (frequentemente preenchidas com zeros ate o limite),
// mas o app guarda no maximo 6 casas. Arredonda em vez de rejeitar a nota.
function roundDecimalString(value: string, maxDecimals: number): string {
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length <= maxDecimals) return value;
  const keep = fraction.slice(0, maxDecimals);
  const roundUp = Number(fraction[maxDecimals] ?? "0") >= 5;
  const scale = 10n ** BigInt(maxDecimals);
  let scaled = BigInt(whole || "0") * scale + BigInt(keep || "0");
  if (roundUp) scaled += 1n;
  const roundedWhole = scaled / scale;
  const roundedFraction = (scaled % scale).toString().padStart(maxDecimals, "0");
  return `${roundedWhole}.${roundedFraction}`;
}

function money(value: unknown): number {
  const dec = decimal(value);
  if (!dec) return 0;
  const [whole, fraction = ""] = dec.split(".");
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2)));
}

function dateOnly(value: string): string | null {
  if (!value) return null;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function objectDepth(value: unknown, depth = 0): number {
  if (!value || typeof value !== "object") return depth;
  if (depth > maxDepth) return depth;
  const children = Array.isArray(value) ? value : Object.values(value);
  return children.reduce((max, child) => Math.max(max, objectDepth(child, depth + 1)), depth);
}

export function safeXmlTargetName(inspection: XmlFileInspection): string {
  const suffix = inspection.xmlType.startsWith("EVENT_") ? `-${inspection.xmlType.toLowerCase().replace("event_", "event-")}` : "";
  const base = inspection.accessKey ?? inspection.fileHash.slice(0, 16);
  return `${base}${suffix}${extname(inspection.originalFileName).toLowerCase() || ".xml"}`;
}

// Documentos da nota que o coletor envia para a Consulta de NF-e (alem dos XML
// que viram lancamento): o PDF da NF-e (DANFE) e os PDFs dos eventos dela
// (cancelamento, carta de correcao) e o MDF-e emitido -- XML, PDF e eventos
// (cancelamento, encerramento). Nada disso entra na fila de importacao.
//
// Nomes que a Vulpe grava:
//   NFe\...\PDF\<chave NF-e>-nfe.pdf
//   NFe\...\PDF\<tpEvento><chave NF-e><seq>-procEventoNFe.pdf
//   MDFe\...\Emitido\AAAAMM\MDFe\<chave MDF-e>-mdfe.xml (traz as chaves das NF-e)
//   MDFe\...\PDF\<chave MDF-e>-mdfe.pdf
//   MDFe\...\Evento\AAAAMM\Evento\<Cancelamento|Encerramento>\<tpEvento><chave MDF-e><seq>-procEventoMDFe.xml
//   MDFe\...\PDF\<tpEvento><chave MDF-e><seq>-procEventoMDFe.pdf
const { existsSync, readdirSync } = require("node:fs");
const { basename, dirname, join } = require("node:path");
const { XMLParser } = require("fast-xml-parser");

const parser = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false, trimValues: true,
  isArray: (name) => ["infMunDescarga", "infNFe", "infCTe"].includes(name)
});

const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

function text(value) { return value == null || typeof value === "object" ? "" : String(value).trim(); }
function record(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function list(value) { return Array.isArray(value) ? value.map(record) : value ? [record(value)] : []; }

// Modelo do documento fica nas posicoes 21-22 da chave: 55 = NF-e, 58 = MDF-e.
function keyModel(key) { return String(key).slice(20, 22); }

function classifyDocumentFile(name) {
  let match = name.match(/^(\d{44})-nfe\.pdf$/i);
  if (match && keyModel(match[1]) === "55") return { kind: "NFE_PDF", accessKey: match[1], eventType: null };
  match = name.match(/^(\d{6})(\d{44})(\d{2})-procEventoNFe\.pdf$/i);
  if (match && keyModel(match[2]) === "55") return { kind: "NFE_EVENT_PDF", accessKey: match[2], eventType: match[1] };
  match = name.match(/^(\d{44})-mdfe\.xml$/i);
  if (match && keyModel(match[1]) === "58") return { kind: "MDFE_XML", accessKey: match[1], eventType: null };
  match = name.match(/^(\d{44})-mdfe\.pdf$/i);
  if (match && keyModel(match[1]) === "58") return { kind: "MDFE_PDF", accessKey: match[1], eventType: null };
  match = name.match(/^(\d{6})(\d{44})(\d{2})-procEventoMDFe\.(xml|pdf)$/i);
  if (match && keyModel(match[2]) === "58") return { kind: match[4].toLowerCase() === "xml" ? "MDFE_EVENT_XML" : "MDFE_EVENT_PDF", accessKey: match[2], eventType: match[1] };
  return null;
}

// MDF-e autorizado (mdfeProc com protocolo 100): numero, emissao e as NF-e que leva.
function inspectMdfeXml(content) {
  const parsed = parser.parse(content);
  const proc = record(parsed.mdfeProc);
  const info = record(record(proc.MDFe).infMDFe);
  const protocol = record(record(proc.protMDFe).infProt);
  const accessKey = text(info["@_Id"]).replace(/\D/g, "").slice(-44);
  if (!/^\d{44}$/.test(accessKey) || text(protocol.cStat) !== "100") return null;
  const ide = record(info.ide);
  const nfeKeys = [];
  for (const unload of list(record(info.infDoc).infMunDescarga)) {
    for (const nfe of list(unload.infNFe)) {
      const key = text(nfe.chNFe).replace(/\D/g, "");
      if (/^\d{44}$/.test(key) && !nfeKeys.includes(key)) nfeKeys.push(key);
    }
  }
  return { accessKey, documentNumber: text(ide.nMDF) || null, issuedAt: text(ide.dhEmi) || null, nfeKeys };
}

// Evento do MDF-e homologado (135/136): cancelamento (110111), encerramento (110112)...
function inspectMdfeEventXml(content) {
  const parsed = parser.parse(content);
  const proc = record(parsed.procEventoMDFe);
  const event = record(record(proc.retEventoMDFe).infEvento);
  const sent = record(record(proc.eventoMDFe).infEvento);
  const accessKey = (text(event.chMDFe) || text(sent.chMDFe)).replace(/\D/g, "");
  if (!/^\d{44}$/.test(accessKey) || !["135", "136"].includes(text(event.cStat))) return null;
  return { accessKey, eventType: text(event.tpEvento) || text(sent.tpEvento) || null, issuedAt: text(event.dhRegEvento) || null };
}

// Pasta do MDF-e: a configurada (mdfeRoots) ou a "irma" da pasta de NF-e
// (C:\Vulpe\NFe -> C:\Vulpe\MDFe; "VILLA_COFFEE_MG nfe" -> "VILLA_COFFEE_MG mdfe").
function mdfeRootsFor(xmlRoots, configured) {
  const roots = (Array.isArray(configured) ? configured : []).map((root) => String(root || "").trim()).filter(Boolean);
  for (const root of xmlRoots) {
    const name = basename(root);
    if (/nfe$/i.test(name)) roots.push(join(dirname(root), name.replace(/(n)(fe)$/i, (_match, n, fe) => `${n === "N" ? "MD" : "md"}${fe}`)));
  }
  return [...new Set(roots)].filter((root) => existsSync(root));
}

function listDocumentCandidates(roots) {
  const files = [];
  for (const root of roots) {
    const pending = [root];
    while (pending.length) {
      const current = pending.pop();
      let entries;
      try { entries = readdirSync(current, { withFileTypes: true }); }
      catch { continue; }
      for (const entry of entries) {
        const fullPath = join(current, entry.name);
        if (entry.isDirectory()) pending.push(fullPath);
        else {
          const info = classifyDocumentFile(entry.name);
          if (info) files.push({ path: fullPath, ...info });
        }
      }
    }
  }
  const seen = new Set();
  return files.filter((file) => (seen.has(file.path) ? false : (seen.add(file.path), true)));
}

module.exports = { DOCUMENT_MAX_BYTES, classifyDocumentFile, inspectMdfeXml, inspectMdfeEventXml, mdfeRootsFor, listDocumentCandidates };

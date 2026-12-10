import { XMLParser } from "fast-xml-parser";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";

// DANFE (retrato, A4) refeito a partir do XML da NF-e, no leiaute padrao do
// Manual de Orientacao do Contribuinte -- o mesmo modelo que o Vulpe e os
// outros emissores imprimem. Serve para notas de terceiros (Prime, Rodrigues...)
// que chegam so com o XML. O rodape diz que foi gerado a partir do XML.

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (name) => ["det", "dup", "vol", "NFref"].includes(name)
});

type Node = Record<string, unknown>;
const obj = (value: unknown): Node => (value && typeof value === "object" && !Array.isArray(value) ? value as Node : {});
const arr = (value: unknown): Node[] => (Array.isArray(value) ? value.map(obj) : value ? [obj(value)] : []);
const txt = (value: unknown): string => (value === undefined || value === null || typeof value === "object" ? "" : String(value).trim());

// ---------- Code 128 (conjunto C, so digitos: a chave de acesso) ----------
export const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112"
];

/** Larguras (barra, espaco, barra...) em modulos para um numero de digitos pares, Code 128 C. */
export function code128cModules(digits: string): number[] {
  if (!/^(\d\d)+$/.test(digits)) throw new Error("Code 128 C precisa de uma quantidade par de digitos.");
  const values = [105];
  for (let index = 0; index < digits.length; index += 2) values.push(Number(digits.slice(index, index + 2)));
  const checksum = values.reduce((sum, value, index) => sum + value * (index === 0 ? 1 : index), 0) % 103;
  values.push(checksum, 106);
  return values.flatMap((value) => CODE128_PATTERNS[value].split("").map(Number));
}

// ---------- formatacao ----------
const decimal = (value: unknown, min = 2, max = 2): string => {
  const number = Number(txt(value) || 0);
  return Number.isFinite(number) ? number.toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max }) : txt(value);
};
const formatDoc = (value: string): string => {
  const d = value.replace(/\D/g, "");
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return value;
};
const formatCep = (value: string): string => { const d = value.replace(/\D/g, ""); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : value; };
const formatDate = (value: string): string => { const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const formatTime = (value: string): string => { const m = value.match(/T(\d{2}:\d{2}:\d{2})/); return m ? m[1] : ""; };
const formatNumber = (value: string): string => { const d = value.replace(/\D/g, "").padStart(9, "0"); return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}`; };
const formatKey = (value: string): string => value.replace(/(\d{4})(?=\d)/g, "$1 ");
const MOD_FRETE: Record<string, string> = {
  "0": "0-Por conta do Emit", "1": "1-Por conta do Dest", "2": "2-Por conta de Terceiros", "3": "3-Próprio por conta do Rem", "4": "4-Próprio por conta do Dest", "9": "9-Sem Frete"
};

// Helvetica padrao do PDF so tem WinAnsi: troca o que nao couber.
function clean(value: string): string {
  return value.normalize("NFC").replace(/[‘’]/g, "'").replace(/[“”]/g, "\"").replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e -ÿ]/g, (char) => char.normalize("NFD").replace(/[^\x20-\x7e]/g, "") || " ");
}

export interface DanfeInput {
  xml: string | Buffer;
  canceled?: boolean;
  generatedBy?: string;
}

export function parseNfeXml(xml: string | Buffer): { inf: Node; prot: Node; accessKey: string } {
  const parsed = obj(parser.parse(typeof xml === "string" ? xml : xml.toString("utf8")));
  const proc = obj(parsed.nfeProc);
  const nfe = obj(proc.NFe ?? parsed.NFe);
  const inf = obj(nfe.infNFe);
  if (!Object.keys(inf).length) throw new Error("O arquivo nao e o XML de uma NF-e.");
  const prot = obj(obj(proc.protNFe).infProt);
  const accessKey = (txt(inf["@_Id"]).replace(/\D/g, "") || txt(prot.chNFe)).slice(-44);
  return { inf, prot, accessKey };
}

export async function buildDanfePdf(input: DanfeInput): Promise<Uint8Array> {
  const { inf, prot, accessKey } = parseNfeXml(input.xml);
  const ide = obj(inf.ide);
  const emit = obj(inf.emit);
  const enderEmit = obj(emit.enderEmit);
  const dest = obj(inf.dest);
  const enderDest = obj(dest.enderDest);
  const tot = obj(obj(inf.total).ICMSTot);
  const transp = obj(inf.transp);
  const transporta = obj(transp.transporta);
  const veic = obj(transp.veicTransp);
  const vols = arr(transp.vol);
  const items = arr(inf.det);
  const infAdic = obj(inf.infAdic);
  const dups = arr(obj(inf.cobr).dup);

  const doc = await PDFDocument.create();
  const nfNumber = formatNumber(txt(ide.nNF));
  const serie = txt(ide.serie).padStart(3, "0");
  doc.setTitle(`DANFE NF-e ${nfNumber}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0, 0, 0);
  const gray = rgb(0.35, 0.35, 0.35);
  const W = 595.28; const H = 841.89; const M = 20; const CW = W - 2 * M;
  const pages: PDFPage[] = [];
  const folhaSpots: Array<{ page: PDFPage; x: number; y: number; w: number }> = [];

  const fit = (value: string, f: PDFFont, size: number, max: number): string => {
    let out = clean(value);
    if (f.widthOfTextAtSize(out, size) <= max) return out;
    while (out.length > 1 && f.widthOfTextAtSize(`${out}...`, size) > max) out = out.slice(0, -1);
    return `${out}...`;
  };
  const wrap = (value: string, f: PDFFont, size: number, max: number): string[] => {
    const lines: string[] = [];
    for (const paragraph of clean(value).split(/\r?\n|;(?=\s)/)) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(candidate, size) <= max) { line = candidate; continue; }
        if (line) lines.push(line);
        line = f.widthOfTextAtSize(word, size) <= max ? word : fit(word, f, size, max);
      }
      if (line) lines.push(line);
    }
    return lines;
  };

  let page!: PDFPage;
  const newPage = (): PDFPage => { page = doc.addPage([W, H]); pages.push(page); return page; };
  // y medido de cima para baixo.
  const rect = (x: number, y: number, w: number, h: number) => page.drawRectangle({ x, y: H - y - h, width: w, height: h, borderColor: black, borderWidth: 0.5 });
  const text = (value: string, x: number, y: number, size: number, f: PDFFont = font, color = black) => page.drawText(clean(value), { x, y: H - y - size, size, font: f, color });
  const centered = (value: string, x: number, y: number, w: number, size: number, f: PDFFont = font) => {
    const v = fit(value, f, size, w - 4);
    text(v, x + (w - f.widthOfTextAtSize(v, size)) / 2, y, size, f);
  };
  const field = (x: number, y: number, w: number, h: number, label: string, value: string, opts: { align?: "left" | "right" | "center"; size?: number; bold?: boolean } = {}) => {
    rect(x, y, w, h);
    text(fit(label, font, 5.5, w - 3), x + 2, y + 1.5, 5.5, font, gray);
    const size = opts.size ?? 8;
    const f = opts.bold ? bold : font;
    const v = fit(value, f, size, w - 4);
    const width = f.widthOfTextAtSize(v, size);
    const vx = opts.align === "right" ? x + w - width - 2 : opts.align === "center" ? x + (w - width) / 2 : x + 2;
    text(v, vx, y + h - size - 2, size, f);
  };
  const section = (title: string, y: number) => { text(title, M, y, 6.5, bold); return y + 8; };

  // ---------- pagina 1 ----------
  newPage();
  let y = M;
  // Canhoto
  const destName = txt(dest.xNome);
  const emitName = txt(emit.xNome);
  rect(M, y, CW - 110, 26);
  const canhoto = `RECEBEMOS DE ${emitName} OS PRODUTOS E/OU SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO. EMISSÃO: ${formatDate(txt(ide.dhEmi) || txt(ide.dEmi))} VALOR TOTAL: R$ ${decimal(tot.vNF)} DESTINATÁRIO: ${destName} - ${txt(enderDest.xLgr)}, ${txt(enderDest.nro)} ${txt(enderDest.xBairro)} ${txt(enderDest.xMun)}-${txt(enderDest.UF)}`;
  wrap(canhoto, font, 5.5, CW - 114).slice(0, 4).forEach((line, index) => text(line, M + 2, y + 2 + index * 6, 5.5));
  field(M, y + 26, 110, 22, "DATA DE RECEBIMENTO", "");
  field(M + 110, y + 26, CW - 220, 22, "IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", "");
  rect(M + CW - 110, y, 110, 48);
  centered("NF-e", M + CW - 110, y + 6, 110, 12, bold);
  centered(`Nº ${nfNumber}`, M + CW - 110, y + 22, 110, 9, bold);
  centered(`Série ${serie}`, M + CW - 110, y + 34, 110, 9, bold);
  y += 52;
  for (let x = M; x < M + CW; x += 6) page.drawLine({ start: { x, y: H - y }, end: { x: Math.min(x + 3, M + CW), y: H - y }, thickness: 0.5, color: gray });
  y += 5;

  // Emitente | DANFE | chave
  const hHead = 100;
  const wEmit = 230; const wDanfe = 105; const wKey = CW - wEmit - wDanfe;
  rect(M, y, wEmit, hHead);
  text("IDENTIFICAÇÃO DO EMITENTE", M + 2, y + 1.5, 5.5, font, gray);
  const emitLines = wrap(emitName, bold, 9, wEmit - 10).slice(0, 3);
  let ey = y + 18;
  for (const line of emitLines) { centered(line, M, ey, wEmit, 9, bold); ey += 11; }
  ey += 3;
  const emitAddress = [
    `${txt(enderEmit.xLgr)}, ${txt(enderEmit.nro)}${txt(enderEmit.xCpl) ? ` ${txt(enderEmit.xCpl)}` : ""}`,
    `${txt(enderEmit.xBairro)} - ${formatCep(txt(enderEmit.CEP))}`,
    `${txt(enderEmit.xMun)} - ${txt(enderEmit.UF)}${txt(enderEmit.fone) ? ` Fone/Fax: ${txt(enderEmit.fone)}` : ""}`
  ];
  for (const line of emitAddress) { centered(line, M, ey, wEmit, 7); ey += 9; }

  const dx = M + wEmit;
  rect(dx, y, wDanfe, hHead);
  centered("DANFE", dx, y + 6, wDanfe, 14, bold);
  centered("Documento Auxiliar da", dx, y + 23, wDanfe, 7);
  centered("Nota Fiscal Eletrônica", dx, y + 31, wDanfe, 7);
  text("0 - ENTRADA", dx + 8, y + 44, 7);
  text("1 - SAÍDA", dx + 8, y + 53, 7);
  rect(dx + wDanfe - 26, y + 44, 16, 16);
  centered(txt(ide.tpNF), dx + wDanfe - 26, y + 47, 16, 10, bold);
  centered(`Nº ${nfNumber}`, dx, y + 66, wDanfe, 9, bold);
  centered(`Série ${serie}`, dx, y + 77, wDanfe, 8, bold);
  folhaSpots.push({ page, x: dx, y: y + 88, w: wDanfe });

  const kx = dx + wDanfe;
  rect(kx, y, wKey, 46);
  if (/^\d{44}$/.test(accessKey)) {
    const modules = code128cModules(accessKey);
    const total = modules.reduce((sum, value) => sum + value, 0);
    const barWidth = wKey - 16;
    const unit = barWidth / total;
    let bx = kx + 8;
    modules.forEach((width, index) => {
      if (index % 2 === 0) page.drawRectangle({ x: bx, y: H - y - 41, width: width * unit, height: 36, color: black });
      bx += width * unit;
    });
  }
  field(kx, y + 46, wKey, 20, "CHAVE DE ACESSO", formatKey(accessKey), { align: "center", bold: true, size: 7.5 });
  rect(kx, y + 66, wKey, hHead - 66);
  centered("Consulta de autenticidade no portal nacional da NF-e", kx, y + 72, wKey, 7);
  centered("www.nfe.fazenda.gov.br/portal ou no site da Sefaz Autorizadora", kx, y + 82, wKey, 7);
  y += hHead;

  const protocol = txt(prot.nProt) ? `${txt(prot.nProt)} - ${formatDate(txt(prot.dhRecbto))} ${formatTime(txt(prot.dhRecbto))}` : "";
  field(M, y, wEmit + wDanfe, 20, "NATUREZA DA OPERAÇÃO", txt(ide.natOp), { bold: true });
  field(kx, y, wKey, 20, "PROTOCOLO DE AUTORIZAÇÃO DE USO", protocol, { align: "center", bold: true });
  y += 20;
  const third = CW / 3;
  field(M, y, third, 20, "INSCRIÇÃO ESTADUAL", txt(emit.IE), { bold: true });
  field(M + third, y, third, 20, "INSCRIÇÃO ESTADUAL DO SUBST. TRIBUT.", txt(emit.IEST));
  field(M + 2 * third, y, third, 20, "CNPJ / CPF", formatDoc(txt(emit.CNPJ) || txt(emit.CPF)), { bold: true });
  y += 23;

  // Destinatario
  y = section("DESTINATÁRIO / REMETENTE", y);
  const dhEmi = txt(ide.dhEmi) || txt(ide.dEmi);
  const dhSai = txt(ide.dhSaiEnt) || txt(ide.dSaiEnt);
  field(M, y, 335, 20, "NOME / RAZÃO SOCIAL", destName, { bold: true });
  field(M + 335, y, 120, 20, "CNPJ / CPF", formatDoc(txt(dest.CNPJ) || txt(dest.CPF) || txt(dest.idEstrangeiro)), { bold: true, align: "center" });
  field(M + 455, y, CW - 455, 20, "DATA DA EMISSÃO", formatDate(dhEmi), { bold: true, align: "center" });
  y += 20;
  field(M, y, 255, 20, "ENDEREÇO", `${txt(enderDest.xLgr)}, ${txt(enderDest.nro)}${txt(enderDest.xCpl) ? ` ${txt(enderDest.xCpl)}` : ""}`);
  field(M + 255, y, 130, 20, "BAIRRO / DISTRITO", txt(enderDest.xBairro));
  field(M + 385, y, 70, 20, "CEP", formatCep(txt(enderDest.CEP)), { align: "center" });
  field(M + 455, y, CW - 455, 20, "DATA DA SAÍDA/ENTRADA", formatDate(dhSai), { align: "center" });
  y += 20;
  field(M, y, 200, 20, "MUNICÍPIO", txt(enderDest.xMun));
  field(M + 200, y, 30, 20, "UF", txt(enderDest.UF), { align: "center" });
  field(M + 230, y, 100, 20, "FONE / FAX", txt(enderDest.fone));
  field(M + 330, y, 125, 20, "INSCRIÇÃO ESTADUAL", txt(dest.IE));
  field(M + 455, y, CW - 455, 20, "HORA DA SAÍDA/ENTRADA", formatTime(dhSai), { align: "center" });
  y += 23;

  // Fatura / duplicatas
  if (dups.length) {
    y = section("FATURA / DUPLICATAS", y);
    const perRow = 6;
    const dw = CW / perRow;
    dups.slice(0, 12).forEach((dup, index) => {
      const col = index % perRow; const row = Math.floor(index / perRow);
      const bx = M + col * dw; const by = y + row * 24;
      rect(bx, by, dw, 24);
      text(fit(`Núm.: ${txt(dup.nDup)}`, font, 6.5, dw - 4), bx + 2, by + 2, 6.5);
      text(fit(`Venc.: ${formatDate(txt(dup.dVenc))}`, font, 6.5, dw - 4), bx + 2, by + 9, 6.5);
      text(fit(`Valor: R$ ${decimal(dup.vDup)}`, font, 6.5, dw - 4), bx + 2, by + 16, 6.5);
    });
    y += Math.ceil(Math.min(dups.length, 12) / perRow) * 24 + 3;
  }

  // Calculo do imposto
  y = section("CÁLCULO DO IMPOSTO", y);
  const cw6 = CW / 6;
  const row1: Array<[string, unknown]> = [["BASE DE CÁLC. DO ICMS", tot.vBC], ["VALOR DO ICMS", tot.vICMS], ["BASE DE CÁLC. ICMS S.T.", tot.vBCST], ["VALOR DO ICMS SUBST.", tot.vST], ["V. TOTAL TRIBUTOS", tot.vTotTrib], ["V. TOTAL PRODUTOS", tot.vProd]];
  const row2: Array<[string, unknown]> = [["VALOR DO FRETE", tot.vFrete], ["VALOR DO SEGURO", tot.vSeg], ["DESCONTO", tot.vDesc], ["OUTRAS DESPESAS", tot.vOutro], ["VALOR TOTAL IPI", tot.vIPI], ["V. TOTAL DA NOTA", tot.vNF]];
  row1.forEach(([label, value], index) => field(M + index * cw6, y, cw6, 20, label, decimal(value), { align: "right", bold: index === 5 }));
  y += 20;
  row2.forEach(([label, value], index) => field(M + index * cw6, y, cw6, 20, label, decimal(value), { align: "right", bold: index === 5 }));
  y += 23;

  // Transportador
  y = section("TRANSPORTADOR / VOLUMES TRANSPORTADOS", y);
  field(M, y, 200, 20, "NOME / RAZÃO SOCIAL", txt(transporta.xNome));
  field(M + 200, y, 95, 20, "FRETE", MOD_FRETE[txt(transp.modFrete)] ?? txt(transp.modFrete));
  field(M + 295, y, 60, 20, "CÓDIGO ANTT", txt(veic.RNTC));
  field(M + 355, y, 60, 20, "PLACA DO VEÍCULO", txt(veic.placa));
  field(M + 415, y, 25, 20, "UF", txt(veic.UF), { align: "center" });
  field(M + 440, y, CW - 440, 20, "CNPJ / CPF", formatDoc(txt(transporta.CNPJ) || txt(transporta.CPF)));
  y += 20;
  field(M, y, 255, 20, "ENDEREÇO", txt(transporta.xEnder));
  field(M + 255, y, 160, 20, "MUNICÍPIO", txt(transporta.xMun));
  field(M + 415, y, 25, 20, "UF", txt(transporta.UF), { align: "center" });
  field(M + 440, y, CW - 440, 20, "INSCRIÇÃO ESTADUAL", txt(transporta.IE));
  y += 20;
  const sumVol = (key: string, digits: number) => vols.length ? decimal(vols.reduce((sum, vol) => sum + Number(txt(vol[key]) || 0), 0), digits, digits) : "";
  const firstVol = vols[0] ?? {};
  const volW = CW / 6;
  field(M, y, volW, 20, "QUANTIDADE", vols.length ? String(vols.reduce((sum, vol) => sum + Number(txt(vol.qVol) || 0), 0)) : "", { bold: true });
  field(M + volW, y, volW, 20, "ESPÉCIE", txt(firstVol.esp), { bold: true });
  field(M + 2 * volW, y, volW, 20, "MARCA", txt(firstVol.marca), { bold: true });
  field(M + 3 * volW, y, volW, 20, "NUMERAÇÃO", txt(firstVol.nVol));
  field(M + 4 * volW, y, volW, 20, "PESO BRUTO", sumVol("pesoB", 3), { align: "right", bold: true });
  field(M + 5 * volW, y, volW, 20, "PESO LÍQUIDO", sumVol("pesoL", 3), { align: "right", bold: true });
  y += 23;

  // Dados adicionais (fica no fim da primeira folha)
  const additional = [txt(infAdic.infAdFisco), txt(infAdic.infCpl)].filter(Boolean).join("\n");
  const infoW = 375;
  const infoLines = wrap(additional, font, 6.5, infoW - 6);
  const footerH = 14;
  const addH = Math.min(150, Math.max(70, 12 + infoLines.length * 7.5));
  const addTop = H - M - footerH - addH;

  // Produtos
  const columns: Array<{ label: string; w: number; align: "left" | "right" | "center" }> = [
    { label: "CÓDIGO", w: 40, align: "left" }, { label: "DESCRIÇÃO DO PRODUTO / SERVIÇO", w: 125, align: "left" }, { label: "NCM/SH", w: 40, align: "center" },
    { label: "CST", w: 24, align: "center" }, { label: "CFOP", w: 26, align: "center" }, { label: "UN", w: 20, align: "center" },
    { label: "QUANT.", w: 42, align: "right" }, { label: "V. UNIT.", w: 43, align: "right" }, { label: "V. TOTAL", w: 50, align: "right" },
    { label: "BC ICMS", w: 36, align: "right" }, { label: "V. ICMS", w: 35, align: "right" }, { label: "V. IPI", w: 28, align: "right" },
    { label: "%ICMS", w: 24, align: "right" }, { label: "%IPI", w: 22, align: "right" }
  ];
  const rows = items.map((det) => {
    const prod = obj(det.prod);
    const imposto = obj(det.imposto);
    const icms = obj(Object.values(obj(imposto.ICMS))[0]);
    const ipi = obj(obj(imposto.IPI).IPITrib);
    const description = [txt(prod.xProd), txt(det.infAdProd)].filter(Boolean).join(" ");
    return {
      lines: wrap(description, font, 6.5, columns[1].w - 4),
      cells: [txt(prod.cProd), "", txt(prod.NCM), `${txt(icms.orig)}${txt(icms.CST) || txt(icms.CSOSN)}`, txt(prod.CFOP), txt(prod.uCom),
        decimal(prod.qCom, 2, 4), decimal(prod.vUnCom, 2, 4), decimal(prod.vProd), decimal(icms.vBC), decimal(icms.vICMS), decimal(ipi.vIPI), decimal(icms.pICMS), decimal(ipi.pIPI)]
    };
  });

  // As colunas somam a largura util da folha.
  if (Math.abs(columns.reduce((sum, column) => sum + column.w, 0) - CW) > 1) throw new Error("Colunas do DANFE fora da largura.");
  const drawTableHeader = (top: number): number => {
    let x = M;
    for (const column of columns) {
      rect(x, top, column.w, 14);
      centered(column.label, x, top + 4, column.w, 5.5, bold);
      x += column.w;
    }
    return top + 14;
  };
  const drawColumnLines = (top: number, bottom: number) => {
    let x = M;
    for (const column of columns) { rect(x, top, column.w, bottom - top); x += column.w; }
  };

  y = section("DADOS DOS PRODUTOS / SERVIÇOS", y);
  let tableTop = y;
  y = drawTableHeader(y);
  let bottomLimit = addTop - 4;
  let rowIndex = 0;
  const drawRow = (row: typeof rows[number]) => {
    const h = Math.max(1, row.lines.length) * 7.5 + 2;
    let x = M;
    row.cells.forEach((cell, index) => {
      const column = columns[index];
      if (index === 1) row.lines.forEach((line, lineIndex) => text(line, x + 2, y + 2 + lineIndex * 7.5, 6.5));
      else {
        const v = fit(cell, font, 6.5, column.w - 3);
        const width = font.widthOfTextAtSize(v, 6.5);
        const vx = column.align === "right" ? x + column.w - width - 2 : column.align === "center" ? x + (column.w - width) / 2 : x + 2;
        text(v, vx, y + 2, 6.5);
      }
      x += column.w;
    });
    y += h;
  };
  while (rowIndex < rows.length) {
    const h = Math.max(1, rows[rowIndex].lines.length) * 7.5 + 2;
    if (y + h > bottomLimit) {
      drawColumnLines(tableTop + 14, bottomLimit);
      // Folhas seguintes: cabecalho curto e o restante dos produtos.
      newPage();
      y = M;
      rect(M, y, CW, 40);
      text(fit(emitName, bold, 9, CW - 140), M + 4, y + 6, 9, bold);
      text(`NF-e Nº ${nfNumber}  Série ${serie}`, M + 4, y + 20, 8);
      text(`Chave de acesso: ${formatKey(accessKey)}`, M + 4, y + 30, 7);
      folhaSpots.push({ page, x: M + CW - 110, y: y + 14, w: 110 });
      y += 44;
      y = section("DADOS DOS PRODUTOS / SERVIÇOS (continuação)", y);
      tableTop = y;
      y = drawTableHeader(y);
      bottomLimit = H - M - footerH - 4;
    }
    drawRow(rows[rowIndex]);
    rowIndex += 1;
  }
  drawColumnLines(tableTop + 14, bottomLimit);

  // Dados adicionais e rodape na primeira folha
  const first = pages[0];
  page = first;
  text("DADOS ADICIONAIS", M, addTop - 0, 6.5, bold);
  const boxTop = addTop + 8;
  const boxH = addH - 8;
  rect(M, boxTop, infoW, boxH);
  text("INFORMAÇÕES COMPLEMENTARES", M + 2, boxTop + 1.5, 5.5, font, gray);
  const maxLines = Math.floor((boxH - 10) / 7.5);
  infoLines.slice(0, maxLines).forEach((line, index) => text(line, M + 3, boxTop + 9 + index * 7.5, 6.5));
  rect(M + infoW, boxTop, CW - infoW, boxH);
  text("RESERVADO AO FISCO", M + infoW + 2, boxTop + 1.5, 5.5, font, gray);

  const generatedBy = input.generatedBy ?? "DANFE gerado a partir do XML da NF-e (não é o PDF original do emitente).";
  pages.forEach((item, index) => {
    page = item;
    text(generatedBy, M, H - M - 8, 6, font, gray);
    const label = `Folha ${index + 1}/${pages.length}`;
    text(label, M + CW - font.widthOfTextAtSize(label, 6), H - M - 8, 6, font, gray);
    if (input.canceled) {
      item.drawText("NF-e CANCELADA", { x: 120, y: 250, size: 60, font: bold, color: rgb(0.85, 0.1, 0.1), opacity: 0.35, rotate: degrees(45) });
    }
  });
  for (const spot of folhaSpots) {
    page = spot.page;
    centered(`Folha ${pages.indexOf(spot.page) + 1}/${pages.length}`, spot.x, spot.y, spot.w, 7);
  }
  return doc.save();
}

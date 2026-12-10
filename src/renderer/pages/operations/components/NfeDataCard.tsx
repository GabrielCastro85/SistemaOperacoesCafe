import React, { useState } from "react";
import type { FiscalDocument } from "../../../../shared/types/domain";
import { formatCurrencyFromCents, formatDateOnlyBr } from "../../../../shared/utils/format";

// Dados da NF-e no detalhe da nota (pedido do Gabriel, 10/12/2026): emitente,
// destinatario, chave com botao de copiar para consultar na SEFAZ, protocolo,
// valores, transporte e informacoes complementares. Tudo vem do XML guardado
// na nota (fiscalSnapshotJson); nota lancada a mao mostra so' o que tiver.

type Party = { legalName?: string | null; tradeName?: string | null; cnpjCpf?: string | null; stateRegistration?: string | null; city?: string | null; state?: string | null };
type Snapshot = {
  nature?: string | null;
  exitedAt?: string | null;
  issuer?: Party | null;
  recipient?: Party | null;
  referencedAccessKeys?: string[] | null;
  totals?: { productsAmountCents?: number | null; invoiceAmountCents?: number | null; discountCents?: number | null; freightCents?: number | null; insuranceCents?: number | null; otherExpensesCents?: number | null } | null;
  transport?: { carrierName?: string | null; carrierCnpjCpf?: string | null; plate?: string | null; plateState?: string | null; volumeQuantity?: string | null; species?: string | null; grossWeight?: string | null; netWeight?: string | null } | null;
  additionalInfo?: { complementary?: string | null; fiscal?: string | null } | null;
};

const SEFAZ_CONSULTA_URL = "https://www.nfe.fazenda.gov.br/portal/consultaRecaptcha.aspx?tipoConsulta=resumo&tipoConteudo=7PhJ+gAVw2g=";

function parseSnapshot(json: string | null): Snapshot | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Snapshot : null;
  } catch { return null; }
}

export function formatDocumentId(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length === 14) return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (digits.length === 11) return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return digits || "-";
}

export function formatAccessKey(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");
}

function weightText(value: string | null | undefined): string | null {
  const number = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(number) && number > 0 ? `${number.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg` : null;
}

function PartyBlock({ title, party }: { title: string; party: Party | null | undefined }): JSX.Element {
  const place = [party?.city, party?.state].filter(Boolean).join(" / ");
  return (
    <div className="nfe-data__party">
      <span>{title}</span>
      <strong>{party?.legalName || party?.tradeName || "Não informado"}</strong>
      {party?.tradeName && party.tradeName !== party.legalName ? <small>{party.tradeName}</small> : null}
      <small>{party?.cnpjCpf && party.cnpjCpf.replace(/\D/g, "").length === 11 ? "CPF" : "CNPJ"} {formatDocumentId(party?.cnpjCpf)}{party?.stateRegistration ? ` · IE ${party.stateRegistration}` : ""}</small>
      {place ? <small>{place}</small> : null}
    </div>
  );
}

export function NfeDataCard({ document }: { document: FiscalDocument }): JSX.Element {
  const [copied, setCopied] = useState<string | null>(null);
  const snapshot = parseSnapshot(document.fiscalSnapshotJson);
  const accessKey = (document.accessKey ?? "").replace(/\D/g, "");
  const totals = snapshot?.totals ?? null;
  const transport = snapshot?.transport ?? null;
  const copy = (text: string, label: string) => {
    void navigator.clipboard.writeText(text)
      .then(() => { setCopied(label); window.setTimeout(() => setCopied(null), 2500); })
      .catch(() => setCopied("Não foi possível copiar"));
  };
  const valueRows: Array<[string, number | null | undefined]> = [
    ["Produtos", totals?.productsAmountCents],
    ["Frete", totals?.freightCents],
    ["Seguro", totals?.insuranceCents],
    ["Outras despesas", totals?.otherExpensesCents],
    ["Desconto", totals?.discountCents]
  ];
  const transportLines = [
    transport?.carrierName ? `${transport.carrierName}${transport.carrierCnpjCpf ? ` (${formatDocumentId(transport.carrierCnpjCpf)})` : ""}` : null,
    transport?.plate ? `Placa ${transport.plate}${transport.plateState ? `/${transport.plateState}` : ""}` : null,
    transport?.volumeQuantity && Number(transport.volumeQuantity) > 0 ? `${Number(transport.volumeQuantity).toLocaleString("pt-BR")} ${transport.species || "volume(s)"}` : null,
    weightText(transport?.grossWeight) ? `Peso bruto ${weightText(transport?.grossWeight)}` : null,
    weightText(transport?.netWeight) ? `Peso líquido ${weightText(transport?.netWeight)}` : null
  ].filter(Boolean) as string[];
  const complementary = snapshot?.additionalInfo?.complementary?.trim() || "";
  const references = (snapshot?.referencedAccessKeys ?? []).filter(Boolean);

  return (
    <section className="coffee-return-card nfe-data" aria-label="Dados da NF-e">
      <header>
        <span>Dados da NF-e</span>
        <strong>NF {document.documentNumber}{document.series ? ` · Série ${document.series}` : ""} · emitida em {formatDateOnlyBr(document.issueDate)}</strong>
      </header>

      <div className="nfe-data__key">
        <div>
          <span>Chave de acesso</span>
          {accessKey ? <code>{formatAccessKey(accessKey)}</code> : <em>Nota sem chave (lançada sem XML).</em>}
        </div>
        {accessKey ? <div className="nfe-data__key-actions">
          <button type="button" className="primary" onClick={() => copy(accessKey, "Chave copiada")}>Copiar chave</button>
          <a className="nfe-data__link" href={SEFAZ_CONSULTA_URL} target="_blank" rel="noreferrer noopener" onClick={() => copy(accessKey, "Chave copiada: cole no portal da SEFAZ")}>Consultar na SEFAZ</a>
          {copied ? <small role="status">{copied}</small> : null}
        </div> : null}
      </div>

      {snapshot ? <>
        <div className="nfe-data__parties">
          <PartyBlock title="Emitente" party={snapshot.issuer} />
          <PartyBlock title="Destinatário" party={snapshot.recipient} />
        </div>
        <dl className="nfe-data__facts">
          {snapshot.nature ? <div><dt>Natureza da operação</dt><dd>{snapshot.nature}</dd></div> : null}
          {snapshot.exitedAt && snapshot.exitedAt !== document.issueDate ? <div><dt>Saída/entrada</dt><dd>{formatDateOnlyBr(snapshot.exitedAt)}</dd></div> : null}
          {document.protocolNumber ? <div><dt>Protocolo de autorização</dt><dd>{document.protocolNumber}{document.protocolDate ? ` · ${formatDateOnlyBr(document.protocolDate)}` : ""}</dd></div> : null}
          {document.authorizationStatusMessage ? <div><dt>Situação na SEFAZ (no XML)</dt><dd>{document.authorizationStatusCode ? `${document.authorizationStatusCode} - ` : ""}{document.authorizationStatusMessage}</dd></div> : null}
          {valueRows.filter(([, cents]) => (cents ?? 0) > 0).map(([label, cents]) => <div key={label}><dt>{label}</dt><dd>{formatCurrencyFromCents(cents ?? 0)}</dd></div>)}
          <div><dt>Valor total da nota</dt><dd><strong>{formatCurrencyFromCents(totals?.invoiceAmountCents ?? document.totalAmountCents)}</strong></dd></div>
          {transportLines.length ? <div className="nfe-data__wide"><dt>Transporte</dt><dd>{transportLines.join(" · ")}</dd></div> : null}
          {references.length ? <div className="nfe-data__wide"><dt>Notas referenciadas</dt><dd>{references.map((key) => <code key={key}>{formatAccessKey(key)}</code>)}</dd></div> : null}
        </dl>
        {complementary ? <details className="nfe-data__info">
          <summary>Informações complementares</summary>
          <p>{complementary}</p>
        </details> : null}
      </> : <p className="muted">Esta nota não tem XML guardado; emitente, destinatário e demais dados da NF-e aparecem quando a nota vem do XML.</p>}
    </section>
  );
}

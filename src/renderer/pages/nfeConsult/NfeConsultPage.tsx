import React, { useEffect, useState } from "react";
import type { BootstrapData, CollectorDocumentInfo, FiscalDocumentAttachment, FiscalDocumentAttachmentKind, NfeConsultRow, NfeConsultSearchResult, NfeDossier } from "../../../shared/types/domain";
import { formatCnpj, formatCurrencyFromCents, formatDateBr } from "../../../shared/utils/format";
import { Button, DateInput, Drawer, Input, PageHeader, Select } from "../../design-system";
import { AdminBlock } from "../../components/layout/SectionPrimitives";
import { requestDecision } from "../../utils/dialogs";

// Consulta de NF-e: acha qualquer nota (inclusive cancelada) pelo nome da
// empresa, CNPJ, numero, chave ou cliente e mostra tudo o que esta ligado a ela
// -- XML, PDF (original anexado ou gerado do XML), fechamentos, comprovantes de
// pagamento, MDF-e e outros anexos --, com download de cada um ou de tudo num
// ZIP, e permite anexar varios arquivos de uma vez (ex.: 5 comprovantes de
// parcelas + o fechamento).

const KIND_LABEL: Record<FiscalDocumentAttachmentKind, string> = {
  PAYMENT_PROOF: "Comprovante de pagamento",
  DEAL_CONFIRMATION: "Fechamento",
  NFE_PDF: "PDF da nota (original)",
  MDFE_XML: "MDF-e (XML)",
  MDFE_PDF: "MDF-e (PDF)",
  OTHER: "Outro"
};
const KIND_ORDER: FiscalDocumentAttachmentKind[] = ["NFE_PDF", "PAYMENT_PROOF", "DEAL_CONFIRMATION", "MDFE_XML", "MDFE_PDF", "OTHER"];
const STATUS_LABEL: Record<string, string> = { DRAFT: "Rascunho", PENDING: "Pendente", CONFIRMED: "Lançada", CANCELED: "Cancelada" };
const DEAL_DOC_LABEL: Record<string, string> = {
  ISSUED_ORIGINAL: "Emitido", SIGNED_EXTERNAL: "Assinado", SUPPORTING_DOCUMENT: "Documento de apoio", CANCELLED_COPY: "Cópia cancelada", REPLACEMENT_COPY: "Substituição"
};

const NFE_EVENT_LABEL: Record<string, string> = { "110110": "Carta de correção", "110111": "Cancelamento" };
const MDFE_EVENT_LABEL: Record<string, string> = { "110111": "Cancelamento", "110112": "Encerramento", "110114": "Inclusão de condutor", "110115": "Inclusão de DF-e" };
const MDFE_STATUS: Record<string, { label: string; tone: string }> = {
  AUTHORIZED: { label: "Autorizado", tone: "confirmed" }, CLOSED: { label: "Encerrado", tone: "confirmed" }, CANCELED: { label: "Cancelado", tone: "canceled" }
};

function collectorFileLabel(file: CollectorDocumentInfo): string {
  if (file.kind === "MDFE_XML") return "XML do MDF-e";
  if (file.kind === "MDFE_PDF") return "PDF do MDF-e (DAMDFE)";
  if (file.kind === "MDFE_EVENT_XML") return `XML do evento: ${MDFE_EVENT_LABEL[file.eventType ?? ""] ?? file.eventType ?? "evento"}`;
  if (file.kind === "MDFE_EVENT_PDF") return `PDF do evento: ${MDFE_EVENT_LABEL[file.eventType ?? ""] ?? file.eventType ?? "evento"}`;
  if (file.kind === "NFE_EVENT_PDF") return `PDF do evento: ${NFE_EVENT_LABEL[file.eventType ?? ""] ?? file.eventType ?? "evento"}`;
  return "PDF da nota";
}

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "Não foi possível concluir.";
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function partyLabel(name: string | null, cnpj: string | null): string {
  const doc = cnpj && cnpj.length === 14 ? formatCnpj(cnpj) : cnpj ?? "";
  return [name, doc].filter(Boolean).join(" · ") || "-";
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function DocumentChips({ row }: { row: NfeConsultRow }): JSX.Element {
  return (
    <span className="nfe-consult__chips">
      {row.hasXml ? <span className="nfe-consult__chip">XML</span> : null}
      {row.dealConfirmationCount ? <span className="nfe-consult__chip">{row.dealConfirmationCount} fech.</span> : null}
      {row.attachmentCount ? <span className="nfe-consult__chip nfe-consult__chip--strong">{row.attachmentCount} anexo(s)</span> : null}
      {!row.hasXml && !row.dealConfirmationCount && !row.attachmentCount ? <span className="muted">—</span> : null}
    </span>
  );
}

function DossierPanel({ id, onChanged }: { id: string; onChanged: () => void }): JSX.Element {
  const [dossier, setDossier] = useState<NfeDossier | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [kind, setKind] = useState<FiscalDocumentAttachmentKind>("PAYMENT_PROOF");
  const [notes, setNotes] = useState("");

  async function load(): Promise<void> {
    try {
      setDossier(await window.operationsCafe.nfeConsultDossier(id));
    } catch (error) {
      setMessage({ tone: "error", text: errorText(error) });
    }
  }
  useEffect(() => { setDossier(null); setMessage(null); void load(); }, [id]);

  async function run(key: string, action: () => Promise<unknown>, success?: string): Promise<void> {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    try {
      await action();
      if (success) setMessage({ tone: "ok", text: success });
    } catch (error) {
      setMessage({ tone: "error", text: errorText(error) });
    } finally {
      setBusy(null);
    }
  }

  async function attach(): Promise<void> {
    await run("attach", async () => {
      const added = await window.operationsCafe.nfeConsultAddAttachments({ fiscalDocumentId: id, kind, notes: notes.trim() || null });
      if (!added.length) return;
      setNotes("");
      await load();
      onChanged();
      setMessage({ tone: "ok", text: `${added.length} arquivo(s) anexado(s) como "${KIND_LABEL[kind]}".` });
    });
  }

  async function remove(attachment: FiscalDocumentAttachment): Promise<void> {
    const ok = await requestDecision({ title: "Remover anexo", message: `Tirar "${attachment.originalFileName}" desta nota? O arquivo continua guardado no histórico.` });
    if (!ok) return;
    await run(`remove-${attachment.id}`, async () => {
      await window.operationsCafe.nfeConsultRemoveAttachment({ id: attachment.id });
      await load();
      onChanged();
    }, "Anexo removido.");
  }

  if (!dossier) return <div className="nfe-consult__panel">{message ? <p className="nfe-consult__msg nfe-consult__msg--error">{message.text}</p> : <p className="muted">Carregando a nota…</p>}</div>;
  const { row } = dossier;
  const originalPdf = dossier.attachments.find((item) => item.kind === "NFE_PDF");
  const grouped = KIND_ORDER.map((itemKind) => ({ kind: itemKind, items: dossier.attachments.filter((item) => item.kind === itemKind) })).filter((group) => group.items.length);

  return (
    <div className="nfe-consult__panel">
      <section className="nfe-consult__summary">
        <div className="nfe-consult__title">
          <strong>NF {row.documentNumber}{row.series ? ` · série ${row.series}` : ""}</strong>
          <span className={`nfe-consult__status nfe-consult__status--${row.status.toLowerCase()}`}>{STATUS_LABEL[row.status] ?? row.status}</span>
        </div>
        <dl>
          <dt>Emissão</dt><dd>{formatDateBr(row.issueDate)}</dd>
          <dt>Valor</dt><dd>{formatCurrencyFromCents(row.totalAmountCents)}</dd>
          <dt>Emitente</dt><dd>{partyLabel(row.issuerName, row.issuerCnpj)}</dd>
          <dt>Destinatário</dt><dd>{partyLabel(row.recipientName, row.recipientCnpj)}</dd>
          <dt>Cliente</dt><dd>{row.clientName ?? "-"}</dd>
          <dt>Nossa empresa</dt><dd>{row.ownEntityLabel}</dd>
          {row.accessKey ? <><dt>Chave</dt><dd className="nfe-consult__key">{row.accessKey.replace(/(\d{4})(?=\d)/g, "$1 ")}</dd></> : null}
        </dl>
        <Button variant="primary" loading={busy === "zip"} onClick={() => void run("zip", () => window.operationsCafe.nfeConsultDownloadZip(id))}>Baixar tudo (.zip)</Button>
      </section>

      {message ? <p className={`nfe-consult__msg nfe-consult__msg--${message.tone}`} role="status">{message.text}</p> : null}

      <section className="nfe-consult__section">
        <h3>Nota fiscal</h3>
        <ul className="nfe-consult__files">
          <li>
            <span><strong>XML da NF-e</strong>{dossier.cancellationXmlAvailable ? <small>com o evento de cancelamento, se houver</small> : null}</span>
            {dossier.xmlAvailable
              ? <Button loading={busy === "xml"} onClick={() => void run("xml", () => window.operationsCafe.nfeConsultDownloadXml(id))}>Baixar XML</Button>
              : <span className="muted">Não guardado</span>}
          </li>
          <li>
            <span><strong>PDF da nota (DANFE)</strong><small>{originalPdf ? "PDF original anexado" : dossier.collectorPdf ? "PDF original, enviado pelo coletor" : dossier.xmlAvailable ? "Gerado a partir do XML, no modelo padrão" : "Sem XML para gerar"}</small></span>
            {originalPdf
              ? <Button loading={busy === "pdf"} onClick={() => void run("pdf", () => window.operationsCafe.nfeConsultDownloadAttachment(originalPdf.id))}>Baixar PDF</Button>
              : dossier.collectorPdf
                ? <Button loading={busy === "pdf"} onClick={() => void run("pdf", () => window.operationsCafe.nfeConsultDownloadCollectorDocument(dossier.collectorPdf!.id))}>Baixar PDF</Button>
              : dossier.xmlAvailable
                ? <Button loading={busy === "pdf"} onClick={() => void run("pdf", () => window.operationsCafe.nfeConsultDownloadDanfe(id))}>Gerar PDF</Button>
                : <span className="muted">—</span>}
          </li>
          {dossier.eventPdfs.map((file) => (
            <li key={file.id}>
              <span><strong>{collectorFileLabel(file)}</strong><small>{fileSize(file.fileSize)}</small></span>
              <Button loading={busy === `col-${file.id}`} onClick={() => void run(`col-${file.id}`, () => window.operationsCafe.nfeConsultDownloadCollectorDocument(file.id))}>Baixar</Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="nfe-consult__section">
        <h3>MDF-e</h3>
        {dossier.mdfes.length ? dossier.mdfes.map((mdfe) => (
          <div key={mdfe.accessKey} className="nfe-consult__group">
            <h4>
              MDF-e {mdfe.number ?? "-"}{mdfe.issuedAt ? <span className="muted"> · emitido em {formatDateTime(mdfe.issuedAt)}</span> : null}{" "}
              <span className={`nfe-consult__status nfe-consult__status--${MDFE_STATUS[mdfe.status].tone}`}>{MDFE_STATUS[mdfe.status].label}</span>
            </h4>
            <ul className="nfe-consult__files">
              {mdfe.files.map((file) => (
                <li key={file.id}>
                  <span><strong>{collectorFileLabel(file)}</strong><small>{file.originalFileName} · {fileSize(file.fileSize)}</small></span>
                  <Button loading={busy === `col-${file.id}`} onClick={() => void run(`col-${file.id}`, () => window.operationsCafe.nfeConsultDownloadCollectorDocument(file.id))}>Baixar</Button>
                </li>
              ))}
            </ul>
          </div>
        )) : <p className="muted">Nenhum MDF-e recebido do coletor para esta nota. Se houver, anexe em "Anexos" como MDF-e.</p>}
      </section>

      <section className="nfe-consult__section">
        <h3>Fechamentos</h3>
        {dossier.deals.length ? (
          <ul className="nfe-consult__files">
            {dossier.deals.flatMap((deal) => (deal.documents.length ? deal.documents : [null]).map((document) => (
              <li key={`${deal.id}-${document?.id ?? "none"}`}>
                <span>
                  <strong>Fechamento {deal.confirmationNumber ?? "(sem número)"}</strong>
                  <small>{formatDateBr(deal.confirmationDate)}{document ? ` · ${DEAL_DOC_LABEL[document.documentType] ?? document.documentType}${document.isCurrent ? "" : " (versão anterior)"}` : " · sem arquivo emitido"}</small>
                </span>
                {document ? <Button loading={busy === `deal-${document.id}`} onClick={() => void run(`deal-${document.id}`, () => window.operationsCafe.nfeConsultDownloadDealDocument(document.id))}>Baixar</Button> : null}
              </li>
            )))}
          </ul>
        ) : <p className="muted">Nenhum fechamento ligado a esta nota.</p>}
      </section>

      <section className="nfe-consult__section">
        <h3>Anexos</h3>
        {grouped.length ? grouped.map((group) => (
          <div key={group.kind} className="nfe-consult__group">
            <h4>{KIND_LABEL[group.kind]} <span className="muted">({group.items.length})</span></h4>
            <ul className="nfe-consult__files">
              {group.items.map((attachment) => (
                <li key={attachment.id}>
                  <span>
                    <strong>{attachment.originalFileName}</strong>
                    <small>{[attachment.notes, fileSize(attachment.fileSize), formatDateTime(attachment.createdAt), attachment.createdByUsername].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className="nfe-consult__actions">
                    <Button loading={busy === `att-${attachment.id}`} onClick={() => void run(`att-${attachment.id}`, () => window.operationsCafe.nfeConsultDownloadAttachment(attachment.id))}>Baixar</Button>
                    <Button variant="ghost" loading={busy === `remove-${attachment.id}`} onClick={() => void remove(attachment)}>Remover</Button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )) : <p className="muted">Nenhum anexo ainda.</p>}

        <div className="nfe-consult__attach">
          <Select label="Tipo dos arquivos" value={kind} onChange={(event) => setKind(event.target.value as FiscalDocumentAttachmentKind)}
            options={KIND_ORDER.map((value) => ({ value, label: KIND_LABEL[value] }))} />
          <Input label="Observação (opcional)" value={notes} maxLength={300} onChange={(event) => setNotes(event.target.value)} placeholder="Ex.: parcelas 1 a 3" />
          <Button variant="primary" loading={busy === "attach"} onClick={() => void attach()}>Anexar arquivos…</Button>
          <small className="muted">Pode escolher vários de uma vez (PDF, imagem, XML, Word, Excel ou ZIP, até 20 MB cada). Para tipos diferentes, anexe em etapas.</small>
        </div>
      </section>
    </div>
  );
}

export function NfeConsultPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? null;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ALL" | "ACTIVE" | "CANCELED">("ALL");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [scope, setScope] = useState<"CURRENT" | "ORG">("ORG");
  const [result, setResult] = useState<NfeConsultSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  async function find(): Promise<void> {
    setLoading(true);
    setMessage("");
    try {
      const next = await window.operationsCafe.nfeConsultSearch({
        search: search.trim() || null,
        status,
        organizationId,
        ownLegalEntityId: scope === "CURRENT" ? ownLegalEntityId : null,
        periodStart: periodStart || null,
        periodEnd: periodEnd || null,
        limit: 300
      });
      setResult(next);
      if (!next.rows.length) setMessage("Nenhuma nota encontrada com esses filtros.");
    } catch (error) {
      setResult(null);
      setMessage(errorText(error));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void find(); }, [organizationId]);

  const openRow = result?.rows.find((row) => row.id === openId) ?? null;

  return (
    <section className="content-section settings nfe-consult">
      <PageHeader eyebrow="Operações" title="Consulta de NF-e" description="Ache qualquer nota, inclusive canceladas, e veja tudo o que está ligado a ela: XML, PDF, fechamentos, comprovantes e outros anexos." />

      <AdminBlock title="Busca">
        <form className="nfe-consult__filters" onSubmit={(event) => { event.preventDefault(); void find(); }}>
          <Input label="Empresa, CNPJ, número, chave ou cliente" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ex.: BARREIRAS, 12.775.208, 1327 ou o nome do cliente" />
          <Select label="Situação" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}
            options={[{ value: "ALL", label: "Todas" }, { value: "ACTIVE", label: "Só ativas" }, { value: "CANCELED", label: "Só canceladas" }]} />
          <DateInput label="Emitidas de" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
          <DateInput label="Até" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
          <Select label="Empresa" value={scope} onChange={(event) => setScope(event.target.value as typeof scope)}
            options={[{ value: "ORG", label: "Todas desta organização" }, { value: "CURRENT", label: "Só a empresa selecionada" }]} />
          <Button type="submit" variant="primary" loading={loading}>Buscar</Button>
        </form>
      </AdminBlock>

      <AdminBlock title={result ? `Notas (${result.total}${result.limited ? `, mostrando ${result.rows.length}` : ""})` : "Notas"}>
        {message ? <p className="muted">{message}</p> : null}
        {result?.limited ? <p className="muted">Mostrando as mais recentes. Refine a busca para ver as outras.</p> : null}
        {result?.rows.length ? (
          <div className="ui-table-wrap">
            <table className="ui-table nfe-consult__table" data-no-site-total>
              <thead>
                <tr><th>Emissão</th><th>NF</th><th>Emitente → Destinatário</th><th>Cliente</th><th>Nossa empresa</th><th className="align-right">Valor</th><th>Situação</th><th>Documentos</th></tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.id} className={`nfe-consult__row${row.id === openId ? " is-open" : ""}${row.status === "CANCELED" ? " is-canceled" : ""}`}
                    onClick={() => setOpenId(row.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter") setOpenId(row.id); }}>
                    <td>{formatDateBr(row.issueDate)}</td>
                    <td><strong>{row.documentNumber}</strong>{row.series ? <small className="muted"> /{row.series}</small> : null}</td>
                    <td title={`${partyLabel(row.issuerName, row.issuerCnpj)} → ${partyLabel(row.recipientName, row.recipientCnpj)}`}>{row.issuerName ?? row.issuerCnpj ?? "-"} <span className="muted">→</span> {row.recipientName ?? row.recipientCnpj ?? "-"}</td>
                    <td>{row.clientName ?? "-"}</td>
                    <td>{row.ownEntityLabel}</td>
                    <td className="align-right">{formatCurrencyFromCents(row.totalAmountCents)}</td>
                    <td><span className={`nfe-consult__status nfe-consult__status--${row.status.toLowerCase()}`}>{STATUS_LABEL[row.status] ?? row.status}</span></td>
                    <td><DocumentChips row={row} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </AdminBlock>

      <Drawer open={Boolean(openId)} title={openRow ? `NF ${openRow.documentNumber}` : "Nota"} onClose={() => setOpenId(null)}>
        {openId ? <DossierPanel id={openId} onChanged={() => void find()} /> : null}
      </Drawer>
    </section>
  );
}

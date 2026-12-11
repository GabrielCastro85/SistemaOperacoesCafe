import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BootstrapData, FiscalDocument, LegalEntity, ReceivedContract, ReceivedContractDetail } from "../../../../shared/types/domain";
import { formatCurrencyFromCents, formatDateBr } from "../../../../shared/utils/format";
import { AdminBlock } from "../../../components/layout/SectionPrimitives";
import { requestDecision } from "../../../utils/dialogs";
import { loadPdf, type PdfDocumentProxy, renderPdfPage, suggestSignatureArea } from "./receivedContractPdf";

// Contratos recebidos de outras empresas: guarda o PDF, liga as notas fiscais
// e assina com o certificado da empresa propria (por atualizacao incremental:
// se o contrato ja veio assinado, a assinatura da outra empresa continua valida).

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function isOwnEntity(entity: LegalEntity, organizationId: string): boolean {
  return entity.organizationId === organizationId && Boolean(entity.cnpj) && entity.documentPrefix !== "TERC-XML" && !/TERCEIRIZAD/i.test(`${entity.tradeName} ${entity.legalName}`);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const emptyForm = { ownLegalEntityId: "", counterpartyName: "", contractNumber: "", title: "", contractDate: "", notes: "" };

export function ReceivedContractsPanel({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownEntities = useMemo(() => data.legalEntities.filter((entity) => isOwnEntity(entity, organizationId)), [data.legalEntities, organizationId]);
  const defaultEntityId = data.profile?.defaultLegalEntityId && ownEntities.some((entity) => entity.id === data.profile?.defaultLegalEntityId) ? data.profile.defaultLegalEntityId : ownEntities[0]?.id ?? "";
  const [contracts, setContracts] = useState<ReceivedContract[] | null>(null);
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [view, setView] = useState<"list" | "new" | "detail">("list");
  const [form, setForm] = useState({ ...emptyForm, ownLegalEntityId: defaultEntityId, contractDate: new Date().toISOString().slice(0, 10) });
  const [detail, setDetail] = useState<ReceivedContractDetail | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!organizationId) return;
    try {
      setContracts(await window.operationsCafe.listReceivedContracts({ organizationId, search: search.trim() || null, ownLegalEntityId: entityFilter || null }));
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao carregar os contratos.")}`);
    }
  }, [organizationId, search, entityFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function create(): Promise<void> {
    if (!form.ownLegalEntityId || !form.counterpartyName.trim() || !form.contractDate) {
      setMessage("Preencha a empresa nossa, a outra empresa e a data do contrato.");
      return;
    }
    setBusy("create");
    setMessage("");
    try {
      const created = await window.operationsCafe.createReceivedContract({
        organizationId, ownLegalEntityId: form.ownLegalEntityId, counterpartyName: form.counterpartyName.trim(),
        contractNumber: form.contractNumber.trim() || null, title: form.title.trim() || null, contractDate: form.contractDate, notes: form.notes.trim() || null
      });
      if (!created) return;
      setForm({ ...emptyForm, ownLegalEntityId: form.ownLegalEntityId, contractDate: form.contractDate });
      setDetail(created);
      setView("detail");
      setMessage(created.contract.previousSignatures > 0
        ? `Contrato guardado. Ele já veio com ${created.contract.previousSignatures} assinatura(s) digital(is); a nossa entra sem invalidar.`
        : "Contrato guardado.");
      await load();
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao guardar o contrato.")}`);
    } finally {
      setBusy(null);
    }
  }

  async function open(id: string): Promise<void> {
    setMessage("");
    try {
      setDetail(await window.operationsCafe.getReceivedContract(id));
      setView("detail");
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao abrir o contrato.")}`);
    }
  }

  const entityLabel = (id: string) => ownEntities.find((entity) => entity.id === id)?.tradeName ?? "-";

  return (
    <div className="received-contracts">
      {message ? <p className="received-contracts__message" role="status">{message}</p> : null}

      {view === "list" ? (
        <AdminBlock title="Contratos recebidos">
          <div className="received-contracts__toolbar">
            <input className="received-contracts__search" placeholder="Buscar por empresa, número ou nome do contrato" value={search} onChange={(event) => setSearch(event.target.value)} />
            <select value={entityFilter} onChange={(event) => setEntityFilter(event.target.value)}>
              <option value="">Todas as nossas empresas</option>
              {ownEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.tradeName}</option>)}
            </select>
            <button type="button" className="primary" onClick={() => { setView("new"); setMessage(""); }}>+ Lançar contrato recebido</button>
          </div>
          {contracts === null ? <p className="muted">Carregando…</p> : contracts.length === 0 ? (
            <p className="muted">{search || entityFilter ? "Nenhum contrato com essa busca." : "Nenhum contrato recebido lançado ainda."}</p>
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table received-contracts__table" data-no-site-total>
                <thead><tr><th>Data</th><th>Nossa empresa</th><th>Outra empresa</th><th>Número</th><th>Contrato</th><th>Notas</th><th>Assinatura</th><th /></tr></thead>
                <tbody>
                  {contracts.map((item) => (
                    <tr key={item.id}>
                      <td>{formatDateBr(item.contractDate)}</td>
                      <td>{item.ownEntityLabel}</td>
                      <td><strong>{item.counterpartyName}</strong></td>
                      <td>{item.contractNumber ?? "-"}</td>
                      <td>{item.title ?? item.originalFileName}</td>
                      <td>{item.fiscalDocumentCount || "-"}</td>
                      <td>{item.status === "SIGNED" ? <span className="received-contracts__badge received-contracts__badge--signed">Assinado</span> : <span className="received-contracts__badge">A assinar</span>}</td>
                      <td><button type="button" onClick={() => void open(item.id)}>Abrir</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminBlock>
      ) : null}

      {view === "new" ? (
        <AdminBlock title="Lançar contrato recebido">
          <div className="received-contracts__form">
            <label>Nossa empresa (quem assina)
              <select value={form.ownLegalEntityId} onChange={(event) => setForm({ ...form, ownLegalEntityId: event.target.value })}>
                {ownEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.tradeName}</option>)}
              </select>
            </label>
            <label>Outra empresa
              <input value={form.counterpartyName} onChange={(event) => setForm({ ...form, counterpartyName: event.target.value })} placeholder="Ex.: Prime Coffee" />
            </label>
            <label>Número do contrato
              <input value={form.contractNumber} onChange={(event) => setForm({ ...form, contractNumber: event.target.value })} placeholder="Opcional" />
            </label>
            <label>Nome do contrato
              <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ex.: Café arábica safra 2026" />
            </label>
            <label>Data do contrato
              <input type="date" value={form.contractDate} onChange={(event) => setForm({ ...form, contractDate: event.target.value })} />
            </label>
            <label className="received-contracts__wide">Observações
              <textarea rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </label>
          </div>
          <div className="received-contracts__actions">
            <button type="button" className="primary" disabled={busy !== null} onClick={() => void create()}>{busy === "create" ? "Enviando..." : "Escolher o PDF e guardar"}</button>
            <button type="button" disabled={busy !== null} onClick={() => setView("list")}>Voltar</button>
          </div>
        </AdminBlock>
      ) : null}

      {view === "detail" && detail ? (
        <ReceivedContractDetailView
          detail={detail}
          organizationId={organizationId}
          ownEntities={ownEntities}
          entityLabel={entityLabel}
          onChange={async (next) => { setDetail(next); await load(); }}
          onBack={() => { setView("list"); void load(); }}
          onDeleted={async () => { setDetail(null); setView("list"); setMessage("Contrato excluído."); await load(); }}
          setMessage={setMessage}
        />
      ) : null}
    </div>
  );
}

function ReceivedContractDetailView({ detail, organizationId, ownEntities, entityLabel, onChange, onBack, onDeleted, setMessage }: {
  detail: ReceivedContractDetail;
  organizationId: string;
  ownEntities: LegalEntity[];
  entityLabel: (id: string) => string;
  onChange: (next: ReceivedContractDetail) => Promise<void>;
  onBack: () => void;
  onDeleted: () => Promise<void>;
  setMessage: (value: string) => void;
}): JSX.Element {
  const { contract } = detail;
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState({ ownLegalEntityId: contract.ownLegalEntityId, counterpartyName: contract.counterpartyName, contractNumber: contract.contractNumber ?? "", title: contract.title ?? "", contractDate: contract.contractDate, notes: contract.notes ?? "" });
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [mode, setMode] = useState<"none" | "view" | "sign">("none");
  const [noteSearch, setNoteSearch] = useState("");
  const [noteResults, setNoteResults] = useState<FiscalDocument[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setFields({ ownLegalEntityId: contract.ownLegalEntityId, counterpartyName: contract.counterpartyName, contractNumber: contract.contractNumber ?? "", title: contract.title ?? "", contractDate: contract.contractDate, notes: contract.notes ?? "" });
  }, [contract]);

  async function ensurePdf(): Promise<PdfDocumentProxy> {
    const bytes = base64ToBytes(await window.operationsCafe.getReceivedContractPdfBytes({ id: contract.id }));
    const loaded = await loadPdf(bytes);
    setPdf(loaded);
    return loaded;
  }

  async function show(next: "view" | "sign"): Promise<void> {
    setBusy(next);
    try {
      await ensurePdf();
      setMode(next);
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao abrir o PDF.")}`);
    } finally {
      setBusy(null);
    }
  }

  async function save(): Promise<void> {
    setBusy("save");
    try {
      await onChange(await window.operationsCafe.updateReceivedContract({
        id: contract.id, ownLegalEntityId: fields.ownLegalEntityId, counterpartyName: fields.counterpartyName, contractNumber: fields.contractNumber || null,
        title: fields.title || null, contractDate: fields.contractDate, notes: fields.notes || null
      }));
      setEditing(false);
      setMessage("Dados do contrato salvos.");
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao salvar.")}`);
    } finally {
      setBusy(null);
    }
  }

  async function remove(): Promise<void> {
    const confirmed = await requestDecision({ title: "Excluir contrato", message: `Excluir o contrato de ${contract.counterpartyName}${contract.status === "SIGNED" ? " (já assinado)" : ""}? O PDF guardado também é apagado e não dá para desfazer.` });
    if (!confirmed) return;
    try {
      await window.operationsCafe.deleteReceivedContract(contract.id);
      await onDeleted();
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao excluir.")}`);
    }
  }

  async function searchNotes(): Promise<void> {
    const term = noteSearch.replace(/\D/g, "");
    if (!term) return;
    const documents = await window.operationsCafe.listFiscalDocuments({ organizationId, search: term, status: "all", includeThirdParty: true });
    setNoteResults(documents.filter((document) => (document.documentNumber ?? "").replace(/\D/g, "") === term || (document.documentNumber ?? "").includes(term)).slice(0, 15));
  }

  async function linkNote(fiscalDocumentId: string): Promise<void> {
    try {
      await onChange(await window.operationsCafe.linkReceivedContractFiscalDocument({ id: contract.id, fiscalDocumentId }));
      setNoteResults([]);
      setNoteSearch("");
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao ligar a nota.")}`);
    }
  }

  return (
    <>
      <AdminBlock title={`Contrato de ${contract.counterpartyName}`}>
        <div className="received-contracts__summary">
          <div>
            <span className="muted">Nossa empresa</span><strong>{contract.ownEntityLabel}</strong>
          </div>
          <div><span className="muted">Número</span><strong>{contract.contractNumber ?? "-"}</strong></div>
          <div><span className="muted">Contrato</span><strong>{contract.title ?? contract.originalFileName}</strong></div>
          <div><span className="muted">Data</span><strong>{formatDateBr(contract.contractDate)}</strong></div>
          <div>
            <span className="muted">Assinatura</span>
            <strong>{contract.status === "SIGNED" ? `Assinado em ${formatDateBr(contract.signedAt!.slice(0, 10))}${contract.signedBy ? ` por ${contract.signedBy}` : ""}` : "A assinar"}</strong>
            {contract.previousSignatures > 0 ? <small className="muted">Veio com {contract.previousSignatures} assinatura(s) da outra parte (continuam válidas).</small> : null}
          </div>
        </div>
        {contract.notes ? <p className="muted">{contract.notes}</p> : null}
        <div className="received-contracts__actions">
          <button type="button" disabled={busy !== null} onClick={() => void (mode === "view" ? setMode("none") : show("view"))}>{busy === "view" ? "Abrindo..." : mode === "view" ? "Fechar PDF" : "Visualizar PDF"}</button>
          <button type="button" onClick={() => void window.operationsCafe.downloadReceivedContract({ id: contract.id })}>{contract.status === "SIGNED" ? "Baixar assinado" : "Baixar PDF"}</button>
          {contract.status === "SIGNED" ? <button type="button" onClick={() => void window.operationsCafe.downloadReceivedContract({ id: contract.id, version: "original" })}>Baixar original</button> : null}
          {contract.status !== "SIGNED" ? <button type="button" className="primary" disabled={busy !== null} onClick={() => void show("sign")}>{busy === "sign" ? "Abrindo..." : `Assinar com o certificado da ${entityLabel(contract.ownLegalEntityId)}`}</button> : null}
          <button type="button" onClick={() => setEditing((value) => !value)}>{editing ? "Cancelar edição" : "Editar dados"}</button>
          <button type="button" className="danger-action" onClick={() => void remove()}>Excluir</button>
          <button type="button" onClick={onBack}>Voltar à lista</button>
        </div>
        {editing ? (
          <div className="received-contracts__form">
            <label>Nossa empresa
              <select value={fields.ownLegalEntityId} disabled={contract.status === "SIGNED"} onChange={(event) => setFields({ ...fields, ownLegalEntityId: event.target.value })}>
                {ownEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.tradeName}</option>)}
              </select>
            </label>
            <label>Outra empresa<input value={fields.counterpartyName} onChange={(event) => setFields({ ...fields, counterpartyName: event.target.value })} /></label>
            <label>Número<input value={fields.contractNumber} onChange={(event) => setFields({ ...fields, contractNumber: event.target.value })} /></label>
            <label>Nome do contrato<input value={fields.title} onChange={(event) => setFields({ ...fields, title: event.target.value })} /></label>
            <label>Data<input type="date" value={fields.contractDate} onChange={(event) => setFields({ ...fields, contractDate: event.target.value })} /></label>
            <label className="received-contracts__wide">Observações<textarea rows={2} value={fields.notes} onChange={(event) => setFields({ ...fields, notes: event.target.value })} /></label>
            <div className="received-contracts__actions"><button type="button" className="primary" disabled={busy !== null} onClick={() => void save()}>Salvar</button></div>
          </div>
        ) : null}
      </AdminBlock>

      {mode === "sign" && pdf ? (
        <SignaturePlacer
          pdf={pdf}
          ownEntity={ownEntities.find((entity) => entity.id === contract.ownLegalEntityId) ?? null}
          onCancel={() => setMode("none")}
          onSign={async (pageIndex, rect) => {
            try {
              const signed = await window.operationsCafe.signReceivedContract({ id: contract.id, pageIndex, rect });
              setMode("none");
              setPdf(null);
              await onChange(signed);
              setMessage("Contrato assinado com o certificado digital. Use \"Baixar assinado\" para mandar à outra empresa.");
            } catch (error) {
              setMessage(`Erro: ${errorText(error, "falha ao assinar.")}`);
            }
          }}
        />
      ) : null}

      {mode === "view" && pdf ? <PdfViewer pdf={pdf} /> : null}

      <AdminBlock title="Notas fiscais ligadas">
        {detail.fiscalDocuments.length ? (
          <div className="ui-table-wrap">
            <table className="ui-table" data-no-site-total>
              <thead><tr><th>NF</th><th>Data</th><th>Empresa</th><th className="align-right">Valor</th><th /></tr></thead>
              <tbody>
                {detail.fiscalDocuments.map((document) => (
                  <tr key={document.id}>
                    <td><strong>{document.documentNumber}</strong></td>
                    <td>{formatDateBr(document.issueDate)}</td>
                    <td>{document.counterpartyName ?? "-"}</td>
                    <td className="align-right">{formatCurrencyFromCents(document.totalAmountCents)}</td>
                    <td><button type="button" onClick={() => void window.operationsCafe.unlinkReceivedContractFiscalDocument({ id: contract.id, fiscalDocumentId: document.id }).then(onChange)}>Tirar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Nenhuma nota ligada a este contrato.</p>}
        <form className="received-contracts__toolbar" onSubmit={(event) => { event.preventDefault(); void searchNotes(); }}>
          <input placeholder="Número da nota para ligar" value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} />
          <button type="submit">Buscar nota</button>
        </form>
        {noteResults.length ? (
          <ul className="received-contracts__note-results">
            {noteResults.map((document) => (
              <li key={document.id}>
                <span>NF {document.documentNumber} · {formatDateBr(document.issueDate)} · {formatCurrencyFromCents(document.totalAmountCents)}</span>
                <button type="button" disabled={detail.fiscalDocuments.some((item) => item.id === document.id)} onClick={() => void linkNote(document.id)}>Ligar</button>
              </li>
            ))}
          </ul>
        ) : null}
      </AdminBlock>
    </>
  );
}

// Mostra todas as paginas do PDF (so leitura).
export function PdfViewer({ pdf }: { pdf: PdfDocumentProxy }): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = "";
    let cancelled = false;
    void (async () => {
      for (let index = 0; index < pdf.numPages && !cancelled; index += 1) {
        const canvas = document.createElement("canvas");
        container.appendChild(canvas);
        await renderPdfPage(pdf, index, canvas, Math.min(1.4, (container.clientWidth - 8) / 600));
      }
    })();
    return () => { cancelled = true; };
  }, [pdf]);
  return <AdminBlock title="Visualizar PDF"><div ref={containerRef} className="received-contracts__viewer" /></AdminBlock>;
}

// Escolha do local do carimbo: pagina + quadro arrastavel/redimensionavel. O
// site sugere o local procurando o nome/CNPJ da nossa empresa no texto do PDF.
export function SignaturePlacer({ pdf, ownEntity, onCancel, onSign }: {
  pdf: PdfDocumentProxy;
  ownEntity: LegalEntity | null;
  onCancel: () => void;
  onSign: (pageIndex: number, rect: { x: number; y: number; width: number; height: number }) => Promise<void>;
}): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  // Fica nulo ate a sugestao chegar: desenha direto a pagina sugerida.
  const [pageIndex, setPageIndex] = useState<number | null>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [viewportInfo, setViewportInfo] = useState<Awaited<ReturnType<typeof renderPdfPage>> | null>(null);
  const [hint, setHint] = useState("");
  const [signing, setSigning] = useState(false);
  const suggestedRef = useRef<Awaited<ReturnType<typeof suggestSignatureArea>> | null>(null);

  // Sugestao inicial (uma vez): pagina e quadro.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const suggestion = await suggestSignatureArea(pdf, { legalName: ownEntity?.legalName ?? "", tradeName: ownEntity?.tradeName ?? "", cnpj: ownEntity?.cnpj ?? "" });
      if (cancelled) return;
      suggestedRef.current = suggestion;
      setHint(suggestion.reason);
      setPageIndex(suggestion.pageIndex);
    })();
    return () => { cancelled = true; };
  }, [pdf, ownEntity]);

  // Desenha a pagina e posiciona o quadro (sugerido ou padrao).
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || pageIndex === null) return;
    let cancelled = false;
    setBox(null);
    void (async () => {
      let info: Awaited<ReturnType<typeof renderPdfPage>>;
      try {
        info = await renderPdfPage(pdf, pageIndex, canvas, Math.min(1.5, (wrap.clientWidth - 8) / 600));
      } catch {
        return; // desenho cancelado (troca de pagina)
      }
      if (cancelled) return;
      setViewportInfo(info);
      const suggestion = suggestedRef.current;
      const pdfRect = suggestion && suggestion.pageIndex === pageIndex ? suggestion.rect : { x: info.pdfWidth - 245, y: 50, width: 210, height: 66 };
      setBox(info.toCanvasBox(pdfRect));
    })();
    return () => { cancelled = true; };
  }, [pdf, pageIndex]);

  const drag = (kind: "move" | "resize") => (event: React.PointerEvent) => {
    event.preventDefault();
    if (!box || !canvasRef.current) return;
    const start = { x: event.clientX, y: event.clientY, box: { ...box } };
    const bounds = { width: canvasRef.current.clientWidth, height: canvasRef.current.clientHeight };
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (kind === "move") {
        setBox({ ...start.box, left: Math.max(0, Math.min(bounds.width - start.box.width, start.box.left + dx)), top: Math.max(0, Math.min(bounds.height - start.box.height, start.box.top + dy)) });
      } else {
        setBox({ ...start.box, width: Math.max(110, Math.min(bounds.width - start.box.left, start.box.width + dx)), height: Math.max(44, Math.min(bounds.height - start.box.top, start.box.height + dy)) });
      }
    };
    const onUp = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  async function sign(): Promise<void> {
    if (!box || !viewportInfo || pageIndex === null) return;
    setSigning(true);
    try {
      await onSign(pageIndex, viewportInfo.toPdfRect(box));
    } finally {
      setSigning(false);
    }
  }

  return (
    <AdminBlock title="Local da assinatura">
      <p className="muted">{hint || "Procurando o local da assinatura..."} Arraste o quadro verde para o lugar certo e puxe o canto para mudar o tamanho.</p>
      <div className="received-contracts__toolbar">
        <button type="button" disabled={pageIndex === null || pageIndex === 0} onClick={() => setPageIndex((value) => (value ?? 0) - 1)}>← Página anterior</button>
        <span>{pageIndex === null ? "Procurando..." : `Página ${pageIndex + 1} de ${pdf.numPages}`}</span>
        <button type="button" disabled={pageIndex === null || pageIndex >= pdf.numPages - 1} onClick={() => setPageIndex((value) => (value ?? 0) + 1)}>Próxima página →</button>
        <button type="button" className="primary" disabled={!box || signing} onClick={() => void sign()}>{signing ? "Assinando..." : "Assinar aqui"}</button>
        <button type="button" disabled={signing} onClick={onCancel}>Cancelar</button>
      </div>
      <div ref={wrapRef} className="received-contracts__placer">
        <div className="received-contracts__page">
          <canvas ref={canvasRef} />
          {box ? (
            <div className="received-contracts__stamp" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} onPointerDown={drag("move")}>
              <strong>Assinado digitalmente por</strong>
              <span>{ownEntity?.legalName ?? ownEntity?.tradeName ?? "Nossa empresa"}</span>
              <span className="received-contracts__stamp-link">Verifique em validar.iti.gov.br</span>
              <span className="received-contracts__stamp-resize" onPointerDown={(event) => { event.stopPropagation(); drag("resize")(event); }} />
            </div>
          ) : null}
        </div>
      </div>
    </AdminBlock>
  );
}

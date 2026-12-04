import { calculateCommercialDiscount } from "../../../shared/utils/commercialDiscount";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "../../design-system";
import { requestDecision } from "../../utils/dialogs";

type WebWindow = Window & { graobaseDiscountLetters?: (payload: unknown) => Promise<unknown> };
export function queryDiscountLetters<T>(payload: object): Promise<T> {
  const invoke = (window as WebWindow).graobaseDiscountLetters;
  return invoke ? invoke(payload) as Promise<T> : Promise.reject(new Error("Disponível no site do GrãoBase."));
}

interface Party { legalName: string; cnpj: string; address: string }
interface Note {
  id: string;
  number: string;
  series: string;
  issueDate?: string;
  products?: string[];
  netWeightKg?: string;
  issuer: Party;
  recipient: Party;
  milliSacks: number;
  originalCents: number;
  previousDiscountCents: number;
}
interface Confirmation { id: string; number: string }
interface SelectedNote { id: string; quantity: string; allocation: string }
interface Form {
  notes: SelectedNote[];
  grantorCnpj: string;
  issuePlace: string;
  externalReferences: string;
  confirmationIds: string[];
  mode: "PER_SACK" | "TOTAL";
  amount: string;
  reasons: string[];
  explanation: string;
  application: string;
  applicationDetails: string;
  bilateral: boolean;
  showAmounts: boolean;
}
interface Draft {
  notes: { id: string; coveredMilliSacks?: number; allocatedCents?: number }[];
  grantorCnpj: string;
  issuePlace?: string;
  externalReferences: string[];
  confirmationIds: string[];
  amount: { mode: "TOTAL"; totalCents: number } | { mode: "PER_SACK"; centsPerSack: number };
  reasons: string[];
  explanation?: string;
  application: string;
  applicationDetails?: string;
  bilateral: boolean;
  showAmounts: boolean;
}

export interface DiscountLetterSummary {
  id: string;
  sequence_number: string | null;
  issue_date: string | null;
  status: string;
  total_cents: string;
  linked_cents: string;
  reason_codes: string[];
  prepared: { grantor: Party; beneficiary: Party; references: string[]; notes: { number: string }[];
    totals: { originalCents: number; previousDiscountCents: number; adjustedCents: number } };
}

interface Detail {
  id: string;
  status: string;
  sequence_number: string | null;
  application_status: string;
  document_snapshot: { draft: Draft; prepared: DiscountLetterSummary["prepared"] };
  attachments: { id: string; file_name: string }[];
  history: { event: string; occurred_at: string; details: { reason?: string } }[];
}

const empty: Form = {
  notes: [], grantorCnpj: "", issuePlace: "", externalReferences: "", confirmationIds: [],
  mode: "TOTAL", amount: "", reasons: [], explanation: "", application: "BALANCE",
  applicationDetails: "", bilateral: false, showAmounts: true
};

const reasons = {
  WEIGHT: "Divergência de peso", QUALITY: "Divergência de qualidade", CLASSIFICATION: "Divergência de classificação",
  SCREEN: "Divergência de peneira", TYPE: "Divergência de tipo ou bebida", HUMIDITY: "Umidade acima do acordado",
  IMPURITIES: "Impurezas", DAMAGE: "Avaria na mercadoria", RENEGOTIATION: "Renegociação comercial",
  FINANCIAL: "Desconto financeiro", OTHER: "Outros"
};
const statuses: Record<string, string> = {
  DRAFT: "Rascunho", AWAITING_SIGNATURE: "Aguardando assinatura", PARTIALLY_SIGNED: "Parcialmente assinada",
  FORMALIZED: "Formalizada", CANCELED: "Cancelada"
};
const applicationStatuses = {
  PENDING: "Pendente de aplicação", PARTIALLY_APPLIED: "Parcialmente aplicado", APPLIED: "Aplicado integralmente",
  REFUNDED: "Restituído", TO_BE_AGREED: "A combinar"
};
const applications = {
  BALANCE: "Abatimento do saldo a pagar", INSTALLMENT: "Abatimento em parcela específica",
  FUTURE_OPERATION: "Compensação em operação futura", REFUND: "Restituição financeira", TO_BE_AGREED: "A combinar",
  OTHER: "Outros"
};
export const formatDiscountMoney = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
export const discountStatusLabel = (status: string) => statuses[status] ?? status;
export const discountDateBr = (value?: string | null) => value ? value.slice(0, 10).split("-").reverse().join("/") : "";
export const discountNumber = (number: string | null) => number ? `DES-${number.padStart(4, "0")}` : "Rascunho";

function scaled(value: string, digits: number): number {
  const match = /^(\d+)(?:[,.](\d+))?$/.exec(value.trim());
  if (!match || (match[2]?.length ?? 0) > digits) throw new Error(`Informe um valor com até ${digits} casas decimais.`);
  const result = Number(match[1] + (match[2] ?? "").padEnd(digits, "0"));
  if (!Number.isSafeInteger(result)) throw new Error("Valor fora do limite permitido.");
  return result;
}

function toDraft(form: Form): Draft {
  const amount = scaled(form.amount, 2);
  return {
    notes: form.notes.map((note) => ({ id: note.id,
      coveredMilliSacks: note.quantity ? scaled(note.quantity, 3) : undefined,
      // Rateio manual so faz sentido com mais de uma nota; com uma, a nota leva o desagio inteiro.
      allocatedCents: note.allocation && form.notes.length > 1 ? scaled(note.allocation, 2) : undefined })),
    grantorCnpj: form.grantorCnpj, issuePlace: form.issuePlace || undefined,
    externalReferences: form.externalReferences.split(/[\n;,]+/).map((reference) => reference.trim()).filter(Boolean),
    confirmationIds: form.confirmationIds, amount: form.mode === "TOTAL" ? { mode: "TOTAL", totalCents: amount } : { mode: "PER_SACK", centsPerSack: amount },
    reasons: form.reasons, explanation: form.explanation || undefined, application: form.application,
    applicationDetails: form.applicationDetails || undefined, bilateral: form.bilateral, showAmounts: form.showAmounts
  };
}

function fromDraft(draft: Draft): Form {
  return {
    ...draft, notes: draft.notes.map((note) => ({ id: note.id,
      quantity: note.coveredMilliSacks === undefined ? "" : String(note.coveredMilliSacks / 1000),
      allocation: note.allocatedCents === undefined ? "" : (note.allocatedCents / 100).toFixed(2) })),
    issuePlace: draft.issuePlace ?? "", explanation: draft.explanation ?? "", applicationDetails: draft.applicationDetails ?? "",
    externalReferences: draft.externalReferences.join("; "), mode: draft.amount.mode,
    amount: ((draft.amount.mode === "TOTAL" ? draft.amount.totalCents : draft.amount.centsPerSack) / 100).toFixed(2)
  };
}

function readFileBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}

export async function downloadDiscountPdf(id: string, filename: string) {
  const bytes = await queryDiscountLetters<Uint8Array>({ action: "pdf", id });
  downloadFile(bytes, `${filename}.pdf`, "application/pdf");
}

function downloadFile(bytes: Uint8Array, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function DiscountLettersPage({ initialNote }: { initialNote: string | null }) {
  const [letters, setLetters] = useState<DiscountLetterSummary[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<Form | null>(() => initialNote ? { ...empty, notes: [{ id: initialNote, quantity: "", allocation: "" }] } : null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [confirmationOptions, setConfirmationOptions] = useState<Confirmation[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [reasonFilter, setReasonFilter] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [noteSearch, setNoteSearch] = useState("");
  const [noteFilters, setNoteFilters] = useState({ from: "", to: "", cents: "", sacks: "" });
  const [confirmationSearch, setConfirmationSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const previewRef = useRef<HTMLElement>(null);
  // O aviso de erro aparece perto de onde a pessoa esta (dentro do formulario
  // quando ele esta aberto) e rola ate ficar visivel: antes ficava no topo e o
  // botao parecia nao fazer nada.
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [error]);
  useEffect(() => { if (previewUrl) previewRef.current?.scrollIntoView({ block: "start" }); }, [previewUrl]);

  useEffect(() => {
    if (!preview) { setPreviewUrl(""); return; }
    const url = URL.createObjectURL(new Blob([preview as BlobPart], { type: "application/pdf" }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);

  useEffect(() => {
    let active = true;
    queryDiscountLetters<DiscountLetterSummary[]>({ action: "list" }).then((items) => {
      if (active) setLetters(items);
    }).catch((cause: Error) => { if (active) setError(cause.message); });
    if (initialNote) queryDiscountLetters<Note[]>({ action: "notes", ids: [initialNote] }).then((items) => {
      if (active) setNotes(items);
    }).catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [initialNote]);

  async function execute(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  const refresh = async () => setLetters(await queryDiscountLetters({ action: "list" }));
  async function open(id: string) {
    const result = await queryDiscountLetters<Detail>({ action: "detail", id });
    setDetail(result);
    setForm(result.status === "DRAFT" ? fromDraft(result.document_snapshot.draft) : null);
    setCancelReason(null);
    setPreview(null);
    if (result.status === "DRAFT") {
      setNotes(await queryDiscountLetters({ action: "notes", ids: result.document_snapshot.draft.notes.map(({ id: noteId }) => noteId) }));
    }
  }
  function update(values: Partial<Form>) {
    setForm((current) => current && { ...current, ...values });
    setPreview(null);
  }
  let totals: ReturnType<typeof calculateCommercialDiscount> | undefined;
  if (form?.amount && form.notes.length) {
    try {
      const draft = toDraft(form);
      const lines = draft.notes.flatMap((line) => {
        const source = notes.find(({ id }) => id === line.id);
        return source ? [{ id: source.id, originalCents: source.originalCents, availableMilliSacks: source.milliSacks,
          coveredMilliSacks: line.coveredMilliSacks ?? source.milliSacks, previousDiscountCents: source.previousDiscountCents,
          allocatedCents: line.allocatedCents }] : [];
      });
      if (lines.length === draft.notes.length) totals = calculateCommercialDiscount(lines, draft.amount);
    } catch { /* A API apresenta a validação quando o usuário solicita a prévia. */ }
  }
  const firstNote = notes.find(({ id }) => id === form?.notes[0]?.id);
  const firstParties = firstNote ? [firstNote.issuer, firstNote.recipient] : [];
  const counterparty = firstParties.find((party) => party.cnpj !== form?.grantorCnpj);
  const filtered = letters.filter((letter) => (!filter || filter === letter.status) &&
    (!reasonFilter || letter.reason_codes.includes(reasonFilter)) &&
    (!periodStart || (letter.issue_date ?? "") >= periodStart) &&
    (!periodEnd || Boolean(letter.issue_date && letter.issue_date <= periodEnd)) &&
    [discountNumber(letter.sequence_number), letter.prepared.grantor.legalName, letter.prepared.beneficiary.legalName,
      ...letter.prepared.references, ...letter.prepared.notes.map((note) => note.number)].join(" ")
      .toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  const save = () => execute(async () => {
    if (!form) return;
    const saved = await queryDiscountLetters<{ id: string }>({ action: "save", id: detail?.id, draft: toDraft(form) });
    await open(saved.id);
    await refresh();
  });

  return <section className="content-section discount-letters">
    <PageHeader eyebrow="Comercial" title="Cartas de Deságio" description="Abatimento combinado sobre notas fiscais: monte a carta, emita para assinatura e acompanhe a aplicação."
      actions={<button type="button" disabled={busy} onClick={() => void execute(async () => {
        setDetail(null); setForm(empty); setPreview(null); setCancelReason(null);
        setNotes(await queryDiscountLetters({ action: "notes" }));
      })}>Nova carta</button>} />
    {error && !form && <p ref={errorRef} role="alert" className="discount-error">{error}</p>}
    <section className="panel discount-panel" aria-label="Cartas cadastradas">
      <div className="discount-fields">
        <label>Pesquisar cartas<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Número, empresa, nota ou fechamento" /></label>
        <label>Situação<select value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="">Todas</option>{Object.entries(statuses).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></label>
      </div>
      <details>
        <summary>Filtrar por período e motivo</summary>
        <div className="discount-fields">
          <label>Emissão a partir de<input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label>
          <label>Emissão até<input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label>
          <label>Motivo<select value={reasonFilter} onChange={(event) => setReasonFilter(event.target.value)}>
            <option value="">Todos</option>{Object.entries(reasons).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
        </div>
      </details>
      {filtered.length === 0 ? <p>Nenhuma carta encontrada.</p> : <ul className="discount-list">
        {filtered.map((letter) => <li key={letter.id}>
          <button type="button" disabled={busy} onClick={() => void execute(() => open(letter.id))}>{discountNumber(letter.sequence_number)}</button>
          <span>{letter.prepared.grantor.legalName} → {letter.prepared.beneficiary.legalName}<small>{letter.issue_date ? discountDateBr(letter.issue_date) : "Sem emissão"} · NF {letter.prepared.notes.map((note) => note.number).join(", ")}</small></span>
          <strong>{formatDiscountMoney(Number(letter.total_cents))}</strong><span>{discountStatusLabel(letter.status)}</span>
        </li>)}
      </ul>}
    </section>
    {form && <form className="panel discount-panel" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h2>{detail ? "Editar rascunho" : "Nova carta"}</h2>
      <fieldset disabled={busy}>
        <legend>Notas fiscais</legend>
        <div className="discount-fields">
          <label>Número, chave, empresa ou produto<input value={noteSearch} onChange={(event) => setNoteSearch(event.target.value)} /></label>
          <button type="button" onClick={() => void execute(async () => {
            const found = await queryDiscountLetters<Note[]>({ action: "notes", search: noteSearch,
              noteDateFrom: noteFilters.from || undefined, noteDateTo: noteFilters.to || undefined,
              noteMinCents: noteFilters.cents ? scaled(noteFilters.cents, 2) : undefined,
              noteMinMilliSacks: noteFilters.sacks ? scaled(noteFilters.sacks, 3) : undefined });
            setNotes((current) => [...new Map([...found, ...current.filter((note) => form.notes.some(({ id }) => id === note.id))].map((note) => [note.id, note])).values()]);
          })}>Buscar notas</button>
        </div>
        <details>
          <summary>Filtrar notas por data, valor e sacas</summary>
          <div className="discount-fields">
            <label>Data inicial da nota<input type="date" value={noteFilters.from} onChange={(event) => setNoteFilters({ ...noteFilters, from: event.target.value })} /></label>
            <label>Data final da nota<input type="date" value={noteFilters.to} onChange={(event) => setNoteFilters({ ...noteFilters, to: event.target.value })} /></label>
            <label>Valor mínimo em R$<input inputMode="decimal" value={noteFilters.cents} onChange={(event) => setNoteFilters({ ...noteFilters, cents: event.target.value })} /></label>
            <label>Mínimo de sacas<input inputMode="decimal" value={noteFilters.sacks} onChange={(event) => setNoteFilters({ ...noteFilters, sacks: event.target.value })} /></label>
          </div>
        </details>
        <div className="discount-note-list">
          {notes.map((note) => {
            const entry = form.notes.find(({ id }) => id === note.id);
            return <div key={note.id} className="discount-note">
              <label><input type="checkbox" checked={Boolean(entry)} onChange={(event) => update({ notes: event.target.checked
                ? [...form.notes, { id: note.id, quantity: "", allocation: "" }]
                : form.notes.filter(({ id }) => id !== note.id), grantorCnpj: form.notes.length <= 1 && !event.target.checked ? "" : form.grantorCnpj })} />
                NF {note.number} · {note.issuer.legalName} → {note.recipient.legalName} · {note.milliSacks / 1000} sc · {formatDiscountMoney(note.originalCents)}</label>
              {(note.issueDate || note.products?.length || note.netWeightKg) && <small>{[discountDateBr(note.issueDate), note.products?.join(", "), note.netWeightKg && `${note.netWeightKg} kg`].filter(Boolean).join(" · ")}</small>}
              {entry && <div className="discount-fields">
                <label>Sacas abrangidas<input inputMode="decimal" placeholder={String(note.milliSacks / 1000)} value={entry.quantity} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, quantity: event.target.value } : line) })} /></label>
                {form.notes.length > 1 && <label>Rateio desta nota em R$ (opcional)<input inputMode="decimal" placeholder="Proporcional" value={entry.allocation} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, allocation: event.target.value } : line) })} /></label>}
              </div>}
            </div>;
          })}
        </div>
        <div className="discount-fields">
          <label>Concedente<select required value={form.grantorCnpj} onChange={(event) => update({ grantorCnpj: event.target.value })}>
            <option value="">Confirme a empresa</option>{firstParties.map((party) => <option key={party.cnpj} value={party.cnpj}>{party.legalName} · {party.cnpj}</option>)}
          </select></label>
          {form.grantorCnpj && counterparty && <p>Beneficiária <strong>{counterparty.legalName}</strong><small>{counterparty.cnpj} · {counterparty.address}</small></p>}
          <label>Local de emissão<input value={form.issuePlace} placeholder="Município da concedente" onChange={(event) => update({ issuePlace: event.target.value })} /></label>
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Abatimento</legend>
        <div className="discount-fields">
          <label>Modalidade<select value={form.mode} onChange={(event) => update({ mode: event.target.value as Form["mode"] })}>
            <option value="TOTAL">Valor total</option><option value="PER_SACK">Por saca</option>
          </select></label>
          <label>{form.mode === "TOTAL" ? "Valor total em R$" : "Valor por saca em R$"}<input required inputMode="decimal" value={form.amount} onChange={(event) => update({ amount: event.target.value })} /></label>
          <label>Aplicação<select value={form.application} onChange={(event) => update({ application: event.target.value })}>
            {Object.entries(applications).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
          <label>Assinaturas<select value={form.bilateral ? "both" : "grantor"} onChange={(event) => update({ bilateral: event.target.value === "both" })}>
            <option value="grantor">Somente concedente</option><option value="both">Concedente e beneficiária</option>
          </select></label>
        </div>
        <div className="discount-reasons" aria-label="Motivos do deságio">{Object.entries(reasons).map(([code, label]) =>
          <label key={code}><input type="checkbox" checked={form.reasons.includes(code)} onChange={(event) => update({ reasons: event.target.checked
            ? [...form.reasons, code] : form.reasons.filter((reason) => reason !== code) })} />{label}</label>
        )}</div>
        {form.reasons.includes("WEIGHT") && <p>Divergências de peso podem exigir análise fiscal pelo contador.</p>}
        <div className="discount-fields">
          <label>Descrição complementar<textarea required={form.reasons.includes("OTHER")} value={form.explanation} onChange={(event) => update({ explanation: event.target.value })} /></label>
          <label>Detalhes da aplicação<textarea required={form.application === "OTHER"} value={form.applicationDetails} onChange={(event) => update({ applicationDetails: event.target.value })} /></label>
        </div>
        <label><input type="checkbox" checked={form.showAmounts} onChange={(event) => update({ showAmounts: event.target.checked })} /> Incluir demonstrativo no PDF</label>
      </fieldset>
      {totals && <dl className="discount-totals">
        <div><dt>Valor das notas</dt><dd>{formatDiscountMoney(totals.originalCents)}</dd></div>
        <div><dt>Deságios já reservados</dt><dd>{formatDiscountMoney(totals.previousDiscountCents)}</dd></div>
        <div><dt>Deságio desta carta</dt><dd>{formatDiscountMoney(totals.totalCents)}</dd></div>
        <div><dt>Valor comercial ajustado</dt><dd>{formatDiscountMoney(totals.adjustedCents)}</dd></div>
      </dl>}
      <details>
        <summary>Referências comerciais opcionais</summary>
        <div className="discount-fields">
          <label>Fechamentos externos<input value={form.externalReferences} placeholder="Separe os números por ponto e vírgula" onChange={(event) => update({ externalReferences: event.target.value })} /></label>
          <label>Número da confirmação<input value={confirmationSearch} onChange={(event) => setConfirmationSearch(event.target.value)} /></label>
          <button type="button" disabled={busy} onClick={() => void execute(async () => setConfirmationOptions(await queryDiscountLetters({ action: "confirmations", search: confirmationSearch })))}>Buscar confirmações</button>
        </div>
        {confirmationOptions.map((confirmation) => <label key={confirmation.id}><input type="checkbox" checked={form.confirmationIds.includes(confirmation.id)} onChange={(event) => update({ confirmationIds: event.target.checked
          ? [...form.confirmationIds, confirmation.id] : form.confirmationIds.filter((id) => id !== confirmation.id) })} /> {confirmation.number}</label>)}
        {form.confirmationIds.length > 0 && <p>{form.confirmationIds.length} confirmação(ões) selecionada(s)</p>}
      </details>
      {error && <p ref={errorRef} role="alert" className="discount-error">{error}</p>}
      <div className="discount-actions">
        <button disabled={busy} type="submit">Salvar rascunho</button>
        <button disabled={busy} type="button" onClick={() => void execute(async () => setPreview(await queryDiscountLetters({ action: "preview", id: detail?.id, draft: toDraft(form) })))}>Visualizar PDF</button>
        {detail && <button disabled={busy} type="button" onClick={() => void execute(async () => {
          if (!await requestDecision({ title: "Excluir rascunho", message: "O rascunho e seus anexos serão apagados. Esta ação não pode ser desfeita." })) return;
          await queryDiscountLetters({ action: "deleteDraft", id: detail.id });
          setDetail(null); setForm(null); setPreview(null); await refresh();
        })}>Excluir rascunho</button>}
        {detail && <button disabled={busy} type="button" onClick={() => void execute(async () => {
          await queryDiscountLetters({ action: "save", id: detail.id, draft: toDraft(form) });
          await queryDiscountLetters({ action: "issue", id: detail.id });
          await open(detail.id); await refresh();
        })}>Emitir para assinatura</button>}
      </div>
    </form>}
    {detail && <section className="panel discount-panel">
      <h2>{discountNumber(detail.sequence_number)} · {discountStatusLabel(detail.status)}</h2>
      <div className="discount-actions">
        {detail.sequence_number && <>
          <button disabled={busy} type="button" onClick={() => void execute(async () => setPreview(await queryDiscountLetters({ action: "pdf", id: detail.id })))}>Visualizar PDF emitido</button>
          <button disabled={busy} type="button" onClick={() => void execute(() => downloadDiscountPdf(detail.id, discountNumber(detail.sequence_number)))}>Baixar PDF</button>
        </>}
        {["AWAITING_SIGNATURE", "PARTIALLY_SIGNED"].includes(detail.status) && <>
          <button disabled={busy} type="button" onClick={() => void execute(async () => {
            await queryDiscountLetters({ action: "sign", id: detail.id }); await open(detail.id); await refresh();
          })}>Assinar com certificado A1</button>
          <button disabled={busy} type="button" onClick={() => void execute(async () => {
            await queryDiscountLetters({ action: "forward", id: detail.id }); await open(detail.id);
          })}>Encaminhar para assinatura</button>
          <label className="discount-upload">Importar PDF assinado pela outra parte
            <input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void execute(async () => {
                if (file.size > 10_485_760) throw new Error("O PDF deve ter até 10 MB.");
                const result = await queryDiscountLetters<{ digitalSignatures: number }>({ action: "importSigned", id: detail.id, fileName: file.name, base64: await readFileBase64(file) });
                await open(detail.id); await refresh();
                if (!result.digitalSignatures) setError("PDF importado sem assinatura digital (assinatura à mão ou escaneada). Confira o documento.");
              });
            }} />
          </label>
        </>}
        <button disabled={busy} type="button" onClick={() => void execute(async () => {
          const result = await queryDiscountLetters<{ id: string }>({ action: "duplicate", id: detail.id });
          await open(result.id); await refresh();
        })}>Duplicar</button>
        {!["CANCELED", "FORMALIZED"].includes(detail.status) && <button disabled={busy} type="button" onClick={() => setCancelReason("")}>Cancelar carta</button>}
      </div>
      {cancelReason !== null && <form onSubmit={(event) => {
        event.preventDefault();
        void execute(async () => {
          await queryDiscountLetters({ action: "cancel", id: detail.id, reason: cancelReason }); await open(detail.id); await refresh();
        });
      }}>
        <label>Justificativa<textarea required value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} /></label>
        <p>O cancelamento interno preserva o PDF e o histórico do documento.</p>
        <button disabled={busy} type="submit">Confirmar cancelamento</button>
      </form>}
      {detail.status === "FORMALIZED" && <label>Situação da aplicação
        <select disabled={busy} value={detail.application_status} onChange={(event) => {
          const applicationStatus = event.target.value;
          void execute(async () => {
            await queryDiscountLetters({ action: "applicationStatus", id: detail.id, applicationStatus });
            await open(detail.id);
          });
        }}>
          {Object.entries(applicationStatuses).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>}
      <h3>Anexos</h3>
      {detail.status === "DRAFT" && <label>Adicionar PDF, PNG ou JPEG
        <input type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void execute(async () => {
            if (file.size > 10_485_760) throw new Error("O anexo deve ter até 10 MB.");
            const base64 = await readFileBase64(file);
            await queryDiscountLetters({ action: "attach", id: detail.id, fileName: file.name, base64 });
            const refreshed = await queryDiscountLetters<Detail>({ action: "detail", id: detail.id });
            setDetail(refreshed);
          });
        }} />
      </label>}
      {detail.attachments.length > 0 && <ul>{detail.attachments.map((file) => <li key={file.id}>
        <button type="button" disabled={busy} onClick={() => void execute(async () => {
          const attachment = await queryDiscountLetters<{ bytes: Uint8Array; name: string }>({ action: "attachment", id: detail.id, attachmentId: file.id });
          downloadFile(attachment.bytes, attachment.name);
        })}>{file.file_name}</button>
      </li>)}</ul>}
      <h3>Histórico</h3>
      <ul>{detail.history.map((event, index) => <li key={`${event.occurred_at}-${index}`}>{new Date(event.occurred_at).toLocaleString("pt-BR")} · {event.event}{event.details.reason && ` · ${event.details.reason}`}</li>)}</ul>
    </section>}
    {previewUrl && <section ref={previewRef} className="panel discount-panel discount-preview-panel">
      <div className="discount-heading"><h2>Visualização da carta</h2><button type="button" onClick={() => setPreview(null)}>Fechar visualização</button></div>
      <a href={previewUrl} target="_blank" rel="noreferrer">Abrir PDF em outra aba</a>
      <iframe className="discount-preview" src={previewUrl} title="PDF da Carta de Deságio" />
    </section>}
  </section>;
}

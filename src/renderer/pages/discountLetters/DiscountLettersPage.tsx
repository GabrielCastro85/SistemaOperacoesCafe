import { calculateCommercialDiscount } from "../../../shared/utils/commercialDiscount";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, EmptyState, PageHeader } from "../../design-system";
import type { StatusTone } from "../../types/ui";
import { requestDecision } from "../../utils/dialogs";
import { ReceivedDiscountLetters } from "./ReceivedDiscountLetters";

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
// Carta preenchida a mao (sem nota do sistema).
interface ManualCounterparty { legalName: string; taxId: string; stateRegistration: string; address: string; city: string; state: string }
interface ManualNoteForm { id: string; number: string; series: string; accessKey: string; issueDate: string; sacks: string; value: string }
interface ManualForm { counterparty: ManualCounterparty; notes: ManualNoteForm[] }
interface ManualDraft {
  counterparty: { legalName: string; taxId: string; stateRegistration?: string; address: string; city: string; state: string };
  notes: { id: string; number: string; series: string; accessKey?: string; issueDate?: string; milliSacks: number; originalCents: number }[];
}
interface Form {
  manual: ManualForm | null;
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
  manual?: ManualDraft;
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
  manual: null, notes: [], grantorCnpj: "", issuePlace: "", externalReferences: "", confirmationIds: [],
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
const statusTones: Record<string, StatusTone> = {
  DRAFT: "neutral", AWAITING_SIGNATURE: "warning", PARTIALLY_SIGNED: "info", FORMALIZED: "success", CANCELED: "danger"
};
const formatSacks = (milliSacks: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(milliSacks / 1000);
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

const onlyDigits = (value: string) => value.replace(/\D/g, "");
const newManualNote = (): ManualNoteForm => ({ id: crypto.randomUUID(), number: "", series: "", accessKey: "", issueDate: "", sacks: "", value: "" });
function quietScaled(value: string, digits: number): number {
  try { return value.trim() ? scaled(value, digits) : 0; } catch { return 0; }
}

function toManualDraft(manual: ManualForm): ManualDraft {
  const { counterparty } = manual;
  return {
    counterparty: { legalName: counterparty.legalName.trim(), taxId: onlyDigits(counterparty.taxId),
      stateRegistration: counterparty.stateRegistration.trim() || undefined, address: counterparty.address.trim(),
      city: counterparty.city.trim(), state: counterparty.state.trim().toUpperCase() },
    notes: manual.notes.map((note, index) => {
      if (!note.sacks.trim() || !note.value.trim()) throw new Error(`Informe as sacas e o valor da nota ${note.number || index + 1}.`);
      return { id: note.id, number: note.number.trim(), series: note.series.trim(),
        accessKey: onlyDigits(note.accessKey) || undefined, issueDate: note.issueDate || undefined,
        milliSacks: scaled(note.sacks, 3), originalCents: scaled(note.value, 2) };
    })
  };
}

function toDraft(form: Form): Draft {
  const amount = scaled(form.amount, 2);
  return {
    manual: form.manual ? toManualDraft(form.manual) : undefined,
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
  const manual: ManualForm | null = draft.manual ? {
    counterparty: { ...draft.manual.counterparty, stateRegistration: draft.manual.counterparty.stateRegistration ?? "" },
    notes: draft.manual.notes.map((note) => ({ id: note.id, number: note.number, series: note.series, accessKey: note.accessKey ?? "",
      issueDate: note.issueDate ?? "", sacks: String(note.milliSacks / 1000), value: (note.originalCents / 100).toFixed(2) }))
  } : null;
  return {
    ...draft, manual, notes: draft.notes.map((note) => ({ id: note.id,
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
  // "Emitidas" sao as cartas que nos montamos; "Recebidas" sao as que outra
  // empresa emitiu para nos e que so assinamos e guardamos.
  const [tab, setTab] = useState<"issued" | "received">("issued");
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
  const [listFiltersOpen, setListFiltersOpen] = useState(false);
  const [noteFiltersOpen, setNoteFiltersOpen] = useState(false);
  const [notesSearched, setNotesSearched] = useState(false);
  const [ownCompany, setOwnCompany] = useState<Party | null>(null);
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
  // Ao abrir uma carta ou a nova carta, rola ate ela (ficava escondida abaixo da lista).
  const focusRef = useRef<HTMLElement | null>(null);
  const focusKey = form ? `form:${detail?.id ?? "new"}` : detail ? `detail:${detail.id}` : "";
  useEffect(() => { if (focusKey) focusRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [focusKey]);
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
  async function ensureOwnCompany() {
    if (!ownCompany) setOwnCompany(await queryDiscountLetters<Party>({ action: "issuer" }));
  }
  async function open(id: string) {
    const result = await queryDiscountLetters<Detail>({ action: "detail", id });
    setDetail(result);
    setForm(result.status === "DRAFT" ? fromDraft(result.document_snapshot.draft) : null);
    setCancelReason(null);
    setPreview(null);
    if (result.status === "DRAFT" && result.document_snapshot.draft.manual) await ensureOwnCompany();
    else if (result.status === "DRAFT") {
      setNotes(await queryDiscountLetters({ action: "notes", ids: result.document_snapshot.draft.notes.map(({ id: noteId }) => noteId) }));
    }
  }
  function update(values: Partial<Form>) {
    setForm((current) => current && { ...current, ...values });
    setPreview(null);
  }
  const manualParty: Party | null = form?.manual ? {
    legalName: form.manual.counterparty.legalName.trim(), cnpj: onlyDigits(form.manual.counterparty.taxId),
    address: [form.manual.counterparty.address, [form.manual.counterparty.city, form.manual.counterparty.state.toUpperCase()].filter(Boolean).join(" / ")].filter(Boolean).join(", ")
  } : null;
  const sourceNotes: Note[] = form?.manual
    ? (ownCompany && manualParty ? form.manual.notes.map((note) => ({ id: note.id, number: note.number || "—", series: note.series,
      issueDate: note.issueDate || undefined, issuer: ownCompany, recipient: manualParty,
      milliSacks: quietScaled(note.sacks, 3), originalCents: quietScaled(note.value, 2), previousDiscountCents: 0 })) : [])
    : notes;
  let totals: ReturnType<typeof calculateCommercialDiscount> | undefined;
  if (form?.amount && form.notes.length) {
    try {
      const draft = toDraft(form);
      const lines = draft.notes.flatMap((line) => {
        const source = sourceNotes.find(({ id }) => id === line.id);
        return source ? [{ id: source.id, originalCents: source.originalCents, availableMilliSacks: source.milliSacks,
          coveredMilliSacks: line.coveredMilliSacks ?? source.milliSacks, previousDiscountCents: source.previousDiscountCents,
          allocatedCents: line.allocatedCents }] : [];
      });
      if (lines.length === draft.notes.length) totals = calculateCommercialDiscount(lines, draft.amount);
    } catch { /* A API apresenta a validação quando o usuário solicita a prévia. */ }
  }
  const firstNote = sourceNotes.find(({ id }) => id === form?.notes[0]?.id);
  const firstParties = (firstNote ? [firstNote.issuer, firstNote.recipient] : [])
    .filter((party) => party.legalName && /^(\d{11}|\d{14})$/.test(party.cnpj));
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

  const selectedSet = new Set(form?.notes.map(({ id }) => id) ?? []);
  const orderedNotes = [...notes].sort((a, b) => Number(selectedSet.has(b.id)) - Number(selectedSet.has(a.id)));
  const coveredSacks = form ? form.notes.reduce((sum, line) => {
    const source = sourceNotes.find(({ id }) => id === line.id);
    if (!source) return sum;
    try { return sum + (line.quantity ? scaled(line.quantity, 3) : source.milliSacks); } catch { return sum + source.milliSacks; }
  }, 0) : 0;
  const statusCounts = letters.reduce<Record<string, number>>((counts, letter) => ({ ...counts, [letter.status]: (counts[letter.status] ?? 0) + 1 }), {});
  const listFiltersActive = Boolean(reasonFilter || periodStart || periodEnd);
  const noteFiltersActive = Boolean(noteFilters.from || noteFilters.to || noteFilters.cents || noteFilters.sacks);
  const searchNotes = () => void execute(async () => {
    if (!form) return;
    const found = await queryDiscountLetters<Note[]>({ action: "notes", search: noteSearch,
      noteDateFrom: noteFilters.from || undefined, noteDateTo: noteFilters.to || undefined,
      noteMinCents: noteFilters.cents ? scaled(noteFilters.cents, 2) : undefined,
      noteMinMilliSacks: noteFilters.sacks ? scaled(noteFilters.sacks, 3) : undefined });
    setNotes((current) => [...new Map([...found, ...current.filter((note) => form.notes.some(({ id }) => id === note.id))].map((note) => [note.id, note])).values()]);
    setNotesSearched(true);
  });
  const updateManual = (manual: ManualForm, values: Partial<Form> = {}) => update({ manual, ...values });
  const setManualNote = (id: string, values: Partial<ManualNoteForm>) => form?.manual
    && updateManual({ ...form.manual, notes: form.manual.notes.map((note) => note.id === id ? { ...note, ...values } : note) });
  const setCounterparty = (values: Partial<ManualCounterparty>) => form?.manual
    && updateManual({ ...form.manual, counterparty: { ...form.manual.counterparty, ...values } }, { grantorCnpj: "" });
  const switchManual = (manualMode: boolean) => void execute(async () => {
    if (!form || Boolean(form.manual) === manualMode) return;
    if (manualMode) {
      await ensureOwnCompany();
      const first = newManualNote();
      update({ manual: { counterparty: { legalName: "", taxId: "", stateRegistration: "", address: "", city: "", state: "" }, notes: [first] },
        notes: [{ id: first.id, quantity: "", allocation: "" }], grantorCnpj: "", confirmationIds: [] });
    } else {
      update({ manual: null, notes: [], grantorCnpj: "", confirmationIds: [] });
    }
  });
  const closeEditor = () => { setForm(null); setDetail(null); setPreview(null); setCancelReason(null); };
  const detailTotals = detail?.document_snapshot.prepared.totals;

  const tabs = <div className="discount-segmented discount-tabs" role="tablist" aria-label="Tipo de carta">
    <label><input type="radio" name="discount-tab" checked={tab === "issued"} onChange={() => setTab("issued")} />Emitidas por nós</label>
    <label><input type="radio" name="discount-tab" checked={tab === "received"} onChange={() => setTab("received")} />Recebidas de outras empresas</label>
  </div>;
  if (tab === "received") {
    return <section className="content-section discount-letters">
      <PageHeader eyebrow="Comercial" title="Cartas de Deságio" description="Cartas que outra empresa emitiu para nós: guarde o PDF e assine com o certificado A1 da empresa ativa." />
      {tabs}
      <ReceivedDiscountLetters />
    </section>;
  }

  return <section className="content-section discount-letters">
    <PageHeader eyebrow="Comercial" title="Cartas de Deságio" description="Abatimento combinado sobre notas fiscais: monte a carta, emita para assinatura e acompanhe a aplicação."
      actions={<Button variant="primary" disabled={busy} onClick={() => void execute(async () => {
        setDetail(null); setForm(empty); setPreview(null); setCancelReason(null); setNotesSearched(false);
        setNotes(await queryDiscountLetters({ action: "notes" }));
      })}>Nova carta</Button>} />
    {tabs}
    {error && !form && <p ref={errorRef} role="alert" className="discount-error">{error}</p>}

    <section className="discount-card" aria-label="Cartas cadastradas">
      <div className="discount-toolbar">
        <label className="discount-search">
          <span className="discount-visually-hidden">Pesquisar cartas</span>
          <SearchGlyph />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar por número, empresa, nota ou fechamento" />
        </label>
        <Button variant={listFiltersActive || listFiltersOpen ? "secondary" : "ghost"} aria-expanded={listFiltersOpen} onClick={() => setListFiltersOpen(!listFiltersOpen)}>
          Filtros{listFiltersActive ? " · ativos" : ""}
        </Button>
      </div>
      <div className="discount-chips" role="group" aria-label="Situação">
        <button type="button" className="discount-chip" aria-pressed={!filter} onClick={() => setFilter("")}>Todas <span>{letters.length}</span></button>
        {Object.entries(statuses).map(([code, label]) => <button key={code} type="button" className="discount-chip" aria-pressed={filter === code} onClick={() => setFilter(filter === code ? "" : code)}>
          {label} <span>{statusCounts[code] ?? 0}</span>
        </button>)}
      </div>
      {listFiltersOpen && <div className="discount-filter-panel">
        <label>Emissão a partir de<input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label>
        <label>Emissão até<input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label>
        <label>Motivo<select value={reasonFilter} onChange={(event) => setReasonFilter(event.target.value)}>
          <option value="">Todos</option>{Object.entries(reasons).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select></label>
        {listFiltersActive && <Button variant="ghost" onClick={() => { setPeriodStart(""); setPeriodEnd(""); setReasonFilter(""); }}>Limpar filtros</Button>}
      </div>}
      {filtered.length === 0
        ? <EmptyState title={letters.length ? "Nenhuma carta com esses filtros" : "Nenhuma carta ainda"}
          description={letters.length ? "Mude a pesquisa ou a situação para ver outras cartas." : "Use \"Nova carta\" para montar a primeira a partir das notas fiscais."} />
        : <>
          <p className="discount-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? "carta" : "cartas"}</p>
          <ul className="discount-rows">
            {filtered.map((letter) => <li key={letter.id}>
              <button type="button" className="discount-row" aria-current={detail?.id === letter.id ? "true" : undefined} disabled={busy} onClick={() => void execute(() => open(letter.id))}>
                <span className="discount-row__number">{discountNumber(letter.sequence_number)}</span>
                <span className="discount-row__parties">
                  <strong>{letter.prepared.grantor.legalName}</strong>
                  <small><span aria-hidden="true">→ </span>{letter.prepared.beneficiary.legalName}</small>
                </span>
                <span className="discount-row__meta">{letter.issue_date ? discountDateBr(letter.issue_date) : "Sem emissão"}<small>NF {letter.prepared.notes.map((note) => note.number).join(", ")}</small></span>
                <span className="discount-row__value">{formatDiscountMoney(Number(letter.total_cents))}</span>
                <Badge tone={statusTones[letter.status] ?? "neutral"}>{discountStatusLabel(letter.status)}</Badge>
              </button>
            </li>)}
          </ul>
        </>}
    </section>

    {form && <form ref={(element) => { focusRef.current = element; }} className="discount-editor" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="discount-editor__main">
        <header className="discount-editor__header">
          <div><p className="discount-eyebrow">{detail ? discountNumber(detail.sequence_number) : "Nova carta"}</p><h2>{detail ? "Editar rascunho" : "Montar carta de deságio"}</h2></div>
          <Button variant="ghost" onClick={closeEditor}>Fechar</Button>
        </header>

        <fieldset className="discount-step" disabled={busy}>
          <legend><span className="discount-step__number">1</span>Notas fiscais</legend>
          <div className="discount-segmented discount-source" role="radiogroup" aria-label="Origem das notas">
            <label><input type="radio" name="discount-source" checked={!form.manual} onChange={() => switchManual(false)} />Notas do sistema</label>
            <label><input type="radio" name="discount-source" checked={Boolean(form.manual)} onChange={() => switchManual(true)} />Preencher manualmente</label>
          </div>
          {form.manual ? <>
            <p className="discount-hint">Digite os dados das notas. Elas não precisam estar lançadas no sistema e a carta não reserva valor em nenhuma nota.</p>
            <div className="discount-manual-notes">
              {form.manual.notes.map((note, index) => {
                const entry = form.notes.find(({ id }) => id === note.id);
                return <div key={note.id} className="discount-manual-note">
                  <div className="discount-manual-note__head">
                    <strong>Nota {index + 1}</strong>
                    {form.manual!.notes.length > 1 && <Button variant="ghost" onClick={() => updateManual({ ...form.manual!, notes: form.manual!.notes.filter(({ id }) => id !== note.id) },
                      { notes: form.notes.filter(({ id }) => id !== note.id) })}>Remover</Button>}
                  </div>
                  <div className="discount-grid discount-grid--manual">
                    <label>Número da nota<input required value={note.number} inputMode="numeric" onChange={(event) => setManualNote(note.id, { number: event.target.value })} /></label>
                    <label>Série<input value={note.series} onChange={(event) => setManualNote(note.id, { series: event.target.value })} /></label>
                    <label>Data de emissão<input type="date" value={note.issueDate} onChange={(event) => setManualNote(note.id, { issueDate: event.target.value })} /></label>
                    <label>Sacas da nota<input required inputMode="decimal" placeholder="0" value={note.sacks} onChange={(event) => setManualNote(note.id, { sacks: event.target.value })} /></label>
                    <label>Valor da nota
                      <span className="discount-money"><span aria-hidden="true">R$</span><input required inputMode="decimal" placeholder="0,00" value={note.value} onChange={(event) => setManualNote(note.id, { value: event.target.value })} /></span></label>
                    <label className="discount-grid__wide">Chave de acesso (opcional)<input inputMode="numeric" maxLength={54} placeholder="44 dígitos" value={note.accessKey} onChange={(event) => setManualNote(note.id, { accessKey: event.target.value })} /></label>
                    {entry && <label>Sacas abrangidas<input inputMode="decimal" placeholder="Todas" value={entry.quantity} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, quantity: event.target.value } : line) })} /><small>Vazio = todas as sacas da nota.</small></label>}
                    {entry && form.notes.length > 1 && <label>Rateio desta nota (R$, opcional)<input inputMode="decimal" placeholder="Proporcional" value={entry.allocation} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, allocation: event.target.value } : line) })} /></label>}
                  </div>
                </div>;
              })}
            </div>
            <Button onClick={() => { const added = newManualNote(); updateManual({ ...form.manual!, notes: [...form.manual!.notes, added] }, { notes: [...form.notes, { id: added.id, quantity: "", allocation: "" }] }); }}>Adicionar nota</Button>
          </> : <>
          <div className="discount-toolbar">
            <label className="discount-search">
              <span className="discount-visually-hidden">Buscar notas por número, chave, empresa ou produto</span>
              <SearchGlyph />
              <input type="search" value={noteSearch} placeholder="Número, chave, empresa ou produto" onChange={(event) => setNoteSearch(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (!event.nativeEvent.isComposing) searchNotes(); } }} />
            </label>
            <Button variant={noteFiltersActive || noteFiltersOpen ? "secondary" : "ghost"} aria-expanded={noteFiltersOpen} onClick={() => setNoteFiltersOpen(!noteFiltersOpen)}>
              Filtros{noteFiltersActive ? " · ativos" : ""}
            </Button>
            <Button variant="primary" onClick={searchNotes}>Buscar</Button>
          </div>
          {noteFiltersOpen && <div className="discount-filter-panel">
            <label>Data inicial<input type="date" value={noteFilters.from} onChange={(event) => setNoteFilters({ ...noteFilters, from: event.target.value })} /></label>
            <label>Data final<input type="date" value={noteFilters.to} onChange={(event) => setNoteFilters({ ...noteFilters, to: event.target.value })} /></label>
            <label>Valor mínimo (R$)<input inputMode="decimal" value={noteFilters.cents} onChange={(event) => setNoteFilters({ ...noteFilters, cents: event.target.value })} /></label>
            <label>Mínimo de sacas<input inputMode="decimal" value={noteFilters.sacks} onChange={(event) => setNoteFilters({ ...noteFilters, sacks: event.target.value })} /></label>
            {noteFiltersActive && <Button variant="ghost" onClick={() => setNoteFilters({ from: "", to: "", cents: "", sacks: "" })}>Limpar filtros</Button>}
          </div>}
          <p className="discount-count" aria-live="polite">
            {notes.length} {notes.length === 1 ? "nota" : "notas"}{notesSearched ? (notes.length === 1 ? " encontrada" : " encontradas") : (notes.length === 1 ? " recente" : " recentes")}
            {form.notes.length > 0 && <strong> · {form.notes.length} {form.notes.length === 1 ? "selecionada" : "selecionadas"}</strong>}
          </p>
          {notes.length === 0
            ? <EmptyState title="Nenhuma nota" description="Busque pelo número, chave de acesso, empresa ou produto da nota." />
            : <div className="discount-note-list">
              {orderedNotes.map((note) => {
                const entry = form.notes.find(({ id }) => id === note.id);
                return <div key={note.id} className={`discount-note${entry ? " is-selected" : ""}`}>
                  <label className="discount-note__pick">
                    <input type="checkbox" checked={Boolean(entry)} onChange={(event) => update({ notes: event.target.checked
                      ? [...form.notes, { id: note.id, quantity: "", allocation: "" }]
                      : form.notes.filter(({ id }) => id !== note.id), grantorCnpj: form.notes.length <= 1 && !event.target.checked ? "" : form.grantorCnpj })} />
                    <span className="discount-note__body">
                      <span className="discount-note__head"><strong>NF {note.number}</strong><span className="discount-note__value">{formatDiscountMoney(note.originalCents)}</span></span>
                      <span className="discount-note__parties">{note.issuer.legalName} <span aria-hidden="true">→</span><span className="discount-visually-hidden"> para </span> {note.recipient.legalName}</span>
                      <span className="discount-note__meta">{[discountDateBr(note.issueDate), `${formatSacks(note.milliSacks)} sc`, note.products?.join(", "), note.netWeightKg && `${note.netWeightKg} kg`].filter(Boolean).join(" · ")}</span>
                    </span>
                  </label>
                  {entry && <div className="discount-note__fields">
                    <label>Sacas abrangidas<input inputMode="decimal" placeholder={formatSacks(note.milliSacks)} value={entry.quantity} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, quantity: event.target.value } : line) })} /><small>Vazio = todas as sacas da nota.</small></label>
                    {form.notes.length > 1 && <label>Rateio desta nota (R$, opcional)<input inputMode="decimal" placeholder="Proporcional" value={entry.allocation} onChange={(event) => update({ notes: form.notes.map((line) => line.id === note.id ? { ...line, allocation: event.target.value } : line) })} /><small>A soma do rateio precisa fechar com o deságio total.</small></label>}
                  </div>}
                </div>;
              })}
            </div>}
          </>}
        </fieldset>

        <fieldset className="discount-step" disabled={busy}>
          <legend><span className="discount-step__number">2</span>Partes</legend>
          {form.manual && <div className="discount-grid discount-grid--manual">
            <p className="discount-hint discount-grid__wide">Uma das partes é a empresa ativa{ownCompany ? ` (${ownCompany.legalName})` : ""}. Preencha a outra parte:</p>
            <label className="discount-grid__wide">Nome ou razão social<input required value={form.manual.counterparty.legalName} onChange={(event) => setCounterparty({ legalName: event.target.value })} /></label>
            <label>CPF ou CNPJ<input required inputMode="numeric" value={form.manual.counterparty.taxId} onChange={(event) => setCounterparty({ taxId: event.target.value })} /></label>
            <label>Inscrição estadual<input value={form.manual.counterparty.stateRegistration} onChange={(event) => setCounterparty({ stateRegistration: event.target.value })} /></label>
            <label className="discount-grid__wide">Endereço<input value={form.manual.counterparty.address} placeholder="Rua, número, bairro" onChange={(event) => setCounterparty({ address: event.target.value })} /></label>
            <label>Cidade<input value={form.manual.counterparty.city} onChange={(event) => setCounterparty({ city: event.target.value })} /></label>
            <label>UF<input value={form.manual.counterparty.state} maxLength={2} onChange={(event) => setCounterparty({ state: event.target.value.toUpperCase() })} /></label>
          </div>}
          {firstParties.length < 2 && form.manual
            ? <p className="discount-hint">Preencha o nome e o CPF/CNPJ da outra parte para escolher quem concede o deságio.</p>
            : firstParties.length === 0
            ? <p className="discount-hint">Selecione uma nota para escolher a empresa concedente.</p>
            : <div className="discount-grid discount-grid--parties">
              <label>Concedente (quem dá o desconto)<select required value={form.grantorCnpj} onChange={(event) => update({ grantorCnpj: event.target.value })}>
                <option value="">Confirme a empresa</option>{firstParties.map((party) => <option key={party.cnpj} value={party.cnpj}>{party.legalName} · {party.cnpj}</option>)}
              </select></label>
              <label>Local de emissão<input value={form.issuePlace} placeholder="Município da concedente" onChange={(event) => update({ issuePlace: event.target.value })} /></label>
              {form.grantorCnpj && counterparty && <div className="discount-party">
                <span className="discount-eyebrow">Beneficiária</span>
                <strong>{counterparty.legalName}</strong>
                <small>{counterparty.cnpj} · {counterparty.address}</small>
              </div>}
            </div>}
        </fieldset>

        <fieldset className="discount-step" disabled={busy}>
          <legend><span className="discount-step__number">3</span>Abatimento</legend>
          <div className="discount-grid">
            <div className="discount-field">
              <span className="discount-label" id="discount-mode-label">Modalidade</span>
              <div className="discount-segmented" role="radiogroup" aria-labelledby="discount-mode-label">
                <label><input type="radio" name="discount-mode" checked={form.mode === "TOTAL"} onChange={() => update({ mode: "TOTAL" })} />Valor total</label>
                <label><input type="radio" name="discount-mode" checked={form.mode === "PER_SACK"} onChange={() => update({ mode: "PER_SACK" })} />Por saca</label>
              </div>
            </div>
            <label>{form.mode === "TOTAL" ? "Valor total do deságio" : "Valor por saca"}
              <span className="discount-money"><span aria-hidden="true">R$</span><input required inputMode="decimal" placeholder="0,00" value={form.amount} onChange={(event) => update({ amount: event.target.value })} /></span>
              {form.mode === "PER_SACK" && coveredSacks > 0 && <small>{formatSacks(coveredSacks)} sacas abrangidas.</small>}
            </label>
            <label>Aplicação<select value={form.application} onChange={(event) => update({ application: event.target.value })}>
              {Object.entries(applications).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select></label>
            <div className="discount-field">
              <span className="discount-label" id="discount-sign-label">Assinaturas</span>
              <div className="discount-segmented" role="radiogroup" aria-labelledby="discount-sign-label">
                <label><input type="radio" name="discount-sign" checked={!form.bilateral} onChange={() => update({ bilateral: false })} />Só concedente</label>
                <label><input type="radio" name="discount-sign" checked={form.bilateral} onChange={() => update({ bilateral: true })} />As duas partes</label>
              </div>
            </div>
          </div>
          {form.application === "OTHER" && <label>Detalhes da aplicação<textarea required value={form.applicationDetails} onChange={(event) => update({ applicationDetails: event.target.value })} /></label>}
        </fieldset>

        <fieldset className="discount-step" disabled={busy}>
          <legend><span className="discount-step__number">4</span>Motivos</legend>
          <div className="discount-reasons" role="group" aria-label="Motivos do deságio">{Object.entries(reasons).map(([code, label]) =>
            <label key={code} className="discount-toggle"><input type="checkbox" checked={form.reasons.includes(code)} onChange={(event) => update({ reasons: event.target.checked
              ? [...form.reasons, code] : form.reasons.filter((reason) => reason !== code) })} />{label}</label>
          )}</div>
          {form.reasons.includes("WEIGHT") && <p className="discount-note-warning">Divergências de peso podem exigir análise fiscal pelo contador.</p>}
          <label>Descrição complementar{form.reasons.includes("OTHER") ? " (obrigatória em \"Outros\")" : " (opcional)"}
            <textarea required={form.reasons.includes("OTHER")} value={form.explanation} onChange={(event) => update({ explanation: event.target.value })} /></label>
          {form.application !== "OTHER" && form.applicationDetails && <label>Detalhes da aplicação<textarea value={form.applicationDetails} onChange={(event) => update({ applicationDetails: event.target.value })} /></label>}
          <label className="discount-check"><input type="checkbox" checked={form.showAmounts} onChange={(event) => update({ showAmounts: event.target.checked })} />Incluir demonstrativo de valores no PDF</label>
        </fieldset>

        <details className="discount-step discount-step--optional" open={form.confirmationIds.length > 0 || Boolean(form.externalReferences) || undefined}>
          <summary><span className="discount-step__number">5</span>Referências comerciais <small>opcional</small></summary>
          <fieldset disabled={busy} className="discount-grid">
            <label>Fechamentos externos<input value={form.externalReferences} placeholder="Separe os números por ponto e vírgula" onChange={(event) => update({ externalReferences: event.target.value })} /></label>
            <div className="discount-field">
              <label htmlFor="discount-confirmation-search" className="discount-label">Confirmação</label>
              <div className="discount-inline">
                <input id="discount-confirmation-search" value={confirmationSearch} placeholder="Número da confirmação" onChange={(event) => setConfirmationSearch(event.target.value)} />
                <Button onClick={() => void execute(async () => setConfirmationOptions(await queryDiscountLetters({ action: "confirmations", search: confirmationSearch })))}>Buscar</Button>
              </div>
            </div>
          </fieldset>
          {confirmationOptions.length > 0 && <div className="discount-reasons" role="group" aria-label="Confirmações encontradas">
            {confirmationOptions.map((confirmation) => <label key={confirmation.id} className="discount-toggle"><input type="checkbox" checked={form.confirmationIds.includes(confirmation.id)} onChange={(event) => update({ confirmationIds: event.target.checked
              ? [...form.confirmationIds, confirmation.id] : form.confirmationIds.filter((id) => id !== confirmation.id) })} />{confirmation.number}</label>)}
          </div>}
          {form.confirmationIds.length > 0 && <p className="discount-hint">{form.confirmationIds.length} {form.confirmationIds.length === 1 ? "confirmação selecionada" : "confirmações selecionadas"}</p>}
        </details>
      </div>

      <aside className="discount-summary" aria-label="Resumo da carta">
        <h3>Resumo</h3>
        <dl className="discount-summary__list">
          <div><dt>Notas</dt><dd>{form.notes.length}</dd></div>
          <div><dt>Sacas abrangidas</dt><dd>{formatSacks(coveredSacks)}</dd></div>
          <div><dt>Valor das notas</dt><dd>{totals ? formatDiscountMoney(totals.originalCents) : "—"}</dd></div>
          <div><dt>Deságios já reservados</dt><dd>{totals ? formatDiscountMoney(totals.previousDiscountCents) : "—"}</dd></div>
          <div className="is-strong"><dt>Deságio desta carta</dt><dd>{totals ? formatDiscountMoney(totals.totalCents) : "—"}</dd></div>
          <div><dt>Valor comercial ajustado</dt><dd>{totals ? formatDiscountMoney(totals.adjustedCents) : "—"}</dd></div>
        </dl>
        {!totals && <p className="discount-hint">Selecione as notas e informe o valor para ver os totais.</p>}
        {error && <p ref={errorRef} role="alert" className="discount-error">{error}</p>}
        <div className="discount-summary__actions">
          {detail && <Button variant="primary" disabled={busy} onClick={() => void execute(async () => {
            await queryDiscountLetters({ action: "save", id: detail.id, draft: toDraft(form) });
            await queryDiscountLetters({ action: "issue", id: detail.id });
            await open(detail.id); await refresh();
          })}>Emitir para assinatura</Button>}
          <Button variant={detail ? "secondary" : "primary"} type="submit" disabled={busy}>Salvar rascunho</Button>
          <Button disabled={busy} onClick={() => void execute(async () => setPreview(await queryDiscountLetters({ action: "preview", id: detail?.id, draft: toDraft(form) })))}>Visualizar PDF</Button>
          {detail && <Button variant="danger" disabled={busy} onClick={() => void execute(async () => {
            if (!await requestDecision({ title: "Excluir rascunho", message: "O rascunho e seus anexos serão apagados. Esta ação não pode ser desfeita." })) return;
            await queryDiscountLetters({ action: "deleteDraft", id: detail.id });
            setDetail(null); setForm(null); setPreview(null); await refresh();
          })}>Excluir rascunho</Button>}
        </div>
        {!detail && <p className="discount-hint">Salve o rascunho para anexar documentos e emitir.</p>}
      </aside>
    </form>}

    {detail && <section ref={(element) => { if (!form) focusRef.current = element; }} className="discount-card discount-detail" aria-label={`Carta ${discountNumber(detail.sequence_number)}`}>
      <header className="discount-detail__header">
        <div>
          <p className="discount-eyebrow">Carta de deságio</p>
          <h2>{discountNumber(detail.sequence_number)} <Badge tone={statusTones[detail.status] ?? "neutral"}>{discountStatusLabel(detail.status)}</Badge></h2>
          <p className="discount-detail__parties">{detail.document_snapshot.prepared.grantor.legalName} <span aria-hidden="true">→</span><span className="discount-visually-hidden"> para </span> {detail.document_snapshot.prepared.beneficiary.legalName}</p>
        </div>
        {!form && <Button variant="ghost" onClick={closeEditor}>Fechar</Button>}
      </header>
      {detailTotals && <dl className="discount-stats">
        <div><dt>Valor das notas</dt><dd>{formatDiscountMoney(detailTotals.originalCents)}</dd></div>
        <div><dt>Deságio</dt><dd>{formatDiscountMoney(detailTotals.originalCents - detailTotals.previousDiscountCents - detailTotals.adjustedCents)}</dd></div>
        <div><dt>Valor comercial ajustado</dt><dd>{formatDiscountMoney(detailTotals.adjustedCents)}</dd></div>
        <div><dt>Notas</dt><dd>NF {detail.document_snapshot.prepared.notes.map((note) => note.number).join(", ")}</dd></div>
      </dl>}
      <div className="discount-actionbar">
        <div className="discount-actionbar__main">
          {["AWAITING_SIGNATURE", "PARTIALLY_SIGNED"].includes(detail.status) && <>
            <Button variant="primary" disabled={busy} onClick={() => void execute(async () => {
              await queryDiscountLetters({ action: "sign", id: detail.id }); await open(detail.id); await refresh();
            })}>Assinar com certificado A1</Button>
            <Button disabled={busy} onClick={() => void execute(async () => {
              await queryDiscountLetters({ action: "forward", id: detail.id }); await open(detail.id);
            })}>Encaminhar para assinatura</Button>
            <label className={`ui-button ui-button--secondary discount-file${busy ? " is-disabled" : ""}`}>
              <span>Importar PDF assinado pela outra parte</span>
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
          {detail.sequence_number && <>
            <Button disabled={busy} onClick={() => void execute(async () => setPreview(await queryDiscountLetters({ action: "pdf", id: detail.id })))}>Visualizar PDF emitido</Button>
            <Button disabled={busy} onClick={() => void execute(() => downloadDiscountPdf(detail.id, discountNumber(detail.sequence_number)))}>Baixar PDF</Button>
          </>}
        </div>
        <div className="discount-actionbar__side">
          <Button variant="ghost" disabled={busy} onClick={() => void execute(async () => {
            const result = await queryDiscountLetters<{ id: string }>({ action: "duplicate", id: detail.id });
            await open(result.id); await refresh();
          })}>Duplicar</Button>
          {!["CANCELED", "DRAFT"].includes(detail.status) && <Button variant="danger" disabled={busy} onClick={() => setCancelReason("")}>Cancelar carta</Button>}
        </div>
      </div>
      {cancelReason !== null && <form className="discount-cancel" onSubmit={(event) => {
        event.preventDefault();
        void execute(async () => {
          const signed = ["PARTIALLY_SIGNED", "FORMALIZED"].includes(detail.status);
          if (!await requestDecision({
            title: `Cancelar ${discountNumber(detail.sequence_number)}`,
            message: signed
              ? "Esta carta já foi assinada. Cancele só se isso foi combinado com a outra parte. O deságio deixa de valer e o valor volta a ficar disponível nas notas; o PDF assinado e o histórico continuam guardados. Não dá para desfazer."
              : "O deságio deixa de valer e o valor volta a ficar disponível nas notas. O PDF e o histórico continuam guardados. Não dá para desfazer."
          })) return;
          await queryDiscountLetters({ action: "cancel", id: detail.id, reason: cancelReason });
          setCancelReason(null); await open(detail.id); await refresh();
        });
      }}>
        <label>Justificativa do cancelamento<textarea required value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} /></label>
        <p className="discount-hint">{["PARTIALLY_SIGNED", "FORMALIZED"].includes(detail.status)
          ? "A carta já foi assinada: cancele só se isso foi combinado com a outra parte. O valor volta a ficar disponível nas notas; o PDF assinado e o histórico ficam guardados."
          : "O valor volta a ficar disponível nas notas. O PDF e o histórico ficam guardados."}</p>
        <div className="discount-inline">
          <Button variant="danger" type="submit" disabled={busy}>Confirmar cancelamento</Button>
          <Button variant="ghost" onClick={() => setCancelReason(null)}>Voltar</Button>
        </div>
      </form>}
      {detail.status === "FORMALIZED" && <label className="discount-application">Situação da aplicação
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
      <div className="discount-detail__columns">
        <section aria-labelledby="discount-attachments">
          <h3 id="discount-attachments">Anexos</h3>
          {detail.attachments.length > 0
            ? <ul className="discount-files">{detail.attachments.map((file) => <li key={file.id}>
              <button type="button" className="discount-link" disabled={busy} onClick={() => void execute(async () => {
                const attachment = await queryDiscountLetters<{ bytes: Uint8Array; name: string }>({ action: "attachment", id: detail.id, attachmentId: file.id });
                downloadFile(attachment.bytes, attachment.name);
              })}>{file.file_name}</button>
            </li>)}</ul>
            : <p className="discount-hint">Nenhum anexo.</p>}
          {detail.status === "DRAFT" && <label className={`ui-button ui-button--secondary discount-file${busy ? " is-disabled" : ""}`}>
            <span>Adicionar PDF, PNG ou JPEG</span>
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
        </section>
        <section aria-labelledby="discount-history">
          <h3 id="discount-history">Histórico</h3>
          <ol className="discount-timeline">{detail.history.map((event, index) => <li key={`${event.occurred_at}-${index}`}>
            <strong>{event.event}</strong>
            <small>{new Date(event.occurred_at).toLocaleString("pt-BR")}{event.details.reason && ` · ${event.details.reason}`}</small>
          </li>)}</ol>
        </section>
      </div>
    </section>}

    {previewUrl && <section ref={previewRef} className="discount-card discount-preview-panel" aria-label="Visualização da carta">
      <header className="discount-detail__header">
        <h2>Visualização da carta</h2>
        <div className="discount-inline">
          <a className="ui-button ui-button--secondary" href={previewUrl} target="_blank" rel="noreferrer">Abrir em outra aba</a>
          <Button variant="ghost" onClick={() => setPreview(null)}>Fechar</Button>
        </div>
      </header>
      <iframe className="discount-preview" src={previewUrl} title="PDF da Carta de Deságio" />
    </section>}
  </section>;
}

function SearchGlyph() {
  return <svg className="discount-search__icon" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
    <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="m13 13 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>;
}

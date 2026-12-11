import { useCallback, useEffect, useState } from "react";
import type { LegalEntity } from "../../../shared/types/domain";
import { Badge, Button, EmptyState } from "../../design-system";
import { requestDecision } from "../../utils/dialogs";
import { PdfViewer, SignaturePlacer } from "../confirmations/components/ReceivedContractsPanel";
import { loadPdf, type PdfDocumentProxy } from "../confirmations/components/receivedContractPdf";
import { discountDateBr, formatDiscountMoney, queryDiscountLetters } from "./DiscountLettersPage";

// Cartas de desagio que outra empresa emitiu para nos: guarda o PDF recebido,
// assina com o certificado A1 da empresa ativa (quadro do carimbo escolhido na
// pagina) e guarda tambem o PDF assinado.

interface ReceivedLetter {
  id: string;
  counterparty_name: string;
  counterparty_cnpj: string | null;
  reference: string | null;
  letter_date: string;
  amount_cents: string | null;
  notes: string | null;
  status: "RECEIVED" | "SIGNED";
  original_file_name: string;
  previous_signatures: number;
  signed_at: string | null;
  signed_by: string | null;
  certificate_subject: string | null;
  created_by: string | null;
}

interface Fields { counterpartyName: string; counterpartyCnpj: string; reference: string; letterDate: string; amount: string; notes: string }
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const emptyFields = (): Fields => ({ counterpartyName: "", counterpartyCnpj: "", reference: "", letterDate: today(), amount: "", notes: "" });

function toPayload(fields: Fields) {
  const amount = fields.amount.trim();
  let amountCents: number | null = null;
  if (amount) {
    const match = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(amount);
    if (!match) throw new Error("Valor inválido. Use, por exemplo, 1.500,00.");
    amountCents = Number(match[1].replace(/\./g, "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  }
  return { counterpartyName: fields.counterpartyName.trim(), counterpartyCnpj: fields.counterpartyCnpj.trim() || null,
    reference: fields.reference.trim() || null, letterDate: fields.letterDate, amountCents, notes: fields.notes.trim() || null };
}

function fromLetter(letter: ReceivedLetter): Fields {
  return { counterpartyName: letter.counterparty_name, counterpartyCnpj: letter.counterparty_cnpj ?? "", reference: letter.reference ?? "",
    letterDate: letter.letter_date, notes: letter.notes ?? "",
    amount: letter.amount_cents === null ? "" : (Number(letter.amount_cents) / 100).toFixed(2).replace(".", ",") };
}

function readFileBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(file);
  });
}

function download(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function LetterFields({ fields, onChange }: { fields: Fields; onChange: (fields: Fields) => void }) {
  const set = (values: Partial<Fields>) => onChange({ ...fields, ...values });
  return <div className="discount-grid">
    <label className="discount-grid__wide">Empresa que emitiu a carta<input required value={fields.counterpartyName} placeholder="Ex.: França Café" onChange={(event) => set({ counterpartyName: event.target.value })} /></label>
    <label>CNPJ da empresa (opcional)<input inputMode="numeric" value={fields.counterpartyCnpj} onChange={(event) => set({ counterpartyCnpj: event.target.value })} /></label>
    <label>Data da carta<input type="date" required value={fields.letterDate} onChange={(event) => set({ letterDate: event.target.value })} /></label>
    <label className="discount-grid__wide">Referência (fechamento, notas)<input value={fields.reference} placeholder="Ex.: fechamento 3788, NF 1046" onChange={(event) => set({ reference: event.target.value })} /></label>
    <label>Valor do deságio (opcional)<input inputMode="decimal" value={fields.amount} placeholder="Ex.: 1.500,00" onChange={(event) => set({ amount: event.target.value })} /></label>
    <label className="discount-grid__wide">Observações<textarea rows={2} value={fields.notes} onChange={(event) => set({ notes: event.target.value })} /></label>
  </div>;
}

export function ReceivedDiscountLetters() {
  const [letters, setLetters] = useState<ReceivedLetter[]>([]);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState<{ fields: Fields; file: File | null } | null>(null);
  const [selected, setSelected] = useState<ReceivedLetter | null>(null);
  const [editing, setEditing] = useState<Fields | null>(null);
  const [mode, setMode] = useState<"none" | "view" | "sign">("none");
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [own, setOwn] = useState<LegalEntity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => setLetters(await queryDiscountLetters<ReceivedLetter[]>({ action: "receivedList" })), []);
  useEffect(() => {
    void refresh().catch((cause: Error) => setError(cause.message));
    void queryDiscountLetters<{ legalName: string; cnpj: string }>({ action: "issuer" })
      .then((party) => setOwn({ legalName: party.legalName, tradeName: party.legalName, cnpj: party.cnpj } as LegalEntity))
      .catch(() => undefined);
  }, [refresh]);

  async function execute(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }

  async function loadLetterPdf(letter: ReceivedLetter, version: "current" | "original") {
    const file = await queryDiscountLetters<{ name: string; bytes: Uint8Array }>({ action: "receivedPdf", id: letter.id, version });
    return file;
  }

  async function show(letter: ReceivedLetter, next: "view" | "sign") {
    // Para assinar usa sempre o original; para ver, o assinado se ja existir.
    const file = await loadLetterPdf(letter, next === "sign" ? "original" : "current");
    setPdf(await loadPdf(new Uint8Array(file.bytes)));
    setMode(next);
  }

  function open(letter: ReceivedLetter, next: "none" | "sign" = "none") {
    setCreating(null);
    setSelected(letter);
    setEditing(null);
    setPdf(null);
    setMode("none");
    if (next === "sign") void execute(() => show(letter, "sign"));
  }

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const filtered = letters.filter((letter) => !term || [letter.counterparty_name, letter.reference, letter.notes, letter.original_file_name]
    .join(" ").toLocaleLowerCase("pt-BR").includes(term));
  const waiting = letters.filter((letter) => letter.status === "RECEIVED").length;

  return <>
    {error && <p role="alert" className="discount-error">{error}</p>}
    {message && <p role="status" className="discount-hint">{message}</p>}

    <section className="discount-card" aria-label="Cartas recebidas">
      <div className="discount-toolbar">
        <label className="discount-search">
          <span className="discount-visually-hidden">Pesquisar cartas recebidas</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Pesquisar por empresa, referência ou arquivo" />
        </label>
        <Button variant="primary" disabled={busy} onClick={() => { setSelected(null); setPdf(null); setMode("none"); setCreating({ fields: emptyFields(), file: null }); }}>Nova carta recebida</Button>
      </div>
      <p className="discount-hint">Cartas que outra empresa emitiu para nós. Suba o PDF, marque onde vai o carimbo e assine com o certificado A1 da empresa ativa. O PDF original e o assinado ficam guardados aqui.</p>
      {filtered.length === 0
        ? <EmptyState title={letters.length ? "Nenhuma carta com essa pesquisa" : "Nenhuma carta recebida ainda"}
          description={letters.length ? "Mude a pesquisa para ver outras cartas." : "Use \"Nova carta recebida\" para subir o PDF que a outra empresa mandou."} />
        : <>
          <p className="discount-count" aria-live="polite">{filtered.length} {filtered.length === 1 ? "carta" : "cartas"}{waiting ? ` · ${waiting} para assinar` : ""}</p>
          <ul className="discount-rows">
            {filtered.map((letter) => <li key={letter.id}>
              <button type="button" className="discount-row" aria-current={selected?.id === letter.id ? "true" : undefined} disabled={busy} onClick={() => open(letter)}>
                <span className="discount-row__number">{discountDateBr(letter.letter_date)}</span>
                <span className="discount-row__parties"><strong>{letter.counterparty_name}</strong><small>{letter.reference || letter.original_file_name}</small></span>
                <span className="discount-row__meta">{letter.signed_at ? `Assinada em ${discountDateBr(letter.signed_at)}` : "Não assinada"}</span>
                <span className="discount-row__value">{letter.amount_cents === null ? "—" : formatDiscountMoney(Number(letter.amount_cents))}</span>
                <Badge tone={letter.status === "SIGNED" ? "success" : "warning"}>{letter.status === "SIGNED" ? "Assinada" : "Aguardando assinatura"}</Badge>
              </button>
            </li>)}
          </ul>
        </>}
    </section>

    {creating && <form className="discount-card" aria-label="Nova carta recebida" onSubmit={(event) => {
      event.preventDefault();
      void execute(async () => {
        if (!creating.file) throw new Error("Escolha o PDF da carta.");
        if (creating.file.size > 10_485_760) throw new Error("O PDF deve ter até 10 MB.");
        const created = await queryDiscountLetters<ReceivedLetter>({ action: "receivedCreate", fileName: creating.file.name,
          base64: await readFileBase64(creating.file), fields: toPayload(creating.fields) });
        await refresh();
        setCreating(null);
        setSelected(created);
        await show(created, "sign");
        setMessage("Carta guardada. Confira o local do carimbo e clique em \"Assinar aqui\".");
      });
    }}>
      <header className="discount-editor__header">
        <div><p className="discount-eyebrow">Carta recebida</p><h2>Subir carta de outra empresa</h2></div>
        <Button variant="ghost" onClick={() => setCreating(null)}>Fechar</Button>
      </header>
      <fieldset disabled={busy}>
        <label className="discount-field">PDF da carta<input type="file" accept="application/pdf,.pdf" required onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          setCreating((current) => current && { ...current, file });
        }} /></label>
        <LetterFields fields={creating.fields} onChange={(fields) => setCreating((current) => current && { ...current, fields })} />
        <div className="discount-actionbar"><Button type="submit" variant="primary" disabled={busy}>{busy ? "Guardando..." : "Guardar e marcar assinatura"}</Button></div>
      </fieldset>
    </form>}

    {selected && <section className="discount-card" aria-label="Carta recebida">
      <header className="discount-editor__header">
        <div>
          <p className="discount-eyebrow">Carta recebida · {discountDateBr(selected.letter_date)}</p>
          <h2>{selected.counterparty_name}</h2>
        </div>
        <Button variant="ghost" onClick={() => { setSelected(null); setPdf(null); setMode("none"); }}>Fechar</Button>
      </header>
      <p>
        <Badge tone={selected.status === "SIGNED" ? "success" : "warning"}>{selected.status === "SIGNED" ? "Assinada" : "Aguardando assinatura"}</Badge>{" "}
        {selected.reference ? <>Referência: <strong>{selected.reference}</strong>. </> : null}
        {selected.amount_cents !== null ? <>Valor: <strong>{formatDiscountMoney(Number(selected.amount_cents))}</strong>. </> : null}
      </p>
      {selected.status === "SIGNED"
        ? <p className="discount-hint">Assinada em {new Date(selected.signed_at ?? "").toLocaleString("pt-BR")} com o certificado {selected.certificate_subject}{selected.signed_by ? ` (por ${selected.signed_by})` : ""}.</p>
        : selected.previous_signatures > 0 ? <p className="discount-hint">O PDF já veio com {selected.previous_signatures} assinatura(s) digital(is): elas continuam válidas depois da nossa.</p> : null}
      {selected.notes && <p className="discount-hint">{selected.notes}</p>}
      <div className="discount-actionbar">
        {selected.status === "RECEIVED" && <Button variant="primary" disabled={busy} onClick={() => void execute(() => show(selected, "sign"))}>Assinar com certificado A1</Button>}
        <Button disabled={busy} onClick={() => void execute(() => show(selected, "view"))}>Ver PDF</Button>
        {selected.status === "SIGNED" && <Button disabled={busy} onClick={() => void execute(async () => { const file = await loadLetterPdf(selected, "current"); download(file.bytes, file.name); })}>Baixar assinada</Button>}
        <Button variant="ghost" disabled={busy} onClick={() => void execute(async () => { const file = await loadLetterPdf(selected, "original"); download(file.bytes, file.name); })}>Baixar original</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setEditing(editing ? null : fromLetter(selected))}>{editing ? "Cancelar edição" : "Editar dados"}</Button>
        {selected.status === "RECEIVED" && <Button variant="ghost" disabled={busy} onClick={() => void execute(async () => {
          const ok = await requestDecision({ title: "Excluir carta recebida", message: `Excluir a carta de ${selected.counterparty_name}? O PDF guardado também sai.` });
          if (!ok) return;
          await queryDiscountLetters({ action: "receivedDelete", id: selected.id });
          setSelected(null); setPdf(null); setMode("none");
          await refresh();
        })}>Excluir</Button>}
      </div>
      {editing && <form onSubmit={(event) => {
        event.preventDefault();
        void execute(async () => {
          const updated = await queryDiscountLetters<ReceivedLetter>({ action: "receivedUpdate", id: selected.id, fields: toPayload(editing) });
          setSelected(updated);
          setEditing(null);
          await refresh();
        });
      }}>
        <fieldset disabled={busy}>
          <LetterFields fields={editing} onChange={setEditing} />
          <div className="discount-actionbar"><Button type="submit" variant="primary" disabled={busy}>Salvar dados</Button></div>
        </fieldset>
      </form>}
    </section>}

    {selected && mode === "sign" && pdf && <SignaturePlacer
      pdf={pdf}
      ownEntity={own}
      onCancel={() => { setMode("none"); setPdf(null); }}
      onSign={async (pageIndex, rect) => {
        setError("");
        try {
          const signed = await queryDiscountLetters<ReceivedLetter>({ action: "receivedSign", id: selected.id, pageIndex, rect });
          setSelected(signed);
          setMode("none");
          setPdf(null);
          await refresh();
          setMessage("Carta assinada com o certificado digital e guardada. Use \"Baixar assinada\" para mandar à outra empresa.");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }}
    />}
    {selected && mode === "view" && pdf && <PdfViewer pdf={pdf} />}
  </>;
}

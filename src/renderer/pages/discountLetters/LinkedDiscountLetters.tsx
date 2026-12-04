import { useEffect, useState } from "react";
import { isWebSite } from "../../layouts/CompanySwitcher";
import { discountNumber, discountStatusLabel, downloadDiscountPdf, formatDiscountMoney, queryDiscountLetters, type DiscountLetterSummary } from "./DiscountLettersPage";

export function LinkedDiscountLetters({ noteId, confirmationId, originalCents }: {
  noteId?: string;
  confirmationId?: string;
  originalCents: number;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<DiscountLetterSummary[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !isWebSite()) return;
    let active = true;
    queryDiscountLetters<DiscountLetterSummary[]>({ action: "list", noteId, confirmationId }).then((result) => {
      if (active) { setItems(result); setError(""); }
    }).catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [open, noteId, confirmationId]);

  if (!isWebSite()) return null;
  const formalized = items?.filter((letter) => letter.status === "FORMALIZED")
    .reduce((sum, letter) => sum + Number(noteId ? letter.linked_cents : letter.total_cents), 0);
  return <details className="panel discount-panel" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Cartas de Deságio</summary>
    {error ? <p role="alert">{error}</p> : items === null ? <p>Carregando cartas…</p> : <>
      <p>Valor original {formatDiscountMoney(originalCents)} · Deságios formalizados {formatDiscountMoney(formalized ?? 0)}
        {noteId && ` · Valor comercial ajustado ${formatDiscountMoney(originalCents - (formalized ?? 0))}`}</p>
      {items.length ? <ul>{items.map((letter) => <li key={letter.id}>
        {discountNumber(letter.sequence_number)} · {discountStatusLabel(letter.status)}
        {letter.sequence_number && <button type="button" onClick={() => void downloadDiscountPdf(letter.id, discountNumber(letter.sequence_number))
          .catch((cause: Error) => setError(cause.message))}>Baixar PDF</button>}
      </li>)}</ul> : <p>Nenhuma carta vinculada.</p>}
      {noteId && <a href={`#/discount-letters?nota=${encodeURIComponent(noteId)}`}>Gerar Carta de Deságio</a>}
    </>}
  </details>;
}

import React, { useState } from "react";
import type { SkippedXmlNote } from "../../../../shared/types/domain";
import { formatCnpj, formatCurrencyFromCents, formatDateBr } from "../../../../shared/utils/format";
import { parseNfeExtractedPreview, xmlSkipReason } from "../xmlPreview";

// Notas da busca da Vulpe marcadas "Nao cadastrar esta nota nem mostrar
// novamente". "Voltar a mostrar" tira a marca e devolve o XML do coletor para a
// fila: a nota aparece na proxima busca da Vulpe do periodo dela, para lancar
// (e cobrar, se for o caso) normalmente.

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function partyLabel(party: { legalName: string | null; tradeName: string | null; cnpjCpf: string | null } | null | undefined): string {
  if (!party) return "-";
  const name = party.legalName ?? party.tradeName ?? "-";
  const doc = (party.cnpjCpf ?? "").replace(/\D/g, "");
  return doc.length === 14 ? `${name} · ${formatCnpj(doc)}` : doc.length === 11 ? `${name} · CPF` : name;
}

function reasonLabel(note: SkippedXmlNote): string {
  const reason = xmlSkipReason(note.extractedData);
  return reason === "PRODUTOR" ? "Compra de produtor" : reason === "ACRESCIMO" ? "Acréscimo" : "Marcada à mão";
}

export function SkippedXmlNotesPanel({ organizationId }: { organizationId: string }): JSX.Element {
  const today = new Date();
  // Do primeiro dia do mes anterior ate hoje.
  const [periodStart, setPeriodStart] = useState(localDate(new Date(today.getFullYear(), today.getMonth() - 1, 1)));
  const [periodEnd, setPeriodEnd] = useState(localDate(today));
  const [notes, setNotes] = useState<SkippedXmlNote[] | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function load(): Promise<void> {
    setLoading(true);
    setMessage("");
    try {
      const next = await window.operationsCafe.listSkippedXmlNotes({ organizationId, periodStart, periodEnd });
      setNotes(next);
      if (!next.length) setMessage("Nenhuma nota marcada para não cadastrar nesse período.");
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao buscar as notas.")}`);
    } finally {
      setLoading(false);
    }
  }

  async function restore(note: SkippedXmlNote, label: string): Promise<void> {
    setBusyKey(note.accessKey);
    try {
      const result = await window.operationsCafe.restoreSkippedXmlNote(note.accessKey);
      setNotes((current) => (current ?? []).filter((item) => item.accessKey !== note.accessKey));
      setMessage(result.warning
        ? `${label}: ${result.warning}`
        : `${label} volta a aparecer na próxima busca da Vulpe${note.issueDate ? ` de ${note.issueDate.slice(5, 7)}/${note.issueDate.slice(0, 4)}` : ""}. Lance e escolha o cliente normalmente.`);
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao voltar a mostrar a nota.")}`);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <details className="skipped-xml-notes" onToggle={(event) => { if ((event.target as HTMLDetailsElement).open && notes === null) void load(); }}>
      <summary>Notas marcadas para não cadastrar (busca da Vulpe)</summary>
      <p className="muted">Notas de acréscimo, compra de produtor ou marcadas à mão para não cadastrar. Use “Voltar a mostrar” para lançar uma delas: ela volta na próxima busca da Vulpe do período dela.</p>
      <form className="skipped-xml-notes__filters" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <label>Emitida de <input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} /></label>
        <label>até <input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} /></label>
        <button type="submit" disabled={loading}>{loading ? "Buscando..." : "Buscar"}</button>
      </form>
      {message ? <p className="muted" role="status">{message}</p> : null}
      {notes && notes.length ? (
        <div className="ui-table-wrap">
          <table className="ui-table" data-no-site-total>
            <thead>
              <tr><th>Data</th><th>NF</th><th>Emitente</th><th>Destinatário</th><th>Motivo</th><th className="align-right">Valor</th><th /></tr>
            </thead>
            <tbody>
              {notes.map((note) => {
                const preview = parseNfeExtractedPreview(note.extractedData);
                const label = `NF ${preview?.number ?? note.originalFileName}`;
                return (
                  <tr key={note.accessKey}>
                    <td>{note.issueDate ? formatDateBr(note.issueDate) : "-"}</td>
                    <td><strong>{preview?.number ?? "-"}</strong></td>
                    <td>{partyLabel(preview?.issuer)}</td>
                    <td>{partyLabel(preview?.recipient)}</td>
                    <td>{reasonLabel(note)}</td>
                    <td className="align-right">{preview?.productsAmountCents != null ? formatCurrencyFromCents(preview.productsAmountCents) : "-"}</td>
                    <td><button type="button" disabled={busyKey !== null} onClick={() => void restore(note, label)}>{busyKey === note.accessKey ? "Voltando..." : "Voltar a mostrar"}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}

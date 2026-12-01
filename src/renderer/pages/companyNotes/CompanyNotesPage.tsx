import React, { useMemo, useState } from "react";
import type { BootstrapData, CompanyPeriodNoteRow, CompanyPeriodNotesResult, CompanyPeriodNotesTotal } from "../../../shared/types/domain";
import { formatCnpj, formatCurrencyFromCents, formatDateBr } from "../../../shared/utils/format";
import { DateInput, EmptyState, Input, PageHeader } from "../../design-system";
import { AdminBlock } from "../../components/layout/SectionPrimitives";

// Notas por fornecedor: escolhe um fornecedor (nome ou CNPJ) e um periodo e ve
// as notas que ele emitiu, separadas em duas partes nos mesmos moldes -- para a
// Villa/Grao (entrada, controle do que foi pedido) e para outras empresas (ex.:
// PRIME -> MASSIMO ZANETE) --, cada uma com quantidade de sacas, valor total e
// a lista das notas. So na empresa em que esta operando ou em todas.

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatSacks(value: string | number): string {
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString("pt-BR", { maximumFractionDigits: 4 }) : String(value);
}

function errorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "Falha ao buscar as notas.";
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

// Totais de um grupo de notas (depois do filtro de unidade).
function sumRows(rows: CompanyPeriodNoteRow[]): CompanyPeriodNotesTotal {
  const sacks = rows.reduce((sum, row) => sum + Number(row.sacksDecimal || 0), 0);
  return { documents: rows.length, sacksDecimal: String(Math.round(sacks * 10000) / 10000), totalAmountCents: rows.reduce((sum, row) => sum + row.totalAmountCents, 0) };
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, "\"\"")}"` : text;
}

function NotesGroup({ title, rows, total, emptyLabel }: { title: string; rows: CompanyPeriodNoteRow[]; total: CompanyPeriodNotesTotal; emptyLabel: string }): JSX.Element {
  return (
    <AdminBlock title={title}>
      {rows.length ? (
        <>
          <div className="company-notes__cards">
            <article className="company-notes__card"><span>Quantidade de sacas</span><strong>{formatSacks(total.sacksDecimal)}</strong><small>{total.documents} nota(s)</small></article>
            <article className="company-notes__card"><span>Valor total das notas</span><strong>{formatCurrencyFromCents(total.totalAmountCents)}</strong><small>{total.documents} nota(s)</small></article>
          </div>
          <div className="ui-table-wrap company-notes__table">
            <table className="ui-table" data-no-site-total>
              <thead>
                <tr>
                  <th>Data</th><th>NF</th><th>Emitente → Destinatário</th><th>Nossa empresa</th><th>Cliente/corretor</th><th>Operação</th><th>Tipo</th><th>Produto</th>
                  <th className="align-right">Sacas</th><th className="align-right">Valor da nota</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.documentId}>
                    <td>{formatDateBr(row.issueDate)}</td>
                    <td><strong>{row.documentNumber}</strong></td>
                    <td title={`${row.issuerName ?? "-"} → ${row.recipientName ?? "-"}`}>{row.issuerLabel ?? "-"} <span className="muted">→</span> {row.recipientLabel ?? "-"}</td>
                    <td>{row.ownEntityLabel}</td>
                    <td>{row.responsiblePartnerName ?? "-"}</td>
                    <td>{row.operationLabel}</td>
                    <td>{row.scopeLabel}</td>
                    <td>{row.productNames.join(", ") || "-"}</td>
                    <td className="align-right">{formatSacks(row.sacksDecimal)}</td>
                    <td className="align-right">{formatCurrencyFromCents(row.totalAmountCents)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={8}><strong>Total ({total.documents} nota(s))</strong></td>
                  <td className="align-right"><strong>{formatSacks(total.sacksDecimal)}</strong></td>
                  <td className="align-right"><strong>{formatCurrencyFromCents(total.totalAmountCents)}</strong></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : <p className="muted">{emptyLabel}</p>}
    </AdminBlock>
  );
}

export function CompanyNotesPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? null;
  const ownLegalEntity = data.legalEntities.find((entity) => entity.id === ownLegalEntityId) ?? null;
  const today = localDate(new Date());
  const [search, setSearch] = useState("");
  const [periodStart, setPeriodStart] = useState(today);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [scope, setScope] = useState<"CURRENT" | "ALL">("CURRENT");
  const [result, setResult] = useState<CompanyPeriodNotesResult | null>(null);
  // Unidade do fornecedor (CNPJ emitente): "" = todas (ex.: PRIME COFFEE MG e SP).
  const [unitCnpj, setUnitCnpj] = useState("");
  const [searchedLabel, setSearchedLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function find(): Promise<void> {
    if (loading) return;
    setMessage("");
    setLoading(true);
    try {
      const next = await window.operationsCafe.listCompanyPeriodNotes({
        organizationId: scope === "CURRENT" ? organizationId : null,
        ownLegalEntityId: scope === "CURRENT" ? ownLegalEntityId : null,
        search,
        periodStart,
        periodEnd
      });
      setResult(next);
      setUnitCnpj("");
      setSearchedLabel(`${search.trim()} · ${periodStart === periodEnd ? formatDateBr(periodStart) : `${formatDateBr(periodStart)} a ${formatDateBr(periodEnd)}`} · ${scope === "CURRENT" ? ownLegalEntity?.tradeName ?? "empresa atual" : "todas as empresas"}`);
      if (!next.rows.length) setMessage("Nenhuma nota emitida por essa empresa no período.");
    } catch (error) {
      setResult(null);
      setMessage(errorText(error));
    } finally {
      setLoading(false);
    }
  }

  const visibleRows = useMemo(() => (result?.rows ?? []).filter((row) => !unitCnpj || row.issuerCnpj === unitCnpj), [result, unitCnpj]);
  const ownRows = visibleRows.filter((row) => row.toOwnCompany);
  const otherRows = visibleRows.filter((row) => !row.toOwnCompany);

  function downloadCsv(): void {
    if (!visibleRows.length) return;
    const header = ["Grupo", "Data", "NF", "Emitente", "CNPJ emitente", "Destinatario", "Nossa empresa", "Cliente/corretor", "Operacao", "Tipo", "Produto", "Sacas", "Valor da nota"];
    const lines = [...visibleRows].sort((left, right) => Number(right.toOwnCompany) - Number(left.toOwnCompany)).map((row) => [
      row.toOwnCompany ? "Para Villa/Grao" : "Para outras empresas", formatDateBr(row.issueDate), row.documentNumber, row.issuerLabel ?? row.issuerName ?? "", row.issuerCnpj ? formatCnpj(row.issuerCnpj) : "", row.recipientName ?? "", row.ownEntityLabel,
      row.responsiblePartnerName ?? "", row.operationLabel, row.scopeLabel, row.productNames.join(", "), formatSacks(row.sacksDecimal),
      (row.totalAmountCents / 100).toFixed(2).replace(".", ",")
    ].map(csvCell).join(";"));
    const blob = new Blob([`﻿${[header.join(";"), ...lines].join("\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Notas ${search.trim() || "fornecedor"} ${periodStart} a ${periodEnd}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <section className="content-section settings company-notes">
      <PageHeader eyebrow="Operações" title="Notas por fornecedor" description="Escolha o fornecedor e o período: veja as notas que ele emitiu para a Villa ou a Grão e para outras empresas, com sacas e valor de cada uma." />

      <AdminBlock title="Busca">
        <form className="company-notes__filters" onSubmit={(event) => { event.preventDefault(); void find(); }}>
          <Input label="Fornecedor (nome ou CNPJ)" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ex.: PRIME ou 12.345.678" />
          <DateInput label="De" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
          <DateInput label="Até" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
          <fieldset className="company-notes__scope">
            <legend>Onde procurar</legend>
            <label><input type="radio" checked={scope === "CURRENT"} onChange={() => setScope("CURRENT")} /> Só {ownLegalEntity?.tradeName ?? "a empresa em que estou operando"}</label>
            <label><input type="radio" checked={scope === "ALL"} onChange={() => setScope("ALL")} /> Todas as empresas (Villa e Grão)</label>
          </fieldset>
          <button className="primary" type="submit" disabled={loading || !search.trim()}>{loading ? "Buscando..." : "Buscar notas"}</button>
        </form>
        {message ? <p className="muted" role="status">{message}</p> : null}
        {result && result.rows.length ? (
          <div className="company-notes__toolbar">
            <span className="muted">{searchedLabel}{result.matchedNames.length ? ` · Fornecedor(es) encontrado(s): ${result.matchedNames.join(", ")}` : ""}</span>
            <button type="button" onClick={downloadCsv}>Baixar planilha (CSV)</button>
          </div>
        ) : null}
        {result && result.issuers.length > 1 ? (
          <div className="company-notes__units" role="group" aria-label="Unidade do fornecedor">
            <span>Unidade:</span>
            <button type="button" className={!unitCnpj ? "active" : ""} onClick={() => setUnitCnpj("")}>Todas ({result.rows.length})</button>
            {result.issuers.map((unit) => (
              <button key={unit.cnpj} type="button" className={unitCnpj === unit.cnpj ? "active" : ""} onClick={() => setUnitCnpj(unit.cnpj)} title={unit.name ?? undefined}>
                {unit.label} · {formatCnpj(unit.cnpj)} ({unit.documents})
              </button>
            ))}
          </div>
        ) : null}
      </AdminBlock>

      {result && result.rows.length ? (
        <>
          <NotesGroup title="Para a Villa / Grão (entrada)" rows={ownRows} total={sumRows(ownRows)} emptyLabel="Nenhuma nota desse fornecedor (ou dessa unidade) para a Villa ou a Grão no período." />
          <NotesGroup title="Para outras empresas" rows={otherRows} total={sumRows(otherRows)} emptyLabel="Nenhuma nota desse fornecedor (ou dessa unidade) para outras empresas no período." />
        </>
      ) : !result ? (
        <EmptyState title="Escolha o fornecedor e o período" description="Digite o nome ou o CNPJ do fornecedor, as datas e clique em Buscar notas." />
      ) : null}
    </section>
  );
}

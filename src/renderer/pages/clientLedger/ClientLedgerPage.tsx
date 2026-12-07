import React, { useCallback, useEffect, useState } from "react";
import type { BootstrapData, BusinessPartner, BusinessPartnerLegalEntity, ClientLedgerEntry, Operation } from "../../../shared/types/domain";
import { formatCnpj, formatCurrencyFromCents, formatDateBr, parseCurrencyToCents } from "../../../shared/utils/format";
import { BuildingIcon, ConfirmationDialog, DateInput, EmptyState, FilterBar, PageHeader } from "../../design-system";
import { Feedback } from "../../components/feedback/Feedback";
import { SelectField, TextField } from "../../components/forms/LegacyFields";
import { PartnerQuickSearch } from "../../components/forms/PartnerQuickSearch";
import { AdminBlock, FormGrid } from "../../components/layout/SectionPrimitives";
import { ClientLedgerTable } from "./components/ClientLedgerTable";
import { requestTextInput } from "../../utils/dialogs";

function localDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Datas de um lancamento que se repete. Mensal: mesmo dia de cada mes (dia 31
// vira o ultimo dia nos meses mais curtos). Semanal: a cada 7 dias.
export function recurringDates(firstDate: string, frequency: "MONTHLY" | "WEEKLY", count: number): string[] {
  const [year, month, day] = firstDate.split("-").map(Number);
  const dates: string[] = [];
  for (let index = 0; index < count; index += 1) {
    if (frequency === "WEEKLY") {
      dates.push(localDateInputValue(new Date(year, month - 1, day + index * 7)));
    } else {
      const lastDay = new Date(year, month - 1 + index + 1, 0).getDate();
      dates.push(localDateInputValue(new Date(year, month - 1 + index, Math.min(day, lastDay))));
    }
  }
  return dates;
}

const RECURRING_PREFIX = "REPETE-";

// "06/12/2026" ou "2026-12-06" -> "2026-12-06"; null se a data nao existir.
export function parseTypedDate(value: string): string | null {
  const text = value.trim();
  const br = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parts = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number);
  const candidate = new Date(year, month - 1, day);
  if (candidate.getFullYear() !== year || candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
  return localDateInputValue(candidate);
}

function currentMonthToDateRange(): { periodStart: string; periodEnd: string } {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), 1);
  return { periodStart: localDateInputValue(start), periodEnd: localDateInputValue(today) };
}

export function ClientLedgerPage({ data }: { data: BootstrapData }): JSX.Element {
  const organizationId = data.profile?.defaultOrganizationId ?? data.organizations[0]?.id ?? "";
  const ownLegalEntityId = data.profile?.defaultLegalEntityId ?? data.legalEntities.find((item) => item.organizationId === organizationId)?.id ?? "";
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [clientId, setClientId] = useState("");
  const [partnerLegalEntities, setPartnerLegalEntities] = useState<BusinessPartnerLegalEntity[]>([]);
  const [clientLegalEntities, setClientLegalEntities] = useState<BusinessPartnerLegalEntity[]>([]);
  const [showClientDetails, setShowClientDetails] = useState(false);
  const [entries, setEntries] = useState<ClientLedgerEntry[]>([]);
  const [upcomingEntries, setUpcomingEntries] = useState<ClientLedgerEntry[]>([]);
  const [confirmedOperations, setConfirmedOperations] = useState<Operation[]>([]);
  const [amount, setAmount] = useState("5000,00");
  const [entryDate, setEntryDate] = useState(() => localDateInputValue(new Date()));
  const [applyNow, setApplyNow] = useState(true);
  const [movementKind, setMovementKind] = useState<"ADIANTAMENTO" | "ACRESCIMO" | "EMPRESTIMO">("ADIANTAMENTO");
  const [movementNotes, setMovementNotes] = useState("");
  const [loanCollectionDueDate, setLoanCollectionDueDate] = useState("");
  const [repeat, setRepeat] = useState<"NONE" | "MONTHLY" | "WEEKLY">("NONE");
  const [repeatCount, setRepeatCount] = useState("12");
  const [periodStart, setPeriodStart] = useState(() => currentMonthToDateRange().periodStart);
  const [periodEnd, setPeriodEnd] = useState(() => currentMonthToDateRange().periodEnd);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const clients = await window.operationsCafe.listBusinessPartners({ role: "CLIENT", status: "active" });
    setPartners(clients);
    // Empresas/CNPJs sem cliente/corretor dono nao aparecem percorrendo os
    // parceiros -- precisa buscar as soltas separadamente e juntar (ver
    // mesmo padrao em PartnersPage/OperationsPage/ChargesPage).
    const [linkedLegalEntities, unlinkedLegalEntities] = await Promise.all([
      window.operationsCafe.listPartnerLegalEntitiesForPartners(clients.map((partner) => partner.id)).then((rows) => [rows]),
      organizationId ? window.operationsCafe.listUnlinkedPartnerLegalEntities(organizationId) : Promise.resolve([])
    ]);
    setPartnerLegalEntities([...linkedLegalEntities.flat(), ...unlinkedLegalEntities]);
    const selected = clientId;
    if (selected) {
      const today = localDateInputValue(new Date());
      // As quatro consultas do cliente saem juntas (antes iam uma de cada vez).
      const [periodEntries, futureEntries, confirmed, clientEntities] = await Promise.all([
        window.operationsCafe.listLedgerEntries({ organizationId, ownLegalEntityId, clientPartnerId: selected, periodStart: periodStart || null, periodEnd: periodEnd || null }),
        // Lancamentos com data futura (repeticoes ja programadas) ficam visiveis a parte.
        window.operationsCafe.listLedgerEntries({ organizationId, ownLegalEntityId, clientPartnerId: selected, periodStart: periodEnd && periodEnd > today ? periodEnd : today, periodEnd: null }),
        // Notas confirmadas ainda sem cobranca emitida tambem entram no total --
        // o dono quer ver o que o cliente deve desde o lancamento da nota, nao
        // so' depois que a cobranca formal for gerada.
        window.operationsCafe.listOperations({ organizationId, ownLegalEntityId, responsiblePartnerId: selected, status: "CONFIRMED", periodStart: periodStart || undefined, periodEnd: periodEnd || undefined }),
        window.operationsCafe.listPartnerLegalEntities(selected)
      ]);
      setEntries(periodEntries);
      setUpcomingEntries(futureEntries.filter((entry) => entry.status !== "CANCELLED" && entry.entryDate > (periodEnd || today)));
      setConfirmedOperations(confirmed);
      setClientLegalEntities(clientEntities);
    } else {
      setEntries([]);
      setUpcomingEntries([]);
      setConfirmedOperations([]);
    }
  }, [organizationId, ownLegalEntityId, clientId, periodStart, periodEnd]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    setShowClientDetails(false);
    setMovementNotes("");
  }, [clientId]);

  const MOVEMENT_KIND_CONFIG: Record<typeof movementKind, { entryType: "ADVANCE_RECEIVED" | "SURCHARGE" | "LOAN"; effect: "REDUCE_RECEIVABLE" | "INCREASE_RECEIVABLE"; description: string; actionLabel: string; confirmedMessage: string; draftMessage: string }> = {
    ADIANTAMENTO: { entryType: "ADVANCE_RECEIVED", effect: "REDUCE_RECEIVABLE", description: "Adiantamento recebido", actionLabel: "Registrar adiantamento", confirmedMessage: "Adiantamento registrado e ja abatido do saldo.", draftMessage: "Adiantamento registrado, mas ainda nao abate do saldo (confirme depois quando quiser aplicar)." },
    ACRESCIMO: { entryType: "SURCHARGE", effect: "INCREASE_RECEIVABLE", description: "Acrescimo", actionLabel: "Registrar acrescimo", confirmedMessage: "Acrescimo registrado e ja somado ao saldo.", draftMessage: "Acrescimo registrado, mas ainda nao soma no saldo (confirme depois quando quiser aplicar)." },
    EMPRESTIMO: { entryType: "LOAN", effect: "INCREASE_RECEIVABLE", description: "Emprestimo", actionLabel: "Registrar emprestimo", confirmedMessage: "Emprestimo registrado e ja somado ao saldo.", draftMessage: "Emprestimo registrado, mas ainda nao soma no saldo (confirme depois quando quiser aplicar)." }
  };

  async function createLedgerMovement(): Promise<void> {
    if (!clientId) {
      setMessage("Selecione um cliente antes de registrar o lançamento.");
      return;
    }

    const amountCents = parseCurrencyToCents(amount);

    if (amountCents <= 0) {
      setMessage("Informe um valor maior que zero.");
      return;
    }

    if (movementKind !== "ADIANTAMENTO" && !movementNotes.trim()) {
      setMessage("Informe uma observação para o acréscimo ou empréstimo.");
      return;
    }

    const config = MOVEMENT_KIND_CONFIG[movementKind];
    const occurrences = repeat === "NONE" ? 1 : Number(repeatCount);
    if (repeat !== "NONE" && (!Number.isInteger(occurrences) || occurrences < 2 || occurrences > 60)) {
      setMessage("Informe de 2 a 60 repetições.");
      return;
    }
    const dates = repeat === "NONE" ? [entryDate] : recurringDates(entryDate, repeat, occurrences);
    // Os lancamentos de uma mesma repeticao compartilham a referencia, para
    // poder cancelar "esta e as proximas" de uma vez.
    const referenceNumber = repeat === "NONE" ? null : `${RECURRING_PREFIX}${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    try {
      for (const date of dates) {
        await window.operationsCafe.createLedgerEntry({
          organizationId,
          ownLegalEntityId,
          clientPartnerId: clientId,
          clientChargeId: null,
          entryType: config.entryType,
          effect: config.effect,
          amountCents,
          entryDate: date,
          description: config.description,
          referenceNumber,
          notes: movementNotes.trim() || null,
          attachmentPath: null,
          availableAmountCents: amountCents,
          status: applyNow ? "CONFIRMED" : "DRAFT",
          collectionDueDate: movementKind === "EMPRESTIMO" ? (loanCollectionDueDate || null) : null
        });
      }

      setMessage(repeat === "NONE"
        ? (applyNow ? config.confirmedMessage : config.draftMessage)
        : `${dates.length} lançamentos criados, de ${formatDateBr(dates[0])} a ${formatDateBr(dates[dates.length - 1])}. Cada um entra na cobrança do período da sua data.`);
      setRepeat("NONE");
      setEntryDate(localDateInputValue(new Date()));
      setMovementNotes("");
      setLoanCollectionDueDate("");
      await load();
    } catch (errorValue) {
      setMessage(
        `Erro: ${
          errorValue instanceof Error
            ? errorValue.message
            : "falha ao registrar o lançamento."
        }`
      );
    }
  }

  // Editar lancamento extra (descricao, observacao e valor). Nas repeticoes da'
  // para levar a mesma correcao para as proximas parcelas ainda nao cobradas.
  const [editing, setEditing] = useState<{ entry: ClientLedgerEntry; description: string; notes: string; amount: string; following: boolean } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  function startEdit(entry: ClientLedgerEntry): void {
    setEditing({ entry, description: entry.description, notes: entry.notes ?? "", amount: (entry.amountCents / 100).toFixed(2).replace(".", ","), following: false });
  }

  const followingCount = editing?.entry.referenceNumber?.startsWith(RECURRING_PREFIX)
    ? [...entries, ...upcomingEntries].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index && item.id !== editing.entry.id && item.referenceNumber === editing.entry.referenceNumber && item.status !== "CANCELLED" && item.entryDate >= editing.entry.entryDate).length
    : 0;

  async function saveEdit(): Promise<void> {
    if (!editing || savingEdit) return;
    const amountCents = parseCurrencyToCents(editing.amount);
    if (!amountCents || amountCents <= 0) { setMessage("Erro: informe um valor maior que zero."); return; }
    if (!editing.description.trim()) { setMessage("Erro: informe a descrição."); return; }
    setSavingEdit(true);
    try {
      const result = await window.operationsCafe.updateLedgerEntry({ id: editing.entry.id, description: editing.description.trim(), notes: editing.notes.trim() || null, amountCents, applyToFollowing: editing.following });
      const count = result.updated.length;
      setMessage(`${count === 1 ? "Lançamento atualizado." : `${count} lançamentos atualizados (este e as próximas parcelas).`}${result.skipped ? ` ${result.skipped} parcela(s) já usada(s) em cobrança ficaram como estavam.` : ""}`);
      setEditing(null);
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao editar o lançamento."}`);
    } finally {
      setSavingEdit(false);
    }
  }

  // Adianta (ou adia) um lancamento programado -- ex.: a parcela do dia 6 que
  // o cliente pagou hoje. Sugere a data de hoje; aceita dd/mm/aaaa.
  async function rescheduleEntry(entry: ClientLedgerEntry): Promise<void> {
    const typed = await requestTextInput({
      title: "Adiantar / mudar data",
      label: `Lançamento de ${formatCurrencyFromCents(entry.amountCents)} previsto para ${formatDateBr(entry.entryDate)}. Nova data (dd/mm/aaaa):`,
      initialValue: formatDateBr(localDateInputValue(new Date()))
    });
    if (!typed?.trim()) return;
    const newDate = parseTypedDate(typed);
    if (!newDate) {
      setMessage("Erro: data inválida. Use o formato dd/mm/aaaa.");
      return;
    }
    try {
      await window.operationsCafe.rescheduleLedgerEntry(entry.id, newDate);
      setMessage(`Lançamento de ${formatCurrencyFromCents(entry.amountCents)} passou de ${formatDateBr(entry.entryDate)} para ${formatDateBr(newDate)}. Na cobrança, ele entra no período da nova data.`);
      await load();
    } catch (errorValue) {
      setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao mudar a data do lançamento."}`);
    }
  }

  const client = partners.find((item) => item.id === clientId) ?? null;
  const primaryLegalEntity = clientLegalEntities.find((item) => item.isPrimary) ?? clientLegalEntities[0] ?? null;

  const sumByType = (type: ClientLedgerEntry["entryType"]) => entries.filter((entry) => entry.status === "CONFIRMED" && entry.entryType === type).reduce((sum, entry) => sum + entry.amountCents, 0);
  // Servico ja lancado (nota confirmada) mas ainda sem cobranca formal emitida
  // -- billingStatus so' vira 'BILLED' quando a cobranca e' emitida, entao
  // qualquer coisa antes disso (UNBILLED ou RESERVED num rascunho) ainda nao
  // tem lancamento SERVICE_CHARGE na conta-corrente. Somamos aqui pra nao
  // esperar a cobranca existir pra aparecer o que o cliente deve.
  const liveUnbilledServiceCents = confirmedOperations
    .filter((operation) => operation.operationType !== "PURCHASE" && operation.billingStatus !== "BILLED")
    .reduce((sum, operation) => sum + operation.serviceAmountCents, 0);
  const totalServiceCents = sumByType("SERVICE_CHARGE") + liveUnbilledServiceCents;
  const advanceCents = sumByType("ADVANCE_RECEIVED");
  const creditCents = sumByType("CREDIT");
  const paymentCents = sumByType("PAYMENT_RECEIVED");
  const surchargeCents = sumByType("SURCHARGE") + sumByType("LOAN") + sumByType("MANUAL_ADJUSTMENT");
  const balanceCents = entries.filter((entry) => entry.status === "CONFIRMED").reduce((sum, entry) => sum + (entry.effect === "INCREASE_RECEIVABLE" ? entry.amountCents : -entry.amountCents), 0) + liveUnbilledServiceCents;

  return (
    <section className="content-section settings">
      <PageHeader eyebrow="Conta-corrente" title="Conta-corrente do cliente" description="Adiantamentos, creditos, pagamentos e saldo do cliente selecionado." />

      <AdminBlock title="Cliente">
        <FormGrid>
          <PartnerQuickSearch label="Cliente" value={clientId} onChange={setClientId} partners={partners} legalEntities={partnerLegalEntities} />
        </FormGrid>
        {client ? (
          <div className="client-header-card">
            <span className="client-header-card__icon"><BuildingIcon /></span>
            <div className="client-header-card__info">
              <strong>{client.displayName}</strong>
              <span className="muted">Cliente desde {formatDateBr(client.createdAt)}{primaryLegalEntity?.cnpj ? ` - CNPJ ${formatCnpj(primaryLegalEntity.cnpj)}` : ""}</span>
            </div>
            <button onClick={() => setShowClientDetails((current) => !current)}>{showClientDetails ? "Ocultar dados" : "Ver dados do cliente"}</button>
          </div>
        ) : null}
        {showClientDetails && primaryLegalEntity ? (
          <dl className="kv-list">
            <div><dt>Razao social</dt><dd>{primaryLegalEntity.legalName}</dd></div>
            <div><dt>Cidade/UF</dt><dd>{primaryLegalEntity.city ?? "-"}/{primaryLegalEntity.state ?? "-"}</dd></div>
            <div><dt>E-mail</dt><dd>{primaryLegalEntity.email ?? "-"}</dd></div>
            <div><dt>Telefone</dt><dd>{primaryLegalEntity.phone ?? "-"}</dd></div>
          </dl>
        ) : null}
      </AdminBlock>

      {/* Sem cliente escolhido, o resumo e o historico so mostrariam zeros. */}
      {clientId ? <>
      <FilterBar activeCount={[periodStart !== currentMonthToDateRange().periodStart, periodEnd !== currentMonthToDateRange().periodEnd].filter(Boolean).length} onClear={() => { const defaults = currentMonthToDateRange(); setPeriodStart(defaults.periodStart); setPeriodEnd(defaults.periodEnd); }}>
        <DateInput label="Periodo - inicio" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} />
        <DateInput label="Periodo - fim" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} />
      </FilterBar>

      <AdminBlock title="Resumo da conta-corrente">
        <div className="ledger-summary-row">
          <article><span>Total dos servicos</span><strong>{formatCurrencyFromCents(totalServiceCents)}</strong></article>
          <span className="ledger-summary-row__op">+</span>
          <article><span>Acrescimos/Emprestimos</span><strong>{formatCurrencyFromCents(surchargeCents)}</strong></article>
          <span className="ledger-summary-row__op">-</span>
          <article><span>Adiantamentos</span><strong>{formatCurrencyFromCents(advanceCents)}</strong></article>
          <span className="ledger-summary-row__op">-</span>
          <article><span>Creditos</span><strong>{formatCurrencyFromCents(creditCents)}</strong></article>
          <span className="ledger-summary-row__op">-</span>
          <article><span>Pagamentos recebidos</span><strong>{formatCurrencyFromCents(paymentCents)}</strong></article>
          <span className="ledger-summary-row__op">=</span>
          <article className="ledger-summary-row__final"><span>Saldo a receber</span><strong>{formatCurrencyFromCents(balanceCents)}</strong></article>
        </div>
        {liveUnbilledServiceCents > 0 ? <p className="muted">Inclui {formatCurrencyFromCents(liveUnbilledServiceCents)} de notas ja confirmadas mas ainda sem cobranca emitida.</p> : null}
      </AdminBlock>

      <AdminBlock title="Lancamentos extras">
        <FormGrid>
          <SelectField
            label="Tipo de lancamento"
            value={movementKind}
            onChange={(value) => setMovementKind(value as typeof movementKind)}
            options={[
              ["ADIANTAMENTO", "Adiantamento (abate o saldo)"],
              ["ACRESCIMO", "Acrescimo (soma no saldo)"],
              ["EMPRESTIMO", "Emprestimo (soma no saldo)"]
            ]}
          />
          <TextField label="Valor (R$)" value={amount} onChange={setAmount} />
          <DateInput label={repeat === "NONE" ? "Data do lancamento" : "Data do primeiro lancamento"} value={entryDate} onChange={(event) => setEntryDate(event.target.value)} />
          <SelectField
            label="Repetir"
            value={repeat}
            onChange={(value) => setRepeat(value as typeof repeat)}
            options={[["NONE", "Nao repetir"], ["MONTHLY", "Todo mes (mesmo dia)"], ["WEEKLY", "Toda semana (mesmo dia da semana)"]]}
          />
          {repeat !== "NONE" ? <TextField label="Quantas vezes" value={repeatCount} onChange={setRepeatCount} /> : null}
          {movementKind === "EMPRESTIMO" ? (
            <DateInput label="Data prevista de cobranca (opcional)" value={loanCollectionDueDate} onChange={(event) => setLoanCollectionDueDate(event.target.value)} />
          ) : null}
          <TextField
            label={movementKind === "ADIANTAMENTO" ? "Observacao (opcional)" : "Observacao"}
            value={movementNotes}
            onChange={setMovementNotes}
          />
          <label className="checkbox">
            <input type="checkbox" checked={applyNow} onChange={(event) => setApplyNow(event.target.checked)} /> Ja abater/somar no saldo agora
          </label>
          <button className="primary" onClick={() => void createLedgerMovement()}>{MOVEMENT_KIND_CONFIG[movementKind].actionLabel}</button>
        </FormGrid>
        {!applyNow ? <p className="muted">Sem marcar, o lancamento fica registrado no historico mas nao entra no saldo ate ser confirmado.</p> : null}
        {repeat !== "NONE" && entryDate ? <p className="muted">Serao criados {Number(repeatCount) || 0} lancamentos: {recurringDates(entryDate, repeat, Math.min(Math.max(Number(repeatCount) || 0, 0), 60)).slice(0, 4).map((date) => formatDateBr(date)).join(", ")}{Number(repeatCount) > 4 ? "..." : ""}. Na cobranca, cada um so entra no periodo que contem a sua data.</p> : null}
        {movementKind !== "ADIANTAMENTO" ? <p className="muted">A observacao e obrigatoria para acrescimos e emprestimos.</p> : null}
        {movementKind !== "ADIANTAMENTO" ? <p className="muted">Acrescimos e emprestimos aumentam o quanto o cliente deve -- quando houver uma cobranca em aberto para ele, esse valor aparece automaticamente em "Acrescimos" na tela de Cobrancas.</p> : null}
        {movementKind === "EMPRESTIMO" ? <p className="muted">Informando a data prevista de cobranca, o emprestimo aparece como alerta no Dashboard a partir dessa data ate ser marcado como cobrado.</p> : null}
      </AdminBlock>

      <AdminBlock title="Historico de lancamentos">
        {entries.length ? <ClientLedgerTable
          entries={entries}
          onMarkLoanCollected={async (id) => { await window.operationsCafe.markLoanCollected(id); await load(); }}
          onReschedule={rescheduleEntry}
          onEdit={startEdit}
          onCancelSeries={async (entry) => {
            const series = [...entries, ...upcomingEntries].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index && item.referenceNumber === entry.referenceNumber && item.status !== "CANCELLED" && item.entryDate >= entry.entryDate && (item.availableAmountCents ?? 0) === item.amountCents);
            const reason = await requestTextInput({ title: "Cancelar esta e as próximas", label: `Serão cancelados ${series.length} lançamento(s) ainda não cobrados desta repetição (a partir de ${formatDateBr(entry.entryDate)}). Motivo:`, initialValue: "Valor mudou" });
            if (!reason?.trim()) return;
            try {
              for (const item of series) await window.operationsCafe.cancelLedgerEntry(item.id, reason.trim());
              setMessage(`${series.length} lançamento(s) cancelado(s).`);
              await load();
            } catch (errorValue) {
              setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cancelar os lançamentos."}`);
            }
          }}
          onCancel={async (id) => {
            // window.prompt nao existe no Electron e alguns navegadores bloqueiam; usa a janela do proprio app.
            const reason = await requestTextInput({ title: "Cancelar lançamento", label: "Informe o motivo do cancelamento", initialValue: "Lançamento incorreto" });
            if (!reason?.trim()) return;
            try {
              await window.operationsCafe.cancelLedgerEntry(id, reason.trim());
              setMessage("Lançamento cancelado. O valor foi retirado do saldo.");
              await load();
            } catch (errorValue) {
              setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cancelar o lançamento."}`);
            }
          }}
        /> : <EmptyState title="Nenhum lancamento" description="Este cliente ainda nao possui movimentos na conta-corrente no periodo selecionado." />}
      </AdminBlock>
      {upcomingEntries.length ? (
        <AdminBlock title="Proximos lancamentos programados">
          <p className="muted">Lancamentos com data depois do periodo acima (repeticoes ja criadas). Cada um entra na cobranca do periodo da sua data. Se o cliente pagar antes, use "Adiantar / mudar data".</p>
          <ClientLedgerTable
            entries={[...upcomingEntries].sort((left, right) => left.entryDate.localeCompare(right.entryDate))}
            onReschedule={rescheduleEntry}
            onEdit={startEdit}
            onCancelSeries={async (entry) => {
              const series = [...entries, ...upcomingEntries].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index && item.referenceNumber === entry.referenceNumber && item.status !== "CANCELLED" && item.entryDate >= entry.entryDate && (item.availableAmountCents ?? 0) === item.amountCents);
              const reason = await requestTextInput({ title: "Cancelar esta e as próximas", label: `Serão cancelados ${series.length} lançamento(s) ainda não cobrados desta repetição (a partir de ${formatDateBr(entry.entryDate)}). Motivo:`, initialValue: "Valor mudou" });
              if (!reason?.trim()) return;
              try {
                for (const item of series) await window.operationsCafe.cancelLedgerEntry(item.id, reason.trim());
                setMessage(`${series.length} lançamento(s) cancelado(s).`);
                await load();
              } catch (errorValue) {
                setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cancelar os lançamentos."}`);
              }
            }}
            onCancel={async (id) => {
              const reason = await requestTextInput({ title: "Cancelar lançamento", label: "Informe o motivo do cancelamento", initialValue: "Lançamento incorreto" });
              if (!reason?.trim()) return;
              try {
                await window.operationsCafe.cancelLedgerEntry(id, reason.trim());
                setMessage("Lançamento cancelado.");
                await load();
              } catch (errorValue) {
                setMessage(`Erro: ${errorValue instanceof Error ? errorValue.message : "falha ao cancelar o lançamento."}`);
              }
            }}
          />
        </AdminBlock>
      ) : null}
      </> : <EmptyState title="Escolha um cliente" description="Digite o nome, CNPJ ou cidade acima para ver o saldo, os lançamentos e o histórico da conta-corrente." />}
      <Feedback message={message} />
      <ConfirmationDialog
        open={Boolean(editing)}
        title="Editar lançamento"
        confirmLabel={savingEdit ? "Salvando…" : editing?.following && followingCount ? `Salvar este e as próximas (${followingCount + 1})` : "Salvar"}
        onCancel={() => { if (!savingEdit) setEditing(null); }}
        onConfirm={() => void saveEdit()}
      >
        {editing ? (
          <div className="ledger-edit">
            <p className="muted">{formatDateBr(editing.entry.entryDate)} · para mudar a data, use "Adiantar / mudar data".</p>
            <TextField label="Descrição" value={editing.description} onChange={(value) => setEditing({ ...editing, description: value })} />
            <TextField label={["SURCHARGE", "LOAN"].includes(editing.entry.entryType) ? "Observação" : "Observação (opcional)"} value={editing.notes} onChange={(value) => setEditing({ ...editing, notes: value })} />
            <TextField label="Valor (R$)" value={editing.amount} onChange={(value) => setEditing({ ...editing, amount: value })} />
            {followingCount ? (
              <label className="checkbox">
                <input type="checkbox" checked={editing.following} onChange={(event) => setEditing({ ...editing, following: event.target.checked })} /> Aplicar também às próximas {followingCount} parcela(s) desta repetição
              </label>
            ) : null}
            {editing.following ? <p className="muted">As parcelas que já entraram em cobrança não mudam.</p> : null}
          </div>
        ) : null}
      </ConfirmationDialog>
    </section>
  );
}

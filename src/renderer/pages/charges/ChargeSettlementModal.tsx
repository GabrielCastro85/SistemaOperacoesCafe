import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { ClientCharge, ClientChargeDetail, ClientPayment, PaymentMethod } from "../../../shared/types/domain";
import { formatCurrencyFromCents, formatCurrencyInput, formatDateOnlyBr, parseCurrencyToCents } from "../../../shared/utils/format";
import { formatStatusLabel } from "../../../shared/utils/statusLabels";

// Baixa direto da lista de cobrancas (Historico). Usa os mesmos metodos que a
// baixa da tela da cobranca (registerPayment em ChargesPage): emite o rascunho
// se preciso, grava o desconto na baixa, cria o pagamento, aloca na cobranca e
// gera o recibo. O pagamento entra na empresa e no cliente da propria
// cobranca (o backend recusa pagamento fora desse escopo).

const PAYMENT_METHODS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "PIX", label: "PIX" },
  { value: "BANK_TRANSFER", label: "Transferência (TED/DOC)" },
  { value: "CASH", label: "Dinheiro" },
  { value: "CHECK", label: "Cheque" },
  { value: "OFFSET", label: "Compensação" },
  { value: "OTHER", label: "Outro" }
];

function todayInputValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function errorText(errorValue: unknown, fallback: string): string {
  return errorValue instanceof Error ? errorValue.message : fallback;
}

export function canSettleCharge(charge: ClientCharge): boolean {
  return charge.openAmountCents > 0 && !["CANCELLED", "REPLACED"].includes(charge.status);
}

type Mode = "TOTAL" | "PARTIAL";

export function ChargeSettlementModal({ charge, clientName, onClose, onSettled }: {
  charge: ClientCharge;
  clientName: string;
  onClose: () => void;
  onSettled: (result: { receipt: ClientPayment | null; amountCents: number; discountCents: number; detail: ClientChargeDetail }) => Promise<void> | void;
}): JSX.Element {
  const [detail, setDetail] = useState<ClientChargeDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("TOTAL");
  const [selectedOperationIds, setSelectedOperationIds] = useState<Set<string>>(new Set());
  const [selectedAdjustmentIds, setSelectedAdjustmentIds] = useState<Set<string>>(new Set());
  const [amountInput, setAmountInput] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [differenceChoice, setDifferenceChoice] = useState<"OPEN" | "DISCOUNT">("OPEN");
  const [discountReason, setDiscountReason] = useState("Desconto concedido");
  const [paymentDate, setPaymentDate] = useState(todayInputValue);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [notesInput, setNotesInput] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ receipt: ClientPayment | null; amountCents: number; discountCents: number; detail: ClientChargeDetail } | null>(null);
  const [receiptBusy, setReceiptBusy] = useState<"pdf" | "image" | null>(null);

  useEffect(() => {
    let alive = true;
    window.operationsCafe.getClientCharge(charge.id)
      .then((loaded) => { if (alive) setDetail(loaded); })
      .catch((errorValue: unknown) => { if (alive) setLoadError(errorText(errorValue, "Não foi possível carregar a cobrança.")); });
    return () => { alive = false; };
  }, [charge.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const current = detail?.charge ?? charge;
  const openCents = current.openAmountCents;
  const operations = useMemo(() => [...(detail?.operations ?? [])]
    .sort((left, right) => left.operationDateSnapshot.localeCompare(right.operationDateSnapshot) || (Number(left.fiscalDocumentNumberSnapshot) || 0) - (Number(right.fiscalDocumentNumberSnapshot) || 0)), [detail]);
  const surcharges = useMemo(() => (detail?.adjustments ?? []).filter((adjustment) => adjustment.effect === "INCREASE_RECEIVABLE"), [detail]);
  const visibleOperations = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    if (!term) return operations;
    return operations.filter((operation) => [operation.fiscalDocumentNumberSnapshot ?? "", operation.destinationNameSnapshot ?? "", operation.issuerShortLabel ?? ""]
      .some((text) => text.toLocaleLowerCase("pt-BR").includes(term)));
  }, [operations, search]);

  const selectedOperations = operations.filter((operation) => selectedOperationIds.has(operation.id));
  const selectedSurcharges = surcharges.filter((adjustment) => selectedAdjustmentIds.has(adjustment.id));
  const hasSelection = selectedOperations.length + selectedSurcharges.length > 0;
  const selectedCents = selectedOperations.reduce((sum, operation) => sum + operation.serviceAmountCentsSnapshot, 0)
    + selectedSurcharges.reduce((sum, adjustment) => sum + adjustment.amountCents, 0);
  // Base da baixa: tudo o que esta em aberto (total) ou o que foi marcado,
  // limitado ao aberto (adiantamentos e descontos ja abatem o aberto).
  const baseCents = mode === "TOTAL" ? openCents : hasSelection ? Math.min(selectedCents, openCents) : openCents;

  useEffect(() => {
    if (mode === "TOTAL" || !amountTouched) setAmountInput(baseCents > 0 ? formatCurrencyFromCents(baseCents) : "");
  }, [amountTouched, baseCents, mode]);

  const amountCents = mode === "TOTAL" ? openCents : parseCurrencyToCents(amountInput || "0");
  const shortfallCents = Math.max(0, baseCents - amountCents);
  const discountCents = mode === "PARTIAL" && shortfallCents > 0 && differenceChoice === "DISCOUNT" ? shortfallCents : 0;
  const remainingCents = Math.max(0, openCents - amountCents - discountCents);
  const amountError = !detail ? null
    : amountCents <= 0 ? "Informe o valor recebido."
      : amountCents > baseCents ? `O valor não pode passar de ${formatCurrencyFromCents(baseCents)}${mode === "PARTIAL" && hasSelection ? " (soma do que foi marcado, limitada ao aberto)" : " (valor em aberto)"}.`
        : null;
  const dateError = /^\d{4}-\d{2}-\d{2}$/.test(paymentDate) ? null : "Informe a data do pagamento.";
  const reasonError = discountCents > 0 && !discountReason.trim() ? "Informe o motivo do desconto." : null;
  const isDraft = ["DRAFT", "PENDING_REVIEW"].includes(current.status);
  const blocked = !detail || busy || Boolean(amountError || dateError || reasonError) || !canSettleCharge(current);

  function toggle(set: Set<string>, id: string, setter: (next: Set<string>) => void): void {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    setter(next);
    setAmountTouched(false);
  }

  function selectAll(checked: boolean): void {
    setSelectedOperationIds(checked ? new Set(operations.map((operation) => operation.id)) : new Set());
    setSelectedAdjustmentIds(checked ? new Set(surcharges.map((adjustment) => adjustment.id)) : new Set());
    setAmountTouched(false);
  }

  async function submit(): Promise<void> {
    if (!detail || blocked) return;
    setBusy(true);
    setError(null);
    try {
      const references = mode === "TOTAL"
        ? [...operations.map((operation) => `NF ${operation.fiscalDocumentNumberSnapshot ?? "-"}`), ...surcharges.map((adjustment) => `Acrescimo: ${adjustment.description}`)]
        : [...selectedOperations.map((operation) => `NF ${operation.fiscalDocumentNumberSnapshot ?? "-"}`), ...selectedSurcharges.map((adjustment) => `Acrescimo: ${adjustment.description}`)];
      const noteCount = mode === "TOTAL" ? operations.length : selectedOperations.length;
      const surchargeCount = mode === "TOTAL" ? surcharges.length : selectedSurcharges.length;
      const autoNote = mode === "PARTIAL" && !hasSelection
        ? "Baixa parcial por valor."
        : `Recebimento referente a ${noteCount} nota(s) e ${surchargeCount} acrescimo(s) selecionado(s).`;

      // Pagamento so entra em cobranca emitida (mesma regra da tela da cobranca).
      let payable = detail;
      if (isDraft) payable = await window.operationsCafe.issueClientCharge(payable.charge.id);
      if (discountCents > 0) {
        payable = await window.operationsCafe.addChargeAdjustment({ clientChargeId: payable.charge.id, ledgerEntryId: null, adjustmentType: "DISCOUNT", effect: "REDUCE_RECEIVABLE", description: "Desconto na baixa", amountCents: discountCents, sortOrder: 25, reason: discountReason.trim() });
      }
      const payment = await window.operationsCafe.createClientPayment({
        organizationId: payable.charge.organizationId,
        ownLegalEntityId: payable.charge.ownLegalEntityId,
        clientPartnerId: payable.charge.clientPartnerId,
        paymentDate,
        amountCents,
        paymentMethod,
        bankAccountDescription: null,
        transactionReference: references.length ? references.join(", ") : null,
        notes: notesInput.trim() ? `${autoNote} ${notesInput.trim()}` : autoNote,
        attachmentPath: null
      });
      const updated = await window.operationsCafe.allocateClientPayment({ clientPaymentId: payment.id, clientChargeId: payable.charge.id, amountCents });
      let receipt: ClientPayment | null = null;
      try {
        receipt = await window.operationsCafe.generateClientPaymentReceipt(payment.id);
      } catch {
        receipt = null;
      }
      const result = { receipt, amountCents, discountCents, detail: updated };
      setDetail(updated);
      setDone(result);
      await onSettled(result);
    } catch (errorValue) {
      setError(`Erro: ${errorText(errorValue, "falha ao registrar a baixa.")}`);
    } finally {
      setBusy(false);
    }
  }

  async function openReceipt(kind: "pdf" | "image"): Promise<void> {
    if (!done?.receipt) return;
    setReceiptBusy(kind);
    try {
      await window.operationsCafe.openClientPaymentReceipt({ paymentId: done.receipt.id, kind });
    } catch (errorValue) {
      setError(`Erro: ${errorText(errorValue, "falha ao abrir o recibo.")}`);
    } finally {
      setReceiptBusy(null);
    }
  }

  const allSelected = operations.length + surcharges.length > 0 && selectedOperationIds.size === operations.length && selectedAdjustmentIds.size === surcharges.length;
  const after = done?.detail.charge;

  return createPortal(
    <div className="partner-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="partner-modal charge-settle-modal" role="dialog" aria-modal="true" aria-label="Dar baixa na cobrança">
        <header className="partner-modal__header">
          <div><span>{clientName} · {formatDateOnlyBr(charge.periodStart)} a {formatDateOnlyBr(charge.periodEnd)}</span><strong>{done ? "Baixa registrada" : "Dar baixa"}</strong></div>
          <button type="button" className="partner-modal__close" onClick={onClose} disabled={busy} aria-label="Fechar">x</button>
        </header>
        <div className="partner-modal__body charge-settle">
          <div className="charge-settle__totals">
            <div><span>Total</span><strong>{formatCurrencyFromCents((after ?? current).finalAmountCents)}</strong></div>
            <div><span>Pago</span><strong>{formatCurrencyFromCents((after ?? current).paidAmountCents)}</strong></div>
            <div><span>Aberto</span><strong>{formatCurrencyFromCents((after ?? current).openAmountCents)}</strong></div>
            <div><span>Situação</span><strong>{formatStatusLabel((after ?? current).status)}</strong></div>
          </div>

          {done ? (
            <div className="charge-settle__done" role="status">
              <p>Pagamento de <strong>{formatCurrencyFromCents(done.amountCents)}</strong> registrado{done.discountCents > 0 ? <> com desconto de <strong>{formatCurrencyFromCents(done.discountCents)}</strong></> : null}.
                {after && after.openAmountCents > 0 ? <> Ficou em aberto <strong>{formatCurrencyFromCents(after.openAmountCents)}</strong>.</> : " A cobrança está quitada."}</p>
              {done.receipt
                ? <div className="toolbar"><button type="button" className="primary" disabled={Boolean(receiptBusy)} onClick={() => void openReceipt("pdf")}>{receiptBusy === "pdf" ? "Abrindo..." : "Recibo em PDF"}</button><button type="button" disabled={Boolean(receiptBusy)} onClick={() => void openReceipt("image")}>{receiptBusy === "image" ? "Abrindo..." : "Recibo em imagem"}</button></div>
                : <p className="muted">O pagamento foi registrado, mas o recibo não foi gerado agora. Abra a cobrança para gerar de novo.</p>}
            </div>
          ) : loadError ? <p className="charge-settle__error" role="alert">{loadError}</p> : !detail ? <p className="muted">Carregando a cobrança...</p> : !canSettleCharge(current) ? (
            <p className="muted">Esta cobrança não tem saldo em aberto para dar baixa.</p>
          ) : (
            <>
              <div className="charge-settle__modes" role="radiogroup" aria-label="Tipo de baixa">
                <label className={mode === "TOTAL" ? "is-active" : ""}><input type="radio" name="settle-mode" checked={mode === "TOTAL"} onChange={() => { setMode("TOTAL"); setAmountTouched(false); }} /> <span><strong>Baixa total</strong><small>Quita {formatCurrencyFromCents(openCents)} em aberto (todas as notas)</small></span></label>
                <label className={mode === "PARTIAL" ? "is-active" : ""}><input type="radio" name="settle-mode" checked={mode === "PARTIAL"} onChange={() => { setMode("PARTIAL"); setAmountTouched(false); }} /> <span><strong>Baixa parcial</strong><small>Marque notas e/ou digite um valor menor</small></span></label>
              </div>

              {mode === "PARTIAL" ? (
                <div className="charge-settle__notes">
                  <div className="charge-settle__notes-head">
                    <label className="checkbox"><input type="checkbox" checked={allSelected} onChange={(event) => selectAll(event.target.checked)} /> Marcar todas</label>
                    {operations.length > 8 ? <input type="search" placeholder="Buscar NF ou empresa" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Buscar nota" /> : null}
                    <small className="muted">{hasSelection ? `${selectedOperations.length + selectedSurcharges.length} item(ns) · ${formatCurrencyFromCents(selectedCents)}` : "Nenhuma nota marcada: baixa só pelo valor"}</small>
                  </div>
                  <div className="charge-settle__list">
                    {visibleOperations.map((operation) => (
                      <label key={operation.id} className="charge-settle__row">
                        <input type="checkbox" checked={selectedOperationIds.has(operation.id)} onChange={() => toggle(selectedOperationIds, operation.id, setSelectedOperationIds)} />
                        <span>NF {operation.fiscalDocumentNumberSnapshot ?? "-"}<small>{formatDateOnlyBr(operation.operationDateSnapshot)}{operation.issuerShortLabel ? ` · ${operation.issuerShortLabel}` : ""}</small></span>
                        <span>{operation.destinationNameSnapshot ?? "-"}</span>
                        <strong>{formatCurrencyFromCents(operation.serviceAmountCentsSnapshot)}</strong>
                      </label>
                    ))}
                    {surcharges.map((adjustment) => (
                      <label key={adjustment.id} className="charge-settle__row">
                        <input type="checkbox" checked={selectedAdjustmentIds.has(adjustment.id)} onChange={() => toggle(selectedAdjustmentIds, adjustment.id, setSelectedAdjustmentIds)} />
                        <span>Acréscimo<small>{adjustment.description}</small></span>
                        <span />
                        <strong>+ {formatCurrencyFromCents(adjustment.amountCents)}</strong>
                      </label>
                    ))}
                    {operations.length + surcharges.length === 0 ? <p className="muted">Esta cobrança não tem notas listadas; dê a baixa pelo valor.</p> : null}
                  </div>
                </div>
              ) : null}

              <div className="charge-settle__fields">
                <label className="charge-settle__field"><span>Valor recebido (R$)</span>
                  <input inputMode="decimal" value={mode === "TOTAL" ? formatCurrencyFromCents(openCents) : amountInput} readOnly={mode === "TOTAL"} onChange={(event) => { setAmountTouched(true); setAmountInput(event.target.value); }} onBlur={() => setAmountInput((value) => formatCurrencyInput(value))} />
                </label>
                <label className="charge-settle__field"><span>Data do pagamento</span>
                  <input type="date" value={paymentDate} max={todayInputValue()} onChange={(event) => setPaymentDate(event.target.value)} />
                </label>
                <label className="charge-settle__field"><span>Forma</span>
                  <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}>
                    {PAYMENT_METHODS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </label>
                <label className="charge-settle__field charge-settle__wide"><span>Observação (opcional)</span>
                  <input value={notesInput} placeholder="Ex.: PIX do Sicoob, comprovante no WhatsApp" onChange={(event) => setNotesInput(event.target.value)} />
                </label>
              </div>

              {mode === "PARTIAL" && shortfallCents > 0 && !amountError ? (
                <div className="charge-settle__difference">
                  <p>Recebido {formatCurrencyFromCents(amountCents)} de {formatCurrencyFromCents(baseCents)}{hasSelection ? " marcados" : " em aberto"}. O que fazer com a diferença de <strong>{formatCurrencyFromCents(shortfallCents)}</strong>?</p>
                  <label className="checkbox"><input type="radio" name="settle-diff" checked={differenceChoice === "OPEN"} onChange={() => setDifferenceChoice("OPEN")} /> Deixar em aberto</label>
                  <label className="checkbox"><input type="radio" name="settle-diff" checked={differenceChoice === "DISCOUNT"} onChange={() => setDifferenceChoice("DISCOUNT")} /> Dar de desconto</label>
                  {differenceChoice === "DISCOUNT" ? <label className="charge-settle__field"><span>Motivo do desconto (aparece na cobrança)</span><input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} /></label> : null}
                </div>
              ) : null}

              <div className="charge-settle__result">
                <div><span>Esta baixa</span><strong>{formatCurrencyFromCents(Math.max(0, amountCents))}</strong></div>
                {discountCents > 0 ? <div><span>Desconto</span><strong>{formatCurrencyFromCents(discountCents)}</strong></div> : null}
                <div className={remainingCents > 0 ? "is-open" : "is-paid"}><span>Fica em aberto</span><strong>{formatCurrencyFromCents(amountError ? openCents : remainingCents)}</strong></div>
              </div>
              {isDraft ? <p className="muted">Esta cobrança ainda é rascunho: ela será emitida ao registrar a baixa.</p> : null}
              {amountError || dateError || reasonError ? <p className="charge-settle__error" role="alert">{amountError ?? dateError ?? reasonError}</p> : null}
            </>
          )}
          {error ? <p className="charge-settle__error" role="alert">{error}</p> : null}
        </div>
        <footer className="partner-modal__footer">
          {done ? <button type="button" className="primary" onClick={onClose}>Fechar</button> : <>
            <button type="button" onClick={onClose} disabled={busy}>Cancelar</button>
            <button type="button" className="primary" onClick={() => void submit()} disabled={blocked}>
              {busy ? "Registrando..." : `Registrar baixa de ${formatCurrencyFromCents(Math.max(0, amountCents))}`}
            </button>
          </>}
        </footer>
      </section>
    </div>,
    document.body
  );
}

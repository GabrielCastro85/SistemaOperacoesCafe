import type { ClientLedgerEntry, LedgerEntryType } from "../../../../shared/types/domain";
import { DataTable, StatusBadge } from "../../../design-system";
import { formatCurrencyFromCents, formatDateBr } from "../../../../shared/utils/format";

const ENTRY_TYPE_LABELS: Record<LedgerEntryType, string> = {
  SERVICE_CHARGE: "Cobranca de servico",
  ADVANCE_RECEIVED: "Adiantamento",
  PAYMENT_RECEIVED: "Pagamento",
  DISCOUNT: "Desconto",
  CREDIT: "Credito",
  SURCHARGE: "Acrescimo",
  REIMBURSEMENT: "Reembolso",
  PREVIOUS_BALANCE: "Saldo anterior",
  MANUAL_ADJUSTMENT: "Ajuste manual",
  REVERSAL: "Estorno",
  LOAN: "Emprestimo",
  OTHER: "Outro"
};

export function ClientLedgerTable({ entries, onMarkLoanCollected, onCancel, onCancelSeries, onReschedule, onEdit }: { entries: ClientLedgerEntry[]; onMarkLoanCollected?: (id: string) => void | Promise<void>; onCancel?: (id: string) => void | Promise<void>; onCancelSeries?: (entry: ClientLedgerEntry) => void | Promise<void>; onReschedule?: (entry: ClientLedgerEntry) => void | Promise<void>; onEdit?: (entry: ClientLedgerEntry) => void }): JSX.Element {
  return (
    <DataTable
      rows={entries}
      getRowKey={(row) => row.id}
      emptyLabel="Nenhum lancamento no periodo."
      columns={[
        { key: "date", header: "Data", render: (row) => formatDateBr(row.entryDate) },
        { key: "type", header: "Tipo", render: (row) => ENTRY_TYPE_LABELS[row.entryType] ?? row.entryType },
        {
          key: "description",
          header: "Descricao",
          render: (row) => (
            <span>
              {row.description}
              {row.notes ? <small style={{ display: "block" }}>{row.notes}</small> : null}
              {row.referenceNumber?.startsWith("REPETE-") ? <small style={{ display: "block" }}>Repetição {row.referenceNumber.slice(7)}</small> : null}
            </span>
          )
        },
        {
          key: "amount",
          header: "Valor",
          align: "right",
          render: (row) => (
            <span className={row.effect === "INCREASE_RECEIVABLE" ? "ledger-amount-positive" : "ledger-amount-negative"}>
              {row.effect === "INCREASE_RECEIVABLE" ? "+" : "-"} {formatCurrencyFromCents(row.amountCents)}
            </span>
          )
        },
        { key: "status", header: "Status", render: (row) => <StatusBadge status={row.status} label={row.status === "CONFIRMED" ? "Confirmado" : row.status === "CANCELLED" ? "Cancelado" : "Rascunho"} /> },
        {
          key: "loan",
          header: "Cobranca do emprestimo",
          render: (row) => {
            if (row.entryType !== "LOAN" || !row.collectionDueDate) return row.entryType === "LOAN" ? "Sem data prevista" : "-";
            if (row.collectedAt) return `Cobrado em ${formatDateBr(row.collectedAt)}`;
            return (
              <span className="row-actions">
                <span>Previsto para {formatDateBr(row.collectionDueDate)}</span>
                {onMarkLoanCollected ? <button onClick={() => void onMarkLoanCollected(row.id)}>Marcar como cobrado</button> : null}
              </span>
            );
          }
        },
        {
          key: "actions",
          header: "Ações",
          render: (row) => {
            const canCancel = row.status !== "CANCELLED" && !["SERVICE_CHARGE", "PAYMENT_RECEIVED", "REVERSAL"].includes(row.entryType);
            if (!canCancel || !onCancel) return "-";
            const isSeries = Boolean(row.referenceNumber?.startsWith("REPETE-")) && onCancelSeries;
            // Ainda nao usado em cobranca: da' pra adiantar/mudar a data.
            const canReschedule = Boolean(onReschedule) && !row.clientChargeId && (row.effect !== "REDUCE_RECEIVABLE" || (row.availableAmountCents ?? 0) === row.amountCents);
            return (
              <span className="row-actions">
                {canReschedule && onEdit ? <button onClick={() => onEdit(row)}>Editar</button> : null}
                {canReschedule ? <button onClick={() => void onReschedule?.(row)}>Adiantar / mudar data</button> : null}
                <button className="danger" onClick={() => void onCancel(row.id)}>Cancelar lançamento</button>
                {isSeries ? <button className="danger" onClick={() => void onCancelSeries?.(row)}>Cancelar esta e as próximas</button> : null}
              </span>
            );
          }
        }
      ]}
    />
  );
}

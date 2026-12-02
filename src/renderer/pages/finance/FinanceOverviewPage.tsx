import { useRef, useState } from "react";
import { formatCurrencyFromCents } from "../../../shared/utils/format";
import { Button, EmptyState, PageHeader, PageSection } from "../../design-system";
import { isWebSite } from "../../layouts/CompanySwitcher";
import { requestTextInput } from "../../utils/dialogs";
import { FinancialProjection } from "./components/FinancialProjection";
import { FinancialSummaryCards } from "./components/FinancialSummaryCards";
import { PayablesTable } from "./components/PayablesTable";
import { useFinanceData } from "./hooks/useFinanceData";
import type { FinancePageProps } from "./types";

export function FinanceOverviewPage({ data }: FinancePageProps): JSX.Element {
  const { finance, reload, loading } = useFinanceData(data);
  const [dueFilter, setDueFilter] = useState<"overdue" | "today" | "week" | null>(null);
  const dueListRef = useRef<HTMLDivElement>(null);
  const now = new Date();
  const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const today = dateKey(now);
  now.setDate(now.getDate() + 7);
  const weekEnd = dateKey(now);
  const open = finance.payables.filter((item) => !["CANCELLED", "PAID"].includes(item.status) && (item.openAmountCents ?? 0) > 0).sort((left, right) => left.dueDate.localeCompare(right.dueDate));
  const confirmedOpen = open.filter((item) => item.status !== "DRAFT");
  const dueGroups = [
    { id: "overdue", label: "Vencidas", rows: confirmedOpen.filter((item) => item.dueDate < today) },
    { id: "today", label: "Vencem hoje", rows: confirmedOpen.filter((item) => item.dueDate === today) },
    { id: "week", label: "Próximos 7 dias", rows: confirmedOpen.filter((item) => item.dueDate > today && item.dueDate <= weekEnd) }
  ] as const;
  const activeGroup = dueGroups.find((group) => group.id === dueFilter);
  const upcoming = activeGroup?.rows ?? open.slice(0, 8);
  async function cancel(id: string): Promise<void> {
    const reason = await requestTextInput({ title: "Cancelar conta", label: "Motivo do cancelamento", required: true });
    if (reason) await window.operationsCafe.cancelAccountPayable(id, reason);
    await reload();
  }
  return (
    <section className="content-section finance-overview-page">
      <PageHeader eyebrow="Financeiro" title="Financeiro" description="Visão gerencial de contas a pagar, recebimentos previstos e resultado projetado." actions={<Button variant="primary" onClick={() => { window.location.hash = "#/finance/payables"; }}>Abrir contas a pagar</Button>} />
      {isWebSite() ? <div className="finance-due-cards" aria-label="Filtrar vencimentos">
        {dueGroups.map((group) => <button key={group.id} type="button" data-due={group.id} aria-pressed={dueFilter === group.id} onClick={() => {
          setDueFilter(group.id);
          dueListRef.current?.focus({ preventScroll: true });
          dueListRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
        }}><span>{group.label}</span><strong>{loading ? "…" : formatCurrencyFromCents(group.rows.reduce((sum, item) => sum + (item.openAmountCents ?? 0), 0))}</strong><small>{loading ? "Carregando contas" : `${group.rows.length} conta(s) em aberto`}</small></button>)}
      </div> : null}
      <div className="work-anchor finance-due-list" ref={dueListRef} tabIndex={-1}>
        <PageSection title="Próximos vencimentos" description={activeGroup ? `Filtro: ${activeGroup.label}` : "Contas abertas por data de vencimento."}>
          {activeGroup ? <Button onClick={() => setDueFilter(null)}>Limpar filtro</Button> : null}
          {activeGroup && !loading && upcoming.length === 0 ? <EmptyState title="Nenhuma conta neste intervalo" description="Escolha outro intervalo ou limpe o filtro para ver os próximos vencimentos." /> : <PayablesTable payables={upcoming} loading={loading} categories={finance.categories} costCenters={finance.costCenters} legalEntities={data.legalEntities} locations={data.locations} onOpen={(id) => { window.location.hash = `#/finance/payables/${id}`; }} onEdit={(id) => { window.location.hash = `#/finance/payables/${id}/edit`; }} onConfirm={(id) => void window.operationsCafe.confirmAccountPayable(id).then(reload)} onPay={() => { window.location.hash = "#/finance/payables"; }} onCancel={(id) => void cancel(id)} />}
        </PageSection>
      </div>
      <FinancialSummaryCards summary={finance.summary} />
      <FinancialProjection summary={finance.summary} />
    </section>
  );
}

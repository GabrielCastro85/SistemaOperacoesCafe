import React from "react";
import type { CollectorMonitorStatus, VulpeDevScanResult } from "../operationsFormatters";
import { DateInput } from "../../../design-system";
import { FormGrid } from "../../../components/layout/SectionPrimitives";
import { CollectorStatusList } from "./CollectorStatusList";

type VulpeSource = { source: "VILLA_MG" | "VILLA_ES" | "VILLA_SP" | "GRAO_MG" | "GRAO_SP" | "WHATSAPP" | "ALL"; label: string; available: boolean };

// Busca de notas no coletor: monitor do coletor, periodo, fontes e resultado da ultima varredura.
// Estado e acoes continuam na pagina; aqui so se desenha.
export function NotesSearchPanel({ part, available, vulpeDevSources, vulpePeriodStart, vulpePeriodEnd, setVulpePeriodStart, setVulpePeriodEnd, vulpeScan, setVulpeScan, vulpeDirection, setVulpeDirection, vulpeSearching, collectorStatuses, setCollectorStatuses, collectorMonitorError, setCollectorMonitorError, collectorCommandBusy, onCollectorCommand, setMessage, onPrepareSource }: {
  part: "search" | "monitor";
  available: boolean;
  vulpeDevSources: VulpeSource[];
  vulpePeriodStart: string;
  vulpePeriodEnd: string;
  setVulpePeriodStart: React.Dispatch<React.SetStateAction<string>>;
  setVulpePeriodEnd: React.Dispatch<React.SetStateAction<string>>;
  vulpeScan: VulpeDevScanResult | null;
  setVulpeScan: React.Dispatch<React.SetStateAction<VulpeDevScanResult | null>>;
  vulpeDirection: "OUTBOUND" | "INBOUND";
  setVulpeDirection: (direction: "OUTBOUND" | "INBOUND") => void;
  vulpeSearching: string | null;
  collectorStatuses: CollectorMonitorStatus[];
  setCollectorStatuses: React.Dispatch<React.SetStateAction<CollectorMonitorStatus[]>>;
  collectorMonitorError: string | null;
  setCollectorMonitorError: React.Dispatch<React.SetStateAction<string | null>>;
  collectorCommandBusy: string | null;
  onCollectorCommand: (collector: CollectorMonitorStatus, command: "SCAN_NOW" | "UPDATE_NOW" | "RESTART" | "BACKFILL") => unknown;
  setMessage: React.Dispatch<React.SetStateAction<string | null>>;
  onPrepareSource: (source: VulpeSource["source"]) => unknown;
}): JSX.Element | null {
  if (!available) return null;
  if (part === "monitor") return (
            <section className="collector-monitor" aria-label="Monitor do coletor remoto">
              <div className="collector-monitor__heading">
                <div>
                  <strong>Monitor do coletor da Grao &amp; Grao</strong>
                  <small>O estado e atualizado automaticamente a cada 30 segundos.</small>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void window.operationsCafe
                      .getVulpeDevStatus()
                      .then((status) => {
                        setCollectorStatuses(status.collectors);
                        setCollectorMonitorError(status.collectorMonitorError);
                      })
                      .catch(() => setMessage("Nao foi possivel atualizar o status do coletor agora."));
                  }}
                >
                  Atualizar status
                </button>
              </div>
              {collectorStatuses.length ? (
                <CollectorStatusList collectors={collectorStatuses} busyKey={collectorCommandBusy} onCommand={onCollectorCommand} />
              ) : (
                <div className="collector-monitor__empty">
                  {collectorMonitorError ?? <>O servidor ainda nao recebeu o sinal de monitoramento. O coletor antigo continua enviando notas, mas precisa ser atualizado uma vez para mostrar o estado remoto.</>}
                </div>
              )}
            </section>
  );
  return (
    <>
          <div className="operation-warning-card operation-warning-card--neutral">
            <strong>Buscar notas emitidas e recebidas</strong>
            <span>Escolha se quer as notas emitidas ou as notas de entrada e qual empresa propria deve ser consultada. O sistema remove as chaves ja cadastradas e nao lanca nada antes da sua confirmacao.</span>
            <FormGrid>
              <DateInput
                label="Data inicial"
                value={vulpePeriodStart}
                onChange={(event) => {
                  setVulpePeriodStart(event.target.value);
                  setVulpeScan(null);
                }}
              />
              <DateInput
                label="Data final"
                value={vulpePeriodEnd}
                onChange={(event) => {
                  setVulpePeriodEnd(event.target.value);
                  setVulpeScan(null);
                }}
              />
            </FormGrid>
            <div className="vulpe-direction" role="radiogroup" aria-label="Tipo de nota da busca">
              {([["OUTBOUND", "Notas emitidas", "Saidas: notas que a empresa emitiu"], ["INBOUND", "Notas de entrada", "Entradas: notas que a empresa recebeu de fornecedores"]] as const).map(([value, label, hint]) => (
                <button key={value} type="button" role="radio" aria-checked={vulpeDirection === value} className={vulpeDirection === value ? "active" : undefined} title={hint} disabled={Boolean(vulpeSearching)}
                  onClick={() => { if (vulpeDirection !== value) { setVulpeDirection(value); setVulpeScan(null); } }}>
                  {vulpeDirection === value ? <span aria-hidden="true">✓ </span> : null}{label}
                </button>
              ))}
            </div>
            <div className="toolbar vulpe-search-actions" data-searching={vulpeSearching ? "1" : undefined}>
              {[...vulpeDevSources].sort((left, right) => Number(right.source === "ALL") - Number(left.source === "ALL")).map((source) => (
                <button key={source.source} className={source.source === "ALL" ? "vulpe-search-all" : undefined} type="button" disabled={!source.available || Boolean(vulpeSearching)} onClick={() => void onPrepareSource(source.source)}>
                  {source.source === "WHATSAPP" ? "Notas do WhatsApp (bot)" : <>{source.source === "ALL" ? "Buscar em" : "Notas da"} {source.label}</>}
                </button>
              ))}
            </div>
            {vulpeSearching ? (
              <p className="vulpe-searching" role="status"><span className="vulpe-spinner" aria-hidden="true" />Buscando {vulpeDirection === "INBOUND" ? "notas de entrada" : "notas emitidas"} de {vulpeSearching} no coletor… pode levar alguns segundos.</p>
            ) : null}
            {vulpeScan ? (
              <span>
                {vulpeScan.label} ({vulpeDirection === "INBOUND" ? "notas de entrada" : "notas emitidas"}): {vulpeScan.authorized} NF-e autorizada(s), {vulpeScan.alreadyImported} ja cadastrada(s), {vulpeScan.ignoredByUser} marcada(s) para nao cadastrar, {vulpeScan.canceledInvoicesHidden} cancelada(s) ocultada(s) e {vulpeScan.pendingReview} arquivo(s) aguardando revisao. Cancelamentos encontrados: {vulpeScan.cancellationEvents} ({vulpeScan.cancellationsAlreadyApplied} ja aplicado(s)).
              </span>
            ) : null}
          </div>
    </>
  );
}

// Resumo dos coletores para a barra recolhida: "Funcionando" ou quantos estao com erro.
export function collectorHealth(collectors: CollectorMonitorStatus[], monitorError: string | null): { tone: "success" | "warning" | "danger" | "neutral"; label: string } {
  if (!collectors.length) return monitorError ? { tone: "danger", label: "Monitor indisponível" } : { tone: "neutral", label: "Sem sinal do monitor" };
  const failing = collectors.filter((collector) => !collector.online || collector.status === "ERROR");
  if (failing.length) {
    const names = [...new Set(failing.map((collector) => collector.sourceLabel))].join(", ");
    return { tone: "danger", label: `Erro em ${failing.length} coletor${failing.length > 1 ? "es" : ""} (${names})` };
  }
  const pending = collectors.filter((collector) => collector.status === "PENDING_RETRY").length;
  if (pending) return { tone: "warning", label: `Envio pendente em ${pending} coletor${pending > 1 ? "es" : ""}` };
  return { tone: "success", label: "Funcionando" };
}

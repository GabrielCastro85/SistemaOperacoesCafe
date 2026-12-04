import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { describe, expect, it } from "vitest";
import { NotesSearchPanel, collectorHealth } from "../src/renderer/pages/operations/components/NotesSearchPanel.js";
import type { CollectorMonitorStatus } from "../src/renderer/pages/operations/operationsFormatters.js";

const collector = (overrides: Partial<CollectorMonitorStatus>): CollectorMonitorStatus => ({
  sourceCode: "VILLA_MG", sourceLabel: "Villa MG", machineId: "pc-1", online: true, status: "OK", emitterCnpjs: [],
  collectorVersion: "1.0.0", updatedAt: null, lastSuccessAt: null, lastUploadAt: null, lastFileReceivedAt: null, pendingFiles: 0,
  startedAt: null, uptimeSeconds: null, startupConfigured: true, lastUpdateCheckAt: null, lastCommand: null, lastCommandStatus: null,
  lastCommandResult: null, lastError: null, recentLogs: null, ...overrides
} as CollectorMonitorStatus);

describe("busca no coletor", () => {
  it("resume o estado dos coletores para a barra recolhida", () => {
    expect(collectorHealth([collector({})], null)).toEqual({ tone: "success", label: "Funcionando" });
    expect(collectorHealth([collector({}), collector({ sourceLabel: "Grao SP", status: "ERROR" })], null))
      .toEqual({ tone: "danger", label: "Erro em 1 coletor (Grao SP)" });
    expect(collectorHealth([collector({ online: false }), collector({ sourceLabel: "Grao SP", status: "ERROR" })], null).label)
      .toBe("Erro em 2 coletores (Villa MG, Grao SP)");
    expect(collectorHealth([collector({ status: "PENDING_RETRY" })], null)).toEqual({ tone: "warning", label: "Envio pendente em 1 coletor" });
    expect(collectorHealth([], null).label).toBe("Sem sinal do monitor");
    expect(collectorHealth([], "falhou").tone).toBe("danger");
  });

  it("separa a busca (sempre a vista) do monitor dos coletores", () => {
    const noop = () => undefined;
    const props = {
      available: true, vulpeDevSources: [{ source: "ALL" as const, label: "todas as empresas", available: true }],
      vulpePeriodStart: "2026-12-01", vulpePeriodEnd: "2026-12-31", setVulpePeriodStart: noop, setVulpePeriodEnd: noop,
      vulpeScan: null, setVulpeScan: noop, vulpeDirection: "OUTBOUND" as const, setVulpeDirection: noop, vulpeSearching: null,
      collectorStatuses: [collector({ status: "ERROR", lastError: "Pasta do Vulpe nao encontrada" })], setCollectorStatuses: noop,
      collectorMonitorError: null, setCollectorMonitorError: noop, collectorCommandBusy: null, onCollectorCommand: noop,
      setMessage: noop, onPrepareSource: noop
    };
    const search = renderToStaticMarkup(React.createElement(NotesSearchPanel, { ...props, part: "search" }));
    const monitor = renderToStaticMarkup(React.createElement(NotesSearchPanel, { ...props, part: "monitor" }));
    expect(search).toContain("Buscar em todas as empresas");
    expect(search).toContain("Notas emitidas");
    expect(search).not.toContain("Monitor do coletor");
    expect(monitor).toContain("Monitor do coletor");
    expect(monitor).toContain("Pasta do Vulpe nao encontrada");
    expect(monitor).not.toContain("Buscar em todas as empresas");
  });
});

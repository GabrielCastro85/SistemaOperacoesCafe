import { useEffect, useState } from "react";
import type { AuditEvent, AuditIntegrityResult } from "../../../shared/types/domain";
import { PageHeader } from "../../design-system";

// Mostra os eventos em blocos: 300 linhas de uma vez deixam a tela lenta.
const AUDIT_PAGE_SIZE = 50;

const auditResultLabels: Record<string, string> = { SUCCESS: "Sucesso", DENIED: "Negado", FAILURE: "Falha", FAILED: "Falha", ERROR: "Erro" };

// Ações mais comuns em português; as demais aparecem com o código técnico.
const auditActionLabels: Record<string, string> = {
  "auth.login": "Entrou no sistema",
  "auth.logout": "Saiu do sistema",
  "auth.unlock": "Desbloqueou a sessão",
  "auth.lock": "Bloqueou a sessão",
  "auth.login.failed": "Tentativa de entrada falhou"
};

export function AuditPage(): JSX.Element {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [integrity, setIntegrity] = useState<AuditIntegrityResult | null>(null);
  const [limit, setLimit] = useState(AUDIT_PAGE_SIZE);

  async function load(): Promise<void> {
    const [eventRows, chain] = await Promise.all([window.operationsCafe.listAuditEvents({ limit: 300 }), window.operationsCafe.verifyAuditChain()]);
    setEvents(eventRows);
    setIntegrity(chain);
  }

  useEffect(() => {
    void load();
  }, []);

  const shown = events.slice(0, limit);
  const hidden = events.length - shown.length;

  return (
    <section className="content-section settings">
      <PageHeader eyebrow="Auditoria" title="Eventos do sistema" description="Quem fez o que e quando. Os registros não podem ser alterados depois de gravados." />
      <div className="cards">
        <article className="card"><span>Integridade</span><h3>{!integrity ? "…" : integrity.valid ? "Válida" : "Com problema"}</h3><p>{integrity?.checkedEvents ?? 0} eventos verificados</p></article>
        <article className="card"><span>Eventos</span><h3>{integrity ? events.length : "…"}</h3><p>Últimos registros</p></article>
      </div>
      <div className="table">
        <div className="table-head audit-grid"><span>Data</span><span>Usuário</span><span>Ação</span><span>Resultado</span><span>Hash</span></div>
        {!integrity ? <div className="table-row" role="status"><span>Carregando eventos…</span></div> : null}
        {shown.map((event) => (
          <div key={event.id} className="table-row audit-grid">
            <span>{new Date(event.occurredAt).toLocaleString("pt-BR")}</span>
            <span>{event.actorUsername ?? "-"}</span>
            <span title={event.action}>{auditActionLabels[event.action] ?? event.action}</span>
            <span>{auditResultLabels[event.result] ?? event.result}</span>
            <span>{event.eventHash.slice(0, 12)}</span>
          </div>
        ))}
      </div>
      {hidden > 0 ? (
        <div className="toolbar list-show-more">
          <span className="muted">Mostrando {shown.length} de {events.length} eventos.</span>
          <button type="button" onClick={() => setLimit((current) => current + AUDIT_PAGE_SIZE)}>Mostrar mais ({Math.min(AUDIT_PAGE_SIZE, hidden)})</button>
          <button type="button" onClick={() => setLimit(events.length)}>Mostrar todos</button>
        </div>
      ) : null}
    </section>
  );
}

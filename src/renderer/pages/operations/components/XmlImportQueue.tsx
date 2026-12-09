import React from "react";
import type { XmlFileInspection } from "../../../../shared/types/domain";
import { EmptyState, FileDropzone, StatusBadge } from "../../../design-system";
import { xmlPartySummary, xmlQueueSummaryLine } from "../operationsFormatters";

// Coluna da fila de importacao de XML: arrastar/selecionar arquivos, a fila e o botao de validar.
// Estado e acoes continuam na pagina (ou no hook de XML); aqui so se desenha.
export function XmlImportQueue({ fileDirection, includeXmlSubfolders, setIncludeXmlSubfolders, xmlQueue, xmlDeferredSelections, onToggleDeferred, selectedXmlFile, setSelectedXmlToken, xmlQueueHasWarehouseMovement, xmlQueueRequiresCommercialPartner, xmlQueueMissingPartner, hasValidXmlSelection, validated, onPrepareDropped, onPrepare, onValidate }: {
  /** Venda (OUTBOUND) mostra o destinatario; compra (INBOUND), o emitente. Mesma regra dos botoes Compra/Venda. */
  fileDirection: (file: XmlFileInspection) => "INBOUND" | "OUTBOUND";
  includeXmlSubfolders: boolean;
  setIncludeXmlSubfolders: React.Dispatch<React.SetStateAction<boolean>>;
  xmlQueue: XmlFileInspection[];
  xmlDeferredSelections: Record<string, boolean>;
  onToggleDeferred: (token: string) => void;
  selectedXmlFile: XmlFileInspection | null;
  setSelectedXmlToken: React.Dispatch<React.SetStateAction<string | null>>;
  xmlQueueHasWarehouseMovement: boolean;
  xmlQueueRequiresCommercialPartner: boolean;
  xmlQueueMissingPartner: boolean;
  hasValidXmlSelection: boolean;
  validated: boolean;
  onPrepareDropped: (files: File[]) => unknown;
  onPrepare: (mode: "single" | "multiple" | "folder") => unknown;
  onValidate: () => unknown;
}): JSX.Element {
  return (
    <>
            <h3>{xmlQueue.length ? `Arquivos selecionados (${xmlQueue.length})` : "Importar XMLs"}</h3>
            <div className={`xml-dropzone-wrap${xmlQueue.length ? " is-compact" : ""}`}>
            <FileDropzone
              title={xmlQueue.length ? "Trocar arquivos do lote" : "Arraste os XMLs para cá"}
              description={xmlQueue.length ? "Uma nova seleção substitui a fila atual." : "Selecione notas ou eventos da NF-e para conferir antes de salvar."}
              onDropFiles={(files) => void onPrepareDropped(files)}
              actions={
                <>
                  <button onClick={() => void onPrepare("single")}>Selecionar XML</button>
                  <button onClick={() => void onPrepare("multiple")}>Selecionar vários XMLs</button>
                  <button onClick={() => void onPrepare("folder")}>Selecionar pasta</button>
                </>
              }
            />
            </div>
            <label className="inline-check"><input type="checkbox" checked={includeXmlSubfolders} onChange={(event) => setIncludeXmlSubfolders(event.target.checked)} /> Incluir subpastas</label>
            {xmlQueue.length ? (
              <ul className="xml-queue-list">
                  {xmlQueue.map((file) => {
                    const party = xmlPartySummary(file, fileDirection(file));
                    return (
                  <li key={file.token} className={xmlDeferredSelections[file.token] ? "xml-queue-item--deferred" : undefined}>
                    <button type="button" aria-pressed={file.token === selectedXmlFile?.token} className={file.token === selectedXmlFile?.token ? "active" : ""} onClick={() => setSelectedXmlToken(file.token)}>
                      <span className="xml-queue-party"><strong>{party.title}</strong><small>{xmlQueueSummaryLine(file)}</small></span>
                      <StatusBadge status={file.status} label={xmlDeferredSelections[file.token] ? "Adiado" : file.status === "VALID" ? "Lido" : undefined} />
                      {file.errorMessage ? <small className="xml-queue-file" title={file.errorMessage}>{file.errorMessage}</small> : null}
                    </button>
                    {!validated && file.status !== "ERROR" ? <button type="button" className="xml-defer-toggle" onClick={() => onToggleDeferred(file.token)}>{xmlDeferredSelections[file.token] ? "Voltar à fila" : "Adiar arquivo"}</button> : null}
                  </li>
                    );
                  })}
              </ul>
            ) : (
              <EmptyState title="Nenhum arquivo selecionado" description="Selecione um ou mais XMLs de NF-e para começar." />
            )}
            {xmlQueue.length && xmlQueueMissingPartner ? (
              <p className="xml-validate-hint">Escolha o cliente ou fornecedor em “Cliente e operação” ou adie o arquivo.</p>
            ) : null}
            {xmlQueue.length > 0 && !validated ? <div className="toolbar">
              <button className="primary" onClick={() => void onValidate()} disabled={!hasValidXmlSelection || xmlQueueMissingPartner}>
                {xmlQueueHasWarehouseMovement && !xmlQueueRequiresCommercialPartner ? "Validar movimentação" : "Validar fila"}
              </button>
            </div> : null}
    </>
  );
}

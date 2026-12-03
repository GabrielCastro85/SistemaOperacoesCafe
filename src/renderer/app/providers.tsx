import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../design-system";
import { registerDialogListener, type DialogRequest } from "../utils/dialogs";

export function AppProviders({ children }: { children: ReactNode }): JSX.Element {
  return (
    <RendererErrorBoundary>
      <DialogProvider>
        {children}
        <LoadingOverlay />
        <ReadingBar />
      </DialogProvider>
    </RendererErrorBoundary>
  );
}

class RendererErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error): { error: Error } { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo): void { console.error("Erro de renderização", error, info); }
  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return <main className="content-section renderer-error-page">
      <h1>Não foi possível exibir esta tela</h1>
      <p>O restante do programa e seus dados continuam preservados.</p>
      <pre>{this.state.error.message}</pre>
      <button className="primary" onClick={() => window.location.reload()}>Reabrir o programa</button>
    </main>;
  }
}

// Acende sozinho sempre que alguma chamada de window.operationsCafe demora --
// nao precisa marcar botao por botao. So' aparece depois de 250ms (chamadas
// rapidas nao piscam a tela a toa) e bloqueia clique na janela inteira
// enquanto estiver visivel, pra impedir clique duplo duplicando o que o
// botao faz (ver withLoadingTracking em electron/preload/index.ts[.cts]).
function LoadingOverlay(): JSX.Element | null {
  const [pendingCount, setPendingCount] = useState(0);
  const [visible, setVisible] = useState(false);
  const [slow, setSlow] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => window.operationsCafeLoading.subscribe(setPendingCount), []);
  // Demorou: avisa que continua trabalhando (evita parecer travado).
  useEffect(() => {
    if (!visible) { setSlow(false); return; }
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (pendingCount > 0) {
      if (timerRef.current) return;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setVisible(true);
      }, 250);
      return;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setVisible(false);
  }, [pendingCount]);

  if (!visible) return null;

  return (
    <div className="ui-loading-overlay" role="status" aria-live="polite" aria-label="Carregando, aguarde">
      <div className="ui-loading-overlay__card">
        <div className="ui-loading-overlay__spinner" aria-hidden="true" />
        <div className="ui-loading-overlay__text">
          <strong>Processando…</strong>
          <span>{slow ? "Ainda trabalhando. Isso pode levar alguns segundos." : "Aguarde um instante."}</span>
        </div>
      </div>
    </div>
  );
}

// Barra fina no topo enquanto a tela carrega dados (consultas). Nao bloqueia
// clique: so mostra que ainda esta chegando informacao do servidor.
function ReadingBar(): JSX.Element | null {
  const [pendingCount, setPendingCount] = useState(0);
  const [visible, setVisible] = useState(false);
  useEffect(() => window.operationsCafeLoading.subscribeReads?.(setPendingCount), []);
  useEffect(() => {
    if (pendingCount === 0) { setVisible(false); return; }
    const timer = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(timer);
  }, [pendingCount > 0]);
  if (!visible || pendingCount === 0) return null;
  return <div className="ui-reading-bar" role="progressbar" aria-label="Carregando dados" />;
}

function DialogProvider({ children }: { children: ReactNode }): JSX.Element {
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [value, setValue] = useState("");

  useEffect(() => {
    registerDialogListener((nextRequest) => {
      setValue(nextRequest.kind === "text" ? nextRequest.initialValue ?? "" : "");
      setRequest(nextRequest);
    });
    return () => registerDialogListener(null);
  }, []);

  function close(): void {
    setRequest(null);
    setValue("");
  }

  function cancel(): void {
    const currentRequest = request;
    if (!currentRequest) return;
    if (currentRequest.kind === "decision") {
      currentRequest.resolve(false);
    } else if (currentRequest.kind === "choice") {
      currentRequest.resolve(null);
    } else {
      currentRequest.resolve(null);
    }
    close();
  }

  function confirm(): void {
    if (!request) return;
    if (request.kind === "decision") {
      request.resolve(true);
      close();
      return;
    }
    if (request.kind === "choice") return;
    const trimmed = value.trim();
    if (request.required && !trimmed) return;
    request.resolve(trimmed);
    close();
  }

  return (
    <>
      {children}
      {request ? (
        <div className="ui-dialog" role="dialog" aria-modal="true" aria-label={request.title} onKeyDown={(event) => { if (event.key === "Escape") cancel(); }}>
          <section>
            <h2>{request.title}</h2>
            {request.kind === "text" ? (
              <label className="ui-field">
                <span className="ui-field__label">{request.label}</span>
                <textarea className="ui-input" rows={4} value={value} autoFocus onChange={(event) => setValue(event.target.value)} />
              </label>
            ) : (
              <p>{request.message}</p>
            )}
            {request.kind === "choice" ? (
              <footer>
                <Button onClick={cancel}>Cancelar</Button>
                {request.options.map((option) => (
                  <Button key={option.value} variant={option.primary ? "primary" : undefined} onClick={() => { request.resolve(option.value); close(); }}>{option.label}</Button>
                ))}
              </footer>
            ) : (
              <footer>
                <Button onClick={cancel}>Cancelar</Button>
                <Button variant="primary" onClick={confirm}>Confirmar</Button>
              </footer>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}

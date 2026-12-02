import { useEffect, useState } from "react";
import type { KeyboardEvent } from "react";
import { resolveOrganizationLogoSrc } from "../../../shared/branding/branding";
import type { AppVariant, AuthSession, Organization } from "../../../shared/types/domain";
import { EmptyState } from "../../design-system";
import { loginErrorMessage } from "./loginErrorMessage";

interface AuthPageProps {
  onSession: (session: AuthSession | null) => void;
  organization?: Organization | null;
  variant?: AppVariant;
}

function useCentralConnectionStatus(): boolean | null {
  const [configured, setConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const readStatus = window.operationsCafe.authCentralConnectionStatus;
    if (typeof readStatus !== "function") {
      setConfigured(false);
      return () => { active = false; };
    }
    void readStatus()
      .then((status) => { if (active) setConfigured(status.configured); })
      .catch(() => { if (active) setConfigured(false); });
    return () => { active = false; };
  }, []);
  return configured;
}

function CentralConnectionField({ configured, password, onChange }: { configured: boolean | null; password: string; onChange: (value: string) => void }): JSX.Element {
  if (configured) {
    return <div className="auth-central-connected"><span aria-hidden="true">✓</span><div><strong>Computador autorizado</strong><small>A conexao com o servidor sera verificada ao entrar.</small></div></div>;
  }
  return (
    <>
      <PasswordField label="Senha para autorizar este computador (somente no primeiro acesso)" value={password} onChange={onChange} autoComplete="off" />
      <small>Depois que um administrador autorizar este computador, todos os usuarios entram apenas com a propria senha.</small>
    </>
  );
}

// Tenta a logo real da organizacao primeiro (cliente que subiu a propria
// marca pela tela de Identidade Visual); sem isso, cai no par fixo
// Villa/Grao que ja existia -- entao Villa/Grao continuam identicos a antes
// enquanto nao configurarem uma logo propria.
function BrandLogoRow({ organization, variant }: { organization?: Organization | null; variant?: AppVariant }): JSX.Element {
  const customLogo = organization ? resolveOrganizationLogoSrc(organization, variant) : null;
  if (customLogo && organization?.logoPath) {
    return (
      <div className="auth-brand-row">
        <img src={customLogo} alt={organization.displayName} />
      </div>
    );
  }
  return (
    <div className="auth-brand-row">
      <img src="assets/branding/villa/logo.svg" alt="Villa Coffee" />
      <img src="assets/branding/grao/logo.svg" alt="Grão & Grão" />
    </div>
  );
}

export function PasswordField({ label, value, onChange, autoFocus, onKeyDown, autoComplete = "current-password" }: { label: string; value: string; onChange: (value: string) => void; autoFocus?: boolean; onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void; autoComplete?: string }): JSX.Element {
  const [visible, setVisible] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  function trackCapsLock(event: KeyboardEvent<HTMLInputElement>): void {
    setCapsLockOn(event.getModifierState("CapsLock"));
  }

  return (
    <label>
      {label}
      <div className="auth-password-field">
        <input
          autoFocus={autoFocus}
          type={visible ? "text" : "password"}
          name="password"
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => { trackCapsLock(event); onKeyDown?.(event); }}
          onKeyUp={trackCapsLock}
          onBlur={() => setCapsLockOn(false)}
        />
        <button type="button" className="auth-password-toggle" onClick={() => setVisible((current) => !current)} tabIndex={-1}>
          {visible ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      {capsLockOn ? <small className="auth-caps-warning">Caps Lock ativado</small> : null}
    </label>
  );
}

export function FirstAdminSetupPage({ onSession, organization, variant }: AuthPageProps): JSX.Element {
  const centralConfigured = useCentralConnectionStatus();
  const [displayName, setDisplayName] = useState("Administrador");
  const [username, setUsername] = useState("admin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [centralPassword, setCentralPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    try {
      setError(null);
      onSession(await window.operationsCafe.authBootstrapAdmin({ displayName, username, email: email.trim() ? email.trim() : null, password, centralPassword }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nao foi possivel criar o administrador.");
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <BrandLogoRow organization={organization} variant={variant} />
        <span className="auth-eyebrow">Primeiro acesso</span>
        <h1>Criar administrador local</h1>
        <p>Defina o usuario inicial desta instalacao. Nenhuma senha padrao sera criada.</p>
        <label>Nome<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
        <label>Usuario<input value={username} onChange={(event) => setUsername(event.target.value)} /></label>
        <label>Email (opcional)<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <PasswordField label="Senha" value={password} onChange={setPassword} autoComplete="new-password" />
        <CentralConnectionField configured={centralConfigured} password={centralPassword} onChange={setCentralPassword} />
        {error ? <div className="auth-error">{error}</div> : null}
        <button className="primary" type="button" onClick={() => void submit()}>Criar administrador</button>
      </section>
    </main>
  );
}

export function LoginPage({ onSession, organization, variant }: AuthPageProps): JSX.Element {
  const centralConfigured = useCentralConnectionStatus();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [centralPassword, setCentralPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(): Promise<void> {
    if (submitting) return;
    if (!username.trim() || !password) {
      setError("Informe o usuário e a senha.");
      return;
    }
    setSubmitting(true);
    try {
      setError(null);
      onSession(await window.operationsCafe.authLogin({ username, password, centralPassword: centralPassword || undefined }));
    } catch (err) {
      setError(loginErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  // <form> faz o Enter funcionar nos dois campos, mostra "Ir" no teclado do
  // celular e deixa o gerenciador de senhas oferecer salvar/preencher.
  return (
    <main className="auth-shell">
      <form className="auth-panel" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <BrandLogoRow organization={organization} variant={variant} />
        <span className="auth-eyebrow">Sistema de Operações de Café</span>
        <h1>Entrar</h1>
        <label>Usuário<input autoFocus name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={(event) => setUsername(event.target.value)} /></label>
        <PasswordField label="Senha" value={password} onChange={setPassword} />
        <CentralConnectionField configured={centralConfigured} password={centralPassword} onChange={setCentralPassword} />
        {error ? <div className="auth-error" role="alert">{error}</div> : null}
        <button className="primary" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}

export function LockScreen({ session, onSession, organization, variant }: AuthPageProps & { session: AuthSession }): JSX.Element {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function unlock(): Promise<void> {
    try {
      setError(null);
      onSession(await window.operationsCafe.authUnlock(password));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Senha invalida.");
    }
  }

  async function logout(): Promise<void> {
    await window.operationsCafe.authLogout();
    onSession(null);
  }

  return (
    <div className="lock-screen">
      <section className="auth-panel">
        <BrandLogoRow organization={organization} variant={variant} />
        <span className="auth-eyebrow">Sessao bloqueada</span>
        <h1>{session.user.displayName}</h1>
        <PasswordField label="Senha" value={password} onChange={setPassword} autoFocus onKeyDown={(event) => { if (event.key === "Enter") void unlock(); }} />
        {error ? <div className="auth-error">{error}</div> : null}
        <div className="auth-actions">
          <button className="primary" type="button" onClick={() => void unlock()}>Desbloquear</button>
          <button type="button" onClick={() => void logout()}>Trocar usuario</button>
        </div>
      </section>
    </div>
  );
}

export function AccessDeniedPage(): JSX.Element {
  return (
    <section className="content-section">
      <EmptyState title="Acesso negado" description="Seu usuario nao possui permissao para abrir esta area." />
    </section>
  );
}

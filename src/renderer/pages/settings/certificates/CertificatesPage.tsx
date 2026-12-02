import React, { useCallback, useEffect, useState } from "react";
import { formatCnpj } from "../../../../shared/utils/format";
import { PageHeader } from "../../../design-system";
import { AdminBlock } from "../../../components/layout/SectionPrimitives";
import { requestDecision } from "../../../utils/dialogs";

// Certificado digital A1 (.pfx) de cada empresa. Com o certificado cadastrado,
// a confirmacao de negocio sai assinada ao emitir (sem precisar do Adobe). O
// arquivo e a senha ficam criptografados no servidor; so administrador envia.

type CertificateRow = Awaited<ReturnType<typeof window.operationsCafe.listLegalEntityCertificates>>[number];

function errorText(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : fallback;
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

function formatDate(value: string): string {
  return value.slice(0, 10).split("-").reverse().join("/");
}

function daysUntil(value: string): number {
  return Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000);
}

export function CertificatesPage(): JSX.Element {
  const [rows, setRows] = useState<CertificateRow[] | null>(null);
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await window.operationsCafe.listLegalEntityCertificates());
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao carregar os certificados.")}`);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function upload(row: CertificateRow): Promise<void> {
    const password = passwords[row.legalEntityId] ?? "";
    if (!password) {
      setMessage(`Digite a senha do certificado da ${row.tradeName} antes de escolher o arquivo.`);
      return;
    }
    setBusy(row.legalEntityId);
    setMessage("");
    try {
      const saved = await window.operationsCafe.saveLegalEntityCertificate({ legalEntityId: row.legalEntityId, password });
      if (saved) {
        setPasswords((current) => ({ ...current, [row.legalEntityId]: "" }));
        setMessage(`Certificado da ${row.tradeName} cadastrado. As próximas confirmações dessa empresa já saem assinadas.`);
        await load();
      }
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao cadastrar o certificado.")}`);
    } finally {
      setBusy(null);
    }
  }

  async function remove(row: CertificateRow): Promise<void> {
    const confirmed = await requestDecision({ title: "Remover certificado", message: `Remover o certificado da ${row.tradeName}? As confirmações dessa empresa voltam a sair sem assinatura digital.` });
    if (!confirmed) return;
    setBusy(row.legalEntityId);
    try {
      await window.operationsCafe.removeLegalEntityCertificate(row.legalEntityId);
      setMessage(`Certificado da ${row.tradeName} removido.`);
      await load();
    } catch (error) {
      setMessage(`Erro: ${errorText(error, "falha ao remover o certificado.")}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="content-section settings certificates-page">
      <PageHeader eyebrow="Configurações" title="Certificados digitais" description="Com o certificado A1 (.pfx) da empresa cadastrado, a confirmação de negócio já sai assinada ao emitir, no quadro de assinatura da empresa." />
      <AdminBlock title="Empresas">
        <p className="muted">O arquivo e a senha ficam guardados criptografados no servidor. Só administrador pode enviar ou remover, e cada envio fica registrado na auditoria. O site confere se o CNPJ do certificado é o da empresa.</p>
        {message ? <p className="certificates-page__message" role="status">{message}</p> : null}
        {rows === null ? <p className="muted">Carregando…</p> : (
          <div className="certificates-page__list">
            {rows.map((row) => {
              const certificate = row.certificate;
              const days = certificate ? daysUntil(certificate.validTo) : null;
              const state = !certificate ? "none" : days! < 0 ? "expired" : days! <= 30 ? "expiring" : "ok";
              return (
                <article key={row.legalEntityId} className={`certificates-page__card certificates-page__card--${state}`}>
                  <header>
                    <strong>{row.tradeName}</strong>
                    <span className="muted">{row.cnpj ? formatCnpj(row.cnpj) : "-"}</span>
                  </header>
                  {certificate ? (
                    <div className="certificates-page__info">
                      <span>{certificate.subjectName.replace(/:\d{11,14}\s*$/, "")}</span>
                      <span className="muted">Emitido por {certificate.issuerName}</span>
                      <span className={state === "ok" ? "muted" : "certificates-page__alert"}>
                        {state === "expired" ? `Venceu em ${formatDate(certificate.validTo)} — envie o certificado novo` : state === "expiring" ? `Vence em ${formatDate(certificate.validTo)} (faltam ${days} dia(s))` : `Válido até ${formatDate(certificate.validTo)}`}
                      </span>
                      <span className="muted">Enviado em {formatDate(certificate.uploadedAt)}{certificate.uploadedBy ? ` por ${certificate.uploadedBy}` : ""}</span>
                    </div>
                  ) : <p className="muted">Sem certificado: as confirmações dessa empresa saem sem assinatura digital.</p>}
                  <div className="certificates-page__actions">
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder={certificate ? "Senha do certificado novo" : "Senha do certificado"}
                      value={passwords[row.legalEntityId] ?? ""}
                      onChange={(event) => setPasswords((current) => ({ ...current, [row.legalEntityId]: event.target.value }))}
                      disabled={busy !== null}
                    />
                    <button type="button" className="primary" disabled={busy !== null} onClick={() => void upload(row)}>
                      {busy === row.legalEntityId ? "Enviando..." : certificate ? "Trocar certificado (.pfx)" : "Enviar certificado (.pfx)"}
                    </button>
                    {certificate ? <button type="button" disabled={busy !== null} onClick={() => void remove(row)}>Remover</button> : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </AdminBlock>
    </section>
  );
}

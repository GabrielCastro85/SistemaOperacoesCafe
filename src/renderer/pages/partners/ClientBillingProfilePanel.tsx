import { useEffect, useState } from "react";
import type { BillingPeriodicity, BusinessPartner, ClientBillingProfile } from "../../../shared/types/domain";
import { billingPeriodicityLabels } from "../../../shared/utils/billingPeriodicityLabels";
import { Alert, Button, Select } from "../../design-system";

function choiceFor(profile: ClientBillingProfile | null): string {
  if (!profile?.isActive) return "";
  return profile.settlesPerNote ? "PER_NOTE" : profile.periodicity;
}

export function ClientBillingProfilePanel({ partner }: { partner: BusinessPartner }): JSX.Element {
  const [profile, setProfile] = useState<ClientBillingProfile | null>(null);
  const [choice, setChoice] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    void window.operationsCafe.getBillingProfile(partner.id).then((current) => {
      if (!active) return;
      setProfile(current);
      setChoice(choiceFor(current));
    }).catch(() => {
      if (!active) return;
      setLoadFailed(true);
      setError("Não foi possível carregar a forma de cobrança.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [partner.id]);

  async function save(): Promise<void> {
    if (loading || loadFailed || saving || choice === choiceFor(profile)) return;
    setSaving(true);
    setError("");
    setSaved(false);
    const perNote = choice === "PER_NOTE";
    const periodicity = choice && !perNote ? choice as BillingPeriodicity : profile?.periodicity ?? "CUSTOM";
    try {
      const current = await window.operationsCafe.upsertBillingProfile({
        organizationId: partner.organizationId,
        businessPartnerId: partner.id,
        ownLegalEntityId: profile?.ownLegalEntityId ?? null,
        periodicity,
        settlesPerNote: choice ? perNote : null,
        closingWeekday: profile?.closingWeekday ?? null,
        closingDayOfMonth: profile?.closingDayOfMonth ?? null,
        dueDaysAfterClosing: profile?.dueDaysAfterClosing ?? 0,
        autoIncludeUnbilledOperations: profile?.autoIncludeUnbilledOperations ?? false,
        notes: profile?.notes ?? null,
        isActive: Boolean(choice)
      });
      setProfile(current);
      setChoice(choiceFor(current));
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a forma de cobrança.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="partner-action-panel">
      <Select label="Forma de cobrança do cliente" value={choice} onChange={(event) => { setSaved(false); setChoice(event.target.value); }} disabled={loading || loadFailed || saving}>
        <option value="">{loading ? "Carregando…" : "Não definida"}</option>
        <option value="PER_NOTE">Nota por nota</option>
        {Object.entries(billingPeriodicityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Select>
      <Button onClick={() => void save()} loading={saving} disabled={loading || loadFailed || choice === choiceFor(profile)}>Salvar forma de cobrança</Button>
      {error && <Alert tone="danger">{error}</Alert>}
      {saved && <p role="status">Forma de cobrança salva.</p>}
    </section>
  );
}

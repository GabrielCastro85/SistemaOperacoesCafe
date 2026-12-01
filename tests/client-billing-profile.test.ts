import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";

it("persiste a forma de cobrança e preserva a preferência em atualizações antigas", async () => {
  const root = mkdtempSync(join(tmpdir(), "graobase-billing-profile-"));
  const directories = resolveAppDirectories(root);
  ensureAppDirectories(directories);
  const db = initializeDatabase(directories);
  try {
    const repo = new AppRepository(db);
    const organizationId = "11111111-1111-4111-8111-111111111111";
    const partner = await repo.createBusinessPartner({ organizationId, displayName: "Cliente teste", roles: ["CLIENT"], isActive: true, notes: null });
    const input = {
      organizationId, businessPartnerId: partner.id, ownLegalEntityId: null,
      periodicity: "WEEKLY", closingWeekday: 5, closingDayOfMonth: null,
      dueDaysAfterClosing: 7, autoIncludeUnbilledOperations: false, notes: null, isActive: true
    };
    expect(repo.getBillingProfile(partner.id)).toBeNull();
    expect(await repo.upsertBillingProfile(input)).toMatchObject({ settlesPerNote: null });
    const perNote = await repo.upsertBillingProfile({ ...input, settlesPerNote: true });
    expect(repo.getBillingProfile(partner.id)).toMatchObject({ id: perNote.id, settlesPerNote: true, closingWeekday: 5 });
    expect(await repo.upsertBillingProfile({ ...input, dueDaysAfterClosing: 10 })).toMatchObject({ settlesPerNote: true, dueDaysAfterClosing: 10 });
    expect(await repo.upsertBillingProfile({ ...input, periodicity: "MONTHLY", settlesPerNote: false })).toMatchObject({ periodicity: "MONTHLY", settlesPerNote: false });
    expect(await repo.upsertBillingProfile({ ...input, isActive: false, settlesPerNote: null })).toMatchObject({ settlesPerNote: null, isActive: false });
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

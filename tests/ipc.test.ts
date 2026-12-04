import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { createDiagnostics, isLikelyDataMutation } from "../electron/main/ipc/handlers";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { buildVariantConfigs } from "../src/shared/buildVariants";

const tempDirs: string[] = [];

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("diagnostics IPC handler logic", () => {
  it("returns safe diagnostic information", () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-cafe-ipc-"));
    tempDirs.push(userData);
    const directories = resolveAppDirectories(userData);
    ensureAppDirectories(directories);
    const db = initializeDatabase(directories);
    const repo = new AppRepository(db);
    repo.saveInstallationProfile({
      installationName: "Teste IPC",
      appVariant: "villa",
      defaultOrganizationId: "11111111-1111-4111-8111-111111111111",
      defaultLegalEntityId: "33333333-3333-4333-8333-333333333331",
      allowOrganizationSwitch: false,
      allowLegalEntitySwitch: true,
      completedSetup: true
    });
    const diagnostics = createDiagnostics({ version: "1.0.0-rc.1", directories, db, buildVariant: buildVariantConfigs.multiempresa }, repo);
    expect(diagnostics.databaseStatus).toBe("ok");
    // activeVariant reflete o perfil de instalacao SALVO (profile.appVariant),
    // nao o buildVariant do context -- ate' 1.0.43, saveInstallationProfile
    // forcava incondicionalmente "multiempresa" mesmo com "villa" enviado
    // (bloqueava o modo "empresa unica"), entao esta asserção testava esse
    // bug por acidente. Corrigido: agora reflete o que foi salvo de fato.
    expect(diagnostics.activeVariant).toBe("villa");
    expect(diagnostics.productName).toBe("Operações Café");
    expect(diagnostics.appId).toBe("br.com.operacoescafe.multiempresa");
    expect(diagnostics.executableName).toBe("SistemaOperacoesCafe");
    expect(diagnostics.signatureStatus).toBe("UNSIGNED");
    expect(diagnostics.databasePath).toContain("operations.sqlite");
    db.close();
  });
});

describe("aviso de alteracao para a sincronizacao central", () => {
  it("trata como alteracao as acoes que gravam dados, inclusive as fora dos verbos comuns", () => {
    for (const channel of [
      "xmlImports:execute", "xmlImports:revert", "spreadsheetImports:execute", "clientCharges:issue",
      "clientCharges:reserveOperations", "clientPayments:allocate", "dealConfirmations:issue",
      "dealSequences:reserveConfirmationNumber", "billingProfiles:upsert", "fiscalDocuments:create"
    ]) expect(isLikelyDataMutation(channel), channel).toBe(true);
  });

  it("ignora consultas e canais locais", () => {
    for (const channel of [
      "fiscalDocuments:list", "fiscalDocuments:get", "xmlImports:progress", "xmlFiles:vulpeDevScan",
      "operations:monthlyTotals", "operations:partnerPeriodSackSummary", "clientCharges:exportPeriodReport",
      "dealConfirmationTemplates:preview", "xmlFiles:pendingCollectorNotes", "operations:companyPeriodNotes", "auth:login", "backups:create", "updates:check"
    ]) expect(isLikelyDataMutation(channel), channel).toBe(false);
  });
});

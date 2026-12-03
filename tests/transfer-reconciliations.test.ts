import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe("transfer reconciliations", () => {
  it("lists notes from Villa and Grao for the same partner and identifies their origin", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-multi-org-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const villaOrganizationId = "11111111-1111-4111-8111-111111111111";
      const villaLegalEntityId = "33333333-3333-4333-8333-333333333331";
      const graoOrganizationId = "22222222-2222-4222-8222-222222222222";
      const graoLegalEntityId = "44444444-4444-4444-8444-444444444441";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: villaOrganizationId, defaultLegalEntityId: villaLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const villaPartner = await repo.createBusinessPartner({ organizationId: villaOrganizationId, displayName: "Cliente das Duas Empresas", documentNumber: "12.345.678/0001-90", notes: null, roles: ["CLIENT"], isActive: true });
      const graoPartner = await repo.createBusinessPartner({ organizationId: graoOrganizationId, displayName: "Cliente das Duas Empresas", documentNumber: "12345678000190", notes: null, roles: ["CLIENT"], isActive: true });

      const createSale = (organizationId: string, ownLegalEntityId: string, partnerId: string, documentNumber: string): void => {
        const product = repo.listProducts({ organizationId })[0];
        const created = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: null, documentNumber, series: "1", issueDate: "2026-10-26", totalAmountCents: 100_000_00, hasPendingIssues: false, pendingNotes: null, notes: null });
        const item = repo.addFiscalDocumentItem({ fiscalDocumentId: created.document.id, productId: product.id, description: "Cafe", quantity: "1", unit: "SACK", unitPriceDecimal: "100000.00", totalAmountCents: 100_000_00, sacksQuantity: "1" });
        repo.addOperation({ fiscalDocumentId: created.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-10-26", quantitySacks: "1", manualRateValueCents: null, manualOverrideReason: null, notes: null });
        repo.confirmFiscalDocument(created.document.id);
      };
      createSale(villaOrganizationId, villaLegalEntityId, villaPartner.id, "1001");
      createSale(graoOrganizationId, graoLegalEntityId, graoPartner.id, "2001");

      const invoices = repo.listTransferReconciliationInvoices({ organizationId: villaOrganizationId, clientPartnerId: villaPartner.id });
      expect(invoices).toHaveLength(2);
      expect(new Set(invoices.map((invoice) => invoice.organizationId))).toEqual(new Set([villaOrganizationId, graoOrganizationId]));
      expect(invoices.every((invoice) => invoice.organizationName.length > 0)).toBe(true);
    } finally { db.close(); }
  });

  it("includes notes of the chosen recipient CNPJ launched under another client", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-party-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const alca = await repo.createBusinessPartner({ organizationId, displayName: "ALCA", notes: null, roles: ["CLIENT"], isActive: true });
      const katuai = await repo.createBusinessPartner({ organizationId, displayName: "KATUAI", notes: null, roles: ["CLIENT"], isActive: true });
      const franca = "19813000000199";
      const createSale = (partnerId: string, documentNumber: string, recipient: string): string => {
        const product = repo.listProducts({ organizationId })[0];
        const created = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: null, documentNumber, series: "1", issueDate: "2026-10-26", totalAmountCents: 1_000_00, hasPendingIssues: false, pendingNotes: null, notes: null });
        const item = repo.addFiscalDocumentItem({ fiscalDocumentId: created.document.id, productId: product.id, description: "Cafe", quantity: "1", unit: "SACK", unitPriceDecimal: "1000.00", totalAmountCents: 1_000_00, sacksQuantity: "1" });
        repo.addOperation({ fiscalDocumentId: created.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-10-26", quantitySacks: "1", manualRateValueCents: null, manualOverrideReason: null, notes: null });
        repo.confirmFiscalDocument(created.document.id);
        db.prepare("UPDATE fiscal_documents SET fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({ recipient: { cnpjCpf: recipient, legalName: "Destinatario " + recipient } }), created.document.id);
        return created.document.id;
      };
      createSale(alca.id, "856", franca);
      const katuaiFranca = createSale(katuai.id, "900", franca);
      createSale(katuai.id, "901", "11111111000111");

      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: alca.id }).map((item) => item.documentNumber)).toEqual(["856"]);
      const withParty = repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: alca.id, partyDocuments: [franca] });
      expect(withParty.map((item) => item.documentNumber).sort()).toEqual(["856", "900"]);
      expect(withParty.find((item) => item.documentNumber === "900")?.launchedUnderName).toBe("KATUAI");

      const saved = repo.saveTransferReconciliation({ organizationId, clientPartnerId: alca.id, sourceMode: "INVOICES", referenceDate: "2026-10-26", status: "DRAFT", invoices: [{ fiscalDocumentId: katuaiFranca, sourceAmountCents: 500_00 }], payments: [] });
      expect(saved.invoices.map((item) => item.documentNumber)).toEqual(["900"]);
      const reopened = repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: alca.id, reconciliationId: saved.reconciliation.id });
      expect(reopened.map((item) => item.documentNumber).sort()).toEqual(["856", "900"]);
    } finally { db.close(); }
  });

  it("accepts a payment with only its amount filled", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-optional-payment-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const partner = await repo.createBusinessPartner({ organizationId, displayName: "Cliente Pagamento Simplificado", notes: null, roles: ["CLIENT"], isActive: true });
      const saved = repo.saveTransferReconciliation({ organizationId, clientPartnerId: partner.id, sourceMode: "MANUAL", manualSourceCents: 10_000, referenceDate: "2026-10-26", status: "COMPLETED", invoices: [], payments: [{ beneficiaryName: "", amountCents: 2_500 }] });
      expect(saved.payments[0]).toMatchObject({ beneficiaryName: "", amountCents: 2_500 });
    } finally { db.close(); }
  });

  it("creates a reconciliation from a manual amount and reduces its balance with later payments", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-manual-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const partner = await repo.createBusinessPartner({ organizationId, displayName: "Cliente Valor Manual", notes: null, roles: ["CLIENT"], isActive: true });

      const first = repo.saveTransferReconciliation({
        organizationId,
        clientPartnerId: partner.id,
        sourceMode: "MANUAL",
        manualSourceCents: 100_000_00,
        referenceDate: "2026-10-26",
        status: "COMPLETED",
        invoices: [],
        payments: [{ beneficiaryName: "Primeiro pagamento", amountCents: 30_000_00 }]
      });
      expect(first.reconciliation).toMatchObject({ sourceMode: "MANUAL", manualSourceCents: 100_000_00, totalSourceCents: 100_000_00, totalPaymentsCents: 30_000_00, balanceCents: 70_000_00 });
      expect(first.invoices).toHaveLength(0);

      const updated = repo.saveTransferReconciliation({
        id: first.reconciliation.id,
        organizationId,
        clientPartnerId: partner.id,
        counterpartyRole: "CLIENT",
        sourceMode: "MANUAL",
        manualSourceCents: 100_000_00,
        referenceDate: "2026-10-26",
        status: "COMPLETED",
        invoices: [],
        payments: [
          { id: first.payments[0].id, beneficiaryName: "Primeiro pagamento", amountCents: 30_000_00 },
          { beneficiaryName: "Segundo pagamento", amountCents: 25_000_00 }
        ]
      });
      expect(updated.reconciliation).toMatchObject({ totalSourceCents: 100_000_00, totalPaymentsCents: 55_000_00, balanceCents: 45_000_00 });
      expect(updated.payments).toHaveLength(2);
      expect(repo.listTransferReconciliationClientBalances(organizationId)[0]).toMatchObject({ creditCents: 45_000_00, netBalanceCents: 45_000_00 });
    } finally { db.close(); }
  });

  it("lists inbound purchase notes for suppliers and preserves the selected counterparty role", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-supplier-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const supplier = await repo.createBusinessPartner({ organizationId, displayName: "Fornecedor Repasse", notes: null, roles: ["CLIENT", "SUPPLIER"], isActive: true });
      const product = repo.listProducts({ organizationId })[0];
      const doc = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: supplier.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "7001", series: "1", issueDate: "2026-10-25", totalAmountCents: 90_000_00, hasPendingIssues: false, pendingNotes: null, notes: null });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe comprado", quantity: "1", unit: "SACK", unitPriceDecimal: "90000.00", totalAmountCents: 90_000_00, sacksQuantity: "1" });
      repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: supplier.id, productId: product.id, operationType: "PURCHASE", operationScope: "EXTERNAL", operationDate: "2026-10-25", quantitySacks: "1", manualRateValueCents: null, manualOverrideReason: null, notes: null });
      repo.confirmFiscalDocument(doc.document.id);

      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: supplier.id })).toHaveLength(0);
      const inbound = repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: supplier.id, counterpartyRole: "SUPPLIER" });
      expect(inbound).toHaveLength(1);
      expect(inbound[0]).toMatchObject({ fiscalDocumentId: doc.document.id, documentNumber: "7001", availableCents: 90_000_00 });

      const saved = repo.saveTransferReconciliation({ organizationId, clientPartnerId: supplier.id, counterpartyRole: "SUPPLIER", referenceDate: "2026-10-26", status: "COMPLETED", invoices: [{ fiscalDocumentId: doc.document.id, sourceAmountCents: 50_000_00 }], payments: [{ beneficiaryName: "Fornecedor Repasse", amountCents: 50_000_00 }] });
      expect(saved.reconciliation.counterpartyRole).toBe("SUPPLIER");
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: supplier.id, counterpartyRole: "SUPPLIER" })[0].availableCents).toBe(40_000_00);
      expect(repo.listTransferReconciliationClientBalances(organizationId)).toHaveLength(0);
    } finally { db.close(); }
  });

  it("reuses a note in partial reconciliations and never creates billing movements", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const partner = await repo.createBusinessPartner({ organizationId, displayName: "Cliente Repasse", notes: null, roles: ["CLIENT"], isActive: true });
      const product = repo.listProducts({ organizationId })[0];
      const doc = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: partner.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "9001", series: "1", issueDate: "2026-09-17", totalAmountCents: 500_000_00, hasPendingIssues: false, pendingNotes: null, notes: null });
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "1", unit: "SACK", unitPriceDecimal: "500000.00", totalAmountCents: 500_000_00, sacksQuantity: "1" });
      repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partner.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-09-17", quantitySacks: "1", manualRateValueCents: null, manualOverrideReason: null, notes: null });
      repo.confirmFiscalDocument(doc.document.id);

      const first = repo.saveTransferReconciliation({ organizationId, clientPartnerId: partner.id, referenceDate: "2026-09-17", status: "COMPLETED", invoices: [{ fiscalDocumentId: doc.document.id, sourceAmountCents: 300_000_00 }], payments: [{ beneficiaryName: "Joao", amountCents: 280_000_00 }] });
      expect(first.reconciliation.balanceCents).toBe(20_000_00);
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id })[0].availableCents).toBe(220_000_00);

      const second = repo.saveTransferReconciliation({ organizationId, clientPartnerId: partner.id, referenceDate: "2026-09-18", notes: "Parcela final", status: "COMPLETED", invoices: [{ fiscalDocumentId: doc.document.id, sourceAmountCents: 200_000_00 }], payments: [{ beneficiaryName: "Maria", amountCents: 210_000_00 }] });
      expect(repo.listTransferReconciliationClientBalances(organizationId)[0]).toMatchObject({ creditCents: 20_000_00, debitCents: 10_000_00, netBalanceCents: 10_000_00 });
      expect(repo.getTransferReconciliation(second.reconciliation.id).payments[0]).toMatchObject({ beneficiaryName: "Maria", amountCents: 210_000_00 });
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id })[0].availableCents).toBe(20_000_00);
      // Aviso: a nota mostra em quais outros repasses ja esta.
      const usedIn = repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id })[0].usedIn ?? [];
      expect(usedIn.map((usage) => usage.reconciliationId).sort()).toEqual([first.reconciliation.id, second.reconciliation.id].sort());
      expect(usedIn[0]).toMatchObject({ status: "COMPLETED", clientName: "Cliente Repasse" });
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id, reconciliationId: first.reconciliation.id })[0].usedIn?.map((usage) => usage.reconciliationId)).toEqual([second.reconciliation.id]);
      // Ao salvar acima do saldo, a mensagem diz a nota, o saldo e o outro repasse.
      expect(() => repo.saveTransferReconciliation({ id: first.reconciliation.id, organizationId, clientPartnerId: partner.id, referenceDate: "2026-09-17", status: "COMPLETED", invoices: [{ fiscalDocumentId: doc.document.id, sourceAmountCents: 400_000_00 }], payments: [{ beneficiaryName: "Joao", amountCents: 280_000_00 }] }))
        .toThrow(/NF 9001: informado R\$ 400\.000,00, saldo R\$ 300\.000,00 — também está no repasse Cliente Repasse do dia/);
      const draft =repo.saveTransferReconciliation({ organizationId, clientPartnerId: partner.id, referenceDate: "2026-09-19", status: "DRAFT", invoices: [{ fiscalDocumentId: doc.document.id, sourceAmountCents: 10_000_00 }], payments: [] });
      expect(repo.listTransferReconciliationClientBalances(organizationId)[0]).toMatchObject({ netBalanceCents: 10_000_00, openReconciliations: 1 });
      repo.cancelTransferReconciliation(draft.reconciliation.id);
      expect(repo.listTransferReconciliationClientBalances(organizationId)[0]).toMatchObject({ netBalanceCents: 10_000_00, openReconciliations: 0 });
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id })[0].availableCents).toBe(20_000_00);
      repo.deleteTransferReconciliation(second.reconciliation.id);
      expect(() => repo.getTransferReconciliation(second.reconciliation.id)).toThrow("Conferencia de repasse nao encontrada");
      expect(repo.listTransferReconciliationInvoices({ organizationId, clientPartnerId: partner.id })[0].availableCents).toBe(220_000_00);
      expect(db.prepare("SELECT COUNT(*) AS count FROM client_charges").get()).toMatchObject({ count: 0 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM client_ledger_entries").get()).toMatchObject({ count: 0 });
      expect(db.prepare("SELECT COUNT(*) AS count FROM accounts_payable").get()).toMatchObject({ count: 0 });
    } finally { db.close(); }
  });

  it("says which note was canceled after entering the reconciliation and lets it be removed", async () => {
    const userData = mkdtempSync(join(tmpdir(), "operacoes-transfer-"));
    tempDirs.push(userData);
    const dirs = resolveAppDirectories(userData);
    ensureAppDirectories(dirs);
    const db = initializeDatabase(dirs);
    const repo = new AppRepository(db, dirs);
    try {
      const organizationId = "11111111-1111-4111-8111-111111111111";
      const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
      repo.saveInstallationProfile({ installationName: "Operacoes", appVariant: "multiempresa", defaultOrganizationId: organizationId, defaultLegalEntityId: ownLegalEntityId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
      const partner = await repo.createBusinessPartner({ organizationId, displayName: "Cliente Cancelada", notes: null, roles: ["CLIENT"], isActive: true });
      const product = repo.listProducts({ organizationId })[0];
      const makeNote = (number: string, cents: number) => {
        const doc = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: partner.id, partnerLegalEntityId: null, accessKey: null, documentNumber: number, series: "1", issueDate: "2026-11-18", totalAmountCents: cents, hasPendingIssues: false, pendingNotes: null, notes: null });
        const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: "1", unit: "SACK", unitPriceDecimal: (cents / 100).toFixed(2), totalAmountCents: cents, sacksQuantity: "1" });
        repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partner.id, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-11-18", quantitySacks: "1", manualRateValueCents: null, manualOverrideReason: null, notes: null });
        repo.confirmFiscalDocument(doc.document.id);
        return doc.document.id;
      };
      const kept = makeNote("930", 50_000_00);
      const canceled = makeNote("931", 21_000_00);
      const saved = repo.saveTransferReconciliation({ organizationId, clientPartnerId: partner.id, referenceDate: "2026-11-09", status: "COMPLETED", invoices: [{ fiscalDocumentId: kept, sourceAmountCents: 50_000_00 }, { fiscalDocumentId: canceled, sourceAmountCents: 21_000_00 }], payments: [{ beneficiaryName: "Joao", amountCents: 10_000_00 }] });
      repo.cancelFiscalDocument(canceled, "Teste");

      // Ao abrir, a nota vem marcada como cancelada (a tela avisa e deixa tirar).
      const detail = repo.getTransferReconciliation(saved.reconciliation.id);
      expect(detail.invoices.find((item) => item.fiscalDocumentId === canceled)?.fiscalStatus).toBe("CANCELED");
      expect(detail.invoices.find((item) => item.fiscalDocumentId === kept)?.fiscalStatus).not.toBe("CANCELED");
      // Salvar com ela diz qual e o motivo.
      const payments = [{ beneficiaryName: "Joao", amountCents: 10_000_00 }, { beneficiaryName: "Maria", amountCents: 15_000_00 }];
      expect(() => repo.saveTransferReconciliation({ id: saved.reconciliation.id, organizationId, clientPartnerId: partner.id, referenceDate: "2026-11-09", status: "COMPLETED", invoices: [{ fiscalDocumentId: kept, sourceAmountCents: 50_000_00 }, { fiscalDocumentId: canceled, sourceAmountCents: 21_000_00 }], payments }))
        .toThrow(/NF 931 foi cancelada/);
      // Tirando a nota, salva normalmente com o pagamento novo.
      const fixed = repo.saveTransferReconciliation({ id: saved.reconciliation.id, organizationId, clientPartnerId: partner.id, referenceDate: "2026-11-09", status: "COMPLETED", invoices: [{ fiscalDocumentId: kept, sourceAmountCents: 50_000_00 }], payments });
      expect(fixed.reconciliation).toMatchObject({ totalSourceCents: 50_000_00, totalPaymentsCents: 25_000_00, balanceCents: 25_000_00 });
      // A lista mostra a nossa empresa das notas e o destinatario (cliente).
      const listed = repo.listTransferReconciliations({ organizationId }).find((row) => row.id === saved.reconciliation.id);
      expect(listed?.ownCompanyNames?.length).toBe(1);
      expect(listed?.ownCompanyNames?.[0]).toMatch(/Villa/i);
      expect(listed?.partyCompanyNames).toBeDefined();
    } finally { db.close(); }
  });
});

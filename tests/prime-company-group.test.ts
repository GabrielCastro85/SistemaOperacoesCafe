import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { migrations } from "../electron/main/database/migrations";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { legalEntitiesFromCompanyContext, PRIME_MG_CNPJ, PRIME_ORGANIZATION_ID } from "../src/shared/utils/companyGroups";

const tempDirs: string[] = [];
const openDatabases: Array<{ close: () => void }> = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const villaMgId = "33333333-3333-4333-8333-333333333331";
const graoId = "22222222-2222-4222-8222-222222222222";

afterEach(() => {
  openDatabases.splice(0).forEach((db) => db.close());
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

function setup() {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-prime-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  openDatabases.push(db);
  const repo = new AppRepository(db, dirs);
  repo.saveInstallationProfile({ installationName: "Site", appVariant: "multiempresa", defaultOrganizationId: villaId, defaultLegalEntityId: villaMgId, allowOrganizationSwitch: true, allowLegalEntitySwitch: true, completedSetup: true });
  const prime = repo.listLegalEntities({ status: "all" }).find((entity) => entity.cnpj === PRIME_MG_CNPJ)!;
  return { db, repo, prime };
}

describe("Prime Coffee, empresa operacional a parte", () => {
  it("cria a organizacao da Prime com o CNPJ da Prime MG num grupo proprio", () => {
    const { repo, prime } = setup();
    const organization = repo.getOrganization(PRIME_ORGANIZATION_ID);
    expect([organization.displayName, organization.companyGroup]).toEqual(["Prime Coffee", "prime"]);
    expect(repo.getOrganization(villaId).companyGroup).toBeNull();
    expect([prime.organizationId, prime.state, prime.documentPrefix, prime.isDraft]).toEqual([PRIME_ORGANIZATION_ID, "MG", "PCMG", false]);
    // A tela de certificados lista a Prime MG para receber o A1.
    expect(repo.listLegalEntityCertificates().map((item) => item.cnpj)).toContain(PRIME_MG_CNPJ);
  });

  it("aproveita o cadastro terceirizado (TERC-XML) que ja existia para o CNPJ, sem trocar o id", () => {
    const { db, prime } = setup();
    // Estado de antes: Prime MG como terceira na Villa, sem organizacao da Prime.
    db.prepare("UPDATE legal_entities SET organization_id = ?, document_prefix = 'TERC-XML', is_draft = 1 WHERE id = ?").run(villaId, prime.id);
    db.prepare("DELETE FROM document_sequences WHERE organization_id = ?").run(PRIME_ORGANIZATION_ID);
    db.prepare("DELETE FROM products WHERE organization_id = ?").run(PRIME_ORGANIZATION_ID);
    db.prepare("DELETE FROM organizations WHERE id = ?").run(PRIME_ORGANIZATION_ID);
    migrations.find((migration) => migration.name === "068_prime_coffee_organization")!.up(db);
    const row = db.prepare("SELECT id, organization_id, document_prefix, is_draft FROM legal_entities WHERE cnpj = ?").all(PRIME_MG_CNPJ);
    expect(row).toEqual([{ id: prime.id, organization_id: PRIME_ORGANIZATION_ID, document_prefix: "PCMG", is_draft: 0 }]);
  });

  it("na Villa a Prime continua terceira; na Prime e' propria; os totais nao se misturam", async () => {
    const { db, repo, prime } = setup();
    const product = repo.listProducts({ organizationId: villaId })[0];
    const villaClient = await repo.createBusinessPartner({ organizationId: villaId, displayName: "CLIENTE VILLA", notes: null, roles: ["CLIENT"], isActive: true });
    const primeClient = await repo.createBusinessPartner({ organizationId: PRIME_ORGANIZATION_ID, displayName: "CLIENTE PRIME", notes: null, roles: ["CLIENT"], isActive: true });
    const villaCnpj = repo.listLegalEntities({ status: "all" }).find((entity) => entity.id === villaMgId)!.cnpj!;
    const note = (organizationId: string, ownLegalEntityId: string, partnerId: string, number: string, issuerCnpj: string, sacks: string) => {
      const doc = repo.createFiscalDocument({ organizationId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: `312611${issuerCnpj}55001${number.padStart(9, "0")}1123456780`, documentNumber: number, series: "1", issueDate: "2026-12-02", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
      db.prepare("UPDATE fiscal_documents SET fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({ issuer: { cnpjCpf: issuerCnpj }, recipient: { cnpjCpf: "55666777000188" } }), doc.document.id);
      const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: product.id, description: "Cafe", quantity: sacks, unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 100000, sacksQuantity: sacks });
      repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId, responsiblePartnerId: partnerId, productId: product.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-12-02", quantitySacks: sacks, manualRateValueCents: 500, manualOverrideReason: "teste", notes: null });
      repo.confirmFiscalDocument(doc.document.id);
    };
    note(villaId, villaMgId, villaClient.id, "10", villaCnpj, "10"); // venda da Villa
    // Nota da Prime lancada na Villa (terceirizada, como as de hoje): a Villa aceita porque a Prime e' terceira para ela.
    note(villaId, prime.id, villaClient.id, "20", PRIME_MG_CNPJ, "20");
    note(PRIME_ORGANIZATION_ID, prime.id, primeClient.id, "30", PRIME_MG_CNPJ, "30"); // venda da Prime


    const period = { periodStart: "2026-12-01", periodEnd: "2026-12-31" };
    const villaIndicators = repo.getOperationalIndicators({ organizationId: villaId, ...period });
    const primeIndicators = repo.getOperationalIndicators({ organizationId: PRIME_ORGANIZATION_ID, ...period });
    // Sacas vendidas: so' notas emitidas por empresa propria do grupo.
    expect(villaIndicators.sacksDecimal).toBe("10");
    expect(primeIndicators.sacksDecimal).toBe("30");
    // Total corporativo: Villa/Grao nao somam a Prime; a Prime so' ela.
    expect(villaIndicators.allCompaniesServiceAmountCents).toBe((10 + 20) * 500);
    expect(primeIndicators.allCompaniesServiceAmountCents).toBe(30 * 500);

    const grao = repo.getBillingSummary({ organizationId: graoId, includeAllCompanies: true, ...period });
    const primeSummary = repo.getBillingSummary({ organizationId: PRIME_ORGANIZATION_ID, includeAllCompanies: true, ...period });
    expect([grao.unbilledOperations, grao.unbilledSacks]).toEqual([2, "30"]);
    expect([primeSummary.unbilledOperations, primeSummary.unbilledSacks]).toEqual([1, "30"]);

    // Cobranca "todas as empresas" na Villa nao enxerga notas da Prime, e vice-versa.
    const eligibleVilla = repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: primeClient.id, includeAllCompanies: true, ...period });
    const eligiblePrime = repo.findEligibleOperations({ organizationId: PRIME_ORGANIZATION_ID, clientPartnerId: primeClient.id, includeAllCompanies: true, ...period });
    expect(eligibleVilla).toHaveLength(0);
    expect(eligiblePrime.map((operation) => operation.quantitySacks)).toEqual(["30"]);
  });

  it("nas telas, a Prime vista da Villa conta como terceira (e a Villa vista da Prime)", () => {
    const { repo } = setup();
    const organizations = repo.listOrganizations({ status: "all" });
    const entities = repo.listLegalEntities({ status: "all" });
    const own = (organizationId: string) => legalEntitiesFromCompanyContext(entities, organizations, organizationId)
      .filter((entity) => entity.documentPrefix !== "TERC-XML" && entity.cnpj).map((entity) => entity.cnpj);
    expect(own(villaId)).not.toContain(PRIME_MG_CNPJ);
    expect(own(graoId)).toContain(entities.find((entity) => entity.id === villaMgId)!.cnpj);
    expect(own(PRIME_ORGANIZATION_ID)).toEqual([PRIME_MG_CNPJ]);
  });
  it("nota da Prime lancada na Villa aparece na Prime para a confirmacao (numeracao a partir de PCMG 0688)", async () => {
    const { db, repo, prime } = setup();
    const villaProduct = repo.listProducts({ organizationId: villaId })[0];
    const client = await repo.createBusinessPartner({ organizationId: villaId, displayName: "PAULO BAIA", notes: null, roles: ["CLIENT"], isActive: true });
    const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId: prime.id, responsiblePartnerId: client.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "501", series: "1", issueDate: "2026-12-02", totalAmountCents: 200000, hasPendingIssues: false, pendingNotes: null, notes: null });
    db.prepare("UPDATE fiscal_documents SET fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({ issuer: { cnpjCpf: PRIME_MG_CNPJ }, recipient: { cnpjCpf: "12454636000192" } }), doc.document.id);
    const item = repo.addFiscalDocumentItem({ fiscalDocumentId: doc.document.id, productId: villaProduct.id, description: "Cafe arabica", quantity: "20", unit: "SACK", unitPriceDecimal: "100", totalAmountCents: 200000, sacksQuantity: "20" });
    repo.addOperation({ fiscalDocumentId: doc.document.id, fiscalDocumentItemId: item.id, ownLegalEntityId: prime.id, responsiblePartnerId: client.id, productId: villaProduct.id, operationType: "SALE", operationScope: "EXTERNAL", operationDate: "2026-12-02", quantitySacks: "20", manualRateValueCents: 500, manualOverrideReason: "teste", notes: null });
    repo.confirmFiscalDocument(doc.document.id);

    // A Villa continua vendo a nota (planilha do cliente), com a Prime como terceira.
    expect(repo.listFiscalDocuments({ organizationId: villaId, status: "CONFIRMED" }).map((document) => document.id)).toContain(doc.document.id);
    expect((repo as unknown as { isThirdPartyLegalEntity: (entity: unknown, organizationId: string) => boolean }).isThirdPartyLegalEntity(prime, villaId)).toBe(true);
    // Na Prime, so' aparece quando a tela pede as notas emitidas por ela em outra organizacao.
    expect(repo.listFiscalDocuments({ organizationId: PRIME_ORGANIZATION_ID, status: "CONFIRMED" }).map((document) => document.id)).not.toContain(doc.document.id);
    expect(repo.listFiscalDocuments({ organizationId: PRIME_ORGANIZATION_ID, status: "CONFIRMED", includeIssuedElsewhere: true }).map((document) => document.id)).toContain(doc.document.id);
    // Nota de outra empresa terceira lancada na Villa nao vaza para a Prime.
    const villaDoc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId: villaMgId, responsiblePartnerId: client.id, partnerLegalEntityId: null, accessKey: null, documentNumber: "502", series: "1", issueDate: "2026-12-02", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
    expect(repo.listFiscalDocuments({ organizationId: PRIME_ORGANIZATION_ID, includeIssuedElsewhere: true }).map((document) => document.id)).not.toContain(villaDoc.document.id);

    expect(repo.listProducts({ organizationId: PRIME_ORGANIZATION_ID }).map((product) => product.code).sort()).toEqual(["CAFE-ARABICA", "CAFE-CONILON"]);
    expect(repo.listDealConfirmationSequenceStatus().find((status) => status.ownLegalEntityId === prime.id)?.nextNumber).toBe("PCMG 0688");

    const deal = repo.createDealConfirmationFromFiscalDocuments({ organizationId: PRIME_ORGANIZATION_ID, ownLegalEntityId: prime.id, operationIds: [], fiscalDocumentIds: [doc.document.id] });
    expect(deal.confirmation).toMatchObject({ organizationId: PRIME_ORGANIZATION_ID, ownLegalEntityId: prime.id });
    expect(deal.fiscalDocuments.map((document) => document.id)).toEqual([doc.document.id]);
    expect(deal.items[0]).toMatchObject({ productId: null, quantitySacksDecimal: "20", totalAmountCents: 200000 });
    // Operando na Villa, a nota da Prime manda fazer a confirmacao na Prime.
    expect(() => repo.createDealConfirmationFromFiscalDocuments({ organizationId: villaId, ownLegalEntityId: villaMgId, operationIds: [], fiscalDocumentIds: [doc.document.id] }))
      .toThrow(/operando nela/);
  });

  it("XML Prime -> Villa: na Villa e' compra da Villa; na Prime e' venda da Prime", () => {
    const { repo, prime } = setup();
    const villaCnpj = repo.listLegalEntities({ status: "all" }).find((entity) => entity.id === villaMgId)!.cnpj!;
    const extracted = { accessKey: null, issuer: { cnpjCpf: PRIME_MG_CNPJ, legalName: "PRIME COFFEE" }, recipient: { cnpjCpf: villaCnpj, legalName: "VILLA COFFEE" } };
    const resolve = (organizationId: string) => (repo as unknown as { resolveOwnLegalEntityForXml: (organizationId: string, extracted: unknown, resolution: Record<string, unknown>) => { ownLegalEntityId: string | null; direction: string; operationType: string } })
      .resolveOwnLegalEntityForXml(organizationId, extracted, {});
    expect(resolve(villaId)).toMatchObject({ ownLegalEntityId: villaMgId, direction: "INBOUND", operationType: "PURCHASE" });
    expect(resolve(PRIME_ORGANIZATION_ID)).toMatchObject({ ownLegalEntityId: prime.id, direction: "OUTBOUND", operationType: "SALE" });
  });
});

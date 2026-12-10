import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AppRepository } from "../electron/main/services/appRepository";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { inspectXmlFile, isValidAccessKey, parseXmlContent } from "../electron/main/services/xmlNfeService";

const tempDirs: string[] = [];
const villaId = "11111111-1111-4111-8111-111111111111";
const ownLegalEntityId = "33333333-3333-4333-8333-333333333331";
const villaEsLegalEntityId = "33333333-3333-4333-8333-333333333332";
const ownCnpj = "11222333000181";
const partnerCnpj = "22333444000181";

async function setup(): Promise<{ repo: AppRepository; db: ReturnType<typeof initializeDatabase>; partnerId: string; productId: string; dir: string }> {
  const userData = mkdtempSync(join(tmpdir(), "operacoes-xml-"));
  tempDirs.push(userData);
  const dirs = resolveAppDirectories(userData);
  ensureAppDirectories(dirs);
  const db = initializeDatabase(dirs);
  const repo = new AppRepository(db);
  repo.saveInstallationProfile({
    installationName: "Villa",
    appVariant: "villa",
    defaultOrganizationId: villaId,
    defaultLegalEntityId: ownLegalEntityId,
    allowOrganizationSwitch: false,
    allowLegalEntitySwitch: true,
    completedSetup: true
  });
  await repo.updateLegalEntity(ownLegalEntityId, {
    organizationId: villaId,
    legalName: "Villa Coffee MG",
    tradeName: "Villa MG",
    cnpj: ownCnpj,
    stateRegistration: null,
    municipalRegistration: null,
    email: null,
    phone: null,
    addressLine: "Rua A",
    addressNumber: "1",
    addressComplement: null,
    district: "Centro",
    state: "MG",
    city: "Varginha",
    postalCode: "37000000",
    documentPrefix: null,
    isActive: true,
    isDraft: false
  });
  const partner = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Cliente XML", notes: null, roles: ["CLIENT"], isActive: true });
  const product = repo.listProducts({ organizationId: villaId })[0];
  await repo.createServiceRateRule({
    organizationId: villaId,
    businessPartnerId: partner.id,
    ownLegalEntityId: null,
    productId: product.id,
    operationScope: "EXTERNAL",
    rateType: "PER_SACK",
    rateValueCents: 500,
    effectiveFrom: "2026-07-01",
    effectiveTo: null,
    priority: 10,
    notes: null,
    isActive: true
  });
  return { repo, db, partnerId: partner.id, productId: product.id, dir: userData };
}

afterEach(() => {
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));
});

describe("xml imports", () => {
  it("parses NF-e XML securely and validates access keys", () => {
    const key = makeAccessKey();
    const parsed = parseXmlContent(nfeXml(key));
    expect(parsed.xmlType).toBe("NFE_PROC");
    expect(parsed.accessKey).toBe(key);
    expect(isValidAccessKey(key)).toBe(true);
    expect(() => parseXmlContent(`<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><foo>&xxe;</foo>`)).toThrow(/DTD|Entidades/);
    expect(() => parseXmlContent("<nfeProc><NFe>")).toThrow(/malformado/);
  });

  it("rounds vUnCom/vUnTrib with SEFAZ-max precision (10 decimals) instead of rejecting the note", () => {
    // Real-world authorized NF-e: vUnCom/vUnTrib padded to 10 decimal places ("1997.0000000000"),
    // which previously threw "Decimal invalido." because normalizeDecimalText caps at 6 decimals.
    const parsed = parseXmlContent(realWorldHighPrecisionNfeXml());
    expect(parsed.xmlType).toBe("NFE_PROC");
    const items = (parsed.extractedData as { items: Array<{ commercialUnitValue: string; taxableUnitValue: string; commercialQuantity: string }> }).items;
    expect(items[0].commercialUnitValue).toBe("1997");
    expect(items[0].taxableUnitValue).toBe("1997");
    expect(items[0].commercialQuantity).toBe("350");
  });

  it("adiar pula a nota na importacao e restaurar a devolve para lancar", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    try {
      const key = makeAccessKey();
      const filePath = join(dir, "nfe-adiada.xml");
      writeFileSync(filePath, nfeXml(key), "utf8");
      const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111111");
      const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
      const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
      repo.setXmlImportFileStoredPath(file.id, filePath);
      repo.updateXmlImportFileResolution(file.id, { clientPartnerId: partnerId });
      repo.setXmlImportFileDeferred(job.id, file.id, true);

      const deferred = await repo.executeXmlImportJob(job.id);
      expect(deferred.job.importedNotes).toBe(0);
      expect(deferred.files[0].status).not.toBe("IMPORTED");
      expect(deferred.files[0].resolutionDataJson).toContain("\"deferred\":true");

      repo.setXmlImportFileDeferred(job.id, file.id, false);
      const result = await repo.executeXmlImportJob(job.id);
      expect(result.job.importedNotes).toBe(1);
      expect(result.files[0].status).toBe("IMPORTED");
    } finally { db.close(); }
  });

  it("imports a valid XML into fiscal documents, items and operations", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    const key = makeAccessKey();
    const filePath = join(dir, "nfe.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111111");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    repo.updateXmlImportFileResolution(file.id, { contractNumber: "CONTRATO-NF-1", billingObservations: "Lote 42", freightDaeReference: "GUIA-998", freightDaeAmountCents: 8750 });
    repo.updateXmlImportFileResolution(file.id, { clientPartnerId: partnerId });
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.files[0].errorMessage).toBeNull();
    expect(result.job.importedNotes).toBe(1);
    expect(result.job.createdOperations).toBe(1);
    const imported = result.files[0];
    const detail = repo.getFiscalDocument(imported.fiscalDocumentId as string);
    expect(detail.document.source).toBe("XML");
    expect(detail.document.direction).toBe("OUTBOUND");
    expect(detail.items).toHaveLength(1);
    expect(detail.operations[0].serviceAmountCents).toBe(5250);
    expect(detail.document.contractNumber).toBe("CONTRATO-NF-1");
    expect(detail.document.billingObservations).toBe("Lote 42");
    expect(detail.document.freightDaeReference).toBe("GUIA-998");
    expect(detail.document.freightDaeAmountCents).toBe(8750);
    // A clean XML import (no pending issues) auto-confirms the note and its operation,
    // so it shows up ready-to-bill without a separate manual "Confirmar" step.
    expect(detail.document.status).toBe("CONFIRMED");
    expect(detail.operations[0].status).toBe("CONFIRMED");
    expect(detail.operations[0].billingStatus).toBe("UNBILLED");
    const eligible = repo.findEligibleOperations({ organizationId: villaId, ownLegalEntityId, clientPartnerId: partnerId, periodStart: "2026-01-01", periodEnd: "2026-12-31" });
    expect(eligible).toHaveLength(1);
    db.close();
  });

  it("imports an incoming (purchase) XML for a supplier-only partner without requiring the CLIENT role", async () => {
    const { repo, db, productId, dir } = await setup();
    const supplier = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Fornecedor XML", notes: null, roles: ["SUPPLIER"], isActive: true });
    await repo.createPurchaseRateRule({ organizationId: villaId, businessPartnerId: supplier.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
    const key = makeAccessKey();
    // Inverte emit/dest do XML de venda padrao: CNPJ proprio vira destinatario
    // (recebe a mercadoria), CNPJ do parceiro vira emitente (fornecedor) --
    // e' exatamente isso que faz resolveOwnLegalEntityForXml reconhecer a nota
    // como INBOUND/PURCHASE.
    const purchaseXml = nfeXml(key)
      .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>__PARTNER_CNPJ__</CNPJ>`)
      .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${ownCnpj}</CNPJ>`)
      .replace(`<CNPJ>__PARTNER_CNPJ__</CNPJ>`, `<CNPJ>${partnerCnpj}</CNPJ>`);
    const filePath = join(dir, "nfe-compra.xml");
    writeFileSync(filePath, purchaseXml, "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111111");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: supplier.id, operationScope: "EXTERNAL", operationType: "PURCHASE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.files[0].errorMessage).toBeNull();
    expect(result.job.importedNotes).toBe(1);
    expect(result.job.createdOperations).toBe(1);
    const imported = result.files[0];
    const detail = repo.getFiscalDocument(imported.fiscalDocumentId as string);
    expect(detail.document.direction).toBe("INBOUND");
    expect(detail.document.responsiblePartnerId).toBe(supplier.id);
    expect(detail.operations[0].operationType).toBe("PURCHASE");
    expect(detail.operations[0].serviceAmountCents).toBe(5250);
    expect(detail.document.status).toBe("CONFIRMED");
    db.close();
  });

  it("recognizes a real own recipient CNPJ as INBOUND even when a different own CNPJ was manually selected, instead of treating the third-party issuer as own", async () => {
    // Reproduz o bug do card "Operando em" mostrando o nome do emitente terceirizado:
    // o operador seleciona manualmente um CNPJ proprio (Villa MG) que nao bate com
    // nenhum dos dois lados do XML, mas o DESTINATARIO real e' outro CNPJ proprio ja
    // cadastrado (Villa ES) e o EMITENTE e' um terceiro genuino (nao vazio). Antes da
    // correcao, isso criava uma legal_entity "TERC-XML" pro terceiro e a usava como se
    // fosse a empresa propria da nota -- em vez de reconhecer a Villa ES como
    // destinataria real (INBOUND/PURCHASE).
    const { repo, db, productId, dir } = await setup();
    const supplier = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Fornecedor Terceirizado", notes: null, roles: ["SUPPLIER"], isActive: true });
    await repo.createPurchaseRateRule({ organizationId: villaId, businessPartnerId: supplier.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
    const thirdPartyCnpj = "99888777000166";
    const villaEsCnpj = "44963370000280";
    const key = makeAccessKey();
    const xml = nfeXml(key)
      .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>${thirdPartyCnpj}</CNPJ>`)
      .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${villaEsCnpj}</CNPJ>`);
    const filePath = join(dir, "nfe-mismatched-own-selection.xml");
    writeFileSync(filePath, xml, "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111120");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId, clientPartnerId: supplier.id, operationScope: "EXTERNAL", operationType: "PURCHASE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.files[0].errorMessage).toBeNull();
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.ownLegalEntityId).toBe(villaEsLegalEntityId);
    expect(repo.getLegalEntity(detail.document.ownLegalEntityId).documentPrefix).not.toBe("TERC-XML");
    expect(detail.document.direction).toBe("INBOUND");
    db.close();
  });

  it("recognizes a triangulated purchase (supplier's note issued to a third company, neither side is our own CNPJ) as a PURCHASE from that supplier instead of a third-party sale", async () => {
    // Cenario real: o Leo ES entrega direto pro comprador final, entao a nota
    // dele sai da EMPRESA DELE pra' uma OUTRA empresa (nem Villa nem Grao &
    // Grao aparecem no XML). Sem reconhecer isso, cairia no fallback
    // generico de "nota terceirizada" (empresa-placeholder + venda) em vez de
    // virar uma compra nossa do Leo, elegivel pra "Acertos de entrada".
    const { repo, db, productId, dir } = await setup();
    const leo = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Leo ES", notes: null, roles: ["SUPPLIER"], isActive: true });
    const leoCnpj = "33947549000228";
    await repo.createPartnerLegalEntity({
      organizationId: villaId,
      businessPartnerId: leo.id,
      legalName: "Futura Comercio Atacadista Ltda",
      tradeName: "Futura Comercio Atacadista Ltda",
      cnpj: leoCnpj,
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: null,
      addressNumber: null,
      addressComplement: null,
      district: null,
      city: null,
      state: null,
      postalCode: null,
      isPrimary: true,
      isActive: true,
      isDraft: false
    });
    await repo.createPurchaseRateRule({ organizationId: villaId, businessPartnerId: leo.id, ownLegalEntityId: null, counterpartyPartnerLegalEntityId: null, productId, operationScope: "EXTERNAL", rateType: "PER_SACK", rateValueCents: 500, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 10, notes: null, isActive: true });

    const thirdPartyRecipientCnpj = "12826691000247";
    const key = makeAccessKey();
    const xml = nfeXml(key)
      .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>${leoCnpj}</CNPJ>`)
      .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${thirdPartyRecipientCnpj}</CNPJ>`);
    const filePath = join(dir, "nfe-triangulada.xml");
    writeFileSync(filePath, xml, "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111119");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId, operationScope: "EXTERNAL", operationType: "PURCHASE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.files[0].errorMessage).toBeNull();
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.ownLegalEntityId).toBe(ownLegalEntityId);
    expect(repo.getLegalEntity(detail.document.ownLegalEntityId).documentPrefix).not.toBe("TERC-XML");
    expect(detail.document.direction).toBe("INBOUND");
    expect(detail.document.responsiblePartnerId).toBe(leo.id);
    expect(detail.operations[0].operationType).toBe("PURCHASE");
    expect(detail.operations[0].serviceAmountCents).toBeGreaterThan(0);
    db.close();
  });

  it("converts XML quantities in kg, tons and big bags to equivalent sacks for billing", async () => {
    const cases = [
      {
        fileName: "nfe-kg.xml",
        xml: nfeXml(makeAccessKey()).replace(/<uCom>SC<\/uCom><qCom>10\.5<\/qCom>/, "<uCom>KG</uCom><qCom>630</qCom>"),
        unit: "KG",
        sacks: "10.5"
      },
      {
        fileName: "nfe-ton.xml",
        xml: nfeXml(makeAccessKey()).replace(/<uCom>SC<\/uCom><qCom>10\.5<\/qCom>/, "<uCom>T</uCom><qCom>0.63</qCom>"),
        unit: "TON",
        sacks: "10.5"
      },
      {
        fileName: "nfe-big-bag.xml",
        xml: nfeXml(makeAccessKey()).replace("CAFE ARABICA", "CAFE ARABICA BIG BAG").replace(/<uCom>SC<\/uCom><qCom>10\.5<\/qCom>/, "<uCom>BAG</uCom><qCom>1.5</qCom>"),
        unit: "UNIT",
        sacks: "25"
      }
    ] as const;

    for (const itemCase of cases) {
      const { repo, db, partnerId, productId, dir } = await setup();
      const filePath = join(dir, itemCase.fileName);
      writeFileSync(filePath, itemCase.xml, "utf8");
      const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111119");
      const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
      const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
      repo.setXmlImportFileStoredPath(file.id, filePath);
      const result = await repo.executeXmlImportJob(job.id);
      const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);

      expect(detail.items[0].unit).toBe(itemCase.unit);
      expect(detail.items[0].sacksQuantity).toBe(itemCase.sacks);
      expect(detail.operations[0].quantitySacks).toBe(itemCase.sacks);
      db.close();
    }
  });

  it("classifies mixed XML batches by each counterparty state automatically", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    await repo.createServiceRateRule({
      organizationId: villaId,
      businessPartnerId: partnerId,
      ownLegalEntityId: null,
      productId,
      operationScope: "INTERNAL",
      rateType: "PER_SACK",
      rateValueCents: 500,
      effectiveFrom: "2026-07-01",
      effectiveTo: null,
      priority: 10,
      notes: null,
      isActive: true
    });
    const internalPath = join(dir, "nfe-mg.xml");
    const externalPath = join(dir, "nfe-sp.xml");
    writeFileSync(internalPath, nfeXml(makeAccessKey(9101)).replace("<cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>SP</UF>", "<cMun>3139409</cMun><xMun>Manhuacu</xMun><UF>MG</UF>"), "utf8");
    writeFileSync(externalPath, nfeXml(makeAccessKey(9102)), "utf8");
    const internalInspection = inspectXmlFile(internalPath, "11111111-1111-4111-8111-111111111121");
    const externalInspection = inspectXmlFile(externalPath, "11111111-1111-4111-8111-111111111122");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "MULTIPLE_FILES",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId, clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
    });
    const internalFile = repo.addXmlImportFile({ importJobId: job.id, originalFileName: internalInspection.originalFileName, fileHash: internalInspection.fileHash, fileSize: internalInspection.fileSize, xmlType: internalInspection.xmlType, accessKey: internalInspection.accessKey, status: internalInspection.status, errorCode: null, errorMessage: null, warningCodes: internalInspection.warnings, extractedData: internalInspection.extractedData, resolutionData: null });
    const externalFile = repo.addXmlImportFile({ importJobId: job.id, originalFileName: externalInspection.originalFileName, fileHash: externalInspection.fileHash, fileSize: externalInspection.fileSize, xmlType: externalInspection.xmlType, accessKey: externalInspection.accessKey, status: externalInspection.status, errorCode: null, errorMessage: null, warningCodes: externalInspection.warnings, extractedData: externalInspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(internalFile.id, internalPath);
    repo.setXmlImportFileStoredPath(externalFile.id, externalPath);

    const result = await repo.executeXmlImportJob(job.id);

    expect(result.job.importedNotes).toBe(2);
    const operationScopes = result.files.map((file) => repo.getFiscalDocument(file.fiscalDocumentId as string).operations[0].operationScope).sort();
    expect(operationScopes).toEqual(["EXTERNAL", "INTERNAL"]);
    db.close();
  });

  it("imports XML under the invoice own CNPJ when the selected CNPJ is different", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-wrong-own-cnpj.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111118");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId: villaEsLegalEntityId, clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(1);
    expect(result.files[0].status).toBe("IMPORTED");
    expect(result.files[0].errorMessage).toBeNull();
    expect(repo.listFiscalDocuments({ organizationId: villaId, ownLegalEntityId: villaEsLegalEntityId })).toHaveLength(0);
    expect(repo.listFiscalDocuments({ organizationId: villaId, ownLegalEntityId })).toHaveLength(1);
    db.close();
  });

  it("accepts XML from a third-party issuer as a billing-only operation", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    const key = makeAccessKey();
    const thirdPartyCnpj = "99888777000166";
    const filePath = join(dir, "nfe-third-party.xml");
    const xml = nfeXml(key)
      .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>${thirdPartyCnpj}</CNPJ>`)
      .replace("<xNome>Emitente Cafe Ltda</xNome>", "<xNome>Terceirizada Cafe Ltda</xNome>");
    writeFileSync(filePath, xml, "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111119");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId, clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    const thirdParty = repo.getLegalEntity(detail.document.ownLegalEntityId);
    expect(thirdParty.cnpj).toBe(thirdPartyCnpj);
    expect(thirdParty.documentPrefix).toBe("TERC-XML");
    expect(detail.document.notes).toContain("Nota terceirizada");
    expect(detail.operations[0].serviceAmountCents).toBeGreaterThan(0);
    db.close();
  });

  it("keeps an existing third-party issuer billing-only even when its CNPJ is linked to a supplier", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    const thirdPartyCnpj = "68359026000164";
    const supplier = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Fornecedor terceirizado", notes: null, roles: ["SUPPLIER"], isActive: true });
    const supplierEntity = await repo.createPartnerLegalEntity({
      organizationId: villaId, businessPartnerId: supplier.id, legalName: "Terceirizada Cafe Ltda", tradeName: "Terceirizada Cafe Ltda", cnpj: thirdPartyCnpj,
      stateRegistration: null, municipalRegistration: null, email: null, phone: null, addressLine: null, addressNumber: null, addressComplement: null,
      district: null, city: null, state: "MG", postalCode: null, isPrimary: true, isActive: true, isDraft: false
    });
    const thirdParty = repo.resolveIssuerLegalEntityFromPartner(villaId, supplierEntity.id);
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-existing-third-party.xml");
    writeFileSync(filePath, nfeXml(key)
      .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>${thirdPartyCnpj}</CNPJ>`)
      .replace("<xNome>Emitente Cafe Ltda</xNome>", "<xNome>Terceirizada Cafe Ltda</xNome>"), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111129");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { ownLegalEntityId: thirdParty.id, clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.secondaryResponsiblePartnerId).toBeNull();
    expect(detail.document.notes).toContain("Nota terceirizada");
    expect(detail.operations).toHaveLength(1);
    expect(detail.operations[0].operationType).toBe("SALE");

    // Abrir o fluxo de acertos de fornecedor tambem nao pode completar esta
    // nota como triangulada depois da importacao.
    expect(repo.findEligiblePurchaseOperations({ organizationId: villaId, ownLegalEntityId: thirdParty.id, supplierPartnerId: supplier.id, periodStart: "2026-01-01", periodEnd: "2026-12-31" })).toHaveLength(0);
    expect(repo.getFiscalDocument(detail.document.id).operations).toHaveLength(1);
    db.close();
  });

  it("generates the same third-party placeholder legal entity id on two independent PCs, so they don't collide when both sync to Supabase", async () => {
    // Reproduz o bug real: dois PCs importam, cada um por conta propria (antes
    // de sincronizar entre si), uma nota do MESMO terceiro (mesmo CNPJ
    // emitente). Se o id fosse aleatorio, os dois pushes pro Supabase
    // colidiriam no indice unico de CNPJ (idx_legal_entities_cnpj_unique),
    // ambos com "Ja existe um registro com esses dados" -- exatamente o erro
    // visto em producao.
    const thirdPartyCnpj = "99888777000166";
    const first = await setup();
    const second = await setup();
    for (const { repo, partnerId, productId, dir } of [first, second]) {
      const key = makeAccessKey();
      const filePath = join(dir, "nfe-third-party.xml");
      const xml = nfeXml(key)
        .replace(`<CNPJ>${ownCnpj}</CNPJ>`, `<CNPJ>${thirdPartyCnpj}</CNPJ>`)
        .replace("<xNome>Emitente Cafe Ltda</xNome>", "<xNome>Terceirizada Cafe Ltda</xNome>");
      writeFileSync(filePath, xml, "utf8");
      const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111119");
      const job = repo.createXmlImportDraft({
        organizationId: villaId,
        sourceType: "FILE",
        selectedFolder: null,
        includeSubfolders: false,
        settings: { ownLegalEntityId, clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
      });
      const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
      repo.setXmlImportFileStoredPath(file.id, filePath);
      await repo.executeXmlImportJob(job.id);
    }
    const firstEntity = first.repo.listLegalEntities({ organizationId: villaId, status: "all" }).find((e) => e.cnpj === thirdPartyCnpj);
    const secondEntity = second.repo.listLegalEntities({ organizationId: villaId, status: "all" }).find((e) => e.cnpj === thirdPartyCnpj);
    expect(firstEntity?.id).toBeTruthy();
    expect(firstEntity?.id).toBe(secondEntity?.id);
    first.db.close();
    second.db.close();
  });

  it("auto-matches the counterparty by CNPJ without an explicit clientPartnerId", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    await repo.createPartnerLegalEntity({
      organizationId: villaId,
      businessPartnerId: partnerId,
      legalName: "Cliente XML Ltda",
      tradeName: "Cliente XML Ltda",
      cnpj: partnerCnpj,
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: null,
      addressNumber: null,
      addressComplement: null,
      district: null,
      city: null,
      state: null,
      postalCode: null,
      isPrimary: true,
      isActive: true,
      isDraft: false
    });
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-cnpj-match.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111114");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.responsiblePartnerId).toBe(partnerId);
    db.close();
  });

  it("keeps the selected broker as billing client even when the XML company is registered", async () => {
    const { repo, db, partnerId: brokerId, productId, dir } = await setup();
    const company = await repo.createBusinessPartner({ organizationId: villaId, displayName: "Empresa da nota", notes: null, roles: ["CLIENT", "BUYER"], isActive: true });
    await repo.createPartnerLegalEntity({
      organizationId: villaId,
      businessPartnerId: company.id,
      legalName: "Cliente XML Ltda",
      tradeName: "Cliente XML Ltda",
      cnpj: partnerCnpj,
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: null,
      addressNumber: null,
      addressComplement: null,
      district: null,
      city: null,
      state: null,
      postalCode: null,
      isPrimary: true,
      isActive: true,
      isDraft: false
    });
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-broker-overrides-company.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111110");
    const job = repo.createXmlImportDraft({
      organizationId: villaId,
      sourceType: "FILE",
      selectedFolder: null,
      includeSubfolders: false,
      settings: { clientPartnerId: brokerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true }
    });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.responsiblePartnerId).toBe(brokerId);
    expect(detail.operations[0].responsiblePartnerId).toBe(brokerId);
    expect(detail.document.responsiblePartnerId).not.toBe(company.id);
    expect(repo.findEligibleOperations({ organizationId: villaId, ownLegalEntityId, clientPartnerId: brokerId, periodStart: "2026-01-01", periodEnd: "2026-12-31" })).toHaveLength(1);
    expect(repo.findEligibleOperations({ organizationId: villaId, ownLegalEntityId, clientPartnerId: company.id, periodStart: "2026-01-01", periodEnd: "2026-12-31" })).toHaveLength(0);
    db.close();
  });

  it("does not identify an own legal entity by state/name when the CNPJ does not match", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    await repo.updateLegalEntity(ownLegalEntityId, {
      organizationId: villaId,
      legalName: "Villa Coffee Comercio Exp. Ltda - Minas Gerais",
      tradeName: "Villa Coffee Minas Gerais",
      cnpj: null,
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: "Rua A",
      addressNumber: "1",
      addressComplement: null,
      district: "Centro",
      state: "MG",
      city: "Monte Santo de Minas",
      postalCode: "37000000",
      documentPrefix: null,
      isActive: true,
      isDraft: true
    });
    await repo.createPartnerLegalEntity({
      organizationId: villaId,
      businessPartnerId: partnerId,
      legalName: "Cliente XML Ltda",
      tradeName: "Cliente XML Ltda",
      cnpj: partnerCnpj,
      stateRegistration: null,
      municipalRegistration: null,
      email: null,
      phone: null,
      addressLine: null,
      addressNumber: null,
      addressComplement: null,
      district: null,
      city: null,
      state: null,
      postalCode: null,
      isPrimary: true,
      isActive: true,
      isDraft: false
    });
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-own-pending-cnpj.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111117");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.files[0].errorMessage).toBeNull();
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.ownLegalEntityId).not.toBe(ownLegalEntityId);
    expect(repo.getLegalEntity(detail.document.ownLegalEntityId).documentPrefix).toBe("TERC-XML");
    expect(detail.document.responsiblePartnerId).toBe(partnerId);
    expect(detail.document.direction).toBe("OUTBOUND");
    db.close();
  });

  it("auto-matches the counterparty by alias when no CNPJ is registered", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    repo.createPartnerAlias({ organizationId: villaId, businessPartnerId: partnerId, partnerLegalEntityId: null, alias: "Cliente XML Ltda", source: "TEST", isActive: true });
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-alias-match.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111115");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(1);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.document.responsiblePartnerId).toBe(partnerId);
    db.close();
  });

  it("leaves the file pending for manual review instead of guessing a client when nothing matches", async () => {
    const { repo, db, productId, dir } = await setup();
    const key = makeAccessKey();
    const filePath = join(dir, "nfe-no-match.xml");
    writeFileSync(filePath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111116");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, filePath);
    const result = await repo.executeXmlImportJob(job.id);
    expect(result.job.importedNotes).toBe(0);
    expect(result.files[0].status).toBe("PENDING_REVIEW");
    expect(result.files[0].fiscalDocumentId).toBeNull();
    db.close();
  });

  it("merges XML into an existing manual document and imports cancellation event", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    const key = makeAccessKey();
    const existing = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: key, documentNumber: "9001", series: "1", issueDate: "2026-07-16", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
    const xmlPath = join(dir, "merge.xml");
    writeFileSync(xmlPath, nfeXml(key), "utf8");
    const inspection = inspectXmlFile(xmlPath, "11111111-1111-4111-8111-111111111112");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, xmlPath);
    await repo.executeXmlImportJob(job.id);
    expect(repo.getFiscalDocument(existing.document.id).document.mergedFromSource).toBe("MANUAL");
    expect(repo.getFiscalDocumentMergeHistory(existing.document.id)).toHaveLength(1);

    const eventPath = join(dir, "cancel.xml");
    writeFileSync(eventPath, vulpeCancelResponseXml(key), "utf8");
    const eventInspection = inspectXmlFile(eventPath, "11111111-1111-4111-8111-111111111113");
    const eventJob = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: {} });
    const eventFile = repo.addXmlImportFile({ importJobId: eventJob.id, originalFileName: eventInspection.originalFileName, fileHash: eventInspection.fileHash, fileSize: eventInspection.fileSize, xmlType: eventInspection.xmlType, accessKey: eventInspection.accessKey, status: eventInspection.status, errorCode: null, errorMessage: null, warningCodes: eventInspection.warnings, extractedData: eventInspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(eventFile.id, eventPath);
    await repo.executeXmlImportJob(eventJob.id);
    expect(repo.getFiscalDocument(existing.document.id).document.status).toBe("CANCELED");
    expect(repo.listFiscalDocumentEvents(villaId)[0].eventType).toBe("CANCELLATION");
    db.close();
  });

  it("leaves the item unrecognized without an alias, then auto-recognizes it via product alias on the next import (reproduces the 'CAFE EM GRAOS CRU CONILON' bug)", async () => {
    // Bug real reportado em producao: resolveProductAlias casa por igualdade
    // EXATA do texto normalizado (ver appRepository.ts), nunca substring --
    // "CAFE EM GRAOS CRU CONILON" nao reconhecido deixava a nota presa em
    // "Rascunho" com "produto nao identificado", mesmo existindo um Product
    // "Cafe Conilon" no catalogo. A tela de Aliases de produto (antes so' um
    // esqueleto sem nenhuma chamada de IPC real) resolve isso.
    const { repo, db, partnerId, dir } = await setup();
    const conilon = repo.listProducts({ organizationId: villaId }).find((item) => item.category === "COFFEE_CONILON");
    if (!conilon) throw new Error("Produto Cafe Conilon nao encontrado no seed padrao.");

    // Sem alias: o item nao e reconhecido mesmo com um produto padrao
    // (Arabica) selecionado na tela de importacao -- prova que hoje nao
    // existe nenhum fallback por NCM/substring, so' alias exato.
    const arabica = repo.listProducts({ organizationId: villaId }).find((item) => item.category === "COFFEE_ARABICA");
    const keyWithoutAlias = makeAccessKey(9301);
    const pathWithoutAlias = join(dir, "nfe-conilon-sem-alias.xml");
    writeFileSync(pathWithoutAlias, nfeXmlWithDescription(keyWithoutAlias, "8657", "CAFE EM GRAOS CRU CONILON"), "utf8");
    const inspectionA = inspectXmlFile(pathWithoutAlias, "11111111-1111-4111-8111-111111111117");
    const jobA = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", createOperations: true } });
    const fileA = repo.addXmlImportFile({ importJobId: jobA.id, originalFileName: inspectionA.originalFileName, fileHash: inspectionA.fileHash, fileSize: inspectionA.fileSize, xmlType: inspectionA.xmlType, accessKey: inspectionA.accessKey, status: inspectionA.status, errorCode: null, errorMessage: null, warningCodes: inspectionA.warnings, extractedData: inspectionA.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(fileA.id, pathWithoutAlias);
    const resultA = await repo.executeXmlImportJob(jobA.id);
    expect(resultA.job.createdOperations).toBe(0);
    const detailA = repo.getFiscalDocument(resultA.files[0].fiscalDocumentId as string);
    expect(detailA.document.status).toBe("PENDING");
    expect(detailA.document.hasPendingIssues).toBe(true);
    expect(detailA.document.pendingNotes).toMatch(/produto nao identificado/);
    expect(detailA.operations).toHaveLength(0);

    // Cadastra o alias (o que a tela de Configuracoes -> Aliases de produto
    // agora permite fazer de verdade) e reimporta uma segunda nota com o
    // MESMO texto de produto -- desta vez reconhece automaticamente.
    repo.createProductAlias({
      organizationId: villaId,
      productId: conilon.id,
      issuerPartnerLegalEntityId: null,
      sourceProductCode: null,
      sourceDescription: "CAFE EM GRAOS CRU CONILON",
      ncm: null,
      isActive: true
    });
    const keyWithAlias = makeAccessKey(9302);
    const pathWithAlias = join(dir, "nfe-conilon-com-alias.xml");
    writeFileSync(pathWithAlias, nfeXmlWithDescription(keyWithAlias, "8658", "CAFE EM GRAOS CRU CONILON"), "utf8");
    const inspectionB = inspectXmlFile(pathWithAlias, "11111111-1111-4111-8111-111111111118");
    const jobB = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId: arabica?.id, createOperations: true } });
    const fileB = repo.addXmlImportFile({ importJobId: jobB.id, originalFileName: inspectionB.originalFileName, fileHash: inspectionB.fileHash, fileSize: inspectionB.fileSize, xmlType: inspectionB.xmlType, accessKey: inspectionB.accessKey, status: inspectionB.status, errorCode: null, errorMessage: null, warningCodes: inspectionB.warnings, extractedData: inspectionB.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(fileB.id, pathWithAlias);
    const resultB = await repo.executeXmlImportJob(jobB.id);
    expect(resultB.job.createdOperations).toBe(1);
    const detailB = repo.getFiscalDocument(resultB.files[0].fiscalDocumentId as string);
    // O alias vence o produto padrao (Arabica) selecionado na tela -- prova
    // a ordem de prioridade real (alias > XML referenciado > padrao da tela).
    expect(detailB.items[0].productId).toBe(conilon.id);
    expect(detailB.document.status).toBe("CONFIRMED");
    expect(detailB.document.hasPendingIssues).toBe(false);
    db.close();
  });

  it("usa o café escrito no XML no lugar do produto padrao da tela (notas de Conilon entravam como 'ACRESCIMO DE PESO')", async () => {
    const { repo, db, partnerId, dir } = await setup();
    const products = repo.listProducts({ organizationId: villaId });
    const conilon = products.find((item) => item.category === "COFFEE_CONILON" && !/kg/i.test(item.name));
    const arabica = products.find((item) => item.category === "COFFEE_ARABICA" && !/kg/i.test(item.name));
    if (!conilon || !arabica) throw new Error("Produtos de cafe nao encontrados no seed padrao.");
    const key = makeAccessKey(9303);
    const path = join(dir, "nfe-conilon-padrao-errado.xml");
    writeFileSync(path, nfeXmlWithDescription(key, "8659", "CAFE EM GRAOS CRU CONILON"), "utf8");
    const inspection = inspectXmlFile(path, "11111111-1111-4111-8111-111111111119");
    const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId: arabica.id, createOperations: true } });
    const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(file.id, path);
    const result = await repo.executeXmlImportJob(job.id);
    const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
    expect(detail.items[0].productId).toBe(conilon.id);
    expect(detail.operations.every((operation) => operation.productId === conilon.id)).toBe(true);

    // "CAFE BENEFICIADO" sem tipo e sempre Arábica, mesmo com Conilon como padrao.
    const keyB = makeAccessKey(9304);
    const pathB = join(dir, "nfe-beneficiado.xml");
    writeFileSync(pathB, nfeXmlWithDescription(keyB, "8660", "CAFE BENEFICIADO CRU EM GRAOS"), "utf8");
    const inspectionB = inspectXmlFile(pathB, "11111111-1111-4111-8111-111111111120");
    const jobB = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: partnerId, operationScope: "EXTERNAL", operationType: "SALE", productId: conilon.id, createOperations: true } });
    const fileB = repo.addXmlImportFile({ importJobId: jobB.id, originalFileName: inspectionB.originalFileName, fileHash: inspectionB.fileHash, fileSize: inspectionB.fileSize, xmlType: inspectionB.xmlType, accessKey: inspectionB.accessKey, status: inspectionB.status, errorCode: null, errorMessage: null, warningCodes: inspectionB.warnings, extractedData: inspectionB.extractedData, resolutionData: null });
    repo.setXmlImportFileStoredPath(fileB.id, pathB);
    const resultB = await repo.executeXmlImportJob(jobB.id);
    const detailB = repo.getFiscalDocument(resultB.files[0].fiscalDocumentId as string);
    expect(detailB.items[0].productId).toBe(arabica.id);
    db.close();
  });
});

async function importAuditXml(context: Awaited<ReturnType<typeof setup>>, content: string, settings: Record<string, unknown> = {}) {
  const filePath = join(context.dir, `audit-${Date.now()}-${Math.random()}.xml`);
  writeFileSync(filePath, content, "utf8");
  const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111111");
  const job = context.repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { clientPartnerId: context.partnerId, productId: context.productId, createOperations: true, ...settings } });
  const file = context.repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
  context.repo.setXmlImportFileStoredPath(file.id, filePath);
  return context.repo.executeXmlImportJob(job.id);
}

describe("commercial import safeguards", () => {
  it("keeps imported operations in draft when commercial review is requested", async () => {
    const ctx = await setup();
    try {
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()), { reviewBeforeConfirm: true });
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      expect(detail.document.status).toBe("DRAFT");
      expect(detail.operations).toHaveLength(1);
      expect(ctx.repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: ctx.partnerId, periodStart: "2026-07-01", periodEnd: "2026-07-31" })).toHaveLength(1);
      expect(ctx.repo.confirmFiscalDocument(detail.document.id).document.status).toBe("CONFIRMED");
    } finally { ctx.db.close(); }
  });

  it("reassigns the client atomically with the new rate and keeps an audit trail", async () => {
    const ctx = await setup();
    try {
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      const other = await ctx.repo.createBusinessPartner({ organizationId: villaId, displayName: "Novo responsavel", roles: ["CLIENT"], isActive: true, notes: null });
      await ctx.repo.createServiceRateRule({ organizationId: villaId, businessPartnerId: other.id, ownLegalEntityId: null, productId: null, operationScope: "ALL", rateType: "PER_SACK", rateValueCents: 700, effectiveFrom: "1900-01-01", effectiveTo: null, priority: 0, notes: null, isActive: true });
      ctx.repo.updateOperationManualRate(detail.operations[0].id, 300, "Acordo anterior");
      const updated = ctx.repo.updateFiscalDocument(detail.document.id, { ...detail.document, responsiblePartnerId: other.id });
      expect(updated.document.status).toBe(detail.document.status);
      expect(updated.operations[0].id).toBe(detail.operations[0].id);
      expect(updated.operations[0].responsiblePartnerId).toBe(other.id);
      expect(updated.operations[0].appliedRateValueCents).toBe(700);
      expect(updated.operations[0].serviceAmountCents).toBe(7350);
      expect(updated.operations[0].rateWasManuallyOverridden).toBe(false);
      expect(ctx.db.prepare("SELECT reason FROM operation_rate_history WHERE operation_id = ? ORDER BY rowid DESC LIMIT 1").get(detail.operations[0].id)).toMatchObject({ reason: expect.stringContaining(other.id) });
    } finally { ctx.db.close(); }
  });

  it("flags canceled invoices in a charge without changing the billed snapshot", async () => {
    const ctx = await setup();
    try {
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      const charge = ctx.repo.createClientChargeDraft({ organizationId: villaId, ownLegalEntityId, clientPartnerId: ctx.partnerId, billingProfileId: null, periodicity: "MONTHLY", periodStart: "2026-07-01", periodEnd: "2026-07-31", dueDate: "2026-08-05", notes: null, internalNotes: null, operationIds: detail.operations.map((item) => item.id) });
      ctx.repo.cancelFiscalDocument(detail.document.id, "Cancelamento posterior");
      const updated = ctx.repo.getClientCharge(charge.charge.id);
      expect(updated.canceledInvoices).toEqual([{ documentId: detail.document.id, documentNumber: "9001", amountCents: detail.operations[0].serviceAmountCents }]);
      expect(updated.operations).toEqual(charge.operations);
      expect(() => ctx.repo.updateFiscalDocument(detail.document.id, { ...detail.document })).toThrow(/cobranca/);
    } finally { ctx.db.close(); }
  });
  it("applies an accepted cancellation even when its XML arrives before the invoice", async () => {
    const ctx = await setup();
    try {
      await importAuditXml(ctx, cancelXml(makeAccessKey()));
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      const id = result.files[0].fiscalDocumentId as string;
      expect(ctx.repo.getFiscalDocument(id).document.status).toBe("CANCELED");
      expect(() => ctx.repo.confirmFiscalDocument(id)).toThrow(/cancelada/);
      expect(ctx.repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: ctx.partnerId, periodStart: "2026-07-01", periodEnd: "2026-07-31" })).toHaveLength(0);
    } finally { ctx.db.close(); }
  });

  it("cancels the referenced invoice when a reversal note (estorno de NF-e nao cancelada no prazo) is imported, before or after it", async () => {
    const ctx = await setup();
    try {
      const reversal = reversalXml(makeAccessKey(9002), makeAccessKey());
      const parsed = parseXmlContent(reversal);
      expect(parsed.xmlType).toBe("EVENT_CANCELLATION");
      expect(parsed.accessKey).toBe(makeAccessKey());
      expect(parsed.extractedData).toMatchObject({ statusCode: "135", rawEventCode: "ESTORNO", reversalNumber: "9002" });
      // Estorno sem protocolo de autorizacao continua sendo nota comum.
      expect(parseXmlContent(reversal.replace("<cStat>100</cStat>", "<cStat>204</cStat>")).xmlType).toBe("NFE_PROC");

      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      const id = result.files[0].fiscalDocumentId as string;
      expect(ctx.repo.getFiscalDocument(id).document.status).toBe("CONFIRMED");
      await importAuditXml(ctx, reversal);
      const canceled = ctx.repo.getFiscalDocument(id).document;
      expect(canceled.status).toBe("CANCELED");
      expect(canceled.cancelReason).toMatch(/Estornada pela NF-e 9002/);
    } finally { ctx.db.close(); }
    const later = await setup();
    try {
      await importAuditXml(later, reversalXml(makeAccessKey(9002), makeAccessKey()));
      const result = await importAuditXml(later, nfeXml(makeAccessKey()));
      const document = later.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string).document;
      expect(document.status).toBe("CANCELED");
      expect(document.cancelReason).toMatch(/Estornada pela NF-e 9002/);
    } finally { later.db.close(); }
  });

  it("records a rejected cancellation without canceling the invoice", async () => {
    const ctx = await setup();
    try {
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      await importAuditXml(ctx, cancelXml(makeAccessKey()).replace("<cStat>135</cStat>", "<cStat>573</cStat>"));
      expect(ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string).document.status).toBe("CONFIRMED");
    } finally { ctx.db.close(); }
  });

  it("requires a customer choice when two customers use the same company, then imports the chosen one", async () => {
    const ctx = await setup();
    try {
      const other = await ctx.repo.createBusinessPartner({ organizationId: villaId, displayName: "Segundo solicitante", roles: ["CLIENT"], notes: null, isActive: true });
      const company = await ctx.repo.createPartnerLegalEntity({ organizationId: villaId, businessPartnerId: ctx.partnerId, legalName: "Destino compartilhado", tradeName: "Destino compartilhado", cnpj: partnerCnpj, stateRegistration: null, municipalRegistration: null, email: null, phone: null, addressLine: null, addressNumber: null, addressComplement: null, district: null, city: null, state: "SP", postalCode: null, isPrimary: false, isActive: true, isDraft: true });
      await ctx.repo.linkPartnerLegalEntityToPartner(company.id, other.id);
      expect(ctx.repo.listPartnerLegalEntities(ctx.partnerId).map((item) => item.id)).toContain(company.id);
      expect(ctx.repo.listPartnerLegalEntities(other.id).map((item) => item.id)).toContain(company.id);
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()), { clientPartnerId: null });
      expect(result.files[0].status).toBe("PENDING_REVIEW");
      expect(result.files[0].fiscalDocumentId).toBeNull();
      ctx.repo.updateXmlImportFileResolution(result.files[0].id, { clientPartnerId: ctx.partnerId });
      const imported = await ctx.repo.executeXmlImportJob(result.job.id);
      expect(ctx.repo.getFiscalDocument(imported.files[0].fiscalDocumentId as string).document.responsiblePartnerId).toBe(ctx.partnerId);
      await ctx.repo.unlinkPartnerLegalEntityFromPartner(company.id, other.id);
      expect(ctx.repo.listPartnerLegalEntities(ctx.partnerId)).toHaveLength(1);
      expect(ctx.repo.listPartnerLegalEntities(other.id)).toHaveLength(0);
    } finally { ctx.db.close(); }
  });

  it("keeps a partly recognized invoice out of billing", async () => {
    const ctx = await setup();
    try {
      await ctx.repo.createProductAlias({ organizationId: villaId, productId: ctx.productId, issuerPartnerLegalEntityId: null, sourceProductCode: "CAF-001", sourceDescription: "CAFE ARABICA", ncm: "09011110", isActive: true });
      const extra = '<det nItem="2"><prod><cProd>UNKNOWN</cProd><xProd>Produto nao cadastrado</xProd><uCom>UN</uCom><qCom>1</qCom><vUnCom>1</vUnCom><vProd>1</vProd></prod></det>';
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()).replace("<total>", `${extra}<total>`), { productId: null });
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      expect(detail.operations).toHaveLength(1);
      expect(detail.document.hasPendingIssues).toBe(true);
      expect(detail.document.status).toBe("PENDING");
      expect(() => ctx.repo.confirmFiscalDocument(detail.document.id)).toThrow(/pendencias/);
      expect(ctx.repo.findEligibleOperations({ organizationId: villaId, clientPartnerId: ctx.partnerId, periodStart: "2026-07-01", periodEnd: "2026-07-31" })).toHaveLength(0);
    } finally { ctx.db.close(); }
  });

  it("requires a contract and freezes its value in the charge", async () => {
    const ctx = await setup();
    try {
      await ctx.repo.updateBusinessPartner(ctx.partnerId, { ...ctx.repo.getBusinessPartner(ctx.partnerId), requiresContract: true });
      const result = await importAuditXml(ctx, nfeXml(makeAccessKey()));
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      expect(() => ctx.repo.confirmFiscalDocument(detail.document.id)).toThrow(/contrato/);
      ctx.repo.updateFiscalDocument(detail.document.id, { ...detail.document, contractNumber: "MCU-103265" });
      ctx.repo.confirmFiscalDocument(detail.document.id);
      const charge = ctx.repo.createClientChargeDraft({ organizationId: villaId, ownLegalEntityId, clientPartnerId: ctx.partnerId, billingProfileId: null, periodicity: "MONTHLY", periodStart: "2026-07-01", periodEnd: "2026-07-31", dueDate: "2026-08-05", notes: null, internalNotes: null, operationIds: detail.operations.map((item) => item.id) });
      expect(charge.operations[0].contractNumberSnapshot).toBe("MCU-103265");
      expect(() => ctx.repo.updateOperationManualRate(detail.operations[0].id, 900, "Alteracao posterior")).toThrow(/cobranca/);
    } finally { ctx.db.close(); }
  });

  it("reads a labeled item contract and uses the states rather than an incorrect batch scope", async () => {
    const ctx = await setup();
    try {
      const xml = nfeXml(makeAccessKey()).replace("Lote teste", "Contrato: MCU-103265");
      expect((parseXmlContent(xml).extractedData?.items as Array<{ additionalInfo: string }>)[0].additionalInfo).toBe("Contrato: MCU-103265");
      const result = await importAuditXml(ctx, xml, { operationScope: "INTERNAL" });
      const detail = ctx.repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      expect(detail.document.contractNumber).toBe("MCU-103265");
      expect(detail.operations[0].operationScope).toBe("EXTERNAL");
    } finally { ctx.db.close(); }
  });
});

describe("warehouse coffee movements", () => {
  it("recognizes deposits and returns without creating commercial operations, and reverses a canceled return", async () => {
    const ctx = await setup();
    try {
      const depositKey = makeAccessKey(9101);
      const depositXml = nfeXml(depositKey)
        .replace("<natOp>Venda de cafe</natOp>", "<natOp>Remessa para deposito fechado</natOp>")
        .replace("<CFOP>5102</CFOP>", "<CFOP>5905</CFOP>");
      const deposited = await importAuditXml(ctx, depositXml);
      expect(deposited.files[0].status).toBe("IMPORTED");
      expect(deposited.files[0].fiscalDocumentId).toBeNull();
      expect(deposited.job.createdOperations).toBe(0);
      expect(ctx.repo.listFiscalDocuments({ organizationId: villaId })).toHaveLength(0);
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({ totalKg: "630", totalSacks: "10.5", warehouseCount: 1, activeMovementCount: 1 });

      const returnKey = makeAccessKey(9102);
      const returnXml = nfeXml(returnKey)
        .replace(`<CNPJ>${ownCnpj}</CNPJ>`, "<CNPJ>__WAREHOUSE__</CNPJ>")
        .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${ownCnpj}</CNPJ>`)
        .replace("<CNPJ>__WAREHOUSE__</CNPJ>", `<CNPJ>${partnerCnpj}</CNPJ>`)
        .replace("<xNome>Villa Coffee MG</xNome>", "<xNome>__WAREHOUSE_NAME__</xNome>")
        .replace("<xNome>Cliente XML Ltda</xNome>", "<xNome>Villa Coffee MG</xNome>")
        .replace("<xNome>__WAREHOUSE_NAME__</xNome>", "<xNome>Cliente XML Ltda</xNome>")
        .replace("<natOp>Venda de cafe</natOp>", "<natOp>Retorno de mercadoria depositada</natOp>")
        .replace("<CFOP>5102</CFOP>", "<CFOP>5906</CFOP>")
        .replaceAll("10.5", "2");
      const returned = await importAuditXml(ctx, returnXml);
      expect(returned.files[0].status).toBe("IMPORTED");
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({ totalKg: "510", totalSacks: "8.5", activeMovementCount: 2 });

      await importAuditXml(ctx, cancelXml(returnKey));
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({ totalKg: "630", totalSacks: "10.5", activeMovementCount: 1 });
      expect(ctx.repo.listWarehouseMovements({ organizationId: villaId, status: "CANCELED" })).toHaveLength(1);
    } finally { ctx.db.close(); }
  });

  it("holds a symbolic movement for review when the original note reference cannot be identified", async () => {
    const ctx = await setup();
    try {
      await importAuditXml(ctx, nfeXml(makeAccessKey(9103)).replace("<CFOP>5102</CFOP>", "<CFOP>5934</CFOP>"));
      const summary = ctx.repo.getWarehouseSummary({ organizationId: villaId });
      expect(summary.pendingReviewCount).toBe(1);
      expect(summary.activeMovementCount).toBe(0);
      const pending = ctx.repo.listWarehouseMovements({ organizationId: villaId, status: "PENDING_REVIEW" })[0];
      expect(pending?.notes).toMatch(/Referencia/);
      const reviewed = ctx.repo.reviewWarehouseMovement(pending!.id, "1208", "Conferido com o DANFE.");
      expect(reviewed).toMatchObject({ status: "ACTIVE", referencedDocumentNumber: "1208", notes: "Conferido com o DANFE." });
      const afterReview = ctx.repo.getWarehouseSummary({ organizationId: villaId });
      expect(afterReview.pendingReviewCount).toBe(0);
      expect(afterReview.activeMovementCount).toBe(1);
    } finally { ctx.db.close(); }
  });

  it("recognizes a symbolic return whose remittance reference uses thousand separators", async () => {
    const ctx = await setup();
    try {
      const returnKey = makeAccessKey(9105);
      const returnXml = nfeXml(returnKey)
        .replace(`<CNPJ>${ownCnpj}</CNPJ>`, "<CNPJ>__WAREHOUSE__</CNPJ>")
        .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${ownCnpj}</CNPJ>`)
        .replace("<CNPJ>__WAREHOUSE__</CNPJ>", `<CNPJ>${partnerCnpj}</CNPJ>`)
        .replace("<xNome>Villa Coffee MG</xNome>", "<xNome>__WAREHOUSE_NAME__</xNome>")
        .replace("<xNome>Cliente XML Ltda</xNome>", "<xNome>Villa Coffee MG</xNome>")
        .replace("<xNome>__WAREHOUSE_NAME__</xNome>", "<xNome>Santa Fe Armazens Gerais</xNome>")
        .replace("<natOp>Venda de cafe</natOp>", "<natOp>Retorno de mercadoria depositada em armazem geral</natOp>")
        .replace("<CFOP>5102</CFOP>", "<CFOP>5907</CFOP>")
        .replace("<infCpl>Informacao complementar</infCpl>", "<infCpl>REF. NF-e REMESSA 1.344 (PARTE)</infCpl>")
        .replaceAll("10.5", "500");

      const result = await importAuditXml(ctx, returnXml);
      expect(result.files[0].status).toBe("IMPORTED");
      expect(ctx.repo.listWarehouseMovements({ organizationId: villaId })[0]).toMatchObject({
        accessKey: returnKey,
        warehouseName: "Santa Fe Armazens Gerais",
        movementType: "RETURN",
        movementKind: "SYMBOLIC",
        quantityKg: "30000",
        referencedDocumentNumber: "1344",
        status: "ACTIVE"
      });
    } finally { ctx.db.close(); }
  });

  it("records auditable manual adjustments without changing the original warehouse note", async () => {
    const ctx = await setup();
    try {
      const depositKey = makeAccessKey(9104);
      await importAuditXml(ctx, nfeXml(depositKey).replace("<CFOP>5102</CFOP>", "<CFOP>5905</CFOP>"));
      const base = {
        organizationId: villaId, ownLegalEntityId, warehouseName: "Cliente XML Ltda", warehouseCnpj: null,
        productDescription: "CAFE ARABICA", unit: "SACK" as const, issueDate: "2026-07-17", reason: "Conferencia fisica do armazem"
      };
      const setBalance = ctx.repo.createWarehouseAdjustment({ ...base, adjustmentMode: "SET_BALANCE", quantity: "8" }, null);
      expect(setBalance).toMatchObject({ origin: "MANUAL", movementType: "RETURN", quantityKg: "150", warehouseCnpj: partnerCnpj, notes: base.reason });
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({ totalSacks: "8" });

      ctx.repo.createWarehouseAdjustment({ ...base, adjustmentMode: "ADD", quantity: "2" }, null);
      ctx.repo.createWarehouseAdjustment({ ...base, adjustmentMode: "REMOVE", quantity: "1" }, null);
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({ totalKg: "540", totalSacks: "9" });
      expect(ctx.repo.listWarehouseMovements({ organizationId: villaId }).filter((row) => row.origin === "MANUAL")).toHaveLength(3);
      expect(ctx.repo.listWarehouseMovements({ organizationId: villaId }).find((row) => row.accessKey === depositKey)).toMatchObject({ origin: "XML", quantityKg: "630" });
    } finally { ctx.db.close(); }
  });

  it("links a generic return to a manual warehouse balance by CNPJ instead of name", async () => {
    const ctx = await setup();
    try {
      ctx.repo.createWarehouseAdjustment({
        organizationId: villaId,
        ownLegalEntityId,
        warehouseName: "SANTA FE",
        warehouseCnpj: partnerCnpj,
        productDescription: "ARABICA",
        adjustmentMode: "SET_BALANCE",
        unit: "SACK",
        quantity: "500",
        issueDate: "2026-10-29",
        reason: "Saldo inicial informado pelo armazem"
      }, null);

      const returnKey = makeAccessKey(9106);
      const returnXml = nfeXml(returnKey)
        .replace(`<CNPJ>${ownCnpj}</CNPJ>`, "<CNPJ>__WAREHOUSE__</CNPJ>")
        .replace(`<CNPJ>${partnerCnpj}</CNPJ>`, `<CNPJ>${ownCnpj}</CNPJ>`)
        .replace("<CNPJ>__WAREHOUSE__</CNPJ>", `<CNPJ>${partnerCnpj}</CNPJ>`)
        .replace("<xNome>Villa Coffee MG</xNome>", "<xNome>__WAREHOUSE_NAME__</xNome>")
        .replace("<xNome>Cliente XML Ltda</xNome>", "<xNome>Villa Coffee MG</xNome>")
        .replace("<xNome>__WAREHOUSE_NAME__</xNome>", "<xNome>SANTA FE ARMAZENS GERAIS EIRELI</xNome>")
        .replace("<xProd>CAFE ARABICA</xProd>", "<xProd>CAFE BENEFICIADO CRU EM GRAO</xProd>")
        .replace("<natOp>Venda de cafe</natOp>", "<natOp>Retorno de mercadoria depositada em armazem geral</natOp>")
        .replace("<CFOP>5102</CFOP>", "<CFOP>5906</CFOP>")
        .replaceAll("10.5", "500");

      const result = await importAuditXml(ctx, returnXml);
      expect(result.files[0].status).toBe("IMPORTED");
      const movements = ctx.repo.listWarehouseMovements({ organizationId: villaId });
      expect(movements.find((row) => row.accessKey === returnKey)).toMatchObject({
        warehouseCnpj: partnerCnpj,
        warehouseName: "SANTA FE",
        productDescription: "ARABICA",
        movementType: "RETURN"
      });
      expect(ctx.repo.getWarehouseSummary({ organizationId: villaId })).toMatchObject({
        totalKg: "0",
        totalSacks: "0",
        warehouseCount: 0,
        balances: []
      });
    } finally { ctx.db.close(); }
  });
});

function makeAccessKey(sequence = 9001): string {
  const number = String(sequence).padStart(9, "0");
  const control = String(sequence).padStart(8, "0");
  const body = `3126071122233300018155001${number}1${control}`;
  let weight = 2;
  let sum = 0;
  for (let index = body.length - 1; index >= 0; index -= 1) {
    sum += Number(body[index]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const mod = sum % 11;
  const digit = mod === 0 || mod === 1 ? 0 : 11 - mod;
  return `${body}${digit}`;
}

function nfeXml(key: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe>
    <infNFe Id="NFe${key}" versao="4.00">
      <ide><cUF>31</cUF><natOp>Venda de cafe</natOp><mod>55</mod><serie>1</serie><nNF>9001</nNF><dhEmi>2026-07-16T10:00:00-03:00</dhEmi><tpNF>1</tpNF><cMunFG>3170701</cMunFG><tpEmis>1</tpEmis><tpAmb>1</tpAmb><finNFe>1</finNFe></ide>
      <emit><CNPJ>${ownCnpj}</CNPJ><xNome>Villa Coffee MG</xNome><IE>123</IE><enderEmit><xLgr>Rua A</xLgr><nro>1</nro><xBairro>Centro</xBairro><cMun>3170701</cMun><xMun>Varginha</xMun><UF>MG</UF><CEP>37000000</CEP><fone>3533333333</fone></enderEmit></emit>
      <dest><CNPJ>${partnerCnpj}</CNPJ><xNome>Cliente XML Ltda</xNome><IE>456</IE><email>cliente@example.com</email><enderDest><xLgr>Rua B</xLgr><nro>2</nro><xBairro>Centro</xBairro><cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>SP</UF><CEP>01000000</CEP><fone>1133333333</fone></enderDest></dest>
      <det nItem="1"><prod><cProd>CAF-001</cProd><cEAN>SEM GTIN</cEAN><xProd>CAFE ARABICA</xProd><NCM>09011110</NCM><CFOP>5102</CFOP><uCom>SC</uCom><qCom>10.5</qCom><vUnCom>1234.567</vUnCom><vProd>12962.95</vProd><uTrib>SC</uTrib><qTrib>10.5</qTrib><vUnTrib>1234.567</vUnTrib></prod><infAdProd>Lote teste</infAdProd></det>
      <total><ICMSTot><vProd>12962.95</vProd><vNF>12962.95</vNF><vDesc>0.00</vDesc><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vOutro>0.00</vOutro><vTotTrib>0.00</vTotTrib></ICMSTot></total>
      <transp><transporta><CNPJ>12345678000195</CNPJ><xNome>Transportadora</xNome></transporta><veicTransp><placa>ABC1234</placa><UF>MG</UF></veicTransp><vol><qVol>10</qVol><esp>Sacas</esp><pesoB>630.000</pesoB><pesoL>600.000</pesoL></vol></transp>
      <infAdic><infCpl>Informacao complementar</infCpl><infAdFisco>Info fisco</infAdFisco></infAdic>
    </infNFe>
  </NFe>
  <protNFe><infProt><chNFe>${key}</chNFe><dhRecbto>2026-07-16T10:05:00-03:00</dhRecbto><nProt>131260000000001</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>
</nfeProc>`;
}

function nfeXmlWithDescription(key: string, nNF: string, description: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe>
    <infNFe Id="NFe${key}" versao="4.00">
      <ide><cUF>31</cUF><natOp>Venda de cafe</natOp><mod>55</mod><serie>1</serie><nNF>${nNF}</nNF><dhEmi>2026-07-16T10:00:00-03:00</dhEmi><tpNF>1</tpNF><cMunFG>3170701</cMunFG><tpEmis>1</tpEmis><tpAmb>1</tpAmb><finNFe>1</finNFe></ide>
      <emit><CNPJ>${ownCnpj}</CNPJ><xNome>Villa Coffee MG</xNome><IE>123</IE><enderEmit><xLgr>Rua A</xLgr><nro>1</nro><xBairro>Centro</xBairro><cMun>3170701</cMun><xMun>Varginha</xMun><UF>MG</UF><CEP>37000000</CEP><fone>3533333333</fone></enderEmit></emit>
      <dest><CNPJ>${partnerCnpj}</CNPJ><xNome>Cliente XML Ltda</xNome><IE>456</IE><email>cliente@example.com</email><enderDest><xLgr>Rua B</xLgr><nro>2</nro><xBairro>Centro</xBairro><cMun>3550308</cMun><xMun>Sao Paulo</xMun><UF>SP</UF><CEP>01000000</CEP><fone>1133333333</fone></enderDest></dest>
      <det nItem="1"><prod><cProd>15</cProd><cEAN>SEM GTIN</cEAN><xProd>${description}</xProd><NCM>09011110</NCM><CFOP>5102</CFOP><uCom>SCS</uCom><qCom>500</qCom><vUnCom>1000</vUnCom><vProd>500000.00</vProd><uTrib>SCS</uTrib><qTrib>500</qTrib><vUnTrib>1000</vUnTrib></prod></det>
      <total><ICMSTot><vProd>500000.00</vProd><vNF>500000.00</vNF><vDesc>0.00</vDesc><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vOutro>0.00</vOutro><vTotTrib>0.00</vTotTrib></ICMSTot></total>
      <transp><transporta><CNPJ>12345678000195</CNPJ><xNome>Transportadora</xNome></transporta><veicTransp><placa>ABC1234</placa><UF>MG</UF></veicTransp><vol><qVol>500</qVol><esp>Sacas</esp><pesoB>30250.000</pesoB><pesoL>30000.000</pesoL></vol></transp>
      <infAdic><infCpl>Informacao complementar</infCpl></infAdic>
    </infNFe>
  </NFe>
  <protNFe><infProt><chNFe>${key}</chNFe><dhRecbto>2026-07-16T10:05:00-03:00</dhRecbto><nProt>131260000000001</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>
</nfeProc>`;
}

// Nota de estorno emitida pela propria empresa, referenciando a nota que nao pode mais ser cancelada.
function reversalXml(key: string, referencedKey: string): string {
  return nfeXml(key)
    .replace("<natOp>Venda de cafe</natOp>", "<natOp>999 - ESTORNO DE NF-E NAO CANCELADA NO PRAZO LEGAL</natOp>")
    .replace("<nNF>9001</nNF>", "<nNF>9002</nNF>")
    .replace("<tpNF>1</tpNF>", "<tpNF>0</tpNF>")
    .replace("<finNFe>1</finNFe>", `<finNFe>3</finNFe><NFref><refNFe>${referencedKey}</refNFe></NFref>`)
    .replace("<CFOP>5102</CFOP>", "<CFOP>1102</CFOP>")
    .replace("<infCpl>Informacao complementar</infCpl>", "<infCpl>NOTA FISCAL DE ESTORNO REFERENTE A NF 9001.</infCpl>")
    .replace("<nProt>131260000000001</nProt>", "<nProt>131260000000099</nProt>");
}

function cancelXml(key: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<procEventoNFe versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <evento><infEvento Id="ID110111${key}01"><tpEvento>110111</tpEvento><chNFe>${key}</chNFe><nSeqEvento>1</nSeqEvento><dhEvento>2026-07-17T08:00:00-03:00</dhEvento><detEvento><xJust>Erro de emissao</xJust></detEvento></infEvento></evento>
  <retEvento><infEvento><chNFe>${key}</chNFe><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><cStat>135</cStat><xMotivo>Evento registrado</xMotivo><nProt>131260000000002</nProt></infEvento></retEvento>
</procEventoNFe>`;
}

function vulpeCancelResponseXml(key: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<retEnvEvento versao="1.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <idLote>1026011149</idLote><tpAmb>1</tpAmb><cStat>128</cStat><xMotivo>Lote de Evento Processado</xMotivo>
  <retEvento versao="1.00"><infEvento><tpAmb>1</tpAmb><cOrgao>32</cOrgao><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo><chNFe>${key}</chNFe><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><dhRegEvento>2026-10-02T14:26:20-03:00</dhRegEvento><nProt>232260021782433</nProt></infEvento></retEvento>
</retEnvEvento>`;
}

function realWorldHighPrecisionNfeXml(): string {
  // Trimmed real, SEFAZ-authorized NF-e (signature/certificate block removed, not needed by the parser).
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe Id="NFe31260744963370000523550010000006621163793580" versao="4.00"><ide><cUF>31</cUF><cNF>16379358</cNF><natOp>VENDA DE MERCADORIA ADQUIRIDA OU RECEBIDA DE TERCE</natOp><mod>55</mod><serie>1</serie><nNF>662</nNF><dhEmi>2026-07-17T18:14:05-03:00</dhEmi><dhSaiEnt>2026-07-17T18:24:05-03:00</dhSaiEnt><tpNF>1</tpNF><idDest>1</idDest><cMunFG>3143203</cMunFG><tpImp>1</tpImp><tpEmis>1</tpEmis><cDV>0</cDV><tpAmb>1</tpAmb><finNFe>1</finNFe><indFinal>0</indFinal><indPres>0</indPres><procEmi>0</procEmi><verProc>4.00</verProc></ide><emit><CNPJ>44963370000523</CNPJ><xNome>VILLA COFFEE COMERCIO E EXP. LTDA</xNome><enderEmit><xLgr>AVENIDA VITAL PAULINO DA COSTA</xLgr><nro>466</nro><xBairro>CENTRO</xBairro><cMun>3143203</cMun><xMun>MONTE SANTO DE MINAS</xMun><UF>MG</UF><CEP>37968000</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderEmit><IE>0053761240090</IE><CRT>3</CRT></emit><dest><CNPJ>12454636000192</CNPJ><xNome>S B DE OLIVEIRA COMERCIO DE CAFE LTDA</xNome><enderDest><xLgr>AVENIDA AILTON ALVES DOS SANTOS</xLgr><nro>601</nro><xBairro>POUSO ALEGRE</xBairro><cMun>3139409</cMun><xMun>MANHUACU</xMun><UF>MG</UF><CEP>36904082</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderDest><indIEDest>1</indIEDest><IE>0024322560040</IE></dest><det nItem="1"><prod><cProd>1</cProd><cEAN>1000000000016</cEAN><xProd>CAFE EM GRAOS CRU ARABICA</xProd><NCM>09011110</NCM><CEST>1709601</CEST><CFOP>5102</CFOP><uCom>SC</uCom><qCom>350.0000</qCom><vUnCom>1997.0000000000</vUnCom><vProd>698950.00</vProd><cEANTrib>1000000000016</cEANTrib><uTrib>SC</uTrib><qTrib>350.0000</qTrib><vUnTrib>1997.0000000000</vUnTrib><indTot>1</indTot></prod><imposto><ICMS><ICMS51><orig>0</orig><CST>51</CST><modBC>3</modBC></ICMS51></ICMS></imposto><vItem>698950.00</vItem></det><total><ICMSTot><vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet><vProd>698950.00</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>0.00</vDesc><vII>0.00</vII><vIPI>0.00</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro><vNF>698950.00</vNF></ICMSTot></total><transp><modFrete>0</modFrete><transporta><CPF>08578492714</CPF><xNome>AGNALDO SANTOS DA SILVA</xNome><xMun>IBATIBA</xMun><UF>ES</UF></transporta><vol><qVol>350</qVol><esp>GRANEL</esp><marca>CAFE</marca><pesoL>21000.000</pesoL><pesoB>21000.000</pesoB></vol></transp><pag><detPag><tPag>01</tPag><vPag>698950.00</vPag></detPag></pag><infAdic><infCpl>ICMS DIFERIDO</infCpl></infAdic></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>1</tpAmb><verAplic>W-3.4.14</verAplic><chNFe>31260744963370000523550010000006621163793580</chNFe><dhRecbto>2026-07-17T18:15:36-03:00</dhRecbto><nProt>131267734373529</nProt><digVal>Aiv0HwQX7JFDXuMxcZtf6M4DoRk=</digVal><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;
}

function packagingXml(key: string): string {
  return nfeXml(key)
    .replace("<natOp>Venda de cafe</natOp>", "<natOp>REMESSA DE VASILHAME OU SACARIA</natOp>")
    .replace(
      "<xProd>CAFE ARABICA</xProd><NCM>09011110</NCM><CFOP>5102</CFOP><uCom>SC</uCom><qCom>10.5</qCom><vUnCom>1234.567</vUnCom><vProd>12962.95</vProd><uTrib>SC</uTrib><qTrib>10.5</qTrib><vUnTrib>1234.567</vUnTrib>",
      "<xProd>BIG BAG</xProd><NCM>63053200</NCM><CFOP>5920</CFOP><uCom>UN</uCom><qCom>260.0000</qCom><vUnCom>30</vUnCom><vProd>7800.00</vProd><uTrib>UN</uTrib><qTrib>260.0000</qTrib><vUnTrib>30</vUnTrib>"
    );
}

describe("remessa de sacaria (big bag vazio)", () => {
  it("nao soma sacas e cobra o valor por unidade informado na nota", async () => {
    const ctx = await setup();
    try {
      const xml = packagingXml(makeAccessKey());
      expect(xml).toContain("<CFOP>5920</CFOP>");
      const result = await importAuditXml(ctx, xml);
      const id = result.files[0].fiscalDocumentId as string;
      const imported = ctx.repo.getFiscalDocument(id);
      expect(imported.items[0].sacksQuantity).toBe("0");
      expect(imported.operations).toHaveLength(1);
      expect(imported.operations[0]).toMatchObject({ quantitySacks: "0", serviceAmountCents: 0 });
      expect(imported.document.hasPendingIssues).toBe(true);
      expect(imported.document.pendingNotes).toContain("valor a cobrar por unidade");
      const period = { organizationId: villaId, clientPartnerId: ctx.partnerId, periodStart: "2026-07-01", periodEnd: "2026-07-31" };
      expect(ctx.repo.findEligibleOperations(period)).toHaveLength(0);

      ctx.repo.updateOperationManualRate(imported.operations[0].id, 3000, "Valor por unidade da remessa de sacaria");
      const priced = ctx.repo.getFiscalDocument(id);
      expect(priced.operations[0]).toMatchObject({ quantitySacks: "0", appliedRateValueCents: 3000, serviceAmountCents: 780000 });
      expect(priced.document.hasPendingIssues).toBe(false);
      expect(priced.document.status).toBe("CONFIRMED");
      // A consulta da cobranca recalcula tarifas: a sacaria precisa continuar intacta.
      const eligible = ctx.repo.findEligibleOperations(period);
      expect(eligible.map((operation) => [operation.id, operation.serviceAmountCents, operation.quantitySacks])).toEqual([[priced.operations[0].id, 780000, "0"]]);
      expect(() => ctx.repo.addFiscalDocumentReturn({ fiscalDocumentId: id, returnDate: "2026-07-20", inputUnit: "SACKS", inputQuantity: "1", reason: "Teste" })).toThrow(/sacaria/);

      const other = await ctx.repo.createBusinessPartner({ organizationId: villaId, displayName: "Outro cliente", roles: ["CLIENT"], isActive: true, notes: null });
      await ctx.repo.createServiceRateRule({ organizationId: villaId, businessPartnerId: other.id, ownLegalEntityId: null, productId: null, operationScope: "ALL", rateType: "PER_SACK", rateValueCents: 700, effectiveFrom: "2026-01-01", effectiveTo: null, priority: 10, notes: null, isActive: true });
      const reassigned = ctx.repo.updateFiscalDocument(id, { ...priced.document, responsiblePartnerId: other.id, operationType: "SALE" });
      expect(reassigned.operations[0]).toMatchObject({ responsiblePartnerId: other.id, quantitySacks: "0", serviceAmountCents: 780000 });
    } finally { ctx.db.close(); }
  });

  it("corrige uma remessa importada antes da regra, quando o big bag virava 1.000 kg", async () => {
    const ctx = await setup();
    try {
      const result = await importAuditXml(ctx, packagingXml(makeAccessKey()));
      const id = result.files[0].fiscalDocumentId as string;
      const operationId = ctx.repo.getFiscalDocument(id).operations[0].id;
      ctx.db.prepare("UPDATE operations SET quantity_sacks_decimal = '4333.333333', service_amount_cents = 2166667, applied_rate_value_cents = 500, rate_was_manually_overridden = 0, manual_rate_value_cents = NULL, manual_override_reason = NULL WHERE id = ?").run(operationId);
      ctx.db.prepare("UPDATE fiscal_document_items SET sacks_quantity_decimal = '4333.333333' WHERE fiscal_document_id = ?").run(id);
      ctx.db.prepare("UPDATE fiscal_documents SET has_pending_issues = 0, pending_notes = NULL, status = 'CONFIRMED' WHERE id = ?").run(id);

      ctx.repo.updateOperationManualRate(operationId, 2500, "Valor por unidade da remessa de sacaria");
      const fixed = ctx.repo.getFiscalDocument(id);
      expect(fixed.items[0].sacksQuantity).toBe("0");
      expect(fixed.operations[0]).toMatchObject({ quantitySacks: "0", appliedRateValueCents: 2500, serviceAmountCents: 650000 });
      expect(fixed.operations[0].manualOverrideReason).toBe("Remessa de sacaria: 260 un x R$ 25,00");
    } finally { ctx.db.close(); }
  });
});

describe("empresa da nota nao cadastrada", () => {
  it("ao importar, cadastra a empresa do destinatario com os dados do XML, sem vincular a cliente", async () => {
    const { repo, db, partnerId, productId, dir } = await setup();
    try {
      const key = makeAccessKey(9101);
      const filePath = join(dir, "nfe-empresa-nova.xml");
      writeFileSync(filePath, nfeXml(key), "utf8");
      const inspection = inspectXmlFile(filePath, "11111111-1111-4111-8111-111111111121");
      const job = repo.createXmlImportDraft({ organizationId: villaId, sourceType: "FILE", selectedFolder: null, includeSubfolders: false, settings: { ownLegalEntityId, clientPartnerId: partnerId, operationScope: "EXTERNAL", productId, createOperations: true } });
      const file = repo.addXmlImportFile({ importJobId: job.id, originalFileName: inspection.originalFileName, fileHash: inspection.fileHash, fileSize: inspection.fileSize, xmlType: inspection.xmlType, accessKey: inspection.accessKey, status: inspection.status, errorCode: null, errorMessage: null, warningCodes: inspection.warnings, extractedData: inspection.extractedData, resolutionData: null });
      repo.setXmlImportFileStoredPath(file.id, filePath);
      const result = await repo.executeXmlImportJob(job.id);
      expect(result.files[0].errorMessage).toBeNull();
      const detail = repo.getFiscalDocument(result.files[0].fiscalDocumentId as string);
      expect(detail.document.partnerLegalEntityId).not.toBeNull();
      const company = (repo as unknown as { getPartnerLegalEntity(id: string): Record<string, unknown> }).getPartnerLegalEntity(detail.document.partnerLegalEntityId as string);
      expect(company).toMatchObject({ cnpj: partnerCnpj, legalName: "Cliente XML Ltda", stateRegistration: "456", city: "Sao Paulo", state: "SP", postalCode: "01000000", addressLine: "Rua B", addressNumber: "2" });
      expect(company.businessPartnerId).toBeNull();
      expect(repo.listPartnerLegalEntities(partnerId).map((entity) => entity.cnpj)).not.toContain(partnerCnpj);
    } finally { db.close(); }
  });

  it("notas antigas sem empresa: a passada cadastra/vincula pelo XML gravado e o dryRun so' conta", async () => {
    const { repo, db, partnerId } = await setup();
    try {
      const doc = repo.createFiscalDocument({ organizationId: villaId, ownLegalEntityId, responsiblePartnerId: partnerId, partnerLegalEntityId: null, accessKey: null, documentNumber: "3129", series: "1", issueDate: "2026-09-28", totalAmountCents: 100000, hasPendingIssues: false, pendingNotes: null, notes: null });
      db.prepare("UPDATE fiscal_documents SET direction = 'OUTBOUND', fiscal_snapshot_json = ? WHERE id = ?").run(JSON.stringify({
        issuer: { legalName: "Villa Coffee MG", cnpjCpf: ownCnpj, state: "MG" },
        recipient: { legalName: "BARREIRAS CAFE LTDA", tradeName: null, cnpjCpf: "12775208000161", stateRegistration: "99", city: "Barreiras", state: "BA", cep: "47800000" }
      }), doc.document.id);
      const preview = repo.linkMissingXmlCompanies({ dryRun: true });
      expect(preview).toMatchObject({ documents: 1, created: 1, linkedExisting: 0 });
      expect(repo.getFiscalDocument(doc.document.id).document.partnerLegalEntityId).toBeNull();

      const applied = repo.linkMissingXmlCompanies({ dryRun: false });
      expect(applied).toMatchObject({ documents: 1, created: 1, createdCompanies: ["BARREIRAS CAFE LTDA"] });
      const linkedId = repo.getFiscalDocument(doc.document.id).document.partnerLegalEntityId as string;
      expect((repo as unknown as { getPartnerLegalEntity(id: string): Record<string, unknown> }).getPartnerLegalEntity(linkedId)).toMatchObject({ cnpj: "12775208000161", businessPartnerId: null, state: "BA", postalCode: "47800000" });
      expect(repo.linkMissingXmlCompanies({ dryRun: false }).documents).toBe(0);
    } finally { db.close(); }
  });
});

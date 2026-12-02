import Database from "better-sqlite3";
import { expect, it } from "vitest";
import { AppRepository } from "../electron/main/services/appRepository";

it("mostra vencimentos financeiros em modo de leitura sem alterar os registros", () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE client_charges (id TEXT, organization_id TEXT, status TEXT, due_date TEXT, open_amount_cents INTEGER, created_at TEXT, updated_at TEXT);
      CREATE TABLE accounts_payable (id TEXT, organization_id TEXT, status TEXT, due_date TEXT, open_amount_cents INTEGER, created_at TEXT, updated_at TEXT);
      INSERT INTO client_charges VALUES ('charge', 'org', 'ISSUED', '2000-01-01', 1000, 'original', 'original');
      INSERT INTO accounts_payable VALUES ('payable', 'org', 'OPEN', '2000-01-01', 1500, 'original', 'original');
    `);
    // Isola as consultas de listagem em SQLite, sem o restante do esquema do aplicativo.
    const repository: AppRepository = Object.assign(Object.create(AppRepository.prototype), { db, assertOrganizationWritable: () => undefined });
    expect(repository.listClientCharges({ organizationId: "org", readOnly: true })[0]?.status).toBe("OVERDUE");
    expect(repository.listAccountsPayable({ organizationId: "org", readOnly: true })[0]?.status).toBe("OVERDUE");
    expect(db.prepare("SELECT status, updated_at FROM client_charges").get()).toEqual({ status: "ISSUED", updated_at: "original" });
    expect(db.prepare("SELECT status, updated_at FROM accounts_payable").get()).toEqual({ status: "OPEN", updated_at: "original" });

    repository.listClientCharges({ organizationId: "org" });
    repository.listAccountsPayable({ organizationId: "org" });
    expect(db.prepare("SELECT status FROM client_charges").get()).toEqual({ status: "OVERDUE" });
    expect(db.prepare("SELECT status FROM accounts_payable").get()).toEqual({ status: "OVERDUE" });
  } finally {
    db.close();
  }
});

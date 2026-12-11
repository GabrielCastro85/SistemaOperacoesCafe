import { describe, expect, it } from "vitest";
import { alignSequences, diffModels } from "../server/src/financeSheet/diff";
import type { SheetGrid } from "../server/src/financeSheet/googleClient";
import { eventDays } from "../server/src/financeSheet/eventDates";
import { clientMovements } from "../src/renderer/pages/financeSheet/summaryImage";
import { parseFinanceSheet, serialToIsoDate, textToIsoDate, toCents } from "../server/src/financeSheet/parser";

// Dados sinteticos: a mesma estrutura da planilha do financeiro, sem dados reais.
type Cell = string | number | null;
type RowSpec = { A?: Cell; B?: Cell; E?: Cell; F?: Cell; G?: Cell; H?: Cell; formulaG?: string };

function grid(gid: number, title: string, rows: RowSpec[], hidden = false): SheetGrid {
  const header: Cell[] = ["DATA", "SACAS", "PEDIDO", "", "HISTÓRICO", "CRÉDITO", "DÉBITO", "SALDO"];
  const values: unknown[][] = [[title], header, []];
  const formulas: unknown[][] = [[title], header, []];
  for (const row of rows) {
    const line = [row.A ?? "", row.B ?? "", "", "", row.E ?? "", row.F ?? "", row.G ?? "", row.H ?? ""];
    values.push(line);
    formulas.push(row.formulaG ? line.map((value, index) => (index === 6 ? row.formulaG : value)) : line);
  }
  return { gid, title, hidden, rowCount: values.length, values, formulas };
}

function ledger(gid: number, title: string, entries: Array<{ credit?: number; debit?: number; text: string }>): SheetGrid {
  let balance = 0;
  return grid(gid, title, entries.map((entry, index) => {
    balance += (entry.credit ?? 0) - (entry.debit ?? 0);
    return { A: 46000 + index, E: entry.text, F: entry.credit ?? "", G: entry.debit ?? "", H: Math.round(balance * 100) / 100 };
  }));
}

function workbook(options: { alfaExtra?: Array<{ credit?: number; debit?: number; text: string }>; betaExtra?: Array<{ credit?: number; debit?: number; text: string }>; bankA?: number; withPending?: boolean; withDae?: boolean } = {}): SheetGrid[] {
  const alfa = ledger(10, "ALFA", [
    { credit: 1000, text: "NF 123" },
    { debit: 300, text: "FORNECEDOR X" },
    { debit: 100, text: "PLANILHA" },
    ...(options.alfaExtra ?? [])
  ]);
  const beta = ledger(11, "BETA", [{ credit: 500, text: "NF 77" }, ...(options.betaExtra ?? [])]);
  const gama = ledger(12, "GAMA", [{ credit: 50, text: "NF 9" }]);
  const summaryRows: RowSpec[] = [
    { E: "SALDO BANCO A", F: options.bankA ?? 2000 },
    { E: "SALDO BETA", F: 300, G: 500, formulaG: "='BETA'!H100" },
    { E: "ALFA COMERCIO", G: 600, formulaG: "=ALFA!$H$200" },
    ...(options.withDae === false ? [] : [{ E: "DAE ICMS", F: 40 }]),
    ...(options.withPending === false ? [] : [{ E: "CLIENTE Z (FULANO)", G: 250 }]),
    { E: "lembrar de ligar", H: 940 },
  ];
  const summary = grid(1, "PLANILHA", summaryRows);
  const ignored = { gid: 2, title: "rascunho", hidden: false, rowCount: 2, values: [["qualquer"], ["coisa"]], formulas: [["qualquer"], ["coisa"]] };
  return [summary, alfa, beta, gama, ignored];
}

describe("planilha financeiro: interpretacao", () => {
  it("converte valores e datas do Sheets", () => {
    expect(toCents(1234.565)).toBe(123457);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(serialToIsoDate(46000)).toBe("2025-12-09");
    expect(serialToIsoDate("46000")).toBeNull();
    expect(serialToIsoDate(12)).toBeNull();
  });

  it("monta saldos por cliente, bancos, valores a identificar e a sobra da empresa", () => {
    const model = parseFinanceSheet(workbook());
    const byTitle = Object.fromEntries(model.accounts.map((account) => [account.title, account]));
    expect(byTitle.ALFA.balanceCents).toBe(60000);
    expect(byTitle.ALFA.balanceMatchesSheet).toBe(true);
    expect(byTitle.ALFA.displayName).toBe("ALFA COMERCIO");
    expect(byTitle.ALFA.entries.map((entry) => entry.category)).toEqual(["RECEIPT", "PAYMENT", "COMPANY_CHARGE"]);
    expect(byTitle.ALFA.entries[0].date).toBe("2025-12-09");
    expect(byTitle.BETA.balanceCents).toBe(50000);
    expect(model.bankLines.map((line) => [line.label, line.amountCents])).toEqual([["SALDO BANCO A", 200000], ["SALDO BETA", 30000]]);
    expect(model.pendingReceipts).toEqual([expect.objectContaining({ label: "CLIENTE Z (FULANO)", amountCents: 25000, clientHint: "FULANO" })]);
    expect(model.daeLines.map((line) => line.amountCents)).toEqual([4000]);
    expect(model.notes.map((line) => line.label)).toEqual(["lembrar de ligar"]);
    expect(model.totals).toMatchObject({
      bankCents: 230000,
      clientsNetCents: 115000,
      pendingCents: 25000,
      daeCents: 4000,
      companyCents: 90000,
      computedResultCents: 94000,
      reportedResultCents: 94000
    });
    expect(model.sheets.find((sheet) => sheet.title === "rascunho")?.type).toBe("IGNORED");
    expect(model.sheets.find((sheet) => sheet.title === "PLANILHA")?.type).toBe("SUMMARY_MAIN");
  });

  it("avisa sobre aba fora do resumo e referencia perto do limite, sem bloquear", () => {
    const model = parseFinanceSheet(workbook());
    const codes = model.issues.map((issue) => issue.code);
    expect(codes).toContain("ACCOUNT_NOT_IN_SUMMARY");
    expect(codes).toContain("REF_LOW_MARGIN");
    expect(model.issues.some((issue) => issue.severity === "BLOCK")).toBe(false);
  });

  it("bloqueia quando nao ha resumo nem clientes, para nao publicar saldos zerados", () => {
    const onlyClients = parseFinanceSheet(workbook().filter((sheet) => sheet.title !== "PLANILHA"));
    expect(onlyClients.issues.some((issue) => issue.code === "NO_SUMMARY" && issue.severity === "BLOCK")).toBe(true);
    const empty = parseFinanceSheet([]);
    expect(empty.issues.filter((issue) => issue.severity === "BLOCK").map((issue) => issue.code).sort()).toEqual(["NO_ACCOUNTS", "NO_SUMMARY"]);
  });
});

describe("planilha financeiro: mudancas entre leituras", () => {
  it("alinha insercoes no meio sem marcar o resto como mudado", () => {
    const steps = alignSequences(["a", "b", "c"], ["a", "x", "b", "c"]);
    expect(steps.filter((step) => step.type === "hunk")).toEqual([{ type: "hunk", removed: [], added: [1] }]);
  });

  it("a primeira leitura e' a base: nenhum movimento", () => {
    const model = parseFinanceSheet(workbook());
    expect(diffModels(null, model, "2026-12-08T12:00:00.000Z")).toEqual([]);
    expect(model.accounts.every((account) => account.entries.every((entry) => entry.firstSeenAt === null))).toBe(true);
  });

  it("detecta pagamento, valor identificado, saldo do banco e DAE acertada", () => {
    const before = parseFinanceSheet(workbook());
    diffModels(null, before, "2026-12-08T12:00:00.000Z");
    const after = parseFinanceSheet(workbook({
      alfaExtra: [{ debit: 200, text: "FORNECEDOR Y" }],
      betaExtra: [{ credit: 250, text: "CLIENTE Z" }],
      bankA: 2100,
      withPending: false,
      withDae: false
    }));
    const observedAt = "2026-12-08T13:00:00.000Z";
    const events = diffModels(before, after, observedAt);
    const kinds = events.map((event) => `${event.kind}:${event.category}`).sort();
    expect(kinds).toEqual([
      "BANK_BALANCE:BANK",
      "DAE_REMOVED:DAE",
      "ENTRY_ADDED:PAYMENT",
      "ENTRY_ADDED:RECEIPT_ALLOCATED",
      "PENDING_REMOVED:PENDING_ALLOCATED"
    ]);
    const payment = events.find((event) => event.category === "PAYMENT");
    expect(payment).toMatchObject({ accountKey: "10", amountCents: 20000, description: "FORNECEDOR Y" });
    expect(events.find((event) => event.kind === "BANK_BALANCE")).toMatchObject({ amountCents: 210000, previousAmountCents: 200000 });
    const alfa = after.accounts.find((account) => account.title === "ALFA");
    expect(alfa?.entries.map((entry) => entry.firstSeenAt)).toEqual([null, null, null, observedAt]);
  });

  it("lancamento apagado e alterado aparecem como correcao", () => {
    const before = parseFinanceSheet(workbook());
    diffModels(null, before, "2026-12-08T12:00:00.000Z");
    const changed = workbook();
    const alfa = changed.find((sheet) => sheet.title === "ALFA")!;
    alfa.values[4][6] = 350;
    alfa.formulas[4][6] = 350;
    const events = diffModels(before, parseFinanceSheet(changed), "2026-12-08T13:00:00.000Z");
    expect(events).toEqual([expect.objectContaining({ kind: "ENTRY_CHANGED", amountCents: 35000, previousAmountCents: 30000 })]);
  });
});

describe("planilha financeiro: data digitada no lancamento", () => {
  it("entende data digitada como texto e infere o ano", () => {
    expect(textToIsoDate("08/12", "2026-12-08")).toBe("2026-12-08");
    expect(textToIsoDate("8/12/26", "2026-12-08")).toBe("2026-12-08");
    expect(textToIsoDate("30/12/2025", "2026-12-08")).toBe("2025-12-30");
    expect(textToIsoDate("20/01", "2026-12-08")).toBe("2026-01-20");
    expect(textToIsoDate("31/12", "2027-01-05")).toBe("2026-12-31");
    expect(textToIsoDate("31/02", "2026-12-08")).toBeNull();
    expect(textToIsoDate("NF 123", "2026-12-08")).toBeNull();
  });

  function withNewRows(rows: Array<{ A: Cell; G: number; E: string }>): SheetGrid[] {
    const book = workbook();
    const alfa = book.find((sheet) => sheet.title === "ALFA")!;
    for (const row of rows) {
      const line = [row.A ?? "", "", "", "", row.E, "", row.G, ""];
      alfa.values.push(line);
      alfa.formulas.push([...line]);
    }
    return book;
  }

  it("lancamento novo vai para o dia digitado; sem data, para o dia em que foi percebido", () => {
    const today = "2026-12-08";
    const before = parseFinanceSheet(workbook(), { today });
    diffModels(null, before, "2026-12-08T12:00:00.000Z");
    const observedAt = "2026-12-08T17:10:00.000Z";
    const after = parseFinanceSheet(withNewRows([
      { A: "07/12", G: 70, E: "PAGTO ONTEM" },
      { A: null, G: 80, E: "PAGTO SEM DATA" },
      { A: "02/03/2019", G: 90, E: "DATA ERRADA" }
    ]), { today });
    const events = diffModels(before, after, observedAt);
    expect(events.map((event) => event.details?.entryDate)).toEqual(["2026-12-07", null, "2019-03-02"]);
    const rows = events.map((event) => ({ ...event, observedAt, accountKey: event.accountKey ?? null, amountCents: event.amountCents ?? null, description: event.description ?? null, details: event.details ?? null }));
    expect(eventDays(rows, after).map(({ day, usesEntryDate, undated }) => ({ day, usesEntryDate, undated }))).toEqual([
      { day: "2026-12-07", usesEntryDate: true, undated: false },
      { day: "2026-12-08", usesEntryDate: false, undated: true },
      { day: "2026-12-08", usesEntryDate: false, undated: false }
    ]);
  });

  it("data digitada depois do valor passa a valer na leitura seguinte", () => {
    const today = "2026-12-08";
    const before = parseFinanceSheet(workbook(), { today });
    diffModels(null, before, "2026-12-08T12:00:00.000Z");
    const observedAt = "2026-12-08T17:10:00.000Z";
    const withoutDate = parseFinanceSheet(withNewRows([{ A: null, G: 80, E: "PAGTO" }]), { today });
    const [event] = diffModels(before, withoutDate, observedAt);
    const later = parseFinanceSheet(withNewRows([{ A: "05/12", G: 80, E: "PAGTO" }]), { today });
    expect(diffModels(withoutDate, later, "2026-12-08T17:15:00.000Z")).toEqual([]);
    const row = { ...event, observedAt, accountKey: event.accountKey ?? null, amountCents: event.amountCents ?? null, description: event.description ?? null, details: event.details ?? null };
    expect(eventDays([row], later)[0]).toMatchObject({ day: "2026-12-05", usesEntryDate: true, undated: false });
  });
});

describe("planilha financeiro: movimento por cliente na imagem", () => {
  it("soma entradas e pagamentos por cliente e desconta o que foi apagado ou alterado", () => {
    const ev = (kind: string, category: string, accountKey: string, amountCents: number, previousAmountCents: number | null = null) =>
      ({ kind, category, accountKey, accountName: accountKey, amountCents, previousAmountCents });
    const closing = { bankCents: 0, pendingCents: 0, accounts: { M: { name: "MARCELO", cents: 200000 }, P: { name: "PEDRO", cents: -5000 } } };
    const result = clientMovements([
      ev("ENTRY_ADDED", "RECEIPT", "M", 50000000),
      ev("ENTRY_ADDED", "PAYMENT", "M", 30000000),
      ev("ENTRY_ADDED", "PAYMENT", "M", 19800000),
      ev("ENTRY_ADDED", "PAYMENT", "M", 622400),
      ev("ENTRY_REMOVED", "PAYMENT", "M", 622400),
      ev("ENTRY_ADDED", "RECEIPT_ALLOCATED", "P", 18252500),
      ev("ENTRY_ADDED", "PAYMENT", "P", 8700000),
      ev("ENTRY_CHANGED", "PAYMENT", "P", 9000000, 8700000),
      ev("ENTRY_ADDED", "COMPANY_CHARGE", "P", 5165),
      ev("BANK_BALANCE", "BANK", "", 1)
    ], closing);
    expect(result).toEqual([
      { key: "M", name: "MARCELO", inCents: 50000000, inCount: 1, paidCents: 49800000, paidCount: 2, balanceCents: 200000 },
      { key: "P", name: "PEDRO", inCents: 18252500, inCount: 1, paidCents: 9000000, paidCount: 1, balanceCents: -5000 }
    ]);
  });
});

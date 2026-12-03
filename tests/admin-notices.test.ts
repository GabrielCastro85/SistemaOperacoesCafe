import { describe, expect, it } from "vitest";
import {
  brazilDate, buildAdminNotices, completeNotice, dailyGrowthBytes, JANUARY_REMINDER_ID, recordSample, snoozeNotice,
  type NoticeDismissals, type StorageSample
} from "../server/engine/adminNotices";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const none: NoticeDismissals = { snoozedUntil: {}, completed: {} };

describe("avisos do administrador (armazenamento)", () => {
  it("lembrete de janeiro so aparece a partir de 15/01/2027 e some com Ja fiz", () => {
    const base = { volume: { usedBytes: 800 * MB, totalBytes: 5 * GB }, dailyGrowth: 36 * MB, database: { bytes: 1.2 * GB, largestTables: [] }, dismissals: none };
    expect(buildAdminNotices({ ...base, today: "2027-01-14" }).map((notice) => notice.id)).toEqual([]);
    const reminder = buildAdminNotices({ ...base, today: "2027-01-15" });
    expect(reminder.map((notice) => notice.id)).toEqual([JANUARY_REMINDER_ID]);
    expect(reminder[0].message).toContain("800 MB de 5 GB");
    const done = completeNotice(none, JANUARY_REMINDER_ID, "2027-01-20");
    expect(buildAdminNotices({ ...base, today: "2027-01-25", dismissals: done })).toEqual([]);
  });

  it("Lembrar depois esconde ate o dia combinado", () => {
    const base = { volume: null, dailyGrowth: null, database: null };
    const snoozed = snoozeNotice(none, JANUARY_REMINDER_ID, "2027-01-15", 3);
    expect(buildAdminNotices({ ...base, today: "2027-01-17", dismissals: snoozed })).toEqual([]);
    expect(buildAdminNotices({ ...base, today: "2027-01-18", dismissals: snoozed }).map((notice) => notice.id)).toEqual([JANUARY_REMINDER_ID]);
  });

  it("disco: alerta em 70%, critico em 85% ou quando faltam poucos dias, com o lugar da mudanca", () => {
    const at = (usedGb: number, dailyGrowth: number | null) => buildAdminNotices({
      today: "2026-12-10", volume: { usedBytes: usedGb * GB, totalBytes: 5 * GB }, dailyGrowth, database: null, dismissals: none
    });
    expect(at(1, 36 * MB)).toEqual([]); // 20%, ~113 dias: sem aviso
    expect(at(3.6, null).map((notice) => [notice.id, notice.tone])).toEqual([["disco-servidor-alerta", "warning"]]);
    expect(at(4.3, null).map((notice) => [notice.id, notice.tone])).toEqual([["disco-servidor-critico", "critical"]]);
    // Abaixo de 70%, mas crescendo rapido: 2 GB livres a 60 MB/dia = 34 dias.
    const fast = at(3, 60 * MB);
    expect(fast.map((notice) => notice.id)).toEqual(["disco-servidor-alerta"]);
    expect(fast[0].message).toContain("cerca de 34 dia(s)");
    expect(fast[0].where[0]).toContain("Railway");
    // 0,5 GB livres a 60 MB/dia = 8 dias: critico.
    expect(at(4.5, 60 * MB)[0].tone).toBe("critical");
  });

  it("banco central: so avisa acima de 5 GB", () => {
    const at = (bytes: number) => buildAdminNotices({ today: "2026-12-10", volume: null, dailyGrowth: null, database: { bytes, largestTables: [{ name: "central_change_log", bytes: 4 * GB }] }, dismissals: none });
    expect(at(1.2 * GB)).toEqual([]);
    const big = at(5.5 * GB);
    expect(big.map((notice) => notice.id)).toEqual(["banco-central-grande"]);
    expect(big[0].message).toContain("central_change_log (4 GB)");
  });

  it("medidas diarias: uma por dia, 90 dias, e crescimento medio dos ultimos 14 dias", () => {
    let samples: StorageSample[] = [];
    samples = recordSample(samples, "2026-08-01", 1 * MB); // velha, sai depois
    samples = recordSample(samples, "2026-12-01", 700 * MB);
    samples = recordSample(samples, "2026-12-03", 760 * MB);
    samples = recordSample(samples, "2026-12-03", 789 * MB); // mesma data: vale a ultima
    expect(samples.map((sample) => sample.date)).toEqual(["2026-12-01", "2026-12-03"]);
    expect(dailyGrowthBytes(samples, "2026-12-03")).toBeNull(); // menos de 3 dias
    samples = recordSample(samples, "2026-12-11", 1089 * MB);
    expect(Math.round(dailyGrowthBytes(samples, "2026-12-11")! / MB)).toBe(39); // (1089-700)/10
  });

  it("data de Brasilia vira o dia as 3h UTC", () => {
    expect(brazilDate(new Date("2027-01-15T02:59:00Z"))).toBe("2027-01-14");
    expect(brazilDate(new Date("2027-01-15T03:00:00Z"))).toBe("2027-01-15");
  });
});

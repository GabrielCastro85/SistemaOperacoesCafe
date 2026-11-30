import { describe, expect, it } from "vitest";
import { chargePeriodFileLabel } from "../electron/main/services/chargePeriodFileLabel";

describe("nome do arquivo da cobranca pelo periodo", () => {
  it("mes inteiro vira o nome do mes", () => {
    expect(chargePeriodFileLabel("2026-11-01", "2026-11-30")).toBe("Novembro 2026");
    expect(chargePeriodFileLabel("2026-03-01", "2026-03-31")).toBe("Março 2026");
    expect(chargePeriodFileLabel("2028-02-01", "2028-02-29")).toBe("Fevereiro 2028");
  });

  it("periodo que nao e o mes inteiro continua com as datas", () => {
    expect(chargePeriodFileLabel("2026-11-21", "2026-11-27")).toBe("21-11-2026 a 27-11-2026");
    expect(chargePeriodFileLabel("2026-11-01", "2026-11-27")).toBe("01-11-2026 a 27-11-2026");
    expect(chargePeriodFileLabel("2026-10-01", "2026-11-30")).toBe("01-10-2026 a 30-11-2026");
    expect(chargePeriodFileLabel("2026-02-01", "2026-02-27")).toBe("01-02-2026 a 27-02-2026");
  });
});

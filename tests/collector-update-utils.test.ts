import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const requireFromTest = createRequire(import.meta.url);
const { compareVersions, newestCollectorExecutableName, powershellLiteral, sha256File, updateErrorForHeartbeat, updateRetryDelayMs } = requireFromTest("../collector/update-utils.cjs") as {
  newestCollectorExecutableName: (fileNames: string[]) => string | null;
  compareVersions: (left: string, right: string) => number;
  updateErrorForHeartbeat: (lastError: string | null, failures: number) => string | null;
  updateRetryDelayMs: (failures: number, normalIntervalMs: number) => number;
  powershellLiteral: (value: string) => string;
  sha256File: (path: string) => Promise<string>;
};

describe("atualizacao do coletor", () => {
  it("compara versoes numericas sem confundir 1.1.10 com 1.1.9", () => {
    expect(compareVersions("1.1.10", "1.1.9")).toBe(1);
    expect(compareVersions("v2.0.0", "2.0.0")).toBe(0);
    expect(compareVersions("1.2.0", "1.10.0")).toBe(-1);
  });

  it("protege caminhos usados no script PowerShell", () => {
    expect(powershellLiteral("C:\\Pasta do João\\coletor.exe")).toBe("'C:\\Pasta do João\\coletor.exe'");
    expect(powershellLiteral("C:\\D'agua\\coletor.exe")).toBe("'C:\\D''agua\\coletor.exe'");
  });

  it("calcula o hash do arquivo baixado", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "collector-update-")), "hash.txt");
    writeFileSync(path, "coletor-graobase", "utf8");
    expect(await sha256File(path)).toBe(createHash("sha256").update("coletor-graobase").digest("hex"));
  });

  it("so procura atualizacao quando recebe o comando remoto e preserva a versao anterior como retorno", () => {
    const source = readFileSync(join(process.cwd(), "collector", "main.cjs"), "utf8");
    expect(source.match(/await checkForUpdate\(config\)/g)).toHaveLength(1);
    expect(source).toContain('if (command.command === "UPDATE_NOW")');
    expect(source).toContain("retornando ao coletor anterior");
    expect(source).toContain("Start-Process -FilePath $oldExecutable");
  });

  it("falha isolada na checagem tenta de novo em minutos e so vira erro apos 3 falhas seguidas", () => {
    const hour = 3600_000;
    expect(updateRetryDelayMs(1, hour)).toBe(5 * 60_000);
    expect(updateRetryDelayMs(2, hour)).toBe(10 * 60_000);
    expect(updateRetryDelayMs(30, hour)).toBe(hour);
    expect(updateErrorForHeartbeat("fetch failed", 1)).toBeNull();
    expect(updateErrorForHeartbeat("fetch failed", 2)).toBeNull();
    expect(updateErrorForHeartbeat("fetch failed", 3)).toBe("Falha na atualizacao automatica: fetch failed");
    expect(updateErrorForHeartbeat(null, 5)).toBeNull();
  });
  it("vigilancia reabre a versao mais alta da pasta, ignorando downloads incompletos", () => {
    expect(newestCollectorExecutableName([
      "ColetorGraoBase-1.1.9-portable.exe",
      "ColetorGraoBase-1.1.77-portable.exe",
      "ColetorGraoBase-1.1.75-portable.exe",
      "ColetorGraoBase-1.1.78-portable.exe.download",
      "coletor.log"
    ])).toBe("ColetorGraoBase-1.1.77-portable.exe");
    expect(newestCollectorExecutableName(["ColetorGraoBase-1.1.10-portable.exe", "ColetorGraoBase-1.1.9-portable.exe"])).toBe("ColetorGraoBase-1.1.10-portable.exe");
    expect(newestCollectorExecutableName(["coletor-config.json"])).toBeNull();
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initializeDatabase } from "../electron/main/database/database";
import { AuthService } from "../electron/main/services/security";
import { ensureAppDirectories, resolveAppDirectories } from "../electron/main/services/paths";
import { canManageDiscountLetters } from "../server/engine/discountLetterAccess";

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

describe("permissão das Cartas de Deságio no motor do site", () => {
  it("roda a consulta no SQLite do app e libera só quem gerencia confirmações", async () => {
    const userData = mkdtempSync(join(tmpdir(), "discount-access-"));
    const directories = resolveAppDirectories(userData);
    ensureAppDirectories(directories);
    const db = initializeDatabase(directories);
    cleanups.push(() => { db.close(); rmSync(userData, { recursive: true, force: true }); });
    const auth = new AuthService(db);
    await auth.bootstrapAdministrator({ displayName: "Admin", username: "admin", password: "Senha@12345" });
    const adminId = auth.getCurrentSession()!.user.id;
    const plain = await auth.createUser({ displayName: "Ana", username: "ana", password: "temporaria123" });
    expect(canManageDiscountLetters(db, adminId, "org-a", "entity-a")).toBe(true);
    expect(canManageDiscountLetters(db, plain.id, "org-a", "entity-a")).toBe(false);
  });
});

import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

// Acesso somente leitura ao Google Sheets/Drive com uma conta de servico.
// Os escopos pedidos sao de leitura: mesmo com um erro no codigo, o Google
// recusa qualquer escrita. A chave nunca sai do servidor nem vai para o log.

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly";
const REQUEST_TIMEOUT_MS = 30_000;

interface ServiceAccountKey { client_email: string; private_key: string; token_uri: string }

export interface SheetTab { gid: number; title: string; rowCount: number; hidden: boolean }
export interface SheetGrid extends SheetTab { values: unknown[][]; formulas: unknown[][] }
export interface DriveFileInfo { modifiedTime: string; version: string; canEdit: boolean }

export class GoogleReadError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

export function loadServiceAccountKey(options: { base64?: string; file?: string }): ServiceAccountKey | null {
  let raw: string | null = null;
  if (options.base64) raw = Buffer.from(options.base64, "base64").toString("utf8");
  else if (options.file) raw = readFileSync(options.file, "utf8");
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Partial<ServiceAccountKey>;
  if (!parsed.client_email || !parsed.private_key || !parsed.token_uri) throw new Error("Credencial do Google incompleta.");
  return { client_email: parsed.client_email, private_key: parsed.private_key, token_uri: parsed.token_uri };
}

const b64 = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");

export class GoogleSheetsReader {
  private readonly tokens = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly key: ServiceAccountKey, private readonly fetchImpl: typeof fetch = fetch) {}

  get serviceAccountEmail(): string { return this.key.client_email; }

  private async token(scope: string): Promise<string> {
    const cached = this.tokens.get(scope);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: this.key.client_email, scope, aud: this.key.token_uri, iat: now, exp: now + 3600 })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(this.key.private_key).toString("base64url");
    const response = await this.fetchImpl(this.key.token_uri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const body = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string };
    if (!response.ok || !body.access_token) throw new GoogleReadError(`Google recusou a credencial (${body.error ?? response.status}).`, response.status);
    this.tokens.set(scope, { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 });
    return body.access_token;
  }

  private async get<T>(url: string, scope: string): Promise<T> {
    const response = await this.fetchImpl(url, {
      headers: { authorization: `Bearer ${await this.token(scope)}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    const body = await response.json().catch(() => ({})) as T & { error?: { message?: string } };
    if (!response.ok) {
      const message = body.error?.message?.split(".")[0] ?? `HTTP ${response.status}`;
      throw new GoogleReadError(`Google: ${message}.`, response.status);
    }
    return body;
  }

  async fileInfo(spreadsheetId: string): Promise<DriveFileInfo> {
    const body = await this.get<{ modifiedTime: string; version: string; capabilities?: { canEdit?: boolean } }>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=modifiedTime,version,capabilities(canEdit)`,
      DRIVE_SCOPE
    );
    return { modifiedTime: body.modifiedTime, version: String(body.version), canEdit: Boolean(body.capabilities?.canEdit) };
  }

  async readAll(spreadsheetId: string): Promise<SheetGrid[]> {
    const id = encodeURIComponent(spreadsheetId);
    const meta = await this.get<{ sheets?: Array<{ properties: { sheetId: number; title: string; hidden?: boolean; gridProperties?: { rowCount?: number } } }> }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties(sheetId,title,hidden,gridProperties(rowCount))`,
      SHEETS_SCOPE
    );
    const tabs: SheetTab[] = (meta.sheets ?? []).map(({ properties }) => ({
      gid: properties.sheetId,
      title: properties.title,
      rowCount: properties.gridProperties?.rowCount ?? 0,
      hidden: Boolean(properties.hidden)
    }));
    if (!tabs.length) throw new GoogleReadError("A planilha veio sem abas.");
    const range = (tab: SheetTab) => `'${tab.title.replace(/'/g, "''")}'!A1:L${Math.max(tab.rowCount, 1)}`;
    const batch = async (render: "UNFORMATTED_VALUE" | "FORMULA") => {
      const query = tabs.map((tab) => `ranges=${encodeURIComponent(range(tab))}`).join("&");
      const body = await this.get<{ valueRanges?: Array<{ values?: unknown[][] }> }>(
        `https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${query}&valueRenderOption=${render}&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS`,
        SHEETS_SCOPE
      );
      if (body.valueRanges?.length !== tabs.length) throw new GoogleReadError("O Google devolveu a planilha incompleta.");
      return body.valueRanges.map((item) => item.values ?? []);
    };
    const [values, formulas] = await Promise.all([batch("UNFORMATTED_VALUE"), batch("FORMULA")]);
    return tabs.map((tab, index) => ({ ...tab, values: values[index], formulas: formulas[index] }));
  }
}

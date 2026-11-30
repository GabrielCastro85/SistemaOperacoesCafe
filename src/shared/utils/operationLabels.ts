import type { OperationScope } from "../types/domain.js";

export const OPERATION_SCOPE_LABELS: Record<OperationScope, string> = {
  INTERNAL: "Interno",
  EXTERNAL: "Externo",
  ALL: "Todas"
};

export const OPERATION_SCOPE_OPTIONS: Array<[OperationScope, string]> = [
  ["INTERNAL", "Interno"],
  ["EXTERNAL", "Externo"]
];

export const SERVICE_RATE_SCOPE_OPTIONS: Array<[OperationScope, string]> = [
  ["INTERNAL", "Interno"],
  ["EXTERNAL", "Externo"],
  ["ALL", "Todas"]
];

export function formatOperationScope(scope: OperationScope | null | undefined): string {
  return scope ? OPERATION_SCOPE_LABELS[scope] ?? scope : "-";
}

// Motivo gravado quando o Gabriel marca "Ignorar" numa nota que ficou da
// cobranca anterior (valor manual R$ 0,00). Nota com esse motivo nao entra em
// cobranca nenhuma (nem no PDF).
export const IGNORED_IN_CHARGE_REASON = "Não cobrar (ignorada na cobrança)";

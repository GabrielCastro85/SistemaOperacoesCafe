export type AppRouteId =
  | "dashboard"
  | "assistant"
  | "periodComparison"
  | "invoices"
  | "warehouseStock"
  | "companyNotes"
  | "nfeConsult"
  | "productAliases"
  | "partners"
  | "products"
  | "rates"
  | "purchaseRates"
  | "purchaseSettlements"
  | "charges"
  | "transferReconciliations"
  | "invoiceReceipts"
  | "ledger"
  | "confirmations"
  | "discountLetters"
  | "financeSheet"
  | "finance"
  | "payables"
  | "reports"
  | "users"
  | "roles"
  | "audit"
  | "backups"
  | "integrity"
  | "retention"
  | "settings";

export const routeTitleById: Record<AppRouteId, string> = {
  dashboard: "Resumo",
  assistant: "Assistente",
  invoices: "Notas e operações",
  warehouseStock: "Cafés armazenados",
  companyNotes: "Notas por fornecedor",
  nfeConsult: "Consulta de NF-e",
  productAliases: "Aliases de produto",
  partners: "Cadastros comerciais",
  products: "Produtos",
  rates: "Regras por saca",
  purchaseRates: "Regras de entrada",
  purchaseSettlements: "Acertos de entrada",
  charges: "Cobranças",
  transferReconciliations: "Conferência de repasses",
  invoiceReceipts: "Recibos de pagamento",
  periodComparison: "Comparativo de períodos",
  ledger: "Conta-corrente",
  confirmations: "Fechamentos",
  discountLetters: "Cartas de Deságio",
  financeSheet: "Planilha Financeiro",
  finance: "Financeiro",
  payables: "Contas a pagar",
  reports: "Relatórios",
  users: "Usuarios",
  roles: "Roles",
  audit: "Auditoria",
  backups: "Backups",
  integrity: "Integridade",
  retention: "Retencao",
  settings: "Configurações"
};

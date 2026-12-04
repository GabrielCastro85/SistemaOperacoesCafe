import type { AppRouteId } from "./routes";

export interface NavigationItem {
  id: AppRouteId;
  label: string;
  legacyMenu: string;
  path: string;
  icon: string;
}

export interface NavigationGroup {
  title: string;
  items: NavigationItem[];
}

export const navigationGroups: NavigationGroup[] = [
  { title: "Visão geral", items: [
    { id: "dashboard", label: "Resumo", legacyMenu: "Dashboard", path: "/dashboard", icon: "⌂" },
    { id: "periodComparison", label: "Comparativo", legacyMenu: "Comparativo", path: "/comparison", icon: "⇄" },
    { id: "assistant", label: "Assistente", legacyMenu: "Assistente", path: "/assistant", icon: "✦" }
  ] },
  {
    title: "Operações",
    items: [
      { id: "invoices", label: "Notas e operações", legacyMenu: "Notas e operacoes", path: "/operations", icon: "▦" },
      { id: "companyNotes", label: "Notas por fornecedor", legacyMenu: "Notas por fornecedor", path: "/company-notes", icon: "▤" },
      { id: "warehouseStock", label: "Cafés armazenados", legacyMenu: "Cafes armazenados", path: "/warehouse-stock", icon: "▣" },
      { id: "productAliases", label: "Reconhecimento de produtos", legacyMenu: "Aliases de produto", path: "/imports/xml/product-aliases", icon: "≈" }
    ]
  },
  {
    title: "Comercial",
    items: [
      { id: "partners", label: "Clientes e empresas", legacyMenu: "Clientes", path: "/partners", icon: "◉" },
      { id: "products", label: "Produtos", legacyMenu: "Produtos", path: "/products", icon: "□" },
      { id: "rates", label: "Regras por saca", legacyMenu: "Regras por saca", path: "/billing/rates", icon: "◇" },
      { id: "confirmations", label: "Fechamentos", legacyMenu: "Confirmacoes", path: "/confirmations", icon: "✓" },
      { id: "discountLetters", label: "Cartas de Deságio", legacyMenu: "Cartas de Deságio", path: "/discount-letters", icon: "▤" }
    ]
  },
  {
    title: "Recebimentos",
    items: [
      { id: "charges", label: "Cobranças", legacyMenu: "Cobrancas", path: "/charges", icon: "$" },
      { id: "transferReconciliations", label: "Conferência de repasses", legacyMenu: "Conferencia de repasses", path: "/transfer-reconciliations", icon: "≋" },
      { id: "invoiceReceipts", label: "Recibos de pagamento", legacyMenu: "Recibos de pagamento", path: "/invoice-receipts", icon: "✎" },
      { id: "ledger", label: "Conta-corrente", legacyMenu: "Conta-corrente", path: "/client-ledger", icon: "↔" }
    ]
  },
  {
    title: "Pagamentos",
    items: [
      { id: "purchaseSettlements", label: "Acertos de entrada", legacyMenu: "Acertos de entrada", path: "/finance/purchase-settlements", icon: "$" },
      { id: "purchaseRates", label: "Regras de entrada", legacyMenu: "Regras de entrada", path: "/finance/purchase-rates", icon: "%" }
    ]
  },
  {
    title: "Financeiro",
    items: [
      { id: "payables", label: "Contas a pagar", legacyMenu: "Contas a pagar", path: "/finance/payables", icon: "$" },
      { id: "finance", label: "Visão financeira", legacyMenu: "Financeiro", path: "/finance", icon: "▣" },
      { id: "reports", label: "Relatórios", legacyMenu: "Relatorios", path: "/finance/reports", icon: "▤" }
    ]
  },
  {
    title: "Administração",
    items: [
      { id: "users", label: "Usuários", legacyMenu: "Usuarios", path: "/settings/users", icon: "◐" },
      { id: "roles", label: "Perfis de acesso", legacyMenu: "Roles", path: "/settings/roles", icon: "◎" },
      { id: "audit", label: "Auditoria", legacyMenu: "Auditoria", path: "/audit", icon: "▧" },
      { id: "backups", label: "Backups", legacyMenu: "Backups", path: "/settings/backups", icon: "▣" },
      { id: "integrity", label: "Integridade", legacyMenu: "Integridade", path: "/settings/integrity", icon: "◈" },
      { id: "settings", label: "Configurações", legacyMenu: "Configuracoes", path: "/settings", icon: "⚙" }
    ]
  }
];

// Telas que só fazem sentido no programa de computador (arquivos e banco locais).
// No site elas ficam fora do menu, da busca de telas e da página de Configurações.
const DESKTOP_ONLY_PATHS = ["/settings/backups", "/settings/restore", "/settings/integrity", "/settings/retention", "/settings/directories"];

export function isDesktopOnlyPath(path: string): boolean {
  return DESKTOP_ONLY_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function routeIdFromLegacyMenu(menu: string): AppRouteId {
  return navigationGroups.flatMap((group) => group.items).find((item) => item.legacyMenu === menu)?.id ?? "dashboard";
}

export function pathFromLegacyMenu(menu: string): string {
  return navigationGroups.flatMap((group) => group.items).find((item) => item.legacyMenu === menu)?.path ?? "/dashboard";
}

export function legacyMenuFromPath(path: string): string {
  const normalized = path.replace(/^#/, "").split("?")[0] || "/dashboard";
  if (normalized.startsWith("/operations")) return "Notas e operacoes";
  if (normalized.startsWith("/warehouse-stock")) return "Cafes armazenados";
  if (normalized.startsWith("/company-notes")) return "Notas por fornecedor";
  if (normalized.startsWith("/assistant")) return "Assistente";
  if (normalized.startsWith("/products")) return "Produtos";
  if (normalized.startsWith("/billing/rates")) return "Regras por saca";
  if (normalized.startsWith("/imports/spreadsheets")) return "Notas e operacoes";
  if (normalized.startsWith("/imports/xml/product-aliases")) return "Aliases de produto";
  if (normalized.startsWith("/imports/xml")) return "Notas e operacoes";
  if (normalized.startsWith("/confirmations")) return "Confirmacoes";
  if (normalized.startsWith("/charges")) return "Cobrancas";
  if (normalized.startsWith("/transfer-reconciliations")) return "Conferencia de repasses";
  if (normalized.startsWith("/invoice-receipts")) return "Recibos de pagamento";
  if (normalized.startsWith("/client-ledger")) return "Conta-corrente";
  if (normalized.startsWith("/finance/purchase-settlements")) return "Acertos de entrada";
  if (normalized.startsWith("/finance/purchase-rates")) return "Regras de entrada";
  if (normalized.startsWith("/finance/reports")) return "Relatorios";
  if (normalized.startsWith("/finance/payables") || normalized.startsWith("/finance/payments")) return "Contas a pagar";
  if (normalized.startsWith("/finance")) return "Financeiro";
  if (normalized.startsWith("/settings/users")) return "Usuarios";
  if (normalized.startsWith("/settings/roles")) return "Roles";
  if (normalized.startsWith("/settings/backups")) return "Backups";
  if (normalized.startsWith("/settings/restore")) return "Backups";
  if (normalized.startsWith("/settings/integrity")) return "Integridade";
  if (normalized.startsWith("/settings/retention")) return "Integridade";
  if (normalized.startsWith("/audit")) return "Auditoria";
  if (normalized.startsWith("/settings")) return "Configuracoes";
  return navigationGroups.flatMap((group) => group.items).find((item) => item.path === normalized)?.legacyMenu ?? "Dashboard";
}

import type { AppRouteId } from "./routes";

export interface NavigationItem {
  id: AppRouteId;
  label: string;
  legacyMenu: string;
  path: string;
  icon: string;
  /** Explicacao curta mostrada ao passar o mouse. */
  hint: string;
}

export interface NavigationGroup {
  title: string;
  /** Cor do grupo no menu lateral (icones e marcador do titulo). */
  tone: "sage" | "sky" | "amber" | "mint" | "coral" | "teal" | "stone";
  items: NavigationItem[];
}

export const navigationGroups: NavigationGroup[] = [
  { title: "Visão geral", tone: "sage", items: [
    { id: "dashboard", label: "Resumo", legacyMenu: "Dashboard", path: "/dashboard", hint: "Números do período: sacas, cobranças e recebimentos", icon: "⌂" },
    { id: "periodComparison", label: "Comparativo", legacyMenu: "Comparativo", path: "/comparison", hint: "Compara sacas e valores entre dois períodos", icon: "⇄" },
    { id: "assistant", label: "Assistente", legacyMenu: "Assistente", path: "/assistant", hint: "Respostas rápidas sobre fechamento e sacas", icon: "✦" }
  ] },
  {
    title: "Operações", tone: "sky",
    items: [
      { id: "invoices", label: "Notas e operações", legacyMenu: "Notas e operacoes", path: "/operations", hint: "Lançar, importar XML e conferir as notas", icon: "▦" },
      { id: "companyNotes", label: "Notas por fornecedor", legacyMenu: "Notas por fornecedor", path: "/company-notes", hint: "Notas de um fornecedor ou empresa no período", icon: "▤" },
      { id: "nfeConsult", label: "Consulta de NF-e", legacyMenu: "Consulta de NF-e", path: "/nfe-consult", hint: "Acha qualquer nota e baixa XML, PDF, fechamentos e comprovantes", icon: "⌕" },
      { id: "warehouseStock", label: "Cafés armazenados", legacyMenu: "Cafes armazenados", path: "/warehouse-stock", hint: "Saldo de café guardado nos armazéns", icon: "▣" },
      { id: "productAliases", label: "Reconhecimento de produtos", legacyMenu: "Aliases de produto", path: "/imports/xml/product-aliases", hint: "Ensina o sistema a reconhecer os produtos do XML", icon: "≈" }
    ]
  },
  {
    title: "Comercial", tone: "amber",
    items: [
      { id: "partners", label: "Clientes e empresas", legacyMenu: "Clientes", path: "/partners", hint: "Cadastro de clientes, fornecedores e CNPJs", icon: "◉" },
      { id: "products", label: "Produtos", legacyMenu: "Produtos", path: "/products", hint: "Tipos de café e produtos", icon: "□" },
      { id: "rates", label: "Regras por saca", legacyMenu: "Regras por saca", path: "/billing/rates", hint: "Preço por saca cobrado de cada cliente", icon: "◇" },
      { id: "confirmations", label: "Fechamentos", legacyMenu: "Confirmacoes", path: "/confirmations", hint: "Confirmações de negócio e assinatura", icon: "✓" },
      { id: "discountLetters", label: "Cartas de Deságio", legacyMenu: "Cartas de Deságio", path: "/discount-letters", hint: "Cartas de deságio das notas", icon: "▤" }
    ]
  },
  {
    title: "Recebimentos", tone: "mint",
    items: [
      { id: "charges", label: "Cobranças", legacyMenu: "Cobrancas", path: "/charges", hint: "Gerar a cobrança do período e dar baixa", icon: "$" },
      { id: "transferReconciliations", label: "Conferência de repasses", legacyMenu: "Conferencia de repasses", path: "/transfer-reconciliations", hint: "Conferir os repasses recebidos", icon: "≋" },
      { id: "invoiceReceipts", label: "Recibos de pagamento", legacyMenu: "Recibos de pagamento", path: "/invoice-receipts", hint: "Recibos de pagamento das notas", icon: "✎" },
      { id: "ledger", label: "Conta-corrente", legacyMenu: "Conta-corrente", path: "/client-ledger", hint: "Adiantamentos, créditos, empréstimos e acréscimos do cliente", icon: "↔" }
    ]
  },
  {
    title: "Pagamentos", tone: "coral",
    items: [
      { id: "purchaseSettlements", label: "Acertos de entrada", legacyMenu: "Acertos de entrada", path: "/finance/purchase-settlements", hint: "Acerto com fornecedores pelas notas de entrada", icon: "$" },
      { id: "purchaseRates", label: "Regras de entrada", legacyMenu: "Regras de entrada", path: "/finance/purchase-rates", hint: "Preço por saca das compras", icon: "%" }
    ]
  },
  {
    title: "Financeiro", tone: "teal",
    items: [
      { id: "financeSheet", label: "Planilha Financeiro", legacyMenu: "Planilha Financeiro", path: "/planilha-financeiro", hint: "Quem tem saldo e o que o financeiro fez", icon: "▦" },
      { id: "payables", label: "Contas a pagar", legacyMenu: "Contas a pagar", path: "/finance/payables", hint: "Contas a pagar da empresa", icon: "$" },
      { id: "finance", label: "Visão financeira", legacyMenu: "Financeiro", path: "/finance", hint: "Entradas e saídas do período", icon: "▣" },
      { id: "reports", label: "Relatórios", legacyMenu: "Relatorios", path: "/finance/reports", hint: "Relatórios para exportar", icon: "▤" }
    ]
  },
  {
    title: "Administração", tone: "stone",
    items: [
      { id: "users", label: "Usuários", legacyMenu: "Usuarios", path: "/settings/users", hint: "Quem acessa o sistema", icon: "◐" },
      { id: "roles", label: "Perfis de acesso", legacyMenu: "Roles", path: "/settings/roles", hint: "O que cada perfil pode fazer", icon: "◎" },
      { id: "audit", label: "Auditoria", legacyMenu: "Auditoria", path: "/audit", hint: "Histórico de quem alterou o quê", icon: "▧" },
      { id: "backups", label: "Backups", legacyMenu: "Backups", path: "/settings/backups", hint: "Cópias de segurança", icon: "▣" },
      { id: "integrity", label: "Integridade", legacyMenu: "Integridade", path: "/settings/integrity", hint: "Verificação do banco de dados", icon: "◈" },
      { id: "settings", label: "Configurações", legacyMenu: "Configuracoes", path: "/settings", hint: "Empresas, contas e preferências", icon: "⚙" }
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
  if (normalized.startsWith("/nfe-consult")) return "Consulta de NF-e";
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
  if (normalized.startsWith("/planilha-financeiro")) return "Planilha Financeiro";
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

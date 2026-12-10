import type { AppRouteId } from "../app/routes";

// Um icone proprio por tela do menu lateral, todos no mesmo traco (24x24,
// contorno), para a tela ser achada pelo desenho e nao so pelo texto.
const PATHS: Partial<Record<AppRouteId, string[]>> = {
  dashboard: ["M3 3h7v9H3z", "M14 3h7v5h-7z", "M14 12h7v9h-7z", "M3 16h7v5H3z"],
  periodComparison: ["M3 3v18h18", "M7 15l4-4 3 3 5-6", "M15 8h4v4"],
  assistant: ["M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z", "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z", "M5 16l.6 1.4L7 18l-1.4.6L5 20l-.6-1.4L3 18l1.4-.6z"],
  invoices: ["M6 2h9l5 5v15H6z", "M14 2v6h6", "M9 13h8", "M9 17h8", "M9 9h2"],
  companyNotes: ["M3 21V8l6-4 6 4v13", "M15 21h6V11l-6-3", "M7 12h4", "M7 16h4"],
  nfeConsult: ["M5 2h9l4 4v6", "M13 2v5h5", "M5 2v20h7", "M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0", "M19.2 19.2L22 22"],
  warehouseStock: ["M3 9l9-6 9 6v12H3z", "M7 21v-8h10v8", "M7 17h10"],
  productAliases: ["M4 7h11", "M4 12h7", "M4 17h5", "M15 13l3 3 4-5"],
  partners: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.9", "M16 3.1a4 4 0 0 1 0 7.8"],
  products: ["M12 2C7 5 6 11 8 15c2 4 6 6 8 7", "M12 2c5 3 6 9 4 13", "M10 9c1 2 3 3 5 3"],
  rates: ["M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z", "M9 15l6-6", "M9.5 9.5h.01", "M14.5 14.5h.01"],
  confirmations: ["M9 3h6l1 3H8z", "M8 4H5v17h14V4h-3", "M9 13l2 2 4-4"],
  financeSheet: ["M3 4h18v16H3z", "M3 9h18", "M3 14h18", "M9 4v16", "M15 4v16"],
  discountLetters: ["M4 4h16v16H4z", "M4 4l8 7 8-7", "M9 16l6-6", "M9 10h.01", "M15 16h.01"],
  charges: ["M3 6h18v12H3z", "M3 10h18", "M7 15h4", "M16 15h1"],
  transferReconciliations: ["M7 7h13l-3-3", "M17 17H4l3 3", "M9 12l2 2 4-4"],
  invoiceReceipts: ["M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2z", "M9 7h6", "M9 11h6", "M9 15h4"],
  ledger: ["M4 4h16v16H4z", "M12 4v16", "M7 9h2", "M15 9h2", "M7 13h2", "M15 13h2"],
  purchaseSettlements: ["M12 2v14", "M7 11l5 5 5-5", "M4 20h16"],
  purchaseRates: ["M19 5L5 19", "M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  payables: ["M3 4h18v6H3z", "M5 10v10h14V10", "M12 13v5", "M9.5 15.5L12 18l2.5-2.5"],
  finance: ["M12 2v20", "M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"],
  reports: ["M4 20V10", "M10 20V4", "M16 20v-7", "M22 20H2"],
  users: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"],
  roles: ["M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z", "M9 12l2 2 4-4"],
  audit: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.3-4.3", "M11 7v4l3 2"],
  backups: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z", "M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6", "M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"],
  integrity: ["M22 12h-4l-3 9L9 3l-3 9H2"],
  settings: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"]
};

const FALLBACK = ["M4 4h16v16H4z"];

export function NavIcon({ id }: { id: AppRouteId }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {(PATHS[id] ?? FALLBACK).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

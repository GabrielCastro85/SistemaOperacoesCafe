import type { BillingPeriodicity } from "../types/domain.js";

export const billingPeriodicityLabels: Record<BillingPeriodicity, string> = {
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  MONTHLY: "Mensal",
  QUARTERLY: "Trimestral",
  CUSTOM: "Personalizado"
};

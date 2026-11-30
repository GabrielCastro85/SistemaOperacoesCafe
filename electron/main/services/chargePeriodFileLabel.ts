// Parte do nome do arquivo da cobranca que fala do periodo.
// Mes inteiro (dia 1 ao ultimo dia do mesmo mes) vira o nome do mes:
// "Cafeeira Araujo Novembro 2026.pdf". Qualquer outro periodo continua
// "dd-mm-aaaa a dd-mm-aaaa" (ex.: cobranca semanal).
const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function dayMonthYear(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  if (!year || !month || !day) return value.slice(0, 10);
  return `${day}-${month}-${year}`;
}

export function chargePeriodFileLabel(periodStart: string, periodEnd: string): string {
  const start = periodStart.slice(0, 10);
  const end = periodEnd.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-01$/.exec(start);
  if (match && end.slice(0, 7) === start.slice(0, 7)) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (Number(end.slice(8, 10)) === lastDay && month >= 1 && month <= 12) return `${MONTH_NAMES[month - 1]} ${year}`;
  }
  return `${dayMonthYear(start)} a ${dayMonthYear(end)}`;
}

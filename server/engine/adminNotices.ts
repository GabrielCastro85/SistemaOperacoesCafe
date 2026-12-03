// Avisos de administracao do site, so para o dono (usuario "gabriel"):
// - lembrete das mudancas de armazenamento combinadas para janeiro/2027;
// - alerta quando o disco do servidor (volume da Railway) ou o banco central
//   (Neon) estiverem enchendo, dizendo onde fazer a mudanca.
// Funcoes puras: o motor (host.ts) mede e guarda; aqui so se decide o aviso.

export const ADMIN_NOTICE_USERNAMES = ["gabriel"];

export type AdminNoticeTone = "info" | "warning" | "critical";
export interface AdminNotice {
  id: string;
  tone: AdminNoticeTone;
  title: string;
  message: string;
  // Onde fazer a mudanca, passo a passo.
  where: string[];
  link: { label: string; url: string } | null;
  // Quanto tempo o "Lembrar depois" esconde o aviso.
  snoozeDays: number;
  // Lembrete pode ser marcado como feito (some de vez); alertas de espaco nao.
  canComplete: boolean;
}

export interface StorageSample { date: string; usedBytes: number }
export interface VolumeUsage { usedBytes: number; totalBytes: number }
export interface DatabaseUsage { bytes: number; largestTables: Array<{ name: string; bytes: number }> }
export interface NoticeDismissals { snoozedUntil: Record<string, string>; completed: Record<string, string> }

export const JANUARY_REMINDER_ID = "lembrete-armazenamento-2027-01";
export const JANUARY_REMINDER_FROM = "2027-01-15";
// Percentuais do disco do servidor.
export const VOLUME_WARNING_RATIO = 0.7;
export const VOLUME_CRITICAL_RATIO = 0.85;
// Dias ate encher que ja pedem acao (mesmo abaixo de 70%).
export const VOLUME_DAYS_WARNING = 45;
export const VOLUME_DAYS_CRITICAL = 15;
// O Neon (plano Launch) nao tem limite fixo: so cobra por GB. Acima disso vale revisar.
export const DATABASE_WARNING_BYTES = 5 * 1024 ** 3;

const RAILWAY_VOLUME_URL = "https://railway.com/project/c6ddb241-026f-43d1-9577-9c641d71c033/volume/0106ac0f-1fc2-4f41-910f-9ab9472a0433/metrics";
const NEON_PROJECT_URL = "https://console.neon.tech/app/projects/raspy-frog-74478577";

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} GB`;
  return `${Math.round(bytes / 1024 ** 2).toLocaleString("pt-BR")} MB`;
}

// Data do calendario de Brasilia (UTC-3, sem horario de verao).
export function brazilDate(now: Date): string {
  return new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Guarda uma medida por dia (a ultima do dia vale) e so os ultimos 90 dias.
export function recordSample(samples: StorageSample[], today: string, usedBytes: number): StorageSample[] {
  const kept = samples.filter((sample) => sample.date !== today && daysBetween(sample.date, today) <= 90);
  return [...kept, { date: today, usedBytes }].sort((left, right) => left.date.localeCompare(right.date));
}

// Crescimento medio por dia nos ultimos 14 dias (ou desde a primeira medida, com pelo menos 3 dias).
export function dailyGrowthBytes(samples: StorageSample[], today: string): number | null {
  const recent = samples.filter((sample) => daysBetween(sample.date, today) <= 14);
  if (recent.length < 2) return null;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const days = daysBetween(first.date, last.date);
  if (days < 3) return null;
  return Math.max(0, (last.usedBytes - first.usedBytes) / days);
}

export function isHidden(id: string, today: string, dismissals: NoticeDismissals): boolean {
  if (dismissals.completed[id]) return true;
  const until = dismissals.snoozedUntil[id];
  return Boolean(until && until > today);
}

export function snoozeNotice(dismissals: NoticeDismissals, id: string, today: string, days: number): NoticeDismissals {
  return { ...dismissals, snoozedUntil: { ...dismissals.snoozedUntil, [id]: addDays(today, Math.max(1, Math.min(days, 60))) } };
}

export function completeNotice(dismissals: NoticeDismissals, id: string, today: string): NoticeDismissals {
  return { ...dismissals, completed: { ...dismissals.completed, [id]: today } };
}

export function buildAdminNotices(input: {
  today: string;
  volume: VolumeUsage | null;
  dailyGrowth: number | null;
  database: DatabaseUsage | null;
  dismissals: NoticeDismissals;
}): AdminNotice[] {
  const notices: AdminNotice[] = [];
  const { today, volume, dailyGrowth, database, dismissals } = input;

  if (today >= JANUARY_REMINDER_FROM) {
    notices.push({
      id: JANUARY_REMINDER_ID,
      tone: "info",
      title: "Lembrete: revisar o armazenamento antes da safra",
      message: "Combinado em dezembro: fazer as mudanças de armazenamento entre o meio e o fim de janeiro, antes do pico da safra (abril)."
        + (volume ? ` Hoje o disco do servidor está em ${formatBytes(volume.usedBytes)} de ${formatBytes(volume.totalBytes)}.` : "")
        + (database ? ` O banco central tem ${formatBytes(database.bytes)}.` : ""),
      where: [
        "1. Ver o que ocupa o disco do servidor e decidir entre aumentar o disco ou limpar arquivos antigos (Railway).",
        "2. Investigar o pico de 19 a 23/10/2026, quando as notas foram regravadas várias vezes (histórico do banco central).",
        "3. Compactar o histórico antigo do banco central (central_change_log) e apagar a área temporária da importação de setembro (sqlite_import_rows), no Neon.",
        "Detalhes: REGISTRO_AGENTES.md, entrada de 03/12/2026 (espaço de armazenamento do site)."
      ],
      link: { label: "Abrir o disco no Railway", url: RAILWAY_VOLUME_URL },
      snoozeDays: 3,
      canComplete: true
    });
  }

  if (volume && volume.totalBytes > 0) {
    const ratio = volume.usedBytes / volume.totalBytes;
    const freeBytes = Math.max(0, volume.totalBytes - volume.usedBytes);
    const daysLeft = dailyGrowth && dailyGrowth > 0 ? Math.floor(freeBytes / dailyGrowth) : null;
    const critical = ratio >= VOLUME_CRITICAL_RATIO || (daysLeft !== null && daysLeft <= VOLUME_DAYS_CRITICAL);
    const warning = critical || ratio >= VOLUME_WARNING_RATIO || (daysLeft !== null && daysLeft <= VOLUME_DAYS_WARNING);
    if (warning) {
      const percent = Math.round(ratio * 100);
      notices.push({
        id: critical ? "disco-servidor-critico" : "disco-servidor-alerta",
        tone: critical ? "critical" : "warning",
        title: critical ? "Disco do servidor quase cheio" : "Disco do servidor enchendo",
        message: `O disco do servidor do site está em ${formatBytes(volume.usedBytes)} de ${formatBytes(volume.totalBytes)} (${percent}%).`
          + (daysLeft !== null ? ` No ritmo das últimas duas semanas (${formatBytes(dailyGrowth ?? 0)} por dia), enche em cerca de ${daysLeft} dia(s).` : "")
          + " Se encher, o site deixa de gravar notas, cobranças e PDFs.",
        where: [
          "Railway → projeto proud-delight → serviço mindful-peace → mindful-peace-volume → Settings: aumentar o tamanho do disco.",
          "Ou liberar espaço apagando arquivos antigos do servidor (PDFs e planilhas de cobranças e confirmações, XMLs já importados).",
          "Peça ao Claude ou ao Codex para conferir o que ocupa o disco antes de apagar qualquer coisa."
        ],
        link: { label: "Abrir o disco no Railway", url: RAILWAY_VOLUME_URL },
        snoozeDays: critical ? 1 : 3,
        canComplete: false
      });
    }
  }

  if (database && database.bytes >= DATABASE_WARNING_BYTES) {
    const largest = database.largestTables.slice(0, 3).map((table) => `${table.name} (${formatBytes(table.bytes)})`).join(", ");
    notices.push({
      id: "banco-central-grande",
      tone: "warning",
      title: "Banco central crescendo",
      message: `O banco central (Neon) passou de ${formatBytes(DATABASE_WARNING_BYTES)}: está em ${formatBytes(database.bytes)}. O plano não tem limite fixo, mas cobra por GB e o banco fica mais lento.`
        + (largest ? ` Maiores tabelas: ${largest}.` : ""),
      where: [
        "Neon → projeto operacoes-cafe-producao → Monitoring e Billing: conferir tamanho e custo.",
        "Normalmente o que mais cresce é o histórico de alterações (central_change_log): versões antigas podem ser compactadas.",
        "Peça ao Claude ou ao Codex para fazer a limpeza; ela mexe na sincronização e precisa de cuidado."
      ],
      link: { label: "Abrir o projeto no Neon", url: NEON_PROJECT_URL },
      snoozeDays: 7,
      canComplete: false
    });
  }

  return notices.filter((notice) => !isHidden(notice.id, today, dismissals));
}

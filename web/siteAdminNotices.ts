// Avisos de administracao do site (so para o dono, usuario "gabriel"): o motor
// decide (server/engine/adminNotices.ts) e aqui eles aparecem numa caixa fixa
// no rodape, com "onde mudar", "Lembrar depois" e, no lembrete, "Já fiz".
// Fica fora da arvore do React para nao interferir nas telas do app.

import { ipcRenderer } from "./electronRenderer";

interface AdminNotice {
  id: string;
  tone: "info" | "warning" | "critical";
  title: string;
  message: string;
  where: string[];
  link: { label: string; url: string } | null;
  snoozeDays: number;
  canComplete: boolean;
}

const CHECK_EVERY_MS = 30 * 60_000;
// Ao navegar entre telas, confere de novo no maximo a cada 5 min (pega o login recem-feito).
const RECHECK_ON_NAV_MS = 5 * 60_000;
let lastCheck = 0;
let checking = false;
let box: HTMLDivElement | null = null;
const expanded = new Set<string>();

function host(): HTMLDivElement {
  if (box && box.isConnected) return box;
  box = document.createElement("div");
  box.className = "site-admin-notices";
  box.setAttribute("role", "region");
  box.setAttribute("aria-label", "Avisos do administrador");
  document.body.appendChild(box);
  return box;
}

function button(label: string, onClick: () => void, primary = false): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = primary ? "site-admin-notice__button site-admin-notice__button--primary" : "site-admin-notice__button";
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}

async function act(channel: string, payload: unknown): Promise<void> {
  try { await ipcRenderer.invoke(channel, payload); } catch { /* sem sessao: o aviso volta na proxima conferencia */ }
  await check(true);
}

function render(notices: AdminNotice[]): void {
  const list = host();
  list.replaceChildren();
  list.hidden = notices.length === 0;
  for (const notice of notices) {
    const card = document.createElement("section");
    card.className = `site-admin-notice site-admin-notice--${notice.tone}`;
    card.setAttribute("role", notice.tone === "critical" ? "alert" : "status");

    const head = document.createElement("div");
    head.className = "site-admin-notice__head";
    const title = document.createElement("strong");
    title.textContent = notice.title;
    const toggle = button(expanded.has(notice.id) ? "Ocultar detalhes" : "Ver detalhes", () => {
      if (expanded.has(notice.id)) expanded.delete(notice.id); else expanded.add(notice.id);
      render(notices);
    });
    toggle.setAttribute("aria-expanded", String(expanded.has(notice.id)));
    head.append(title, toggle);

    const message = document.createElement("p");
    message.textContent = notice.message;
    card.append(head, message);

    if (expanded.has(notice.id)) {
      const where = document.createElement("ul");
      where.className = "site-admin-notice__where";
      for (const step of notice.where) {
        const item = document.createElement("li");
        item.textContent = step;
        where.appendChild(item);
      }
      card.appendChild(where);
    }

    const actions = document.createElement("div");
    actions.className = "site-admin-notice__actions";
    if (notice.link) {
      const link = document.createElement("a");
      link.className = "site-admin-notice__button site-admin-notice__button--primary";
      link.href = notice.link.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = notice.link.label;
      actions.appendChild(link);
    }
    const days = notice.snoozeDays;
    actions.appendChild(button(days === 1 ? "Lembrar amanhã" : `Lembrar em ${days} dias`, () => void act("admin:snoozeNotice", { id: notice.id, days })));
    if (notice.canComplete) actions.appendChild(button("Já fiz", () => void act("admin:completeNotice", { id: notice.id })));
    card.appendChild(actions);
    list.appendChild(card);
  }
}

async function check(force = false): Promise<void> {
  if (checking || (!force && Date.now() - lastCheck < RECHECK_ON_NAV_MS)) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const notices = await ipcRenderer.invoke("admin:listNotices") as AdminNotice[] | null;
    const list = Array.isArray(notices) ? notices : [];
    render(list);
    // Lista vazia pode ser so "ainda sem login": confere de novo ao navegar depois de 1 min.
    if (!list.length) lastCheck = Date.now() - RECHECK_ON_NAV_MS + 60_000;
  } catch {
    // Sem login (tela de entrada) ou servidor reiniciando: nada a mostrar agora.
    render([]);
    lastCheck = 0;
  } finally {
    checking = false;
  }
}

export function startSiteAdminNotices(): void {
  window.setTimeout(() => void check(true), 4000);
  window.setInterval(() => void check(true), CHECK_EVERY_MS);
  window.addEventListener("hashchange", () => void check());
}

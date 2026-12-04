/* global document */
import process from "node:process";
import console from "node:console";
import { Buffer } from "node:buffer";
import { join } from "node:path";
import { URL } from "node:url";

// Este teste emite e assina uma carta. Use somente uma instância local
// nova, com certificado de teste e notas 851/852 (500 sc, R$ 90.000 cada).
const baseUrl = new URL(process.env.DISCOUNT_WEB_URL ?? "http://127.0.0.1:5175");
if (!["127.0.0.1", "localhost", "[::1]"].includes(baseUrl.hostname)) {
  throw new Error("Use uma instância local descartável.");
}
const { chromium } = await import(process.env.DISCOUNT_PLAYWRIGHT_MODULE ?? "playwright-core");
const evidence = process.env.DISCOUNT_WEB_EVIDENCE_DIR;
const username = process.env.DISCOUNT_WEB_USER;
const password = process.env.DISCOUNT_WEB_PASSWORD;
if (!evidence || !username || !password) throw new Error("Configure as credenciais e a pasta de evidências da instância de teste.");
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ executablePath: process.env.DISCOUNT_CHROMIUM, headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", (error) => console.log("PAGE",error.message));
  page.on("response", async (response) => {
    if (!response.url().includes("/v1/app/")) return;
    const data = await response.json().catch(() => null);
    if (data?.error?.message && /discountLetters|auth:login/i.test(response.request().postData() ?? "")) console.log("RPC",data.error.message);
  });
  await page.goto(new URL("/#/discount-letters", baseUrl).href, { waitUntil:"domcontentloaded" });
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.getByRole("button", { name: "Entrar", exact:true }).click();
  await page.getByRole("heading",{name:"Cartas de Deságio",exact:true}).waitFor({ timeout:30000 });
  if (!await page.getByRole("button",{name:"Cartas de Deságio",exact:true}).count()) throw new Error("Navegação do módulo indisponível");
  await page.getByRole("button",{name:"Nova carta",exact:true}).click();
  await page.getByText("Filtrar notas por data, valor e sacas",{exact:true}).click();
  await page.getByLabel("Data inicial da nota",{exact:true}).fill("2026-12-01");
  await page.getByLabel("Valor mínimo em R$",{exact:true}).fill("85000");
  await page.getByRole("button",{name:"Buscar notas",exact:true}).click();
  await page.getByRole("checkbox",{name:/NF 851/}).check();
  await page.getByText("Filtrar notas por data, valor e sacas",{exact:true}).click();
  await page.screenshot({path:join(evidence, "desagio-1366.png")});
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(() => document.querySelector(".app-sidebar").getBoundingClientRect().right < 2);
  await page.getByRole("heading",{name:"Nova carta",exact:true}).scrollIntoViewIfNeeded();
  await page.screenshot({path:join(evidence, "desagio-formulario-390.png")});
  await page.setViewportSize({width:1366,height:768});
  await page.getByRole("checkbox",{name:/NF 852/}).check();
  await page.locator(".discount-letters fieldset").first().locator("select").selectOption({index:1});
  await page.getByLabel("Valor total em R$",{exact:true}).fill("77000");
  await page.getByRole("checkbox",{name:"Divergência de peso",exact:true}).check();
  await page.getByRole("checkbox",{name:"Divergência de qualidade",exact:true}).check();
  await page.getByText("Referências comerciais opcionais",{exact:true}).click();
  await page.getByLabel("Fechamentos externos",{exact:true}).fill("NR-3711");
  await page.getByRole("button",{name:"Visualizar PDF",exact:true}).click();
  await page.getByRole("heading",{name:"Visualização da carta",exact:true}).waitFor();

  await page.getByRole("button",{name:"Salvar rascunho",exact:true}).click();
  await page.getByRole("heading",{name:"Editar rascunho",exact:true}).waitFor();
  await page.locator('input[type="file"]').setInputFiles(join(evidence, "carta-uma-nota.pdf"));
  await page.getByRole("button",{name:"carta-uma-nota.pdf",exact:true}).waitFor();
  await page.getByRole("button",{name:"Emitir para assinatura",exact:true}).click();
  await page.getByRole("heading",{name:/DES-0001.*Aguardando assinatura/}).waitFor();
  await page.getByRole("button",{name:"Assinar com certificado A1",exact:true}).click();
  await page.getByRole("heading",{name:/DES-0001.*Formalizada/}).waitFor();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button",{name:"Baixar PDF",exact:true}).click();
  const download = await downloadEvent;
  const buffer = readFileSync(await download.path());
  if (download.suggestedFilename() !== "DES-0001.pdf" || !buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))
    || !buffer.toString("latin1").includes("/ByteRange")) throw new Error("Download assinado inválido");
  await download.saveAs(join(evidence, "DES-0001-ficticia.pdf"));
  await page.reload();
  await page.getByRole("button",{name:"DES-0001",exact:true}).click();
  await page.getByRole("heading",{name:/DES-0001.*Formalizada/}).waitFor();
  for (const [width,height] of [[1920,1080],[390,844]]) {
    await page.setViewportSize({width,height});
    if (width < 650 && await page.locator("html.site-menu-open").count()) {
      await page.locator(".site-menu-backdrop").click({ position: { x: width - 10, y: height / 2 } });
    }
    await page.waitForFunction((w) => {
      if (w >= 650) return true;
      return document.querySelector(".app-sidebar").getBoundingClientRect().right < 2;
    }, width);
    await page.getByRole("heading",{name:"Cartas de Deságio",exact:true}).scrollIntoViewIfNeeded();
    await page.screenshot({path:join(evidence, `desagio-${width}.png`)});
    const sizing = await page.locator(".discount-letters").evaluate((element) => [element.clientWidth, element.scrollWidth]);
    if (sizing[1] > sizing[0]+2) throw new Error(`Overflow da interface em ${width}: ${sizing}`);
  }
  console.log("WEB OK: login, módulo, duas notas, prévia, emissão, assinatura, download, reload e três larguras");
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (page) console.log((await page.locator("body").innerText()).slice(0,1800));
  throw error;
} finally {
  await browser.close();
}

const { app } = require("electron");
const { createHash, randomUUID } = require("node:crypto");
const { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } = require("node:fs");
const { basename, dirname, join, resolve } = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { XMLParser } = require("fast-xml-parser");
const { DOCUMENT_MAX_BYTES, inspectMdfeEventXml, inspectMdfeXml, listDocumentCandidates, mdfeRootsFor } = require("./documents.cjs");
const { compareVersions, newestCollectorExecutableName, powershellLiteral, sha256File, updateErrorForHeartbeat, updateRetryDelayMs } = require("./update-utils.cjs");

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", removeNSPrefix: true, parseTagValue: false, trimValues: true });
const once = process.argv.includes("--once");
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || dirname(process.execPath);
const configArgument = process.argv.find((value) => value.startsWith("--config="));
const watchdogParentArgument = process.argv.find((value) => value.startsWith("--watchdog-parent="));
const watchdogTargetArgument = process.argv.find((value) => value.startsWith("--watchdog-target="));
const configPath = configArgument ? resolve(configArgument.slice("--config=".length)) : join(portableDir, "coletor-config.json");
const statePath = join(portableDir, "coletor-state.json");
const machineIdPath = join(portableDir, "coletor-machine-id.txt");
const statusPath = join(portableDir, "coletor-status.json");
const logPath = join(portableDir, "coletor.log");
const watchdogStaleAfterMs = 10 * 60 * 1000;
let running = false;
let checkingUpdate = false;
let updateApplying = false;
let lastUpdateError = null;
// Falhas seguidas da checagem de atualizacao e a nova tentativa agendada.
let updateFailures = 0;
let updateRetryTimer = null;
let updateIntervalMs = 3600_000;
let lastUpdateCheckAt = null;
let pollingCommands = false;
const startedAt = new Date().toISOString();
let recoveryWatchdogStarted = false;

function log(message, details) {
  const line = `${new Date().toISOString()} ${message}${details ? ` ${JSON.stringify(details)}` : ""}\n`;
  try {
    if (existsSync(logPath) && statSync(logPath).size > 2_000_000) renameSync(logPath, `${logPath}.1`);
    require("node:fs").appendFileSync(logPath, line, "utf8");
  } catch {}
}

function writeStatus(status) {
  writeFileSync(statusPath, JSON.stringify({ updatedAt: new Date().toISOString(), ...status }, null, 2), "utf8");
}

function recentLogs() {
  try {
    if (!existsSync(logPath)) return null;
    return readFileSync(logPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-30).join("\n").slice(-12_000);
  } catch { return null; }
}

function processExists(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function collectorExecutablePath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function statusLastUpdatedAt() {
  try {
    const status = JSON.parse(readFileSync(statusPath, "utf8"));
    const updatedAt = Date.parse(String(status?.updatedAt || ""));
    if (Number.isFinite(updatedAt)) return updatedAt;
  } catch {}
  try { return statSync(statusPath).mtimeMs; }
  catch { return null; }
}

function fetchWithTimeout(url, options = {}, timeoutMs = 30_000) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

function startRecoveryWatchdog() {
  if (recoveryWatchdogStarted || once) return;
  recoveryWatchdogStarted = true;
  const target = collectorExecutablePath();
  try {
    const child = spawn(target, [
      `--watchdog-parent=${process.pid}`,
      `--watchdog-target=${target}`,
      `--config=${configPath}`
    ], { detached: true, stdio: "ignore", windowsHide: true });
    child.unref();
    log("Vigilancia interna iniciada", { watchdogPid: child.pid });
  } catch (error) {
    log("Falha ao iniciar vigilancia interna", { error: error instanceof Error ? error.message : String(error) });
  }
}

// Executavel da versao mais alta na pasta do coletor atual; se nao achar, o atual.
function newestCollectorExecutable(currentExecutable) {
  try {
    const directory = dirname(currentExecutable);
    const name = newestCollectorExecutableName(readdirSync(directory));
    if (name) {
      const candidate = join(directory, name);
      const current = /-(\d+(?:\.\d+)*)-portable\.exe$/i.exec(basename(currentExecutable));
      const newest = /-(\d+(?:\.\d+)*)-portable\.exe$/i.exec(name);
      if (!current || (newest && compareVersions(newest[1], current[1]) >= 0)) return candidate;
    }
  } catch (error) {
    log("Falha ao procurar a versao mais nova do coletor", { error: error instanceof Error ? error.message : String(error) });
  }
  return currentExecutable;
}

function runRecoveryWatchdog() {
  const parentPid = Number(watchdogParentArgument?.slice("--watchdog-parent=".length));
  const target = watchdogTargetArgument?.slice("--watchdog-target=".length);
  if (!Number.isInteger(parentPid) || parentPid <= 0 || !target) return app.quit();
  const watchdogStartedAt = Date.now();

  const timer = setInterval(() => {
    if (processExists(parentPid)) {
      // Um processo pode continuar listado no Windows mesmo com a rotina de
      // coleta travada. O arquivo de status e renovado em toda varredura; se
      // ficar velho por dez minutos, encerra somente o processo principal.
      // Esta vigilancia permanece viva e o abre novamente logo abaixo.
      if (Date.now() - watchdogStartedAt < watchdogStaleAfterMs) return;
      const lastUpdatedAt = statusLastUpdatedAt();
      const staleForMs = lastUpdatedAt == null ? Number.POSITIVE_INFINITY : Date.now() - lastUpdatedAt;
      if (staleForMs <= watchdogStaleAfterMs) return;
      log("Vigilancia detectou coletor sem atividade; reiniciando", {
        parentPid,
        staleForSeconds: Number.isFinite(staleForMs) ? Math.floor(staleForMs / 1000) : null
      });
      try { process.kill(parentPid, "SIGKILL"); }
      catch (error) {
        log("Vigilancia nao conseguiu encerrar o coletor sem atividade", {
          parentPid,
          error: error instanceof Error ? error.message : String(error)
        });
      }
      return;
    }
    clearInterval(timer);
    // Da tempo para uma atualizacao ou reinicio intencional abrir primeiro. Se
    // ja houver outra instancia, o bloqueio de instancia unica encerra esta.
    // 1.1.78: reabre a versao MAIS NOVA da pasta, nao a que estava rodando. Na
    // atualizacao automatica o script que abre a versao nova nao chegava a rodar
    // (o coletor sai e o Windows encerra o script junto); a vigilancia reabria o
    // exe antigo e o PC ficava preso na versao velha (Villa na 1.1.75 e Grao na
    // 1.1.74 com a 1.1.76/1.1.77 ja baixadas na pasta, dez/2026).
    setTimeout(() => {
      try {
        const child = spawn(newestCollectorExecutable(target), [`--config=${configPath}`], { detached: true, stdio: "ignore", windowsHide: true });
        child.unref();
      } finally {
        app.quit();
      }
    }, 15_000);
  }, 5_000);
}

function startupConfigured() {
  try {
    const result = spawnSync("schtasks.exe", ["/Query", "/TN", "Coletor GraoBase - Vigilancia"], { windowsHide: true, encoding: "utf8" });
    return result.status === 0;
  } catch { return false; }
}

function stableMachineId(configuredMachineId) {
  const configured = String(configuredMachineId || "").trim();
  if (configured) return configured;
  try {
    if (existsSync(machineIdPath)) {
      const saved = readFileSync(machineIdPath, "utf8").trim();
      if (/^graobase-[a-zA-Z0-9_-]{8,180}$/.test(saved)) return saved;
    }
  } catch {}
  const generated = `graobase-${randomUUID()}`;
  try { writeFileSync(machineIdPath, generated, "utf8"); } catch {}
  return generated;
}

function repairScheduledTaskSettings() {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$names = @('Coletor GraoBase - Inicializacao', 'Coletor GraoBase - Vigilancia')",
    "foreach ($name in $names) {",
    "  $task = Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue",
    "  if ($task) {",
    "    $settings = $task.Settings",
    "    $settings.ExecutionTimeLimit = 'PT0S'",
    "    Set-ScheduledTask -TaskName $name -Settings $settings | Out-Null",
    "  }",
    "}"
  ].join("\r\n");
  try {
    const result = spawnSync("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", script], {
      windowsHide: true,
      encoding: "utf8",
      timeout: 20_000
    });
    if (result.status === 0) log("Configuracao das tarefas de inicializacao verificada");
    else log("Nao foi possivel reparar as tarefas nesta conta do Windows", { status: result.status, error: String(result.stderr || "").trim().slice(0, 500) });
  } catch (error) {
    log("Falha ao verificar tarefas de inicializacao", { error: error instanceof Error ? error.message : String(error) });
  }
}

// CNPJs que uma versao nova acrescenta sozinha a configuracao de um perfil ja instalado,
// sem precisar mexer no PC. Hoje: a Villa MG passou a ser coletada pelo PC do Grao (GRAO_GRAO).
const CONFIG_EXTRA_EMITTER_CNPJS = { GRAO_GRAO: ["44963370000523"] };
// Pastas extras da Vulpe que um perfil ja instalado passa a ler (Villa MG, no PC do Grao).
// 1.1.77: o PC do Grao passa a ler o C:\Vulpe inteiro (como o PC da Villa). So' a pasta
// "VILLA_COFFEE_MG nfe" deixava de fora as notas de ENTRADA da Villa MG (a Vulpe grava
// em pasta irma, ex.: "VILLA_COFFEE_MG xml 3º\AAAAMM\Down") e as de fornecedor do Grao.
// O filtro por CNPJ (emitente ou destinatario configurado) continua decidindo o envio.
const CONFIG_EXTRA_XML_ROOTS = { GRAO_GRAO: ["C:\\Vulpe\\Vulpe\\vila mg\\VILLA_COFFEE_MG nfe", "C:\\Vulpe"] };

// Roda uma vez por inicializacao: acrescenta os CNPJs e as pastas que faltam e grava o arquivo.
// Nao remove nada e nao mexe em outros campos (credencial, pastas, intervalos).
function applyConfigMigrations() {
  try {
    if (!existsSync(configPath)) return;
    const value = JSON.parse(readFileSync(configPath, "utf8"));
    const cnpjExtras = CONFIG_EXTRA_EMITTER_CNPJS[value.sourceCode] || [];
    const rootExtras = CONFIG_EXTRA_XML_ROOTS[value.sourceCode] || [];
    const currentCnpjs = (Array.isArray(value.emitterCnpjs) ? value.emitterCnpjs : []).map(digits);
    const missingCnpjs = cnpjExtras.filter((cnpj) => !currentCnpjs.includes(cnpj));
    const currentRoots = Array.isArray(value.xmlRoots) ? value.xmlRoots : [];
    const missingRoots = rootExtras.filter((root) => !currentRoots.includes(root));
    if (missingCnpjs.length === 0 && missingRoots.length === 0) return;
    if (missingCnpjs.length) value.emitterCnpjs = [...(Array.isArray(value.emitterCnpjs) ? value.emitterCnpjs : []), ...missingCnpjs];
    if (missingRoots.length) value.xmlRoots = [...currentRoots, ...missingRoots];
    writeFileSync(configPath, `${JSON.stringify(value, null, 2)}
`, "utf8");
    log("Configuracao atualizada", { sourceCode: value.sourceCode, addedCnpjs: missingCnpjs, addedXmlRoots: missingRoots });
  } catch (error) {
    log("Falha ao atualizar a configuracao", { error: error instanceof Error ? error.message : String(error) });
  }
}

function loadConfig() {
  if (!existsSync(configPath)) throw new Error(`Arquivo de configuracao nao encontrado: ${configPath}`);
  const value = JSON.parse(readFileSync(configPath, "utf8"));
  for (const field of ["serverUrl", "collectorSecret", "sourceCode", "sourceLabel", "xmlRoot"]) {
    if (!String(value[field] || "").trim()) throw new Error(`Configuracao obrigatoria ausente: ${field}`);
  }
  if (!existsSync(value.xmlRoot)) throw new Error(`Pasta da Vulpe nao encontrada: ${value.xmlRoot}`);
  // xmlRoots (opcional): pastas extras onde a Vulpe grava notas, como a da Villa MG
  // num PC que tem a Vulpe em outro caminho. Pasta extra que nao existe e' ignorada.
  const extraRoots = (Array.isArray(value.xmlRoots) ? value.xmlRoots : []).map((path) => String(path || "").trim()).filter(Boolean);
  const xmlRoots = [...new Set([value.xmlRoot, ...extraRoots])].filter((root) => existsSync(root));
  const emitterCnpjs = Array.isArray(value.emitterCnpjs)
    ? value.emitterCnpjs.map(digits).filter((cnpj) => /^\d{14}$/.test(cnpj))
    : [];
  if (emitterCnpjs.length === 0) throw new Error("Configuracao obrigatoria ausente: emitterCnpjs");
  return {
    ...value,
    serverUrl: String(value.serverUrl).replace(/\/$/, ""),
    machineId: stableMachineId(value.machineId),
    scanIntervalSeconds: Math.max(15, Number(value.scanIntervalSeconds || 60)),
    updateCheckSeconds: Math.max(300, Number(value.updateCheckSeconds || 3600)),
    monthsBack: Math.max(0, Math.min(24, Number(value.monthsBack || 1))),
    emitterCnpjs,
    xmlRoots
  };
}

function loadState() {
  try { return JSON.parse(readFileSync(statePath, "utf8")); }
  catch { return { uploadedHashes: {} }; }
}

function saveState(state) {
  writeFileSync(statePath, JSON.stringify(state, null, 2), "utf8");
}

function text(value) { return value == null ? "" : String(value).trim(); }
function digits(value) { return text(value).replace(/\D/g, ""); }
function record(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }

function inspectXml(content) {
  const parsed = parser.parse(content);
  const root = Object.keys(parsed).find((key) => key !== "?xml");
  if (root === "nfeProc" || root === "NFe") {
    const process = root === "nfeProc" ? record(parsed.nfeProc) : {};
    const nfe = root === "nfeProc" ? record(process.NFe) : record(parsed.NFe);
    const info = record(nfe.infNFe);
    const protocol = record(record(process.protNFe).infProt);
    const accessKey = digits(text(info["@_Id"])).slice(-44);
    const statusCode = text(protocol.cStat);
    if (!/^\d{44}$/.test(accessKey) || !["100", "150"].includes(statusCode)) return null;
    const emitterCnpj = digits(record(record(info.emit)).CNPJ);
    const recipient = record(info.dest);
    const recipientCnpj = digits(recipient.CNPJ || recipient.CPF);
    return { accessKey, emitterCnpj, recipientCnpj, xmlType: "NFE" };
  }
  let event = {};
  if (root === "retEnvEvento") event = record(record(record(parsed.retEnvEvento).retEvento).infEvento);
  if (root === "procEventoNFe") event = record(record(record(parsed.procEventoNFe).retEvento).infEvento);
  const accessKey = digits(event.chNFe);
  if (text(event.tpEvento) !== "110111" || !["135", "155"].includes(text(event.cStat)) || !text(event.nProt) || !/^\d{44}$/.test(accessKey)) return null;
  return { accessKey, emitterCnpj: accessKey.slice(6, 20), recipientCnpj: "", xmlType: "CANCELLATION" };
}

// Arquivos que o coletor le: a NF-e (<chave>-nfe.xml) e os eventos de
// cancelamento. A Vulpe grava o evento em dois lugares: "<minuto>-eve.xml" na
// pasta da nota (o nome so tem o minuto, entao dois cancelamentos no mesmo
// minuto se sobrescrevem -- foi assim que a NF 963 da Villa ES se perdeu em
// 26/11/2026) e "110111<chave><seq>-procEventoNFe.xml" em Evento\...\Cancelamento,
// com nome unico. Ler os dois garante que nenhum cancelamento fica de fora;
// o servidor e o sistema ignoram o repetido pelo protocolo.
function isCandidateFileName(name) {
  return /^\d{44}-nfe\.xml$/i.test(name)
    || (/-eve\.xml$/i.test(name) && !/-ped-eve\.xml$/i.test(name))
    || /-procEventoNFe\.xml$/i.test(name);
}

function listCandidates(root) {
  const files = [];
  const pending = [root];
  while (pending.length) {
    const current = pending.pop();
    let entries;
    // Subpasta sem permissao ou apagada no meio da leitura nao derruba a varredura toda
    // (a raiz continua obrigatoria: se ela falhar, o erro aparece no monitor).
    try { entries = readdirSync(current, { withFileTypes: true }); }
    catch (error) { if (current === root) throw error; continue; }
    for (const entry of entries) {
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) pending.push(fullPath);
      else if (isCandidateFileName(entry.name)) files.push(fullPath);
    }
  }
  return files;
}

// Chave de acesso: posicoes 3 a 6 trazem AAMM da emissao.
function accessKeyYearMonth(date) {
  return String(date).slice(2, 4) + String(date).slice(5, 7);
}

function oldestAcceptedModification(monthsBack) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - monthsBack, 1).getTime();
}

async function upload(config, filePath, metadata, content, fileHash) {
  const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/files`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.collectorSecret}` },
    body: JSON.stringify({
      sourceCode: config.sourceCode,
      sourceLabel: config.sourceLabel,
      machineId: config.machineId,
      originalFileName: basename(filePath),
      fileHash,
      fileSize: Buffer.byteLength(content),
      accessKey: metadata.accessKey,
      xmlType: metadata.xmlType,
      xmlBase64: Buffer.from(content).toString("base64")
    })
  }, 60_000);
  const body = await response.text();
  if (!response.ok) throw new Error(`Servidor ${response.status}: ${body.slice(0, 300)}`);
}

// PDF da nota, MDF-e e eventos: vao para a Consulta de NF-e (nao para a fila de importacao).
async function uploadDocument(config, filePath, metadata, content, fileHash) {
  const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/documents`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.collectorSecret}` },
    body: JSON.stringify({
      sourceCode: config.sourceCode,
      sourceLabel: config.sourceLabel,
      machineId: config.machineId,
      originalFileName: basename(filePath),
      fileHash,
      fileSize: content.length,
      kind: metadata.kind,
      accessKey: metadata.accessKey,
      eventType: metadata.eventType || null,
      documentNumber: metadata.documentNumber || null,
      issuedAt: metadata.issuedAt || null,
      linkedNfeKeys: metadata.nfeKeys || [],
      contentBase64: content.toString("base64")
    })
  }, 120_000);
  const body = await response.text();
  if (!response.ok) {
    const error = new Error(`Servidor ${response.status}: ${body.slice(0, 300)}`);
    error.status = response.status;
    throw error;
  }
}

async function scanDocuments(config, state, { minimumModifiedAt, inPeriod, onProgress }) {
  const result = { eligible: 0, uploaded: 0, pending: 0 };
  const roots = [...new Set([...config.xmlRoots, ...mdfeRootsFor(config.xmlRoots, config.mdfeRoots)])];
  for (const file of listDocumentCandidates(roots)) {
    // So documentos das empresas deste coletor (CNPJ do emitente na chave).
    if (!config.emitterCnpjs.includes(file.accessKey.slice(6, 20)) || !inPeriod(file.accessKey)) continue;
    if (onProgress) await onProgress(result);
    let stats;
    try { stats = statSync(file.path); } catch { continue; }
    if (stats.size <= 0 || stats.size > DOCUMENT_MAX_BYTES || stats.mtimeMs < minimumModifiedAt) continue;
    const content = readFileSync(file.path);
    const fileHash = createHash("sha256").update(content).digest("hex");
    if (state.uploadedHashes[fileHash]) continue;
    const metadata = { kind: file.kind, accessKey: file.accessKey, eventType: file.eventType, documentNumber: null, issuedAt: null, nfeKeys: [] };
    try {
      if (file.kind === "MDFE_XML") {
        const info = inspectMdfeXml(content.toString("utf8"));
        if (!info || info.accessKey !== file.accessKey) continue;
        Object.assign(metadata, info);
      } else if (file.kind === "MDFE_EVENT_XML") {
        const info = inspectMdfeEventXml(content.toString("utf8"));
        if (!info || info.accessKey !== file.accessKey) continue;
        Object.assign(metadata, info);
      } else if (content.subarray(0, 5).toString("latin1") !== "%PDF-") continue;
    } catch { continue; }
    result.eligible += 1;
    try {
      await uploadDocument(config, file.path, metadata, content, fileHash);
      state.uploadedHashes[fileHash] = { fileName: basename(file.path), uploadedAt: new Date().toISOString(), accessKey: file.accessKey, document: file.kind };
      saveState(state);
      result.uploaded += 1;
    } catch (error) {
      result.pending += 1;
      log("Falha ao enviar documento", { file: basename(file.path), error: error instanceof Error ? error.message : String(error) });
      // Servidor sem a rota (versao antiga): tenta de novo na proxima varredura.
      if (error && (error.status === 404 || error.status === 401)) break;
    }
  }
  return result;
}

async function sendHeartbeat(config, status) {
  const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/heartbeat`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.collectorSecret}` },
    body: JSON.stringify({
      sourceCode: config.sourceCode,
      sourceLabel: config.sourceLabel,
      machineId: config.machineId,
      emitterCnpjs: config.emitterCnpjs,
      collectorVersion: app.getVersion(),
      scanIntervalSeconds: config.scanIntervalSeconds,
      ...status,
      startedAt,
      uptimeSeconds: Math.max(0, Math.floor(process.uptime())),
      lastUpdateCheckAt,
      recentLogs: recentLogs(),
      startupConfigured: startupConfigured()
    })
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Servidor ${response.status}: ${body.slice(0, 300)}`);
}

async function reportHeartbeat(config, status) {
  try {
    await sendHeartbeat(config, status);
  } catch (error) {
    log("Falha ao atualizar monitor remoto", { error: error instanceof Error ? error.message : String(error) });
  }
}

async function downloadToFile(url, destination) {
  const response = await fetchWithTimeout(url, { redirect: "follow" }, 5 * 60_000);
  if (!response.ok || !response.body) throw new Error(`Download da atualizacao falhou (${response.status}).`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
}

function startDownloadedVersion(executablePath, version) {
  const scriptPath = join(portableDir, "aplicar-atualizacao-coletor.ps1");
  const updateLogPath = join(portableDir, "coletor-atualizacao.log");
  const script = [
    "$ErrorActionPreference = \"SilentlyContinue\"",
    `$oldPid = ${process.pid}`,
    `$oldExecutable = ${powershellLiteral(process.execPath)}`,
    `$newExecutable = ${powershellLiteral(executablePath)}`,
    `$workingDirectory = ${powershellLiteral(portableDir)}`,
    `$updateLog = ${powershellLiteral(updateLogPath)}`,
    "function Write-UpdateLog([string]$message) { Add-Content -LiteralPath $updateLog -Value \"$(Get-Date -Format o) $message\" -Encoding UTF8 -ErrorAction SilentlyContinue }",
    "Write-UpdateLog \"Aguardando o coletor anterior encerrar.\"",
    "Wait-Process -Id $oldPid -Timeout 60",
    "if (Get-Process -Id $oldPid -ErrorAction SilentlyContinue) { Stop-Process -Id $oldPid -Force }",
    "Start-Sleep -Seconds 2",
    "$started = $false",
    "foreach ($attempt in 1..3) {",
    "  Write-UpdateLog \"Tentativa $attempt de iniciar a nova versao.\"",
    "  Start-Process -FilePath $newExecutable -WorkingDirectory $workingDirectory -WindowStyle Hidden",
    "  Start-Sleep -Seconds 10",
    "  $collector = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like 'ColetorGraoBase*' }",
    "  if ($collector) { $started = $true; break }",
    "}",
    "if ($started) {",
    "  Write-UpdateLog \"Nova versao iniciada com sucesso.\"",
    "} else {",
    "  Write-UpdateLog \"A nova versao nao permaneceu aberta; retornando ao coletor anterior.\"",
    "  Start-Process -FilePath $oldExecutable -WorkingDirectory $workingDirectory -WindowStyle Hidden",
    "}"
  ].join("\r\n");
  writeFileSync(scriptPath, script, "utf8");
  const child = spawn("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", scriptPath], {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
  updateApplying = true;
  writeStatus({ status: "UPDATING", source: "GraoBase", currentVersion: app.getVersion(), targetVersion: version });
  log("Atualizacao validada; reiniciando o coletor", { currentVersion: app.getVersion(), targetVersion: version });
  setTimeout(() => app.quit(), 1500);
}

async function checkForUpdate(config) {
  if (checkingUpdate || updateApplying) return false;
  checkingUpdate = true;
  lastUpdateCheckAt = new Date().toISOString();
  let temporaryPath = "";
  try {
    const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/update`, {
      headers: { authorization: `Bearer ${config.collectorSecret}` }
    });
    if (!response.ok) throw new Error(`Servidor ${response.status} ao consultar atualizacao.`);
    const manifest = await response.json();
    lastUpdateError = null;
    if (!manifest?.available || compareVersions(manifest.latestVersion, app.getVersion()) <= 0) {
      clearUpdateFailures();
      return false;
    }
    if (!/^https:\/\//i.test(String(manifest.downloadUrl || "")) || !/^[a-f0-9]{64}$/i.test(String(manifest.sha256 || ""))) {
      throw new Error("Manifesto de atualizacao invalido.");
    }
    const fileName = `ColetorGraoBase-${manifest.latestVersion}-portable.exe`;
    const destination = join(portableDir, fileName);
    temporaryPath = `${destination}.download`;
    rmSync(temporaryPath, { force: true });
    await downloadToFile(manifest.downloadUrl, temporaryPath);
    const actualHash = await sha256File(temporaryPath);
    if (actualHash.toLowerCase() !== String(manifest.sha256).toLowerCase()) {
      throw new Error("A atualizacao baixada nao passou na verificacao de integridade.");
    }
    rmSync(destination, { force: true });
    renameSync(temporaryPath, destination);
    clearUpdateFailures();
    startDownloadedVersion(destination, manifest.latestVersion);
    return true;
  } catch (error) {
    if (temporaryPath) rmSync(temporaryPath, { force: true });
    lastUpdateError = error instanceof Error ? error.message : String(error);
    updateFailures += 1;
    log("Falha ao atualizar o coletor; a versao atual continuara funcionando", { error: lastUpdateError, failures: updateFailures });
    scheduleUpdateRetry();
    return false;
  } finally {
    checkingUpdate = false;
  }
}

function clearUpdateFailures() {
  updateFailures = 0;
  if (updateRetryTimer) clearTimeout(updateRetryTimer);
  updateRetryTimer = null;
}

// Falha momentanea (rede, servidor reiniciando): tenta de novo em poucos minutos
// em vez de esperar a proxima checagem de hora em hora.
function scheduleUpdateRetry() {
  if (updateRetryTimer || once) return;
  const delay = updateRetryDelayMs(updateFailures, updateIntervalMs);
  updateRetryTimer = setTimeout(() => {
    updateRetryTimer = null;
    try { void checkForUpdate(loadConfig()).catch((error) => log("Falha na nova tentativa de atualizacao", { error: error instanceof Error ? error.message : String(error) })); }
    catch (error) { log("Falha ao preparar nova tentativa de atualizacao", { error: error instanceof Error ? error.message : String(error) }); }
  }, delay);
  log("Nova tentativa de atualizacao agendada", { inMinutes: Math.round(delay / 60_000) });
}

async function finishRemoteCommand(config, id, status, message) {
  const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/commands/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.collectorSecret}` },
    body: JSON.stringify({ status, message })
  });
  if (!response.ok) throw new Error(`Servidor ${response.status} ao concluir comando remoto.`);
}

// A varredura periodica pode comecar enquanto o comando ainda esta sendo
// buscado no servidor; o comando espera ela terminar em vez de ser descartado.
async function waitForScanToFinish() {
  while (running) await new Promise((resolveWait) => setTimeout(resolveWait, 500));
}

async function pollRemoteCommands(config) {
  if (pollingCommands || updateApplying || running) return;
  pollingCommands = true;
  try {
    const query = new URLSearchParams({ sourceCode: config.sourceCode, machineId: config.machineId });
    const response = await fetchWithTimeout(`${config.serverUrl}/v1/collector/commands?${query}`, {
      headers: { authorization: `Bearer ${config.collectorSecret}` }
    });
    if (!response.ok) throw new Error(`Servidor ${response.status} ao consultar comandos remotos.`);
    const payload = await response.json();
    const command = payload?.command;
    if (!command) return;
    log("Comando remoto recebido", { command: command.command, id: command.id });
    if (command.command === "BACKFILL") {
      const period = command.payload && typeof command.payload === "object" ? command.payload : {};
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(period.periodStart)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(period.periodEnd))) {
        await finishRemoteCommand(config, command.id, "FAILED", "Periodo invalido.");
        return;
      }
      await waitForScanToFinish();
      const result = await scan({ periodStart: period.periodStart, periodEnd: period.periodEnd });
      const summary = result
        ? `Periodo ${period.periodStart} a ${period.periodEnd}: ${result.uploaded} XML(s) enviados, ${result.pendingUpload} aguardando novo envio.`
        : "A varredura do periodo falhou; consulte os registros.";
      await finishRemoteCommand(config, command.id, result && result.pendingUpload === 0 ? "COMPLETED" : "FAILED", summary);
      return;
    }
    if (command.command === "SCAN_NOW") {
      await waitForScanToFinish();
      await scan();
      await finishRemoteCommand(config, command.id, "COMPLETED", "Varredura executada.");
      return;
    }
    if (command.command === "UPDATE_NOW") {
      const updating = await checkForUpdate(config);
      await finishRemoteCommand(config, command.id, "COMPLETED", updating ? "Atualizacao baixada e reinicio iniciado." : "O coletor ja esta atualizado.");
      return;
    }
    if (command.command === "RESTART") {
      await finishRemoteCommand(config, command.id, "COMPLETED", "Reinicio solicitado.");
      log("Reinicio remoto solicitado");
      app.relaunch({ args: [`--config=${configPath}`] });
      setTimeout(() => app.exit(0), 500);
      return;
    }
    await finishRemoteCommand(config, command.id, "FAILED", "Comando desconhecido.");
  } catch (error) {
    log("Falha ao processar comando remoto", { error: error instanceof Error ? error.message : String(error) });
  } finally {
    pollingCommands = false;
  }
}

// Sem periodo: varredura normal, so arquivos modificados nos ultimos meses.
// Com periodo (comando BACKFILL): ignora a data do arquivo e filtra pelo mes
// de emissao da chave de acesso, para recuperar notas antigas.
async function scan(backfill = null) {
  if (running) return null;
  running = true;
  let activeConfig = null;
  try {
    const config = loadConfig();
    activeConfig = config;
    const state = loadState();
    state.uploadedHashes ||= {};
    let inspected = 0;
    let eligible = 0;
    let uploaded = 0;
    let pendingUpload = 0;
    const minimumModifiedAt = backfill ? 0 : oldestAcceptedModification(config.monthsBack);
    const fromYearMonth = backfill ? accessKeyYearMonth(backfill.periodStart) : null;
    const toYearMonth = backfill ? accessKeyYearMonth(backfill.periodEnd) : null;
    const inPeriod = (accessKey) => !backfill || (accessKey.slice(2, 6) >= fromYearMonth && accessKey.slice(2, 6) <= toYearMonth);
    const candidates = [...new Set(config.xmlRoots.flatMap((root) => listCandidates(root)))];
    let lastProgressAt = Date.now();
    if (backfill) log("Envio de periodo iniciado", { ...backfill, candidates: candidates.length });
    for (const filePath of candidates) {
      inspected += 1;
      // Um envio de periodo pode levar mais de dez minutos; sem renovar o
      // status, a vigilancia interna reiniciaria o coletor no meio dele.
      if (backfill && Date.now() - lastProgressAt > 60_000) {
        lastProgressAt = Date.now();
        writeStatus({ status: "BACKFILL", ...backfill, inspected, eligible, uploaded, pendingUpload, source: config.sourceLabel });
        await reportHeartbeat(config, { status: "OK", inspected, eligible, uploaded, pendingUpload, error: `Enviando notas de ${backfill.periodStart} a ${backfill.periodEnd}: ${uploaded} enviadas ate agora.` });
      }
      const fileKey = basename(filePath).match(/^(\d{44})-nfe\.xml$/i)?.[1];
      if (fileKey && !inPeriod(fileKey)) continue;
      const stats = statSync(filePath);
      if (stats.size <= 0 || stats.size > 1_500_000 || stats.mtimeMs < minimumModifiedAt) continue;
      const content = readFileSync(filePath);
      const fileHash = createHash("sha256").update(content).digest("hex");
      if (state.uploadedHashes[fileHash]) continue;
      let metadata;
      try { metadata = inspectXml(content.toString("utf8")); }
      catch { continue; }
      if (!metadata || !inPeriod(metadata.accessKey)) continue;
      const belongsToConfiguredCompany = config.emitterCnpjs.includes(metadata.emitterCnpj)
        || config.emitterCnpjs.includes(metadata.recipientCnpj);
      // Evento de cancelamento nao repete o destinatario. Para uma nota de
      // retorno emitida pelo armazem, aceitamos o evento se a nota original
      // ja foi enviada por este coletor.
      const originalWasUploaded = metadata.xmlType === "CANCELLATION"
        && Object.values(state.uploadedHashes).some((entry) => entry && entry.accessKey === metadata.accessKey);
      if (!belongsToConfiguredCompany && !originalWasUploaded) continue;
      eligible += 1;
      try {
        await upload(config, filePath, metadata, content, fileHash);
        state.uploadedHashes[fileHash] = { fileName: basename(filePath), uploadedAt: new Date().toISOString(), accessKey: metadata.accessKey };
        saveState(state);
        uploaded += 1;
      } catch (error) {
        pendingUpload += 1;
        log("Falha ao enviar XML", { file: basename(filePath), error: error instanceof Error ? error.message : String(error) });
      }
    }
    try {
      const documents = await scanDocuments(config, state, {
        minimumModifiedAt,
        inPeriod,
        // Envio de periodo: renova o status como na leitura dos XML (vigilancia).
        onProgress: backfill ? async (partial) => {
          if (Date.now() - lastProgressAt <= 60_000) return;
          lastProgressAt = Date.now();
          writeStatus({ status: "BACKFILL", ...backfill, inspected, eligible: eligible + partial.eligible, uploaded: uploaded + partial.uploaded, pendingUpload, source: config.sourceLabel });
          await reportHeartbeat(config, { status: "OK", inspected, eligible: eligible + partial.eligible, uploaded: uploaded + partial.uploaded, pendingUpload, error: `Enviando PDFs e MDF-e de ${backfill.periodStart} a ${backfill.periodEnd}: ${partial.uploaded} enviados ate agora.` });
        } : null
      });
      eligible += documents.eligible;
      uploaded += documents.uploaded;
      pendingUpload += documents.pending;
    } catch (error) {
      log("Falha ao ler PDFs e MDF-e", { error: error instanceof Error ? error.message : String(error) });
    }
    const currentStatus = { status: pendingUpload ? "PENDING_RETRY" : "OK", inspected, eligible, uploaded, pendingUpload, source: config.sourceLabel, xmlRoot: config.xmlRoot };
    writeStatus(currentStatus);
    // Uma falha isolada na checagem de atualizacao nao deixa o coletor "com erro":
    // so depois de falhas seguidas (a coleta em si continua funcionando).
    const updateError = updateErrorForHeartbeat(lastUpdateError, updateFailures);
    await reportHeartbeat(config, {
      status: updateError ? "ERROR" : currentStatus.status,
      inspected,
      eligible,
      uploaded,
      pendingUpload,
      error: updateError ?? (pendingUpload ? `${pendingUpload} arquivo(s) aguardando novo envio.` : null)
    });
    log(backfill ? "Envio de periodo concluido" : "Varredura concluida", { ...(backfill ?? {}), inspected, eligible, uploaded, pendingUpload });
    return { inspected, eligible, uploaded, pendingUpload };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeStatus({ status: "ERROR", error: message });
    if (activeConfig) {
      await reportHeartbeat(activeConfig, {
        status: "ERROR",
        inspected: 0,
        eligible: 0,
        uploaded: 0,
        pendingUpload: 0,
        error: message
      });
    }
    log("Falha na varredura", { error: message });
  } finally {
    running = false;
  }
}

if (watchdogParentArgument) {
  app.whenReady().then(runRecoveryWatchdog);
} else if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  mkdirSync(portableDir, { recursive: true });
  repairScheduledTaskSettings();
  startRecoveryWatchdog();
  applyConfigMigrations();
  await scan();
  if (once) return app.quit();
  let interval = 60_000;
  let updateInterval = 3600_000;
  try {
    const config = loadConfig();
    interval = config.scanIntervalSeconds * 1000;
    updateInterval = config.updateCheckSeconds * 1000;
    updateIntervalMs = updateInterval;
    await pollRemoteCommands(config);
  } catch {}
  setInterval(() => void scan(), interval);
  setInterval(() => {
    try { void pollRemoteCommands(loadConfig()); } catch (error) { log("Falha ao preparar consulta de comandos", { error: error instanceof Error ? error.message : String(error) }); }
  }, 30_000);
  // Checagem automatica de atualizacao (updateCheckSeconds). Quando ha versao nova,
  // checkForUpdate baixa, valida o hash e reinicia o coletor em segundo plano.
  setInterval(() => {
    try { void checkForUpdate(loadConfig()).catch((error) => log("Falha na checagem automatica de atualizacao", { error: error instanceof Error ? error.message : String(error) })); }
    catch (error) { log("Falha ao preparar checagem de atualizacao", { error: error instanceof Error ? error.message : String(error) }); }
  }, updateInterval);
});

app.on("window-all-closed", (event) => event.preventDefault());

process.on("uncaughtException", (error) => {
  log("Falha inesperada no processo", { error: error instanceof Error ? error.stack || error.message : String(error) });
  process.exit(1);
});

process.on("unhandledRejection", (error) => {
  log("Falha inesperada em tarefa assincrona", { error: error instanceof Error ? error.stack || error.message : String(error) });
});

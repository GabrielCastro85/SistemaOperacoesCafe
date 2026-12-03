const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");

function versionParts(version) {
  return String(version || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference !== 0) return difference > 0 ? 1 : -1;
  }
  return 0;
}

function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function powershellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

// Checagem de atualizacao que falhou (rede caiu, servidor reiniciando): tenta de
// novo em 5, 10, 15... minutos, sem passar do intervalo normal de checagem.
const UPDATE_RETRY_BASE_MS = 5 * 60_000;
// So mostra "com erro" no monitor depois de tantas falhas seguidas (~30 min).
const UPDATE_FAILURES_BEFORE_ERROR = 3;

function updateRetryDelayMs(failures, normalIntervalMs) {
  const interval = Number(normalIntervalMs) > 0 ? Number(normalIntervalMs) : 3600_000;
  return Math.min(interval, UPDATE_RETRY_BASE_MS * Math.max(1, Number(failures) || 1));
}

function updateErrorForHeartbeat(lastError, failures) {
  if (!lastError || (Number(failures) || 0) < UPDATE_FAILURES_BEFORE_ERROR) return null;
  return `Falha na atualizacao automatica: ${lastError}`;
}

module.exports = { compareVersions, powershellLiteral, sha256File, updateErrorForHeartbeat, updateRetryDelayMs, UPDATE_FAILURES_BEFORE_ERROR };

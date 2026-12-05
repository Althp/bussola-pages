export function normalizeRepository(input) {
  const value = String(input || "").trim();
  if (!value) throw new Error("Informe o link do repositório.");

  let owner;
  let repo;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)) {
    [owner, repo] = value.split("/");
  } else {
    let url;
    try { url = new URL(value); } catch { throw new Error("Informe um link válido do GitHub."); }
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com" || url.port || url.username || url.password) {
      throw new Error("Use um link HTTPS de github.com.");
    }
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 2) throw new Error("O link deve apontar diretamente para owner/repository.");
    [owner, repo] = parts;
  }
  repo = repo.replace(/\.git$/i, "");
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo) || owner === "." || owner === ".." || repo === "." || repo === "..") {
    throw new Error("O link contém um nome de repositório inválido.");
  }
  return { owner, repo, fullName: owner + "/" + repo };
}

export function decodeGitHubContent(file) {
  if (!file || file.encoding !== "base64" || typeof file.content !== "string") {
    throw new Error("O arquivo não veio em um formato compatível.");
  }
  const binary = atob(file.content.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function dateInFortaleza(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

const REQUIRED_MODULES = ["tasks", "english", "career", "finance", "focus", "events", "undated_events", "reminders", "maintenance", "verse"];
const SOURCE_IDS = ["ingles", "carreira", "financas"];
const REQUIRED_DEPS = [
  "OBJETIVOS.md", "MODULO.json", "PENDENCIAS.md", "PRIORIDADES.md", "ROTINA.md",
  "estado/MANUTENCAO.json", "estado/LEMBRETES.json", "estado/VERSICULOS_SEMANAIS.json",
  "estado/FONTES.json", "estado/TAREFAS_META.json"
];
const SHA = /^[a-f0-9]{40}$/;

export function validateCache(cache, versionText, tree, today = dateInFortaleza()) {
  if (!cache || cache.schema_version !== 1 || cache.timezone !== "America/Fortaleza" ||
      typeof cache.version !== "string" || cache.version !== String(versionText).trim() ||
      !cache.data || cache.date !== today) {
    throw new Error(cache?.date && cache.date !== today
      ? "O cache não é de hoje. Atualize o repositório de origem e tente novamente."
      : "O cache não passou pela validação de versão, data ou formato.");
  }
  if (!Array.isArray(tree?.tree) || tree.truncated !== false ||
      !cache.central_dependencies || !cache.sources) {
    throw new Error("Não foi possível confirmar a integridade do cache.");
  }
  const hashes = new Map(tree.tree.filter((entry) => entry.type === "blob").map((entry) => [entry.path, entry.sha]));
  if (!REQUIRED_MODULES.every((key) => Object.hasOwn(cache.data, key)) ||
      !SOURCE_IDS.every((key) => SHA.test(cache.sources[key]?.head || "")) ||
      !REQUIRED_DEPS.every((key) => SHA.test(cache.central_dependencies[key] || "")) ||
      !Object.entries(cache.central_dependencies).every(([key, hash]) => SHA.test(hash) && hashes.get(key) === hash)) {
    throw new Error("As referências do cache não correspondem ao repositório atual.");
  }

  const data = cache.data;
  const english = data.english;
  const career = data.career;
  const saved = career?.saved_opportunities;
  const finance = data.finance;
  const verse = data.verse;
  if (!english || !career || !saved || !finance || !verse ||
      !Array.isArray(data.focus) || !Array.isArray(data.events) || !Array.isArray(data.undated_events) ||
      !Number.isFinite(english.goal) || english.goal <= 0 || !Number.isFinite(english.minutes) ||
      english.minutes < 0 || english.remaining !== Math.max(0, english.goal - english.minutes) ||
      ![career.references_us, career.florida, career.other_states].every(Number.isFinite) ||
      career.references_us !== career.florida + career.other_states ||
      ![saved.reserve_count, saved.additional_count, saved.saved_count, saved.total_references].every((n) => Number.isInteger(n) && n >= 0) ||
      saved.saved_count !== saved.reserve_count + saved.additional_count ||
      !Array.isArray(finance.pending_previous_days) ||
      new Set(finance.pending_previous_days).size !== finance.pending_previous_days.length ||
      finance.pending_previous_days.some((value) => typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value >= cache.date) ||
      verse.date !== cache.date || verse.translation !== "KJA") {
    throw new Error("Os indicadores do painel não passaram pela validação.");
  }
  return cache;
}

export function summarizeCache(cache) {
  const data = cache.data;
  return {
    date: cache.date,
    version: cache.version,
    focus: data.focus.slice(0, 8).filter((item) => typeof item === "string"),
    tasks: data.tasks,
    english: data.english,
    career: data.career,
    events: data.events.slice(0, 8).filter((item) => Array.isArray(item)),
    finance: data.finance,
    verse: data.verse
  };
}

import { normalizeRepository, decodeGitHubContent, validateCache, summarizeCache } from "./src/app-core.js";

const CLIENT_ID = window.BUSSOLA_CONFIG?.githubAppClientId || "";
const DEVICE_CODE_URL = "https://github.com/login/device/code";
const TOKEN_URL = "https://github.com/login/oauth/access_token";
const API = "https://api.github.com";
const el = (selector) => document.querySelector(selector);
let accessToken = "";
let polling = false;

function setMessage(message, kind = "") {
  const box = el("#message");
  box.textContent = message;
  box.className = "message" + (kind ? " " + kind : "");
}

function clearDashboard() {
  el("#dashboard").hidden = true;
  el("#metrics").replaceChildren();
  el("#focus-list").replaceChildren();
  el("#events-list").replaceChildren();
  el("#focus-empty").hidden = true;
  el("#events-empty").hidden = true;
  el("#finance-status").textContent = "";
  el("#verse-text").textContent = "";
  el("#verse-source").textContent = "";
  el("#source-meta").textContent = "";
}

function clearSession(message = "Sessão encerrada.") {
  accessToken = "";
  polling = false;
  el("#login-button").textContent = "Entrar com GitHub";
  el("#login-button").disabled = false;
  el("#load-button").disabled = true;
  el("#auth-state").textContent = message;
  el("#device-box").hidden = true;
  el("#device-code").textContent = "";
  el("#repo-input").value = "";
  clearDashboard();
}

function addMetric(label, value, note) {
  const card = document.createElement("article");
  card.className = "metric";
  const title = document.createElement("p");
  title.className = "eyebrow";
  title.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = value;
  const small = document.createElement("span");
  small.textContent = note;
  card.append(title, strong, small);
  el("#metrics").append(card);
}

function renderList(target, items, empty, formatter) {
  target.replaceChildren();
  const rows = Array.isArray(items) ? items : [];
  for (const row of rows) {
    const li = document.createElement("li");
    li.textContent = formatter(row);
    target.append(li);
  }
  empty.hidden = rows.length > 0;
}

function renderPanel(cache, commit, repository) {
  const panel = summarizeCache(cache);
  clearDashboard();
  el("#dashboard").hidden = false;
  el("#panel-title").textContent = repository;
  el("#source-meta").textContent = "Versão " + panel.version + " · " + panel.date + " · commit " + commit.slice(0, 8);
  addMetric("INGLÊS", panel.english.minutes + " / " + panel.english.goal + " min",
    panel.english.remaining + " min restantes");
  addMetric("TAREFAS ATIVAS", panel.tasks.active == null ? "—" : String(panel.tasks.active),
    panel.tasks.mandatory_overdue == null ? "Atrasos indisponíveis" : panel.tasks.mandatory_overdue + " atrasadas");
  addMetric("CARREIRA", panel.career.active == null ? "—" : String(panel.career.active),
    panel.career.saved_opportunities.saved_count + " oportunidades salvas");
  addMetric("AGENDA", String(panel.events.length), "eventos registrados no cache");
  renderList(el("#focus-list"), panel.focus, el("#focus-empty"), (item) => item);
  renderList(el("#events-list"), panel.events, el("#events-empty"),
    (item) => [item[0], item[1]].filter(Boolean).join(" · "));
  const finance = panel.finance;
  el("#finance-status").textContent =
    "Último fechamento: " + (finance.last_closed || "não informado") +
    " · Hoje: " + (finance.current_day_status || "em andamento") +
    " · Dias anteriores pendentes: " + finance.pending_previous_days.length;
  el("#verse-text").textContent = panel.verse.text || "Sem trecho registrado.";
  el("#verse-source").textContent = [panel.verse.reference, panel.verse.translation].filter(Boolean).join(" · ");
}

async function postForm(url, values) {
  const body = new URLSearchParams(values);
  const response = await fetch(url, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    credentials: "omit"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("O GitHub não aceitou a solicitação de autenticação.");
  return payload;
}

async function beginDeviceFlow() {
  if (!CLIENT_ID || CLIENT_ID === "SET_PUBLIC_GITHUB_APP_CLIENT_ID") {
    setMessage("Configure o Client ID público da GitHub App no arquivo config.js.", "error");
    return;
  }
  if (polling) return;
  polling = true;
  el("#login-button").disabled = true;
  el("#auth-state").textContent = "Aguardando autorização no GitHub…";
  setMessage("A autorização do GitHub será aberta em uma nova etapa.");
  try {
    const result = await postForm(DEVICE_CODE_URL, { client_id: CLIENT_ID });
    if (!result.device_code || !result.user_code || !Number.isFinite(result.expires_in)) {
      throw new Error("O GitHub retornou uma resposta de autorização incompleta.");
    }
    el("#device-code").textContent = result.user_code;
    el("#device-box").hidden = false;
    el("#device-link").href = result.verification_uri || "https://github.com/login/device";
    await pollForToken(result);
  } catch (error) {
    setMessage(error.message || "Não foi possível iniciar o login.", "error");
    polling = false;
    el("#login-button").disabled = false;
    el("#auth-state").textContent = "Login não concluído.";
  }
}

async function pollForToken(device) {
  const deadline = Date.now() + device.expires_in * 1000;
  let interval = Math.max(5, Number(device.interval) || 5);
  while (polling && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, interval * 1000));
    if (!polling) return;
    let response;
    try {
      response = await postForm(TOKEN_URL, {
        client_id: CLIENT_ID,
        device_code: device.device_code,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code"
      });
    } catch {
      setMessage("Falha ao consultar a autorização. Verifique a conexão e tente novamente.", "error");
      break;
    }
    if (response.access_token && response.access_token.startsWith("ghu_")) {
      try {
        accessToken = response.access_token;
        polling = false;
        el("#device-box").hidden = true;
        el("#device-code").textContent = "";
        const user = await githubGet("/user");
        el("#login-button").textContent = "Sair de " + user.login;
        el("#login-button").disabled = false;
        el("#load-button").disabled = false;
        el("#auth-state").textContent = "Conectado como " + user.login + " · token mantido só nesta aba";
        setMessage("Login concluído. Informe o repositório que deseja consultar.", "success");
        return;
      } catch {
        clearSession("Não foi possível validar a conta GitHub.");
        setMessage("A sessão não foi validada. Confira a configuração da GitHub App.", "error");
        return;
      }
    }
    if (response.error === "authorization_pending") continue;
    if (response.error === "slow_down") { interval += 5; continue; }
    if (response.error === "access_denied") {
      setMessage("A autorização foi recusada no GitHub.", "error");
      break;
    }
    if (response.error === "expired_token") {
      setMessage("O código expirou. Inicie o login novamente.", "error");
      break;
    }
    setMessage("O GitHub não concluiu a autorização. Tente iniciar o login novamente.", "error");
    break;
  }
  polling = false;
  el("#login-button").disabled = false;
  el("#auth-state").textContent = "Login não concluído.";
  el("#device-box").hidden = true;
  el("#device-code").textContent = "";
}

async function githubGet(path) {
  const response = await fetch(API + path, {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + accessToken,
      "X-GitHub-Api-Version": "2022-11-28"
    },
    cache: "no-store",
    credentials: "omit"
  });
  if (!response.ok) {
    if (response.status === 401) clearSession("A sessão do GitHub expirou. Entre novamente.");
    if (response.status === 403 || response.status === 404) {
      throw new Error("Sem acesso de leitura ao recurso. Confira se a GitHub App está instalada no repositório.");
    }
    throw new Error("O GitHub não conseguiu fornecer os dados solicitados.");
  }
  return response.json();
}

async function readRepository(input) {
  if (!accessToken) throw new Error("Entre com GitHub antes de carregar o repositório.");
  const repository = normalizeRepository(input);
  const meta = await githubGet("/repos/" + encodeURIComponent(repository.owner) + "/" + encodeURIComponent(repository.repo));
  if (!meta || typeof meta.default_branch !== "string" || !meta.default_branch) {
    throw new Error("Não foi possível identificar a branch padrão do repositório.");
  }
  const commits = await githubGet("/repos/" + encodeURIComponent(repository.owner) + "/" +
    encodeURIComponent(repository.repo) + "/commits?sha=" + encodeURIComponent(meta.default_branch) + "&per_page=1");
  const commit = commits?.[0]?.sha;
  if (!/^[a-f0-9]{40}$/i.test(commit || "")) throw new Error("Não foi possível fixar a leitura em um commit.");
  const base = "/repos/" + encodeURIComponent(repository.owner) + "/" + encodeURIComponent(repository.repo);
  const [cacheFile, versionFile, tree] = await Promise.all([
    githubGet(base + "/contents/estado/PAINEL_CACHE.json?ref=" + commit),
    githubGet(base + "/contents/VERSION?ref=" + commit),
    githubGet(base + "/git/trees/" + commit + "?recursive=1")
  ]);
  let cache;
  try { cache = JSON.parse(decodeGitHubContent(cacheFile)); }
  catch { throw new Error("O arquivo do painel não contém JSON válido."); }
  const version = decodeGitHubContent(versionFile);
  validateCache(cache, version, tree);
  return { cache, commit, repository: meta.full_name || repository.fullName };
}

el("#login-button").addEventListener("click", () => {
  if (accessToken) clearSession("Sessão encerrada. Entre novamente para consultar outro repositório.");
  else beginDeviceFlow();
});

el("#repo-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  el("#load-button").disabled = true;
  setMessage("Validando o repositório e o cache…");
  clearDashboard();
  try {
    const result = await readRepository(el("#repo-input").value);
    renderPanel(result.cache, result.commit, result.repository);
    setMessage("Leitura concluída. Nenhum arquivo foi alterado.", "success");
  } catch (error) {
    setMessage(error.message || "Não foi possível carregar este repositório.", "error");
  } finally {
    el("#load-button").disabled = !accessToken;
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && polling) {
    polling = false;
    el("#login-button").disabled = false;
    el("#auth-state").textContent = "Login pausado. Inicie novamente quando voltar.";
    el("#device-box").hidden = true;
    el("#device-code").textContent = "";
  }
});
window.addEventListener("pagehide", () => clearSession("Dados removidos ao sair."));
window.addEventListener("pageshow", (event) => {
  if (event.persisted) clearSession("Entre com GitHub para começar.");
});

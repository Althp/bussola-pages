import { normalizePanelRepository } from "./src/app-core.js";

const API_ORIGIN = new URL(window.BUSSOLA_CONFIG?.apiOrigin || "https://bussola.projetoalyson.workers.dev").origin;
const API = API_ORIGIN + "/api";
const AUTH_MESSAGE = "bussola-pages-auth";
const el = (selector) => document.querySelector(selector);
let accessToken = "";
let login = "";
let expiresAt = 0;
let popup = null;
let popupTimer = 0;
let loginTimeout = 0;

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

function stopPopupWatch() {
  window.clearInterval(popupTimer);
  window.clearTimeout(loginTimeout);
  popupTimer = 0;
  loginTimeout = 0;
  popup = null;
}

function setUnauthenticated(message = "Sessão encerrada.") {
  accessToken = "";
  login = "";
  expiresAt = 0;
  stopPopupWatch();
  el("#login-button").textContent = "Entrar com GitHub";
  el("#login-button").disabled = false;
  el("#load-button").disabled = true;
  el("#auth-state").textContent = message;
  el("#device-box").hidden = true;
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

function renderPanel(payload, repository) {
  const data = payload.data;
  const meta = payload.meta;
  if (!data || !meta) throw new Error("O Worker retornou um painel incompleto.");

  clearDashboard();
  el("#dashboard").hidden = false;
  el("#panel-title").textContent = repository;
  el("#source-meta").textContent = `Versão ${meta.version || "—"} · ${meta.date || "—"} · commit ${(meta.commit || "").slice(0, 8)}`;

  const english = data.english || {};
  const career = data.career || {};
  const events = data.agenda?.events || [];
  const finance = data.finance || {};
  const saved = career.saved_opportunities || {};
  addMetric("INGLÊS", `${english.minutes ?? "—"} / ${english.goal ?? "—"} min`, `${english.remaining ?? "—"} min restantes`);
  addMetric("TAREFAS ATIVAS", career.active == null && data.tasks?.active == null ? "—" : String(data.tasks?.active ?? "—"),
    data.tasks?.overdue == null ? "Atrasos indisponíveis" : `${data.tasks.overdue} atrasadas`);
  addMetric("CARREIRA", career.active == null ? "—" : String(career.active), `${saved.saved_count ?? 0} oportunidades salvas`);
  addMetric("AGENDA", String(events.length), "eventos registrados no cache");

  renderList(el("#focus-list"), data.focus, el("#focus-empty"), (item) => item);
  renderList(el("#events-list"), events, el("#events-empty"), (item) => [item.date, item.title].filter(Boolean).join(" · "));
  el("#finance-status").textContent =
    "Último fechamento: " + (finance.last_closed || "não informado") +
    " · Hoje: " + (finance.current_day_status || "em andamento") +
    " · Dias anteriores pendentes: " + (finance.pending_previous_days ?? "—");
  el("#verse-text").textContent = data.verse?.text || "Sem trecho registrado.";
  el("#verse-source").textContent = [data.verse?.reference, data.verse?.translation].filter(Boolean).join(" · ");
}

function makeNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function beginLogin() {
  if (accessToken) {
    void logout();
    return;
  }
  const nonce = makeNonce();
  const authUrl = new URL(API + "/auth/start");
  authUrl.searchParams.set("client", "pages");
  authUrl.searchParams.set("nonce", nonce);
  popup = window.open(authUrl.toString(), "bussola-github-auth", "popup,width=560,height=720");
  if (!popup) {
    setMessage("O navegador bloqueou a janela de autenticação. Permita pop-ups para este site e tente novamente.", "error");
    return;
  }

  el("#login-button").disabled = true;
  el("#auth-state").textContent = "Aguardando autorização no GitHub…";
  el("#device-box").hidden = false;
  setMessage("Confira o nome da App e autorize a leitura no GitHub.");

  const onMessage = (event) => {
    if (event.origin !== API_ORIGIN || event.source !== popup) return;
    const message = event.data;
    if (!message || message.type !== AUTH_MESSAGE || message.nonce !== nonce) return;
    window.removeEventListener("message", onMessage);
    stopPopupWatch();
    el("#login-button").disabled = false;

    if (message.status !== "authorized" || typeof message.access_token !== "string" || !message.access_token.startsWith("ghu_") || message.login?.toLowerCase() !== "althp") {
      el("#auth-state").textContent = "Login não concluído.";
      el("#device-box").hidden = true;
      const diagnostic = /^[a-z_]{1,40}$/.test(message.error_code || "")
        ? message.error_code
        : message.status === "authorized" ? "authorized_response_invalid" : `oauth_${String(message.status || "unknown").replace(/[^a-z_]/g, "").slice(0, 32)}`;
      const detail = ` (diagnóstico: ${diagnostic})`;
      setMessage(message.status === "denied" ? "A autorização foi recusada ou a conta não é a autorizada." : "O GitHub não concluiu a autorização." + detail + " Tente novamente.", "error");
      return;
    }

    accessToken = message.access_token;
    login = message.login;
    expiresAt = Number(message.expires_at) || 0;
    el("#login-button").textContent = "Sair de " + login;
    el("#load-button").disabled = false;
    el("#device-box").hidden = true;
    el("#auth-state").textContent = "Conectado como " + login + " · sessão mantida só nesta aba";
    setMessage("Login concluído. Informe o link do repositório autorizado.", "success");
  };

  window.addEventListener("message", onMessage);
  popupTimer = window.setInterval(() => {
    if (popup?.closed) {
      window.removeEventListener("message", onMessage);
      stopPopupWatch();
      el("#login-button").disabled = false;
      el("#auth-state").textContent = "Login não concluído.";
      el("#device-box").hidden = true;
      setMessage("A janela do GitHub foi fechada antes da conclusão.", "error");
    }
  }, 500);
  loginTimeout = window.setTimeout(() => {
    window.removeEventListener("message", onMessage);
    stopPopupWatch();
    el("#login-button").disabled = false;
    el("#auth-state").textContent = "Login expirado.";
    el("#device-box").hidden = true;
    setMessage("A autorização expirou. Inicie o login novamente.", "error");
  }, 15 * 60 * 1000);
}

async function apiGet(path) {
  const response = await fetch(API + path, {
    method: "GET",
    headers: { Accept: "application/json", Authorization: "Bearer " + accessToken },
    cache: "no-store",
    credentials: "omit"
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function logout() {
  const token = accessToken;
  el("#login-button").disabled = true;
  setMessage("Encerrando a sessão e limpando o painel…");
  try {
    const response = await fetch(API + "/auth/logout", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      credentials: "omit"
    });
    if (!response.ok) throw new Error("logout_failed");
    setUnauthenticated("Sessão encerrada.");
    setMessage("Token revogado no GitHub e painel limpo.", "success");
  } catch {
    setUnauthenticated("Sessão local encerrada.");
    setMessage("Token removido desta aba. Não foi possível confirmar a revogação no GitHub.", "error");
  }
}

el("#login-button").addEventListener("click", beginLogin);

el("#repo-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!accessToken) {
    setMessage("Entre com GitHub antes de carregar o repositório.", "error");
    return;
  }
  let repository;
  try { repository = normalizePanelRepository(el("#repo-input").value); }
  catch (error) { setMessage(error.message, "error"); return; }

  el("#load-button").disabled = true;
  setMessage("Validando acesso e integridade do painel…");
  clearDashboard();
  try {
    if (expiresAt && Date.now() >= expiresAt) throw new Error("A sessão do GitHub expirou. Entre novamente.");
    const query = new URLSearchParams({ repository });
    const { response, body } = await apiGet("/panel?" + query);
    if (response.status === 401) {
      setUnauthenticated("A sessão do GitHub expirou. Entre novamente.");
      throw new Error("Entre novamente com GitHub para continuar.");
    }
    if (body.state === "stale") throw new Error("O cache do repositório está desatualizado ou inconsistente. Atualize o PERSONAL-OS e tente novamente.");
    if (!response.ok || body.state !== "ready") {
      if (body.error === "repository_unavailable") throw new Error("A conta ou a GitHub App não tem acesso de leitura a esse repositório.");
      throw new Error("O Worker não conseguiu validar o painel. Tente novamente mais tarde.");
    }
    renderPanel(body, repository);
    setMessage("Leitura concluída. Nenhum arquivo foi alterado.", "success");
  } catch (error) {
    setMessage(error.message || "Não foi possível carregar o painel.", "error");
  } finally {
    el("#load-button").disabled = !accessToken;
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearDashboard();
    if (accessToken) setMessage("Painel ocultado enquanto esta aba está em segundo plano.");
  } else if (accessToken && el("#repo-input").value.trim()) {
    el("#repo-form").requestSubmit();
  }
});

window.addEventListener("pagehide", () => {
  accessToken = "";
  login = "";
  expiresAt = 0;
  clearDashboard();
});

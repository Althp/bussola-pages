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
let installPrompt = null;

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
  el("#finance-state").textContent = "AGUARDANDO DADOS";
  el("#finance-meta").textContent = "";
  el("#finance-details").replaceChildren();
  el("#english-details").replaceChildren();
  el("#career-details").replaceChildren();
  el("#english-source-state").textContent = "CACHE VERIFICADO";
  el("#career-source-state").textContent = "CACHE VERIFICADO";
  el("#last-read-at").textContent = "Última leitura: —";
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
  el("#refresh-button").disabled = true;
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

function detailBlock(target, title, content) {
  const block = document.createElement("section");
  block.className = "detail-block";
  const heading = document.createElement("h4");
  heading.textContent = title;
  block.append(heading, content);
  target.append(block);
  return block;
}

function notice(text, kind = "") {
  const node = document.createElement("p");
  node.className = "status-note" + (kind ? " " + kind : "");
  node.textContent = text;
  return node;
}

function detailMetrics(rows) {
  const grid = document.createElement("div");
  grid.className = "detail-metrics";
  for (const [label, value] of rows) {
    const card = document.createElement("div");
    card.className = "detail-metric";
    const name = document.createElement("span");
    name.textContent = label;
    const number = document.createElement("strong");
    number.textContent = value == null || value === "" ? "Não informado" : String(value);
    card.append(name, number);
    grid.append(card);
  }
  return grid;
}

function detailTable(rows, columns, emptyText = "Nenhum registro disponível.") {
  const outer = document.createElement("div");
  outer.className = "table-wrap";
  const items = Array.isArray(rows) ? rows : [];
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty-table";
    empty.textContent = emptyText;
    outer.append(empty);
    return outer;
  }
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const column of columns) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = column.label;
    headerRow.append(cell);
  }
  head.append(headerRow);
  const body = document.createElement("tbody");
  for (const row of items) {
    const tr = document.createElement("tr");
    for (const column of columns) {
      const cell = document.createElement("td");
      const value = typeof column.value === "function" ? column.value(row) : row?.[column.value];
      cell.textContent = value == null || value === "" ? "—" : String(value);
      tr.append(cell);
    }
    body.append(tr);
  }
  table.append(head, body);
  outer.append(table);
  return outer;
}

function money(value, currency) {
  if (value == null || !/^[A-Z]{3}$/.test(currency || "")) return "—";
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value); }
  catch { return `${value} ${currency}`; }
}

function prettyStatus(value) {
  return typeof value === "string" && value ? value.replaceAll("_", " ") : "Não informado";
}

function renderFinance(data) {
  const finance = data.finance_summary || { state: "not_authorized" };
  const target = el("#finance-details");
  target.replaceChildren();
  const states = { ready: "DADOS VERIFICADOS", partial: "DADOS PARCIAIS", not_authorized: "SEM ACESSO", unavailable: "INDISPONÍVEL" };
  el("#finance-state").textContent = states[finance.state] || "STATUS DESCONHECIDO";
  if (finance.state === "not_authorized" || finance.state === "unavailable" || !finance.state) {
    target.append(notice(finance.state === "not_authorized"
      ? "A fonte financeira não está autorizada para leitura nesta sessão."
      : "Não foi possível consultar a fonte financeira agora.", "warning"));
    return;
  }
  el("#finance-meta").textContent = `Competência ${finance.month || "não informada"} · ${finance.counts?.transactions ?? "—"} lançamentos · limite de exibição ${finance.row_limit ?? 200} registros por lista`;
  if (finance.central_reference_match === false) target.append(notice("A fonte financeira mudou desde o registro de integridade. O resumo detalhado foi mantido, mas os indicadores de fechamento não foram conciliados.", "warning"));
  const limited = Object.entries(finance.counts || {}).filter(([,count]) => Number.isFinite(count) && count > (finance.row_limit || 200)).map(([key]) => key);
  if (limited.length) target.append(notice(`Algumas listas atingiram o limite de ${finance.row_limit || 200} linhas: ${limited.join(", ")}.`, "warning"));
  if (Array.isArray(finance.unavailable) && finance.unavailable.length) target.append(notice(`Seções que não puderam ser verificadas: ${finance.unavailable.join(", ")}.`, "warning"));
  if (Array.isArray(finance.warnings)) for (const warning of finance.warnings) target.append(notice(warning, "warning"));

  const currencies = finance.currencies || [];
  detailBlock(target, "Resumo por moeda", detailTable(currencies, [
    { label: "Moeda", value: "currency" },
    { label: "Receitas", value: r => money(r.income, r.currency) },
    { label: "Despesas", value: r => money(r.expenses, r.currency) },
    { label: "Pagamentos de fatura", value: r => money(r.card_payments, r.currency) },
    { label: "Saldo do período", value: r => r.net == null ? "Indisponível" : money(r.net, r.currency) },
    { label: "Ajustes pendentes", value: "unresolved" },
  ]));
  const closure = finance.closure;
  const closeSummary = document.createElement("ul");
  closeSummary.className = "detail-list";
  const closureRows = [
    ["Cobertura do fechamento", closure?.coverage_start ? `${closure.coverage_start} até ${closure.latest_date || finance.month || "—"}` : "Não informado"],
    ["Último dia fechado", closure?.last_closed || "Não informado"],
    ["Status do dia atual", prettyStatus(closure?.latest_status)],
    ["Dias pendentes", closure?.pending_count ?? "Não informado"],
  ];
  for (const [label, value] of closureRows) { const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(String(value)));closeSummary.append(li); }
  detailBlock(target, "Fechamento diário", closeSummary);
  detailBlock(target, "Dias anteriores pendentes", detailTable(closure?.pending, [
    { label: "Data", value: "date" }, { label: "Situação", value: r => prettyStatus(r.status) }, { label: "Registro", value: r => prettyStatus(r.recorded) },
  ]));
  detailBlock(target, "Saldos verificados por conta", detailTable(finance.balances, [
    { label: "Conta", value: "account" }, { label: "Saldo", value: r => money(r.amount, r.currency) }, { label: "Moeda", value: "currency" }, { label: "Data", value: "date" }, { label: "Horário", value: "time" },
  ]));
  detailBlock(target, "Lançamentos do período", detailTable(finance.transactions, [
    { label: "Data", value: "date" }, { label: "Tipo", value: r => prettyStatus(r.type) }, { label: "Categoria", value: "category" }, { label: "Origem", value: "from" }, { label: "Destino", value: "to" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ], "Nenhum lançamento no período disponível."));
  detailBlock(target, "Cartões", detailTable(finance.cards, [
    { label: "Cartão", value: "card" }, { label: "Limite", value: r => money(r.limit, r.currency) }, { label: "Disponível informado", value: r => money(r.available, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) }, { label: "Referência", value: "date" },
  ]));
  detailBlock(target, "Compras no cartão", detailTable(finance.purchases, [
    { label: "Cartão", value: "card" }, { label: "Data", value: "date" }, { label: "Categoria", value: "category" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Parcelas", value: "installments" }, { label: "Origem", value: "origin" }, { label: "Status", value: r => prettyStatus(r.status) },
  ]));
  detailBlock(target, "Faturas", detailTable(finance.invoices, [
    { label: "Cartão", value: "card" }, { label: "Competência", value: "month" }, { label: "Vencimento", value: "due" }, { label: "Total", value: r => money(r.total, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ]));
  detailBlock(target, "Parcelas", detailTable(finance.installments, [
    { label: "Cartão", value: "card" }, { label: "Competência", value: "month" }, { label: "Vencimento", value: "due" }, { label: "Parcela", value: "number" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ]));
}

function renderEnglish(data, meta) {
  const english = data.english || {};
  const target = el("#english-details");
  target.replaceChildren();
  const check = meta.source_checks?.ingles?.state;
  el("#english-source-state").textContent = check === "head_matched" ? "FONTE CONFERIDA" : check === "not_authorized" ? "FONTE SEM ACESSO" : "RESUMO DO CACHE";
  detailBlock(target, "Hoje", detailMetrics([
    ["Minutos registrados", english.minutes], ["Meta diária", english.goal == null ? null : `${english.goal} min`], ["Faltam", english.remaining == null ? null : `${english.remaining} min`], ["Sessões", english.sessions], ["Saldo devedor", english.debt_minutes == null ? null : `${english.debt_minutes} min`], ["Nível registrado", english.level],
  ]));
  const todayNotes = document.createElement("ul");
  todayNotes.className = "detail-list";
  for (const [label,value] of [["Próximo conteúdo",english.next],["Situação do registro",prettyStatus(english.record_status)],["Dia encerrado",english.day_closed == null ? "Não informado" : english.day_closed ? "Sim" : "Não"],["Tempo estimado",english.estimated == null ? "Não informado" : english.estimated ? "Sim" : "Não"]]) {const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(String(value ?? "Não informado")));todayNotes.append(li);}
  detailBlock(target, "Registro e continuidade", todayNotes);
  const previous = english.previous_day || {};
  detailBlock(target, `Dia anterior${previous.date ? ` · ${previous.date}` : ""}`, detailMetrics([
    ["Minutos", previous.minutes == null ? null : `${previous.minutes} min`], ["Sessões", previous.sessions], ["Restantes", previous.remaining == null ? null : `${previous.remaining} min`], ["Tempo estimado", previous.estimated == null ? null : previous.estimated ? "Sim" : "Não"],
  ]));
  target.append(notice("Esta visão usa os indicadores pedagógicos resumidos e validados pelo PERSONAL-OS. O histórico bruto das aulas não é copiado para o Pages."));
}

const CAREER_LABELS = {
  document_requests_draft:"Pedidos de documentos em rascunho", recruiter_query_draft:"Consultas a recrutadores em rascunho", references_reviewed:"Referências revisadas", public_summary_active:"Resumos públicos ativos", no_min_experience:"Oportunidades sem experiência mínima", reserve_investigated:"Reservas investigadas", geographic_exceptions_authorized:"Exceções geográficas autorizadas", complementary_cv_drafts:"Currículos complementares em rascunho", application_drafts_verified:"Candidaturas verificadas", application_drafts_recipient_pending:"Destinatários pendentes", application_drafts_attachments:"Anexos preparados", application_checklists_prepared:"Listas de candidatura preparadas", approved_cvs:"Currículos aprovados", cv_exports:"Exportações de currículo", complementary_cv_reviewed:"Complementares revisados", job_orders_pending_new_preparations:"Vagas aguardando nova preparação"
};

function renderCareer(data, meta) {
  const career = data.career || {};
  const target = el("#career-details");
  target.replaceChildren();
  const check = meta.source_checks?.carreira?.state;
  el("#career-source-state").textContent = check === "head_matched" ? "FONTE CONFERIDA" : check === "not_authorized" ? "FONTE SEM ACESSO" : "RESUMO DO CACHE";
  detailBlock(target, "Visão geral", detailMetrics([
    ["Oportunidades ativas", career.active], ["Empregadores distintos", career.distinct_employers], ["Em preparação", career.preparing_count], ["Entrevistas confirmadas", career.confirmed_interviews], ["Registros formais pendentes", career.formal_registrations_pending], ["Destinatários pendentes", career.application_recipients_pending],
  ]));
  detailBlock(target, "Empresas acompanhadas", detailTable(career.companies, [
    { label: "Empresa", value: "name" }, { label: "Situação registrada", value: r => prettyStatus(r.status) },
  ], "A lista de empresas não está disponível no resumo atual."));
  detailBlock(target, "Candidaturas em preparação", detailTable(career.preparing_companies, [
    { label: "Empresa", value: "name" }, { label: "Etapas", value: r => `${r.steps_done ?? "—"} / ${r.steps_total ?? "—"}` }, { label: "Currículo", value: "cv_version" }, { label: "Status", value: r => prettyStatus(r.status) },
  ], "Nenhuma candidatura em preparação registrada."));
  const visa = career.visa_distribution || {};
  const saved = career.saved_opportunities || {};
  detailBlock(target, "Distribuição e oportunidades salvas", detailMetrics([
    ["Referências nos EUA", career.references_us], ["Flórida", career.florida], ["Outros estados", career.other_states], ["Fora do filtro geográfico", career.reserve_outside_filter], ["H-2B", visa.h2b], ["H-2A", visa.h2a], ["Total salvo", saved.saved_count], ["Referências totais", saved.total_references],
  ]));
  const savedDetails = document.createElement("ul");savedDetails.className="detail-list";
  for (const [label,value] of [["Por estado",saved.by_state],["Por visto",saved.by_visa],["Prioridade proposta",career.reserve_priority_proposed]]) {const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(Array.isArray(value) ? value.join(" · ") || "Não informado" : value ? Object.entries(value).map(([k,v])=>`${k}: ${v}`).join(" · ") : "Não informado"));savedDetails.append(li);}
  detailBlock(target, "Detalhe das oportunidades salvas", savedDetails);
  const returns = career.returns || {};
  detailBlock(target, "Retornos e contatos", detailMetrics([["Humanos",returns.human],["Automáticos",returns.automatic],["Sem resposta",returns.no_reply]]));
  detailBlock(target, "Preparação documental e de candidaturas", detailMetrics(Object.entries(career.additional_metrics || {}).map(([key,value])=>[CAREER_LABELS[key] || key.replaceAll("_"," "),value])));
  if (career.landscaping_english_plan) detailBlock(target, "Plano de inglês para o trabalho", notice(career.landscaping_english_plan));
  const policy = document.createElement("p");policy.textContent=career.first_contact_policy || "Política de primeiro contato não informada.";detailBlock(target,"Política de primeiro contato",policy);
  target.append(notice("O painel mostra indicadores e status autorizados. Currículos e documentos pessoais não são copiados para o Pages."));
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
  renderFinance(data);
  renderEnglish(data, meta);
  renderCareer(data, meta);
  const checkedAt = meta.checked_at ? new Date(meta.checked_at) : new Date();
  el("#last-read-at").textContent = `Última leitura: ${Number.isNaN(checkedAt.valueOf()) ? "agora" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(checkedAt)}`;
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
el("#refresh-button").addEventListener("click", () => el("#repo-form").requestSubmit());
el("#install-button").addEventListener("click", async () => {
  if (!installPrompt) return;
  await installPrompt.prompt();
  const choice = await installPrompt.userChoice;
  installPrompt = null;
  el("#install-button").hidden = choice?.outcome === "accepted";
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  el("#install-button").hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  el("#install-button").hidden = true;
});

if ("serviceWorker" in navigator) {
  const scope = new URL("./", import.meta.url).pathname;
  navigator.serviceWorker.register(new URL("./sw.js", import.meta.url), { scope }).catch(() => {});
}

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
  el("#refresh-button").disabled = true;
  el("#refresh-button").textContent = "Atualizando…";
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
    el("#refresh-button").disabled = !accessToken;
    el("#refresh-button").textContent = "Atualizar painel";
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

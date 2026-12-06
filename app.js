import { normalizePanelRepository, compareVersions, validateReleaseManifest, verifyReleaseFiles, dailyStudy, deriveAlerts, financialSeries, CATALOG_AREAS, catalogState, financeDateFilter, financeCalendar, cardUtilization, accountRegistryView } from "./src/app-core.js?v=__BUSSOLA_VERSION__";

const API_ORIGIN = new URL(window.BUSSOLA_CONFIG?.apiOrigin || "https://bussola.projetoalyson.workers.dev").origin;
const API = API_ORIGIN + "/api";
const AUTH_MESSAGE = "bussola-pages-auth";
const APP_VERSION = "__BUSSOLA_VERSION__";
const el = (selector) => document.querySelector(selector);
let accessToken = "";
let login = "";
let expiresAt = 0;
let popup = null;
let popupTimer = 0;
let loginTimeout = 0;
let installPrompt = null;
let selectedFinanceMonth = "";
let activeTabId = "tab-overview";
const activeSubtabs = new Map();
let requestEpoch = 0;
let pendingRead = null;
const auxiliaryReads = new Set();
const moduleMemory = new Map();
let panelFingerprint = null;
let autoEnabled = false;
let lastReadAt = 0;
let expiryTimer = 0;
const REFRESH_MS = 120_000;
const READ_TIMEOUT_MS = 35_000;

function cancelRead() {
  requestEpoch++;
  pendingRead?.abort();
  pendingRead = null;
  for(const controller of auxiliaryReads)controller.abort();
  auxiliaryReads.clear();
}
function expireSession() {
  setUnauthenticated("A sessão do GitHub expirou. Entre novamente.");
  setMessage("A sessão expirou. Entre novamente com GitHub.","error");
}
function scheduleExpiry() {
  window.clearTimeout(expiryTimer);
  if (!expiresAt || !accessToken) return;
  expiryTimer = window.setTimeout(expireSession, Math.max(0, expiresAt - Date.now()));
}
function retryPanel() {
  if (!accessToken || document.hidden || pendingRead || !autoEnabled) return;
  if (expiresAt && Date.now() >= expiresAt) { expireSession(); return; }
  el("#repo-form").requestSubmit();
}
window.setInterval(retryPanel, REFRESH_MS);
window.addEventListener("online", retryPanel);
const REPO_STORAGE_KEY = "bussola.repository.v1";

// Only the canonical, allowlisted repository URL may be persisted.
function rememberRepository(repository) {
  try {
    const allowed = normalizePanelRepository(repository);
    localStorage.setItem(REPO_STORAGE_KEY, "https://github.com/" + allowed);
  } catch { /* Storage may be disabled by the browser. */ }
}
function restoreRepository() {
  try {
    const saved = localStorage.getItem(REPO_STORAGE_KEY);
    if (saved) el("#repo-input").value = "https://github.com/" + normalizePanelRepository(saved);
  } catch {
    try { localStorage.removeItem(REPO_STORAGE_KEY); } catch {}
  }
}
restoreRepository();

function setMessage(message, kind = "") {
  const box = el("#message");
  box.textContent = message;
  box.className = "message" + (kind ? " " + kind : "");
}

function clearDashboard() {
  panelFingerprint = null;
  moduleMemory.clear();
  el("#catalog-root").replaceChildren();
  el("#timeline-root").replaceChildren();
  el("#notifications").replaceChildren();
  el("#routine-details").replaceChildren();
  el("#dashboard").hidden = true;
  document.body.classList.remove("dashboard-ready");
  selectArea("tab-overview");
  el("#metrics").replaceChildren();
  el("#focus-list").replaceChildren();
  el("#events-list").replaceChildren();
  el("#focus-empty").hidden = true;
  el("#events-empty").hidden = true;
  el("#finance-status").textContent = "";
  el("#finance-state").textContent = "AGUARDANDO DADOS";
  el("#finance-meta").textContent = "";
  el("#finance-month-select").replaceChildren();
  el("#finance-month-select").disabled = true;
  el("#finance-details").replaceChildren();
  el("#english-details").replaceChildren();
  el("#career-details").replaceChildren();
  el("#sync-details").replaceChildren();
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
  cancelRead();
  autoEnabled = false;
  lastReadAt = 0;
  window.clearTimeout(expiryTimer);
  expiryTimer = 0;
  activeSubtabs.clear();
  activeTabId = "tab-overview";
  selectedFinanceMonth = "";
  stopPopupWatch();
  el("#login-button").textContent = "Entrar com GitHub";
  el("#login-button").disabled = false;
  el("#load-button").disabled = true;
  el("#refresh-button").disabled = true;
  el("#refresh-button").textContent = "Atualizar painel";
  el("#auth-state").textContent = message;
  el("#device-box").hidden = true;
  el(".connection-card").hidden = false;
  clearDashboard();
  diagnosed = false;
  el("#about-diagnostic").textContent = "Sessão local encerrada. Verifique a conexão novamente.";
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

// Only presentation state is retained, never source records or credentials.
function createSubtabs(target, area, definitions) {
  const nav = document.createElement("div");
  nav.className = "subtabs";
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", "Seções de " + ({finance:"Finanças",english:"Inglês",career:"Carreira"}[area] || area));
  const panels = {};
  const buttons = [];
  for (const [key, label] of definitions) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = area + "-subtab-" + key;
    button.className = "subtab";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", area + "-subpanel-" + key);
    button.textContent = label;
    const panel = document.createElement("div");
    panel.id = area + "-subpanel-" + key;
    panel.className = "subpanel";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    panel.tabIndex = 0;
    panels[key] = panel;
    buttons.push({key,button});
    nav.append(button);
  }
  const select = (key, focus = false) => {
    if (!Object.hasOwn(panels,key)) key = definitions[0][0];
    activeSubtabs.set(area,key);
    for (const item of buttons) {
      const active = item.key === key;
      item.button.setAttribute("aria-selected",String(active));
      item.button.tabIndex = active ? 0 : -1;
      panels[item.key].hidden = !active;
      if (active && focus) item.button.focus({preventScroll:true});
    }
  };
  for (const [index,{key,button}] of buttons.entries()) {
    button.addEventListener("click",()=>select(key));
    button.addEventListener("keydown",event=>{
      const next=event.key==="ArrowRight"?(index+1)%buttons.length:event.key==="ArrowLeft"?(index-1+buttons.length)%buttons.length:event.key==="Home"?0:event.key==="End"?buttons.length-1:-1;
      if(next>=0){event.preventDefault();select(buttons[next].key,true);}
    });
  }
  target.append(nav,...Object.values(panels));
  select(activeSubtabs.get(area));
  return panels;
}

function financeCurrencyCards(currencies) {
  const wrapper = document.createElement("div");
  wrapper.className = "currency-cards";
  if (!Array.isArray(currencies) || !currencies.length) {
    wrapper.append(notice("Nenhum resumo por moeda disponível."));
    return wrapper;
  }
  for (const currency of currencies) {
    const card = document.createElement("section");
    card.className = "currency-card";
    const label = document.createElement("h5");
    label.textContent = currency.currency || "Moeda não informada";
    const metrics = detailMetrics([
      ["Receitas",money(currency.income,currency.currency)],
      ["Despesas",money(currency.expenses,currency.currency)],
      ["Resultado registrado",currency.net==null?"Indisponível":money(currency.net,currency.currency)],
      ["Pagamentos de fatura",money(currency.card_payments,currency.currency)],
      ["Ajustes pendentes",currency.unresolved]
    ]);
    card.append(label,metrics);
    wrapper.append(card);
  }
  return wrapper;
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
  if (columns.length <= 2) table.classList.add("compact-table");
  else {
    outer.tabIndex = 0;
    outer.setAttribute("role", "region");
    outer.setAttribute("aria-label", "Tabela com rolagem horizontal");
  }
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
      if (typeof value === "number" || /^(Receitas|Despesas|Pagamentos de fatura|Saldo(?: do período)?|Valor|Limite|Disponível informado|Total)$/i.test(column.label)) cell.classList.add("numeric-cell");
      tr.append(cell);
    }
    body.append(tr);
  }
  table.append(head, body);
  outer.append(table);
  if (columns.length <= 2) return outer;
  const container = document.createElement("div");
  const hint = document.createElement("p");
  hint.className = "table-scroll-hint muted";
  hint.textContent = "Deslize a tabela para ver todas as colunas.";
  container.append(hint, outer);
  return container;
}

function filteredTable(rows, columns, emptyText, filterSpecs = [], dateKey = null) {
  const block = document.createElement("div"); block.className = "table-tools";
  const controls = document.createElement("div"); controls.className = "table-filters";
  const search = document.createElement("input"); search.type = "search"; search.placeholder = "Buscar nesta lista"; search.setAttribute("aria-label", "Buscar nesta lista"); controls.append(search);
  const selects = filterSpecs.map(spec => {
    const select = document.createElement("select"); select.setAttribute("aria-label", spec.label);
    const all = document.createElement("option"); all.value = ""; all.textContent = `Todos: ${spec.label.toLowerCase()}`; select.append(all);
    const values = [...new Set((Array.isArray(rows)?rows:[]).map(spec.value).filter(value=>value!=null&&value!=="").map(String))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    for(const value of values){const option=document.createElement("option");option.value=value;option.textContent=value;select.append(option);}
    controls.append(select); return {spec,select};
  });
  const range={from:null,to:null};
  if(dateKey){for(const [key,label] of [["from","Data inicial"],["to","Data final"]]){const input=document.createElement("input");input.type="date";input.setAttribute("aria-label",label);range[key]=input;controls.append(input);}}
  const status = document.createElement("p"); status.className = "table-count muted";
  const host = document.createElement("div");
  const paging = document.createElement("div"); paging.className = "table-paging";
  const pageText = document.createElement("span"); pageText.className = "muted";
  const back = document.createElement("button"); back.className = "button secondary"; back.type = "button"; back.textContent = "Anterior";
  const next = document.createElement("button"); next.className = "button secondary"; next.type = "button"; next.textContent = "Próxima";
  paging.append(back,pageText,next); block.append(controls,status,host,paging);
  let page=0; const perPage=50;
  const update=()=>{
    const source=Array.isArray(rows)?rows:[]; const query=search.value.trim().toLocaleLowerCase("pt-BR");
    const filtered=source.filter(row=>{
      if(query&&!columns.some(column=>String((typeof column.value==="function"?column.value(row):row?.[column.value])??"").toLocaleLowerCase("pt-BR").includes(query)))return false;
      return (!dateKey||financeDateFilter(row?.[dateKey],range.from.value,range.to.value))&&selects.every(({spec,select})=>!select.value||String(spec.value(row))===select.value);
    });
    const pages=Math.max(1,Math.ceil(filtered.length/perPage)); page=Math.min(page,pages-1); const start=page*perPage;
    host.replaceChildren(detailTable(filtered.slice(start,start+perPage),columns,emptyText));
    status.textContent=`${filtered.length} de ${source.length} registros`;
    pageText.textContent=`Página ${page+1} de ${pages}`; back.disabled=page===0; next.disabled=page>=pages-1; paging.hidden=filtered.length<=perPage;
  };
  search.addEventListener("input",()=>{page=0;update();});
  for(const {select} of selects)select.addEventListener("change",()=>{page=0;update();});
  for(const input of Object.values(range))if(input)input.addEventListener("change",()=>{page=0;update();});
  back.addEventListener("click",()=>{page=Math.max(0,page-1);update();}); next.addEventListener("click",()=>{page++;update();});
  update(); return block;
}

function selectArea(tabId, focus = false, scrollToHeading = false) {
  activeTabId=tabId;
  for(const tab of document.querySelectorAll("#area-tabs [role=tab]")){
    const selected=tab.id===tabId;tab.setAttribute("aria-selected",String(selected));tab.tabIndex=selected?0:-1;
    el("#"+tab.getAttribute("aria-controls")).hidden=!selected;
  }
  if(focus) el("#"+tabId)?.focus({preventScroll:true});
  else if(scrollToHeading) el("#dashboard-heading")?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
}

for(const tab of document.querySelectorAll("#area-tabs [role=tab]")){
  tab.addEventListener("click",()=>selectArea(tab.id,false,true));
  tab.addEventListener("keydown",event=>{
    const tabs=[...document.querySelectorAll("#area-tabs [role=tab]")], index=tabs.indexOf(tab);
    const next=event.key==="ArrowRight"?tabs[(index+1)%tabs.length]:event.key==="ArrowLeft"?tabs[(index-1+tabs.length)%tabs.length]:event.key==="Home"?tabs[0]:event.key==="End"?tabs.at(-1):null;
    if(next){event.preventDefault();selectArea(next.id,true);}
  });
}

function money(value, currency) {
  if (value == null || !/^[A-Z]{3}$/.test(currency || "")) return "—";
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value); }
  catch { return `${value} ${currency}`; }
}

function prettyStatus(value) {
  return typeof value === "string" && value ? value.replaceAll("_", " ") : "Não informado";
}


function chartBars(rows, label, series, formatter=String) {
  const block=document.createElement("div");block.className="analytics-chart";
  const valid=rows.filter(row=>series.some(s=>Number.isFinite(row[s.key])));
  if(!valid.length){block.append(notice("Dados numéricos não disponíveis para este gráfico."));return block;}
  const max=Math.max(1,...valid.flatMap(r=>series.map(s=>Math.abs(Number.isFinite(r[s.key])?r[s.key]:0))));
  for(const row of valid){
    const group=document.createElement("div");group.className="chart-group";
    const title=document.createElement("strong");title.textContent=String(row[label]??"—");group.append(title);
    for(const s of series){
      const value=row[s.key];const line=document.createElement("div");line.className="chart-line";
      const name=document.createElement("span");name.textContent=s.label;
      const progress=document.createElement("progress");progress.max=max;progress.value=Number.isFinite(value)?Math.abs(value):0;progress.setAttribute("aria-label",s.label+" "+String(row[label]??""));
      const number=document.createElement("span");number.textContent=Number.isFinite(value)?formatter(value,row):"—";
      line.append(name,progress,number);group.append(line);
    }block.append(group);
  }return block;
}
function auxiliaryButton(target,label,work){
  const button=document.createElement("button");button.className="button secondary";button.type="button";button.textContent=label;
  const result=document.createElement("div");result.className="detail-content";
  button.addEventListener("click",async()=>{
    if(button.disabled||!accessToken||document.hidden||pendingRead)return;
    const token=accessToken,epoch=requestEpoch,controller=new AbortController();
    auxiliaryReads.add(controller);const timer=window.setTimeout(()=>controller.abort(),READ_TIMEOUT_MS);
    button.disabled=true;result.replaceChildren(notice("Consultando fonte privada…"));
    const valid=()=>token===accessToken&&epoch===requestEpoch&&!document.hidden&&target.isConnected&&!controller.signal.aborted;
    try{
      const node=await work(controller.signal,valid);
      if(valid())result.replaceChildren(node);
    }catch{if(valid())result.replaceChildren(notice("Consulta indisponível; dados anteriores não foram substituídos.","warning"));}
    finally{window.clearTimeout(timer);auxiliaryReads.delete(controller);if(target.isConnected){button.disabled=false;if(!valid()&&token===accessToken&&!document.hidden)result.replaceChildren(notice("Consulta interrompida pela atualização. Tente novamente.","warning"));}}
  });
  target.append(button,result);
}
const moduleColumns={
  objectives:["Objetivo","Indicador","Prazo","Situação"],
  assessments:["data","tipo","habilidade","resultado","estimativa_cefr","proxima_acao"],
  saved:["id","uf","visa","status"],
  references:["Empresa / função","Local","Visto","Salário/h","Situação"],
  applications:["name","uf","visa","status","reply","formal_pending","interview_confirmed"],
  goals:["Objetivo","Valor-alvo","Moeda","Prazo","Situação"],
  budget:["Mês","Categoria","Limite proposto","Limite aprovado","Moeda"]
};
const moduleLabels={objectives:"Objetivos registrados",assessments:"Avaliações registradas",saved:"Oportunidades salvas",references:"Referências registradas (não comprovam vaga aberta)",applications:"Candidaturas",goals:"Metas financeiras",budget:"Orçamento"};
function moduleDetails(target,area,expectedHead){
  auxiliaryButton(target,"Consultar detalhes JSON V2.1",async(signal,valid)=>{
    const {response,body}=await apiGet("/details?area="+area,signal);
    if(response.status===401){if(valid())expireSession();throw Error("session");}
    const block=document.createElement("div");block.className="detail-content";
    if(!response.ok||body.contract_version!=="2.1.0"||!Array.isArray(body.modules)){
      block.append(notice("Detalhes V2.1 indisponíveis ou não autorizados. Exibindo a projeção legada quando disponível.","warning"));return block;
    }
    const aligned=typeof expectedHead==="string"&&expectedHead===body.head;
    block.append(notice("Contrato V2.1 · "+(body.state==="ready"?"Verificado":"Cobertura parcial")+" · "+(aligned?"HEAD alinhado ao painel": "HEAD não confirmado pelo painel; leitura independente")+(typeof body.head==="string"?" · "+body.head.slice(0,8):""),aligned&&body.state==="ready"?"":"warning"));
    for(const module of body.modules){
      if(!module||typeof module!=="object")continue;
      block.append(notice(String(module.module)+" · "+String(module.state)+(module.updated_on?" · "+module.updated_on:""),module.state==="available"?"":"warning"));
      for(const [key,columns] of Object.entries(moduleColumns)){
        if(!Array.isArray(module.data?.[key]))continue;
        detailBlock(block,moduleLabels[key],filteredTable(module.data[key],columns.map(col=>({label:col.replaceAll("_"," "),value:col})),"Nenhum registro disponível.",columns.includes("status")?[{label:"status",value:r=>r.status}]:[]));
      }
      if(Number.isFinite(module.data?.document_count))detailBlock(block,"Inventário de documentos",detailMetrics([["Documentos indexados",module.data.document_count]]));
    }
    return block;
  });
}
function monthlyComparison(target,finance){
  const months=[...new Set((Array.isArray(finance.available_months)?finance.available_months:[]).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse();
  if(months.length<2){target.append(notice("A fonte ainda não oferece dois meses para comparação."));return;}
  auxiliaryButton(target,"Comparar até 3 competências recentes",async(signal,valid)=>{
    const selected=months.slice(0,3),summaries=[];
    let unavailable=0;
    for(const month of selected){
      if(!valid())throw Error("cancelled");
      if(month===finance.month){summaries.push(finance);continue;}
      const query=new URLSearchParams({repository:normalizePanelRepository(el("#repo-input").value),month});
      const {response,body}=await apiGet("/panel?"+query,signal);
      if(response.status===401){if(valid())expireSession();throw Error("session");}
      const item=body.data?.finance_summary;
      if(!response.ok||body.state!=="ready"||!item||item.month!==month||!finance.commit||item.commit!==finance.commit||!["ready","partial"].includes(item.state)){unavailable++;continue;}
      summaries.push(item);
    }
    const block=document.createElement("div");block.className="detail-content";
    const groups=financialSeries(summaries);
    for(const [currency,values] of Object.entries(groups)){
      detailBlock(block,"Evolução · "+currency,chartBars(values,"month",[{key:"income",label:"Receitas"},{key:"expenses",label:"Despesas"},{key:"card_payments",label:"Faturas liquidadas"},{key:"net",label:"Resultado (magnitude)"}],v=>money(v,currency)));
    }
    block.append(notice("Comparação dos valores registrados, não do saldo atual. Moedas não são somadas."+(unavailable?" "+unavailable+" competência(s) não puderam ser comparadas no mesmo commit.":""),unavailable?"warning":""));
    return block;
  });
}

const hash40=v=>typeof v==="string"&&/^[a-f0-9]{40}$/.test(v);
const catalogLabels={personal:"PERSONAL-OS",english:"Inglês",career:"Carreira",finance:"Finanças"};
function textLine(value){const p=document.createElement("p");p.className="muted";p.textContent=String(value);return p;}
function catalogRecords(rows, label){
 const allowed=(Array.isArray(rows)?rows:[]).filter(x=>x&&typeof x==="object"&&!Array.isArray(x));
 const keys=[...new Set(allowed.flatMap(r=>Object.keys(r)))].filter(k=>/^[\p{L}\p{N}_ /.-]{1,80}$/u.test(k)).slice(0,30);
 if(!keys.length)return notice("Sem registros exibíveis.");
 return filteredTable(allowed,keys.map(k=>({label:k.replaceAll("_"," "),value:r=>Array.isArray(r[k])?r[k].map(String).join(" · "):r[k]===null||r[k]===undefined?"—":String(r[k])})),"Nenhum registro disponível.",keys.includes("status")?[{label:"status",value:r=>r.status}]:[]);
}
function renderCatalogModule(payload){
 const block=document.createElement("div");block.className="detail-content";
 const data=payload.data||{};
 block.append(notice("Cobertura: "+catalogState(payload.coverage)+" · SHA "+(hash40(payload.sha)?payload.sha:"—")+" · geração "+(payload.updated_on||"—"),payload.coverage==="available"?"":"warning"));
 detailBlock(block,"Inventário",detailMetrics([["Documentos",data.document_count],["Referências sob demanda",data.reference_count]]));
 if(data.metadata_only)block.append(notice("Conteúdo protegido: somente inventário. Não são exibidos corpos de documentos privados."));
 for(const table of Array.isArray(data.tables)?data.tables:[]){
  if(!Array.isArray(table.columns)||!Array.isArray(table.rows))continue;
  const cols=table.columns.slice(0,30);
  detailBlock(block,"Tabela registrada",filteredTable(table.rows,cols.map((c,i)=>({label:String(c),value:r=>r?.[i]})),"Nenhuma linha registrada."));
 }
 if(Array.isArray(data.records)&&data.records.length)detailBlock(block,"Registros",catalogRecords(data.records));
 if(Array.isArray(data.vacancies)&&data.vacancies.length){
  block.append(notice("Menções registradas de vagas, salários e vistos; não comprovam oferta aberta."));
  detailBlock(block,"Dossiês de vagas",catalogRecords(data.vacancies));
 }
 for(const e of Array.isArray(data.entities)?data.entities:[])if(Array.isArray(e?.records)&&e.records.length)detailBlock(block,String(e.kind||"Entidades"),catalogRecords(e.records));
 return block;
}
async function catalogRequest(area,module,signal,valid){
 const query=new URLSearchParams({mode:"catalog",area});
 if(module)query.set("module",module);
 const key=area+"/"+(module||""),prior=moduleMemory.get(key);
 if(module&&module!=="timeline"&&hash40(prior?.sha))query.set("known",prior.sha);
 const {response,body}=await apiGet("/details?"+query,signal);
 if(response.status===401){if(valid())expireSession();throw Error("session");}
 if(!valid())throw Error("cancelled");
 if(!response.ok||!body||typeof body.state!=="string"){moduleMemory.delete(key);return {state:"unavailable"};}
 if(body.state==="unchanged"){
  if(!prior||!hash40(body.sha)||body.sha!==prior.sha){moduleMemory.delete(key);return {state:"invalid"};}
  return {...prior,head:body.head,coverage:body.coverage||prior.coverage,reused:true};
 }
 if(module&&body.state==="ready"&&hash40(body.sha))moduleMemory.set(key,body);
 else if(module)moduleMemory.delete(key);
 return body;
}
function buildCatalog(){
 const root=el("#catalog-root");root.replaceChildren();
 const summary=document.createElement("p");summary.className="muted";summary.textContent="40 módulos previstos nos quatro repositórios. Abra uma área para verificar o manifesto.";
 root.append(summary);
 for(const [area,ids] of Object.entries(CATALOG_AREAS)){
  const section=document.createElement("section");section.className="catalog-section";
  const heading=document.createElement("h4");heading.textContent=catalogLabels[area]+" · "+ids.length+" módulos";section.append(heading);
  auxiliaryButton(section,"Consultar catálogo",async(signal,valid)=>{
   const manifest=await catalogRequest(area,null,signal,valid);
   const block=document.createElement("div");block.className="detail-content";
   if(manifest.state!=="ready"||!Array.isArray(manifest.modules)){
    block.append(notice("Catálogo "+catalogState(manifest.state)+". Se o Worker anterior estiver ativo, use as áreas legadas.","warning"));return block;
   }
   block.append(textLine("Contrato "+(manifest.contract_version||"—")+" · HEAD "+(hash40(manifest.head)?manifest.head:"—")));
   for(const id of ids){
    const spec=manifest.modules.find(x=>x.id===id)||{state:"unavailable"};
    const row=document.createElement("div");row.className="catalog-item";
    const title=document.createElement("strong");title.textContent=id.replaceAll("_"," ");row.append(title,textLine(catalogState(spec.state)+" · "+(spec.source_count??"—")+" fontes"+(hash40(spec.sha)?" · SHA "+spec.sha:"")));
    if(["available","partial","indexed"].includes(spec.state)){
     auxiliaryButton(row,"Abrir módulo",async(s,v)=>{
      const payload=await catalogRequest(area,id,s,v);
      if(payload.state!=="ready")return notice("Módulo "+catalogState(payload.state)+". Dados anteriores descartados.","warning");
      const view=renderCatalogModule(payload);
      if(payload.reused)view.prepend(notice("SHA inalterado: projeção reaproveitada em memória."));
      if(payload.head!==manifest.head)view.prepend(notice("HEAD mudou desde o catálogo; esta leitura foi verificada separadamente.","warning"));
      return view;
     });
    }
    block.append(row);
   }return block;
  });
  root.append(section);
 }
}
function buildTimeline(){
 const root=el("#timeline-root");root.replaceChildren();
 auxiliaryButton(root,"Consultar linha do tempo",async(signal,valid)=>{
  const payload=await catalogRequest("personal","timeline",signal,valid);
  const block=document.createElement("div");block.className="detail-content";
  if(payload.state!=="ready"||!Array.isArray(payload.events)){block.append(notice("Linha do tempo "+catalogState(payload.state)+". Requer acesso às fontes privadas e hashes compatíveis.","warning"));return block;}
  block.append(notice("Cobertura parcial: registros datados, não ações únicas. Eventos programados não equivalem a concluídos.","warning"));
  block.append(textLine("SHA "+(hash40(payload.sha)?payload.sha:"—")+" · "+payload.events.length+" registros"));
  detailBlock(block,"Eventos",filteredTable([...payload.events].sort((a,b)=>String(b.date).localeCompare(String(a.date))),[{label:"Data",value:"date"},{label:"Tipo",value:"kind"},{label:"Registro",value:"title"}],"Nenhum registro.",[{label:"mês",value:r=>r.date?.slice(0,7)},{label:"tipo",value:r=>r.kind}]));
  return block;
 });
}
async function checkLiveBackend(){
 const fields=["#about-live-backend","#about-worker-commit","#about-worker-deploy","#about-worker-capabilities"];
 for(const id of fields)el(id).textContent="Não conferido";
 try{
  const r=await fetch(API+"/version",{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error("version");
  const v=await r.json();compareVersions(v.version,v.version);
  el(fields[0]).textContent="V"+v.version;
  el(fields[1]).textContent=hash40(v.commit)?v.commit:"Não identificado";
  el(fields[2]).textContent=typeof v.deployment_id==="string"?v.deployment_id.slice(0,80):"Não identificado";
  el(fields[3]).textContent=Array.isArray(v.capabilities)?v.capabilities.filter(x=>typeof x==="string").slice(0,20).join(" · "):"Não declaradas";
 }catch{el(fields[0]).textContent="Sem confirmação pública (Worker anterior, CORS ou rede)";}
}

function renderProductivity(data,meta){
  const root=el("#routine-details");root.replaceChildren();
  const tasks=data.tasks||{},maintenance=data.maintenance||{},reminders=data.reminders||{};
  detailBlock(root,"Acompanhamento diário",detailMetrics([["Ativas",tasks.active],["Atrasadas",tasks.overdue],["Dia encerrado",tasks.day_closed==null?null:tasks.day_closed?"Sim":"Não"],["Lembretes",Array.isArray(reminders.items)?reminders.items.length:null]]));
  for(const [label,items] of [["Planejadas hoje",tasks.planned_today],["Concluídas hoje",tasks.closed_today],["Concluídas ontem",tasks.closed_yesterday],["Amanhã",tasks.planned_tomorrow],["Acompanhamentos",tasks.followups],["Sem data",tasks.undated],["Agenda sem data",data.agenda?.undated]]){
    if(!Array.isArray(items))continue;
    const list=document.createElement("ul");list.className="detail-list";
    for(const item of items){const li=document.createElement("li");li.textContent=String(item);list.append(li);}
    if(!items.length){const li=document.createElement("li");li.textContent="Nenhum registro";list.append(li);}
    detailBlock(root,label,list);
  }
  detailBlock(root,"Lembretes registrados",filteredTable(reminders.items,[{label:"Lembrete",value:"title"},{label:"Estado",value:"status"},{label:"Próxima execução",value:"next_run_at"}],"Nenhum lembrete disponível."));
  detailBlock(root,"Manutenção",detailMetrics([["Diária",maintenance.daily],["Semanal",maintenance.weekly],["Mensal",maintenance.monthly],["Trimestral",maintenance.quarterly],["Bloqueio anual",maintenance.annual_blocker]]));
  moduleDetails(root,"routine",meta.commit);
}
function renderNotifications(data,meta){
  const root=el("#notifications");root.replaceChildren();
  const alerts=deriveAlerts(data,meta);
  if(!alerts.length){root.append(notice("Nenhum alerta identificado nos indicadores disponíveis."));return;}
  for(const alert of alerts){
    const row=document.createElement("div");row.className="internal-alert";
    const info=document.createElement("div"),title=document.createElement("strong"),p=document.createElement("p");
    title.textContent=alert.title;p.textContent=alert.detail;info.append(title,p);
    const button=document.createElement("button");button.type="button";button.className="button secondary";button.textContent="Ver área";button.addEventListener("click",()=>selectArea("tab-"+alert.area,false,true));
    row.append(info,button);root.append(row);
  }
}


function financialEmpty(rows,empty="Nenhum registro nesta consulta."){
 return rows===null||rows===undefined?"Dados indisponíveis; não equivale a zero.":empty;
}
function financialCards(rows,fields,empty){
 const root=document.createElement("div");root.className="financial-card-grid";
 if(!Array.isArray(rows)||!rows.length){root.append(notice(financialEmpty(rows,empty),rows==null?"warning":""));return root;}
 for(const r of rows){const card=document.createElement("article");card.className="financial-item";const h=document.createElement("h4");h.textContent=String(r.account||r.card||"Registro");card.append(h,detailMetrics(fields.map(([label,read])=>[label,read(r)])));root.append(card);}
 return root;
}

function financialAccountRegistry(target,finance){
 const view=accountRegistryView(finance),r=finance.account_registry;
 if(!view.complete){
  target.append(notice("Cadastro completo indisponível. Somente observações da competência são exibidas; podem faltar contas. Confira o Worker 0.2.7 e a fonte privada.","warning"));
  detailBlock(target,"Observações disponíveis",financialCards(finance.balances,[["Saldo observado",a=>money(a.amount,a.currency)],["Data",a=>a.date]],"Nenhuma observação registrada."));
  return;
 }
 detailBlock(target,"Cobertura do cadastro",detailMetrics([["Contas cadastradas",r.registered_count],["Com saldo observado",r.observed_count],["Sem observação",r.without_observation_count],["Cache JSON",r.cache_state==="matched"?"Conferido":r.cache_state==="divergent"?"Divergente":"Indisponível"]]));
 if(r.cache_state!=="matched")target.append(notice("Cadastro canônico lido; a projeção JSON não foi confirmada.","warning"));
 target.append(notice("Cadastro atual do HEAD consultado. Observações e histórico da competência "+(r.history_month||finance.month||"—")+". Saldo inicial não é saldo atual; não há consulta bancária em tempo real."));
 const statuses={observed:"Observação registrada",not_recorded:"Sem observação na competência",unavailable:"Histórico indisponível",ambiguous:"Observações ambíguas"};
 detailBlock(target,"Todas as contas cadastradas",financialCards(view.accounts,[
  ["Tipo",a=>a.type],["Moeda",a=>a.currency],["Saldo inicial",a=>money(a.initial_amount,a.currency)],["Referência inicial",a=>a.initial_date],
  ["Saldo observado",a=>a.observation_state==="observed"?money(a.observed_amount,a.currency):"Não informado"],["Data observada",a=>a.observed_date],
  ["Horário observado",a=>a.observed_time],["Cobertura",a=>statuses[a.observation_state]||"Não conferido"],
  ["Observações na competência",a=>a.history_count],["Conciliação declarada",a=>a.reconciliation],["Saldo atual",()=> "Não consultado"]
 ],"Nenhuma conta cadastrada."));
 if(Array.isArray(r.orphan_observations)&&r.orphan_observations.length){
  target.append(notice("Existem observações sem cadastro correspondente; confira os apelidos e moedas na fonte.","warning"));
  detailBlock(target,"Observações sem cadastro",financialCards(r.orphan_observations,[["Saldo observado",a=>money(a.amount,a.currency)],["Data",a=>a.date]],"Sem divergências."));
 }
}

function financialQuality(target,finance){
 const q=finance.quality;
 if(!q){target.append(notice("Auditoria detalhada requer Worker 0.2.6. Dados legados disponíveis.","warning"));return;}
 const names={transactions:"Lançamentos",balances:"Saldos",cards:"Cartões",purchases:"Compras",invoices:"Faturas",installments:"Parcelas",closure:"Fechamentos",account_registry:"Cadastro de contas"};
 const statuses={ready:"Verificado",empty:"Sem registros",unavailable:"Indisponível"};
 const codes={duplicate:"ID duplicado",missing_limits:"Limites não informados",empty:"Sem observações",orphan_card:"Cartão não encontrado no cadastro",balance_reference:"Referência de saldo inconsistente",balance_conflict:"Conflito de saldos",amount:"Valor inválido",date:"Data inválida",status:"Estado inválido",registry_unavailable:"Cadastro indisponível",registry_format:"Formato do cadastro inválido",registry_duplicate:"Conta/moeda duplicada",registry_record:"Registro de conta inválido",registry_amount:"Saldo inicial inválido",registry_cache_divergent:"Cadastro e cache divergem",registry_cache_unavailable:"Cache do cadastro indisponível",accounts_without_observation:"Contas sem observação na competência",unregistered_observation:"Observação sem cadastro",ambiguous_observation:"Observações ambíguas"};
 detailBlock(target,"Qualidade por seção",detailMetrics(Object.entries(q.states||{}).map(([k,v])=>[names[k]||k,statuses[v]||"Não conferido"])));
 if(Array.isArray(q.issues)&&q.issues.length)detailBlock(target,"Ocorrências de auditoria",detailTable(q.issues,[{label:"Seção",value:r=>names[r.section]||r.section},{label:"Ocorrência",value:r=>codes[r.code]||r.code}]));
 target.append(notice("Integridade de arquivos e projeção não equivale a conciliação bancária. A origem não é alterada."));
}
function financialCharts(target,finance){
 const totals=finance.category_totals;
 if(!Array.isArray(totals)){target.append(notice("Categorias indisponíveis nesta versão do backend.","warning"));return;}
 const currencies=[...new Set(totals.map(r=>r.currency).filter(c=>/^[A-Z]{3}$/.test(c)))];
 for(const currency of currencies)for(const [type,label] of [["despesa","Despesas por categoria"],["receita","Receitas por categoria"]]){
  const rows=totals.filter(r=>r.currency===currency&&r.type===type).sort((a,b)=>b.amount-a.amount);
  detailBlock(target,label+" · "+currency,chartBars(rows,"category",[{key:"amount",label:"Valor registrado"}],v=>money(v,currency)));
 }
 for(const currency of [...new Set((finance.daily_flow||[]).map(r=>r.currency))]){
  const days=finance.daily_flow.filter(r=>r.currency===currency).sort((a,b)=>a.date.localeCompare(b.date));
  detailBlock(target,"Fluxo diário · "+currency,chartBars(days,"date",[{key:"income",label:"Receitas"},{key:"expenses",label:"Despesas"},{key:"card_payments",label:"Faturas liquidadas"}],v=>money(v,currency)));
 }
 target.append(notice("Somente lançamentos realizados; transferências internas não são receitas ou despesas."));
}
function financialModule(target,key,finance){
 auxiliaryButton(target,"Consultar "+({compromissos:"compromissos",planejamento:"orçamento e metas"}[key]||key),async(signal,valid)=>{
  const payload=await catalogRequest("finance",key,signal,valid);
  if(payload.state!=="ready")return notice("Fonte "+catalogState(payload.state)+". Nenhum valor foi presumido.","warning");
  const view=renderCatalogModule(payload);
  if(payload.head!==finance.commit)view.prepend(notice("HEAD distinto do resumo financeiro; leitura independente, não conciliada.","warning"));
  return view;
 });
}
function financialCalendarPanel(target,finance){
 const rows=financeCalendar(finance);
 detailBlock(target,"Agenda da competência",filteredTable(rows,[{label:"Data",value:"date"},{label:"Tipo",value:"kind"},{label:"Registro",value:"label"},{label:"Situação",value:"status"}],"Nenhum vencimento datado disponível.",[{label:"tipo",value:r=>r.kind},{label:"situação",value:r=>r.status}],"date"));
 target.append(notice("Dias de vencimento dos cartões são referências cadastrais, não faturas confirmadas. Fechamentos previstos seguem D+1."));
 auxiliaryButton(target,"Consultar vencimentos dos compromissos",async(signal,valid)=>{
  const payload=await catalogRequest("finance","compromissos",signal,valid);
  if(payload.state!=="ready")return notice("Compromissos "+catalogState(payload.state),"warning");
  const view=document.createElement("div");
  const obligations=(payload.data?.entities||[]).filter(e=>e.kind==="compromissos").flatMap(e=>e.records||[]);
  detailBlock(view,"Vencimentos registrados",filteredTable(obligations,[{label:"Descrição",value:"descricao"},{label:"Vencimento",value:"vencimento"},{label:"Recorrência",value:"recorrencia"},{label:"Situação",value:"situacao"}],"Nenhum compromisso registrado."));
  view.append(notice("Datas e recorrências mantidas como texto da fonte; não são transformadas em pagamentos presumidos."));
  return view;
 });
}

function renderFinance(data,meta) {
  const finance = data.finance_summary || { state: "not_authorized" };
  const target = el("#finance-details");
  target.replaceChildren();
  const states = { ready: "DADOS VERIFICADOS", partial: "DADOS PARCIAIS", not_authorized: "SEM ACESSO", unavailable: "INDISPONÍVEL", month_unavailable:"MÊS SEM FONTE", invalid_month:"COMPETÊNCIA INVÁLIDA" };
  el("#finance-state").textContent = states[finance.state] || "STATUS DESCONHECIDO";
  el("#finance-meta").textContent = "";
  const monthSelect=el("#finance-month-select");
  const months=Array.isArray(finance.available_months)?finance.available_months:[];
  monthSelect.replaceChildren();
  for(const month of months){const option=document.createElement("option");option.value=month;option.textContent=month;monthSelect.append(option);}
  if(finance.month&&!months.includes(finance.month)){const option=document.createElement("option");option.value=finance.month;option.textContent=finance.month;monthSelect.append(option);}
  selectedFinanceMonth=finance.month||selectedFinanceMonth;
  monthSelect.value=selectedFinanceMonth;
  monthSelect.disabled=months.length<2;
  if (!["ready","partial"].includes(finance.state)) {
    target.append(notice(finance.state === "not_authorized"
      ? "A fonte financeira não está autorizada para leitura nesta sessão."
      : "Não foi possível consultar a fonte financeira agora.", "warning"));
    return;
  }
  el("#finance-meta").textContent = `Competência ${finance.month || "não informada"} · ${finance.counts?.transactions ?? "—"} lançamentos · listas completas da fonte com páginas de 50 registros`;
  if (finance.central_reference_match === false) target.append(notice("A fonte financeira mudou desde o registro de integridade. O resumo detalhado foi mantido, mas os indicadores de fechamento não foram conciliados.", "warning"));
  if (finance.truncated === true) target.append(notice("Uma ou mais listas foram limitadas pela origem. A consulta sinalizou a limitação.", "warning"));
  if (Array.isArray(finance.unavailable) && finance.unavailable.length) target.append(notice(`Seções que não puderam ser verificadas: ${finance.unavailable.join(", ")}.`, "warning"));
  if (Array.isArray(finance.warnings)) for (const warning of finance.warnings) target.append(notice(warning, "warning"));

  const sections = createSubtabs(target,"finance",[
    ["summary","Resumo"],["accounts","Contas"],["transactions","Lançamentos"],
    ["cards","Cartões"],["invoices","Faturas"],["installments","Parcelas"],["commitments","Compromissos"],["planning","Planejamento"],["calendar","Calendário"],["audit","Auditoria"]
  ]);
  detailBlock(sections.summary,"Resumo por moeda",financeCurrencyCards(finance.currencies));
  for(const [currency,values] of Object.entries(financialSeries([finance])))detailBlock(sections.summary,"Indicadores · "+currency,chartBars(values,"month",[{key:"income",label:"Receitas"},{key:"expenses",label:"Despesas"},{key:"card_payments",label:"Faturas liquidadas"}],v=>money(v,currency)));
  monthlyComparison(sections.summary,finance);
  financialCharts(sections.summary,finance);
  financialAccountRegistry(sections.summary,finance);
  financialModule(sections.commitments,"compromissos",finance);
  financialModule(sections.planning,"planejamento",finance);
  financialCalendarPanel(sections.calendar,finance);
  financialQuality(sections.audit,finance);
  const closure = finance.closure;
  const closeSummary = document.createElement("ul");
  closeSummary.className = "detail-list";
  const closureRows = [
    ["Cobertura do fechamento", closure?.coverage_start ? `${closure.coverage_start} até ${closure.latest_date || finance.month || "—"}` : "Não informado"],
    ["Último dia fechado", closure?.last_closed || "Não informado"],
    ["Status do dia atual", prettyStatus(closure?.latest_status)],
    ["Dias pendentes", closure?.pending_count ?? "Não informado"],
    ["Previstos para hoje",closure?.due_today_count??"Não informado"],["Atrasados",closure?.overdue_count??"Não informado"],
  ];
  for (const [label, value] of closureRows) { const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(String(value)));closeSummary.append(li); }
  detailBlock(sections.summary, "Fechamento diário", closeSummary);
  detailBlock(sections.summary, "Dias anteriores pendentes", detailTable(closure?.pending, [
    { label: "Data", value: "date" }, {label:"Prazo D+1",value:"due"}, { label: "Situação", value: r => prettyStatus(r.status) }, { label: "Registro", value: r => prettyStatus(r.recorded) },
  ]));
  financialAccountRegistry(sections.accounts,finance);
  detailBlock(sections.accounts, "Histórico de saldos na competência", filteredTable(finance.balance_history, [
    { label: "Conta", value: "account" }, { label: "Saldo", value: r => money(r.amount, r.currency) }, { label: "Moeda", value: "currency" }, { label: "Data", value: "date" }, { label: "Horário", value: "time" },
  ],financialEmpty(finance.balance_history),[{label:"conta",value:r=>r.account},{label:"moeda",value:r=>r.currency}],"date"));
  detailBlock(sections.transactions, "Lançamentos do período", filteredTable(finance.transactions, [
    { label: "Data", value: "date" }, { label: "Tipo", value: r => prettyStatus(r.type) }, { label: "Categoria", value: "category" }, { label: "Origem", value: "from" }, { label: "Destino", value: "to" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ], financialEmpty(finance.transactions,"Nenhum lançamento na competência."), [{label:"mês",value:r=>r.date?.slice(0,7)},{label:"conta origem",value:r=>r.from},{label:"conta destino",value:r=>r.to},{label:"categoria",value:r=>r.category},{label:"tipo",value:r=>prettyStatus(r.type)},{label:"moeda",value:r=>r.currency},{label:"status",value:r=>prettyStatus(r.status)}],"date"));
  detailBlock(sections.cards,"Cartões · cadastro atual",financialCards(finance.cards,[["Limite",r=>money(r.limit,r.currency)],["Disponível",r=>money(r.available,r.currency)],["Utilização informada",r=>{const p=cardUtilization(r);return p===null?"Não informada":p.toFixed(1)+"%";}],["Fechamento (dia)",r=>r.closing_day],["Vencimento (dia)",r=>r.due_day],["Referência",r=>r.date]],"Nenhum cartão cadastrado."));
  detailBlock(sections.cards, "Cartões", filteredTable(finance.cards, [
    { label: "Cartão", value: "card" }, { label: "Limite", value: r => money(r.limit, r.currency) }, { label: "Disponível informado", value: r => money(r.available, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) }, { label: "Referência", value: "date" },
  ], financialEmpty(finance.cards), [{label:"status",value:r=>prettyStatus(r.status)}]));
  detailBlock(sections.cards, "Compras no cartão", filteredTable(finance.purchases==null?null:finance.purchases.filter(r=>r.date?.slice(0,7)===finance.month), [
    { label: "Cartão", value: "card" }, { label: "Data", value: "date" }, { label: "Categoria", value: "category" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Parcelas", value: "installments" }, { label: "Origem", value: "origin" }, { label: "Status", value: r => prettyStatus(r.status) },
  ], financialEmpty(finance.purchases,"Nenhuma compra registrada na competência."), [{label:"cartão",value:r=>r.card},{label:"mês",value:r=>r.date?.slice(0,7)},{label:"categoria",value:r=>r.category},{label:"status",value:r=>prettyStatus(r.status)}]));
  detailBlock(sections.invoices, "Faturas", filteredTable(finance.invoices==null?null:finance.invoices.filter(r=>r.month===finance.month), [
    { label: "Cartão", value: "card" }, { label: "Competência", value: "month" }, { label: "Vencimento", value: "due" }, { label: "Total", value: r => money(r.total, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ], financialEmpty(finance.invoices,"Nenhuma fatura registrada na competência."), [{label:"cartão",value:r=>r.card},{label:"mês",value:r=>r.month},{label:"status",value:r=>prettyStatus(r.status)}]));
  detailBlock(sections.installments, "Parcelas", filteredTable(finance.installments==null?null:finance.installments.filter(r=>r.month===finance.month), [
    { label: "Cartão", value: "card" }, { label: "Competência", value: "month" }, { label: "Vencimento", value: "due" }, { label: "Parcela", value: "number" }, { label: "Valor", value: r => money(r.amount, r.currency) }, { label: "Status", value: r => prettyStatus(r.status) },
  ], financialEmpty(finance.installments,"Nenhuma parcela registrada na competência."), [{label:"cartão",value:r=>r.card},{label:"mês",value:r=>r.month},{label:"status",value:r=>prettyStatus(r.status)}]));
}

function renderEnglish(data, meta) {
  const english = data.english || {};
  const target = el("#english-details");
  target.replaceChildren();
  const check = meta.source_checks?.ingles?.state;
  el("#english-source-state").textContent = check === "head_matched" ? "FONTE CONFERIDA" : check === "not_authorized" ? "FONTE SEM ACESSO" : "RESUMO DO CACHE";
  const sections = createSubtabs(target,"english",[["today","Hoje"],["history","Histórico"],["vocabulary","Vocabulário"]]);
  detailBlock(sections.today, "Hoje", detailMetrics([
    ["Minutos registrados", english.minutes], ["Meta diária", english.goal == null ? null : `${english.goal} min`], ["Faltam", english.remaining == null ? null : `${english.remaining} min`], ["Sessões", english.sessions], ["Saldo devedor", english.debt_minutes == null ? null : `${english.debt_minutes} min`], ["Nível registrado", english.level],
  ]));
  if(Number.isFinite(english.goal)&&english.goal>0&&Number.isFinite(english.minutes)){
    const goal=document.createElement("progress");goal.max=english.goal;goal.value=Math.max(0,Math.min(english.goal,english.minutes));goal.setAttribute("aria-label","Progresso da meta diária");
    detailBlock(sections.today,"Progresso da meta diária",goal);
  }
  moduleDetails(sections.today,"english",meta.source_checks?.ingles?.current_head);
  const todayNotes = document.createElement("ul");
  todayNotes.className = "detail-list";
  for (const [label,value] of [["Próximo conteúdo",english.next],["Situação do registro",prettyStatus(english.record_status)],["Dia encerrado",english.day_closed == null ? "Não informado" : english.day_closed ? "Sim" : "Não"],["Tempo estimado",english.estimated == null ? "Não informado" : english.estimated ? "Sim" : "Não"]]) {const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(String(value ?? "Não informado")));todayNotes.append(li);}
  detailBlock(sections.today, "Registro e continuidade", todayNotes);
  const previous = english.previous_day || {};
  detailBlock(sections.today, `Dia anterior${previous.date ? ` · ${previous.date}` : ""}`, detailMetrics([
    ["Minutos", previous.minutes == null ? null : `${previous.minutes} min`], ["Sessões", previous.sessions], ["Restantes", previous.remaining == null ? null : `${previous.remaining} min`], ["Tempo estimado", previous.estimated == null ? null : previous.estimated ? "Sim" : "Não"],
  ]));
  sections.today.append(notice("Esta visão usa os indicadores pedagógicos resumidos e validados pelo PERSONAL-OS. O histórico bruto das aulas não é copiado para o Pages."));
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
  if (check === "not_authorized") target.append(notice("Exibindo o resumo do cache central. A sessão atual não conseguiu conferir a fonte privada de carreira. Os dados não foram revalidados diretamente. Confira os repositórios selecionados na instalação da App BussolaAlyson no GitHub, sem ampliar a permissão de escrita. Depois, encerre a sessão e entre novamente.", "warning"));
  if (check === "not_authorized") {
    const guide = document.createElement("a");
    guide.href = "https://github.com/settings/installations";
    guide.target = "_blank";
    guide.rel = "noopener noreferrer";
    guide.textContent = "Conferir instalações de aplicativos no GitHub";
    guide.className = "button secondary";
    target.append(guide);
  }
  else if (check === "head_changed") target.append(notice("A fonte de carreira mudou desde o último registro central. O resumo abaixo pode estar desatualizado.", "warning"));
  else if (check !== "head_matched") target.append(notice("Não foi possível revalidar a fonte de carreira nesta leitura. Os dados abaixo vêm do cache central.", "warning"));
  const sections = createSubtabs(target,"career",[["summary","Resumo"],["companies","Empresas"],["applications","Candidaturas"],["saved","Oportunidades"],["documents","Documentos"]]);
  detailBlock(sections.summary, "Visão geral", detailMetrics([
    ["Oportunidades ativas", career.active], ["Empregadores distintos", career.distinct_employers], ["Em preparação", career.preparing_count], ["Entrevistas confirmadas", career.confirmed_interviews], ["Registros formais pendentes", career.formal_registrations_pending], ["Destinatários pendentes", career.application_recipients_pending],
  ]));
  detailBlock(sections.companies, "Empresas acompanhadas", filteredTable(career.companies, [
    { label: "Empresa", value: "name" }, { label: "Situação registrada", value: r => prettyStatus(r.status) },
  ], "A lista de empresas não está disponível no resumo atual.", [{label:"situação",value:r=>prettyStatus(r.status)}]));
  detailBlock(sections.applications, "Candidaturas em preparação", filteredTable(career.preparing_companies, [
    { label: "Empresa", value: "name" }, { label: "Etapas", value: r => `${r.steps_done ?? "—"} / ${r.steps_total ?? "—"}` }, { label: "Currículo", value: "cv_version" }, { label: "Status", value: r => prettyStatus(r.status) },
  ], "Nenhuma candidatura em preparação registrada.", [{label:"situação",value:r=>prettyStatus(r.status)}]));
  const visa = career.visa_distribution || {};
  const saved = career.saved_opportunities || {};
  detailBlock(sections.saved, "Distribuição e oportunidades salvas", detailMetrics([
    ["Referências nos EUA", career.references_us], ["Flórida", career.florida], ["Outros estados", career.other_states], ["Fora do filtro geográfico", career.reserve_outside_filter], ["H-2B", visa.h2b], ["H-2A", visa.h2a], ["Total salvo", saved.saved_count], ["Referências totais", saved.total_references],
  ]));
  const savedDetails = document.createElement("ul");savedDetails.className="detail-list";
  for (const [label,value] of [["Por estado",saved.by_state],["Por visto",saved.by_visa],["Prioridade proposta",career.reserve_priority_proposed]]) {const li=document.createElement("li");const strong=document.createElement("strong");strong.textContent=label+": ";li.append(strong,document.createTextNode(Array.isArray(value) ? value.join(" · ") || "Não informado" : value ? Object.entries(value).map(([k,v])=>`${k}: ${v}`).join(" · ") : "Não informado"));savedDetails.append(li);}
  detailBlock(sections.saved, "Detalhe das oportunidades salvas", savedDetails);
  moduleDetails(sections.saved,"career",meta.source_checks?.carreira?.current_head);
  const returns = career.returns || {};
  detailBlock(sections.applications, "Retornos e contatos", detailMetrics([["Humanos",returns.human],["Automáticos",returns.automatic],["Sem resposta",returns.no_reply]]));
  detailBlock(sections.documents, "Preparação documental e de candidaturas", detailMetrics(Object.entries(career.additional_metrics || {}).map(([key,value])=>[CAREER_LABELS[key] || key.replaceAll("_"," "),value])));
  if (career.landscaping_english_plan) detailBlock(sections.documents, "Plano de inglês para o trabalho", notice(career.landscaping_english_plan));
  const policy = document.createElement("p");policy.textContent=career.first_contact_policy || "Política de primeiro contato não informada.";detailBlock(sections.applications,"Política de primeiro contato",policy);
  target.append(notice("O painel mostra indicadores e status autorizados. Currículos e documentos pessoais não são copiados para o Pages."));
}

function renderEnglishHistory(history) {
  const target=el("#english-subpanel-history");
  const vocabulary=el("#english-subpanel-vocabulary");
  const state=history?.state;
  if(state!=="ready"){
    const message=state==="not_authorized"?"O histórico detalhado ainda não está autorizado. O resumo do painel continua disponível.":"Histórico detalhado indisponível nesta leitura; confira a aba Sincronização.";
    target.append(notice(message,"warning"));
    vocabulary.append(notice(message,"warning"));
    return;
  }
  detailBlock(target,"Histórico consolidado",detailMetrics([
    ["Sessões registradas",history.session_count], ["Minutos registrados",history.minutes_total==null?null:`${history.minutes_total} min`], ["Palavras para revisar",history.vocabulary_count], ["Revisões pendentes",history.due_count],
  ]));
  const days=dailyStudy(history.sessions);
  detailBlock(target,"Tempo por dia · últimos 14 dias registrados",chartBars(days.slice(-14),"date",[{key:"minutes",label:"Minutos registrados"}],v=>v+" min"));
  detailBlock(target,"Sessões recentes",filteredTable(history.sessions,[
    {label:"Data",value:"date"},{label:"Sessão",value:"session"},{label:"Duração",value:r=>r.minutes==null?"Não informada":`${r.minutes} min`},{label:"Tema",value:"topic"},
  ],"Nenhuma sessão registrada.",[{label:"mês",value:r=>r.date?.slice(0,7)}]));
  detailBlock(vocabulary,"Indicadores de revisão",detailMetrics([["Itens de vocabulário",history.vocabulary_count],["Revisões pendentes",history.due_count]]));
  detailBlock(vocabulary,"Vocabulário e revisão",filteredTable(history.vocabulary,[
    {label:"Expressão",value:"expression"},{label:"Tradução",value:"translation"},{label:"Situação",value:r=>prettyStatus(r.status)},{label:"Próxima revisão",value:"next_review"},
  ],"Nenhum item de vocabulário registrado.",[{label:"situação",value:r=>prettyStatus(r.status)},{label:"próxima revisão",value:r=>r.next_review}]));
  if(history.unknown_duration_count)target.append(notice(`${history.unknown_duration_count} sessão(ões) não têm duração numérica no registro; o total não representa essas sessões.`,"warning"));
  target.append(notice("O histórico mostra datas, temas, tempos registrados e vocabulário. Respostas, evidências e transcrições integrais não são enviados ao Pages."));
}

function renderSync(meta,data) {
  const target=el("#sync-details");target.replaceChildren();
  const states={head_matched:"Fonte conferida",head_changed:"Fonte atualizada desde o cache",registered_not_rechecked:"Registrada; não reconferida",not_authorized:"Sem acesso autorizado",unavailable:"Indisponível"};
  const rows=[
    ["PERSONAL-OS",meta.integrity==="central_hashes"?"Integridade conferida":"Verificação incompleta",meta.commit?.slice(0,8)||"—"],
    ["Finanças",states[meta.source_checks?.financas?.state]||"Não verificada",data.finance_summary?.month||"—"],
    ["Inglês",states[meta.source_checks?.ingles?.state]||"Não verificada",`${data.english_history?.session_count??"—"} sessões`],
    ["Carreira",states[meta.source_checks?.carreira?.state]||"Não verificada",`${data.career?.active??"—"} oportunidades ativas`],
  ];
  for(const [name,status,detail] of rows){const row=document.createElement("div");row.className="sync-row";const title=document.createElement("strong");title.textContent=name;const value=document.createElement("span");value.textContent=`${status} · ${detail}`;row.append(title,value);target.append(row);}
  for(const [key,label] of [["financas","Finanças"],["ingles","Inglês"],["carreira","Carreira"]]){
    const source=meta.source_checks?.[key]||{};
    const row=document.createElement("div");row.className="sync-row";
    const name=document.createElement("strong");name.textContent=label+" · integridade";
    const detail=document.createElement("span");
    const short=value=>typeof value==="string"&&/^[a-f0-9]{40}$/i.test(value)?value.slice(0,8):"—";
    detail.textContent=(states[source.state]||"Não verificada")+" · cache "+short(source.head)+" · fonte "+short(source.current_head)+" · registro "+(source.verified_on||"—");
    row.append(name,detail);target.append(row);
  }
  const read=document.createElement("p");read.className="muted";read.textContent=`Última leitura: ${meta.checked_at?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date(meta.checked_at)):"não informada"}. Atualização automática a cada 2 minutos em primeiro plano. Você também pode atualizar manualmente.`;target.append(read);
}

function renderPanel(payload, repository) {
  const data = payload.data;
  const meta = payload.meta;
  if (!data || !meta) throw new Error("O Worker retornou um painel incompleto.");

  const selectedTabId = document.getElementById(activeTabId) ? activeTabId : "tab-overview";
  clearDashboard();
  el("#dashboard").hidden = false;
  document.body.classList.add("dashboard-ready");
  el("#panel-title").textContent = repository;
  el("#source-meta").textContent = `Dados PERSONAL-OS ${meta.version || "—"} · ${meta.date || "—"} · commit ${(meta.commit || "").slice(0, 8)}`;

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
  renderFinance(data,meta);
  renderEnglish(data, meta);
  renderCareer(data, meta);
  renderEnglishHistory(data.english_history);
  renderSync(meta,data);
  renderProductivity(data,meta);
  renderNotifications(data,meta);
  buildCatalog();
  buildTimeline();
  selectArea(selectedTabId);
  const checkedAt = meta.checked_at ? new Date(meta.checked_at) : new Date();
  el("#last-read-at").textContent = `Última leitura: ${Number.isNaN(checkedAt.valueOf()) ? "agora" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(checkedAt)}`;
  el(".connection-card").hidden = true;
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
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) { expireSession(); return; }
    scheduleExpiry();
    el("#login-button").textContent = "Sair de " + login;
    el("#load-button").disabled = false;
    el("#device-box").hidden = true;
    el("#auth-state").textContent = "Conectado como " + login + " · sessão mantida só nesta aba";
    setMessage(el("#repo-input").value.trim() ? "Login concluído. Link lembrado neste dispositivo; toque em Carregar painel." : "Login concluído. Informe o link do repositório autorizado.", "success");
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

async function apiGet(path, signal) {
  const response = await fetch(API + path, {
    method: "GET",
    headers: { Accept: "application/json", Authorization: "Bearer " + accessToken },
    cache: "no-store",
    credentials: "omit",
    signal
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function logout() {
  const token = accessToken;
  cancelRead();
  autoEnabled = false;
  window.clearTimeout(expiryTimer);
  accessToken = "";
  clearDashboard();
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
el("#finance-month-select").addEventListener("change",event=>{
  selectedFinanceMonth=event.currentTarget.value;
  if(selectedFinanceMonth)el("#repo-form").requestSubmit();
});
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

// Public release metadata; never send session credentials or store release state.
let latestVersion = null;
let latestManifest = null;
let diagnosed = false;
let checkingRelease = false;
let installingRelease = false;
let serviceRegistration = null;
const appRoot = new URL("./", import.meta.url);
el("#app-version").textContent = "V" + APP_VERSION;
el("#about-local").textContent = "V" + APP_VERSION;
el("#about-cache").textContent = "Shell V" + APP_VERSION;
el("#about-commit").textContent = "__BUSSOLA_COMMIT__".slice(0,12);
function toggleAbout(show) {
  el("#app-about").hidden = !show;
  el("#app-about-button").setAttribute("aria-expanded", String(show));
  if (show) { if(!diagnosed) void diagnoseConnection(); void checkLiveBackend(); }
}
el("#app-about-button").addEventListener("click",()=>toggleAbout(el("#app-about").hidden));
el("#app-about-close").addEventListener("click",()=>toggleAbout(false));
function renderReleaseHistory(manifest) {
  const target=el("#about-history");target.replaceChildren();
  for(const item of manifest.history){
    const section=document.createElement("section"),h=document.createElement("h4"),ul=document.createElement("ul");
    h.textContent="V"+item.version+" · "+item.date;
    for(const note of item.notes){const li=document.createElement("li");li.textContent=note;ul.append(li);}
    section.append(h,ul);target.append(section);
  }
}
async function diagnoseConnection(){
  const button=el("#about-diagnose"),status=el("#about-diagnostic");
  if(button.disabled)return;
  button.disabled=true;diagnosed=true;
  const token=accessToken,epoch=requestEpoch;
  try{
    if(!navigator.onLine){status.textContent="Sem conexão com a internet.";return;}
    status.textContent="Conferindo API e autenticação…";
    const headers={Accept:"application/json"};
    if(token)headers.Authorization="Bearer "+token;
    const response=await fetch(API+"/auth/status",{headers,cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(token!==accessToken||epoch!==requestEpoch){status.textContent="Sessão alterada; verifique novamente.";return;}
    if(!response.ok)throw new Error("api_status");
    const info=await response.json();
    if(info.configured!==true){status.textContent="API acessível, autenticação não configurada.";return;}
    status.textContent=info.authenticated===true?"API acessível; sessão autorizada. Confira as fontes na aba Status.":token?"API acessível; sessão não validada. Entre novamente.":"API acessível; faça login para conferir as fontes privadas.";
  }catch{status.textContent="API indisponível ou conexão bloqueada. Confira a internet e tente novamente.";}
  finally{button.disabled=false;}
}
el("#about-diagnose").addEventListener("click",diagnoseConnection);
function releaseStatus(message, state = "") {
  const node = el("#app-update-state");
  node.textContent = message;
  node.dataset.state = state;
}
async function checkRelease() {
  if (checkingRelease || installingRelease) return;
  checkingRelease = true;
  el("#app-check-button").disabled = true;
  releaseStatus("Verificando versão…");
  try {
    const url = new URL("version.json", appRoot);
    url.searchParams.set("check", String(Date.now()));
    const result = await fetch(url, {
      cache: "no-store", credentials: "omit", redirect: "error",
      signal: AbortSignal.timeout(12000)
    });
    if (!result.ok) throw new Error("release_unavailable");
    const manifest = validateReleaseManifest(await result.json());
    latestManifest = manifest;
    el("#about-remote").textContent = "V" + manifest.version;
    el("#about-backend").textContent = "V" + manifest.backend + " (referência da publicação)";
    el("#about-checked").textContent = new Date().toLocaleString("pt-BR");
    renderReleaseHistory(manifest);
    const comparison = compareVersions(manifest.version, APP_VERSION);
    latestVersion = comparison > 0 ? manifest.version : null;
    el("#app-update-button").hidden = !latestVersion;
    if (comparison > 0) releaseStatus("Nova versão V" + latestVersion + " disponível", "available");
    else if (comparison === 0) releaseStatus("Aplicativo atualizado", "current");
    else releaseStatus("Servidor informa V" + manifest.version + "; versão local é mais recente.", "warning");
    if (serviceRegistration && comparison === 0) void serviceRegistration.update().catch(() => {});
  } catch {
    latestVersion = null;
    latestManifest = null;
    el("#about-remote").textContent = "Não conferida";
    el("#app-update-button").hidden = true;
    releaseStatus("Não foi possível verificar. Tente novamente.", "warning");
  } finally {
    checkingRelease = false;
    el("#app-check-button").disabled = false;
  }
}
async function installRelease() {
  if (installingRelease || checkingRelease || !latestVersion) return;
  if (accessToken && !window.confirm("Atualizar a interface encerra a sessão local. O link será preservado e você poderá entrar novamente. Continuar?")) return;
  const target = latestVersion;
  installingRelease = true;
  el("#app-update-button").disabled = true;
  el("#app-check-button").disabled = true;
  releaseStatus("Preparando V" + target + "…");
  try {
    const manifest = latestManifest;
    if (!manifest || manifest.version !== target) throw new Error("manifest_changed");
    await verifyReleaseFiles(manifest, appRoot);
    const destination = new URL("./", appRoot);
    destination.searchParams.set("app-update", target);
    // Stage the verified shell in the new worker, then activate only on explicit update.
    if ("serviceWorker" in navigator) {
      const registration = serviceRegistration || await navigator.serviceWorker.getRegistration(appRoot.pathname);
      if (registration) {
        await registration.update();
        const wait = registration.waiting || registration.installing;
        if (wait) {
          await new Promise((resolve,reject)=>{
            const timeout=setTimeout(()=>{cleanup();reject(new Error("worker_timeout"));},30000);
            const cleanup=()=>{clearTimeout(timeout);wait.removeEventListener("statechange",changed);navigator.serviceWorker.removeEventListener("controllerchange",changed);};
            function changed(){
              if(wait.state==="redundant"){cleanup();reject(new Error("worker_failed"));}
              else if(wait.state==="activated" && navigator.serviceWorker.controller===wait){cleanup();resolve();}
              else if(wait.state==="installed")wait.postMessage({type:"BUSSOLA_ACTIVATE",version:target});
            }
            wait.addEventListener("statechange",changed);
            navigator.serviceWorker.addEventListener("controllerchange",changed);
            changed();
          });
        } else if (navigator.serviceWorker.controller) {
          // A current active worker must prove it already controls the requested release.
          const active=registration.active;
          if(!active)throw new Error("worker_unavailable");
          const version=await new Promise((resolve,reject)=>{
            const channel=new MessageChannel();
            const timer=setTimeout(()=>{channel.port1.close();reject(new Error("worker_version_timeout"));},5000);
            channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data?.version);};
            active.postMessage({type:"BUSSOLA_VERSION"},[channel.port2]);
          });
          if(version!==target)throw new Error("worker_version_mismatch");
        }
      }
    }
    setUnauthenticated("Interface atualizada. Entre novamente com GitHub.");
    window.location.replace(destination.href);
  } catch {
    releaseStatus("A nova interface ainda não está disponível ou não passou na verificação de integridade. Tente novamente.", "warning");
    installingRelease = false;
    el("#app-update-button").disabled = false;
    el("#app-check-button").disabled = false;
  }
}
el("#app-check-button").addEventListener("click", checkRelease);
el("#app-update-button").addEventListener("click", installRelease);
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register(new URL("sw.js", appRoot), {scope:appRoot.pathname, updateViaCache:"none"})
    .then(registration => {
      serviceRegistration = registration;
      // Migration from older shells: the newly loaded app may already be the waiting worker version.
      if(registration.waiting) registration.waiting.postMessage({type:"BUSSOLA_ACTIVATE",version:APP_VERSION});
      registration.addEventListener("updatefound",()=>{
        const candidate=registration.installing;
        candidate?.addEventListener("statechange",()=>{
          if(candidate.state==="installed")candidate.postMessage({type:"BUSSOLA_ACTIVATE",version:APP_VERSION});
        });
      });
    })
    .catch(() => {});
}
void checkRelease();
window.addEventListener("online", checkRelease);
document.addEventListener("visibilitychange", () => { if (!document.hidden) void checkRelease(); });
window.setInterval(() => { if (!document.hidden) void checkRelease(); }, 300_000);

el("#repo-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!accessToken) {
    setMessage("Entre com GitHub antes de carregar o repositório.", "error");
    return;
  }
  let repository;
  try { repository = normalizePanelRepository(el("#repo-input").value); }
  catch (error) { setMessage(error.message, "error"); return; }

  if (document.hidden) return;
  cancelRead();
  const epoch = requestEpoch;
  const controller = new AbortController();
  pendingRead = controller;
  const timeout = window.setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  const sessionToken = accessToken;
  el("#load-button").disabled = true;
  el("#refresh-button").disabled = true;
  el("#refresh-button").textContent = "Atualizando…";
  setMessage("Validando acesso e integridade do painel…");
  if (el("#dashboard").hidden) clearDashboard();
  try {
    if (expiresAt && Date.now() >= expiresAt) {
      setUnauthenticated("A sessão do GitHub expirou. Entre novamente.");
      setMessage("A sessão do GitHub expirou. Entre novamente.","error");
      return;
    }
    const query = new URLSearchParams({ repository });
    if(selectedFinanceMonth)query.set("month",selectedFinanceMonth);
    const { response, body } = await apiGet("/panel?" + query, controller.signal);
    if (epoch !== requestEpoch || accessToken !== sessionToken || document.hidden) return;
    if (response.status === 401) {
      setUnauthenticated("A sessão do GitHub expirou. Entre novamente.");
      setMessage("Entre novamente com GitHub para continuar.","error");
      return;
    }
    if (body.state === "stale") throw new Error("O cache do repositório está desatualizado ou inconsistente. Atualize o PERSONAL-OS e tente novamente.");
    if (!response.ok || body.state !== "ready") {
      if (body.error === "repository_unavailable") throw new Error("A conta ou a GitHub App não tem acesso de leitura a esse repositório.");
      throw new Error("O Worker não conseguiu validar o painel. Tente novamente mais tarde.");
    }
    const {checked_at,...stableMeta}=body.meta||{};
    const fingerprint=JSON.stringify([stableMeta,body.data]);
    if(panelFingerprint!==fingerprint||el("#dashboard").hidden){renderPanel(body, repository);panelFingerprint=fingerprint;}
    else {const stamp=new Date(checked_at||Date.now());el("#last-read-at").textContent="Última leitura: "+(Number.isNaN(stamp.valueOf())?"agora":stamp.toLocaleString("pt-BR"));}
    rememberRepository(repository);
    lastReadAt = Date.now();
    autoEnabled = true;
    setMessage("Leitura conferida. Atualização automática a cada 2 minutos.", "success");
  } catch (error) {
    if (epoch === requestEpoch && accessToken === sessionToken && !document.hidden) {
      const priorTab = activeTabId;
      clearDashboard();
      activeTabId = priorTab;
      el(".connection-card").hidden = false;
      const reason = controller.signal.aborted ? "Tempo limite da conexão." : error.message || "Falha de conexão.";
      const last = lastReadAt ? " Última leitura válida: " + new Date(lastReadAt).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}) + "." : "";
      setMessage("DADOS INDISPONÍVEIS — painel anterior ocultado. " + reason + last + " Tente carregar novamente.", "error");
    }
  } finally {
    window.clearTimeout(timeout);
    if (epoch === requestEpoch) {
      pendingRead = null;
      el("#load-button").disabled = !accessToken;
      el("#refresh-button").disabled = !accessToken;
      el("#refresh-button").textContent = "Atualizar painel";
    }
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    cancelRead();
    const priorTab = activeTabId;
    clearDashboard();
    activeTabId = priorTab;
    el(".connection-card").hidden = false;
    if (accessToken) {
      el("#load-button").disabled = false;
      setMessage("Painel ocultado enquanto esta aba está em segundo plano.");
    }
  } else if (accessToken && expiresAt && Date.now() >= expiresAt) {
    expireSession();
  } else {
    retryPanel();
  }
});

window.addEventListener("pagehide", () => {
  setUnauthenticated("Sessão local encerrada. Entre novamente.");
  setMessage("");
});

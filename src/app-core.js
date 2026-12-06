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

export function normalizePanelRepository(input) {
  const repository = normalizeRepository(input);
  if (repository.fullName.toLowerCase() !== "althp/personal-os") {
    throw new Error("Este painel está autorizado a ler Althp/PERSONAL-OS.");
  }
  return "Althp/PERSONAL-OS";
}

export function compareVersions(left, right) {
  const parse = value => {
    if (typeof value !== "string" || !/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(value)) throw new Error("Versão inválida");
    return value.split(".").map(Number);
  };
  const a = parse(left), b = parse(right);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return Math.sign(a[i] - b[i]);
  return 0;
}

export const RELEASE_FILES = Object.freeze(["index.html","styles.css","app.js","config.js","manifest.webmanifest","src/app-core.js","assets/icon-192.png","assets/icon-512.png","assets/icon.svg","sw.js"]);
export function validateReleaseManifest(manifest) {
  if(!manifest||compareVersions(manifest.version,manifest.version)!==0||compareVersions(manifest.backend,manifest.backend)!==0)throw new Error("Manifesto inválido");
  const keys=Object.keys(manifest.files||{});
  if(keys.length!==RELEASE_FILES.length||!RELEASE_FILES.every(path=>Object.hasOwn(manifest.files,path)&&/^[a-f0-9]{64}$/.test(manifest.files[path])))throw new Error("Arquivos da versão inválidos");
  if(!Array.isArray(manifest.history)||manifest.history.length>30||manifest.history[0]?.version!==manifest.version||!manifest.history.every(entry=>typeof entry.version==="string"&&compareVersions(entry.version,entry.version)===0&&/^\d{4}-\d{2}-\d{2}$/.test(entry.date)&&Array.isArray(entry.notes)&&entry.notes.length<=20&&entry.notes.every(note=>typeof note==="string"&&note.length<=500)))throw new Error("Histórico inválido");
  return manifest;
}
export async function verifyReleaseFiles(manifest,root,read=fetch) {
  validateReleaseManifest(manifest);
  await Promise.all(RELEASE_FILES.map(async path=>{
    const url=new URL(path,root);url.searchParams.set("verify",manifest.version);
    const response=await read(url,{cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw new Error("Arquivo indisponível: "+path);
    const bytes=await response.arrayBuffer();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
    if(digest!==manifest.files[path])throw new Error("Integridade inválida: "+path);
  }));
}

export function dailyStudy(sessions){
 const map=new Map();
 for(const row of Array.isArray(sessions)?sessions:[]){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row?.date||"")||!Number.isFinite(row.minutes)||row.minutes<0)continue;
  map.set(row.date,(map.get(row.date)||0)+row.minutes);
 }
 return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([date,minutes])=>({date,minutes}));
}
export function financialSeries(summaries){
 const result=Object.create(null);
 for(const item of Array.isArray(summaries)?summaries:[]){
  if(!/^\d{4}-\d{2}$/.test(item?.month||"")||!["ready","partial"].includes(item.state))continue;
  for(const row of Array.isArray(item.currencies)?item.currencies:[]){
   if(!/^[A-Z]{3}$/.test(row?.currency||""))continue;
   const record={month:item.month};
   for(const key of ["income","expenses","card_payments","net"])record[key]=Number.isFinite(row[key])?row[key]:null;
   if(row.unresolved>0)record.net=null;
   (result[row.currency]??=[]).push(record);
  }
 }
 for(const rows of Object.values(result))rows.sort((a,b)=>a.month.localeCompare(b.month));
 return result;
}
export function deriveAlerts(data={},meta={}){
 const result=[];
 const add=(area,title,detail)=>result.push({area,title,detail});
 const positive=n=>Number.isFinite(n)&&n>0;
 if(positive(data.tasks?.overdue))add("routine","Tarefas em atraso",data.tasks.overdue+" tarefa(s) obrigatória(s) em atraso.");
 if(positive(data.finance?.pending_previous_days))add("finance","Fechamento D+1",data.finance.pending_previous_days+" dia(s) anterior(es) pendente(s). O dia corrente não é considerado atraso.");
 if(positive(data.english?.remaining))add("english","Meta de inglês",data.english.remaining+" minuto(s) restantes na meta diária.");
 if(positive(data.english_history?.due_count))add("english","Revisões pendentes",data.english_history.due_count+" item(ns) para revisar.");
 if(positive(data.career?.formal_registrations_pending))add("career","Candidaturas",data.career.formal_registrations_pending+" registro(s) formal(is) pendente(s).");
 for(const [key,label] of [["financas","Finanças"],["ingles","Inglês"],["carreira","Carreira"]]){
  const state=meta.source_checks?.[key]?.state;
  if(["head_changed","not_authorized","unavailable","registered_not_rechecked"].includes(state))add("sync",label+" · fonte",state==="head_changed"?"Fonte mudou desde o registro central.":state==="not_authorized"?"Acesso não autorizado nesta sessão.":"Fonte ainda não reconferida.");
 }
 return result;
}

export const CATALOG_AREAS=Object.freeze({
 personal:Object.freeze(["painel","financas","ingles","carreira","tarefas","agenda","rotina","objetivos","projetos","biblia","historico","memoria","decisoes","auditoria","melhorias","sistema"]),
 english:Object.freeze(["aulas","sessoes","vocabulario","desempenho","dificuldades","banco_horas","revisoes"]),
 career:Object.freeze(["vagas","candidaturas","curriculos","documentos","historico","estrategia","dossies"]),
 finance:Object.freeze(["contas","saldos","lancamentos","cartoes","faturas","parcelas","compromissos","fechamentos","historico","planejamento"])
});
export function catalogState(state){
 return ({ready:"Conferido",available:"Disponível",partial:"Parcial",indexed:"Somente indexado",stale:"Divergente",not_authorized:"Sem autorização",unsupported:"Contrato não suportado",invalid:"Inválido",unchanged:"SHA inalterado",unavailable:"Indisponível"})[state]||"Não conferido";
}

export function financeDateFilter(date,from,to){
 if(!from&&!to)return true;
 return typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&(!from||date>=from)&&(!to||date<=to);
}
export function cardUtilization(card){
 const {limit,available}=card||{};
 if(!Number.isFinite(limit)||limit<=0||!Number.isFinite(available)||available<0||available>limit)return null;
 return (limit-available)/limit*100;
}
export function financeCalendar(finance={}){
 const rows=[],month=finance.month;
 const add=(date,kind,label,status)=>{if(typeof date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(date))rows.push({date,kind,label,status:status||"Não informado"});};
 for(const r of finance.invoices||[])if(r.month===month)add(r.due,"Fatura",r.card,r.status);
 for(const r of finance.installments||[])if(r.month===month)add(r.due,"Parcela",r.card+" · "+(r.number??"—"),r.status);
 for(const r of finance.closure?.pending||[])add(r.due,"Fechamento D+1",r.date,r.status);
 if(finance.closure?.latest_status==="em andamento"&&/^\d{4}-\d{2}-\d{2}$/.test(finance.closure.latest_date||"")){
  const d=new Date(Date.parse(finance.closure.latest_date)+86400000);
  if(Number.isFinite(d.valueOf()))add(d.toISOString().slice(0,10),"Fechamento D+1",finance.closure.latest_date,"programado");
 }
 return rows.sort((a,b)=>a.date.localeCompare(b.date));
}

export function accountRegistryView(finance={}){
 const r=finance.account_registry;
 const complete=r?.state==="ready"&&Array.isArray(r.accounts)&&Number.isInteger(r.registered_count)&&r.registered_count===r.accounts.length;
 return {complete,accounts:complete?r.accounts:[]};
}

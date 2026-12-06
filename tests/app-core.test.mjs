import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeRepository, normalizePanelRepository } from "../src/app-core.js";

test("normaliza links HTTPS e owner/repository", () => {
  assert.deepEqual(normalizeRepository("owner/repo"), { owner: "owner", repo: "repo", fullName: "owner/repo" });
  assert.deepEqual(normalizeRepository("https://github.com/Owner/Private-Repo.git"), {
    owner: "Owner", repo: "Private-Repo", fullName: "Owner/Private-Repo"
  });
});

test("rejeita hosts, protocolos e caminhos fora de GitHub owner/repository", () => {
  for (const input of [
    "http://github.com/owner/repo",
    "https://github.com.evil.example/owner/repo",
    "https://example.com/owner/repo",
    "https://github.com/owner/repo/tree/main",
    "https://user:pass@github.com/owner/repo"
  ]) assert.throws(() => normalizeRepository(input));
});

test("permite somente o repositório privado configurado para o painel", () => {
  assert.equal(normalizePanelRepository("https://github.com/Althp/PERSONAL-OS"), "Althp/PERSONAL-OS");
  assert.equal(normalizePanelRepository("althp/personal-os"), "Althp/PERSONAL-OS");
  assert.throws(() => normalizePanelRepository("owner/other"), /autorizado a ler/);
});

test("PWA tem manifesto instalável e ícones PNG nos tamanhos exigidos", () => {
  const manifest=JSON.parse(readFileSync(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
  assert.equal(manifest.start_url,"./");
  assert.equal(manifest.scope,"./");
  assert.equal(manifest.display,"standalone");
  for(const size of [192,512]){
    const icon=manifest.icons.find(item=>item.sizes===`${size}x${size}`);
    assert.ok(icon,`ícone ${size}x${size} ausente`);
    const png=readFileSync(new URL(`../${icon.src.slice(2)}`,import.meta.url));
    assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
});

test("service worker mantém cache limitado ao shell estático e não atende APIs externas", () => {
  const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
  assert.match(sw,/bussola-pages-shell-v/);
  assert.match(sw,/request\.method !== "GET"/);
  assert.match(sw,/url\.origin !== self\.location\.origin/);
  assert.match(sw,/request\.mode === "navigate"/);
  assert.match(sw,/SHELL_FILES\.some/);
  assert.doesNotMatch(sw,/localStorage|sessionStorage|Authorization|finance_summary/);
});

test("áreas do painel estão separadas em abas acessíveis sem IDs duplicados",()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  const css=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
  const tabs=[...html.matchAll(/<button[^>]+role="tab"[^>]+aria-label="([^"]+)"[^>]+aria-controls="([^"]+)"/g)];
  assert.deepEqual(tabs.map(([,label,target])=>[label,target]),[
    ["Visão geral","overview-area"],["Finanças","finance-area"],["Inglês","english-area"],["Carreira","career-area"],["Rotina e agenda","routine-area"],["Sincronização","sync-area"]
  ]);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>id);
  assert.equal(new Set(ids).size,ids.length,"IDs HTML devem ser únicos");
  assert.match(app,/ArrowRight/);assert.match(app,/ArrowLeft/);assert.match(app,/perPage=50/);assert.match(app,/Buscar nesta lista/);
  assert.match(css,/@media\(max-width:900px\)[\s\S]*?position:fixed[\s\S]*?bottom:0/);
  assert.match(css,/\.table-tools\{[^}]*min-width:0/);
  assert.match(css,/\.table-filters\{[^}]*min-width:0/);
  assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/\.table-filters input\{[^}]*max-width:100%/);
  assert.match(css,/body\.dashboard-ready\{padding-bottom:/);
  assert.match(css,/\.message:empty\{display:none\}/);
  assert.match(app,/classList\.add\("dashboard-ready"\)/);assert.match(app,/classList\.remove\("dashboard-ready"\)/);
  assert.match(app,/\.connection-card"\)\.hidden = true/);assert.match(app,/\.connection-card"\)\.hidden = false/);
  assert.match(app,/if \(el\("#dashboard"\)\.hidden\) clearDashboard\(\)/);
});

test("tabelas e controles ficam contidos no painel responsivo",()=>{
  const css=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
  const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  assert.match(css,/\.detail-content,\.table-tools\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css,/\.table-wrap table\.compact-table\{min-width:0/);
  assert.match(css,/td\.numeric-cell\{white-space:nowrap/);
  assert.match(css,/\.shell\{width:100%\}/);
  assert.match(app,/columns\.length <= 2/);
  assert.match(app,/Deslize a tabela para ver todas as colunas/);
  assert.match(app,/classList\.add\("numeric-cell"\)/);
  assert.match(app,/Os dados não foram revalidados diretamente/);
});

test("subabas e cartões preservam os dados e estado de seleção",()=>{
  const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  const css=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
  assert.match(app,/createSubtabs\(target,"finance"/);
  assert.match(app,/createSubtabs\(target,"english"/);
  assert.match(app,/createSubtabs\(target,"career"/);
  assert.match(app,/financeCurrencyCards\(finance.currencies\)/);
  assert.match(app,/activeSubtabs\.clear\(\)/);
  assert.match(css,/\.subpanel\[hidden\]\{display:none\}/);
  assert.match(app,/epoch !== requestEpoch \|\| accessToken !== sessionToken \|\| document.hidden/);
});

test("somente o link autorizado é persistido e o zoom acidental é limitado",()=>{
  const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const css=readFileSync(new URL("../styles.css",import.meta.url),"utf8");
  assert.equal([...app.matchAll(/localStorage\.setItem\(/g)].length,1);
  assert.match(app,/localStorage\.setItem\(REPO_STORAGE_KEY, "https:\/\/github\.com\/" \+ allowed\)/);
  assert.match(app,/normalizePanelRepository\(saved\)/);
  assert.match(app,/renderPanel\(body, repository\)/);
  assert.match(app,/rememberRepository\(repository\)/);
  assert.match(html,/maximum-scale=1, user-scalable=no/);
  assert.match(css,/touch-action:pan-x pan-y/);
  assert.doesNotMatch(app,/sessionStorage\.setItem/);
});

test("atualização automática só em primeiro plano e falhas ocultam dados anteriores",()=>{
  const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  assert.match(app,/REFRESH_MS = 120_000/);
  assert.match(app,/READ_TIMEOUT_MS = 35_000/);
  assert.match(app,/document\.hidden \|\| pendingRead \|\| !autoEnabled/);
  assert.match(app,/pendingRead\?\.abort\(\)/);
  assert.match(app,/DADOS INDISPONÍVEIS/);
  assert.match(app,/window\.setTimeout\(expireSession/);
  assert.match(app,/signal:?[\s,\n]/);
  assert.doesNotMatch(app,/\.innerHTML\s*=/);
});
test("cache offline rejeita consultas e navegação fora do shell",()=>{
  const sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
  assert.match(sw,/assetURL\(path,scope\)===url\.href/);
  assert.match(sw,/if \(!cacheable\) return/);
  assert.match(sw,/request\.mode === "navigate" && \[/);
  assert.match(sw,/cache: "no-store"/);
});


test("build deriva a versão de package.json e valida todos os hashes",async()=>{
  const {compareVersions,validateReleaseManifest,RELEASE_FILES,verifyReleaseFiles}=await import("../src/app-core.js");
  const {createHash}=await import("node:crypto");
  const version=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).version;
  const read=path=>readFileSync(new URL("../_site/"+path,import.meta.url));
  const manifest=validateReleaseManifest(JSON.parse(read("version.json")));
  assert.equal(manifest.version,version);
  assert.ok(read("index.html").toString().includes('name="bussola-version" content="'+version+'"'));
  assert.ok(read("app.js").toString().includes('const APP_VERSION = "'+version+'"'));
  assert.ok(read("sw.js").toString().includes('const VERSION = "'+version+'"'));
  for(const path of RELEASE_FILES)assert.equal(manifest.files[path],createHash("sha256").update(read(path)).digest("hex"));
  assert.equal(compareVersions("1.10.0","1.2.9"),1);
  assert.throws(()=>compareVersions("1.2.0<script>","1.2.0"));
  assert.throws(()=>validateReleaseManifest({...manifest,files:{...manifest.files,"../private.json":"a".repeat(64)}}));
  const root=new URL("https://example.test/");
  await verifyReleaseFiles(manifest,root,async url=>new Response(read(url.pathname.slice(1))));
  await assert.rejects(verifyReleaseFiles(manifest,root,async url=>new Response(url.pathname==="/app.js"?"corrupted":read(url.pathname.slice(1)))),/Integridade inválida/);
});

test("analytics avoid mixing currencies, unknown values and current-day closure",async()=>{
 const {dailyStudy,financialSeries,deriveAlerts}=await import("../src/app-core.js");
 assert.deepEqual(dailyStudy([{date:"2099-01-01",minutes:10},{date:"2099-01-01",minutes:5},{date:"2099-01-02",minutes:null}]),[{date:"2099-01-01",minutes:15}]);
 const series=financialSeries([{month:"2099-01",state:"ready",currencies:[{currency:"BRL",income:100,expenses:25,net:75},{currency:"USD",income:10,expenses:0,net:10,unresolved:1}]}]);
 assert.equal(series.BRL[0].net,75);assert.equal(series.USD[0].net,null);
 assert.equal(deriveAlerts({finance:{pending_previous_days:0,current_day_status:"em andamento"}}).length,0);
 assert.equal(deriveAlerts({english:{remaining:10}},{source_checks:{carreira:{state:"not_authorized"}}}).length,2);
});

test("catalog covers exactly forty modules and preserves partial/denied status",async()=>{
 const {CATALOG_AREAS,catalogState}=await import("../src/app-core.js");
 assert.deepEqual(Object.values(CATALOG_AREAS).map(x=>x.length),[16,7,7,10]);
 assert.equal(catalogState("indexed"),"Somente indexado");
 assert.equal(catalogState("not_authorized"),"Sem autorização");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
 assert.match(app,/moduleMemory\.clear\(\)/);
 assert.match(app,/query\.set\("known",prior\.sha\)/);
 assert.match(app,/moduleMemory\.delete\(key\)/);
});

test("financial date ranges, card utilization and calendar do not invent values",async()=>{
 const {financeDateFilter,cardUtilization,financeCalendar}=await import("../src/app-core.js");
 assert.equal(financeDateFilter("2099-01-02","2099-01-01","2099-01-03"),true);
 assert.equal(financeDateFilter("2099-01-04","2099-01-01","2099-01-03"),false);
 assert.equal(cardUtilization({limit:100,available:null}),null);assert.equal(cardUtilization({limit:100,available:40}),60);
 const rows=financeCalendar({month:"2099-01",invoices:[{month:"2099-02",due:"2099-02-01"}],closure:{pending:[{date:"2098-12-31",due:"2099-01-01",status:"previsto_hoje"}],latest_status:"em andamento",latest_date:"2099-01-01"}});
 assert.equal(rows.length,2);assert.equal(rows[1].date,"2099-01-02");
});

test("account registry coverage includes unobserved accounts and never infers from balances",async()=>{
 const {accountRegistryView}=await import("../src/app-core.js");
 const records=[{account:"A",initial_amount:0.01,observed_amount:null},{account:"B",initial_amount:0,observed_amount:null},{account:"C",initial_amount:10,observed_amount:0}];
 assert.deepEqual(accountRegistryView({account_registry:{state:"ready",registered_count:3,accounts:records}}),{complete:true,accounts:records});
 assert.equal(accountRegistryView({balances:[{account:"C",amount:0}]}).complete,false);
 assert.equal(accountRegistryView({account_registry:{state:"ready",registered_count:4,accounts:records}}).complete,false);
});

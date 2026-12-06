import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {createRequire} from "node:module";
const require=createRequire(resolve(process.env.PLAYWRIGHT_DIR,"package.json"));
const {chromium,webkit,devices}=require("playwright");
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".webmanifest":"application/manifest+json",".json":"application/json"};
const server=createServer(async(req,res)=>{
  try {
    const pathname=new URL(req.url,"http://localhost").pathname;
    const relative=pathname==="/"?"index.html":pathname.slice(1);
    if(!/^(?:index\.html|app\.js|styles\.css|config\.js|sw\.js|manifest\.webmanifest|version\.json|src\/app-core\.js|assets\/(?:icon-\d+\.png|icon\.svg))$/.test(relative)){res.writeHead(404).end();return;}
    res.writeHead(200,{"Content-Type":types[extname(relative)]||"application/octet-stream"});res.end(await readFile("_site/"+relative));
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const api="https://bussola.projetoalyson.workers.dev";
const release=JSON.parse(await readFile("_site/version.json","utf8"));
const current=release.version;
const future="99.0.0";
const fixture={state:"ready",meta:{version:"TEST",date:"2099-01-01",commit:"00000000",integrity:"central_hashes",source_checks:{carreira:{state:"not_authorized"},ingles:{state:"head_matched"},financas:{state:"head_matched"}}},data:{
  finance_summary:{state:"ready",month:"2099-01",available_months:["2099-01","2098-12"],counts:{transactions:1},account_registry:{state:"ready",cache_state:"matched",registered_count:3,observed_count:1,without_observation_count:2,history_month:"2099-01",orphan_observations:[],accounts:[{account:"Conta fictícia",currency:"BRL",initial_amount:50,initial_date:"2099-01-01",observed_amount:1234.56,observed_date:"2099-01-01",observation_state:"observed",history_count:1},{account:"Conta sem observação A",currency:"BRL",initial_amount:0.01,initial_date:"2099-01-01",observed_amount:null,observation_state:"not_recorded",history_count:0},{account:"Conta sem observação B",currency:"BRL",initial_amount:0,initial_date:"2099-01-01",observed_amount:null,observation_state:"not_recorded",history_count:0}]},quality:{states:{transactions:"ready",invoices:"empty",balances:"ready"},issues:[]},category_totals:[{currency:"BRL",type:"despesa",category:"Teste",amount:200}],daily_flow:[],balance_history:[{account:"Conta fictícia",amount:1234.56,currency:"BRL",date:"2099-01-01"}],currencies:[{currency:"BRL",income:1234.56,expenses:200,net:1034.56,card_payments:0,unresolved:0}],balances:[{account:"Conta fictícia",amount:1234.56,currency:"BRL"}],transactions:[{date:"2099-01-01",type:"income",category:"Teste",amount:1234.56,currency:"BRL",status:"ok"}],cards:[],purchases:[],invoices:[],installments:[],closure:{pending:[]}},
  english:{minutes:15,goal:30},english_history:{state:"ready",sessions:[{date:"2099-01-01",topic:"Teste",minutes:15}],vocabulary:[{expression:"hello",translation:"olá"}]},
  career:{active:1,companies:[{name:"Empresa fictícia",status:"Teste"}]},tasks:{active:1}
}};
const profiles=[["iPhone",webkit,devices["iPhone 13"]],["Android",chromium,devices["Pixel 7"]],["tablet",webkit,devices["iPad Mini"]],["desktop",chromium,{viewport:{width:1280,height:800}}]];
try {
  for(const [name,engine,profile] of profiles){
    const browser=await engine.launch({headless:true});
    try {
      const context=await browser.newContext({...profile,serviceWorkers:"block"});
      // This synthetic login is injected by the test only; no real OAuth request or token.
      await context.addInitScript(({api})=>{
        const originalTimeout=window.setTimeout.bind(window);
        window.setTimeout=(fn,ms,...args)=>{
          if(ms>=590000 && ms<=600000)window.__testExpiry=fn;
          return originalTimeout(fn,ms,...args);
        };
        const originalInterval=window.setInterval.bind(window);
        window.setInterval=(fn,ms,...args)=>{
          if(ms===120000)window.__testRefresh=fn;
          return originalInterval(fn,ms,...args);
        };
        window.open=(url)=>{
          const nonce=new URL(url).searchParams.get("nonce");
          setTimeout(()=>window.dispatchEvent(new MessageEvent("message",{origin:api,source:window,data:{type:"bussola-pages-auth",nonce,status:"authorized",access_token:"ghu_SYNTHETIC_TEST_ONLY",login:"althp",expires_at:Date.now()+600000}})),0);
          return window;
        };
      },{api});
      let panelReads=0;
      let panelMode="ready";
      let releaseMode=current;
      await context.route("**/*",async route=>{
        const url=route.request().url();
        if(url.startsWith(origin+"/")){
          const parsed=new URL(url);
          if(parsed.pathname==="/version.json"){
            assert.ok(!route.request().headers().authorization);
            if(releaseMode==="error")return route.fulfill({status:503,body:""});
            return route.fulfill({status:200,json:{...release,version:releaseMode,history:[{...release.history[0],version:releaseMode},...release.history.slice(1)]}});
          }
          if(parsed.searchParams.get("verify")===future && parsed.pathname==="/app.js")return route.fulfill({status:200,body:"corrupted"});
          return route.continue();
        }
        if(!url.startsWith(api+"/api/"))return route.abort();
        const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"authorization, accept","cache-control":"no-store"};
        if(route.request().method()==="OPTIONS")return route.fulfill({status:204,headers});
        if(url.includes("/auth/logout"))return route.fulfill({status:200,headers,json:{ok:true}});
        if(url.includes("/auth/status"))return route.fulfill({status:200,headers,json:{configured:true,authenticated:false}});
        if(url.includes("/api/version"))return route.fulfill({status:200,headers,json:{version:"0.2.7",commit:"a".repeat(40),deployment_id:"synthetic",capabilities:["catalog","timeline"]}});
        if(url.includes("/details?")&&url.includes("mode=catalog")){
          const q=new URL(url).searchParams,sha="b".repeat(40),head="a".repeat(40);
          if(q.get("module")==="timeline")return route.fulfill({status:200,headers,json:{state:"ready",head,sha,coverage:"partial",events:[{date:"2099-01-01",kind:"teste",title:"Evento fictício"}]}});
          if(q.get("known")===sha)return route.fulfill({status:200,headers,json:{state:"unchanged",head,sha,coverage:"available"}});
          if(q.get("module"))return route.fulfill({status:200,headers,json:{state:"ready",head,sha,coverage:"available",data:{document_count:1,records:[{status:"Teste modular"}]}}});
          return route.fulfill({status:200,headers,json:{state:"ready",head,contract_version:"2.1.0",modules:[{id:"tarefas",state:"available",source_count:1,sha}]}});
        }
        if(url.includes("/details?"))return route.fulfill({status:200,headers,json:{state:"ready",contract_version:"2.1.0",head:"a".repeat(40),modules:[{module:"objetivos",state:"available",data:{objectives:[{"Objetivo":"Meta fictícia","Indicador":"Teste","Prazo":"2099","Situação":"aberto"}]}}]}});
        panelReads++;
        if(panelMode==="error")return route.fulfill({status:503,headers,json:{error:"unavailable"}});
        if(panelMode==="stale")return route.fulfill({status:200,headers,json:{state:"stale"}});
        if(panelMode==="expired")return route.fulfill({status:401,headers,json:{error:"authentication_required"}});
        return route.fulfill({status:200,headers,json:fixture});
      });
      const page=await context.newPage();
      const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.goto(origin);
      assert.equal(await page.locator("#app-version").innerText(),"V"+current);
      await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent==="Aplicativo atualizado");
      assert.equal(await page.locator("#app-update-button").isHidden(),true);
      releaseMode=future;
      await page.locator("#app-check-button").click();
      await page.locator("#app-update-button").waitFor({state:"visible"});
      assert.match(await page.locator("#app-update-state").innerText(),/V99.0.0/);
      await page.locator("#app-update-button").click();
      await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent.includes("ainda não está disponível"));
      assert.equal(await page.locator("#app-version").innerText(),"V"+current);
      releaseMode="error";
      await page.locator("#app-check-button").click();
      await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent.includes("Não foi possível"));
      assert.equal(await page.locator("#app-update-button").isHidden(),true);
      releaseMode=current;
      await page.locator("#app-check-button").click();
      await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent==="Aplicativo atualizado");
      await page.locator("#login-button").click();
      await page.locator("#load-button").waitFor({state:"visible"});
      await page.locator("#repo-input").fill("Althp/PERSONAL-OS");
      await page.locator("#load-button").click();
      await page.locator("#dashboard").waitFor({state:"visible"});
      assert.equal(await page.locator(".connection-card").isHidden(),true);
      async function fit(){
        const result=await page.evaluate(()=>{
          const shell=document.querySelector(".shell"),panel=[...document.querySelectorAll("#dashboard > .tab-panel")].find(x=>!x.hidden);
          const viewport=document.documentElement.clientWidth;
          return {document:document.documentElement.scrollWidth,viewport,panel:panel.getBoundingClientRect().width,shell:shell.getBoundingClientRect().width,controls:[...panel.querySelectorAll("input,select")].filter(x=>x.getClientRects().length).every(x=>x.getBoundingClientRect().right<=panel.getBoundingClientRect().right+1)};
        });
        assert.ok(result.document<=result.viewport+1,name+" page overflow "+JSON.stringify(result));
        assert.ok(result.panel<=result.shell+1&&result.controls,name+" panel overflow "+JSON.stringify(result));
      }
      for(const area of ["overview","finance","english","career","routine","sync"]){await page.locator("#tab-"+area).click();await fit();}
      await page.locator("#tab-routine").click();
      await page.locator("#routine-details").getByRole("button",{name:"Consultar detalhes JSON V2.1"}).click();
      await page.waitForFunction(()=>document.querySelector("#routine-details").textContent.includes("Meta fictícia"));
      await fit();
      await page.locator("#timeline-root").getByRole("button",{name:"Consultar linha do tempo"}).click();
      await page.waitForFunction(()=>document.querySelector("#timeline-root").textContent.includes("Evento fictício"));
      await page.locator("#tab-sync").click();
      const section=page.locator("#catalog-root .catalog-section").first();
      await section.getByRole("button",{name:"Consultar catálogo"}).click();
      await section.getByRole("button",{name:"Abrir módulo"}).click();
      await page.waitForFunction(()=>document.querySelector("#catalog-root").textContent.includes("Teste modular"));
      await section.getByRole("button",{name:"Abrir módulo"}).click();
      await page.waitForFunction(()=>document.querySelector("#catalog-root").textContent.includes("SHA inalterado"));
      await fit();
      await page.locator("#tab-finance").click();
      assert.equal(await page.locator(".currency-card").count(),1);
      for(const key of ["accounts","transactions","cards","invoices","installments","commitments","planning","calendar","audit"]){await page.locator("#finance-subtab-"+key).click();assert.equal(await page.locator("#finance-subpanel-"+key).isVisible(),true);await fit();}
      await page.locator("#finance-subtab-accounts").click();
      const accountsPanel=page.locator("#finance-subpanel-accounts");
      assert.equal(await accountsPanel.locator(".financial-item").count(),3);
      for(const name of ["Conta sem observação A","Conta sem observação B"]){
        const card=accountsPanel.locator(".financial-item").filter({has:page.getByRole("heading",{name,exact:true})});
        assert.equal(await card.isVisible(),true);
        assert.match(await card.innerText(),/Sem observação na competência/);
        assert.match(await card.innerText(),/Não consultado/);
        const observed=card.locator(".detail-metric").filter({has:page.getByText("Saldo observado",{exact:true})});
        assert.match(await observed.innerText(),/Não informado/);
      }
      await fit();
      await page.locator("#finance-subtab-transactions").click();
      const transactionsPanel=page.locator("#finance-subpanel-transactions");
      await transactionsPanel.getByRole("searchbox",{name:"Buscar nesta lista"}).fill("Teste");
      assert.match(await transactionsPanel.locator(".table-count").innerText(),/1 de 1/);
      await transactionsPanel.getByLabel("Data inicial",{exact:true}).fill("2099-01-02");
      assert.match(await transactionsPanel.locator(".table-count").innerText(),/0 de 1/);
      await transactionsPanel.getByLabel("Data inicial",{exact:true}).fill("2099-01-01");
      await transactionsPanel.getByLabel("Data final",{exact:true}).fill("2099-01-01");
      assert.match(await transactionsPanel.locator(".table-count").innerText(),/1 de 1/);
      await transactionsPanel.getByLabel("Data final",{exact:true}).fill("");
      await transactionsPanel.getByLabel("Data inicial",{exact:true}).fill("");
      await page.locator("#refresh-button").click();await page.waitForFunction(()=>!document.querySelector("#refresh-button").disabled);
      assert.equal(await page.locator("#finance-subpanel-transactions").isVisible(),true);
      await page.locator("#tab-english").click();
      await page.locator("#english-subtab-vocabulary").click();
      assert.match(await page.locator("#english-subpanel-vocabulary").innerText(),/hello/);await fit();
      await page.locator("#tab-career").click();
      await page.locator("#career-subtab-companies").click();
      assert.match(await page.locator("#career-subpanel-companies").innerText(),/Empresa fictícia/);
      assert.match(await page.locator("#career-source-state").innerText(),/SEM ACESSO/);await fit();
      if(name!=="desktop"){
        await page.setViewportSize({width:profile.viewport.height,height:profile.viewport.width});
        for(const area of ["overview","finance","english","career","routine","sync"]){await page.locator("#tab-"+area).click();await fit();}
        await page.setViewportSize(profile.viewport);
      }
      const beforeAuto=panelReads;
      await page.evaluate(()=>window.__testRefresh());
      await page.waitForFunction(()=>!document.querySelector("#refresh-button").disabled);
      assert.equal(panelReads,beforeAuto+1,name+" automatic refresh");
      for(const mode of ["error","stale"]){
        panelMode=mode;
        await page.locator("#refresh-button").click();
        await page.locator("#dashboard").waitFor({state:"hidden"});
        assert.match(await page.locator("#message").innerText(),/DADOS INDISPONÍVEIS/);
        assert.equal(await page.locator("#career-details").innerText(),"");
        panelMode="ready";
        await page.locator("#load-button").click();
        await page.locator("#dashboard").waitFor({state:"visible"});
      }
      await page.locator("#login-button").click();
      await page.locator("#dashboard").waitFor({state:"hidden"});
      assert.equal(await page.locator("#career-details").innerText(),"");
      assert.deepEqual(await page.evaluate(()=>({local:Object.entries(localStorage),session:sessionStorage.length})),{local:[["bussola.repository.v1","https://github.com/Althp/PERSONAL-OS"]],session:0});
      await page.reload();
      assert.equal(await page.locator("#repo-input").inputValue(),"https://github.com/Althp/PERSONAL-OS");
      assert.equal(await page.locator("#dashboard").isHidden(),true);
      assert.equal(await page.locator("#load-button").isDisabled(),true);
      assert.match(await page.locator("#login-button").innerText(),/Entrar com GitHub/);
      await page.locator("#login-button").click();
      await page.waitForFunction(()=>!document.querySelector("#load-button").disabled);
      panelMode="ready";
      await page.locator("#load-button").click();
      await page.locator("#dashboard").waitFor({state:"visible"});
      panelMode="expired";
      await page.locator("#refresh-button").click();
      await page.locator("#dashboard").waitFor({state:"hidden"});
      assert.match(await page.locator("#login-button").innerText(),/Entrar com GitHub/);
      panelMode="ready";
      await page.locator("#login-button").click();
      await page.waitForFunction(()=>!document.querySelector("#load-button").disabled);
      await page.locator("#load-button").click();
      await page.locator("#dashboard").waitFor({state:"visible"});
      await page.evaluate(()=>window.__testExpiry());
      assert.equal(await page.locator("#dashboard").isHidden(),true);
      assert.equal(await page.locator("#finance-details").innerText(),"");
      assert.match(await page.locator("#message").innerText(),/sessão expirou/i);
      await page.reload();
      await page.locator("#app-about-button").click();
      await page.waitForFunction(()=>document.querySelector("#about-diagnostic").textContent.includes("API acessível"));
      assert.match(await page.locator("#about-history").innerText(),/V1.6.1/);
      await page.locator("#app-about-close").click();
      assert.equal(await page.locator("#repo-input").inputValue(),"https://github.com/Althp/PERSONAL-OS");
      assert.equal(await page.locator("#dashboard").isHidden(),true);
      assert.deepEqual(errors,[]);
      await context.close();
      console.log("PASS "+name);
      if(name==="desktop"){
        const pwa=await browser.newContext({serviceWorkers:"allow"});
        try{
          const offline=await pwa.newPage();
          await offline.goto(origin);
          await offline.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:20000});
          const entries=await offline.evaluate(async()=>{
            const keys=await caches.keys();
            return Promise.all(keys.map(async key=>({key,paths:(await (await caches.open(key)).keys()).map(r=>{const u=new URL(r.url);return u.pathname+u.search}).sort()})));
          });
          assert.equal(entries.length,1);
          assert.equal(entries[0].key,"bussola-pages-shell-v"+current);
          assert.deepEqual(entries[0].paths,["/","/app.js?v="+current,"/assets/icon-192.png","/assets/icon-512.png","/assets/icon.svg","/config.js?v="+current,"/index.html","/manifest.webmanifest","/src/app-core.js?v="+current,"/styles.css?v="+current].sort());
          await pwa.setOffline(true);
          await offline.reload();
          await offline.locator("#login-button").waitFor({state:"visible"});
          assert.match(await offline.locator("#login-button").innerText(),/Entrar com GitHub/);
          assert.equal(await offline.locator("#dashboard").isHidden(),true);
          assert.deepEqual(await offline.evaluate(()=>({local:localStorage.length,session:sessionStorage.length})),{local:0,session:0});
          await offline.waitForFunction(()=>document.querySelector("#app-update-state").textContent.includes("Não foi possível"));
          assert.equal(await offline.locator("#app-version").innerText(),"V"+current);
          console.log("PASS PWA static-only offline cache and offline release status");
        }finally{await pwa.close();}
      }
    }finally{await browser.close();}
  }
}finally{await new Promise(r=>server.close(r));}

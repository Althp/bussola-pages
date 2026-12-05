import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
import {resolve,extname} from "node:path";
const require=createRequire(resolve(process.env.PLAYWRIGHT_DIR,"package.json"));
const {chromium}=require("playwright");
const current=JSON.parse(await readFile("_site/version.json","utf8")).version;
const next=current.split(".").map(Number);next[2]++;const target=next.join(".");
execFileSync(process.execPath,["scripts/build.mjs","_site-next",target],{stdio:"inherit"});
let dir="_site",corrupt=false;
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png",".svg":"image/svg+xml",".json":"application/json",".webmanifest":"application/manifest+json"};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,"http://localhost");
    const path=url.pathname==="/"? "index.html":url.pathname.slice(1);
    if(!/^(index\.html|app\.js|styles\.css|config\.js|sw\.js|manifest\.webmanifest|version\.json|src\/app-core\.js|assets\/(?:icon-\d+\.png|icon\.svg))$/.test(path)){res.writeHead(404).end();return;}
    const bytes=corrupt&&path==="app.js"&&url.searchParams.has("verify")?Buffer.from("bad asset"):await readFile(dir+"/"+path);
    res.writeHead(200,{"Content-Type":types[extname(path)],"Cache-Control":"no-store"});res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true});
try{
  const context=await browser.newContext({serviceWorkers:"allow"});
  const page=await context.newPage();await page.goto(origin);
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:30000});
  await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent==="Aplicativo atualizado");
  assert.equal(await page.locator("#app-version").innerText(),"V"+current);
  await page.evaluate(()=>localStorage.setItem("bussola.repository.v1","https://github.com/Althp/PERSONAL-OS"));
  dir="_site-next";corrupt=true;
  await page.locator("#app-check-button").click();
  await page.locator("#app-update-button").waitFor({state:"visible"});
  await page.locator("#app-update-button").click();
  await page.waitForFunction(()=>document.querySelector("#app-update-state").textContent.includes("integridade"));
  assert.equal(await page.locator("#app-version").innerText(),"V"+current);
  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.locator("#app-version").innerText(),"V"+current);
  await context.setOffline(false);corrupt=false;
  await page.waitForFunction(()=>!document.querySelector("#app-check-button").disabled);
  await page.locator("#app-check-button").click();
  await page.locator("#app-update-button").waitFor({state:"visible"});
  await page.locator("#app-update-button").click();
  await page.waitForFunction(v=>document.querySelector("#app-version")?.textContent==="V"+v,target,{timeout:45000});
  assert.equal(await page.locator("#repo-input").inputValue(),"https://github.com/Althp/PERSONAL-OS");
  assert.equal(await page.locator("#dashboard").isHidden(),true);
  await context.setOffline(true);await page.reload();
  assert.equal(await page.locator("#app-version").innerText(),"V"+target);
  assert.deepEqual(await page.evaluate(()=>({keys:Object.keys(localStorage),session:sessionStorage.length})),{keys:["bussola.repository.v1"],session:0});
  const cacheKeys=await page.evaluate(()=>caches.keys());
  assert.deepEqual(cacheKeys,["bussola-pages-shell-v"+target]);
  console.log("PASS real generated PWA transition "+current+" -> "+target+", corrupted asset rejected and offline shell preserved");
}finally{await browser.close();await new Promise(r=>server.close(r));}

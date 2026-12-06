// Public endpoints only: no credentials, cookies, panel content, or private data in logs.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const expected=JSON.parse(await readFile("package.json","utf8")).version;
import {validateReleaseManifest,verifyReleaseFiles} from "../src/app-core.js";
const worker="https://bussola.projetoalyson.workers.dev";
const pages="https://althp.github.io";
const options={redirect:"error",cache:"no-store",credentials:"omit"};
const read=(url,headers={})=>fetch(url,{...options,headers,signal:AbortSignal.timeout(15000)});
const version=await read(worker+"/api/version");
assert.equal(version.status,200,"Worker version endpoint unavailable");
const meta=await version.json();
assert.match(meta.version,/^\d+\.\d+\.\d+$/,"Unexpected worker version response");
console.log("Worker version:",meta.version);
const expectedBackend=JSON.parse(await readFile("release-notes.json","utf8")).backend;
assert.ok(["0.2.4","0.2.5","0.2.6",expectedBackend].includes(meta.version),"Unsupported Worker version");
const desiredCommit="765aa1b0f067562fe45e78991123c6cb4d18857b";
let modularVerified=false;
try{
 const endpoint=worker+"/api/details?area=personal&mode=catalog";
 const a=await read(endpoint,{Origin:pages}),b=await read(endpoint,{Origin:"https://example.invalid"});
 modularVerified=a.status===401&&a.headers.get("access-control-allow-origin")===pages&&/no-store/i.test(a.headers.get("cache-control")||"")&&b.status===403&&b.headers.get("access-control-allow-origin")!=="*";
 await a.body?.cancel();await b.body?.cancel();
 console.log("Modular endpoint anonymous protection:",modularVerified?"PASS":"NOT VERIFIED", "HTTP",a.status,b.status);
}catch{console.log("Modular endpoint unavailable");}
const provenance=meta.version===expectedBackend&&meta.commit===desiredCommit&&typeof meta.deployment_id==="string"&&meta.capabilities?.includes("catalog")&&meta.capabilities?.includes("account_registry");
console.log("Backend commit:",/^[a-f0-9]{40}$/.test(meta.commit||"")?meta.commit:"not reported");
console.log("Backend provenance:",provenance?"PASS":"PENDING");
if(!modularVerified||!provenance)console.log("WARNING: public shell may deploy with legacy fallback; new Worker not homologated");
const anonymous=await read(worker+"/api/panel",{Origin:pages});
assert.equal(anonymous.status,401,"Anonymous panel request must be rejected");
assert.equal(anonymous.headers.get("access-control-allow-origin"),pages,"Expected exact Pages origin");
assert.match(anonymous.headers.get("cache-control")||"",/no-store/i,"Private response must not be cached");
await anonymous.body?.cancel();
const foreign=await read(worker+"/api/panel",{Origin:"https://example.invalid"});
assert.equal(foreign.status,403,"Foreign origin must be rejected");
assert.notEqual(foreign.headers.get("access-control-allow-origin"),"*");
await foreign.body?.cancel();
console.log("PASS anonymous access rejection, origin restriction and no-store");
let published=false;
for(let i=0;i<6;i++){
  try{
    const response=await read(pages+"/bussola-pages/?audit="+process.env.GITHUB_SHA);
    const html=await response.text();
    const release=await read(pages+"/bussola-pages/version.json?audit="+process.env.GITHUB_SHA);
    if(response.ok && html.includes('name="bussola-version" content="'+expected+'"') && release.ok){const manifest=validateReleaseManifest(await release.json());if(manifest.version===expected){await verifyReleaseFiles(manifest,new URL(pages+"/bussola-pages/"));published=true;break;}}
  }catch{}
  if(i<5)await new Promise(r=>setTimeout(r,10000));
}
assert.ok(published,"Could not verify the new public shell after deployment");
console.log("PASS published public shell and release metadata V"+expected);

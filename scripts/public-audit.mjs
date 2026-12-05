// Public endpoints only: no credentials, cookies, panel content, or private data in logs.
import assert from "node:assert/strict";
const worker="https://bussola.projetoalyson.workers.dev";
const pages="https://althp.github.io";
const options={redirect:"error",cache:"no-store",credentials:"omit"};
const read=(url,headers={})=>fetch(url,{...options,headers,signal:AbortSignal.timeout(15000)});
const version=await read(worker+"/api/version");
assert.equal(version.status,200,"Worker version endpoint unavailable");
const meta=await version.json();
assert.match(meta.version,/^\d+\.\d+\.\d+$/,"Unexpected worker version response");
console.log("Worker version:",meta.version);
assert.equal(meta.version,"0.2.4","Worker version differs from audited backend");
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
    if(response.ok && (await response.text()).includes("V1.1.0")){published=true;break;}
  }catch{}
  if(i<5)await new Promise(r=>setTimeout(r,10000));
}
assert.ok(published,"Could not verify the new public shell after deployment");
console.log("PASS published public shell V1.1.0");

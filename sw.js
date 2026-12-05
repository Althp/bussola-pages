const VERSION = "__BUSSOLA_VERSION__";
const CACHE_NAME = "bussola-pages-shell-v" + VERSION;
const SHELL_FILES = ["index.html","styles.css","app.js","config.js","manifest.webmanifest","src/app-core.js","assets/icon-192.png","assets/icon-512.png","assets/icon.svg"];
const VERIFIED_FILES = [...SHELL_FILES,"sw.js"];
const VERSIONED = new Set(["styles.css","app.js","config.js","src/app-core.js"]);
function assetURL(path,scope){
  const url=new URL(path,scope);
  if(VERSIONED.has(path))url.searchParams.set("v",VERSION);
  return url.href;
}
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const scope=self.registration.scope;
    const manifestResponse=await fetch(new URL("version.json?verify="+VERSION,scope),{cache:"no-store",credentials:"omit",redirect:"error"});
    if(!manifestResponse.ok)throw Error("release unavailable");
    const manifest=await manifestResponse.json();
    if(manifest.version!==VERSION||Object.keys(manifest.files||{}).length!==VERIFIED_FILES.length||!VERIFIED_FILES.every(p=>Object.hasOwn(manifest.files,p)&&/^[a-f0-9]{64}$/.test(manifest.files[p])))throw Error("release mismatch");
    const verified=await Promise.all(VERIFIED_FILES.map(async path=>{
      const u=new URL(path,scope);u.searchParams.set("verify",VERSION);
      const response=await fetch(u,{cache:"no-store",credentials:"omit",redirect:"error"});
      if(!response.ok)throw Error("asset unavailable");
      const bytes=await response.clone().arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
      if(hash!==manifest.files[path])throw Error("asset integrity");
      return [path,response];
    }));
    const cache=await caches.open(CACHE_NAME);
    try{
      for(const [path,response] of verified){
        if(path==="sw.js")continue;
        await cache.put(assetURL(path,scope),response.clone());
        if(path==="index.html")await cache.put(new URL("./",scope).href,response.clone());
      }
    }catch(error){await caches.delete(CACHE_NAME);throw error;}
    // No unconditional skipWaiting: an existing release remains active until an explicit update.
  })());
});
self.addEventListener("message",event=>{
  if(event.data?.type==="BUSSOLA_VERSION"){event.ports[0]?.postMessage({version:VERSION});return;}
  if(event.data?.type==="BUSSOLA_ACTIVATE"&&event.data.version===VERSION)event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("bussola-pages-shell-")&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if (request.method !== "GET") return;
  const url=new URL(request.url),scope=self.registration.scope;
  if (url.origin !== self.location.origin || !url.href.startsWith(scope)) return;
  if (request.mode === "navigate" && [new URL("./",scope).pathname,new URL("index.html",scope).pathname].includes(url.pathname)){
    event.respondWith(caches.open(CACHE_NAME).then(async cache=>(await cache.match(assetURL("index.html",scope)))||fetch(request,{cache: "no-store"})));
    return;
  }
  const cacheable=SHELL_FILES.some(path=>assetURL(path,scope)===url.href);
  if (!cacheable) return;
  event.respondWith(caches.open(CACHE_NAME).then(async cache=>(await cache.match(request))||fetch(request)));
});

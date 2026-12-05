import {readFile,mkdir,writeFile,rm} from "node:fs/promises";
import {resolve,dirname} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {RELEASE_FILES,compareVersions} from "../src/app-core.js";
const pkg=JSON.parse(await readFile("package.json","utf8"));
const notes=JSON.parse(await readFile("release-notes.json","utf8"));
const [output="_site",override]=process.argv.slice(2);
const version=override||pkg.version;
compareVersions(version,version);
const commit=process.env.GITHUB_SHA||execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
if(!/^[a-f0-9]{40}$/i.test(commit))throw Error("Invalid commit");
const dest=resolve(output);
if(![resolve("_site"),resolve("_site-next")].includes(dest))throw Error("Invalid build directory");
await rm(dest,{recursive:true,force:true});
await mkdir(dest,{recursive:true});
const hashes={};
for(const path of RELEASE_FILES){
  let bytes=await readFile(path);
  if(["app.js","index.html","sw.js"].includes(path))bytes=Buffer.from(bytes.toString("utf8").replaceAll("__BUSSOLA_VERSION__",version).replaceAll("__BUSSOLA_COMMIT__",commit));
  const target=resolve(dest,path);
  await mkdir(dirname(target),{recursive:true});await writeFile(target,bytes);
  hashes[path]=createHash("sha256").update(bytes).digest("hex");
}
const manifest={version,backend:notes.backend,commit,files:hashes,history:[{version,date:notes.date,notes:notes.notes},...notes.previous]};
await writeFile(resolve(dest,"version.json"),JSON.stringify(manifest,null,2)+"\n");
console.log("Built V"+version+" with "+RELEASE_FILES.length+" SHA-256 hashes");

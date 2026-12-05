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

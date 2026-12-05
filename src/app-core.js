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

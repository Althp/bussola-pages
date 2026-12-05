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
  assert.match(sw,/request\.method !== "GET"/);
  assert.match(sw,/url\.origin !== self\.location\.origin/);
  assert.match(sw,/request\.mode === "navigate"/);
  assert.match(sw,/SHELL_FILES\.some/);
  assert.doesNotMatch(sw,/localStorage|sessionStorage|Authorization|finance_summary/);
});

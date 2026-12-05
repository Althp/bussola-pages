import test from "node:test";
import assert from "node:assert/strict";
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

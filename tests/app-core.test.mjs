import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRepository, validateCache } from "../src/app-core.js";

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

test("valida o cache e recusa referência central divergente ou data antiga", () => {
  const sha = "a".repeat(40);
  const paths = [
    "OBJETIVOS.md", "MODULO.json", "PENDENCIAS.md", "PRIORIDADES.md", "ROTINA.md",
    "estado/MANUTENCAO.json", "estado/LEMBRETES.json", "estado/VERSICULOS_SEMANAIS.json",
    "estado/FONTES.json", "estado/TAREFAS_META.json"
  ];
  const cache = {
    schema_version: 1, version: "1.0.0", timezone: "America/Fortaleza", date: "2026-12-05",
    central_dependencies: Object.fromEntries(paths.map((path) => [path, sha])),
    sources: Object.fromEntries(["ingles", "carreira", "financas"].map((key) => [key, {head: sha}])),
    data: {
      tasks: {active: 1}, english: {goal: 60, minutes: 15, remaining: 45},
      career: {references_us: 2, florida: 1, other_states: 1, saved_opportunities: {
        reserve_count: 1, additional_count: 1, saved_count: 2, total_references: 3
      }},
      finance: {pending_previous_days: []}, focus: [], events: [], undated_events: [],
      reminders: {}, maintenance: {}, verse: {date: "2026-12-05", translation: "KJA"}
    }
  };
  const tree = {truncated: false, tree: paths.map((path) => ({path, type: "blob", sha}))};
  assert.equal(validateCache(cache, "1.0.0\n", tree, "2026-12-05"), cache);
  const mismatched = {...cache, central_dependencies: {...cache.central_dependencies, "OBJETIVOS.md": "b".repeat(40)}};
  assert.throws(() => validateCache(mismatched, "1.0.0\n", tree, "2026-12-05"), /integridade|referências/);
  assert.throws(() => validateCache(cache, "1.0.0\n", tree, "2026-12-06"), /não é de hoje/);
});

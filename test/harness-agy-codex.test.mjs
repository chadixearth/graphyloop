// harness-agy-codex.test.mjs — Google Antigravity (`agy`) native plugin harness,
// Codex native TOML subagents, modern Claude Code agent frontmatter, and BM25
// memory search upgrades (stemming, file boost, supersedes demotion).

import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { detectHarnesses } from '../lib/detect.mjs';
import { claudeAgentFromSource, codexAgentFromSource } from '../lib/frontmatter.mjs';
import { createEngine } from '../lib/engine.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(REPO_ROOT, 'bin', 'graphyloop.mjs');
const AGENT_FILES = readdirSync(path.join(REPO_ROOT, 'agents')).filter((f) => f.endsWith('.md'));

const sandboxes = [];
let home;

function cli(...args) {
  const r = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', timeout: 120000 });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'graphyloop-agy-codex-'));
  sandboxes.push(home);
});

after(() => {
  for (const d of sandboxes) rmSync(d, { recursive: true, force: true });
});

test('detectHarnesses distinguishes legacy ~/.gemini (gemini) from ~/.gemini/config (agy)', () => {
  const byName = (h) => Object.fromEntries(detectHarnesses(h).map((x) => [x.name, x]));
  mkdirSync(path.join(home, '.gemini'));
  assert.equal(byName(home).gemini.present, true);
  assert.equal(byName(home).agy.present, false, 'plain ~/.gemini alone does not mark agy present');

  mkdirSync(path.join(home, '.gemini', 'config'));
  assert.equal(byName(home).agy.present, true);
});

test('install --harness agy writes native plugin with root hooks.json, mcp_config.json, rules and skills, then uninstalls cleanly', () => {
  const r = cli('install', '--harness', 'agy', '--home', home);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /GRAPH_LOOP_INSTALLED/);

  const pluginDir = path.join(home, '.gemini', 'config', 'plugins', 'graphyloop');
  assert.ok(existsSync(path.join(pluginDir, 'plugin.json')));
  assert.ok(existsSync(path.join(pluginDir, 'mcp_config.json')));
  assert.ok(existsSync(path.join(pluginDir, 'hooks.json')));
  assert.ok(existsSync(path.join(pluginDir, 'rules', 'AGENTS.md')));
  assert.ok(existsSync(path.join(pluginDir, 'skills', 'graphyloop-workflow', 'SKILL.md')));

  const hooks = JSON.parse(readFileSync(path.join(pluginDir, 'hooks.json'), 'utf8'));
  assert.ok(Array.isArray(hooks['graphyloop-context'].SessionStart));
  assert.ok(Array.isArray(hooks['graphyloop-context'].Stop));
  assert.equal(hooks['graphyloop-guard'].enabled, false, 'PreToolUse guard ships opt-in so unrelated projects are never blocked');
  assert.ok(Array.isArray(hooks['graphyloop-guard'].PreToolUse));

  const doc = cli('doctor', '--home', home);
  assert.equal(doc.code, 0);
  assert.match(doc.out, /agy\s+present\s+yes/);
  assert.match(doc.out, /GRAPH_LOOP_DOCTOR_OK/);

  // Forced re-run over unchanged tree copies 0 files.
  const rerun = cli('install', '--harness', 'agy', '--force', '--home', home);
  assert.equal(rerun.code, 0, rerun.out + rerun.err);
  assert.match(rerun.out, /  agy\s+yes\s+0\s+/);

  // User-edited plugin.json survives uninstall; untouched files are removed.
  const u = cli('uninstall', '--harness', 'agy', '--home', home);
  assert.equal(u.code, 0, u.out + u.err);
  assert.match(u.out, /GRAPH_LOOP_UNINSTALLED/);
  assert.equal(existsSync(path.join(pluginDir, 'hooks.json')), false);
  assert.equal(existsSync(path.join(pluginDir, 'mcp_config.json')), false);
});

test('codex installs 26 native TOML subagents (~/.codex/agents/*.toml) and removes only untouched copies on uninstall', () => {
  const r = cli('install', '--harness', 'codex', '--home', home);
  assert.equal(r.code, 0, r.out + r.err);

  const agentsDir = path.join(home, '.codex', 'agents');
  const tomls = readdirSync(agentsDir).filter((f) => f.endsWith('.toml'));
  assert.equal(tomls.length, AGENT_FILES.length);

  const reviewer = readFileSync(path.join(agentsDir, 'chadi-reviewer.toml'), 'utf8');
  assert.match(reviewer, /sandbox_mode = "read-only"/);
  const backend = readFileSync(path.join(agentsDir, 'chadi-backend.toml'), 'utf8');
  assert.match(backend, /sandbox_mode = "workspace-write"/);

  // Hand-edit one TOML agent and confirm uninstall keeps it while removing untouched ones.
  const edited = path.join(agentsDir, 'chadi-backend.toml');
  writeFileSync(edited, 'name = "chadi-backend"\n# user customized\n');
  const u = cli('uninstall', '--harness', 'codex', '--home', home);
  assert.equal(u.code, 0, u.out + u.err);
  assert.equal(existsSync(edited), true, 'edited codex TOML agent preserved');
  assert.equal(existsSync(path.join(agentsDir, 'chadi-reviewer.toml')), false, 'untouched codex TOML agent removed');
});

test('claudeAgentFromSource emits modern subagent frontmatter (maxTurns, disallowedTools, memory, isolation)', () => {
  const reviewer = claudeAgentFromSource('---\ndescription: Code reviewer\nsteps: 18\n---\nBody', 'chadi-reviewer.md');
  assert.match(reviewer, /^disallowedTools: Write, Edit$/m);
  assert.match(reviewer, /^maxTurns: 18$/m);
  assert.match(reviewer, /^memory: project$/m);
  assert.doesNotMatch(reviewer, /^model:/m);

  const tester = claudeAgentFromSource('---\ndescription: Test runner\n---\nBody', 'chadi-test.md');
  assert.match(tester, /^isolation: worktree$/m);
  assert.doesNotMatch(tester, /^disallowedTools:/m);

  const codexToml = codexAgentFromSource('---\ndescription: Code reviewer\n---\nReview carefully.', 'chadi-reviewer.md');
  assert.match(codexToml, /name = "chadi-reviewer"/);
  assert.match(codexToml, /sandbox_mode = "read-only"/);
});

test('BM25 memorySearch supports stemming, file-path boosting, and supersedes demotion', () => {
  const proj = path.join(home, 'proj');
  mkdirSync(proj, { recursive: true });
  const engine = createEngine({ projectRoot: proj });
  engine.init();

  const oldDec = engine.memoryStore({
    content: 'Migrating database using legacy SQL runner',
    type: 'decision',
    metadata: { file: 'src/db/migrate.ts' },
  });
  engine.memoryStore({
    content: 'Database migration now runs via Prisma dry-run pipeline',
    type: 'decision',
    metadata: { file: 'src/db/migrate.ts', supersedes: oldDec.id },
  });
  engine.memoryStore({
    content: 'Frontend button styling tokens',
    type: 'pattern',
    metadata: { file: 'src/ui/Button.tsx' },
  });

  // Stemming: query "migrations" matches "Migrating" / "migration".
  const res = engine.memorySearch({ query: 'migrations', file: 'src/db/migrate.ts' });
  assert.equal(res.ok, true);
  assert.ok(res.results.length >= 2);
  assert.match(res.results[0].content, /Prisma dry-run/, 'newer non-superseded decision ranks first');
  const oldHit = res.results.find((r) => r.id === oldDec.id);
  assert.equal(oldHit.superseded, true, 'superseded memory is annotated and demoted');
  assert.ok(res.results[0].score > oldHit.score, 'superseded memory scores lower than replacement');
});

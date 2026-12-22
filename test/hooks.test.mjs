// hooks.test.mjs — cross-harness deterministic lifecycle hook engine tests.
//
// Verifies SessionStart recall injection, PreToolUse destructive/secret/lane
// ownership blocking, safe pass-through (never auto-approves under Auto Mode),
// and Stop proof gate + loop guard across Claude Code, Antigravity (agy),
// Gemini CLI, and Codex.

import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createEngine } from '../lib/engine.mjs';
import { evaluateHook, formatPassThrough, globMatches } from '../lib/hooks.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(REPO_ROOT, 'bin', 'graphyloop.mjs');

const dirs = [];
let proj;

beforeEach(() => {
  proj = mkdtempSync(path.join(tmpdir(), 'graphyloop-hooks-'));
  dirs.push(proj);
});

after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

test('globMatches supports *, **, and POSIX/Windows separators', () => {
  assert.equal(globMatches('src/api/**', 'src/api/users/route.ts'), true);
  assert.equal(globMatches('src/api/**', 'src\\api\\auth.ts'), true);
  assert.equal(globMatches('src/api/**', 'src/web/page.tsx'), false);
  assert.equal(globMatches('lib/*.mjs', 'lib/hooks.mjs'), true);
  assert.equal(globMatches('lib/*.mjs', 'lib/sub/hooks.mjs'), false);
});

test('SessionStart injects recent non-superseded decisions and active tasks in Claude and Antigravity schemas', () => {
  const engine = createEngine({ projectRoot: proj });
  engine.init();
  const old = engine.memoryStore({ content: 'Old auth cookie strategy', type: 'decision' });
  engine.memoryStore({
    content: 'Use HttpOnly SameSite=Lax JWT session cookies',
    type: 'decision',
    metadata: { supersedes: old.id },
  });

  const claudeOut = evaluateHook('session-start', { cwd: proj, hook_event_name: 'SessionStart' }, { harness: 'claude' });
  assert.equal(claudeOut.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(claudeOut.hookSpecificOutput.additionalContext, /HttpOnly SameSite=Lax/);
  assert.doesNotMatch(claudeOut.hookSpecificOutput.additionalContext, /Old auth cookie strategy/);

  const agyOut = evaluateHook('session-start', { workspacePaths: [proj], hookEventName: 'SessionStart' }, { harness: 'agy' });
  assert.ok(Array.isArray(agyOut.injectSteps));
  assert.match(agyOut.injectSteps[0].systemMessage.systemMessage, /HttpOnly SameSite=Lax/);
});

test('PreToolUse blocks catastrophic commands and secret exfiltration, and returns {} on safe commands', () => {
  const badCmds = [
    'rm -rf /',
    'psql -c "DROP DATABASE prod"',
    'git push --force origin main',
    'git reset --hard HEAD~2',
    'cat .env.local',
    'cat .graphyloop/secrets.json',
  ];
  for (const cmd of badCmds) {
    const claude = evaluateHook('pre-tool-use', { tool_name: 'Bash', tool_input: { command: cmd } }, { harness: 'claude', cwd: proj });
    assert.equal(claude.hookSpecificOutput?.permissionDecision, 'deny', `claude must deny: ${cmd}`);

    const agy = evaluateHook('pre-tool-use', { toolCall: { name: 'run_command', args: { CommandLine: cmd } } }, { harness: 'agy', cwd: proj });
    assert.equal(agy.decision, 'deny', `agy must deny: ${cmd}`);
  }

  // Safe commands: Claude & Codex return `{}` (never auto-approving under Auto Mode),
  // whereas Antigravity (`agy`) & Gemini CLI MUST return explicit `{"decision":"allow"}`
  // because Antigravity denies tool calls when `decision` is missing/empty!
  const safeClaude = evaluateHook('pre-tool-use', { tool_name: 'Bash', tool_input: { command: 'npm test' } }, { harness: 'claude', cwd: proj });
  assert.deepEqual(safeClaude, {});
  const safeCodex = evaluateHook('pre-tool-use', { tool_name: 'Bash', tool_input: { command: 'npm test' } }, { harness: 'codex', cwd: proj });
  assert.deepEqual(safeCodex, {});
  const safeAgy = evaluateHook('pre-tool-use', { toolCall: { name: 'run_command', args: { CommandLine: 'npm test' } } }, { harness: 'agy', cwd: proj });
  assert.deepEqual(safeAgy, { decision: 'allow' });
  const safeAgyWrite = evaluateHook('pre-tool-use', { toolCall: { name: 'write_file', args: { Path: 'README.md' } } }, { harness: 'agy', cwd: proj });
  assert.deepEqual(safeAgyWrite, { decision: 'allow' });
  const safeGemini = evaluateHook('pre-tool-use', { tool_name: 'run_shell_command', tool_input: { command: 'npm test' } }, { harness: 'gemini', cwd: proj });
  assert.deepEqual(safeGemini, { decision: 'allow' });
});

test('PreToolUse enforces lane file ownership when GRAPHYLOOP_LANE is set', () => {
  const engine = createEngine({ projectRoot: proj });
  engine.init();
  engine.spawn({ type: 'coder', id: 'backend-1' });
  engine.distribute({
    tasks: [{ id: 'w1-backend', type: 'coder', description: 'API routes', owns: ['src/api/**'] }],
  });

  const denied = evaluateHook(
    'pre-tool-use',
    { tool_name: 'Edit', tool_input: { file_path: path.join(proj, 'src/ui/Button.tsx') } },
    { harness: 'claude', cwd: proj, env: { GRAPHYLOOP_LANE: 'w1-backend' } }
  );
  assert.equal(denied.hookSpecificOutput?.permissionDecision, 'deny');
  assert.match(denied.hookSpecificOutput?.permissionDecisionReason, /outside its owned globs/);

  const allowed = evaluateHook(
    'pre-tool-use',
    { tool_name: 'Edit', tool_input: { file_path: path.join(proj, 'src/api/users.ts') } },
    { harness: 'claude', cwd: proj, env: { GRAPHYLOOP_LANE: 'w1-backend' } }
  );
  assert.deepEqual(allowed, {});
});

test('Stop blocks when wave tasks are in_progress and honours continuationActive / stop_hook_active loop guard', () => {
  const engine = createEngine({ projectRoot: proj });
  engine.init();
  engine.spawn({ type: 'coder', id: 'coder-1' });
  engine.distribute({
    tasks: [{ id: 'w1-api', type: 'coder', description: 'Build API' }],
  });

  const claudeBlock = evaluateHook('stop', { cwd: proj, stop_hook_active: false }, { harness: 'claude' });
  assert.equal(claudeBlock.decision, 'block');
  assert.match(claudeBlock.reason, /w1-api/);

  const agyContinue = evaluateHook('stop', { workspacePaths: [proj], continuationActive: false }, { harness: 'agy' });
  assert.equal(agyContinue.decision, 'continue');

  const geminiDeny = evaluateHook('stop', { cwd: proj }, { harness: 'gemini' });
  assert.equal(geminiDeny.decision, 'deny');

  const codexBlock = evaluateHook('stop', { cwd: proj }, { harness: 'codex' });
  assert.equal(codexBlock.continue, false);
  assert.match(codexBlock.stopReason, /w1-api/);

  // Loop guard & safe stop: every harness gets its exact pass-through schema.
  assert.deepEqual(evaluateHook('stop', { cwd: proj, stop_hook_active: true }, { harness: 'claude' }), {});
  assert.deepEqual(evaluateHook('stop', { workspacePaths: [proj], continuationActive: true }, { harness: 'agy' }), { decision: 'allow' });
  assert.deepEqual(evaluateHook('stop', { workspacePaths: [proj], terminationReason: 'USER_CANCELED' }, { harness: 'agy' }), { decision: 'allow' });
  assert.deepEqual(evaluateHook('stop', { cwd: proj, stop_hook_active: true }, { harness: 'gemini' }), { decision: 'allow' });
  assert.deepEqual(evaluateHook('stop', { cwd: proj, stop_hook_active: true }, { harness: 'codex' }), { continue: true });
});

test('CLI `graphyloop hook` returns explicit allow on agy safe/malformed stdin and exit 2 on codex deny', () => {
  const denyPayload = JSON.stringify({
    toolCall: { name: 'run_command', args: { CommandLine: 'cat .env' } },
    workspacePaths: [proj],
  });
  const r = spawnSync(process.execPath, [BIN, 'hook', 'pre-tool-use', '--harness', 'agy'], {
    input: denyPayload,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim());
  assert.equal(out.decision, 'deny');
  assert.match(out.reason, /\.env/);

  // Safe + malformed stdin for agy MUST emit {"decision":"allow"} (never {}).
  const safeAgy = spawnSync(process.execPath, [BIN, 'hook', 'pre-tool-use', '--harness', 'agy'], {
    input: '{not valid json',
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(safeAgy.status, 0, safeAgy.stderr);
  assert.deepEqual(JSON.parse(safeAgy.stdout.trim()), { decision: 'allow' });

  // Codex PreToolUse deny exits 2 with reason on stderr.
  const codexDeny = spawnSync(process.execPath, [BIN, 'hook', 'pre-tool-use', '--harness', 'codex'], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf /' } }),
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(codexDeny.status, 2);
  assert.match(codexDeny.stderr, /rm -rf/);

  assert.deepEqual(formatPassThrough('pre-tool-use', 'agy'), { decision: 'allow' });
  assert.deepEqual(formatPassThrough('stop', 'codex'), { continue: true });
});

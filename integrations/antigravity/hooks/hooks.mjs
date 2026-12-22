#!/usr/bin/env node
// =============================================================================
// hooks.mjs — zero-dependency cross-harness lifecycle hook engine.
//
// Translates GraphyLoop Workflow v4 rules from prose into deterministic guards
// across Claude Code, Google Antigravity (agy), Gemini CLI, and OpenAI Codex.
//
// Usage:
//   npx graphyloop hook <session-start|pre-tool-use|post-tool-use|stop>
//     [--harness claude|agy|gemini|codex]
//
//   node ~/.graphyloop/lib/hooks.mjs <event> [--harness <name>]
//
// Design rules:
//   - Zero dependencies, fast (<30 ms), pure Node >= 20 ESM.
//   - Fail-open on unreadable/invalid stdin, missing state.json, or unexpected
//     errors using each harness's exact pass-through schema so a hook NEVER
//     bricks a harness session.
//   - Claude Code: returns `{}` on safe PreToolUse (never auto-approves under
//     Auto Mode). Antigravity & Gemini CLI: require explicit `{"decision":"allow"}`
//     on PreToolUse/BeforeTool and Stop/AfterAgent (`{}` causes Antigravity to
//     deny the tool call). Codex: `{"continue":true}` on Stop, exit 2 + stderr
//     on PreToolUse block.
// =============================================================================

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const STATE_REL = path.join('.graphyloop', 'state.json');

// ---------------------------------------------------------------------------
// Deterministic safety patterns (PreToolUse / BeforeTool)
// ---------------------------------------------------------------------------

const DESTRUCTIVE_SHELL_PATTERNS = [
  {
    re: /(?:^|[;&|]\s*)rm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\$HOME|\*|\.\.)(?:\s|$)/i,
    reason: 'Blocked catastrophic recursive delete (`rm -rf` on root, home, parent, or wildcard). Confirm exact target path with the user first.',
  },
  {
    re: /\b(?:drop\s+database|drop\s+schema\s+\S+\s+cascade|truncate\s+table)\b/i,
    reason: 'Blocked destructive SQL operation (`DROP DATABASE` / `DROP SCHEMA CASCADE` / `TRUNCATE TABLE`). Run a dry-run migration and get explicit user approval first.',
  },
  {
    re: /\bgit\s+push\b[^\n]*(?:--force(?!-with-lease)|-f\b)[^\n]*\b(?:main|master)\b/i,
    reason: 'Blocked force-push to main/master. Use a feature branch or get explicit user approval.',
  },
  {
    re: /\bgit\s+reset\s+--hard\b/i,
    reason: 'Blocked `git reset --hard` (discards uncommitted work). Ask the user for explicit approval or set GRAPHYLOOP_ALLOW_DESTRUCTIVE=1.',
  },
];

const SECRET_EXFIL_PATTERNS = [
  {
    re: /\b(?:cat|type|head|tail|more|less|sed|awk|get-content|gc)\b[^\n]*\.graphyloop[\\/]+secrets\.json\b/i,
    reason: 'Blocked direct read of `.graphyloop/secrets.json`. Call `secrets_status` (masked) or `env_sync` so credential values never enter model context.',
  },
  {
    re: /\b(?:cat|type|head|tail|more|less|get-content|gc)\b[^\n]*(?:^|[\s"'\\/])\.env(?:\.local|\.production|\.development)?(?:\s|["']|$)/i,
    reason: 'Blocked direct printing of `.env*` file contents. Use `secrets_status` (masked) or inspect `.env.example` instead.',
  },
];

// ---------------------------------------------------------------------------
// Payload normalization & harness detection
// ---------------------------------------------------------------------------

export function normalizeEvent(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/_/g, '-');
  if (s === 'session-start' || s === 'sessionstart' || s === 'startup') return 'session-start';
  if (s === 'pre-tool-use' || s === 'pretooluse' || s === 'beforetool' || s === 'before-tool') return 'pre-tool-use';
  if (s === 'post-tool-use' || s === 'posttooluse' || s === 'aftertool' || s === 'after-tool') return 'post-tool-use';
  if (s === 'stop' || s === 'afteragent' || s === 'after-agent') return 'stop';
  return s;
}

export function detectHarnessFromPayload(payload, explicit) {
  if (explicit) {
    const h = String(explicit).trim().toLowerCase();
    if (['claude', 'agy', 'antigravity', 'gemini', 'codex'].includes(h)) {
      return h === 'antigravity' ? 'agy' : h;
    }
  }
  if (payload && typeof payload === 'object') {
    if ('hookEventName' in payload || 'toolCall' in payload || 'conversationId' in payload) return 'agy';
    if ('hook_event_name' in payload || 'tool_name' in payload || 'session_id' in payload) return 'claude';
  }
  return 'claude';
}

function extractCwd(payload) {
  if (payload && typeof payload === 'object') {
    if (typeof payload.cwd === 'string' && payload.cwd.trim()) return payload.cwd.trim();
    if (Array.isArray(payload.workspacePaths) && typeof payload.workspacePaths[0] === 'string') {
      return payload.workspacePaths[0];
    }
  }
  return process.cwd();
}

function extractToolInfo(payload) {
  if (!payload || typeof payload !== 'object') return { name: '', args: {} };
  if (payload.toolCall && typeof payload.toolCall === 'object') {
    return {
      name: String(payload.toolCall.name || ''),
      args: payload.toolCall.args && typeof payload.toolCall.args === 'object' ? payload.toolCall.args : {},
    };
  }
  return {
    name: String(payload.tool_name || payload.toolName || payload.tool || ''),
    args: (payload.tool_input && typeof payload.tool_input === 'object')
      ? payload.tool_input
      : (payload.input && typeof payload.input === 'object' ? payload.input : {}),
  };
}

function extractCommand(toolName, args) {
  const n = toolName.toLowerCase();
  const isShell = !n || /bash|shell|command|exec|terminal|run_command/.test(n);
  if (!isShell) return '';
  for (const k of ['command', 'CommandLine', 'cmd', 'script']) {
    if (typeof args[k] === 'string' && args[k].trim()) return args[k];
  }
  return '';
}

function extractWriteFile(toolName, args) {
  const n = toolName.toLowerCase();
  if (!/write|edit|patch|replace|multi_replace|create/.test(n)) return '';
  for (const k of ['file_path', 'path', 'Path', 'TargetFile', 'filePath', 'filename']) {
    if (typeof args[k] === 'string' && args[k].trim()) return args[k];
  }
  return '';
}

function readProjectState(cwd) {
  const file = path.join(cwd, STATE_REL);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Simple glob matcher supporting `*`, `**`, and `?` over POSIX-normalized paths. */
export function globMatches(pattern, candidate) {
  const norm = (s) => String(s || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const p = norm(pattern);
  const c = norm(candidate);
  if (p === '*' || p === '**' || p === '**/*') return true;
  let re = '^';
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '*' && p[i + 1] === '*') {
      re += '.*';
      i++;
      if (p[i + 1] === '/') i++;
    } else if (p[i] === '*') {
      re += '[^/]*';
    } else if (p[i] === '?') {
      re += '[^/]';
    } else {
      re += p[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  re += '$';
  try {
    return new RegExp(re, process.platform === 'win32' ? 'i' : '').test(c);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Harness-specific response formatters
// ---------------------------------------------------------------------------

function formatContextInjection(harness, text) {
  if (!text) return {};
  if (harness === 'agy') {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: text,
          },
        },
      ],
    };
  }
  if (harness === 'claude') {
    return {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: text,
      },
    };
  }
  return { additionalContext: text };
}

export function formatPassThrough(event, harness) {
  if (event === 'pre-tool-use') {
    if (harness === 'agy' || harness === 'gemini') return { decision: 'allow' };
    return {};
  }
  if (event === 'stop') {
    if (harness === 'agy' || harness === 'gemini') return { decision: 'allow' };
    if (harness === 'codex') return { continue: true };
    return {};
  }
  return {};
}

function formatDeny(harness, reason) {
  if (harness === 'agy') {
    return { decision: 'deny', reason };
  }
  if (harness === 'claude') {
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    };
  }
  if (harness === 'gemini') {
    return { decision: 'deny', reason };
  }
  return { decision: 'block', reason };
}

function formatStopBlock(harness, reason) {
  if (harness === 'agy') {
    return { decision: 'continue', reason };
  }
  if (harness === 'gemini') {
    return { decision: 'deny', reason };
  }
  if (harness === 'codex') {
    return { continue: false, stopReason: reason };
  }
  return { decision: 'block', reason };
}

// ---------------------------------------------------------------------------
// Core hook evaluator (pure & unit-testable)
// ---------------------------------------------------------------------------

function readTasksFromState(state) {
  if (!state || typeof state !== 'object') return [];
  if (Array.isArray(state.taskQueue)) return state.taskQueue;
  if (Array.isArray(state.tasks)) return state.tasks;
  return [];
}

export function evaluateHook(rawEvent, payload = {}, opts = {}) {
  const event = normalizeEvent(rawEvent || payload?.hookEventName || payload?.hook_event_name);
  const harness = detectHarnessFromPayload(payload, opts.harness);
  const cwd = opts.cwd || extractCwd(payload);
  const env = opts.env || process.env;

  if (event === 'session-start') {
    const state = readProjectState(cwd);
    if (!state || !state.initialized) return {};
    const memories = Array.isArray(state.memories) ? state.memories : [];
    const tasks = readTasksFromState(state);

    // Exclude superseded memories and low-signal init events.
    const superseded = new Set();
    for (const m of memories) {
      const sup = m?.metadata?.supersedes;
      if (typeof sup === 'string') superseded.add(sup);
      else if (Array.isArray(sup)) sup.forEach((id) => superseded.add(id));
    }
    const signal = memories
      .filter((m) => m && !superseded.has(m.id) && ['decision', 'lesson', 'pattern'].includes(m.type))
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, 5);

    const activeTasks = tasks.filter((t) => t && (t.status === 'pending' || t.status === 'in_progress'));
    if (signal.length === 0 && activeTasks.length === 0) return {};

    const lines = ['[GraphyLoop Session Context]'];
    if (activeTasks.length > 0) {
      const ids = activeTasks.slice(0, 6).map((t) => `${t.id}(${t.status})`).join(', ');
      lines.push(`Active wave tasks (${activeTasks.length}): ${ids}. Call swarm_state before dispatching.`);
    }
    if (signal.length > 0) {
      lines.push('Recent project decisions/lessons:');
      for (const m of signal) {
        lines.push(`- [${m.type}] ${String(m.content).slice(0, 220)}`);
      }
    }
    return formatContextInjection(harness, lines.join('\n'));
  }

  if (event === 'pre-tool-use') {
    const { name, args } = extractToolInfo(payload);
    const cmd = extractCommand(name, args);
    const allowDestructive = env.GRAPHYLOOP_ALLOW_DESTRUCTIVE === '1';

    if (cmd) {
      for (const rule of SECRET_EXFIL_PATTERNS) {
        if (rule.re.test(cmd)) {
          return formatDeny(harness, `GraphyLoop guard: ${rule.reason}`);
        }
      }
      if (!allowDestructive) {
        for (const rule of DESTRUCTIVE_SHELL_PATTERNS) {
          if (rule.re.test(cmd)) {
            return formatDeny(harness, `GraphyLoop guard: ${rule.reason}`);
          }
        }
      }
    }

    // Lane file-ownership check when GRAPHYLOOP_LANE is pinned for a wave worker.
    const laneId = (env.GRAPHYLOOP_LANE || '').trim();
    const targetFile = extractWriteFile(name, args);
    if (laneId && targetFile) {
      const state = readProjectState(cwd);
      const tasks = readTasksFromState(state);
      const laneTask = tasks.find((t) => t && t.id === laneId);
      if (laneTask && Array.isArray(laneTask.owns) && laneTask.owns.length > 0) {
        const rel = path.isAbsolute(targetFile)
          ? path.relative(cwd, targetFile).replace(/\\/g, '/')
          : targetFile.replace(/\\/g, '/').replace(/^\.\//, '');
        const allowed = laneTask.owns.some((glob) => globMatches(glob, rel));
        if (!allowed) {
          return formatDeny(
            harness,
            `GraphyLoop lane guard: task "${laneId}" attempted to edit "${rel}", outside its owned globs [${laneTask.owns.join(', ')}]. Report under Blocked instead of crossing lanes.`
          );
        }
      }
    }

    return formatPassThrough('pre-tool-use', harness);
  }

  if (event === 'post-tool-use') {
    return formatPassThrough('post-tool-use', harness);
  }

  if (event === 'stop') {
    // Never create an infinite Stop loop.
    if (payload?.stop_hook_active === true || payload?.continuationActive === true) {
      return formatPassThrough('stop', harness);
    }
    const term = String(payload?.terminationReason || '').toUpperCase();
    if (term === 'USER_CANCELED' || term === 'ERROR' || term === 'MAX_INVOCATIONS') {
      return formatPassThrough('stop', harness);
    }

    const state = readProjectState(cwd);
    if (!state || !state.initialized) return formatPassThrough('stop', harness);
    const active = readTasksFromState(state).filter(
      (t) => t && (t.status === 'in_progress' || (t.status === 'pending' && Boolean(t.assignedTo)))
    );
    if (active.length > 0) {
      const ids = active.slice(0, 5).map((t) => t.id).join(', ');
      return formatStopBlock(
        harness,
        `GraphyLoop proof gate: ${active.length} assigned wave task(s) still unfinished (${ids}). Verify with real evidence, call task_record, and record a 1-line memory_store entry before finishing.`
      );
    }
    return formatPassThrough('stop', harness);
  }

  return formatPassThrough(event, harness);
}

// ---------------------------------------------------------------------------
// CLI entry (reads JSON payload from stdin, writes JSON decision to stdout)
// ---------------------------------------------------------------------------

function readAllStdin(stream) {
  return new Promise((resolveStdin) => {
    if (!stream || stream.isTTY) return resolveStdin('');
    let data = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => { data += chunk; });
    stream.on('end', () => resolveStdin(data));
    stream.on('error', () => resolveStdin(data));
  });
}

function parseHookCliArgs(argv) {
  let event = '';
  let harness = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--harness' && argv[i + 1]) { harness = argv[++i]; continue; }
    if (a.startsWith('--harness=')) { harness = a.slice('--harness='.length); continue; }
    if (!a.startsWith('-') && !event) event = a;
  }
  return { event, harness };
}

export async function runHookCli(argv = process.argv.slice(2), io = {}) {
  const stdin = io.stdin || process.stdin;
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const { event: rawEvent, harness: explicitHarness } = parseHookCliArgs(argv);

  const raw = await readAllStdin(stdin);
  let payload = {};
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') payload = parsed;
    } catch {
      payload = {}; // fail open on malformed stdin
    }
  }

  const event = normalizeEvent(rawEvent || payload?.hookEventName || payload?.hook_event_name);
  const harness = detectHarnessFromPayload(payload, explicitHarness);
  const out = evaluateHook(rawEvent, payload, { harness: explicitHarness });

  // Codex PreToolUse blocks via exit code 2 + stderr message.
  if (harness === 'codex' && event === 'pre-tool-use' && out && out.decision === 'block') {
    stderr.write(`${out.reason || 'Blocked by GraphyLoop guard'}\n`);
    stdout.write(`${JSON.stringify(out)}\n`);
    return 2;
  }

  stdout.write(`${JSON.stringify(out)}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runHookCli().then((code) => process.exit(code)).catch(() => {
    const { event, harness } = parseHookCliArgs(process.argv.slice(2));
    const safe = formatPassThrough(normalizeEvent(event), detectHarnessFromPayload({}, harness));
    process.stdout.write(`${JSON.stringify(safe)}\n`);
    process.exit(0);
  });
}

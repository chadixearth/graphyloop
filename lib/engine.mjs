/**
 * GraphyLoop engine — swarm coordination + persistent memory over a single
 * JSON state file. Zero dependencies, Node >= 20.
 *
 * Every consumer shares this module rather than reimplementing the rules:
 *   adapter/cli.mjs   thin CLI wrapper (argv in, JSON on stdout)
 *   lib/mcp.mjs       MCP server, in-process (no child process per tool call)
 *
 * Its location is deliberate. Installed, the tree is
 *   ~/.graphyloop/lib/engine.mjs
 *   ~/.graphyloop/lib/mcp.mjs        -> ./engine.mjs
 *   ~/.graphyloop/graphyloop/cli.mjs -> ../lib/engine.mjs
 * which is the same relative shape as the repo, so both entry points resolve
 * the engine with one import specifier and no path juggling.
 *
 * Every method returns a plain object: { ok: true, ... } or { error: '...' }.
 * Nothing here prints, exits, or reads argv.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, renameSync, rmdirSync, statSync, readdirSync } from 'node:fs';
import { backoff, isTransientFsError, retryTransient, writeFileAtomic } from './safe-fs.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { createSecrets, PROVIDER_NAMES } from './secrets.mjs';
import { detectStack, preflight as runPreflight } from './stack.mjs';
import { planFeature as buildPlan, ALL_FOOTERS, footerFor } from './planner.mjs';

export const STATE_FILE = '.graphyloop/state.json';
// Pre-0.1.2 location. graphyloop drives four harnesses, so parking state under
// a `.opencode` directory was wrong for three of them; existing files migrate
// on first load.
export const LEGACY_STATE_FILE = '.opencode/graphyloop/state.json';

export const DEFAULT_CAPS = {
  coder: ['code', 'debug', 'implement', 'refactor'],
  tester: ['test', 'validate', 'e2e', 'coverage'],
  reviewer: ['review', 'analyze', 'audit'],
  architect: ['design', 'plan', 'architecture'],
  explorer: ['explore', 'search', 'map', 'analyze'],
  security: ['audit', 'scan', 'harden', 'review'],
  coordinator: ['coordinate', 'route', 'manage', 'orchestrate'],
  frontend: ['ui', 'layout', 'component', 'style'],
  data: ['schema', 'migration', 'query', 'seed'],
};

export const AGENT_TYPES = Object.keys(DEFAULT_CAPS);

export const MEMORY_TYPES = ['decision', 'pattern', 'lesson', 'event', 'task'];

// Re-exported so adapter/cli.mjs keeps resolving everything through one module.
export const SECRET_PROVIDERS = PROVIDER_NAMES;

// Skills graphyloop ships and installs itself (lib/install-skills.mjs). Since
// 0.3.0 the bundle is the full personal library (70 skills). Resolved at module
// load: the repo tree answers from its skills/ directory; the installed core
// (~/.graphyloop) has no skills/ dir, so STATIC_GRAPHYLOOP_SKILLS is the
// fallback there. Keep the static list in sync with skills/ when shipping.
const REPO_SKILLS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'skills');
export const STATIC_GRAPHYLOOP_SKILLS = [
  'ai-video-prompt-engineer',
  'api-contract-design',
  'api-hardening',
  'brainstorming',
  'cavecrew',
  'caveman',
  'caveman-commit',
  'caveman-compress',
  'caveman-help',
  'caveman-review',
  'council',
  'database-migrations',
  'deep-research',
  'dependency-audit',
  'deployment-patterns',
  'e2e-testing',
  'error-handling',
  'exa-search',
  'finishing-a-development-branch',
  'frontend-security',
  'github-ops',
  'graphify',
  'graphyloop-waves',
  'graphyloop-workflow',
  'gsap-core',
  'gsap-frameworks',
  'gsap-performance',
  'gsap-plugins',
  'gsap-react',
  'gsap-scrolltrigger',
  'gsap-timeline',
  'gsap-utils',
  'high-end-visual-design',
  'image-to-code',
  'last30days',
  'minimalist-ui',
  'postgres-patterns',
  'prisma-patterns',
  'receiving-code-review',
  'redesign-existing-projects',
  'remotion-video-creation',
  'requesting-code-review',
  'search-first',
  'secrets-hygiene',
  'security-review',
  'security-scan',
  'short-video-production',
  'story-engineering',
  'supabase-setup',
  'swarm-memory',
  'systematic-debugging',
  'tdd-workflow',
  'terminal-ops',
  'threejs-animation',
  'threejs-fundamentals',
  'threejs-geometry',
  'threejs-interaction',
  'threejs-lighting',
  'threejs-loaders',
  'threejs-materials',
  'threejs-postprocessing',
  'threejs-shaders',
  'threejs-textures',
  'using-git-worktrees',
  'vercel-deploy',
  'verification-before-completion',
  'video-ai-automation',
  'web-accessibility',
  'web-performance',
  'writing-plans',
];
export const GRAPHYLOOP_SKILLS = existsSync(REPO_SKILLS_DIR)
  ? readdirSync(REPO_SKILLS_DIR)
      .filter((n) => existsSync(resolve(REPO_SKILLS_DIR, n, 'SKILL.md')))
      .sort()
  : STATIC_GRAPHYLOOP_SKILLS;

// The skills graphyloop itself authors (the rest of the bundle is third-party).
// install-skills uses this to decide which manifest-less skills `update` may
// back up and replace.
export const AUTHORED_SKILLS = [
  'graphyloop-waves',
  'graphyloop-workflow',
  'api-contract-design',
  'api-hardening',
  'frontend-security',
  'web-accessibility',
  'web-performance',
  'dependency-audit',
  'supabase-setup',
  'vercel-deploy',
  'secrets-hygiene',
  'swarm-memory',
];

// Skills the squad's agent files route on but the bundle does not ship — they
// come from the user's own collections. Reported as missing so an agent can
// say so in one line instead of pretending to have loaded one.
//
// This list must stay in sync with the `Primary:` / `Supporting:` lines of
// agents/*.md — test/skills.test.mjs fails the build when an agent routes on a
// name that is neither bundled nor listed here, because a silent gap is exactly
// what makes skills_status report "missing: []" while a subagent is told to load
// something that exists nowhere.
export const REFERENCED_SKILLS = [
  'ai-regression-testing',
  'api-connector-builder',
  'benchmark-optimization-loop',
  'design-taste-frontend',
  'hyperframes',
  'remotion-to-hyperframes',
];

const AGENT_TO_OPENCODE = {
  coder: 'chadi-backend', tester: 'chadi-test', reviewer: 'chadi-reviewer',
  architect: 'chadi-architect', explorer: 'chadi-explorer', security: 'chadi-security',
  coordinator: 'general', frontend: 'chadi-frontend', data: 'chadi-data',
};

const LOCK_STALE_MS = 30000;
// Staleness is checked on every Nth wait, not every one. Only a holder that
// died leaves a lock that old, so there is no hurry, and on Windows each check
// is a handle on the lock directory: one open while the holder removes it
// leaves the directory "delete pending" for the next mkdir.
const STALE_CHECK_EVERY = 8;
const DAY_MS = 86400000;

/**
 * Lowercased searchable text per memory entry, built on first use.
 *
 * Keyed by the entry object in a WeakMap so nothing has to invalidate it: the
 * entry is immutable once stored, and a state re-parse yields fresh objects that
 * simply get their own text. Shared across engines in the process because the
 * key is the object itself, not a path.
 */
const SEARCH_TEXT = new WeakMap();
const SEARCH_INDEX = new WeakMap();

/**
 * Lightweight zero-dep English stemmer for memory recall. Only stems plain
 * alphabetic words of length >= 5 so identifiers like `mod-3` or `v4` stay intact.
 */
function stemToken(word) {
  if (word.length < 5 || !/^[a-z]+$/.test(word)) return word;
  if (word.endsWith('ingly') && word.length > 7) return word.slice(0, -5);
  if (word.endsWith('ation') && word.length > 7) return word.slice(0, -5);
  if (word.endsWith('ment') && word.length > 6) return word.slice(0, -4);
  if (word.endsWith('ness') && word.length > 6) return word.slice(0, -4);
  if (word.endsWith('ies') && word.length > 5) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ied') && word.length > 5) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('es') && word.length > 5) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 4) return word.slice(0, -1);
  return word;
}

function tokenizeForSearch(str) {
  const raw = String(str || '').toLowerCase();
  const parts = raw.split(/[^a-z0-9_./-]+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    out.push(p);
    // Split path/identifier segments so `src/auth.ts` also indexes `src`, `auth`, `ts`.
    if (/[_./-]/.test(p)) {
      for (const seg of p.split(/[_./-]+/)) {
        if (seg && seg !== p) out.push(seg);
      }
    }
  }
  return out;
}

function searchText(m) {
  let text = SEARCH_TEXT.get(m);
  if (text === undefined) {
    text = (m.metadata ? `${m.content} ${JSON.stringify(m.metadata)}` : String(m.content ?? '')).toLowerCase();
    SEARCH_TEXT.set(m, text);
  }
  return text;
}

function searchDoc(m) {
  let doc = SEARCH_INDEX.get(m);
  if (doc === undefined) {
    const text = searchText(m);
    const tokens = tokenizeForSearch(text);
    const tf = new Map();
    const stemTf = new Map();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
      const st = stemToken(tok);
      stemTf.set(st, (stemTf.get(st) || 0) + 1);
    }
    const files = new Set();
    const addFile = (f) => {
      if (typeof f !== 'string' || !f.trim()) return;
      const norm = f.replace(/\\/g, '/').toLowerCase().trim();
      files.add(norm);
      const base = norm.split('/').pop();
      if (base) files.add(base);
    };
    if (m.metadata && typeof m.metadata === 'object') {
      addFile(m.metadata.file);
      addFile(m.metadata.path);
      if (Array.isArray(m.metadata.files)) m.metadata.files.forEach(addFile);
    }
    doc = { text, length: tokens.length || 1, tf, stemTf, files };
    SEARCH_INDEX.set(m, doc);
  }
  return doc;
}

function freshState() {
  return {
    initialized: false, topology: 'hierarchical', maxAgents: 8,
    agents: [], memories: [], tasksCompleted: 0, tasksFailed: 0, taskQueue: [],
  };
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const MAX_WAVE = 99;

/**
 * Split pending work into what can run now and what is still waiting.
 *
 * A task is ready when every id in its dependsOn is a completed task in the
 * queue. An id that does not exist counts as unsatisfied on purpose: silently
 * treating a typo'd dependency as "nothing to wait for" would dispatch a wave-2
 * integration task before its builders had run, which is the exact failure
 * dependency tracking exists to prevent.
 */
export function taskReadiness(queue) {
  const tasks = Array.isArray(queue) ? queue : [];
  // The common case for a fresh or memory-only session is an empty queue, and
  // status() calls this on every single request.
  if (tasks.length === 0) return { ready: [], blocked: [], byWave: {} };
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const ready = [];
  const blocked = [];
  for (const t of tasks) {
    if (t.status !== 'pending') continue;
    const deps = Array.isArray(t.dependsOn) ? t.dependsOn : [];
    const waitingOn = [];
    const unknown = [];
    for (const dep of deps) {
      const found = byId.get(dep);
      if (!found) { unknown.push(dep); waitingOn.push(dep); continue; }
      if (found.status !== 'completed') waitingOn.push(dep);
    }
    if (waitingOn.length === 0) ready.push(t);
    else blocked.push({ taskId: t.id, wave: t.wave ?? 0, waitingOn, unknownDeps: unknown });
  }
  const byWave = {};
  for (const t of tasks) {
    const w = String(t.wave ?? 0);
    byWave[w] = byWave[w] || { total: 0, pending: 0, completed: 0, failed: 0 };
    byWave[w].total++;
    if (t.status === 'pending') byWave[w].pending++;
    else if (t.status === 'completed') byWave[w].completed++;
    else if (t.status === 'failed') byWave[w].failed++;
  }
  return { ready, blocked, byWave };
}

/**
 * @param {object} [opts]
 * @param {string} [opts.projectRoot]   defaults to GRAPHYLOOP_PROJECT_ROOT or cwd
 * @param {number} [opts.maxMemories]   memory log cap (oldest dropped first)
 * @param {number} [opts.maxTasks]      task queue cap (only settled tasks dropped)
 * @param {number} [opts.lockTimeoutMs] how long a write waits for the lock
 */
export function createEngine(opts = {}) {
  const projectRoot = opts.projectRoot || process.env.GRAPHYLOOP_PROJECT_ROOT || process.cwd();
  const maxMemories = Math.max(1, Number(opts.maxMemories ?? process.env.GRAPHYLOOP_MAX_MEMORIES) || 2000);
  const maxTasks = Math.max(1, Number(opts.maxTasks ?? process.env.GRAPHYLOOP_MAX_TASKS) || 500);
  const lockTimeoutMs = Math.max(100, Number(opts.lockTimeoutMs ?? process.env.GRAPHYLOOP_LOCK_TIMEOUT_MS) || 10000);
  const prettyState = opts.prettyState ?? process.env.GRAPHYLOOP_PRETTY_STATE === '1';

  const statePath = resolve(projectRoot, STATE_FILE);
  const legacyPath = resolve(projectRoot, LEGACY_STATE_FILE);
  const lockPath = `${statePath}.lock`;
  const stateDir = dirname(statePath);

  // ---------------------------------------------------------------------------
  // Hot-path caching
  //
  // Every tool call used to pay existsSync + readFileSync + JSON.parse of the
  // whole state file — 2.4 ms for a read-only `status` at 800 memories, and the
  // same cost again inside every write. A harness makes hundreds of calls per
  // session, so that parse was the dominant latency in the whole server.
  //
  // The cache is validated against the file's stat signature, never against a
  // timer: mtime + size + inode + ctime. Our own writes are tmp-file + rename,
  // which changes the inode every time, so any write by any process — this
  // engine, a spawned CLI, a second harness — invalidates the cache on the next
  // call. A stale read is therefore not possible, only a re-parse.
  // ---------------------------------------------------------------------------
  let cache = null;        // { sig, state }
  let dirEnsured = false;  // .graphyloop/ exists (checked once, not per write)
  let migrationTried = false;
  let savedInTxn = false;  // did the current withLock body actually persist?
  const metrics = { loads: 0, parses: 0, writes: 0, lockWaits: 0, searches: 0 };

  function statSig(st) {
    // ino is 0 on some Windows filesystems, so never rely on it alone.
    return `${st.mtimeMs}:${st.size}:${st.ino}:${st.ctimeMs}`;
  }

  function ensureStateDir() {
    if (dirEnsured) return;
    mkdirSync(stateDir, { recursive: true });
    dirEnsured = true;
  }

  // Move a pre-0.1.2 state file. Renaming rather than copying avoids a split
  // brain where the two files drift apart.
  function migrateLegacyState() {
    if (existsSync(statePath) || !existsSync(legacyPath)) return false;
    ensureStateDir();
    try {
      renameSync(legacyPath, statePath);
    } catch {
      // Rename can fail across mount boundaries; fall back to copy + unlink.
      try {
        writeFileSync(statePath, readFileSync(legacyPath));
        unlinkSync(legacyPath);
      } catch {
        return false;
      }
    }
    return true;
  }

  function loadState() {
    metrics.loads++;
    let st;
    try {
      st = retryTransient(() => statSync(statePath));
    } catch (e) {
      // Only a missing file means "no state yet". Any other error used to read
      // as a fresh state, and the next init (or the MCP server's auto-init)
      // then saved that empty state over every memory in the real file.
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e;
      // The legacy location only matters when there is no state file, so the
      // migration probe costs two syscalls once per engine instead of per call.
      if (!migrationTried) {
        migrationTried = true;
        if (migrateLegacyState()) return loadState();
      }
      cache = null;
      return freshState();
    }
    const sig = statSig(st);
    if (cache && cache.sig === sig) return cache.state;
    metrics.parses++;
    let text;
    try {
      text = retryTransient(() => readFileSync(statePath, 'utf-8'));
    } catch (e) {
      if (e.code === 'ENOENT') { cache = null; return freshState(); } // cleaned up since the stat
      // Unreadable is not corrupt. A file another program holds open must be
      // reported, never quarantined and replaced by an empty state.
      throw e;
    }
    let state;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('state is not an object');
      // Spread over the defaults so a state file written by an older version
      // (or missing a key) cannot crash a command that iterates it.
      state = { ...freshState(), ...parsed };
    } catch {
      // A truncated or hand-edited state file would otherwise brick every later
      // command. Keep it for forensics and continue from a fresh state.
      try { renameSync(statePath, `${statePath}.corrupt-${stamp()}`); } catch { /* best effort */ }
      cache = null;
      return freshState();
    }
    cache = { sig, state };
    return state;
  }

  function saveState(s) {
    ensureStateDir();
    if (Array.isArray(s.memories) && s.memories.length > maxMemories) {
      s.memories = s.memories.slice(-maxMemories);
    }
    // Unfinished work is never dropped; only the oldest settled tasks are, so
    // pendingTasks and load balancing stay correct at any history length.
    if (Array.isArray(s.taskQueue) && s.taskQueue.length > maxTasks) {
      const isOpen = (t) => t.status === 'pending' || t.status === 'in-progress';
      const open = s.taskQueue.filter(isOpen);
      const settled = s.taskQueue.filter((t) => !isOpen(t));
      const keep = new Set([...open, ...settled.slice(-Math.max(0, maxTasks - open.length))]);
      s.taskQueue = s.taskQueue.filter((t) => keep.has(t));
    }
    // tmp + rename: parallel swarm agents share this file, and a crash mid-write
    // must never leave an unparsable state behind.
    //
    // Compact by default: two-space indent nearly doubled the bytes written on
    // every single mutation (a 2000-memory store is ~1 MB pretty vs ~600 KB
    // compact) and the file is machine state, not a config a human edits. Set
    // GRAPHYLOOP_PRETTY_STATE=1 when you do want to read it by eye.
    writeFileAtomic(statePath, prettyState ? JSON.stringify(s, null, 2) : JSON.stringify(s));
    metrics.writes++;
    savedInTxn = true;
    // Re-stamp rather than drop: the next call (very often a read of what was
    // just written) then costs one stat instead of a full parse.
    try {
      cache = { sig: statSig(statSync(statePath)), state: s };
    } catch {
      cache = null;
    }
  }

  // mkdir is atomic on every platform, which makes it a dependency-free mutex.
  // Without it two concurrent writers silently drop one of the two updates.
  //
  // Uncontended cost is one syscall: the parent directory is created on demand
  // from the ENOENT path instead of an unconditional recursive mkdir per write.
  //
  // On Windows, mkdir on a lock directory its holder has just removed answers
  // EPERM until the last handle on it closes. That is contention, not a
  // permission problem, so it waits like EEXIST. Throwing it made the writer
  // report an error and drop its update (2 runs in 40 at 32 parallel writers).
  function acquireLock() {
    const deadline = Date.now() + lockTimeoutMs;
    for (let attempt = 0; ; attempt++) {
      try {
        mkdirSync(lockPath);
        return lockPath;
      } catch (e) {
        if (e.code === 'ENOENT' && !dirEnsured) {
          ensureStateDir(); // first write in a fresh project
          continue;
        }
        if (e.code !== 'EEXIST' && !isTransientFsError(e)) throw e;
      }
      if (attempt % STALE_CHECK_EVERY === STALE_CHECK_EVERY - 1 && clearStaleLock()) continue;
      if (Date.now() >= deadline) return null;
      metrics.lockWaits++;
      // A state write takes ~1 ms, so a flat 20 ms sleep made every contended
      // writer wait an order of magnitude longer than the work it was waiting
      // for. Escalate instead: sub-ms first, 20 ms only for a long holder.
      backoff(attempt);
    }
  }

  // True when the lock is gone now (cleared as stale, or already released).
  function clearStaleLock() {
    try {
      if (Date.now() - statSync(lockPath).mtimeMs <= LOCK_STALE_MS) return false;
      rmdirSync(lockPath);
      return true;
    } catch (e) {
      return e.code === 'ENOENT';
    }
  }

  function releaseLock(lock) {
    if (!lock) return;
    // A lock left behind makes every later writer wait for LOCK_STALE_MS, so a
    // transient Windows refusal is retried instead of ignored.
    try { retryTransient(() => rmdirSync(lock)); } catch { /* already gone */ }
  }

  // Serialises a read-modify-write against every other process on this file.
  function withLock(fn) {
    const lock = acquireLock();
    if (!lock) {
      return { error: `timed out after ${lockTimeoutMs}ms waiting for the graphyloop state lock (${lockPath}); a stale lock is cleared automatically after ${LOCK_STALE_MS}ms` };
    }
    savedInTxn = false;
    try {
      return fn();
    } finally {
      // A body that mutated the loaded state but returned before saving (an
      // error path) must not leave that mutation visible in the cache. Dropping
      // it costs one re-parse on the next call and keeps the cache honest.
      if (!savedInTxn) cache = null;
      releaseLock(lock);
    }
  }

  const memoryId = () => `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // ---------------------------------------------------------------------------
  // Stack detection cache
  //
  // detectStack() reads package.json, lockfiles, config files and the schema
  // tree. plan_feature, env_sync and preflight each called it fresh, so planning
  // one feature re-scanned the project several times. The manifest's stat
  // signature is the invalidator: install a dependency or edit package.json and
  // the next call re-detects.
  // ---------------------------------------------------------------------------
  let stackCache = null; // { sig, stack }

  function manifestSig() {
    try {
      const st = statSync(resolve(projectRoot, 'package.json'));
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return 'no-package-json';
    }
  }

  function cachedStack() {
    const sig = manifestSig();
    if (stackCache && stackCache.sig === sig) return stackCache.stack;
    let stack = null;
    let error = null;
    try {
      stack = detectStack(projectRoot);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    stackCache = { sig, stack, error };
    return stack;
  }

  return {
    projectRoot,
    stateFile: statePath,

    init() {
      return withLock(() => {
        const s = loadState();
        if (s.initialized) return { ok: true, message: 'already initialized', agents: s.agents.length };
        s.initialized = true;
        s.topology = 'hierarchical';
        s.maxAgents = 8;
        s.agents = [{
          id: 'swarm-leader', type: 'coordinator', status: 'active',
          capabilities: ['coordinate', 'route', 'orchestrate'], role: 'leader',
          tasksCompleted: 0, tasksFailed: 0, successRate: 1.0, health: 'healthy',
          createdAt: Date.now(), lastActive: Date.now(),
        }];
        // Append, never replace: re-initializing after a shutdown used to wipe
        // the memory log, destroying the very thing it exists to preserve.
        if (!Array.isArray(s.memories)) s.memories = [];
        s.memories.push({
          id: `evt-${Date.now()}`, agentId: 'system',
          content: 'GraphyLoop adapter initialized', type: 'event',
          timestamp: Date.now(),
          metadata: { eventType: 'init', topology: 'hierarchical', maxAgents: 8 },
        });
        saveState(s);
        return { ok: true, agents: 1, topology: 'hierarchical', memories: s.memories.length };
      });
    },

    status() {
      const s = loadState();
      if (!s.initialized) return { initialized: false, stateFile: statePath };
      // Wave view: after a wave-1 task is recorded, the caller needs to know
      // what that unblocked without re-deriving the DAG itself.
      const { ready, blocked, byWave } = taskReadiness(s.taskQueue);
      return {
        initialized: true, topology: s.topology, stateFile: statePath,
        agents: s.agents.length,
        activeAgents: s.agents.filter((a) => a.status === 'active').length,
        tasksCompleted: s.tasksCompleted, tasksFailed: s.tasksFailed,
        memories: s.memories.length,
        pendingTasks: s.taskQueue.filter((t) => t.status === 'pending').length,
        readyTasks: ready.length,
        blockedTasks: blocked.length,
        nextReady: ready.slice(0, 10).map((t) => ({ id: t.id, wave: t.wave ?? 0, assignedTo: t.assignedTo })),
        blocked: blocked.slice(0, 10),
        waves: byWave,
        agentsList: s.agents.map((a) => ({ id: a.id, type: a.type, status: a.status, role: a.role, health: a.health })),
      };
    },

    spawn({ type, id, capabilities, role } = {}) {
      return withLock(() => {
        const s = loadState();
        if (!s.initialized) return { error: 'not initialized — run init first' };
        if (!AGENT_TYPES.includes(type)) {
          return { error: `unknown agent type "${type}" (expected one of: ${AGENT_TYPES.join(', ')})` };
        }
        if (id && s.agents.some((a) => a.id === id)) return { error: `agent id "${id}" already exists` };
        if (s.agents.length >= s.maxAgents) return { error: `max agents (${s.maxAgents}) reached` };

        const caps = capabilities ? String(capabilities).split(',') : (DEFAULT_CAPS[type] || []);
        const agent = {
          id: id || `${type}-${Date.now()}`,
          type, status: 'active', capabilities: caps,
          role: role || (s.topology === 'hierarchical' ? 'worker' : 'peer'),
          tasksCompleted: 0, tasksFailed: 0, successRate: 1.0, health: 'healthy',
          createdAt: Date.now(), lastActive: Date.now(),
        };
        s.agents.push(agent);
        s.memories.push({
          id: `evt-${Date.now()}`, agentId: 'system',
          content: `Agent ${agent.id} spawned (type: ${type})`, type: 'event',
          timestamp: Date.now(),
          metadata: { eventType: 'agent-spawn', agentId: agent.id, type },
        });
        saveState(s);
        return { ok: true, agent };
      });
    },

    distribute({ tasks } = {}) {
      return withLock(() => {
        const s = loadState();
        if (!s.initialized) return { error: 'not initialized' };
        if (!Array.isArray(tasks)) return { error: 'tasks must be a JSON array' };
        const bad = tasks.findIndex((t) => !t || typeof t !== 'object' || !t.id);
        if (bad >= 0) return { error: `task at index ${bad} is missing an "id"` };
        for (const t of tasks) {
          if (t.wave !== undefined && t.wave !== null
              && (!Number.isInteger(Number(t.wave)) || Number(t.wave) < 0 || Number(t.wave) > MAX_WAVE)) {
            return { error: `task "${t.id}" has an invalid wave (expected an integer 0-${MAX_WAVE})` };
          }
          if (t.dependsOn !== undefined && t.dependsOn !== null && !Array.isArray(t.dependsOn)) {
            return { error: `task "${t.id}" has an invalid dependsOn (expected an array of task ids)` };
          }
          if (Array.isArray(t.dependsOn) && t.dependsOn.some((d) => typeof d !== 'string' || !d.trim())) {
            return { error: `task "${t.id}" has a non-string id in dependsOn` };
          }
          if (Array.isArray(t.dependsOn) && t.dependsOn.includes(t.id)) {
            return { error: `task "${t.id}" depends on itself` };
          }
        }

        const activeAgents = s.agents.filter((a) => a.status === 'active');
        if (activeAgents.length === 0) return { error: 'no active agents' };

        const agentLoads = new Map();
        for (const a of activeAgents) {
          agentLoads.set(a.id, s.taskQueue.filter((t) => t.assignedTo === a.id && t.status === 'in-progress').length);
        }

        const assignments = [];
        for (const task of tasks) {
          // Capability match: the task type matches a capability or the agent type.
          const capable = activeAgents.filter((a) => (a.capabilities || []).includes(task.type) || a.type === task.type);
          const pool = capable.length > 0 ? capable : activeAgents;
          const best = pool.sort((a, b) => (agentLoads.get(a.id) || 0) - (agentLoads.get(b.id) || 0))[0];

          agentLoads.set(best.id, (agentLoads.get(best.id) || 0) + 1);
          const wave = task.wave === undefined || task.wave === null ? 0 : Number(task.wave);
          const dependsOn = Array.isArray(task.dependsOn) ? task.dependsOn : [];
          s.taskQueue.push({ ...task, wave, dependsOn, status: 'pending', assignedTo: best.id });

          const owns = Array.isArray(task.owns) ? task.owns : [];
          assignments.push({
            taskId: task.id,
            agentId: best.id,
            wave,
            dependsOn,
            opencodeAgentType: task.agent || AGENT_TO_OPENCODE[best.type] || 'general',
            prompt: [
              `[Swarm Task: ${task.id}]  wave ${wave}`,
              `Agent: ${best.id} (${best.type})`,
              `Priority: ${task.priority}`,
              // Any footer already on the brief (the planner appends one per lane
              // kind) is stripped and re-appended, so the prompt carries exactly
              // one, as its LAST line.
              `Task: ${ALL_FOOTERS.reduce((d, f) => d.split(f).join(''), String(task.description || '')).trim()}`,
              // Exclusive ownership and a named acceptance check are what keep a
              // parallel wave from turning into two agents editing one file and
              // neither proving the result.
              owns.length ? `Files you own EXCLUSIVELY (touch nothing else): ${owns.join(', ')}` : '',
              task.acceptance ? `Acceptance check: ${task.acceptance}` : '',
              dependsOn.length ? `Depends on: ${dependsOn.join(', ')} (their output is your input — do not re-do their work)` : '',
              task.gate ? `GATE before acting: ${task.gate}` : '',
              '',
              `Execute as a ${best.type}. Return results with file paths.`,
              footerFor({ wave: task.wave, lane: task.lane }),
            ].filter(Boolean).join('\n'),
          });
        }

        const { ready, blocked, byWave } = taskReadiness(s.taskQueue);
        const readyIds = new Set(ready.map((t) => t.id));
        for (const a of assignments) a.ready = readyIds.has(a.taskId);

        saveState(s);
        return {
          ok: true,
          assignments,
          waves: byWave,
          // dispatchNow is the whole point of wave support: hand the caller the
          // subset it may fan out immediately instead of the full list.
          dispatchNow: assignments.filter((a) => a.ready).map((a) => a.taskId),
          blocked: blocked.filter((b) => tasks.some((t) => t.id === b.taskId)),
        };
      });
    },

    record({ taskId, status, agentId, error } = {}) {
      return withLock(() => {
        const s = loadState();
        if (!s.initialized) return { error: 'not initialized' };
        if (!taskId || !String(taskId).trim()) return { error: 'need --taskId' };
        if (status !== 'completed' && status !== 'failed') {
          return { error: 'status must be "completed" or "failed"' };
        }

        const task = s.taskQueue.find((t) => t.id === taskId);
        const agent = s.agents.find((a) => a.id === (agentId || (task && task.assignedTo)));

        if (task) {
          task.status = status;
          if (status === 'failed' && error) task.error = String(error);
          else if (status === 'completed') delete task.error;
        }
        if (agent) {
          agent.status = 'active';
          agent.lastActive = Date.now();
          if (status === 'completed') { agent.tasksCompleted++; s.tasksCompleted++; }
          else { agent.tasksFailed++; s.tasksFailed++; }
          const total = agent.tasksCompleted + agent.tasksFailed;
          agent.successRate = total > 0 ? agent.tasksCompleted / total : 1.0;
          agent.health = agent.successRate < 0.5 ? 'unhealthy' : agent.successRate < 0.8 ? 'degraded' : 'healthy';
        }

        saveState(s);
        // What this result unblocked. Without it the caller has to re-derive the
        // DAG after every record just to find out whether the next wave may go.
        const { ready } = taskReadiness(s.taskQueue);
        const unblocked = ready
          .filter((t) => Array.isArray(t.dependsOn) && t.dependsOn.includes(taskId))
          .map((t) => ({ id: t.id, wave: t.wave ?? 0, assignedTo: t.assignedTo }));
        // taskFound/agentFound: a typo'd id used to look identical to a real
        // record, silently dropping the metrics update.
        return {
          ok: true, taskId, status,
          agentId: agent ? agent.id : undefined,
          ...(status === 'failed' && error ? { taskError: String(error) } : {}),
          taskFound: !!task, agentFound: !!agent,
          unblocked,
          readyTasks: ready.length,
        };
      });
    },

    memoryStore({ agent, content, type, metadata } = {}) {
      return withLock(() => {
        const s = loadState();
        if (!s.initialized) return { error: 'not initialized' };
        if (!content || !String(content).trim()) return { error: 'need --content' };
        if (type && !MEMORY_TYPES.includes(type)) {
          return { error: `unknown memory type "${type}" (expected one of: ${MEMORY_TYPES.join(', ')})` };
        }

        let meta = metadata;
        if (typeof meta === 'string') {
          if (meta.trim()) {
            try { meta = JSON.parse(meta); } catch { meta = undefined; }
          } else {
            meta = undefined;
          }
        }

        const entry = {
          id: memoryId(),
          agentId: agent || 'system',
          content: String(content),
          type: type || 'event',
          timestamp: Date.now(),
          metadata: meta,
        };
        s.memories.push(entry);
        saveState(s);
        return { ok: true, id: entry.id, totalMemories: s.memories.length };
      });
    },

    /**
     * BM25 + stemmed keyword search with file-path boost, supersedes demotion,
     * recency bias and an optional type filter.
     *
     * Token stats and lowercased searchable text are built once per entry and
     * cached in a WeakMap keyed by the entry itself, so warm and cold engines
     * yield identical rankings while repeated recalls stay sub-millisecond.
     */
    memorySearch({ query, limit, type, file } = {}) {
      const s = loadState();
      if (!s.initialized) return { error: 'not initialized' };
      // An empty query matches every memory (''.includes is always true), which
      // would dump the whole store into the agent's context.
      if (!query || !String(query).trim()) return { error: 'need --query' };
      if (type && !MEMORY_TYPES.includes(type)) {
        return { error: `unknown memory type "${type}" (expected one of: ${MEMORY_TYPES.join(', ')})` };
      }
      metrics.searches++;

      const k = Math.max(1, parseInt(limit, 10) || 10);
      const q = String(query).toLowerCase().trim();
      const rawTerms = q.split(/\s+/).filter(Boolean);
      const stems = rawTerms.map((t) => stemToken(t));
      const termCount = rawTerms.length;
      const multiTerm = termCount > 1;
      const fileNorm = typeof file === 'string' && file.trim()
        ? file.replace(/\\/g, '/').toLowerCase().trim()
        : '';
      const fileBase = fileNorm ? fileNorm.split('/').pop() : '';
      const now = Date.now();
      const all = Array.isArray(s.memories) ? s.memories : [];

      // Track ids superseded by newer decisions/lessons so stale entries sink.
      const superseded = new Set();
      for (const m of all) {
        const sup = m && m.metadata && m.metadata.supersedes;
        if (typeof sup === 'string' && sup.trim()) superseded.add(sup.trim());
        else if (Array.isArray(sup)) {
          for (const id of sup) if (typeof id === 'string' && id.trim()) superseded.add(id.trim());
        }
      }

      const candidates = [];
      let totalLen = 0;
      const df = new Array(termCount).fill(0);
      for (const m of all) {
        if (type && m.type !== type) continue;
        const doc = searchDoc(m);
        candidates.push({ m, doc });
        totalLen += doc.length;
        for (let i = 0; i < termCount; i++) {
          const t = rawTerms[i];
          const st = stems[i];
          if (doc.tf.has(t) || doc.stemTf.has(st) || doc.text.includes(t)) df[i]++;
        }
      }

      const N = candidates.length;
      const avgdl = N > 0 ? totalLen / N : 1;
      const k1 = 1.2;
      const b = 0.75;
      const scored = [];

      for (const { m, doc } of candidates) {
        let bm25 = 0;
        let hits = 0;
        for (let i = 0; i < termCount; i++) {
          const t = rawTerms[i];
          const st = stems[i];
          const exactFreq = doc.tf.get(t) || 0;
          const stemFreq = doc.stemTf.get(st) || 0;
          const substrHit = exactFreq === 0 && stemFreq === 0 && doc.text.includes(t) ? 1 : 0;
          const freq = exactFreq > 0 ? exactFreq : stemFreq > 0 ? stemFreq * 0.85 : substrHit * 0.75;
          if (freq <= 0) continue;
          hits++;
          const idf = Math.log(1 + (N - df[i] + 0.5) / (df[i] + 0.5));
          const denom = freq + k1 * (1 - b + (b * doc.length) / avgdl);
          bm25 += idf * ((freq * (k1 + 1)) / denom);
        }
        const fileMatched = Boolean(fileNorm) && (
          doc.files.has(fileNorm) ||
          (fileBase && doc.files.has(fileBase)) ||
          doc.text.includes(fileNorm) ||
          (fileBase && doc.text.includes(fileBase))
        );
        if (hits === 0 && !fileMatched) continue;

        let score = bm25 + hits / termCount;
        // Exact phrase bonus (single-term exact match or multi-term phrase).
        if (!multiTerm || doc.text.includes(q)) score += 2.5 / termCount;
        if (fileMatched) score += 3.0;
        // Recency: full bonus today, ~half after two weeks, never zero.
        const ageDays = Math.max(0, (now - (m.timestamp || 0)) / DAY_MS);
        score *= 1 + 0.5 * Math.exp(-ageDays / 14);
        const isSuperseded = superseded.has(m.id);
        if (isSuperseded) score *= 0.25;

        scored.push({
          ...m,
          ...(isSuperseded ? { superseded: true } : {}),
          score: Math.round(score * 1000) / 1000,
        });
      }

      const results = scored.sort((a, b) => b.score - a.score || b.timestamp - a.timestamp).slice(0, k);
      return { ok: true, total: all.length, searched: N, results };
    },

    /** Return up to `limit` most recent memories, newest first (optional type filter). */
    recentMemories({ limit = 20, type } = {}) {
      const s = loadState();
      if (!s.initialized) return { error: 'not initialized' };
      if (type && !MEMORY_TYPES.includes(type)) {
        return { error: `unknown memory type "${type}" (expected one of: ${MEMORY_TYPES.join(', ')})` };
      }
      const k = Math.max(1, parseInt(limit, 10) || 20);
      const all = Array.isArray(s.memories) ? s.memories : [];
      const filtered = type ? all.filter((m) => m.type === type) : all;
      const results = [...filtered].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)).slice(0, k);
      return { ok: true, total: all.length, results };
    },

    /**
     * Delete a memory by id. A store that can only be appended to will repeat a
     * wrong lesson forever; this is the correction path.
     */
    memoryForget({ id } = {}) {
      return withLock(() => {
        const s = loadState();
        if (!s.initialized) return { error: 'not initialized' };
        if (!id || !String(id).trim()) return { error: 'need --id (from memory_search results)' };
        const idx = s.memories.findIndex((m) => m.id === id);
        if (idx < 0) return { error: `no memory with id "${id}"` };
        const [removed] = s.memories.splice(idx, 1);
        saveState(s);
        return { ok: true, removed, totalMemories: s.memories.length };
      });
    },

    shutdown() {
      return withLock(() => {
        const s = loadState();
        s.initialized = false;
        s.agents.forEach((a) => { a.status = 'terminated'; });
        s.memories.push({
          id: `evt-${Date.now()}`, agentId: 'system',
          content: 'GraphyLoop adapter shutdown', type: 'event', timestamp: Date.now(),
        });
        saveState(s);
        return { ok: true, message: 'shutdown complete' };
      });
    },

    // -----------------------------------------------------------------------
    // Planning
    // -----------------------------------------------------------------------

    /**
     * Turn a feature request into a wave plan (see lib/planner.mjs). Pure
     * computation plus one audit memory, so it is safe to call before any agent
     * has been spawned.
     */
    planFeature({ goal, includeDeploy, maxParallel } = {}) {
      const stack = cachedStack();
      const plan = buildPlan({ goal, stack, includeDeploy, maxParallel });
      if (plan.error) return plan;
      plan.stack = stack
        ? {
          framework: stack.frameworkLabel, pkgManager: stack.pkgManager,
          supabase: stack.db.supabase, deployTarget: stack.deploy.target,
          testScript: stack.scripts.test, buildScript: stack.scripts.build,
        }
        : null;
      // Best effort: metrics in Gate 5 are only real if the plan shape was
      // recorded when it was chosen, not remembered afterwards.
      if (plan.tasks.length) {
        try {
          withLock(() => {
            const s = loadState();
            if (!s.initialized) return null;
            s.memories.push({
              id: `evt-${Date.now()}`, agentId: 'system',
              content: `PLAN shape=${plan.shape} lanes=${plan.lanes.join('+')} waves=${plan.waves.length} tasks=${plan.tasks.length} goal="${plan.goal.slice(0, 120)}"`,
              type: 'decision', timestamp: Date.now(),
              metadata: { eventType: 'plan-feature', slug: plan.slug, shape: plan.shape, lanes: plan.lanes },
            });
            saveState(s);
            return null;
          });
        } catch { /* planning must not fail because memory could not be written */ }
      }
      return plan;
    },

    // -----------------------------------------------------------------------
    // Secrets / env / preflight
    //
    // Values never come back out of these methods — status is masked, env_sync
    // moves values file-to-file. See lib/secrets.mjs for the reasoning.
    // -----------------------------------------------------------------------

    secretsStatus({ provider } = {}) {
      return createSecrets({ projectRoot }).status({ provider });
    },

    secretsSet({ key, value, provider } = {}) {
      const secrets = createSecrets({ projectRoot });
      const result = secrets.set({ key, value, provider });
      if (result.error) return result;
      try {
        withLock(() => {
          const s = loadState();
          if (!s.initialized) return null;
          // Key NAME only. Writing the value here would put it in state.json,
          // which is exactly what the store exists to avoid.
          s.memories.push({
            id: `evt-${Date.now()}`, agentId: 'system',
            content: `SECRET ${result.replaced ? 'updated' : 'stored'} ${result.key} (${result.kind}) for ${result.provider || 'unknown provider'}`,
            type: 'event', timestamp: Date.now(),
            metadata: { eventType: 'secret-set', key: result.key, provider: result.provider },
          });
          saveState(s);
          return null;
        });
      } catch { /* audit trail is best effort */ }
      return result;
    },

    secretsForget({ key } = {}) {
      return createSecrets({ projectRoot }).forget({ key });
    },

    envSync({ target, providers, framework, force } = {}) {
      const secrets = createSecrets({ projectRoot });
      let fw = framework;
      if (!fw) {
        const stack = cachedStack();
        fw = stack ? stack.framework : undefined;
      }
      return secrets.envSync({ target, providers, framework: fw, force });
    },

    preflight({ target } = {}) {
      return runPreflight({ projectRoot, target, stack: cachedStack() });
    },

    stack() {
      const detected = cachedStack();
      if (!detected) return { error: `stack detection failed: ${stackCache?.error || 'unknown reason'}` };
      return { ok: true, ...detected };
    },

    /**
     * Diagnostics for the hot path — how many times state was loaded, how many
     * of those actually re-parsed the file, writes, lock waits, searches.
     *
     * This exists so "the cache works" is a test assertion rather than a claim:
     * N read-only calls must cost exactly one parse. Also handy when a harness
     * feels slow — a parse count equal to the load count means something outside
     * this process is writing state between every call.
     */
    metrics() {
      return { ...metrics, cached: Boolean(cache), stateFile: statePath };
    },

    /**
     * Which skills are actually installed on this machine.
     *
     * Agents route on skill names, so "is it there?" has to be answerable at
     * runtime — otherwise a subagent either fakes a skill it does not have or
     * skips discipline it does. Reads the harness skill roots directly rather
     * than trusting the installer's report, because a user can add or remove a
     * skill at any time.
     */
    skills() {
      const home = process.env.GRAPHYLOOP_HOME || homedir();
      // dsh discovers skills in <project>/.dsh/skills and <project>/.agents/skills,
      // then $DSH_HOME/skills and $DSH_AGENTS_HOME/skills; Codex, Cursor and
      // Gemini CLI also discover user skills in ~/.agents/skills (Agent Skills standard).
      const dshHome = (process.env.DSH_HOME || '').trim() || resolve(home, '.dsh');
      const agentsHome = (process.env.DSH_AGENTS_HOME || '').trim() || resolve(home, '.agents');
      const roots = [
        { harness: 'project', dir: resolve(projectRoot, '.opencode', 'skills') },
        { harness: 'project-dsh', dir: resolve(projectRoot, '.dsh', 'skills') },
        { harness: 'project-agents', dir: resolve(projectRoot, '.agents', 'skills') },
        { harness: 'opencode', dir: resolve(home, '.config', 'opencode', 'skills') },
        { harness: 'claude', dir: resolve(home, '.claude', 'skills') },
        { harness: 'dsh', dir: resolve(dshHome, 'skills') },
        { harness: 'omp', dir: resolve(home, '.omp', 'agent', 'skills') },
        { harness: 'gemini', dir: resolve(home, '.gemini', 'skills') },
        { harness: 'agy', dir: resolve(home, '.gemini', 'config', 'plugins', 'graphyloop', 'skills') },
        { harness: 'agents', dir: resolve(agentsHome, 'skills') },
      ];
      const installed = new Set();
      const rootReport = [];
      for (const { harness, dir } of roots) {
        if (!existsSync(dir)) { rootReport.push({ harness, dir, present: false, count: 0 }); continue; }
        let names = [];
        try {
          names = readdirSync(dir).filter((name) => existsSync(resolve(dir, name, 'SKILL.md')));
        } catch { names = []; }
        for (const n of names) installed.add(n);
        rootReport.push({ harness, dir, present: true, count: names.length });
      }
      const missing = (list) => list.filter((n) => !installed.has(n));
      return {
        ok: true,
        roots: rootReport,
        installedCount: installed.size,
        bundled: {
          expected: GRAPHYLOOP_SKILLS,
          installed: GRAPHYLOOP_SKILLS.filter((n) => installed.has(n)),
          missing: missing(GRAPHYLOOP_SKILLS),
        },
        referenced: {
          installed: REFERENCED_SKILLS.filter((n) => installed.has(n)),
          missing: missing(REFERENCED_SKILLS),
        },
        installed: [...installed].sort(),
        note: GRAPHYLOOP_SKILLS.every((n) => installed.has(n))
          ? 'graphyloop skills are installed — load them with the skill tool'
          : 'graphyloop skills are missing from every skill root: run `npx -y graphyloop@latest update`',
      };
    },

    cleanup() {
      return withLock(() => {
        const removed = [];
        for (const [rel, path] of [[STATE_FILE, statePath], [LEGACY_STATE_FILE, legacyPath]]) {
          if (!existsSync(path)) continue;
          try { unlinkSync(path); removed.push(rel); } catch { /* ignore */ }
        }
        return { ok: true, message: 'state file removed', removed };
      });
    },
  };
}

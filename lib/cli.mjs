#!/usr/bin/env node
// graphyloop - multi-harness CLI (B6).
//
// Zero-dependency ESM (Node >= 20). Entry point for the npx CLI
// (bin/graphyloop.mjs) and the legacy setup.mjs delegate.
//
// Subcommands:
//   install   install graphyloop core + harness adapters (per-harness installers); also the default with no command
//   update    refresh an existing install in place (--check reports drift only)
//   doctor    detect installed harnesses and print a table (always exit 0)
//   status    show graphyloop swarm status via the core CLI (if installed)
//   uninstall remove only what graphyloop added (keeps user data + backups)
//   mcp       run the MCP stdio server (delegates to lib/mcp.mjs)
//
// Flags (unknown flags ignored, forward compat):
//   --harness opencode|claude|codex|cursor|dsh|omp|gemini|all, comma list allowed
//             (default: all detected; "all" forces every one)
//   --home DIR (default os.homedir(); overrides ALL harness root resolution)
//   --force, --skip-agents, --skip-workflow, --no-config-merge,
//   --config-dir DIR, --graphyloop-dir DIR, --json, --version, --help
//
// No command = install.
//
// Exit codes: 0 ok, 1 error (prints `ERROR: ...` on stderr).

import { existsSync, readFileSync, readdirSync, lstatSync, unlinkSync, rmdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { CORE_LIB_FILES } from './install-core.mjs';
import { bundledSkills, skillFiles, readSkillManifest, hashFile, SKILL_MANIFEST, DSH_SKILLS_SRC } from './install-skills.mjs';
import { dshHome } from './detect.mjs';
import {
  patchBlock,
  legacyPatchBlocks,
  patchFileHeader,
  hasPatchRow,
  isEmptyPatchList,
  PATCH_ROW_ID as DSH_PATCH_ROW_ID,
  LIBRARY_DIR as DSH_LIBRARY_DIR,
} from './install-dsh.mjs';

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// cli.mjs lives in lib/, so the repo root is two levels up.
const REPO_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PLUGIN_ENTRY = './plugins/graphyloop/plugin.js';

const HARNESS_NAMES = ['opencode', 'claude', 'codex', 'cursor', 'dsh', 'omp', 'gemini', 'agy'];

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------

/**
 * @param {string[]} argv
 * @returns {object} normalized options (unknown flags ignored)
 */
export function parseArgs(argv) {
  const opts = {
    command: null,
    harness: undefined,
    home: os.homedir(),
    configDir: null,
    graphyloopDir: null,
    force: false,
    skipAgents: false,
    skipWorkflow: false,
    noConfigMerge: false,
    json: false,
    check: false,
    help: false,
    version: false,
    // Flags that are not install flags (--check/--dry-run/--json/unknown), in argv
    // order. Only consulted when no command was given.
    strayFlags: [],
    positionals: [],
  };

  // Returns { value, next } for `--flag value` and `--flag=value` forms.
  const flagValue = (i, flag) => {
    const arg = argv[i];
    if (arg.startsWith(`${flag}=`)) return { value: arg.slice(flag.length + 1), next: i };
    return { value: argv[i + 1] ?? null, next: i + 1 };
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--version' || arg === '-v') { opts.version = true; continue; }
    if (arg === '--force') { opts.force = true; continue; }
    if (arg === '--skip-agents') { opts.skipAgents = true; continue; }
    if (arg === '--skip-workflow') { opts.skipWorkflow = true; continue; }
    if (arg === '--no-config-merge') { opts.noConfigMerge = true; continue; }
    if (arg === '--json') { opts.json = true; opts.strayFlags.push(arg); continue; }
    if (arg === '--check' || arg === '--dry-run') { opts.check = true; opts.strayFlags.push(arg); continue; }
    if (arg === '--harness' || arg.startsWith('--harness=')) {
      const t = flagValue(i, '--harness');
      if (t.value) opts.harness = t.value;
      i = t.next;
      continue;
    }
    if (arg === '--home' || arg.startsWith('--home=')) {
      const t = flagValue(i, '--home');
      if (t.value) opts.home = t.value;
      i = t.next;
      continue;
    }
    if (arg === '--config-dir' || arg.startsWith('--config-dir=')) {
      const t = flagValue(i, '--config-dir');
      if (t.value) opts.configDir = t.value;
      i = t.next;
      continue;
    }
    if (arg === '--graphyloop-dir' || arg.startsWith('--graphyloop-dir=')) {
      const t = flagValue(i, '--graphyloop-dir');
      if (t.value) opts.graphyloopDir = t.value;
      i = t.next;
      continue;
    }
    if (arg.startsWith('-')) { opts.strayFlags.push(arg); continue; } // unknown flag: ignored once a command is given (forward compat)
    if (opts.command === null) opts.command = arg;
    else opts.positionals.push(arg);
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Help / version
// ---------------------------------------------------------------------------

function helpText() {
  return `graphyloop ${PKG.version} - agentic workflow kit for any AI coding harness

Usage:
  graphyloop                      Same as "graphyloop install" (detected harnesses)
  graphyloop install [--harness opencode|claude|codex|cursor|dsh|omp|gemini|agy|all] [flags]
  graphyloop update [--check] [--harness ...]
  graphyloop doctor
  graphyloop status [--json]
  graphyloop uninstall [--harness ...] [--home DIR]
  graphyloop mcp
  graphyloop hook <session-start|pre-tool-use|post-tool-use|stop> [--harness claude|agy|gemini|codex]
  graphyloop --version | --help

Commands:
  install    Detect installed harnesses and install graphyloop core + adapters.
             Running graphyloop with no command does this. With no --harness,
             every harness detected under --home is installed (all 8 when none
             is detected); an explicit harness name installs it regardless.
  update     Refresh an existing install in place, in the harnesses graphyloop
             is already in (--harness adds one): overwrites graphyloop-owned
             files (backups first), repairs missing core files, keeps your
             config keys and edited agents. --check reports the version drift
             and exits without writing anything.
  doctor     Detect harnesses, show whether graphyloop is wired into each one
             (with a fix: command when not) + the installed core version.
             Ends with GRAPH_LOOP_DOCTOR_OK or GRAPH_LOOP_DOCTOR_ISSUES <n>. Exit 0.
  status     Print graphyloop swarm status via the core CLI (~/.graphyloop/graphyloop/cli.mjs).
  uninstall  Remove only what graphyloop added (never user data; backups kept).
  mcp        Run the MCP stdio server (15 tools, resources, prompts, 2026-07-28 bundled skills).
  hook       Run a deterministic cross-harness lifecycle hook (reads JSON on stdin).

Harnesses (8): opencode (OpenCode), claude (Claude Code), codex (Codex CLI),
  cursor (Cursor), dsh (DeepSeek Harness), omp (Oh My Pi), gemini (Gemini CLI),
  agy (Google Antigravity CLI / IDE).
  Codex and Cursor also install the bundled skills into ~/.agents/skills.

Flags:
  --harness <list>       One or more of: opencode | claude | codex | cursor | dsh |
                         omp | gemini | agy | all. Comma-separated, e.g. claude,agy.
                         Default: every detected harness.
  --home <DIR>           Home directory to install into (default os.homedir()).
                         Overrides ALL harness root resolution.
  --force                Overwrite existing files (timestamped backups made).
                         Never replaces your own omp AGENTS.md / Gemini GEMINI.md.
  --check                update only: report drift, write nothing. (--dry-run is the same.)
  --skip-agents          Skip agent/prompt/skill file install.
  --skip-workflow        Skip AGENTS.md rule install.
  --no-config-merge      Skip opencode.json merge (plugin/commands/default_agent).
  --config-dir <DIR>     OpenCode config root (default <home>/.config/opencode).
  --graphyloop-dir <DIR>      GraphyLoop adapter target (default <home>/.graphyloop/graphyloop).
  --json                 Machine-readable output where supported (status).
  --version, --help      Print version / this help and exit 0.

Exit codes: 0 ok, 1 error. With a command, unknown flags are ignored (forward
compat); with no command, any flag other than the install flags is an error.
"install" has no dry-run: preview with "graphyloop doctor".
`;
}

// ---------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------

const HARNESS_MODULES = {
  opencode: './install-opencode.mjs',
  claude: './install-claude.mjs',
  codex: './install-codex.mjs',
  cursor: './install-cursor.mjs',
  dsh: './install-dsh.mjs',
  omp: './install-omp.mjs',
  gemini: './install-gemini.mjs',
  agy: './install-agy.mjs',
};

function resolveDir(value, cwd) {
  return value ? path.resolve(cwd, value) : null;
}

/**
 * Select harness names to operate on. 'all' -> every harness currently
 * detected under homeDir; an explicit name -> just that harness.
 */
function selectHarnesses(opts, detected) {
  if (opts.harness === undefined) {
    // No --harness flag: install for every harness that is present.
    return detected.filter((h) => h.present).map((h) => h.name);
  }
  // --harness accepts one name, a comma list (claude,omp) or "all". "all"
  // forces every supported harness regardless of detection (fresh machines
  // have no harness configs yet).
  const parts = String(opts.harness).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (parts.includes('all')) return [...HARNESS_NAMES];
  const unknown = parts.filter((p) => !HARNESS_NAMES.includes(p));
  if (parts.length === 0 || unknown.length > 0) {
    throw new Error(`unknown harness "${unknown.length ? unknown.join(', ') : opts.harness}" (expected one of: ${HARNESS_NAMES.join(', ')}, all)`);
  }
  return [...new Set(parts)];
}

/** One "start the workflow" line per harness for the install Next steps. */
const NEXT_STEP = {
  opencode: 'OpenCode:      ask the primary agent to run /chadi-init',
  claude: 'Claude Code:   ask the primary agent to run /chadi-init',
  codex: 'Codex:         run /prompts:chadi-init (skills in ~/.agents/skills)',
  cursor: 'Cursor:        ask "run the graphyloop workflow init" (graphyloop MCP tools + skills in ~/.agents/skills)',
  dsh: 'DeepSeek Harness: load skill graphyloop-squad',
  omp: 'Oh My Pi:      ask "run the graphyloop workflow init" (skill graphyloop-workflow)',
  gemini: 'Gemini CLI:    run /chadi-init (or ask "run the graphyloop workflow init")',
  agy: 'Antigravity:   restart agy / IDE — native plugin loads rules, hooks, skills & MCP',
};

async function cmdInstall(opts, stdout, stderr) {
  const detect = await import('./detect.mjs');
  const detected = detect.detectHarnesses(opts.home);
  const present = new Map(detected.map((h) => [h.name, h.present]));
  const names = selectHarnesses(opts, detected);
  if (names.length === 0) {
    // Fresh machine with no harness configs yet: install all of them so the
    // first run "just works" no matter which harness the user opens next.
    stdout.write(`No harnesses detected under ${opts.home} — installing for all ${HARNESS_NAMES.length} harnesses (${HARNESS_NAMES.join(', ')}) so you are ready either way. Pass --harness <name> to target one.\n`);
    names.push(...HARNESS_NAMES);
  }

  const ctx = {
    homeDir: opts.home,
    force: opts.force,
    skipAgents: opts.skipAgents,
    skipWorkflow: opts.skipWorkflow,
    noConfigMerge: opts.noConfigMerge,
    configDir: resolveDir(opts.configDir, process.cwd()),
    graphyloopDir: resolveDir(opts.graphyloopDir, process.cwd()),
    log: (msg) => stdout.write(`${msg}\n`),
  };

  stdout.write(`graphyloop installer (${PKG.version})\n`);
  stdout.write(`  home:    ${opts.home}\n`);
  stdout.write(`  harness: ${names.length ? names.join(', ') : '(none detected)'}\n`);
  stdout.write('\n');

  const results = [];
  const warnings = [];

  // Core first (adapter + plugin + MCP server under ~/.graphyloop).
  const core = await import('./install-core.mjs');
  results.push(await core.install(ctx));

  for (const name of names) {
    let mod;
    try {
      mod = await import(HARNESS_MODULES[name]);
    } catch (err) {
      const detail = err && err.code === 'ERR_MODULE_NOT_FOUND'
        ? `installer for harness "${name}" not built yet (${HARNESS_MODULES[name]})`
        : (err && err.message ? err.message : String(err));
      throw new Error(`failed to load ${HARNESS_MODULES[name]}: ${detail}`);
    }
    if (typeof mod.install !== 'function') {
      throw new Error(`${HARNESS_MODULES[name]} does not export install(ctx)`);
    }
    const res = await mod.install(ctx);
    results.push(res);
    if (res.warnings && res.warnings.length) warnings.push(...res.warnings.map((w) => `[${res.harness}] ${w}`));
  }

  // Per-harness report rows.
  stdout.write('\nInstall report:\n');
  const rows = results.map((r) => ({
    harness: r.harness,
    present: r.harness === 'core' ? '-' : present.get(r.harness) ? 'yes' : 'no',
    copied: r.copied ?? 0,
    skipped: r.skipped ?? 0,
    merged: r.merged ?? 0,
    warnings: (r.warnings && r.warnings.length) || 0,
  }));
  const pad = (s, w) => String(s).padEnd(w);
  const w0 = Math.max(...rows.map((r) => r.harness.length)) + 1;
  stdout.write(`  ${pad('harness', w0)} ${pad('present', 8)} ${pad('copied', 7)} ${pad('skipped', 8)} ${pad('merged', 7)} warnings\n`);
  for (const r of rows) {
    stdout.write(`  ${pad(r.harness, w0)} ${pad(r.present, 8)} ${pad(r.copied, 7)} ${pad(r.skipped, 8)} ${pad(r.merged, 7)} ${r.warnings}\n`);
  }
  for (const w of warnings) stdout.write(`  WARN: ${w}\n`);

  stdout.write('\nNext steps:\n');
  stdout.write('  1. Restart your harness(es).\n');
  stdout.write('  2. Open a real project (not your home or system directory).\n');
  stdout.write('  3. Start the workflow:\n');
  for (const name of names) stdout.write(`       ${NEXT_STEP[name]}\n`);
  stdout.write('  Check the wiring any time with: npx graphyloop doctor\n');
  stdout.write('\nGRAPH_LOOP_INSTALLED\n');
  return 0;
}

// ---------------------------------------------------------------------------
// Update (seamless refresh of an existing install)
// ---------------------------------------------------------------------------

/** Compare dotted versions numerically; prerelease suffixes are ignored. */
function compareVersions(a, b) {
  const parse = (v) => String(v || '0').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * What is actually installed under <home>/.graphyloop right now.
 *
 * Two independent failure modes matter here, which is why this reports both a
 * version and a file list: an older version (behind on features) and a tree
 * missing files a newer engine imports (behind AND broken). A version-only
 * check would call the second case "up to date".
 */
export function coreState(home, runningVersion) {
  const coreDir = path.join(home, '.graphyloop');
  const pkgFile = path.join(coreDir, 'package.json');
  let installedVersion = null;
  if (existsSync(pkgFile)) {
    try { installedVersion = JSON.parse(readFileSync(pkgFile, 'utf8')).version ?? null; } catch { installedVersion = null; }
  }

  const expected = [
    path.join('graphyloop', 'cli.mjs'),
    'mcp-server.mjs',
    ...CORE_LIB_FILES.map((f) => path.join('lib', f)),
    path.join('plugins', 'graphyloop', 'plugin.js'),
  ];
  const missing = expected.filter((rel) => !existsSync(path.join(coreDir, rel)));
  const installed = existsSync(coreDir) && missing.length < expected.length;

  let status;
  if (!installed) status = 'not-installed';
  else if (missing.length > 0) status = 'incomplete';
  else if (!installedVersion) status = 'unknown-version';
  else if (compareVersions(installedVersion, runningVersion) < 0) status = 'update-available';
  else if (compareVersions(installedVersion, runningVersion) > 0) status = 'newer-than-package';
  else status = 'up-to-date';

  return {
    coreDir,
    installed,
    installedVersion,
    runningVersion,
    missing,
    status,
    needsUpdate: status === 'update-available' || status === 'incomplete' || status === 'not-installed' || status === 'unknown-version',
  };
}

async function cmdUpdate(opts, stdout, stderr) {
  const state = coreState(opts.home, PKG.version);

  if (opts.check) {
    if (opts.json) {
      stdout.write(`${JSON.stringify(state, null, 2)}\n`);
      return 0;
    }
    stdout.write(`graphyloop update check (this package: ${PKG.version})\n`);
    stdout.write(`  core dir:       ${state.coreDir}\n`);
    stdout.write(`  installed core: ${state.installedVersion ?? '(none)'}\n`);
    stdout.write(`  status:         ${state.status}\n`);
    if (state.missing.length) stdout.write(`  missing files:  ${state.missing.join(', ')}\n`);
    stdout.write(state.needsUpdate
      ? '\nRun: npx -y graphyloop@latest update\n'
      : '\nNothing to do — the installed core matches this package.\n');
    stdout.write('GRAPH_LOOP_UPDATE_CHECK\n');
    return 0;
  }

  stdout.write(`graphyloop update: ${state.installedVersion ?? '(not installed)'} -> ${PKG.version}\n`);
  if (state.missing.length) stdout.write(`  repairing missing core files: ${state.missing.join(', ')}\n`);
  stdout.write('  user config keys, agent edits and *.bak-* backups are preserved; every overwrite is backed up first.\n\n');

  // An update is an install that is allowed to overwrite graphyloop-owned files.
  // The harness installers still merge config instead of replacing it, so the
  // user's plugin list, MCP entries, models and default_agent survive.
  //
  // Without --harness it refreshes only the harnesses graphyloop is already in
  // (a stale entry counts, so a broken install is still repaired). A harness you
  // never added graphyloop to stays untouched; a machine with no graphyloop
  // entry anywhere gets a first install.
  let harness = opts.harness;
  if (harness === undefined) {
    const detect = await import('./detect.mjs');
    const present = detect.detectHarnesses(opts.home).filter((h) => h.present);
    const withGraphyloop = present.filter((h) => harnessWiring(h, opts).entry).map((h) => h.name);
    const without = present.map((h) => h.name).filter((name) => !withGraphyloop.includes(name));
    if (withGraphyloop.length > 0) {
      harness = withGraphyloop.join(',');
      if (without.length > 0) {
        stdout.write(`  not touching ${without.join(', ')}: graphyloop was never installed there (add it: npx graphyloop install --harness ${without.join(',')})\n\n`);
      }
    }
  }
  const code = await cmdInstall({ ...opts, harness, force: true }, stdout, stderr);
  if (code !== 0) return code;

  const after = coreState(opts.home, PKG.version);
  stdout.write(`\nCore now at ${after.installedVersion ?? '(unknown)'} (${after.status})\n`);
  if (after.missing.length) {
    stderr.write(`WARN: still missing after update: ${after.missing.join(', ')}\n`);
  }
  stdout.write('Restart your harness so it reloads the plugin and MCP server.\n');
  stdout.write('GRAPH_LOOP_UPDATED\n');
  return 0;
}

// ---------------------------------------------------------------------------
// Doctor
// ---------------------------------------------------------------------------

/** Parsed `args` of the `[mcp_servers.graphyloop]` table in a codex config.toml. */
function codexMcpTarget(file) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return null; }
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === '[mcp_servers.graphyloop]');
  if (start < 0) return null;
  for (let i = start + 1; i < lines.length && !/^\s*\[/.test(lines[i]); i++) {
    const m = /^\s*args\s*=\s*\[\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/.exec(lines[i]);
    if (m) return m[1] !== undefined ? m[1].replace(/\\(["\\])/g, '$1') : m[2];
  }
  return null;
}

function readJsonObject(file) {
  try {
    const json = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return json && typeof json === 'object' && !Array.isArray(json) ? json : null;
  } catch { return null; }
}

/** mcpServers.graphyloop in a JSON file: `entry` when present, `live` when it points at an mcp-server.mjs that exists. */
function jsonMcpWiring(file) {
  const json = readJsonObject(file);
  const servers = json && json.mcpServers;
  const entry = servers && typeof servers === 'object' ? servers.graphyloop : null;
  if (!entry || typeof entry !== 'object') return { entry: false, live: false };
  const target = Array.isArray(entry.args) ? entry.args.find((a) => typeof a === 'string' && a.endsWith('mcp-server.mjs')) : null;
  return { entry: true, live: Boolean(target) && existsSync(target) };
}

/**
 * How graphyloop is wired into this harness: `entry` when its MCP/plugin entry
 * exists, `live` when the file that entry points at exists too. A
 * present-but-not-live harness is the usual "tools missing" cause after a
 * partial install.
 */
function harnessWiring(h, opts) {
  const coreMcp = path.join(opts.home, '.graphyloop', 'mcp-server.mjs');
  switch (h.name) {
    case 'opencode': {
      const configDir = resolveDir(opts.configDir, process.cwd()) || h.rootDir;
      const json = readJsonObject(path.join(configDir, 'opencode.json'));
      const entry = Boolean(json) && Array.isArray(json.plugin)
        && json.plugin.some((p) => typeof p === 'string' && p.includes('graphyloop'));
      return { entry, live: entry && existsSync(path.join(configDir, 'plugins', 'graphyloop', 'plugin.js')) };
    }
    case 'claude':
    case 'cursor':
    case 'omp':
    case 'gemini':
    case 'agy': return jsonMcpWiring(h.configPath);
    case 'codex': {
      const target = codexMcpTarget(h.configPath);
      return { entry: target !== null, live: Boolean(target) && target.endsWith('mcp-server.mjs') && existsSync(target) };
    }
    case 'dsh': {
      let text;
      try { text = readFileSync(h.configPath, 'utf8'); } catch { return { entry: false, live: false }; }
      const entry = hasPatchRow(text);
      return { entry, live: entry && existsSync(coreMcp) };
    }
    default: return { entry: false, live: false };
  }
}

function doctorFixCommand(name, home) {
  let real = null;
  try { real = os.homedir(); } catch { real = null; }
  const homeFlag = real && path.resolve(home) === path.resolve(real)
    ? ''
    : ` --home ${/\s/.test(home) ? `"${home}"` : home}`;
  return `npx -y graphyloop install --harness ${name}${homeFlag}`;
}

async function cmdDoctor(opts, stdout, stderr) {
  const detect = await import('./detect.mjs');
  const harnesses = detect.detectHarnesses(opts.home);
  const pad = (s, w) => String(s).padEnd(w);
  const w0 = Math.max(...harnesses.map((h) => h.name.length)) + 1;
  const w1 = Math.max(...harnesses.map((h) => (h.present ? 'present' : 'absent').length), 'present'.length) + 2;
  const w2 = 'wired'.length + 2;
  stdout.write(`graphyloop doctor (${PKG.version}) - harness detection for ${opts.home}\n`);
  stdout.write(`  ${pad('harness', w0)} ${pad('present', w1)} ${pad('wired', w2)} configPath\n`);
  let issues = 0;
  for (const h of harnesses) {
    const wired = h.present ? harnessWiring(h, opts).live : null;
    const wiredCol = wired === null ? '-' : wired ? 'yes' : 'no';
    stdout.write(`  ${pad(h.name, w0)} ${pad(h.present ? 'present' : 'absent', w1)} ${pad(wiredCol, w2)} ${h.configPath ?? '(n/a)'}\n`);
    if (wired === false) {
      issues++;
      stdout.write(`  ${pad('', w0)} fix: ${doctorFixCommand(h.name, opts.home)}\n`);
    }
  }

  // Core row: a stale or incomplete ~/.graphyloop is the most common reason a
  // tool "does not exist" in a harness that is otherwise wired correctly.
  const core = coreState(opts.home, PKG.version);
  stdout.write('\n');
  stdout.write(`  ${pad('core', w0)} ${pad(core.installed ? 'installed' : 'absent', w1)} ${core.coreDir}\n`);
  stdout.write(`  ${pad('', w0)} ${pad('', w1)} version ${core.installedVersion ?? '(unknown)'} vs package ${PKG.version} -> ${core.status}\n`);
  if (core.missing.length) {
    stdout.write(`  ${pad('', w0)} ${pad('', w1)} missing: ${core.missing.join(', ')}\n`);
  }
  if (core.needsUpdate) {
    issues++;
    stdout.write('\nfix: npx -y graphyloop@latest update\n');
  }
  stdout.write(issues === 0 ? '\nGRAPH_LOOP_DOCTOR_OK\n' : `\nGRAPH_LOOP_DOCTOR_ISSUES ${issues}\n`);
  return 0;
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

async function cmdStatus(opts, stdout, stderr) {
  const detect = await import('./detect.mjs');
  const cliPath = detect.GRAPHYLOOP_CLI_PATH(opts.home);
  if (!existsSync(cliPath)) {
    stderr.write(`ERROR: graphyloop CLI not found at ${cliPath}. Run: npx graphyloop install\n`);
    return 1;
  }
  const node = detect.findNode();
  const r = spawnSync(node, [cliPath, 'status'], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  if (r.error) {
    stderr.write(`ERROR: failed to run graphyloop CLI: ${r.error.message}\n`);
    return 1;
  }
  if (r.status !== 0) {
    if (r.stderr) stderr.write(r.stderr.endsWith('\n') ? r.stderr : `${r.stderr}\n`);
    stderr.write(`ERROR: graphyloop CLI exited with status ${r.status}\n`);
    return 1;
  }
  if (!opts.json) {
    stdout.write(`graphyloop status (${cliPath}):\n`);
  }
  stdout.write(r.stdout.endsWith('\n') ? r.stdout : `${r.stdout}\n`);
  return 0;
}

// ---------------------------------------------------------------------------
// Uninstall (removes only what graphyloop added; keeps user data + backups)
// ---------------------------------------------------------------------------

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function backupFile(file, log) {
  const bak = `${file}.bak-${timestamp()}`;
  copyFileSync(file, bak);
  log(`    backup ${file} -> ${path.basename(bak)}`);
  return bak;
}

function repoFiles(dir, ext) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith(ext));
}

/**
 * Remove files under `dir` whose basename exists in `expected` (Map name ->
 * content) AND whose content is byte-identical to the expected graphyloop
 * copy. User-edited files are skipped. Skip *.bak-* (keep backups).
 * Symlinks are unlinked as links, never recursed into.
 */
function removeMatching(dir, expected, log, removed) {
  if (!existsSync(dir) || !expected || expected.size === 0) return;
  for (const entry of readdirSync(dir)) {
    if (entry.includes('.bak-')) continue;
    if (!expected.has(entry)) continue;
    const full = path.join(dir, entry);
    let st;
    try { st = lstatSync(full); } catch { continue; }
    if (st.isSymbolicLink()) {
      try {
        unlinkSync(full);
        removed.push(full);
        log(`    remove symlink ${full}`);
      } catch (err) {
        log(`    WARN: could not remove ${full}: ${err.message}`);
      }
      continue;
    }
    if (!st.isFile()) continue;
    let cur;
    try { cur = readFileSync(full, 'utf8'); } catch { continue; }
    if (cur === expected.get(entry)) {
      try {
        unlinkSync(full);
        removed.push(full);
        log(`    remove ${full}`);
      } catch (err) {
        log(`    WARN: could not remove ${full}: ${err.message}`);
      }
    } else {
      log(`    skip ${full}: content differs from the graphyloop copy (user-modified)`);
    }
  }
}

/** Read a repo dir into a Map(name -> utf8 content) for content-matching. */
function contentMap(dir, ext) {
  const map = new Map();
  if (!existsSync(dir)) return map;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(ext)) continue;
    try { map.set(name, readFileSync(path.join(dir, name), 'utf8')); } catch { /* skip unreadable */ }
  }
  return map;
}

/** Remove a tree keeping *.bak-* files; prune now-empty directories. Symlinks unlinked, never recursed. */
function removeTreeKeepingBackups(dir, log, removed) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (entry.includes('.bak-')) continue;
    const full = path.join(dir, entry);
    let st;
    try { st = lstatSync(full); } catch { continue; }
    if (st.isSymbolicLink()) {
      try {
        unlinkSync(full);
        removed.push(full);
        log(`    remove symlink ${full}`);
      } catch (err) {
        log(`    WARN: could not remove ${full}: ${err.message}`);
      }
      continue;
    }
    if (st.isDirectory()) {
      removeTreeKeepingBackups(full, log, removed);
    } else {
      try {
        unlinkSync(full);
        removed.push(full);
        log(`    remove ${full}`);
      } catch (err) {
        log(`    WARN: could not remove ${full}: ${err.message}`);
      }
    }
  }
  try {
    if (readdirSync(dir).length === 0) {
      rmdirSync(dir);
      log(`    remove dir ${dir}`);
    }
  } catch { /* keep dir if non-empty (backups preserved) */ }
}

function removeJsonKey(file, topKey, key, log, removed) {
  if (!existsSync(file)) return;
  let json;
  try { json = JSON.parse(readFileSync(file, 'utf8')); } catch (err) {
    log(`    WARN: cannot parse ${file} (${err.message}); leaving it untouched`);
    return;
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    log(`    WARN: ${file} is not a JSON object; leaving it untouched`);
    return;
  }
  const container = json[topKey];
  if (container && typeof container === 'object' && !Array.isArray(container) && key in container) {
    const entry = container[key];
    // Only remove when the entry is the graphyloop-installed shape; a
    // user-modified graphyloop entry is kept.
    const isGraphyLoopEntry =
      entry && typeof entry === 'object' && entry.command === 'node' &&
      Array.isArray(entry.args) && entry.args.length === 1 &&
      typeof entry.args[0] === 'string' &&
      entry.args[0].includes('.graphyloop') &&
      entry.args[0].endsWith('mcp-server.mjs');
    if (!isGraphyLoopEntry) {
      log(`    skip ${file}: mcpServers.graphyloop differs from the graphyloop copy (user-modified)`);
      return;
    }
    backupFile(file, log);
    delete container[key];
    if (Object.keys(container).length === 0) delete json[topKey];
    writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
    removed.push(`${topKey}.${key} in ${file}`);
    log(`    removed mcpServers.graphyloop from ${file}`);
  } else {
    log(`    skip ${file}: no "${topKey}.${key}" entry (nothing graphyloop added)`);
  }
}

/**
 * Strip graphyloop-owned keys from a `[section]` TOML table. User-added keys
 * inside the section are kept; the section is dropped only when empty.
 */
function removeTomlSection(file, section, log, removed) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `[${section}]`);
  if (start < 0) {
    log(`    skip ${file}: no "[${section}]" section (nothing graphyloop added)`);
    return;
  }
  let end = start + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end])) end++;
  const kept = lines
    .slice(start + 1, end)
    .filter((l) => l.trim() !== '' && !/^\s*(command|args|env)\s*=/.test(l));

  backupFile(file, log);
  let out;
  if (kept.length === 0) {
    const head = lines.slice(0, start);
    const tail = lines.slice(end);
    while (head.length && (head[head.length - 1].trim() === '' || /^#\s*graphyloop MCP server\b/.test(head[head.length - 1]))) {
      head.pop();
    }
    out = [...head, ...tail].join('\n');
    log(`    removed [${section}] section from ${file}`);
  } else {
    out = [...lines.slice(0, start), `[${section}]`, ...kept, ...lines.slice(end)].join('\n');
    log(`    removed graphyloop keys from [${section}] in ${file} (kept ${kept.length} user key(s))`);
  }
  out = out.replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  writeFileSync(file, out);
  removed.push(`[${section}] in ${file}`);
}

/** Remove a file only when its content matches `expected` (guards user edits). */
function removeIfMatches(file, expected, log, removed) {
  if (!existsSync(file)) return;
  let cur;
  try { cur = readFileSync(file, 'utf8'); } catch { return; }
  if (cur === expected) {
    try {
      unlinkSync(file);
      removed.push(file);
      log(`    remove ${file}`);
    } catch (err) {
      log(`    WARN: could not remove ${file}: ${err.message}`);
    }
  } else {
    log(`    skip ${file}: content differs from the graphyloop copy (user-modified)`);
  }
}

function uninstallCore(home, log, removed) {
  const coreDir = path.join(home, '.graphyloop');
  if (!existsSync(coreDir)) {
    log('    skip ~/.graphyloop (not installed)');
    return;
  }
  removeTreeKeepingBackups(path.join(coreDir, 'graphyloop'), log, removed);
  removeTreeKeepingBackups(path.join(coreDir, 'plugins', 'graphyloop'), log, removed);
  removeTreeKeepingBackups(path.join(coreDir, 'lib'), log, removed);
  removeTreeKeepingBackups(path.join(coreDir, 'workflow'), log, removed);
  removeTreeKeepingBackups(path.join(coreDir, 'config'), log, removed);
  removeTreeKeepingBackups(path.join(coreDir, 'skills'), log, removed);
  const mcpFile = path.join(coreDir, 'mcp-server.mjs');
  if (existsSync(mcpFile) && !mcpFile.includes('.bak-')) {
    try {
      unlinkSync(mcpFile);
      removed.push(mcpFile);
      log(`    remove ${mcpFile}`);
    } catch (err) {
      log(`    WARN: could not remove ${mcpFile}: ${err.message}`);
    }
  }
  // package.json: only graphyloop's own (the CLI copies it for the version stamp).
  const pkgFile = path.join(coreDir, 'package.json');
  if (existsSync(pkgFile)) {
    let ours = false;
    try { ours = JSON.parse(readFileSync(pkgFile, 'utf8')).name === PKG.name; } catch { ours = false; }
    if (ours) {
      try {
        unlinkSync(pkgFile);
        removed.push(pkgFile);
        log(`    remove ${pkgFile}`);
      } catch (err) {
        log(`    WARN: could not remove ${pkgFile}: ${err.message}`);
      }
    } else {
      log(`    skip ${pkgFile}: not graphyloop's package.json`);
    }
  }
}

/**
 * Remove bundled skill files that are still byte-identical to the shipped copy,
 * then prune the now-empty skill directory. A skill the user edited, or one they
 * installed from another collection under the same name, is left alone.
 */
function uninstallSkills(skillsRoot, log, removed, srcDir) {
  if (!existsSync(skillsRoot)) return;
  // Skills installed with a manifest: remove every file that still hashes to what
  // was recorded (an older shipped version included), then the manifest itself.
  for (const name of bundledSkills(srcDir)) {
    const dir = path.join(skillsRoot, name);
    const manifest = readSkillManifest(dir);
    if (!manifest) continue;
    for (const [rel, hash] of Object.entries(manifest.files)) {
      const full = path.join(dir, ...rel.split('/'));
      let st;
      try { st = lstatSync(full); } catch { continue; }
      if (!st.isFile()) continue;
      if (hashFile(full) === hash) {
        try {
          unlinkSync(full);
          removed.push(full);
          log(`    remove ${full}`);
        } catch (err) {
          log(`    WARN: could not remove ${full}: ${err.message}`);
        }
      } else {
        log(`    skip ${full}: content differs from the graphyloop copy (user-modified)`);
      }
    }
    const manifestFile = path.join(dir, SKILL_MANIFEST);
    try {
      unlinkSync(manifestFile);
      removed.push(manifestFile);
      log(`    remove ${manifestFile}`);
    } catch (err) {
      log(`    WARN: could not remove ${manifestFile}: ${err.message}`);
    }
  }
  // Skills installed before manifests existed: byte-identical to the shipped copy.
  for (const [rel, content] of skillFiles(srcDir)) {
    const full = path.join(skillsRoot, rel);
    removeIfMatches(full, content, log, removed);
  }
  for (const name of bundledSkills(srcDir)) {
    pruneEmptyDirs(path.join(skillsRoot, name), log);
  }
}

/** rmdir `dir` and any subdirectory left empty, bottom-up; stops at the first non-empty one. */
function pruneEmptyDirs(dir, log) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (entry.isDirectory()) pruneEmptyDirs(path.join(dir, entry.name), log);
  }
  try {
    if (readdirSync(dir).length === 0) {
      rmdirSync(dir);
      log(`    remove dir ${dir}`);
    }
  } catch { /* keep it */ }
}

function uninstallOpenCode(home, opts, log, removed) {
  const configDir = resolveDir(opts.configDir, process.cwd()) || path.join(home, '.config', 'opencode');
  log(`  [opencode] config root: ${configDir}`);

  // Agents: only files byte-identical to the repo agents/ copy.
  removeMatching(path.join(configDir, 'agents'), contentMap(path.join(REPO_ROOT, 'agents'), '.md'), log, removed);

  // Bundled skills: only the ones we wrote and you did not touch.
  uninstallSkills(path.join(configDir, 'skills'), log, removed);

  // Plugin dir installed by install-core/install-opencode.
  removeTreeKeepingBackups(path.join(configDir, 'plugins', 'graphyloop'), log, removed);
  removeTreeKeepingBackups(path.join(configDir, 'plugins', 'server-guard'), log, removed);
  pruneEmptyDirs(path.join(configDir, 'plugins'), log);

  // opencode.json: remove plugin entries + commands added by graphyloop. Kept in
  // its own function so an unparsable config skips the config edits only — it
  // used to return from the whole uninstall and silently leave AGENTS.md behind.
  removeOpenCodeConfigEntries(path.join(configDir, 'opencode.json'), log, removed);

  // AGENTS.md: only if byte-identical to the shipped copy.
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(configDir, 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);
}

function removeOpenCodeConfigEntries(configFile, log, removed) {
  if (existsSync(configFile)) {
    let json;
    try { json = JSON.parse(readFileSync(configFile, 'utf8')); } catch (err) {
      log(`    WARN: cannot parse ${configFile} (${err.message}); leaving it untouched`);
      return;
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      log(`    WARN: ${configFile} is not a JSON object; leaving it untouched`);
      return;
    }
    let changed = false;

    // plugin entries from config/opencode.plugin.json (fallback PLUGIN_ENTRY)
    let sourcePlugins = [PLUGIN_ENTRY];
    const pluginSourceFile = path.join(REPO_ROOT, 'config', 'opencode.plugin.json');
    try {
      const parsed = JSON.parse(readFileSync(pluginSourceFile, 'utf8'));
      if (parsed && Array.isArray(parsed.plugin) && parsed.plugin.length > 0) sourcePlugins = parsed.plugin;
    } catch { /* keep fallback */ }
    const normalize = (v) => (typeof v === 'string' ? v.replace(/^\.\//, '').replace(/[\\/]+$/, '') : v);
    const sourceNormalized = sourcePlugins.map(normalize);
    if (Array.isArray(json.plugin)) {
      const kept = json.plugin.filter((p) => !sourceNormalized.includes(normalize(p)));
      if (kept.length !== json.plugin.length) {
        if (kept.length === 0) delete json.plugin;
        else json.plugin = kept;
        changed = true;
      }
    }
    if (json.default_agent === 'agent-chadi') {
      delete json.default_agent;
      changed = true;
    }

    // commands whose value exactly matches the shipped command JSON
    const commandsSourceFile = path.join(REPO_ROOT, 'config', 'opencode.commands.json');
    if (existsSync(commandsSourceFile)) {
      let cmdSource;
      try { cmdSource = JSON.parse(readFileSync(commandsSourceFile, 'utf8')); } catch { cmdSource = null; }
      if (cmdSource && typeof cmdSource === 'object' && !Array.isArray(cmdSource)
          && json.command && typeof json.command === 'object' && !Array.isArray(json.command)) {
        for (const key of Object.keys(cmdSource)) {
          if (key in json.command && JSON.stringify(json.command[key]) === JSON.stringify(cmdSource[key])) {
            delete json.command[key];
            changed = true;
          }
        }
        if (Object.keys(json.command).length === 0) delete json.command;
      }
    }

    if (changed) {
      backupFile(configFile, log);
      writeFileSync(configFile, `${JSON.stringify(json, null, 2)}\n`);
      removed.push(`graphyloop entries in ${configFile}`);
      log(`    removed graphyloop plugin/command entries from ${configFile}`);
    } else {
      log(`    skip ${configFile}: no graphyloop plugin/command entries found`);
    }
  }
}

async function uninstallClaude(home, opts, log, removed) {
  log('  [claude]');
  const { claudeAgentFromSource, claudeCommandFile } = await import('./frontmatter.mjs');

  // Expected agent files: regenerated from the repo's opencode agents.
  const expectedAgents = new Map();
  for (const [name, src] of contentMap(path.join(REPO_ROOT, 'agents'), '.md')) {
    expectedAgents.set(name, claudeAgentFromSource(src, name));
  }
  removeMatching(path.join(home, '.claude', 'agents'), expectedAgents, log, removed);

  // Expected command files: regenerated from the shipped commands.json.
  const expectedCmds = new Map();
  try {
    const cmds = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config', 'opencode.commands.json'), 'utf8'));
    for (const [name, spec] of Object.entries(cmds)) {
      if (spec && typeof spec === 'object' && typeof spec.description === 'string' && typeof spec.template === 'string') {
        expectedCmds.set(`${name}.md`, claudeCommandFile(name, spec.description, spec.template));
      }
    }
  } catch { /* no commands to match */ }
  removeMatching(path.join(home, '.claude', 'commands'), expectedCmds, log, removed);
  uninstallSkills(path.join(home, '.claude', 'skills'), log, removed);

  removeJsonKey(path.join(home, '.claude.json'), 'mcpServers', 'graphyloop', log, removed);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) {
    const workflow = readFileSync(wf, 'utf8');
    const { WORKFLOW_RULE_FILE } = await import('./install-claude.mjs');
    const rulesDir = path.join(home, '.claude', 'rules');
    removeIfMatches(path.join(rulesDir, WORKFLOW_RULE_FILE), workflow, log, removed);
    try { if (readdirSync(rulesDir).length === 0) rmdirSync(rulesDir); } catch { /* absent or holds user rules */ }
    // Written by <= 0.6.1; Claude Code never read it at user scope.
    removeIfMatches(path.join(home, '.claude', 'AGENTS.md'), workflow, log, removed);
  }
}

function hasCodexGraphyLoop(home) {
  return Boolean(codexMcpTarget(path.join(home, '.codex', 'config.toml')));
}

function hasCursorGraphyLoop(home) {
  const json = readJsonObject(path.join(home, '.cursor', 'mcp.json'));
  return Boolean(json && json.mcpServers && typeof json.mcpServers === 'object' && json.mcpServers.graphyloop);
}

function hasGeminiGraphyLoop(home) {
  const json = readJsonObject(path.join(home, '.gemini', 'settings.json'));
  return Boolean(json && json.mcpServers && typeof json.mcpServers === 'object' && json.mcpServers.graphyloop);
}

function hasAgyGraphyLoop(home) {
  const json = readJsonObject(path.join(home, '.gemini', 'config', 'plugins', 'graphyloop', 'mcp_config.json'));
  return Boolean(json && json.mcpServers && typeof json.mcpServers === 'object' && json.mcpServers.graphyloop);
}

/**
 * Codex, Cursor, Gemini CLI and Antigravity share `~/.agents/skills` (Agent Skills standard).
 * Remove untouched graphyloop skill copies only when none of those harnesses
 * still has graphyloop wired after this uninstall.
 */
function uninstallSharedAgentsSkills(home, opts, log, removed) {
  const skillsRoot = path.join(home, '.agents', 'skills');
  if (!existsSync(skillsRoot)) return;
  const pending = opts && opts._pendingUninstall instanceof Set ? opts._pendingUninstall : new Set();
  if (pending.has('codex') || pending.has('cursor') || pending.has('gemini') || pending.has('agy')) return;
  const stillWired = [
    hasCodexGraphyLoop(home) ? 'codex' : null,
    hasCursorGraphyLoop(home) ? 'cursor' : null,
    hasGeminiGraphyLoop(home) ? 'gemini' : null,
    hasAgyGraphyLoop(home) ? 'agy' : null,
  ].filter(Boolean);
  if (stillWired.length > 0) {
    log(`    keep ${skillsRoot}: ${stillWired.join(', ')} still has graphyloop wired`);
    return;
  }
  uninstallSkills(skillsRoot, log, removed);
  pruneEmptyDirs(skillsRoot, log);
  pruneEmptyDirs(path.join(home, '.agents'), log);
}

async function uninstallCodex(home, opts, log, removed) {
  log('  [codex]');
  removeTomlSection(path.join(home, '.codex', 'config.toml'), 'mcp_servers.graphyloop', log, removed);
  removeMatching(
    path.join(home, '.codex', 'prompts'),
    contentMap(path.join(REPO_ROOT, 'templates', 'codex', 'prompts'), '.md'),
    log,
    removed
  );
  const { codexAgentFromSource } = await import('./frontmatter.mjs');
  const expectedCodexAgents = new Map();
  for (const [name, src] of contentMap(path.join(REPO_ROOT, 'agents'), '.md')) {
    expectedCodexAgents.set(name.replace(/\.md$/, '.toml'), codexAgentFromSource(src, name));
  }
  removeMatching(path.join(home, '.codex', 'agents'), expectedCodexAgents, log, removed);
  pruneEmptyDirs(path.join(home, '.codex', 'agents'), log);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(home, '.codex', 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);
  uninstallSharedAgentsSkills(home, opts, log, removed);
}

function uninstallCursor(home, opts, log, removed) {
  log('  [cursor]');
  removeJsonKey(path.join(home, '.cursor', 'mcp.json'), 'mcpServers', 'graphyloop', log, removed);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(home, '.cursor', 'rules', 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);
  uninstallSharedAgentsSkills(home, opts, log, removed);
}

/**
 * Remove the graphyloop `insert` block from a dsh patch layer.
 *
 * Text surgery on purpose: the file is the user's own layer, and re-emitting it
 * through a YAML serializer would drop their comments and `!!js` expressions.
 * The block is removed only when it is still byte-identical to a block the
 * installer wrote (current or any earlier shape) — an edited block is theirs
 * now. A patch file that ends up with no entries keeps a `[]` body, because dsh
 * throws at boot on a patch file that does not parse as an array.
 */
function removeDshPatchRow(patchFile, mcpPath, dshDir, log, removed) {
  if (!existsSync(patchFile)) {
    log(`    skip ${patchFile}: not present (nothing graphyloop added)`);
    return;
  }
  let content;
  try { content = readFileSync(patchFile, 'utf8'); } catch (err) {
    log(`    WARN: cannot read ${patchFile} (${err.message}); leaving it untouched`);
    return;
  }
  const block = [patchBlock(mcpPath, dshDir), ...legacyPatchBlocks(mcpPath)]
    .find((candidate) => content.includes(candidate));
  if (!block) {
    log(
      hasPatchRow(content)
        ? `    skip ${patchFile}: the ${DSH_PATCH_ROW_ID} row differs from the graphyloop copy (user-modified)`
        : `    skip ${patchFile}: no ${DSH_PATCH_ROW_ID} row (nothing graphyloop added)`
    );
    return;
  }
  backupFile(patchFile, log);
  const rest = content.replace(block, '');
  if (isEmptyPatchList(rest)) {
    const header = patchFileHeader();
    if (content === `${header}${block}`) {
      // graphyloop created this file and nothing else was added to it.
      try {
        unlinkSync(patchFile);
        removed.push(patchFile);
        log(`    remove ${patchFile}`);
      } catch (err) {
        log(`    WARN: could not remove ${patchFile}: ${err.message}`);
      }
      return;
    }
    // Keep the user's comments, restore the empty list dsh can parse.
    const kept = rest.replace(/^\s*\[\s*\]\s*$/m, '').replace(/\n{3,}/g, '\n\n').trimEnd();
    writeFileSync(patchFile, `${kept}\n[]\n`);
  } else {
    writeFileSync(patchFile, `${rest.replace(/\n{3,}/g, '\n\n').trimEnd()}\n`);
  }
  removed.push(`id: ${DSH_PATCH_ROW_ID} in ${patchFile}`);
  log(`    removed the ${DSH_PATCH_ROW_ID} row from ${patchFile}`);
}

function uninstallDsh(home, opts, log, removed) {
  const dshDir = dshHome(home);
  log(`  [dsh] ${dshDir}`);

  removeDshPatchRow(
    path.join(dshDir, 'cordis.patch.yml'),
    path.join(home, '.graphyloop', 'mcp-server.mjs'),
    dshDir,
    log,
    removed
  );

  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(dshDir, 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);

  const skillsRoot = path.join(dshDir, 'skills');
  uninstallSkills(skillsRoot, log, removed);
  uninstallSkills(skillsRoot, log, removed, DSH_SKILLS_SRC);

  // The squad prompt library: only files still byte-identical to the shipped copy.
  const libRoot = path.join(dshDir, DSH_LIBRARY_DIR);
  removeMatching(path.join(libRoot, 'agents'), contentMap(path.join(REPO_ROOT, 'agents'), '.md'), log, removed);
  removeMatching(
    path.join(libRoot, 'commands'),
    contentMap(path.join(REPO_ROOT, 'templates', 'codex', 'prompts'), '.md'),
    log,
    removed
  );
  for (const dir of [path.join(libRoot, 'agents'), path.join(libRoot, 'commands'), libRoot]) {
    try {
      if (existsSync(dir) && readdirSync(dir).length === 0) {
        rmdirSync(dir);
        log(`    remove dir ${dir}`);
      }
    } catch { /* keep it: user files are still in there */ }
  }
}

async function uninstallOmp(home, opts, log, removed) {
  const root = path.join(home, '.omp', 'agent');
  log(`  [omp] ${root}`);
  const { ompAgentFromSource } = await import('./frontmatter.mjs');

  const expectedAgents = new Map();
  for (const [name, src] of contentMap(path.join(REPO_ROOT, 'agents'), '.md')) {
    expectedAgents.set(name, ompAgentFromSource(src, name));
  }
  removeMatching(path.join(root, 'agents'), expectedAgents, log, removed);
  uninstallSkills(path.join(root, 'skills'), log, removed);
  removeJsonKey(path.join(root, 'mcp.json'), 'mcpServers', 'graphyloop', log, removed);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(root, 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);
}

async function uninstallGemini(home, opts, log, removed) {
  const root = path.join(home, '.gemini');
  log(`  [gemini] ${root}`);
  uninstallSkills(path.join(root, 'skills'), log, removed);
  const { geminiCommandFiles } = await import('./install-gemini.mjs');
  removeMatching(path.join(root, 'commands'), geminiCommandFiles(), log, removed);
  removeJsonKey(path.join(root, 'settings.json'), 'mcpServers', 'graphyloop', log, removed);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(root, 'GEMINI.md'), readFileSync(wf, 'utf8'), log, removed);
  uninstallSharedAgentsSkills(home, opts, log, removed);
}

async function uninstallAgy(home, opts, log, removed) {
  const { agyPluginRoot, agyPluginManifest, agyHooksJson } = await import('./install-agy.mjs');
  const pluginRoot = agyPluginRoot(home);
  log(`  [agy] ${pluginRoot}`);
  uninstallSkills(path.join(pluginRoot, 'skills'), log, removed);
  const mcpFile = path.join(pluginRoot, 'mcp_config.json');
  removeJsonKey(mcpFile, 'mcpServers', 'graphyloop', log, removed);
  if (existsSync(mcpFile)) {
    const remaining = readJsonObject(mcpFile);
    if (remaining && Object.keys(remaining).length === 0) {
      try {
        unlinkSync(mcpFile);
        removed.push(mcpFile);
        log(`    remove ${mcpFile}`);
      } catch { /* keep */ }
    }
  }
  removeIfMatches(path.join(pluginRoot, 'hooks.json'), agyHooksJson(home), log, removed);
  removeIfMatches(path.join(pluginRoot, 'plugin.json'), agyPluginManifest(), log, removed);
  const wf = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  if (existsSync(wf)) removeIfMatches(path.join(pluginRoot, 'rules', 'AGENTS.md'), readFileSync(wf, 'utf8'), log, removed);
  pruneEmptyDirs(pluginRoot, log);
  uninstallSharedAgentsSkills(home, opts, log, removed);
}

const UNINSTALLERS = {
  opencode: uninstallOpenCode,
  claude: uninstallClaude,
  codex: uninstallCodex,
  cursor: uninstallCursor,
  dsh: uninstallDsh,
  omp: uninstallOmp,
  gemini: uninstallGemini,
  agy: uninstallAgy,
};

async function cmdUninstall(opts, stdout, stderr) {
  const detect = await import('./detect.mjs');
  const detected = detect.detectHarnesses(opts.home);
  const names = selectHarnesses(opts, detected);
  const log = (msg) => stdout.write(`${msg}\n`);
  const removed = [];

  stdout.write(`graphyloop uninstall (${PKG.version}) for ${opts.home}\n`);

  const pending = new Set(names);
  for (const name of names) {
    pending.delete(name);
    await UNINSTALLERS[name](opts.home, { ...opts, _pendingUninstall: pending }, log, removed);
  }

  // The core is shared: every other harness's MCP entry or plugin runs from it.
  // Remove it only once no harness on disk still has a graphyloop entry,
  // otherwise `uninstall --harness omp` would break OpenCode, Claude Code, ...
  log('  [core] ~/.graphyloop (adapter, plugin, mcp-server)');
  const stillUsing = detected.filter((h) => h.present && harnessWiring(h, opts).entry).map((h) => h.name);
  if (stillUsing.length > 0) {
    log(`    keep ~/.graphyloop: ${stillUsing.join(', ')} still use${stillUsing.length === 1 ? 's' : ''} it`);
  } else {
    uninstallCore(opts.home, log, removed);
  }

  log('');
  log(`Uninstalled ${removed.length} graphyloop-owned path(s). User config keys and *.bak-* backups were kept.`);
  if (opts.force) log('note: --force has no effect on uninstall; backups are always kept.');
  stdout.write('GRAPH_LOOP_UNINSTALLED\n');
  return 0;
}

// ---------------------------------------------------------------------------
// MCP server
// ---------------------------------------------------------------------------

async function cmdMcp(stdout, stderr) {
  const mcp = await import('./mcp.mjs');
  const main = mcp.main || (mcp.default && mcp.default.main) || mcp.default;
  if (typeof main !== 'function') throw new Error('lib/mcp.mjs does not export main()');
  await main();
  return 0;
}

async function cmdHook(opts, stdout) {
  const { runHookCli } = await import('./hooks.mjs');
  const hookArgs = [...opts.positionals];
  if (opts.harness) hookArgs.push('--harness', opts.harness);
  return await runHookCli(hookArgs, { stdout });
}

// ---------------------------------------------------------------------------
// run()
// ---------------------------------------------------------------------------

/**
 * CLI entry: parse argv, dispatch, print. Returns the process exit code.
 *
 * @param {string[]} argv
 * @param {{stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream}} io
 * @returns {Promise<number>} exit code (0 ok, 1 error)
 */
export async function run(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (err) {
    stderr.write(`ERROR: ${err.message}\n`);
    return 1;
  }

  try {
    if (opts.version) {
      stdout.write(`${PKG.version}\n`);
      return 0;
    }
    if (opts.help) {
      stdout.write(helpText());
      return 0;
    }
    // No command: bare `graphyloop` (optionally with install flags) installs, but
    // any other flag is a typo for a command or a request we cannot honour, and
    // silently installing for `graphyloop --dry-run` would write files the user
    // asked to preview.
    if (opts.command === null && opts.strayFlags.length > 0) {
      stderr.write(`ERROR: unknown option "${opts.strayFlags[0]}" (no command given). Run: graphyloop --help\n`);
      return 1;
    }
    if (opts.command === 'install' && opts.check) {
      stderr.write('ERROR: install has no dry-run; preview with: graphyloop doctor\n');
      return 1;
    }
    switch (opts.command) {
      case 'install': return await cmdInstall(opts, stdout, stderr);
      case 'update': return await cmdUpdate(opts, stdout, stderr);
      case 'doctor': return await cmdDoctor(opts, stdout, stderr);
      case 'status': return await cmdStatus(opts, stdout, stderr);
      case 'uninstall': return await cmdUninstall(opts, stdout, stderr);
      case 'mcp': return await cmdMcp(stdout, stderr);
      case 'hook': return await cmdHook(opts, stdout);
      case null: return await cmdInstall(opts, stdout, stderr);
      default:
        stderr.write(`ERROR: unknown command "${opts.command}". Run: graphyloop --help\n`);
        return 1;
    }
  } catch (err) {
    const raw = err && err.message ? err.message : String(err);
    stderr.write(`ERROR: ${raw.replace(/^ERROR:\s*/, '')}\n`);
    return 1;
  }
}

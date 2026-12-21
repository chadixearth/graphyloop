// graphyloop — Codex (OpenAI CLI) installer (B4).
//
// Installs into the Codex config root (~/.codex by default, overridable via
// ctx.homeDir):
//   1. config.toml      — append the `[mcp_servers.graphyloop]` section pointing at
//                         ~/.graphyloop/mcp-server.mjs (backslash-escaped TOML
//                         basic string). Never touches other sections. Skipped
//                         when the section already exists (idempotent).
//   2. AGENTS.md        — copied from workflow/AGENTS.md, skip unless --force.
//   3. prompts/         — 15 chadi-*.md body-only prompts from
//                         templates/codex/prompts/, skip unless --force.
//   4. ~/.agents/skills — bundled skills (Agent Skills standard; Codex user skills dir).
//
// Rules (CONTRACTS.md): never overwrite user config keys; timestamped backups
// (*.bak-YYYYMMDD-HHmmss); idempotent re-runs; log via ctx.log; throw Error
// with an `ERROR:` prefix on fatal.
//
// Zero dependencies: node:fs, node:path, node:url only. Node >= 20, ESM.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupFileAsync, classifyMcpEntry, matchesFileAsync, writeGenerated } from './fsutil.mjs';
import { codexAgentFromSource } from './frontmatter.mjs';
import { installSkills } from './install-skills.mjs';

const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MCP_SERVER_FILE = 'mcp-server.mjs';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

// Copy src -> dest with the force gate. Returns 'copied' | 'skipped'.
async function copyWithForce(src, dest, force, log) {
  if (await exists(dest)) {
    if (!force) {
      log(`    skip  ${path.basename(dest)} (exists; use --force to overwrite)`);
      return 'skipped';
    }
    // Already byte-identical: rewriting it would only mint a dead backup.
    if (await matchesFileAsync(dest, src)) {
      log(`    same  ${path.basename(dest)} (unchanged)`);
      return 'skipped';
    }
    await backupFileAsync(dest, log);
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
  log(`    copy  ${path.basename(dest)} -> ${dest}`);
  return 'copied';
}

// TOML basic-string escaping: backslash, double-quote, tab, and control chars.
function tomlBasicString(value) {
  const s = String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\t/g, '\\t')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, (c) =>
      '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    );
  return `"${s}"`;
}

// The `[mcp_servers.graphyloop]` section appended to ~/.codex/config.toml.
function graphyloopSection(mcpPath) {
  return [
    '# graphyloop MCP server (graphyloop) — managed entry; remove via `npx graphyloop uninstall`',
    '[mcp_servers.graphyloop]',
    'command = "node"',
    `args = [${tomlBasicString(mcpPath)}]`,
    '',
  ].join('\n');
}

const SECTION_HEADER = /^\s*\[mcp_servers\.graphyloop\]\s*$/;
const COMMAND_LINE = /^\s*command\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*(?:#.*)?$/;
const ARGS_LINE = /^(\s*args\s*=\s*)\[\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*\](\s*(?:#.*)?)$/;

function unescapeToml(basic, literal) {
  return basic !== undefined ? basic.replace(/\\(["\\])/g, '$1') : literal;
}

/**
 * Judge the existing `[mcp_servers.graphyloop]` table of a config.toml against
 * the server path we would write now. Lines are edited in place (CRLF and user
 * comments survive); only a single-line, single-argument `args` is understood —
 * anything else is the user's own shape.
 *
 * @returns {{kind:'missing'}|{kind:'same'}|{kind:'custom'}|{kind:'stale', was:string, repaired:string}}
 */
function classifyCodexSection(content, mcpPath) {
  const lines = content.split('\n');
  const start = lines.findIndex((l) => SECTION_HEADER.test(l.replace(/\r$/, '')));
  if (start < 0) return { kind: 'missing' };
  let end = start + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end])) end++;

  let command = null;
  let argsIdx = -1;
  let argsMatch = null;
  for (let i = start + 1; i < end; i++) {
    const line = lines[i].replace(/\r$/, '');
    const c = COMMAND_LINE.exec(line);
    if (c) command = unescapeToml(c[1], c[2]);
    const a = ARGS_LINE.exec(line);
    if (a) { argsIdx = i; argsMatch = a; }
  }
  if (command === null || !argsMatch) return { kind: 'custom' };
  const current = unescapeToml(argsMatch[2], argsMatch[3]);
  const verdict = classifyMcpEntry({ command, args: [current] }, mcpPath);
  if (verdict === 'custom') return { kind: 'custom' };
  if (verdict === 'same') return { kind: 'same' };
  const cr = lines[argsIdx].endsWith('\r') ? '\r' : '';
  const next = [...lines];
  next[argsIdx] = `${argsMatch[1]}[${tomlBasicString(mcpPath)}]${argsMatch[4]}${cr}`;
  return { kind: 'stale', was: current, repaired: next.join('\n') };
}

// ---------------------------------------------------------------------------
// Installer
// ---------------------------------------------------------------------------

/**
 * @param {{homeDir: string, force?: boolean, skipAgents?: boolean,
 *          skipWorkflow?: boolean, noConfigMerge?: boolean,
 *          configDir?: string, graphyloopDir?: string, log?: (msg: string) => void}} ctx
 * @returns {Promise<{harness: string, copied: number, skipped: number,
 *                    merged: number, warnings: string[]}>}
 */
export async function install(ctx) {
  const log = ctx.log || console.log;
  const homeDir = ctx.homeDir;
  const force = !!ctx.force;
  const skipAgents = !!ctx.skipAgents;
  const skipWorkflow = !!ctx.skipWorkflow;
  const noConfigMerge = !!ctx.noConfigMerge;

  const report = { harness: 'codex', copied: 0, skipped: 0, merged: 0, warnings: [] };

  if (!homeDir || typeof homeDir !== 'string') {
    throw new Error('ERROR: install-codex requires ctx.homeDir');
  }

  const codexDir = path.join(homeDir, '.codex');
  const configFile = path.join(codexDir, 'config.toml');
  const mcpPath = path.join(homeDir, '.graphyloop', MCP_SERVER_FILE);

  log(`[codex] installing into ${codexDir}`);

  // 1. config.toml — append [mcp_servers.graphyloop], never touch other sections.
  if (noConfigMerge) {
    log('    SKIP config.toml merge (--no-config-merge)');
  } else if (await exists(configFile)) {
    let content;
    try {
      content = await fs.readFile(configFile, 'utf8');
    } catch (err) {
      throw new Error(`ERROR: cannot read ${configFile}: ${err.message}`);
    }
    const state = classifyCodexSection(content, mcpPath);
    if (state.kind === 'missing') {
      await backupFileAsync(configFile, log);
      const separator = content.endsWith('\n') ? '' : '\n';
      await fs.writeFile(configFile, content + separator + graphyloopSection(mcpPath), 'utf8');
      log(`    merged [mcp_servers.graphyloop] into ${configFile}`);
      report.merged++;
    } else if (state.kind === 'stale') {
      await backupFileAsync(configFile, log);
      await fs.writeFile(configFile, state.repaired, 'utf8');
      log(`    repaired [mcp_servers.graphyloop] in ${configFile} (pointed at ${state.was})`);
      report.merged++;
    } else if (state.kind === 'custom') {
      log('    skip  config.toml (mcp_servers.graphyloop already configured differently; user config preserved)');
      report.warnings.push('mcp_servers.graphyloop already configured differently in config.toml; kept your config');
      report.skipped++;
    } else {
      log('    skip  config.toml (mcp_servers.graphyloop section already present)');
      report.skipped++;
    }
  } else {
    await fs.mkdir(codexDir, { recursive: true });
    await fs.writeFile(configFile, graphyloopSection(mcpPath), 'utf8');
    log(`    create ${configFile} (missing)`);
    report.merged++;
  }

  // 2. AGENTS.md — global workflow rules.
  const agentsSrc = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
  const agentsDest = path.join(codexDir, 'AGENTS.md');
  if (skipWorkflow) {
    log('    SKIP AGENTS.md (--skip-workflow)');
  } else if (await exists(agentsSrc)) {
    const status = await copyWithForce(agentsSrc, agentsDest, force, log);
    if (status === 'copied') report.copied++; else report.skipped++;
  } else {
    report.warnings.push('workflow/AGENTS.md not found in package; AGENTS.md skipped');
  }

  // 3. prompts/ — 12 chadi-*.md, body-only (no frontmatter).
  if (skipAgents) {
    log('    SKIP prompts (--skip-agents)');
  } else {
    const promptsSrc = path.join(REPO_ROOT, 'templates', 'codex', 'prompts');
    const promptsDest = path.join(codexDir, 'prompts');
    let entries = [];
    try {
      entries = await fs.readdir(promptsSrc);
    } catch {
      entries = [];
    }
    const promptFiles = entries.filter((name) => name.endsWith('.md')).sort();
    if (promptFiles.length === 0) {
      report.warnings.push('templates/codex/prompts empty or missing; no prompts installed');
    }
    for (const entry of promptFiles) {
      const dest = path.join(promptsDest, entry);
      const status = await copyWithForce(path.join(promptsSrc, entry), dest, force, log);
      if (status === 'copied') report.copied++; else report.skipped++;
    }

    // 3b. agents/ — native Codex TOML subagents (~/.codex/agents/*.toml).
    const agentsSrc = path.join(REPO_ROOT, 'agents');
    const agentsDest = path.join(codexDir, 'agents');
    let agentEntries = [];
    try {
      agentEntries = (await fs.readdir(agentsSrc)).filter((name) => name.endsWith('.md')).sort();
    } catch {
      agentEntries = [];
    }
    for (const entry of agentEntries) {
      const srcText = await fs.readFile(path.join(agentsSrc, entry), 'utf8');
      const tomlName = entry.replace(/\.md$/, '.toml');
      const rendered = codexAgentFromSource(srcText, entry);
      const status = writeGenerated(path.join(agentsDest, tomlName), rendered, force, log);
      if (status === 'copied') report.copied++; else report.skipped++;
    }
  }

  // 4. skills (~/.agents/skills) — Codex user skills dir (Agent Skills standard).
  if (skipAgents) {
    log('    SKIP skills (--skip-agents)');
  } else {
    log('    skills (unmodified ones refreshed, your own kept)');
    const skills = installSkills({
      skillsDir: path.join(homeDir, '.agents', 'skills'),
      dedupeDirs: [path.join(homeDir, '.gemini', 'skills')],
      force,
      log,
    });
    report.copied += skills.copied;
    report.skipped += skills.skipped;
    report.warnings.push(...skills.warnings);
  }

  log(
    `[codex] done: copied=${report.copied} skipped=${report.skipped} merged=${report.merged} warnings=${report.warnings.length}`
  );
  return report;
}

// =============================================================================
// install-agy.mjs — Google Antigravity CLI / IDE (`agy`) harness installer.
//
// Zero-dependency ESM (Node >= 20). Installs a native Antigravity plugin into
// `~/.gemini/config/plugins/graphyloop/`:
//   plugin.json        — native Antigravity plugin manifest
//   mcp_config.json    — stdio MCP server pointing at ~/.graphyloop/mcp-server.mjs
//   hooks.json         — lifecycle hooks (SessionStart, PreToolUse, Stop) at plugin root
//   rules/AGENTS.md    — Workflow v4 rules (scoped to the plugin; never clobbers user GEMINI.md)
//   skills/            — bundled skills (deduplicated against ~/.agents/skills)
//
// Rules: never overwrite user config keys; timestamped backups
// (*.bak-YYYYMMDD-HHmmss); idempotent re-runs; ctx.log() instead of console.log.
// =============================================================================

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureMcpServer } from './install-claude.mjs';
import { installSkills } from './install-skills.mjs';
import { mergeMcpServerJson, writeGenerated } from './fsutil.mjs';

const REPO_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const WORKFLOW_SRC = path.join(REPO_ROOT, 'workflow', 'AGENTS.md');
const PKG = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

/** Antigravity global config root: ~/.gemini/config */
export function agyConfigRoot(homeDir) {
  return path.join(homeDir, '.gemini', 'config');
}

/** Antigravity native plugin root: ~/.gemini/config/plugins/graphyloop */
export function agyPluginRoot(homeDir) {
  return path.join(agyConfigRoot(homeDir), 'plugins', 'graphyloop');
}

/** Deterministic plugin.json content for the installed Antigravity plugin. */
export function agyPluginManifest() {
  const repoUrl = typeof PKG.repository === 'string'
    ? PKG.repository
    : String(PKG.repository?.url || 'https://github.com/chadixearth/graphyloop')
      .replace(/^git\+/, '')
      .replace(/\.git$/, '');
  return `${JSON.stringify({
    name: 'graphyloop',
    version: PKG.version,
    description: 'GraphyLoop Workflow v4 for Antigravity: deterministic hooks, wave planner, persistent BM25 memory, MCP-bundled skills and 15 MCP tools.',
    author: { name: 'Richard Legaspi', url: 'https://github.com/chadixearth' },
    homepage: PKG.homepage || 'https://chadixearth.github.io/graphyloop/',
    repository: repoUrl,
    license: PKG.license || 'MIT',
  }, null, 2)}\n`;
}

/**
 * Deterministic Antigravity hooks.json placed directly at the plugin root
 * (`plugins/graphyloop/hooks.json`, per Antigravity's native plugin spec).
 *
 * Split into two named hooks so Antigravity's permission model stays intact:
 *   - `graphyloop-context` (enabled): SessionStart recall + Stop proof check;
 *     both are no-ops outside initialized GraphyLoop projects.
 *   - `graphyloop-guard` (disabled by default): PreToolUse shell/secret/lane
 *     guard. Because Antigravity PreToolUse has no neutral pass-through (every
 *     PreToolUse hook must return `"allow"`, `"ask"`, or `"deny"`), it stays
 *     opt-in so GraphyLoop never overrides a user's permission preset or
 *     blocks unrelated workspaces. Set `"enabled": true` to activate it.
 */
export function agyHooksJson(homeDir) {
  const hooksScript = path.join(path.resolve(homeDir), '.graphyloop', 'lib', 'hooks.mjs');
  const q = `"${hooksScript}"`;
  return `${JSON.stringify({
    'graphyloop-context': {
      SessionStart: [
        {
          type: 'command',
          command: `node ${q} session-start --harness agy`,
          timeout: 10,
        },
      ],
      Stop: [
        {
          type: 'command',
          command: `node ${q} stop --harness agy`,
          timeout: 10,
        },
      ],
    },
    'graphyloop-guard': {
      enabled: false,
      PreToolUse: [
        {
          matcher: 'run_command|write_file|edit_file|replace_file_content|multi_replace_file_content',
          hooks: [
            {
              type: 'command',
              command: `node ${q} pre-tool-use --harness agy`,
              timeout: 10,
            },
          ],
        },
      ],
    },
  }, null, 2)}\n`;
}

export async function install(ctx) {
  if (!ctx || typeof ctx.homeDir !== 'string' || ctx.homeDir.length === 0) {
    throw new Error('ERROR: install(ctx) requires ctx.homeDir');
  }
  const homeDir = path.resolve(ctx.homeDir);
  const force = !!ctx.force;
  const log = typeof ctx.log === 'function' ? ctx.log : () => {};
  const pluginRoot = agyPluginRoot(homeDir);

  const warnings = [];
  const report = { harness: 'agy', copied: 0, skipped: 0, merged: 0, warnings };
  const tally = (status) => { if (status === 'copied') report.copied++; else report.skipped++; };

  mkdirSync(pluginRoot, { recursive: true });
  log(`[agy] installing native Antigravity plugin into ${pluginRoot}`);

  // 1. plugin.json manifest
  tally(writeGenerated(path.join(pluginRoot, 'plugin.json'), agyPluginManifest(), force, log));

  // 2. mcp_config.json (merges mcpServers.graphyloop, keeps any user keys)
  if (ctx.noConfigMerge) {
    log('  SKIP mcp_config.json merge (--no-config-merge)');
  } else {
    log('  mcp_config.json');
    const mcpPath = ensureMcpServer(homeDir, warnings, log);
    report.merged += mergeMcpServerJson(
      path.join(pluginRoot, 'mcp_config.json'),
      { command: 'node', args: [mcpPath] },
      { warnings, log },
    );
  }

  // 3. hooks.json (plugin root — Antigravity native plugin requirement)
  if (ctx.noConfigMerge) {
    log('  SKIP hooks.json (--no-config-merge)');
  } else {
    log('  hooks.json');
    tally(writeGenerated(path.join(pluginRoot, 'hooks.json'), agyHooksJson(homeDir), force, log));
  }

  // 4. rules/AGENTS.md (scoped inside plugin, never clobbers user global rules)
  if (ctx.skipWorkflow) {
    log('  SKIP rules/AGENTS.md (--skip-workflow)');
  } else if (!existsSync(WORKFLOW_SRC)) {
    warnings.push('workflow/AGENTS.md not found in package; rules/AGENTS.md skipped');
  } else {
    log('  rules/AGENTS.md');
    const wf = readFileSync(WORKFLOW_SRC, 'utf8');
    tally(writeGenerated(path.join(pluginRoot, 'rules', 'AGENTS.md'), wf, force, log));
  }

  // 5. skills/ (deduplicated when ~/.agents/skills already carries them)
  if (ctx.skipAgents) {
    log('  SKIP skills (--skip-agents)');
  } else {
    log('  skills (unmodified ones refreshed, your own kept)');
    const skills = installSkills({
      skillsDir: path.join(pluginRoot, 'skills'),
      shadowedByDir: path.join(homeDir, '.agents', 'skills'),
      force,
      log,
    });
    report.copied += skills.copied;
    report.skipped += skills.skipped;
    warnings.push(...skills.warnings);
  }

  log(`[agy] done: copied=${report.copied} skipped=${report.skipped} merged=${report.merged} warnings=${warnings.length}`);
  return report;
}

export default { install, agyConfigRoot, agyPluginRoot, agyPluginManifest, agyHooksJson };

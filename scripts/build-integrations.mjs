#!/usr/bin/env node
// =============================================================================
// build-integrations.mjs — deterministic generator for distribution manifests
// and the Claude Code plugin tree (integrations/claude-code/).
//
// Usage:
//   node scripts/build-integrations.mjs           write/sync all generated files
//   node scripts/build-integrations.mjs --check   exit 1 + list stale/extra files
// =============================================================================

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { claudeAgentFromSource, claudeCommandFile, codexAgentFromSource } from '../lib/frontmatter.mjs';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(THIS_DIR, '..');

const CORE_SKILLS = ['graphyloop-workflow', 'graphyloop-waves', 'swarm-memory'];

function normalizeLf(text) {
  const lf = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return lf.endsWith('\n') ? lf : `${lf}\n`;
}

function jsonText(obj) {
  return `${JSON.stringify(obj, null, 2)}\n`;
}

function parseAuthor(authorField) {
  if (authorField && typeof authorField === 'object') {
    return authorField;
  }
  const raw = String(authorField || '').trim();
  const m = /^([^<(]+?)(?:\s*<([^>]+)>)?(?:\s*\(([^)]+)\))?$/.exec(raw);
  if (!m) return { name: raw || 'graphyloop' };
  const out = { name: m[1].trim() };
  if (m[2]) out.email = m[2].trim();
  if (m[3]) out.url = m[3].trim();
  return out;
}

function cleanRepoUrl(repoField) {
  const raw = typeof repoField === 'string' ? repoField : repoField?.url || '';
  return raw.replace(/^git\+/, '').replace(/\.git$/, '');
}

function walkFiles(dir, baseDir = dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir).sort();
  const out = [];
  for (const name of entries) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkFiles(full, baseDir));
    } else if (st.isFile()) {
      out.push(path.relative(baseDir, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function removeEmptyDirs(dir, stopAt) {
  if (!existsSync(dir) || path.resolve(dir) === path.resolve(stopAt)) return;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      removeEmptyDirs(full, stopAt);
    }
  }
  if (readdirSync(dir).length === 0) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function computeExpectedFiles(repoRoot = REPO_ROOT) {
  const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const version = pkg.version;
  const mcpName = pkg.mcpName || 'io.github.chadixearth/graphyloop';
  const author = parseAuthor(pkg.author);
  const repoUrl = cleanRepoUrl(pkg.repository);

  // Map of repo-relative POSIX path -> UTF-8 string content (LF + trailing newline).
  const expected = new Map();

  // 1. Repo-root server.json (MCP Registry schema 2025-12-11, description <= 100 chars).
  const serverJson = {
    $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
    name: mcpName,
    title: 'GraphyLoop',
    description: 'Workflow planner, wave dispatcher, persistent swarm memory, and deploy preflight for AI agents.',
    repository: {
      url: repoUrl,
      source: 'github',
    },
    websiteUrl: pkg.homepage,
    version,
    packages: [
      {
        registryType: 'npm',
        registryBaseUrl: 'https://registry.npmjs.org',
        identifier: pkg.name,
        version,
        transport: {
          type: 'stdio',
        },
        packageArguments: [
          {
            type: 'positional',
            value: 'mcp',
          },
        ],
      },
    ],
  };
  expected.set('server.json', jsonText(serverJson));

  // The npm description sells the whole kit ("also ships as a Claude Code
  // plugin"), which reads wrong inside the plugin itself, so the plugin and its
  // marketplace entry describe only what the plugin installs.
  const pluginDescription = 'GraphyLoop Workflow v4 for Claude Code: the /graphyloop:chadi-* commands, 26 worktree-aware agents, Auto-Mode-safe hooks, core workflow skills and the MCP 2026-07-28 server (wave planner, BM25 memory, secrets, preflight, bundled skills).';

  // 2. Repo-root .claude-plugin/marketplace.json.
  // Note: `version` lives in integrations/claude-code/.claude-plugin/plugin.json
  // only, because setting `version` in both the marketplace entry and plugin.json
  // triggers a duplicate-version warning in `claude plugin validate`.
  const marketplaceJson = {
    name: 'graphyloop',
    description: 'GraphyLoop agentic workflow kit (Workflow v4, deterministic hooks, 25-agent squad, slash commands, core skills, and MCP 2026-07-28 server) for Claude Code.',
    owner: author,
    plugins: [
      {
        name: 'graphyloop',
        source: './integrations/claude-code',
        description: pluginDescription,
        // Discovery fields: marketplace browsers and plugin directories that
        // crawl .claude-plugin/marketplace.json filter on category and tags.
        category: 'development',
        tags: ['workflow', 'agents', 'subagents', 'hooks', 'mcp', 'memory', 'agent-skills', 'planning'],
        homepage: pkg.homepage,
        license: pkg.license || 'MIT',
      },
    ],
  };
  expected.set('.claude-plugin/marketplace.json', jsonText(marketplaceJson));

  // 3. Plugin manifest: integrations/claude-code/.claude-plugin/plugin.json.
  const pluginJson = {
    name: 'graphyloop',
    version,
    description: pluginDescription,
    author,
    homepage: pkg.homepage,
    repository: repoUrl,
    license: pkg.license || 'MIT',
    keywords: Array.isArray(pkg.keywords) ? pkg.keywords : [],
  };
  expected.set('integrations/claude-code/.claude-plugin/plugin.json', jsonText(pluginJson));

  // 4. Plugin MCP config: integrations/claude-code/.mcp.json.
  const mcpJson = {
    mcpServers: {
      graphyloop: {
        command: 'npx',
        args: ['-y', `graphyloop@${version}`, 'mcp'],
      },
    },
  };
  expected.set('integrations/claude-code/.mcp.json', jsonText(mcpJson));

  // 4b. Plugin hooks: integrations/claude-code/hooks/hooks.json + bundled
  // zero-dep hooks.mjs (runs locally via node in ~15 ms with zero network/npx
  // latency, never auto-approves under Claude Code Auto Mode).
  const hooksSrcPath = path.join(repoRoot, 'lib', 'hooks.mjs');
  const hasHooksSrc = existsSync(hooksSrcPath);
  if (hasHooksSrc) {
    expected.set('integrations/claude-code/hooks/hooks.mjs', normalizeLf(readFileSync(hooksSrcPath, 'utf8')));
  }
  const claudeHookCmd = hasHooksSrc
    ? 'node "${CLAUDE_PLUGIN_ROOT}/hooks/hooks.mjs"'
    : `npx -y graphyloop@${version} hook`;
  const claudeHooksJson = {
    description: 'GraphyLoop Workflow v4 deterministic hooks: SessionStart recall, PreToolUse destructive/secret/lane-ownership guard, loop-safe Stop proof gate.',
    hooks: {
      SessionStart: [
        {
          hooks: [
            {
              type: 'command',
              command: `${claudeHookCmd} session-start --harness claude`,
              timeout: 10,
            },
          ],
        },
      ],
      PreToolUse: [
        {
          matcher: 'Bash|Write|Edit',
          hooks: [
            {
              type: 'command',
              command: `${claudeHookCmd} pre-tool-use --harness claude`,
              timeout: 10,
            },
          ],
        },
      ],
      Stop: [
        {
          hooks: [
            {
              type: 'command',
              command: `${claudeHookCmd} stop --harness claude`,
              timeout: 10,
            },
          ],
        },
      ],
    },
  };
  expected.set('integrations/claude-code/hooks/hooks.json', jsonText(claudeHooksJson));

  // 5. Plugin README: integrations/claude-code/README.md.
  const pluginReadme = [
    '# GraphyLoop — Claude Code Plugin',
    '',
    'GraphyLoop ships as a native Claude Code plugin providing:',
    '',
    '- **15 `/graphyloop:chadi-*` commands** (`chadi-fast`, `chadi-waves`, `chadi-plan`, `chadi-recall`, `chadi-db`, `chadi-deploy`, `chadi-review`, `chadi-audit`, `chadi-init`, `chadi-go`, `chadi-discuss`, `chadi-research`, `chadi-confusing`, `chadi-skills`, `chadi-release`)',
    '- **26 worktree-aware agent definitions** (`agent-chadi` driver + 25 specialist lanes with `tools`, `disallowedTools`, `maxTurns`, `memory: project`, `isolation: worktree`)',
    '- **Deterministic hooks** (`hooks/hooks.json`: `SessionStart`, `PreToolUse`, `Stop` — Auto-Mode safe)',
    '- **3 core skills** (`graphyloop-workflow`, `graphyloop-waves`, `swarm-memory`)',
    `- **MCP 2026-07-28 server** (\`graphyloop\` via \`npx -y graphyloop@${version} mcp\` — 15 tools, Resources, Prompts, MCP-bundled skills)`,
    '',
    '## Install',
    '',
    'Direct Git install inside a Claude Code session:',
    '',
    '```text',
    '/plugin install chadixearth/graphyloop',
    '```',
    '',
    'Or via marketplace:',
    '',
    '```text',
    '/plugin marketplace add chadixearth/graphyloop',
    '/plugin install graphyloop@graphyloop',
    '```',
    '',
    'Or from your shell:',
    '',
    '```bash',
    'claude plugin marketplace add chadixearth/graphyloop',
    'claude plugin install graphyloop@graphyloop',
    '```',
    '',
    '> **Choose one install channel for Claude Code**: use this plugin **or** `npx graphyloop --harness claude`, not both, to avoid duplicate tools and agents.',
    '',
    '## Regenerate',
    '',
    'This directory is generated from the canonical sources (`agents/`, `config/opencode.commands.json`, `skills/`, `package.json`). Do not hand-edit files here; run:',
    '',
    '```bash',
    'node scripts/build-integrations.mjs',
    '```',
  ].join('\n');
  expected.set('integrations/claude-code/README.md', normalizeLf(pluginReadme));

  // 6. Commands: config/opencode.commands.json -> integrations/claude-code/commands/chadi-*.md.
  const commandsPath = path.join(repoRoot, 'config', 'opencode.commands.json');
  const commands = JSON.parse(readFileSync(commandsPath, 'utf8'));
  const commandNames = Object.keys(commands)
    .filter((k) => k.startsWith('chadi-'))
    .sort();
  for (const name of commandNames) {
    const cmd = commands[name];
    if (!cmd || typeof cmd !== 'object') continue;
    const rendered = claudeCommandFile(name, cmd.description, cmd.template);
    expected.set(`integrations/claude-code/commands/${name}.md`, normalizeLf(rendered));
  }

  // 7. Agents: agents/*.md -> integrations/claude-code/agents/*.md.
  const agentsDir = path.join(repoRoot, 'agents');
  const agentFiles = readdirSync(agentsDir)
    .filter((n) => n.endsWith('.md'))
    .sort();
  for (const entry of agentFiles) {
    const srcText = readFileSync(path.join(agentsDir, entry), 'utf8');
    const rendered = claudeAgentFromSource(srcText, entry);
    expected.set(`integrations/claude-code/agents/${entry}`, normalizeLf(rendered));
  }

  // 8. Core skills: skills/{graphyloop-workflow,graphyloop-waves,swarm-memory}/**
  for (const skillName of CORE_SKILLS) {
    const skillRoot = path.join(repoRoot, 'skills', skillName);
    const relFiles = walkFiles(skillRoot);
    for (const rel of relFiles) {
      const srcFile = path.join(skillRoot, rel);
      const content = readFileSync(srcFile, 'utf8');
      expected.set(`integrations/claude-code/skills/${skillName}/${rel}`, normalizeLf(content));
      expected.set(`integrations/codex/skills/${skillName}/${rel}`, normalizeLf(content));
      expected.set(`integrations/antigravity/skills/${skillName}/${rel}`, normalizeLf(content));
    }
  }

  // 8b. Native Codex plugin: integrations/codex/
  expected.set('integrations/codex/plugin.json', jsonText({
    name: 'graphyloop',
    version,
    description: 'GraphyLoop Workflow v4 for OpenAI Codex & Skydive: 26 TOML subagents, core Agent Skills and the MCP 2026-07-28 server.',
    author,
    homepage: pkg.homepage,
    repository: repoUrl,
    license: pkg.license || 'MIT',
  }));
  expected.set('integrations/codex/.mcp.json', jsonText(mcpJson));
  for (const entry of agentFiles) {
    const srcText = readFileSync(path.join(agentsDir, entry), 'utf8');
    const tomlName = entry.replace(/\.md$/, '.toml');
    expected.set(`integrations/codex/agents/${tomlName}`, normalizeLf(codexAgentFromSource(srcText, entry)));
  }
  expected.set('integrations/codex/README.md', normalizeLf([
    '# GraphyLoop — OpenAI Codex Plugin',
    '',
    `Native Codex plugin bundle for GraphyLoop ${version}: 26 TOML subagents (\`agents/*.toml\`), core Agent Skills, and the MCP \`2026-07-28\` server (\`npx -y graphyloop@${version} mcp\`).`,
    '',
    'Install all Codex files into `~/.codex/` and `~/.agents/skills/` with:',
    '',
    '```bash',
    'npx graphyloop --harness codex',
    '```',
  ].join('\n')));

  // 8c. Native Google Antigravity plugin: integrations/antigravity/
  expected.set('integrations/antigravity/plugin.json', jsonText({
    name: 'graphyloop',
    version,
    description: 'GraphyLoop Workflow v4 native plugin for Google Antigravity CLI & IDE (agy): protojson hooks, MCP 2026-07-28 server, rules and core skills.',
    author,
    homepage: pkg.homepage,
    repository: repoUrl,
    license: pkg.license || 'MIT',
  }));
  expected.set('integrations/antigravity/mcp_config.json', jsonText(mcpJson));
  if (hasHooksSrc) {
    expected.set('integrations/antigravity/hooks/hooks.mjs', normalizeLf(readFileSync(hooksSrcPath, 'utf8')));
  }
  const agyHookCmd = hasHooksSrc ? 'node ./hooks/hooks.mjs' : `npx -y graphyloop@${version} hook`;
  expected.set('integrations/antigravity/hooks.json', jsonText({
    'graphyloop-context': {
      SessionStart: [
        { type: 'command', command: `${agyHookCmd} session-start --harness agy`, timeout: 10 },
      ],
      Stop: [
        { type: 'command', command: `${agyHookCmd} stop --harness agy`, timeout: 10 },
      ],
    },
    'graphyloop-guard': {
      enabled: false,
      PreToolUse: [
        {
          matcher: 'run_command|write_file|edit_file|replace_file_content|multi_replace_file_content',
          hooks: [
            { type: 'command', command: `${agyHookCmd} pre-tool-use --harness agy`, timeout: 10 },
          ],
        },
      ],
    },
  }));
  const wfFile = path.join(repoRoot, 'workflow', 'AGENTS.md');
  if (existsSync(wfFile)) {
    expected.set('integrations/antigravity/rules/AGENTS.md', normalizeLf(readFileSync(wfFile, 'utf8')));
  }
  expected.set('integrations/antigravity/README.md', normalizeLf([
    '# GraphyLoop — Google Antigravity Plugin (`agy`)',
    '',
    `Native Antigravity plugin bundle for GraphyLoop ${version}: \`plugin.json\`, \`mcp_config.json\`, root-level protojson \`hooks.json\`, \`rules/AGENTS.md\` and core skills.`,
    '',
    'Install directly into `~/.gemini/config/plugins/graphyloop/` with:',
    '',
    '```bash',
    'npx graphyloop --harness agy',
    '```',
  ].join('\n')));

  // 8d. Native Gemini CLI extension manifest: integrations/gemini-cli/
  expected.set('integrations/gemini-cli/gemini-extension.json', jsonText({
    name: 'graphyloop',
    version,
    description: 'GraphyLoop Workflow v4 extension for Gemini CLI: MCP 2026-07-28 server, persistent BM25 memory, wave planning and deploy preflight.',
    contextFileName: 'GEMINI.md',
    mcpServers: {
      graphyloop: {
        command: 'npx',
        args: ['-y', `graphyloop@${version}`, 'mcp'],
      },
    },
  }));
  expected.set('integrations/gemini-cli/README.md', normalizeLf([
    '# GraphyLoop — Gemini CLI Extension',
    '',
    `Gemini CLI extension manifest for GraphyLoop ${version}. Install via \`npx graphyloop --harness gemini\` (for individual Google accounts, use \`npx graphyloop --harness agy\`).`,
  ].join('\n')));

  // 9. Hand-written version-bearing files (skipped if absent in partial test clones).
  const semverRe = '\\d+\\.\\d+\\.\\d+(?:-[\\w.]+)?';
  const versionStampedFiles = [
    {
      relPath: 'CITATION.cff',
      patterns: [new RegExp(`(^version:\\s*)${semverRe}(?=\\r?$)`, 'gm')],
    },
    {
      relPath: 'llms.txt',
      patterns: [new RegExp(`(Facts: version )${semverRe}( ·)`, 'g')],
    },
    {
      relPath: 'docs/llms.txt',
      patterns: [new RegExp(`(Facts: version )${semverRe}( ·)`, 'g')],
    },
    {
      relPath: '.github/ISSUE_TEMPLATE/bug_report.yml',
      patterns: [
        new RegExp(
          `(id:\\s*version\\r?\\n(?:\\s+[^\\r\\n]+\\r?\\n){1,5}?\\s+placeholder:\\s*")${semverRe}(")`,
          'g'
        ),
      ],
    },
    {
      relPath: 'docs/index.html',
      patterns: [
        new RegExp(`("softwareVersion":\\s*")${semverRe}(")`, 'g'),
        new RegExp(`(GraphyLoop )${semverRe}( ·)`, 'g'),
      ],
    },
  ];

  for (const { relPath, patterns } of versionStampedFiles) {
    const absPath = path.join(repoRoot, relPath);
    if (!existsSync(absPath)) continue;
    let updated = readFileSync(absPath, 'utf8');
    let missingAnchor = false;
    for (const re of patterns) {
      let count = 0;
      updated = updated.replace(re, (...args) => {
        count += 1;
        const prefix = args[1] ?? '';
        const suffix = typeof args[2] === 'string' ? args[2] : '';
        return `${prefix}${version}${suffix}`;
      });
      if (count !== 1) {
        missingAnchor = true;
      }
    }
    expected.set(
      relPath,
      missingAnchor ? `__MISSING_VERSION_ANCHOR__:${relPath}\n` : updated
    );
  }

  return expected;
}

export function buildIntegrations({ repoRoot = REPO_ROOT, check = false } = {}) {
  const expected = computeExpectedFiles(repoRoot);
  const managedRoots = [
    'integrations/claude-code',
    'integrations/codex',
    'integrations/antigravity',
    'integrations/gemini-cli',
    '.claude-plugin',
  ];

  // Collect all currently existing files under managed directories so orphaned
  // files whose source was removed get detected (in --check) or deleted.
  const existingManaged = new Set();
  for (const rootRel of managedRoots) {
    const rootAbs = path.join(repoRoot, rootRel);
    for (const rel of walkFiles(rootAbs)) {
      existingManaged.add(`${rootRel}/${rel}`);
    }
  }
  if (existsSync(path.join(repoRoot, 'server.json'))) {
    existingManaged.add('server.json');
  }

  const stale = [];
  const written = [];
  const removed = [];

  const sortedExpectedKeys = [...expected.keys()].sort();
  for (const relPath of sortedExpectedKeys) {
    const want = expected.get(relPath);
    const absPath = path.join(repoRoot, relPath);
    let current = null;
    if (existsSync(absPath)) {
      const raw = readFileSync(absPath, 'utf8');
      current = want.includes('\r\n') ? raw : raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    if (current !== want) {
      stale.push(relPath);
      if (!check) {
        if (want.startsWith('__MISSING_VERSION_ANCHOR__:')) {
          throw new Error(`Version anchor not found in ${relPath}`);
        }
        mkdirSync(path.dirname(absPath), { recursive: true });
        writeFileSync(absPath, want, 'utf8');
        written.push(relPath);
      }
    }
  }

  const sortedExisting = [...existingManaged].sort();
  for (const relPath of sortedExisting) {
    if (!expected.has(relPath)) {
      stale.push(relPath);
      if (!check) {
        const absPath = path.join(repoRoot, relPath);
        rmSync(absPath, { force: true });
        removed.push(relPath);
      }
    }
  }

  if (!check) {
    for (const rootRel of managedRoots) {
      removeEmptyDirs(path.join(repoRoot, rootRel), repoRoot);
    }
  }

  return { ok: stale.length === 0, stale, written, removed, total: expected.size };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const rootIdx = argv.indexOf('--root');
  const repoRoot =
    rootIdx >= 0 && argv[rootIdx + 1] ? path.resolve(argv[rootIdx + 1]) : REPO_ROOT;
  const res = buildIntegrations({ repoRoot, check });
  if (check) {
    if (!res.ok) {
      console.error(`INTEGRATIONS_STALE (${res.stale.length} file(s) out of sync):`);
      for (const f of res.stale) console.error(`  - ${f}`);
      console.error('Run `node scripts/build-integrations.mjs` to regenerate.');
      process.exit(1);
    }
    console.log(`INTEGRATIONS_OK (${res.total} files verified)`);
    process.exit(0);
  }
  console.log(
    `INTEGRATIONS_BUILT (${res.total} files; ${res.written.length} updated, ${res.removed.length} removed)`
  );
}

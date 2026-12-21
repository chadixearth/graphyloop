#!/usr/bin/env node
// =============================================================================
// build-docs.mjs — deterministic zero-dependency SEO + AEO + GEO site generator.
//
// Builds the multi-page static site under docs/ plus Markdown mirrors (.md),
// llms.txt, llms-full.txt, sitemap.xml, robots.txt, and self-hosted og:image.
//
// Usage:
//   node scripts/build-docs.mjs           write all generated docs
//   node scripts/build-docs.mjs --check   exit 1 if any generated doc is stale
// =============================================================================

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(THIS_DIR, '..');
const SITE_BASE = 'https://chadixearth.github.io/graphyloop';
const REPO_URL = 'https://github.com/chadixearth/graphyloop';
const NPM_URL = 'https://www.npmjs.com/package/graphyloop';
const OG_IMAGE = `${SITE_BASE}/assets/social-preview.png`;

function normalizeLf(text) {
  const lf = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return lf.endsWith('\n') ? lf : `${lf}\n`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractReleaseDate(repoRoot) {
  const cl = path.join(repoRoot, 'CHANGELOG.md');
  if (existsSync(cl)) {
    const text = readFileSync(cl, 'utf8');
    const m = /^##\s+\[\d+\.\d+\.\d+\][^\n]*?(\d{4}-\d{2}-\d{2})/m.exec(text);
    if (m) return m[1];
  }
  return '2026-12-21';
}

const SHARED_CSS = `:root{--bg:#fff;--fg:#14162a;--muted:#555a72;--card:#f5f6fb;--line:#dfe2ee;--accent:#4f46e5;--accent-fg:#fff;--code:#eceefa;--ring:#4f46e5}
@media (prefers-color-scheme:dark){:root{--bg:#0e1020;--fg:#eceefb;--muted:#a3a8c6;--card:#171a31;--line:#2a2e4d;--accent:#8b8ff8;--accent-fg:#0e1020;--code:#1f2342;--ring:#8b8ff8}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-wrap:anywhere}
a{color:var(--accent)}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--ring);outline-offset:2px;border-radius:4px}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:.92em}
code{background:var(--code);padding:.1em .35em;border-radius:4px}
pre{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 18px;overflow-x:auto}
pre code{background:none;padding:0}
blockquote{margin:16px 0;padding:14px 18px;border-left:4px solid var(--accent);background:var(--card);border-radius:0 10px 10px 0;color:var(--fg)}
.skip{position:absolute;left:-999px;top:0;background:var(--accent);color:var(--accent-fg);padding:.5rem 1rem;z-index:10}
.skip:focus{left:0}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
header.top{border-bottom:1px solid var(--line)}
header.top .wrap{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between;padding-top:14px;padding-bottom:14px}
.brand{font-weight:700;font-size:1.15rem;color:var(--fg);text-decoration:none}
nav ul{display:flex;flex-wrap:wrap;gap:6px 18px;list-style:none;margin:0;padding:0}
nav a{text-decoration:none;color:var(--muted)}
nav a:hover{color:var(--accent)}
.crumbs{font-size:.9rem;color:var(--muted);margin:18px 0 0}
.crumbs a{color:var(--muted);text-decoration:none}
.crumbs a:hover{color:var(--accent)}
.hero{padding:48px 0 36px}
h1{font-size:clamp(1.9rem,5.5vw,3rem);line-height:1.15;margin:0 0 16px;letter-spacing:-.02em}
.lead{font-size:1.12rem;color:var(--muted);max-width:780px;margin:0 0 24px}
.cmd{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.cmd pre{margin:0;flex:1 1 260px;min-width:0;font-size:1.05rem}
button.copy{font:inherit;font-weight:600;background:var(--accent);color:var(--accent-fg);border:0;border-radius:10px;padding:14px 22px;cursor:pointer;min-height:48px}
.btns{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
.btn{display:inline-block;padding:10px 18px;border:1px solid var(--line);border-radius:10px;text-decoration:none;color:var(--fg);font-weight:600}
.btn:hover{border-color:var(--accent)}
.facts{margin:22px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}
.facts li{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 14px;font-size:.9rem;color:var(--muted)}
section{padding:34px 0;border-top:1px solid var(--line)}
h2{font-size:clamp(1.4rem,3.6vw,1.9rem);margin:0 0 18px;letter-spacing:-.01em}
h3{font-size:1.08rem;margin:18px 0 6px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:14px;margin:0;padding:0;list-style:none}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
.card h3{margin-top:0}
.card p{margin:0 0 8px;color:var(--muted);font-size:.96rem}
.card p:last-child{margin-bottom:0}
.card .tag{font-size:.82rem;color:var(--accent);font-weight:600}
ol.steps{counter-reset:s;padding:0;margin:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}
ol.steps li{counter-increment:s;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 18px 16px 58px;position:relative}
ol.steps li::before{content:counter(s);position:absolute;left:16px;top:14px;width:30px;height:30px;border-radius:50%;background:var(--accent);color:var(--accent-fg);font-weight:700;display:grid;place-items:center}
ol.steps h3{margin-top:0}
ol.steps p{margin:0;color:var(--muted);font-size:.96rem}
.tablewrap{overflow-x:auto;margin:14px 0}
table{border-collapse:collapse;width:100%;min-width:480px}
th,td{text-align:left;padding:10px 14px;border-bottom:1px solid var(--line);vertical-align:top}
th{background:var(--card)}
.faq h3{margin-top:22px}
.faq p{margin:0;color:var(--muted)}
footer{border-top:1px solid var(--line);padding:32px 0 48px;color:var(--muted);font-size:.95rem}
footer ul{list-style:none;padding:0;margin:0 0 14px;display:flex;flex-wrap:wrap;gap:8px 22px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`;

function renderLayout({
  title,
  description,
  relUrl,
  version,
  dateModified,
  jsonLdBlocks = [],
  breadcrumbs = [],
  bodyHtml,
  includeCopyScript = false,
}) {
  const canonical = relUrl === '/' ? `${SITE_BASE}/` : `${SITE_BASE}${relUrl}`;
  const mdUrl = relUrl === '/' ? `${SITE_BASE}/index.md` : `${SITE_BASE}${relUrl}index.md`;

  const crumbHtml = breadcrumbs.length > 0
    ? `<nav class="crumbs" aria-label="Breadcrumb">${breadcrumbs.map((c, idx) => (
      idx < breadcrumbs.length - 1
        ? `<a href="${c.href}">${escHtml(c.label)}</a> / `
        : `<span>${escHtml(c.label)}</span>`
    )).join('')}</nav>`
    : '';

  const scripts = jsonLdBlocks
    .map((obj) => `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`)
    .join('\n');

  const copyScript = includeCopyScript
    ? `\n<script>\n(function(){var b=document.getElementById('copy-btn'),t=document.getElementById('cmd-text');if(!b||!t||!navigator.clipboard)return;b.hidden=false;b.addEventListener('click',function(){navigator.clipboard.writeText(t.textContent).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1800)})})})();\n</script>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(description)}">
<meta name="theme-color" content="#0b1220">
<link rel="canonical" href="${canonical}">
<meta name="color-scheme" content="light dark">
<meta name="author" content="Richard Legaspi">
<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
<meta property="og:type" content="${relUrl === '/' ? 'website' : 'article'}">
<meta property="og:site_name" content="GraphyLoop">
<meta property="og:title" content="${escHtml(title)}">
<meta property="og:description" content="${escHtml(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="GraphyLoop — cross-harness agentic workflow kit">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escHtml(title)}">
<meta name="twitter:description" content="${escHtml(description)}">
<meta name="twitter:image" content="${OG_IMAGE}">
<link rel="alternate" type="text/markdown" href="${mdUrl}" title="Markdown mirror">
<link rel="alternate" type="text/plain" href="${SITE_BASE}/llms.txt" title="llms.txt">
<link rel="alternate" type="text/plain" href="${SITE_BASE}/llms-full.txt" title="llms-full.txt">
${scripts}
<style>
${SHARED_CSS}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
<div class="wrap">
<a class="brand" href="${SITE_BASE}/">GraphyLoop</a>
<nav aria-label="Primary"><ul>
<li><a href="${SITE_BASE}/workflow/">Workflow v4</a></li>
<li><a href="${SITE_BASE}/mcp-server/">MCP Server</a></li>
<li><a href="${SITE_BASE}/benchmarks/">Benchmarks</a></li>
<li><a href="${SITE_BASE}/compare/">Compare</a></li>
<li><a href="${SITE_BASE}/claude-code/">Claude Code</a></li>
<li><a href="${SITE_BASE}/codex/">Codex</a></li>
<li><a href="${SITE_BASE}/antigravity/">Antigravity</a></li>
<li><a href="${REPO_URL}">GitHub</a></li>
</ul></nav>
</div>
</header>
<main id="main">
<div class="wrap">
${crumbHtml}
${bodyHtml}
</div>
</main>
<footer>
<div class="wrap">
<ul>
<li><a href="${SITE_BASE}/">Home</a></li>
<li><a href="${SITE_BASE}/workflow/">Workflow v4</a></li>
<li><a href="${SITE_BASE}/benchmarks/">Benchmarks</a></li>
<li><a href="${SITE_BASE}/compare/">Compare Workflows</a></li>
<li><a href="${SITE_BASE}/mcp-server/">MCP Server</a></li>
<li><a href="${REPO_URL}">GitHub</a></li>
<li><a href="${NPM_URL}">npm</a></li>
<li><a href="${SITE_BASE}/llms.txt">llms.txt</a></li>
<li><a href="${SITE_BASE}/llms-full.txt">llms-full.txt</a></li>
<li><a href="${mdUrl}">Markdown</a></li>
</ul>
<p>GraphyLoop ${version} · Updated ${dateModified} · MIT © 2026 Richard Legaspi (<a href="https://github.com/chadixearth">chadixearth</a>)</p>
</div>
</footer>${copyScript}
</body>
</html>
`;
}

function breadcrumbSchema(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.label,
      item: item.href,
    })),
  };
}

function techArticleSchema({ title, description, url, dateModified, version }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: title,
    description,
    url,
    dateModified,
    datePublished: '2026-08-14',
    version,
    author: {
      '@type': 'Person',
      name: 'Richard Legaspi',
      url: 'https://github.com/chadixearth',
    },
    publisher: {
      '@type': 'Person',
      name: 'Richard Legaspi',
      url: 'https://github.com/chadixearth',
    },
    image: OG_IMAGE,
  };
}

function faqSchema(entries) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}

function renderFaqSection(entries) {
  return `<section id="faq" class="faq" aria-labelledby="h-faq">
<h2 id="h-faq">Frequently asked questions</h2>
${entries.map(([q, a]) => `<h3>${escHtml(q)}</h3>\n<p>${escHtml(a)}</p>`).join('\n')}
</section>`;
}

// ---------------------------------------------------------------------------
// Content definitions
// ---------------------------------------------------------------------------

const HARNESS_PAGES = [
  {
    slug: 'claude-code',
    name: 'Claude Code',
    flag: 'claude',
    title: 'GraphyLoop for Claude Code — Plugin, Hooks, Worktrees & MCP Skills',
    description: 'Wire Claude Code with GraphyLoop Workflow v4: native plugin marketplace install, Auto-Mode-safe hooks, worktree-isolated subagents, BM25 persistent memory and 2026-07-28 MCP-bundled skills.',
    installCmd: '/plugin install chadixearth/graphyloop',
    altInstallCmd: 'npx graphyloop --harness claude',
    verdict: 'GraphyLoop gives Claude Code deterministic lifecycle hooks (SessionStart, PreToolUse, Stop), 26 worktree-aware subagents with maxTurns and disallowedTools, persistent BM25 memory, and 2026-07-28 MCP-bundled skills via one plugin install or npx command.',
    whatItWrites: [
      ['Native plugin', 'integrations/claude-code/ via /plugin install chadixearth/graphyloop (or marketplace add)'],
      ['Plugin hooks', 'hooks/hooks.json (SessionStart recall, PreToolUse safety/ownership guard, Stop proof gate — never auto-approves under Auto Mode)'],
      ['Subagents', '~/.claude/agents/*.md with tools, disallowedTools, maxTurns, memory: project, and isolation: worktree'],
      ['Workflow rules', '~/.claude/rules/graphyloop-workflow.md (Workflow v4)'],
      ['MCP server', '~/.claude.json -> mcpServers.graphyloop (15 tools, resources, prompts, MCP-bundled skills)'],
    ],
    verifyCmd: 'npx graphyloop doctor && claude mcp list',
    faqs: [
      ['Should I use the Claude Code plugin or npx graphyloop --harness claude?', 'Use one or the other, not both, to avoid duplicate MCP tools and agents. The plugin is recommended for one-line updates and trusted plugin-scoped hooks under Auto Mode.'],
      ['Do GraphyLoop hooks bypass Claude Code Auto Mode?', 'No. GraphyLoop PreToolUse hooks only return deny on catastrophic commands, secret exfiltration, or lane-ownership violations; safe actions return {} so Auto Mode and your own permissions stay in control.'],
    ],
  },
  {
    slug: 'codex',
    name: 'OpenAI Codex & Skydive',
    flag: 'codex',
    title: 'GraphyLoop for OpenAI Codex & Skydive — TOML Subagents, Skills & MCP',
    description: 'Configure OpenAI Codex CLI, Codex Desktop and Skydive with GraphyLoop: 26 native TOML subagents, 70 Agent Skills in ~/.agents/skills, persistent BM25 memory, MCP prompts and steering-safe checkpoints.',
    installCmd: 'npx graphyloop --harness codex',
    altInstallCmd: 'npx graphyloop doctor',
    verdict: 'GraphyLoop wires OpenAI Codex CLI and Desktop with [mcp_servers.graphyloop], 26 native .codex/agents/*.toml subagents (read-only vs workspace-write sandboxing), 70 Agent Skills in ~/.agents/skills, and Skydive steering-safe verification rules.',
    whatItWrites: [
      ['MCP config', '~/.codex/config.toml -> [mcp_servers.graphyloop] (preserves all existing TOML sections)'],
      ['Native subagents', '~/.codex/agents/*.toml — 26 specialists with read-only / workspace-write sandbox_mode'],
      ['Agent Skills', '~/.agents/skills/ — 70 skills following the cross-tool Agent Skills standard'],
      ['Codex plugin', 'integrations/codex/ (plugin.json, .mcp.json, agents/*.toml, core skills)'],
      ['Workflow & prompts', '~/.codex/AGENTS.md + 15 backwards-compatible ~/.codex/prompts/chadi-*.md'],
    ],
    verifyCmd: 'npx graphyloop doctor && codex mcp list',
    faqs: [
      ['How does GraphyLoop work with ChatGPT and Codex Skydive?', 'Workflow v4 adds two-tier UI verification (Playwright/axe for CI + live Skydive computer-use for visual polish and native desktop apps), micro-checkpoints for voice steering interruptions, and two-stage confirmation before irreversible UI actions.'],
      ['Does GraphyLoop support Codex native TOML subagents?', 'Yes. Installing --harness codex generates 26 ~/.codex/agents/*.toml definitions with sandbox_mode set to read-only for reviewers/explorers and workspace-write for builders.'],
    ],
  },
  {
    slug: 'antigravity',
    name: 'Google Antigravity (agy)',
    flag: 'agy',
    title: 'GraphyLoop for Google Antigravity CLI & IDE (agy) — Native Plugin & Hooks',
    description: 'Install GraphyLoop as a native Google Antigravity plugin (~/.gemini/config/plugins/graphyloop/) with protojson lifecycle hooks, MCP server, Workflow v4 rules and deduplicated Agent Skills.',
    installCmd: 'npx graphyloop --harness agy',
    altInstallCmd: 'npx graphyloop doctor',
    verdict: 'GraphyLoop ships a first-class Google Antigravity (agy) native plugin installing plugin.json, mcp_config.json, root hooks.json (camelCase protojson SessionStart/PreToolUse/Stop), rules/AGENTS.md and skills into ~/.gemini/config/plugins/graphyloop/.',
    whatItWrites: [
      ['Plugin manifest', '~/.gemini/config/plugins/graphyloop/plugin.json'],
      ['MCP server', '~/.gemini/config/plugins/graphyloop/mcp_config.json'],
      ['Lifecycle hooks', '~/.gemini/config/plugins/graphyloop/hooks.json (strict Antigravity camelCase protojson)'],
      ['Workflow rules', '~/.gemini/config/plugins/graphyloop/rules/AGENTS.md (never touches user GEMINI.md)'],
      ['Skills', '~/.gemini/config/plugins/graphyloop/skills/ (deduplicated against ~/.agents/skills/)'],
    ],
    verifyCmd: 'npx graphyloop doctor',
    faqs: [
      ['Why is hooks.json at the plugin root for Antigravity?', 'Antigravity native plugins require hooks.json directly at <plugin_dir>/hooks.json rather than inside a hooks/ subfolder. GraphyLoop places it at the root automatically and emits strict camelCase protojson responses.'],
      ['Does Antigravity support GraphyLoop alongside Gemini CLI?', 'Yes. --harness agy writes under ~/.gemini/config/plugins/graphyloop/ while --harness gemini writes ~/.gemini/settings.json and commands/*.toml, so both coexist cleanly and uninstall independently.'],
    ],
  },
  {
    slug: 'gemini-cli',
    name: 'Gemini CLI',
    flag: 'gemini',
    title: 'GraphyLoop for Gemini CLI — Extension, TOML Commands, Skills & MCP',
    description: 'Wire Gemini CLI with GraphyLoop: MCP server in ~/.gemini/settings.json, 15 /chadi-* TOML commands, native gemini-extension.json manifest, Agent Skills and migration path to Antigravity CLI.',
    installCmd: 'npx graphyloop --harness gemini',
    altInstallCmd: 'npx graphyloop --harness agy',
    verdict: 'GraphyLoop wires Gemini CLI with mcpServers.graphyloop, 15 TOML slash commands, bundled skills and a native gemini-extension.json manifest while preserving any existing GEMINI.md. Individual Google accounts can switch directly to --harness agy.',
    whatItWrites: [
      ['MCP config', '~/.gemini/settings.json -> mcpServers.graphyloop (preserves theme and user keys)'],
      ['Slash commands', '~/.gemini/commands/chadi-*.toml ($ARGUMENTS mapped to {{args}})'],
      ['Skills', '~/.gemini/skills/ (automatically deduplicated when ~/.agents/skills/ is present)'],
      ['Extension manifest', 'integrations/gemini-cli/gemini-extension.json'],
      ['Workflow rules', '~/.gemini/GEMINI.md only when absent (never clobbers your existing GEMINI.md)'],
    ],
    verifyCmd: 'npx graphyloop doctor',
    faqs: [
      ['What about personal Google sign-ins in Gemini CLI?', 'Since June 18, 2026 Google stopped serving personal Google sign-ins in Gemini CLI. Gemini CLI still works with GEMINI_API_KEY, Vertex AI, or Code Assist Standard/Enterprise; individual accounts should use Google Antigravity via npx graphyloop --harness agy.'],
    ],
  },
  {
    slug: 'cursor',
    name: 'Cursor & Windsurf',
    flag: 'cursor',
    title: 'GraphyLoop for Cursor & Windsurf — MCP Server, Prompts & Agent Skills',
    description: 'Configure Cursor and Windsurf with GraphyLoop: one command wires ~/.cursor/mcp.json with 15 MCP tools, MCP prompts, resources and 70 Agent Skills in ~/.agents/skills.',
    installCmd: 'npx graphyloop --harness cursor',
    altInstallCmd: 'npx graphyloop doctor',
    verdict: 'GraphyLoop wires Cursor and Windsurf with mcpServers.graphyloop (15 tools + MCP prompts + resources + MCP-bundled skills) and installs 70 Agent Skills into ~/.agents/skills without writing dead .md rule files.',
    whatItWrites: [
      ['MCP config', '~/.cursor/mcp.json -> mcpServers.graphyloop (preserves existing servers)'],
      ['Agent Skills', '~/.agents/skills/ — 70 skills including graphyloop-workflow, graphyloop-waves and swarm-memory'],
      ['MCP Prompts', '15 chadi-* workflow prompts served dynamically via MCP prompts/list'],
    ],
    verifyCmd: 'npx graphyloop doctor',
    faqs: [
      ['Why does GraphyLoop not write ~/.cursor/rules/AGENTS.md?', 'Cursor ignores plain .md files inside .cursor/rules/ (requiring .mdc) and keeps global User Rules in its settings UI. GraphyLoop loads its workflow cleanly from ~/.agents/skills/graphyloop-workflow and MCP resources instead.'],
    ],
  },
  {
    slug: 'opencode',
    name: 'OpenCode',
    flag: 'opencode',
    title: 'GraphyLoop for OpenCode — Native Plugin, 26 Agents & Windows Server Guard',
    description: 'Install GraphyLoop in OpenCode: native graphyloop_* plugin tools, 26 specialist agents, 15 /chadi-* slash commands, 70 Agent Skills and Windows server-guard hang prevention.',
    installCmd: 'npx graphyloop --harness opencode',
    altInstallCmd: 'npx graphyloop doctor',
    verdict: 'GraphyLoop integrates natively into OpenCode via plugin entries (graphyloop + server-guard), 26 specialist agents, 15 /chadi-* commands, 70 skills and zero-hang detached dev-server launching on Windows.',
    whatItWrites: [
      ['OpenCode plugins', '~/.config/opencode/plugins/graphyloop/plugin.js + server-guard/plugin.js'],
      ['Config merge', '~/.config/opencode/opencode.json (preserves model, user plugins, custom commands, default_agent)'],
      ['Squad & commands', '26 agent files in ~/.config/opencode/agents/ + 15 chadi-* slash commands'],
      ['Skills & rules', '~/.config/opencode/skills/ + ~/.config/opencode/AGENTS.md'],
    ],
    verifyCmd: 'npx graphyloop doctor',
    faqs: [
      ['How does server-guard prevent Windows hangs in OpenCode?', 'On Windows, starting npm run dev inside an agent shell leaks the stdout pipe handle until the server dies. server-guard rewrites dev-server commands to a ShellExecuteEx launcher (bInheritHandles=FALSE), cutting EOF lag from 19,498 ms to 8 ms.'],
    ],
  },
];

const COMPARISONS = [
  {
    slug: 'graphyloop-vs-superpowers',
    competitor: 'Superpowers',
    title: 'GraphyLoop vs Superpowers (2026) — Cross-Harness Workflow & MCP Comparison',
    description: 'Objective comparison of GraphyLoop and Superpowers for AI coding agents in 2026: multi-harness support, deterministic hooks, persistent BM25 memory, wave planning and when to use each.',
    verdict: 'Choose GraphyLoop if you work across multiple harnesses (Claude Code, Codex, Antigravity, Cursor, OpenCode) and want a live local MCP engine with persistent BM25 memory, wave planning and deterministic hooks. Choose Superpowers if you want a pure skill-based engineering discipline layer with minimal runtime moving parts.',
    rows: [
      ['Architecture', 'Live local MCP server + deterministic hooks + Agent Skills + plugins', 'Skill-driven prompt methodology (SKILL.md collection)'],
      ['Supported harnesses', '8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH)', 'Primarily Claude Code, Codex, Cursor, OpenCode via skills'],
      ['Persistent memory', 'Built-in BM25 + stemmed + file-indexed memory (.graphyloop/state.json)', 'Relies on harness native memory / markdown notes'],
      ['Parallel orchestration', 'Contract-first wave planner (plan_feature) with file-ownership enforcement', 'Subagent-driven development skill prompts'],
      ['Deterministic guardrails', 'Cross-harness CLI hook binary (SessionStart, PreToolUse, Stop)', 'Prompt-enforced process discipline'],
      ['Runtime dependencies', 'Zero (pure Node.js >= 20)', 'Zero (Markdown skills)'],
      ['License', 'MIT', 'MIT'],
    ],
    whenNotGraphyloop: [
      'You only want lightweight Markdown skills with no MCP server process or local state file.',
      'You prefer strict TDD-first ceremony on every small edit rather than GraphyLoop\'s inline-first (<= 8 files) threshold.',
    ],
    whenGraphyloop: [
      'You switch between Claude Code, Codex, Antigravity and Cursor on the same repo and want shared persistent memory and identical rules.',
      'You want deterministic PreToolUse / Stop hooks plus a wave planner that enforces disjoint file ownership.',
    ],
  },
  {
    slug: 'graphyloop-vs-gsd',
    competitor: 'GSD (Get Shit Done)',
    title: 'GraphyLoop vs GSD (Get Shit Done) (2026) — Speed vs Multi-Harness Engine',
    description: 'Side-by-side comparison of GraphyLoop and GSD (Get Shit Done): context rot handling, inline-first speed, persistent cross-session memory, deterministic hooks and multi-harness support.',
    verdict: 'GraphyLoop and GSD both reject enterprise ceremony and fight context rot aggressively. GraphyLoop adds a zero-dependency local MCP server (BM25 memory, wave contracts, secret preflight) and wires 8 harnesses including Antigravity and Codex, whereas GSD focuses on ultra-fast, lean phase execution primarily for Claude Code and Codex.',
    rows: [
      ['Core philosophy', 'Inline-first (<= 8 files), 1 parallel wave with frozen contracts, proof before done', 'Anti-ceremony phase-driven shipping with fresh subagent contexts'],
      ['Context rot strategy', 'Context packs (ctx-<slug>.md), frozen contracts, BM25 persistent memory + SessionStart hook', 'Small phase files + clean context resets per execution plan'],
      ['Supported harnesses', '8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH)', 'Claude Code, OpenCode, Gemini CLI, Codex'],
      ['MCP server & tools', '15 tools + MCP Resources + Prompts + 2026-07-28 MCP-bundled skills', 'Markdown/command workflow (no persistent state MCP server)'],
      ['Secrets & deploy gates', 'Built-in masked secrets_status / env_sync / preflight', 'Relies on user CLI & environment'],
      ['Windows reliability', 'Tested on Win/macOS/Linux CI, atomic lock retries, server-guard EOF fix', 'Cross-platform Node installer'],
    ],
    whenNotGraphyloop: [
      'You want the absolute minimum surface area for rapid solo greenfield milestones without an MCP server.',
      'You prefer GSD\'s opinionated roadmap/phase markdown loop over contract-first wave planning.',
    ],
    whenGraphyloop: [
      'You need persistent searchable memory across weeks of work and across multiple AI coding harnesses.',
      'You need deterministic hook enforcement (blocking secret reads, destructive shell ops, and cross-lane file edits) plus Supabase/Vercel preflight.',
    ],
  },
  {
    slug: 'graphyloop-vs-bmad',
    competitor: 'BMAD Method',
    title: 'GraphyLoop vs BMAD Method (2026) — Pragmatic Waves vs Agile Roleplay',
    description: 'Compare GraphyLoop Workflow v4 and BMAD Method: inline-first delivery vs full agile PRD/scrum ceremony, multi-harness MCP engine vs document-heavy elicitation.',
    verdict: 'Use BMAD Method when you are starting a complex greenfield product with fuzzy requirements and want structured PM/Architect/Scrum PRD elicitation. Use GraphyLoop for day-to-day shipping on existing or multi-layer codebases where inline-first (<= 8 files) speed, deterministic hooks and persistent BM25 memory outperform heavy ceremony.',
    rows: [
      ['Primary focus', 'Execution discipline: inline-first (<= 8 files), contract-first parallel waves, proof-not-claims', 'Full agile team simulation: Analyst, PM, Architect, Scrum Master, Dev, QA'],
      ['Overhead on small tasks', 'Near zero (edits <= 8 known files run inline without spawning lanes)', 'High ceremony if applied to small bugfixes or refactors'],
      ['Runtime engine', 'Zero-dep local MCP server (0.013 ms state reads) + cross-harness hooks', 'Document templates + agent persona prompts'],
      ['Cross-harness memory', 'Searchable BM25 + file-indexed memory surviving restarts & harness switches', 'Stored in project planning markdown artifacts (PRDs, epics, stories)'],
      ['Best pairing', 'Run BMAD to produce an initial PRD, then hand implementation to GraphyLoop waves', 'Greenfield discovery & stakeholder alignment'],
    ],
    whenNotGraphyloop: [
      'You need multi-stage business analysis, product briefs, user stories and formal epic breakdowns before writing code.',
      'Your team prefers non-technical product stakeholders collaborating through agile markdown personas.',
    ],
    whenGraphyloop: [
      'You want fast, measurable execution on real repositories without spending 30 minutes generating PRDs for a 5-file change.',
      'You want runtime enforcement (file-ownership globs, secret guards, proof gates) backed by an MCP engine.',
    ],
  },
  {
    slug: 'graphyloop-vs-spec-kit',
    competitor: 'GitHub Spec Kit',
    title: 'GraphyLoop vs GitHub Spec Kit (2026) — Portable Specs vs Live Wave Engine',
    description: 'Compare GraphyLoop and GitHub Spec Kit: contract-first waves, MCP server, persistent memory and deterministic hooks vs linear Constitution-Specify-Plan-Tasks markdown pipelines.',
    verdict: 'GitHub Spec Kit standardizes portable markdown specifications (Constitution -> Specify -> Plan -> Tasks) with zero runtime state. GraphyLoop adds the live execution layer underneath: an MCP server for persistent BM25 memory, dependency-gated parallel wave dispatch, deterministic safety hooks, and native plugins for Claude Code, Codex and Antigravity.',
    rows: [
      ['Workflow model', 'Measured inline-first (<= 8 files) or 1 parallel wave with ctx pack + frozen contract', 'Linear SDD pipeline: Constitution -> Specify -> Plan -> Tasks -> Implement'],
      ['Live state & enforcement', 'Local MCP engine enforces wave dependsOn, file ownership, secrets preflight, hooks', 'Static markdown checklists checked into the repo'],
      ['Persistent memory', 'Cross-session BM25 + file-indexed memory store with supersedes decay', 'Manual updates to constitution/spec files'],
      ['MCP 2026-07-28 skills', 'Serves skills, resources and prompts directly over MCP', 'CLI-scaffolded slash commands'],
      ['Team portability', 'Works across 8 harnesses via npx, Claude plugin, Antigravity plugin, MCP Registry', 'Highly portable across any agent reading repo markdown'],
    ],
    whenNotGraphyloop: [
      'Your organization wants git-tracked specification documents as the sole artifact with no local MCP server or user-home config.',
    ],
    whenGraphyloop: [
      'You want the harness itself to track dependencies, block unsafe commands, inject prior decisions on SessionStart, and enforce proof before completion.',
    ],
  },
  {
    slug: 'graphyloop-vs-oh-my-claudecode',
    competitor: 'Oh-My-ClaudeCode',
    title: 'GraphyLoop vs Oh-My-ClaudeCode (2026) — Multi-Harness Portability vs Claude-Only Swarm',
    description: 'Compare GraphyLoop and Oh-My-ClaudeCode: cross-harness portability (Claude Code, Codex, Antigravity, Cursor, OpenCode), zero runtime dependencies, token discipline and deterministic hooks.',
    verdict: 'Choose Oh-My-ClaudeCode if you are 100% locked into Claude Code and want deep Claude-specific autonomous loops. Choose GraphyLoop if you want zero runtime dependencies, strict inline-first token/latency discipline (avoiding runaway fan-out), and one identical workflow + persistent memory across Claude Code, Codex, Antigravity, Cursor and OpenCode.',
    rows: [
      ['Harness lock-in', '8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH)', 'Built specifically for Claude Code'],
      ['Fan-out philosophy', 'Measured restraint: inline <= 8 files; fan out only for 2+ slices >= 5 min (max 4 lanes)', 'Aggressive multi-agent delegation & autonomous execution loops'],
      ['Runtime dependencies', 'Zero npm dependencies (pure Node >= 20)', 'External runtime dependencies & CLI tooling'],
      ['MCP Registry & Skills', 'Official MCP Registry server (io.github.chadixearth/graphyloop) + 2026-07-28 MCP skills', 'Claude Code plugin ecosystem'],
      ['Windows hardening', 'CI tested on Windows x Node 20/22/24, atomic lock retry, server-guard EOF fix', 'Unix-first terminal orchestration'],
    ],
    whenNotGraphyloop: [
      'You want deeply specialized, Claude-Code-exclusive autonomous Ralph-style loops and never plan to use Codex, Antigravity or Cursor.',
    ],
    whenGraphyloop: [
      'You use Windows or switch across Claude Code, Codex/Skydive, Antigravity and Cursor and want predictable turn budgets (~20 turns) with zero runtime bloat.',
    ],
  },
];

const HOME_FAQS = [
  ['What is GraphyLoop?', 'GraphyLoop is a one-command, zero-dependency agentic workflow kit for AI coding agents. It wires 8 harnesses (Claude Code, OpenAI Codex/Skydive, Google Antigravity, Gemini CLI, OpenCode, Cursor/Windsurf, Oh My Pi and DeepSeek Harness) with Workflow v4, deterministic lifecycle hooks, persistent BM25 memory, a 25-agent squad, 70 Agent Skills and an MCP 2026-07-28 server.'],
  ['What changed in Workflow v4?', 'Workflow v4 adds deterministic cross-harness hooks (npx graphyloop hook for SessionStart recall, PreToolUse destructive/secret/lane-ownership guards and loop-safe Stop proof gates), first-class Google Antigravity (agy) plugin support, native Codex TOML subagents, modern Claude Code agent frontmatter (isolation: worktree, maxTurns, disallowedTools, memory: project), MCP 2026-07-28 bundled skills + resources + prompts, BM25 + stemmed + file-indexed memory with supersedes decay, and a Skydive / live computer-use verification and steering protocol.'],
  ['Does GraphyLoop support Google Antigravity CLI (agy)?', 'Yes. Running npx graphyloop --harness agy installs a native Antigravity plugin into ~/.gemini/config/plugins/graphyloop/ with plugin.json, mcp_config.json, root hooks.json (strict camelCase protojson), rules/AGENTS.md and deduplicated skills.'],
  ['How does GraphyLoop work with OpenAI Codex and Skydive?', 'Running npx graphyloop --harness codex wires [mcp_servers.graphyloop], installs 26 native ~/.codex/agents/*.toml subagents (with read-only / workspace-write sandboxing) and 70 Agent Skills in ~/.agents/skills. Workflow v4 adds two-tier UI verification (Playwright + live Skydive computer-use), steering-safe micro-checkpoints and two-stage confirmation for irreversible UI actions.'],
  ['Can I install GraphyLoop as a Claude Code plugin?', 'Yes. Inside Claude Code run /plugin install chadixearth/graphyloop (or /plugin marketplace add chadixearth/graphyloop then /plugin install graphyloop@graphyloop). The plugin bundles 15 commands, 26 worktree-aware agents, core skills, Auto-Mode-safe hooks/hooks.json and the MCP server. Use the plugin OR npx graphyloop --harness claude, not both.'],
  ['Does the MCP server support MCP-bundled skills (2026-07-28)?', 'Yes. GraphyLoop negotiates MCP up to 2026-07-28 and declares capabilities.extensions["io.modelcontextprotocol/skills"] alongside tools, resources and prompts. Clients connecting via io.github.chadixearth/graphyloop from the MCP Registry automatically discover GraphyLoop core skills, workflow prompts and live state resources.'],
  ['How is GraphyLoop different from Superpowers, GSD or BMAD?', 'Superpowers, GSD and BMAD are primarily prompt/markdown methodologies. GraphyLoop pairs a lean inline-first doctrine (<= 8 files inline, 1 parallel wave with frozen contracts) with a zero-dependency local MCP engine (0.013 ms cached reads, BM25 memory, wave dependencies, masked secret preflight) and deterministic cross-harness hooks across 8 harnesses.'],
  ['Is GraphyLoop free, local-only, and safe to uninstall?', 'Yes. GraphyLoop is MIT licensed with zero runtime dependencies and no API keys required. State and memory stay local in <project>/.graphyloop/. Every config merge creates a timestamped backup, and npx graphyloop uninstall removes only byte-identical GraphyLoop files while preserving your edits and user config keys.'],
];

// ---------------------------------------------------------------------------
// Page builders (HTML + Markdown mirror pairs)
// ---------------------------------------------------------------------------

function buildHomePage(version, dateModified) {
  const sameAs = [
    REPO_URL,
    NPM_URL,
    'https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.chadixearth/graphyloop',
    `${REPO_URL}/blob/main/.claude-plugin/marketplace.json`,
  ];

  const graphLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_BASE}/#website`,
        name: 'GraphyLoop',
        url: `${SITE_BASE}/`,
        description: 'Cross-harness agentic workflow kit, MCP 2026-07-28 server, deterministic hooks and persistent BM25 memory for AI coding agents.',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_BASE}/#software`,
        name: 'GraphyLoop',
        description: 'One-command, zero-dependency agentic workflow kit wiring Claude Code, OpenAI Codex/Skydive, Google Antigravity, Gemini CLI, OpenCode, Cursor, Oh My Pi and DeepSeek Harness with Workflow v4, deterministic hooks, persistent BM25 memory, 70 Agent Skills and an MCP 2026-07-28 server.',
        url: `${SITE_BASE}/`,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Windows, macOS, Linux',
        softwareVersion: version,
        dateModified,
        isAccessibleForFree: true,
        softwareRequirements: 'Node.js >= 20',
        license: 'https://opensource.org/licenses/MIT',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        downloadUrl: NPM_URL,
        codeRepository: REPO_URL,
        sameAs,
        featureList: [
          '8 supported AI coding harnesses including Claude Code, Codex, Antigravity (agy), Gemini CLI, Cursor, OpenCode, Oh My Pi and DeepSeek Harness',
          'Workflow v4 with measured inlineThreshold: 8, context packs, frozen contracts and proof-not-claims gates',
          'Deterministic cross-harness lifecycle hooks (SessionStart, PreToolUse, Stop) safe under Auto Mode',
          'MCP 2026-07-28 server with 15 tools, resources, prompts and io.modelcontextprotocol/skills bundled skills',
          'BM25 + stemmed + file-indexed local persistent memory with supersedes decay',
          'Skydive and live computer-use verification + steering-safe checkpoint protocol',
        ],
        author: {
          '@type': 'Person',
          name: 'Richard Legaspi',
          url: 'https://github.com/chadixearth',
        },
        image: OG_IMAGE,
      },
      {
        '@type': 'SoftwareSourceCode',
        '@id': `${SITE_BASE}/#source`,
        name: 'graphyloop',
        codeRepository: REPO_URL,
        programmingLanguage: 'JavaScript',
        runtimePlatform: 'Node.js >= 20',
        license: 'https://opensource.org/licenses/MIT',
        version,
        targetProduct: { '@id': `${SITE_BASE}/#software` },
      },
    ],
  };

  const howToLd = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'Install GraphyLoop for your AI coding agent',
    description: 'Wire your AI coding harness with GraphyLoop Workflow v4 via npx, the Claude Code plugin, the Antigravity plugin, or the MCP Registry.',
    tool: [{ '@type': 'HowToTool', name: 'Node.js 20 or newer' }],
    step: [
      {
        '@type': 'HowToStep',
        position: 1,
        name: 'Install via npx, native plugin, or MCP Registry',
        text: 'Run npx graphyloop to wire every detected harness (all 8 on a fresh machine). In Claude Code you can instead run /plugin install chadixearth/graphyloop; MCP Registry clients can install io.github.chadixearth/graphyloop.',
        url: `${SITE_BASE}/#quick-start`,
      },
      {
        '@type': 'HowToStep',
        position: 2,
        name: 'Verify wiring with doctor',
        text: 'Run npx graphyloop doctor and confirm the output ends with GRAPH_LOOP_DOCTOR_OK.',
        url: `${SITE_BASE}/#quick-start`,
      },
      {
        '@type': 'HowToStep',
        position: 3,
        name: 'Restart and initialize your project',
        text: 'Restart your harness, open a real repository, and run /chadi-init (or let the Antigravity / Claude Code plugin load automatically).',
        url: `${SITE_BASE}/#quick-start`,
      },
    ],
  };

  const bodyHtml = `<div class="hero">
<h1>The cross-harness workflow, hooks &amp; memory engine for AI coding agents</h1>
<p class="lead">GraphyLoop wires <strong>8 harnesses</strong> — Claude Code, OpenAI Codex &amp; Skydive, Google Antigravity (<code>agy</code>), Gemini CLI, Cursor, OpenCode, Oh My Pi and DeepSeek Harness — with Workflow v4, deterministic lifecycle hooks, BM25 persistent memory, a 25-agent squad, 70 Agent Skills and an MCP <code>2026-07-28</code> server. Zero dependencies.</p>
<div class="cmd" id="quick-start-cmd">
<pre><code id="cmd-text">npx graphyloop</code></pre>
<button class="copy" id="copy-btn" type="button" hidden aria-label="Copy the install command">Copy</button>
</div>
<div class="btns">
<a class="btn" href="${SITE_BASE}/workflow/">Read Workflow v4</a>
<a class="btn" href="${SITE_BASE}/compare/">Compare vs Superpowers / GSD / BMAD</a>
<a class="btn" href="${SITE_BASE}/benchmarks/">Benchmarks</a>
<a class="btn" href="${REPO_URL}">GitHub</a>
</div>
<ul class="facts" aria-label="Key facts">
<li>8 harnesses (incl. Antigravity)</li><li>Deterministic hooks</li><li>MCP 2026-07-28 skills</li><li>BM25 + file memory</li><li>25-agent squad</li><li>70 Agent Skills</li><li>Zero dependencies</li><li>Node ≥ 20 · MIT</li>
</ul>
</div>

<section id="quick-start" aria-labelledby="h-quick">
<h2 id="h-quick">Quick start</h2>
<ol class="steps">
<li><h3>1. npx (all 8 harnesses)</h3><p><code>npx graphyloop</code> wires every detected harness (or all eight on a fresh machine). Target specific ones with <code>--harness claude,codex,agy</code> and verify with <code>npx graphyloop doctor</code>.</p></li>
<li><h3>2. Native plugins</h3><p>Claude Code: <code>/plugin install chadixearth/graphyloop</code> (bundles Auto-Mode-safe <code>hooks.json</code>, 26 worktree-aware agents, core skills &amp; MCP). Antigravity: <code>npx graphyloop --harness agy</code>.</p></li>
<li><h3>3. MCP Registry</h3><p>Install <code>io.github.chadixearth/graphyloop</code> (runs <code>npx -y graphyloop mcp</code>). Serves 15 tools, Resources, Prompts and <code>2026-07-28</code> MCP-bundled skills over stdio.</p></li>
</ol>
</section>

<section id="harnesses" aria-labelledby="h-harness">
<h2 id="h-harness">Supported harnesses (8)</h2>
<ul class="grid">
${HARNESS_PAGES.map((h) => `<li class="card"><h3><a href="${SITE_BASE}/${h.slug}/">${escHtml(h.name)}</a></h3><p class="tag"><code>--harness ${h.flag}</code></p><p>${escHtml(h.verdict)}</p></li>`).join('\n')}
<li class="card"><h3>Oh My Pi</h3><p class="tag"><code>--harness omp</code></p><p>MCP server in <code>~/.omp/agent/mcp.json</code>, 26 squad agents (inheriting your model) and bundled skills; keeps any existing <code>AGENTS.md</code>.</p></li>
<li class="card"><h3>DeepSeek Harness</h3><p class="tag"><code>--harness dsh</code></p><p>Home patch layer <code>cordis.patch.yml</code>, 26 role prompts, <code>graphyloop-squad</code> skill and dynamic workspace root resolution.</p></li>
</ul>
</section>

<section id="why" aria-labelledby="h-why">
<h2 id="h-why">Why GraphyLoop Workflow v4</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Capability</th><th scope="col">Harness alone / static rules</th><th scope="col">+ GraphyLoop v4</th></tr></thead>
<tbody>
<tr><th scope="row">Guardrails</th><td>Prompt-only suggestions the model can skip</td><td>Deterministic <code>graphyloop hook</code> (SessionStart recall, PreToolUse destructive/secret/lane guard, Stop proof gate)</td></tr>
<tr><th scope="row">Memory</th><td>Locked inside one vendor harness</td><td>Portable local BM25 + stemmed + file-indexed memory with <code>supersedes</code> decay across all 8 harnesses</td></tr>
<tr><th scope="row">Orchestration</th><td>Ad-hoc subagent fan-out (slow)</td><td>Measured inline-first (≤ 8 files), context pack + frozen contract, 1 parallel wave with file ownership</td></tr>
<tr><th scope="row">MCP Surface</th><td>Tools only</td><td>MCP <code>2026-07-28</code>: 15 tools + Resources + Prompts + <code>io.modelcontextprotocol/skills</code></td></tr>
<tr><th scope="row">Computer Use / Skydive</th><td>Unbounded UI loops</td><td>Two-tier UI proof (Playwright + live Skydive/browser), micro-checkpoints for voice steering, two-stage UI confirmation</td></tr>
<tr><th scope="row">Performance</th><td>Per-call CLI spawn or full JSON re-parse</td><td><strong>0.013 ms</strong> cached state reads, <strong>26,062 calls/sec</strong>, <strong>8 ms</strong> Windows server-guard EOF (<a href="${SITE_BASE}/benchmarks/">reproducible benchmarks</a>)</td></tr>
</tbody>
</table>
</div>
</section>

<section id="compare" aria-labelledby="h-compare">
<h2 id="h-compare">Compare GraphyLoop with other 2026 workflows</h2>
<ul class="grid">
${COMPARISONS.map((c) => `<li class="card"><h3><a href="${SITE_BASE}/compare/${c.slug}/">GraphyLoop vs ${escHtml(c.competitor)}</a></h3><p>${escHtml(c.verdict)}</p></li>`).join('\n')}
<li class="card"><h3><a href="${SITE_BASE}/compare/">Full 2026 Workflow Matrix</a></h3><p>Side-by-side table of GraphyLoop, Superpowers, GSD, BMAD, Spec Kit and Oh-My-ClaudeCode.</p></li>
</ul>
</section>

${renderFaqSection(HOME_FAQS)}`;

  const html = renderLayout({
    title: 'GraphyLoop — Cross-Harness Workflow, Hooks & Memory Engine for AI Coding Agents',
    description: 'One npx command wires Claude Code, OpenAI Codex/Skydive, Google Antigravity (agy), Gemini CLI, Cursor, OpenCode, Oh My Pi and DeepSeek Harness with Workflow v4, deterministic hooks, BM25 memory, 70 Agent Skills and MCP 2026-07-28. Zero deps, MIT.',
    relUrl: '/',
    version,
    dateModified,
    jsonLdBlocks: [graphLd, faqSchema(HOME_FAQS), howToLd],
    bodyHtml,
    includeCopyScript: true,
  });

  const md = `# GraphyLoop (${version})

> GraphyLoop is a one-command, zero-dependency agentic workflow kit for AI coding agents: it wires 8 harnesses (Claude Code, OpenAI Codex & Skydive, Google Antigravity, Gemini CLI, Cursor/Windsurf, OpenCode, Oh My Pi and DeepSeek Harness) with Workflow v4, deterministic lifecycle hooks, persistent BM25 memory, a 25-agent squad, 70 Agent Skills and an MCP 2026-07-28 server.

- **Install all detected harnesses:** \`npx graphyloop\`
- **Claude Code plugin:** \`/plugin install chadixearth/graphyloop\`
- **Google Antigravity plugin:** \`npx graphyloop --harness agy\`
- **MCP Registry:** \`io.github.chadixearth/graphyloop\` (\`npx -y graphyloop mcp\`)
- **Verify:** \`npx graphyloop doctor\` (ends with \`GRAPH_LOOP_DOCTOR_OK\`)

## Key capabilities (Workflow v4)
- **8 harnesses:** OpenCode, Claude Code, OpenAI Codex (CLI/Desktop/Skydive), Cursor/Windsurf, DeepSeek Harness (\`dsh\`), Oh My Pi (\`omp\`), Gemini CLI, Google Antigravity (\`agy\`).
- **Deterministic hooks (\`npx graphyloop hook <event>\`):** \`SessionStart\` recall injection, \`PreToolUse\` destructive/secret/lane-ownership guard, loop-safe \`Stop\` proof gate. Never auto-approves under Auto Mode.
- **MCP 2026-07-28 server:** 15 tools, Resources (\`graphyloop://state\`, \`graphyloop://memory/recent\`, \`graphyloop://workflow\`), 15 Prompts, and \`io.modelcontextprotocol/skills\` bundled skills.
- **Persistent BM25 memory:** Zero-dependency BM25 + stemming + file-path boost + \`supersedes\` decay in \`<project>/.graphyloop/state.json\`.
- **Measured performance:** 0.013 ms cached state reads, 26,062 calls/sec over stdio, 19,498 ms -> 8 ms Windows EOF hang fix, 0 lost writes in 60x32 parallel Windows writers.

## FAQ
${HOME_FAQS.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}
`;

  return { html, md };
}

function buildHarnessPage(h, version, dateModified) {
  const relUrl = `/${h.slug}/`;
  const url = `${SITE_BASE}${relUrl}`;
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: h.name, href: url },
  ];

  const bodyHtml = `<div class="hero">
<h1>GraphyLoop for ${escHtml(h.name)}</h1>
<blockquote>${escHtml(h.verdict)}</blockquote>
<pre><code>${escHtml(h.installCmd)}</code></pre>
<p class="lead">Alternative / check: <code>${escHtml(h.altInstallCmd)}</code> · Verify: <code>${escHtml(h.verifyCmd)}</code></p>
</div>

<section aria-labelledby="h-files">
<h2 id="h-files">What GraphyLoop installs for ${escHtml(h.name)}</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Component</th><th scope="col">Location / behavior</th></tr></thead>
<tbody>
${h.whatItWrites.map(([k, v]) => `<tr><th scope="row">${escHtml(k)}</th><td><code>${escHtml(v)}</code></td></tr>`).join('\n')}
</tbody>
</table>
</div>
<p>Every config merge creates a timestamped backup first, preserves your existing user keys, and is safely reversible with <code>npx graphyloop uninstall --harness ${h.flag}</code>.</p>
</section>

${renderFaqSection(h.faqs)}`;

  const html = renderLayout({
    title: h.title,
    description: h.description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title: h.title, description: h.description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
      faqSchema(h.faqs),
    ],
    bodyHtml,
  });

  const md = `# ${h.title}

> ${h.verdict}

## Install

\`\`\`bash
${h.installCmd}
# Verify
${h.verifyCmd}
\`\`\`

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
${h.whatItWrites.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

## FAQ
${h.faqs.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}
`;

  return { html, md };
}

function buildComparisonHub(version, dateModified) {
  const relUrl = '/compare/';
  const url = `${SITE_BASE}${relUrl}`;
  const title = 'AI Coding Agent Workflows Compared (2026): GraphyLoop vs Superpowers, GSD, BMAD, Spec Kit & Oh-My-ClaudeCode';
  const description = 'Objective 2026 matrix comparing GraphyLoop, Superpowers, GSD (Get Shit Done), BMAD Method, GitHub Spec Kit and Oh-My-ClaudeCode across harnesses, hooks, memory, MCP and runtime deps.';
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: 'Compare', href: url },
  ];

  const matrixRows = [
    ['GraphyLoop v4', '8 (Claude, Codex, Agy, Gemini, Cursor, OpenCode, OMP, DSH)', 'Yes (cross-harness CLI)', 'BM25 + file-indexed MCP', 'MCP 2026-07-28 + skills', 'Zero (Node >= 20)', 'MIT'],
    ['Superpowers', 'Claude, Codex, Cursor, OpenCode', 'Prompt discipline', 'Harness native', 'SKILL.md collection', 'Zero (Markdown)', 'MIT'],
    ['GSD (Get Shit Done)', 'Claude, Codex, OpenCode, Gemini', 'Command/phase gates', 'Phase markdown files', 'Markdown commands', 'Node installer', 'MIT'],
    ['BMAD Method', 'Multi-IDE via personas', 'Agile checklist gates', 'PRD/story artifacts', 'Agent persona prompts', 'Node CLI', 'MIT'],
    ['GitHub Spec Kit', 'Any agent reading repo specs', 'Linear SDD phases', 'Spec/constitution docs', 'Slash command templates', 'Python/UV CLI', 'MIT'],
    ['Oh-My-ClaudeCode', 'Claude Code only', 'Claude Code hooks/loops', 'Claude session/state', 'Claude plugin', 'Node/runtime deps', 'MIT'],
  ];

  const bodyHtml = `<div class="hero">
<h1>2026 AI Coding Agent Workflows Compared</h1>
<blockquote>GraphyLoop is built for engineers who want one deterministic, zero-dependency execution engine — hooks, BM25 memory, wave planning and MCP 2026-07-28 skills — shared across Claude Code, Codex/Skydive, Google Antigravity, Cursor and OpenCode.</blockquote>
</div>

<section aria-labelledby="h-matrix">
<h2 id="h-matrix">Feature matrix</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Workflow</th><th scope="col">Harnesses</th><th scope="col">Deterministic hooks</th><th scope="col">Memory</th><th scope="col">Distribution</th><th scope="col">Runtime deps</th><th scope="col">License</th></tr></thead>
<tbody>
${matrixRows.map((r) => `<tr><th scope="row">${escHtml(r[0])}</th>${r.slice(1).map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table>
</div>
</section>

<section aria-labelledby="h-deep">
<h2 id="h-deep">Detailed head-to-head comparisons</h2>
<ul class="grid">
${COMPARISONS.map((c) => `<li class="card"><h3><a href="${SITE_BASE}/compare/${c.slug}/">GraphyLoop vs ${escHtml(c.competitor)}</a></h3><p>${escHtml(c.verdict)}</p></li>`).join('\n')}
</ul>
</section>`;

  const html = renderLayout({
    title,
    description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title, description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
    ],
    bodyHtml,
  });

  const md = `# ${title}

> GraphyLoop is built for engineers who want one deterministic, zero-dependency execution engine — hooks, BM25 memory, wave planning and MCP 2026-07-28 skills — shared across Claude Code, Codex/Skydive, Google Antigravity, Cursor and OpenCode.

## Feature matrix

| Workflow | Harnesses | Deterministic hooks | Memory | Distribution | Runtime deps | License |
|---|---|---|---|---|---|---|
${matrixRows.map((r) => `| ${r.join(' | ')} |`).join('\n')}

## Head-to-head pages
${COMPARISONS.map((c) => `- [GraphyLoop vs ${c.competitor}](${SITE_BASE}/compare/${c.slug}/index.md): ${c.verdict}`).join('\n')}
`;

  return { html, md };
}

function buildComparisonPage(c, version, dateModified) {
  const relUrl = `/compare/${c.slug}/`;
  const url = `${SITE_BASE}${relUrl}`;
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: 'Compare', href: `${SITE_BASE}/compare/` },
    { label: `vs ${c.competitor}`, href: url },
  ];
  const faqs = [
    [`Should I pick GraphyLoop or ${c.competitor}?`, c.verdict],
    [`Can I use GraphyLoop alongside ${c.competitor}?`, 'Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.'],
  ];

  const bodyHtml = `<div class="hero">
<h1>GraphyLoop vs ${escHtml(c.competitor)} (2026)</h1>
<blockquote>${escHtml(c.verdict)}</blockquote>
</div>

<section aria-labelledby="h-table">
<h2 id="h-table">Side-by-side comparison</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Dimension</th><th scope="col">GraphyLoop (${version})</th><th scope="col">${escHtml(c.competitor)}</th></tr></thead>
<tbody>
${c.rows.map(([k, gl, comp]) => `<tr><th scope="row">${escHtml(k)}</th><td>${escHtml(gl)}</td><td>${escHtml(comp)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
</section>

<section aria-labelledby="h-fit">
<h2 id="h-fit">Honest fit guide</h2>
<div class="grid">
<div class="card">
<h3>When GraphyLoop is the better fit</h3>
<ul>${c.whenGraphyloop.map((x) => `<li>${escHtml(x)}</li>`).join('')}</ul>
</div>
<div class="card">
<h3>When NOT to use GraphyLoop</h3>
<ul>${c.whenNotGraphyloop.map((x) => `<li>${escHtml(x)}</li>`).join('')}</ul>
</div>
</div>
</section>

${renderFaqSection(faqs)}`;

  const html = renderLayout({
    title: c.title,
    description: c.description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title: c.title, description: c.description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
      faqSchema(faqs),
    ],
    bodyHtml,
  });

  const md = `# ${c.title}

> ${c.verdict}

## Side-by-side comparison

| Dimension | GraphyLoop (${version}) | ${c.competitor} |
|---|---|---|
${c.rows.map(([k, gl, comp]) => `| ${k} | ${gl} | ${comp} |`).join('\n')}

## When GraphyLoop is the better fit
${c.whenGraphyloop.map((x) => `- ${x}`).join('\n')}

## When NOT to use GraphyLoop
${c.whenNotGraphyloop.map((x) => `- ${x}`).join('\n')}

## FAQ
${faqs.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}
`;

  return { html, md };
}

function buildWorkflowPage(version, dateModified) {
  const relUrl = '/workflow/';
  const url = `${SITE_BASE}${relUrl}`;
  const title = 'GraphyLoop Workflow v4 — Inline-First, Hook-Enforced, Skydive-Ready Doctrine';
  const description = 'Complete guide to GraphyLoop Workflow v4: why inline <= 8 files beats naive multi-agent fan-out, context packs, frozen contracts, deterministic hooks and Skydive computer-use safety.';
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: 'Workflow v4', href: url },
  ];

  const rules = [
    ['1. Recall first, record last', 'BM25 + stemmed + file-indexed memory_search before planning; one dense memory_store line with commit/PR and supersedes metadata after.'],
    ['2. Goal + proof up front', 'State end state, measurable check and non-negotiable invariant before touching code. Never weaken a test to make it pass.'],
    ['3. Inline first (<= 8 files)', 'Measured across real sessions: ~12 minutes of driver wait per subagent dispatch vs ~7 seconds per inline edit. Do up to 8 known files inline.'],
    ['4. Fan out only for real parallelism', 'Only for 2+ independent slices of ~5+ minutes each: 1-3 lanes (max 4), strictly disjoint files, one parallel call; driver keeps the most coupled slice.'],
    ['5. Context pack before dispatch', 'Write ctx-<slug>.md (path:line, current code excerpt, pattern file) in one batched read pass so lanes start editing instead of rediscovering.'],
    ['6. Freeze the contract', 'Write contract-<slug>.md (schema, API envelopes, error codes, props, test scenarios) as the sole cross-lane dependency.'],
    ['7. Turn economy', 'Batch reads, first edit by turn 5, finish in ~20 turns (40+ means mis-sized). Builder lanes skip project-wide test/build; driver runs centrally.'],
    ['8. Isolate what collides', 'Lanes running servers, databases or browsers get their own git worktree (isolation: worktree / Workspace: branch), port and DB name.'],
    ['9. No polling; schedule & detach', 'Use blocking commands or native schedulers/remote control (Claude /loop, Codex /rc & Automations, Antigravity schedule / agy server).'],
    ['10. Proof, not claims', 'Failing-before/passing-after tests, Playwright/axe or live Skydive/browser visual screenshot, same-machine perf numbers, live deploy URL.'],
    ['11. Review by blast radius', 'Dedicated reviewer/security lanes for migrations, auth/RBAC, payments, uploads, secrets, tenant boundaries, public API contracts and irreversible UI actions.'],
    ['12. Evidence-first report', 'End every task with Changed, Files, Verified (verbatim output), Skills and Blocked. Never claim an unrun check.'],
  ];

  const bodyHtml = `<div class="hero">
<h1>GraphyLoop Workflow v4</h1>
<blockquote>Most AI coding workflows slow engineers down by spawning multi-agent swarms on 3-file edits and relying on prompt obedience for safety. Workflow v4 keeps up to 8 files inline, enforces safety and lane ownership via deterministic hooks, and adds Skydive / computer-use verification rules.</blockquote>
</div>

<section aria-labelledby="h-rules">
<h2 id="h-rules">The 12 rules (in order)</h2>
<ol class="steps">
${rules.map(([h, p]) => `<li><h3>${escHtml(h)}</h3><p>${escHtml(p)}</p></li>`).join('\n')}
</ol>
</section>

<section aria-labelledby="h-hooks">
<h2 id="h-hooks">Deterministic hooks &amp; Skydive steering safety</h2>
<div class="grid">
<div class="card">
<h3><code>npx graphyloop hook</code></h3>
<p>One zero-dependency hook dispatcher wired into Claude Code (<code>hooks.json</code>), Antigravity (<code>hooks.json</code>), Gemini CLI and Codex. Auto-injects active waves and recent decisions on <code>SessionStart</code>, blocks destructive shell ops / secret exfiltration / cross-lane edits on <code>PreToolUse</code>, and guards incomplete waves on <code>Stop</code>.</p>
</div>
<div class="card">
<h3>Skydive &amp; live computer use</h3>
<p>Two-tier UI proof pairs deterministic Playwright/axe CI checks with live Skydive / Claude Computer Use / Antigravity browser passes. Clean git micro-checkpoints protect against mid-flight voice steering interruptions and <code>/rewind</code>; irreversible UI clicks always require confirmation.</p>
</div>
</div>
</section>`;

  const html = renderLayout({
    title,
    description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title, description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
    ],
    bodyHtml,
  });

  const md = `# ${title}

> Workflow v4 keeps up to 8 known files inline, enforces safety and lane ownership via deterministic hooks, and adds Skydive / live computer-use verification and steering rules.

## The 12 rules
${rules.map(([h, p]) => `- **${h}:** ${p}`).join('\n')}

## Deterministic hooks & Skydive steering safety
- \`npx graphyloop hook <session-start|pre-tool-use|post-tool-use|stop> [--harness claude|agy|gemini|codex]\` translates prose rules into deterministic guards without auto-approving under Auto Mode.
- Two-tier UI verification separates deterministic Playwright/axe checks from live computer-use / Skydive visual verification, with micro-checkpoints for mid-flight steering interruptions.
`;

  return { html, md };
}

function buildBenchmarksPage(version, dateModified) {
  const relUrl = '/benchmarks/';
  const url = `${SITE_BASE}${relUrl}`;
  const title = 'GraphyLoop Benchmarks — Measured MCP Latency, Windows Reliability & Dispatch Data';
  const description = 'Reproducible engineering benchmarks for GraphyLoop: 0.013 ms state reads, 26,062 MCP calls/sec, 19,498 ms to 8 ms Windows EOF fix, 0 lost writes in 60x32 parallel writers, and 12 min dispatch vs 7 s inline edit.';
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: 'Benchmarks', href: url },
  ];

  const mcpRows = [
    ['swarm_state / agent_list (800 memories)', '2.9 ms', '0.013 ms', 'Stat-signature state cache (mtime + size + inode + ctime)'],
    ['memory_search (800 memories)', '6.8 ms', '0.97 ms', 'WeakMap per-entry search index'],
    ['memory_store (atomic write)', '7.5 ms', '3.0 ms', 'Compact JSON (~46% smaller) + atomic tmp rename'],
    ['plan_feature', '7.7 ms', '2.8 ms', 'Cached stack detection'],
    ['Stdio ping end-to-end', '—', '0.12 ms', 'Pre-serialized JSON-RPC templates'],
    ['Stdio throughput (swarm_state)', '311 calls/sec', '26,062 calls/sec', 'In-process engine + resumable newline splitter'],
  ];

  const reliabilityRows = [
    ['Windows dev-server EOF hang (server-guard)', '19,498 ms (or infinite)', '8 ms', 'ShellExecuteEx launcher with bInheritHandles=FALSE'],
    ['Windows parallel writers (60 runs x 32 writers)', '2 lost writes in 40 runs', '0 lost writes in 60 runs', 'EPERM lock-recreate retry + 8x fewer stale-lock handles'],
    ['Multi-agent dispatch vs inline edit', '~12 min driver wait / lane', '~7 sec / inline edit', 'Basis for Workflow v3/v4 inlineThreshold: 8'],
  ];

  const bodyHtml = `<div class="hero">
<h1>GraphyLoop Reproducible Benchmarks</h1>
<blockquote>Every performance claim in GraphyLoop is measured and reproducible on your own machine via <code>npm run bench</code> (with <code>--save</code> / <code>--compare</code>) and the cross-platform test suite (Windows, macOS, Linux x Node 20/22/24).</blockquote>
</div>

<section aria-labelledby="h-mcp">
<h2 id="h-mcp">MCP server &amp; engine latency (Node 24 / Windows, 800 memories)</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Operation</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Mechanism</th></tr></thead>
<tbody>
${mcpRows.map((r) => `<tr><th scope="row">${escHtml(r[0])}</th><td>${escHtml(r[1])}</td><td><strong>${escHtml(r[2])}</strong></td><td>${escHtml(r[3])}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
</section>

<section aria-labelledby="h-rel">
<h2 id="h-rel">Reliability &amp; workflow measurements</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Scenario</th><th scope="col">Baseline</th><th scope="col">GraphyLoop</th><th scope="col">Notes</th></tr></thead>
<tbody>
${reliabilityRows.map((r) => `<tr><th scope="row">${escHtml(r[0])}</th><td>${escHtml(r[1])}</td><td><strong>${escHtml(r[2])}</strong></td><td>${escHtml(r[3])}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
<pre><code>git clone ${REPO_URL}.git
cd graphyloop
npm run bench
npm test</code></pre>
</section>`;

  const html = renderLayout({
    title,
    description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title, description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
    ],
    bodyHtml,
  });

  const md = `# ${title}

> Every performance claim in GraphyLoop is reproducible locally via \`npm run bench\` and \`npm test\` across Windows, macOS and Linux (Node 20/22/24).

## MCP server & engine latency (Node 24 / Windows, 800 memories)

| Operation | Before | After | Mechanism |
|---|---|---|---|
${mcpRows.map((r) => `| ${r.join(' | ')} |`).join('\n')}

## Reliability & workflow measurements

| Scenario | Baseline | GraphyLoop | Notes |
|---|---|---|---|
${reliabilityRows.map((r) => `| ${r.join(' | ')} |`).join('\n')}
`;

  return { html, md };
}

function buildMcpPage(version, dateModified) {
  const relUrl = '/mcp-server/';
  const url = `${SITE_BASE}${relUrl}`;
  const title = 'GraphyLoop MCP Server (2026-07-28) — 15 Tools, Resources, Prompts & Bundled Skills';
  const description = 'Technical reference for the zero-dependency GraphyLoop MCP server (io.github.chadixearth/graphyloop): 15 workflow/memory/secrets tools, MCP Resources, Prompts and 2026-07-28 io.modelcontextprotocol/skills.';
  const crumbs = [
    { label: 'Home', href: `${SITE_BASE}/` },
    { label: 'MCP Server', href: url },
  ];

  const surfaces = [
    ['Protocol versions', '2024-11-05, 2025-03-26, 2025-06-18, 2025-11-25, 2026-07-28'],
    ['MCP Registry ID', 'io.github.chadixearth/graphyloop (npx -y graphyloop mcp over stdio)'],
    ['Tools (15)', 'agent_spawn, agent_list, plan_feature, task_distribute, task_record, swarm_state, memory_store, memory_search, memory_forget, secrets_status, secrets_set, env_sync, preflight, skills_status, shutdown'],
    ['Resources', 'graphyloop://state, graphyloop://memory/recent, graphyloop://workflow, graphyloop://skills/<name>/SKILL.md'],
    ['Prompts (15)', 'chadi-init, chadi-plan, chadi-waves, chadi-fast, chadi-review, chadi-audit, chadi-db, chadi-deploy, chadi-recall, chadi-research, chadi-discuss, chadi-confusing, chadi-go, chadi-release, chadi-skills'],
    ['MCP-Bundled Skills (12)', 'io.modelcontextprotocol/skills extension (skills/list, skills/get) serving all 12 GraphyLoop-authored core skills dynamically'],
  ];

  const bodyHtml = `<div class="hero">
<h1>GraphyLoop MCP Server (<code>2026-07-28</code>)</h1>
<blockquote>One zero-dependency stdio MCP server registered as <code>io.github.chadixearth/graphyloop</code> exposing 15 tools, live state/memory Resources, 15 workflow Prompts, and dynamic <code>io.modelcontextprotocol/skills</code> bundled skills.</blockquote>
<pre><code>npx -y graphyloop mcp</code></pre>
</div>

<section aria-labelledby="h-surface">
<h2 id="h-surface">Protocol surface</h2>
<div class="tablewrap">
<table>
<thead><tr><th scope="col">Surface</th><th scope="col">Details</th></tr></thead>
<tbody>
${surfaces.map(([k, v]) => `<tr><th scope="row">${escHtml(k)}</th><td>${escHtml(v)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>
</section>`;

  const html = renderLayout({
    title,
    description,
    relUrl,
    version,
    dateModified,
    breadcrumbs: crumbs,
    jsonLdBlocks: [
      techArticleSchema({ title, description, url, dateModified, version }),
      breadcrumbSchema(crumbs),
    ],
    bodyHtml,
  });

  const md = `# ${title}

> One zero-dependency stdio MCP server registered as \`io.github.chadixearth/graphyloop\` exposing 15 tools, live state/memory Resources, 15 workflow Prompts, and dynamic \`io.modelcontextprotocol/skills\` bundled skills.

## Protocol surface

| Surface | Details |
|---|---|
${surfaces.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}
`;

  return { html, md };
}

function buildLlmsTxt(version) {
  return `# GraphyLoop

> GraphyLoop is a one-command, zero-dependency agentic workflow kit for AI coding agents: it wires 8 harnesses (Claude Code, OpenAI Codex & Skydive, Google Antigravity, Gemini CLI, Cursor/Windsurf, OpenCode, Oh My Pi and DeepSeek Harness) with Workflow v4, deterministic lifecycle hooks, persistent BM25 memory, a 25-agent squad, 70 Agent Skills and an MCP 2026-07-28 server.

Facts: version ${version} · 8 harnesses (incl. Google Antigravity agy) · deterministic hooks · Claude Code, Codex, Antigravity & Gemini integrations · MCP Registry \`io.github.chadixearth/graphyloop\` (2026-07-28 bundled skills, resources, prompts) · 25-agent squad · 15 slash commands · 15 MCP tools · 70 bundled Agent Skills · zero runtime dependencies · Node.js >= 20 · MIT.

## Full Single-Fetch Bundle

- [llms-full.txt](${SITE_BASE}/llms-full.txt): Complete concatenated Markdown documentation, Workflow v4 doctrine, harness guides, MCP 2026-07-28 spec, benchmarks and workflow comparisons in one file

## Start here

- [Landing page (Markdown mirror)](${SITE_BASE}/index.md): overview, quick start, 8 harnesses, FAQ
- [Workflow v4](${SITE_BASE}/workflow/index.md): 12 rules, inlineThreshold: 8, deterministic hooks, Skydive & live computer-use steering safety
- [Benchmarks](${SITE_BASE}/benchmarks/index.md): reproducible MCP latency (0.013 ms cached reads, 26,062 calls/sec), Windows server-guard EOF fix (19,498 ms -> 8 ms), 0 lost parallel writes
- [MCP Server (2026-07-28)](${SITE_BASE}/mcp-server/index.md): 15 tools, Resources, Prompts, io.modelcontextprotocol/skills bundled skills
- [README](https://raw.githubusercontent.com/chadixearth/graphyloop/main/README.md): full repository documentation
- [Setup prompt](https://raw.githubusercontent.com/chadixearth/graphyloop/main/docs/SETUP-PROMPT.md): copy-paste prompt for any AI assistant

## Per-Harness Guides

${HARNESS_PAGES.map((h) => `- [${h.name}](${SITE_BASE}/${h.slug}/index.md): ${h.verdict}`).join('\n')}
- [All 8 harnesses reference](https://raw.githubusercontent.com/chadixearth/graphyloop/main/docs/harnesses.md): complete per-harness path and verification table

## Comparisons (2026 AI Coding Agent Workflows)

- [2026 Workflow Comparison Matrix](${SITE_BASE}/compare/index.md): side-by-side matrix of GraphyLoop, Superpowers, GSD, BMAD, Spec Kit and Oh-My-ClaudeCode
${COMPARISONS.map((c) => `- [GraphyLoop vs ${c.competitor}](${SITE_BASE}/compare/${c.slug}/index.md): ${c.verdict}`).join('\n')}

## Source & Manifests

- [GitHub repository](${REPO_URL}): source, tests and issues
- [npm package](${NPM_URL}): \`npx graphyloop\`
- [Workflow v4 canonical rules](https://raw.githubusercontent.com/chadixearth/graphyloop/main/workflow/AGENTS.md): \`workflow/AGENTS.md\`
- [MCP server](${REPO_URL}/blob/main/lib/mcp.mjs): \`lib/mcp.mjs\`
- [Cross-harness hooks](${REPO_URL}/blob/main/lib/hooks.mjs): \`lib/hooks.mjs\`
- [Claude Code marketplace manifest](https://raw.githubusercontent.com/chadixearth/graphyloop/main/.claude-plugin/marketplace.json)
- [MCP Registry server manifest](https://raw.githubusercontent.com/chadixearth/graphyloop/main/server.json)

## Optional

- [Reference & changelog](https://raw.githubusercontent.com/chadixearth/graphyloop/main/docs/reference.md)
- [Citation file](https://raw.githubusercontent.com/chadixearth/graphyloop/main/CITATION.cff)
- [License (MIT)](https://raw.githubusercontent.com/chadixearth/graphyloop/main/LICENSE)
`;
}

function buildRobotsTxt() {
  return `# GraphyLoop crawler policy — explicitly welcomes search and AI answer engines
User-agent: *
Allow: /

User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: GPTBot
Allow: /

User-agent: Claude-SearchBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Applebot-Extended
Allow: /

Sitemap: ${SITE_BASE}/sitemap.xml
# Machine-readable LLM entry points:
# ${SITE_BASE}/llms.txt
# ${SITE_BASE}/llms-full.txt
`;
}

function buildSitemap(relUrls, dateModified) {
  const entries = [];
  for (const rel of relUrls) {
    const htmlUrl = rel === '/' ? `${SITE_BASE}/` : `${SITE_BASE}${rel}`;
    const mdUrl = rel === '/' ? `${SITE_BASE}/index.md` : `${SITE_BASE}${rel}index.md`;
    const priority = rel === '/' ? '1.0' : rel.startsWith('/compare/') || rel === '/workflow/' || rel === '/benchmarks/' ? '0.9' : '0.8';
    entries.push(`  <url>\n    <loc>${htmlUrl}</loc>\n    <lastmod>${dateModified}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priority}</priority>\n  </url>`);
    entries.push(`  <url>\n    <loc>${mdUrl}</loc>\n    <lastmod>${dateModified}</lastmod>\n    <priority>0.6</priority>\n  </url>`);
  }
  entries.push(`  <url>\n    <loc>${SITE_BASE}/llms.txt</loc>\n    <lastmod>${dateModified}</lastmod>\n    <priority>0.7</priority>\n  </url>`);
  entries.push(`  <url>\n    <loc>${SITE_BASE}/llms-full.txt</loc>\n    <lastmod>${dateModified}</lastmod>\n    <priority>0.7</priority>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

// ---------------------------------------------------------------------------
// Public generator API
// ---------------------------------------------------------------------------

export function computeExpectedDocs(repoRoot = REPO_ROOT) {
  const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const version = pkg.version;
  const dateModified = extractReleaseDate(repoRoot);
  const expected = new Map();
  const relUrls = [];
  const fullMdSections = [];

  const addPage = (relUrl, { html, md }) => {
    relUrls.push(relUrl);
    const dir = relUrl === '/' ? 'docs' : `docs${relUrl.replace(/\/$/, '')}`;
    expected.set(`${dir}/index.html`, normalizeLf(html));
    expected.set(`${dir}/index.md`, normalizeLf(md));
    fullMdSections.push(md.trim());
  };

  addPage('/', buildHomePage(version, dateModified));
  addPage('/workflow/', buildWorkflowPage(version, dateModified));
  addPage('/benchmarks/', buildBenchmarksPage(version, dateModified));
  addPage('/mcp-server/', buildMcpPage(version, dateModified));
  for (const h of HARNESS_PAGES) {
    addPage(`/${h.slug}/`, buildHarnessPage(h, version, dateModified));
  }
  addPage('/compare/', buildComparisonHub(version, dateModified));
  for (const c of COMPARISONS) {
    addPage(`/compare/${c.slug}/`, buildComparisonPage(c, version, dateModified));
  }

  const llmsTxt = normalizeLf(buildLlmsTxt(version));
  expected.set('llms.txt', llmsTxt);
  expected.set('docs/llms.txt', llmsTxt);

  const workflowCanonical = existsSync(path.join(repoRoot, 'workflow', 'AGENTS.md'))
    ? readFileSync(path.join(repoRoot, 'workflow', 'AGENTS.md'), 'utf8').trim()
    : '';
  const llmsFull = normalizeLf([
    `# GraphyLoop ${version} — Complete Documentation Bundle (llms-full.txt)`,
    '',
    `> Single-fetch Markdown bundle for AI coding agents, LLMs and answer engines. Generated from GraphyLoop ${version} (${dateModified}).`,
    '',
    ...fullMdSections.flatMap((sec) => ['---', '', sec, '']),
    ...(workflowCanonical ? ['---', '', '## Canonical Workflow v4 Rules (workflow/AGENTS.md)', '', workflowCanonical, ''] : []),
  ].join('\n'));
  expected.set('llms-full.txt', llmsFull);
  expected.set('docs/llms-full.txt', llmsFull);

  expected.set('docs/sitemap.xml', normalizeLf(buildSitemap(relUrls, dateModified)));
  expected.set('docs/robots.txt', normalizeLf(buildRobotsTxt()));

  return expected;
}

export function buildDocs({ repoRoot = REPO_ROOT, check = false } = {}) {
  const expected = computeExpectedDocs(repoRoot);
  const stale = [];
  const written = [];

  for (const [relPath, want] of [...expected.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const abs = path.join(repoRoot, relPath);
    let current = null;
    if (existsSync(abs)) {
      current = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    }
    if (current !== want) {
      stale.push(relPath);
      if (!check) {
        mkdirSync(path.dirname(abs), { recursive: true });
        writeFileSync(abs, want, 'utf8');
        written.push(relPath);
      }
    }
  }

  // Ensure self-hosted social-preview.png is mirrored under docs/assets/.
  const srcImg = path.join(repoRoot, 'assets', 'social-preview.png');
  const destImg = path.join(repoRoot, 'docs', 'assets', 'social-preview.png');
  if (existsSync(srcImg)) {
    const sameImg = existsSync(destImg) && readFileSync(srcImg).equals(readFileSync(destImg));
    if (!sameImg) {
      stale.push('docs/assets/social-preview.png');
      if (!check) {
        mkdirSync(path.dirname(destImg), { recursive: true });
        copyFileSync(srcImg, destImg);
        written.push('docs/assets/social-preview.png');
      }
    }
  }

  return { ok: stale.length === 0, stale, written, total: expected.size + (existsSync(srcImg) ? 1 : 0) };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const rootIdx = argv.indexOf('--root');
  const repoRoot = rootIdx >= 0 && argv[rootIdx + 1] ? path.resolve(argv[rootIdx + 1]) : REPO_ROOT;
  const res = buildDocs({ repoRoot, check });
  if (check) {
    if (!res.ok) {
      console.error(`DOCS_STALE (${res.stale.length} file(s) out of sync):`);
      for (const f of res.stale) console.error(`  - ${f}`);
      console.error('Run `node scripts/build-docs.mjs` to regenerate.');
      process.exit(1);
    }
    console.log(`DOCS_OK (${res.total} files verified)`);
    process.exit(0);
  }
  console.log(`DOCS_BUILT (${res.total} files; ${res.written.length} updated)`);
}

# GraphyLoop — Claude Code Plugin

GraphyLoop ships as a native Claude Code plugin providing:

- **15 `/graphyloop:chadi-*` commands** (`chadi-fast`, `chadi-waves`, `chadi-plan`, `chadi-recall`, `chadi-db`, `chadi-deploy`, `chadi-review`, `chadi-audit`, `chadi-init`, `chadi-go`, `chadi-discuss`, `chadi-research`, `chadi-confusing`, `chadi-skills`, `chadi-release`)
- **26 worktree-aware agent definitions** (`agent-chadi` driver + 25 specialist lanes with `tools`, `disallowedTools`, `maxTurns`, `memory: project`, `isolation: worktree`)
- **Deterministic hooks** (`hooks/hooks.json`: `SessionStart`, `PreToolUse`, `Stop` — Auto-Mode safe)
- **3 core skills** (`graphyloop-workflow`, `graphyloop-waves`, `swarm-memory`)
- **MCP 2026-07-28 server** (`graphyloop` via `npx -y graphyloop@0.7.1 mcp` — 15 tools, Resources, Prompts, MCP-bundled skills)

## Install

Direct Git install inside a Claude Code session:

```text
/plugin install chadixearth/graphyloop
```

Or via marketplace:

```text
/plugin marketplace add chadixearth/graphyloop
/plugin install graphyloop@graphyloop
```

Or from your shell:

```bash
claude plugin marketplace add chadixearth/graphyloop
claude plugin install graphyloop@graphyloop
```

> **Choose one install channel for Claude Code**: use this plugin **or** `npx graphyloop --harness claude`, not both, to avoid duplicate tools and agents.

## Regenerate

This directory is generated from the canonical sources (`agents/`, `config/opencode.commands.json`, `skills/`, `package.json`). Do not hand-edit files here; run:

```bash
node scripts/build-integrations.mjs
```

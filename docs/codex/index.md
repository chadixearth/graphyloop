# GraphyLoop for OpenAI Codex & Skydive — TOML Subagents, Skills & MCP

> GraphyLoop wires OpenAI Codex CLI and Desktop with [mcp_servers.graphyloop], 26 native .codex/agents/*.toml subagents (read-only vs workspace-write sandboxing), 70 Agent Skills in ~/.agents/skills, and Skydive steering-safe verification rules.

## Install

```bash
npx graphyloop --harness codex
# Verify
npx graphyloop doctor && codex mcp list
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| MCP config | ~/.codex/config.toml -> [mcp_servers.graphyloop] (preserves all existing TOML sections) |
| Native subagents | ~/.codex/agents/*.toml — 26 specialists with read-only / workspace-write sandbox_mode |
| Agent Skills | ~/.agents/skills/ — 70 skills following the cross-tool Agent Skills standard |
| Codex plugin | integrations/codex/ (plugin.json, .mcp.json, agents/*.toml, core skills) |
| Workflow & prompts | ~/.codex/AGENTS.md + 15 backwards-compatible ~/.codex/prompts/chadi-*.md |

## FAQ
### How does GraphyLoop work with ChatGPT and Codex Skydive?
Workflow v4 adds two-tier UI verification (Playwright/axe for CI + live Skydive computer-use for visual polish and native desktop apps), micro-checkpoints for voice steering interruptions, and two-stage confirmation before irreversible UI actions.

### Does GraphyLoop support Codex native TOML subagents?
Yes. Installing --harness codex generates 26 ~/.codex/agents/*.toml definitions with sandbox_mode set to read-only for reviewers/explorers and workspace-write for builders.

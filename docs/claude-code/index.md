# GraphyLoop for Claude Code — Plugin, Hooks, Worktrees & MCP Skills

> GraphyLoop gives Claude Code deterministic lifecycle hooks (SessionStart, PreToolUse, Stop), 26 worktree-aware subagents with maxTurns and disallowedTools, persistent BM25 memory, and 2026-07-28 MCP-bundled skills via one plugin install or npx command.

## Install

```bash
/plugin install chadixearth/graphyloop
# Verify
npx graphyloop doctor && claude mcp list
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| Native plugin | integrations/claude-code/ via /plugin install chadixearth/graphyloop (or marketplace add) |
| Plugin hooks | hooks/hooks.json (SessionStart recall, PreToolUse safety/ownership guard, Stop proof gate — never auto-approves under Auto Mode) |
| Subagents | ~/.claude/agents/*.md with tools, disallowedTools, maxTurns, memory: project, and isolation: worktree |
| Workflow rules | ~/.claude/rules/graphyloop-workflow.md (Workflow v4) |
| MCP server | ~/.claude.json -> mcpServers.graphyloop (15 tools, resources, prompts, MCP-bundled skills) |

## FAQ
### Should I use the Claude Code plugin or npx graphyloop --harness claude?
Use one or the other, not both, to avoid duplicate MCP tools and agents. The plugin is recommended for one-line updates and trusted plugin-scoped hooks under Auto Mode.

### Do GraphyLoop hooks bypass Claude Code Auto Mode?
No. GraphyLoop PreToolUse hooks only return deny on catastrophic commands, secret exfiltration, or lane-ownership violations; safe actions return {} so Auto Mode and your own permissions stay in control.

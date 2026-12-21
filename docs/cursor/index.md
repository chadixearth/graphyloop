# GraphyLoop for Cursor & Windsurf — MCP Server, Prompts & Agent Skills

> GraphyLoop wires Cursor and Windsurf with mcpServers.graphyloop (15 tools + MCP prompts + resources + MCP-bundled skills) and installs 70 Agent Skills into ~/.agents/skills without writing dead .md rule files.

## Install

```bash
npx graphyloop --harness cursor
# Verify
npx graphyloop doctor
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| MCP config | ~/.cursor/mcp.json -> mcpServers.graphyloop (preserves existing servers) |
| Agent Skills | ~/.agents/skills/ — 70 skills including graphyloop-workflow, graphyloop-waves and swarm-memory |
| MCP Prompts | 15 chadi-* workflow prompts served dynamically via MCP prompts/list |

## FAQ
### Why does GraphyLoop not write ~/.cursor/rules/AGENTS.md?
Cursor ignores plain .md files inside .cursor/rules/ (requiring .mdc) and keeps global User Rules in its settings UI. GraphyLoop loads its workflow cleanly from ~/.agents/skills/graphyloop-workflow and MCP resources instead.

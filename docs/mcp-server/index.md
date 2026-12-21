# GraphyLoop MCP Server (2026-07-28) — 15 Tools, Resources, Prompts & Bundled Skills

> One zero-dependency stdio MCP server registered as `io.github.chadixearth/graphyloop` exposing 15 tools, live state/memory Resources, 15 workflow Prompts, and dynamic `io.modelcontextprotocol/skills` bundled skills.

## Protocol surface

| Surface | Details |
|---|---|
| Protocol versions | 2024-11-05, 2025-03-26, 2025-06-18, 2025-11-25, 2026-07-28 |
| MCP Registry ID | io.github.chadixearth/graphyloop (npx -y graphyloop mcp over stdio) |
| Tools (15) | agent_spawn, agent_list, plan_feature, task_distribute, task_record, swarm_state, memory_store, memory_search, memory_forget, secrets_status, secrets_set, env_sync, preflight, skills_status, shutdown |
| Resources | graphyloop://state, graphyloop://memory/recent, graphyloop://workflow, graphyloop://skills/<name>/SKILL.md |
| Prompts (15) | chadi-init, chadi-plan, chadi-waves, chadi-fast, chadi-review, chadi-audit, chadi-db, chadi-deploy, chadi-recall, chadi-research, chadi-discuss, chadi-confusing, chadi-go, chadi-release, chadi-skills |
| MCP-Bundled Skills (12) | io.modelcontextprotocol/skills extension (skills/list, skills/get) serving all 12 GraphyLoop-authored core skills dynamically |

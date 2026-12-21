# GraphyLoop for Google Antigravity CLI & IDE (agy) — Native Plugin & Hooks

> GraphyLoop ships a first-class Google Antigravity (agy) native plugin installing plugin.json, mcp_config.json, root hooks.json (camelCase protojson SessionStart/PreToolUse/Stop), rules/AGENTS.md and skills into ~/.gemini/config/plugins/graphyloop/.

## Install

```bash
npx graphyloop --harness agy
# Verify
npx graphyloop doctor
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| Plugin manifest | ~/.gemini/config/plugins/graphyloop/plugin.json |
| MCP server | ~/.gemini/config/plugins/graphyloop/mcp_config.json |
| Lifecycle hooks | ~/.gemini/config/plugins/graphyloop/hooks.json (strict Antigravity camelCase protojson) |
| Workflow rules | ~/.gemini/config/plugins/graphyloop/rules/AGENTS.md (never touches user GEMINI.md) |
| Skills | ~/.gemini/config/plugins/graphyloop/skills/ (deduplicated against ~/.agents/skills/) |

## FAQ
### Why is hooks.json at the plugin root for Antigravity?
Antigravity native plugins require hooks.json directly at <plugin_dir>/hooks.json rather than inside a hooks/ subfolder. GraphyLoop places it at the root automatically and emits strict camelCase protojson responses.

### Does Antigravity support GraphyLoop alongside Gemini CLI?
Yes. --harness agy writes under ~/.gemini/config/plugins/graphyloop/ while --harness gemini writes ~/.gemini/settings.json and commands/*.toml, so both coexist cleanly and uninstall independently.

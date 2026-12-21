# GraphyLoop for Gemini CLI — Extension, TOML Commands, Skills & MCP

> GraphyLoop wires Gemini CLI with mcpServers.graphyloop, 15 TOML slash commands, bundled skills and a native gemini-extension.json manifest while preserving any existing GEMINI.md. Individual Google accounts can switch directly to --harness agy.

## Install

```bash
npx graphyloop --harness gemini
# Verify
npx graphyloop doctor
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| MCP config | ~/.gemini/settings.json -> mcpServers.graphyloop (preserves theme and user keys) |
| Slash commands | ~/.gemini/commands/chadi-*.toml ($ARGUMENTS mapped to {{args}}) |
| Skills | ~/.gemini/skills/ (automatically deduplicated when ~/.agents/skills/ is present) |
| Extension manifest | integrations/gemini-cli/gemini-extension.json |
| Workflow rules | ~/.gemini/GEMINI.md only when absent (never clobbers your existing GEMINI.md) |

## FAQ
### What about personal Google sign-ins in Gemini CLI?
Since June 18, 2026 Google stopped serving personal Google sign-ins in Gemini CLI. Gemini CLI still works with GEMINI_API_KEY, Vertex AI, or Code Assist Standard/Enterprise; individual accounts should use Google Antigravity via npx graphyloop --harness agy.

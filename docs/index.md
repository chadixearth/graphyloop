# GraphyLoop (0.7.0)

> GraphyLoop is a one-command, zero-dependency agentic workflow kit for AI coding agents: it wires 8 harnesses (Claude Code, OpenAI Codex & Skydive, Google Antigravity, Gemini CLI, Cursor/Windsurf, OpenCode, Oh My Pi and DeepSeek Harness) with Workflow v4, deterministic lifecycle hooks, persistent BM25 memory, a 25-agent squad, 70 Agent Skills and an MCP 2026-07-28 server.

- **Install all detected harnesses:** `npx graphyloop`
- **Claude Code plugin:** `/plugin install chadixearth/graphyloop`
- **Google Antigravity plugin:** `npx graphyloop --harness agy`
- **MCP Registry:** `io.github.chadixearth/graphyloop` (`npx -y graphyloop mcp`)
- **Verify:** `npx graphyloop doctor` (ends with `GRAPH_LOOP_DOCTOR_OK`)

## Key capabilities (Workflow v4)
- **8 harnesses:** OpenCode, Claude Code, OpenAI Codex (CLI/Desktop/Skydive), Cursor/Windsurf, DeepSeek Harness (`dsh`), Oh My Pi (`omp`), Gemini CLI, Google Antigravity (`agy`).
- **Deterministic hooks (`npx graphyloop hook <event>`):** `SessionStart` recall injection, `PreToolUse` destructive/secret/lane-ownership guard, loop-safe `Stop` proof gate. Never auto-approves under Auto Mode.
- **MCP 2026-07-28 server:** 15 tools, Resources (`graphyloop://state`, `graphyloop://memory/recent`, `graphyloop://workflow`), 15 Prompts, and `io.modelcontextprotocol/skills` bundled skills.
- **Persistent BM25 memory:** Zero-dependency BM25 + stemming + file-path boost + `supersedes` decay in `<project>/.graphyloop/state.json`.
- **Measured performance:** 0.013 ms cached state reads, 26,062 calls/sec over stdio, 19,498 ms -> 8 ms Windows EOF hang fix, 0 lost writes in 60x32 parallel Windows writers.

## FAQ
### What is GraphyLoop?
GraphyLoop is a one-command, zero-dependency agentic workflow kit for AI coding agents. It wires 8 harnesses (Claude Code, OpenAI Codex/Skydive, Google Antigravity, Gemini CLI, OpenCode, Cursor/Windsurf, Oh My Pi and DeepSeek Harness) with Workflow v4, deterministic lifecycle hooks, persistent BM25 memory, a 25-agent squad, 70 Agent Skills and an MCP 2026-07-28 server.

### What changed in Workflow v4?
Workflow v4 adds deterministic cross-harness hooks (npx graphyloop hook for SessionStart recall, PreToolUse destructive/secret/lane-ownership guards and loop-safe Stop proof gates), first-class Google Antigravity (agy) plugin support, native Codex TOML subagents, modern Claude Code agent frontmatter (isolation: worktree, maxTurns, disallowedTools, memory: project), MCP 2026-07-28 bundled skills + resources + prompts, BM25 + stemmed + file-indexed memory with supersedes decay, and a Skydive / live computer-use verification and steering protocol.

### Does GraphyLoop support Google Antigravity CLI (agy)?
Yes. Running npx graphyloop --harness agy installs a native Antigravity plugin into ~/.gemini/config/plugins/graphyloop/ with plugin.json, mcp_config.json, root hooks.json (strict camelCase protojson), rules/AGENTS.md and deduplicated skills.

### How does GraphyLoop work with OpenAI Codex and Skydive?
Running npx graphyloop --harness codex wires [mcp_servers.graphyloop], installs 26 native ~/.codex/agents/*.toml subagents (with read-only / workspace-write sandboxing) and 70 Agent Skills in ~/.agents/skills. Workflow v4 adds two-tier UI verification (Playwright + live Skydive computer-use), steering-safe micro-checkpoints and two-stage confirmation for irreversible UI actions.

### Can I install GraphyLoop as a Claude Code plugin?
Yes. Inside Claude Code run /plugin install chadixearth/graphyloop (or /plugin marketplace add chadixearth/graphyloop then /plugin install graphyloop@graphyloop). The plugin bundles 15 commands, 26 worktree-aware agents, core skills, Auto-Mode-safe hooks/hooks.json and the MCP server. Use the plugin OR npx graphyloop --harness claude, not both.

### Does the MCP server support MCP-bundled skills (2026-07-28)?
Yes. GraphyLoop negotiates MCP up to 2026-07-28 and declares capabilities.extensions["io.modelcontextprotocol/skills"] alongside tools, resources and prompts. Clients connecting via io.github.chadixearth/graphyloop from the MCP Registry automatically discover GraphyLoop core skills, workflow prompts and live state resources.

### How is GraphyLoop different from Superpowers, GSD or BMAD?
Superpowers, GSD and BMAD are primarily prompt/markdown methodologies. GraphyLoop pairs a lean inline-first doctrine (<= 8 files inline, 1 parallel wave with frozen contracts) with a zero-dependency local MCP engine (0.013 ms cached reads, BM25 memory, wave dependencies, masked secret preflight) and deterministic cross-harness hooks across 8 harnesses.

### Is GraphyLoop free, local-only, and safe to uninstall?
Yes. GraphyLoop is MIT licensed with zero runtime dependencies and no API keys required. State and memory stay local in <project>/.graphyloop/. Every config merge creates a timestamped backup, and npx graphyloop uninstall removes only byte-identical GraphyLoop files while preserving your edits and user config keys.

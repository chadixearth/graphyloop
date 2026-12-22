# GraphyLoop vs Superpowers (2026) — Cross-Harness Workflow & MCP Comparison

> Choose GraphyLoop if you work across multiple harnesses (Claude Code, Codex, Antigravity, Cursor, OpenCode) and want a live local MCP engine with persistent BM25 memory, wave planning and deterministic hooks. Choose Superpowers if you want a pure skill-based engineering discipline layer with minimal runtime moving parts.

## Side-by-side comparison

| Dimension | GraphyLoop (0.7.1) | Superpowers |
|---|---|---|
| Architecture | Live local MCP server + deterministic hooks + Agent Skills + plugins | Skill-driven prompt methodology (SKILL.md collection) |
| Supported harnesses | 8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH) | Primarily Claude Code, Codex, Cursor, OpenCode via skills |
| Persistent memory | Built-in BM25 + stemmed + file-indexed memory (.graphyloop/state.json) | Relies on harness native memory / markdown notes |
| Parallel orchestration | Contract-first wave planner (plan_feature) with file-ownership enforcement | Subagent-driven development skill prompts |
| Deterministic guardrails | Cross-harness CLI hook binary (SessionStart, PreToolUse, Stop) | Prompt-enforced process discipline |
| Runtime dependencies | Zero (pure Node.js >= 20) | Zero (Markdown skills) |
| License | MIT | MIT |

## When GraphyLoop is the better fit
- You switch between Claude Code, Codex, Antigravity and Cursor on the same repo and want shared persistent memory and identical rules.
- You want deterministic PreToolUse / Stop hooks plus a wave planner that enforces disjoint file ownership.

## When NOT to use GraphyLoop
- You only want lightweight Markdown skills with no MCP server process or local state file.
- You prefer strict TDD-first ceremony on every small edit rather than GraphyLoop's inline-first (<= 8 files) threshold.

## FAQ
### Should I pick GraphyLoop or Superpowers?
Choose GraphyLoop if you work across multiple harnesses (Claude Code, Codex, Antigravity, Cursor, OpenCode) and want a live local MCP engine with persistent BM25 memory, wave planning and deterministic hooks. Choose Superpowers if you want a pure skill-based engineering discipline layer with minimal runtime moving parts.

### Can I use GraphyLoop alongside Superpowers?
Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.

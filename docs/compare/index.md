# AI Coding Agent Workflows Compared (2026): GraphyLoop vs Superpowers, GSD, BMAD, Spec Kit & Oh-My-ClaudeCode

> GraphyLoop is built for engineers who want one deterministic, zero-dependency execution engine — hooks, BM25 memory, wave planning and MCP 2026-07-28 skills — shared across Claude Code, Codex/Skydive, Google Antigravity, Cursor and OpenCode.

## Feature matrix

| Workflow | Harnesses | Deterministic hooks | Memory | Distribution | Runtime deps | License |
|---|---|---|---|---|---|---|
| GraphyLoop v4 | 8 (Claude, Codex, Agy, Gemini, Cursor, OpenCode, OMP, DSH) | Yes (cross-harness CLI) | BM25 + file-indexed MCP | MCP 2026-07-28 + skills | Zero (Node >= 20) | MIT |
| Superpowers | Claude, Codex, Cursor, OpenCode | Prompt discipline | Harness native | SKILL.md collection | Zero (Markdown) | MIT |
| GSD (Get Shit Done) | Claude, Codex, OpenCode, Gemini | Command/phase gates | Phase markdown files | Markdown commands | Node installer | MIT |
| BMAD Method | Multi-IDE via personas | Agile checklist gates | PRD/story artifacts | Agent persona prompts | Node CLI | MIT |
| GitHub Spec Kit | Any agent reading repo specs | Linear SDD phases | Spec/constitution docs | Slash command templates | Python/UV CLI | MIT |
| Oh-My-ClaudeCode | Claude Code only | Claude Code hooks/loops | Claude session/state | Claude plugin | Node/runtime deps | MIT |

## Head-to-head pages
- [GraphyLoop vs Superpowers](https://chadixearth.github.io/graphyloop/compare/graphyloop-vs-superpowers/index.md): Choose GraphyLoop if you work across multiple harnesses (Claude Code, Codex, Antigravity, Cursor, OpenCode) and want a live local MCP engine with persistent BM25 memory, wave planning and deterministic hooks. Choose Superpowers if you want a pure skill-based engineering discipline layer with minimal runtime moving parts.
- [GraphyLoop vs GSD (Get Shit Done)](https://chadixearth.github.io/graphyloop/compare/graphyloop-vs-gsd/index.md): GraphyLoop and GSD both reject enterprise ceremony and fight context rot aggressively. GraphyLoop adds a zero-dependency local MCP server (BM25 memory, wave contracts, secret preflight) and wires 8 harnesses including Antigravity and Codex, whereas GSD focuses on ultra-fast, lean phase execution primarily for Claude Code and Codex.
- [GraphyLoop vs BMAD Method](https://chadixearth.github.io/graphyloop/compare/graphyloop-vs-bmad/index.md): Use BMAD Method when you are starting a complex greenfield product with fuzzy requirements and want structured PM/Architect/Scrum PRD elicitation. Use GraphyLoop for day-to-day shipping on existing or multi-layer codebases where inline-first (<= 8 files) speed, deterministic hooks and persistent BM25 memory outperform heavy ceremony.
- [GraphyLoop vs GitHub Spec Kit](https://chadixearth.github.io/graphyloop/compare/graphyloop-vs-spec-kit/index.md): GitHub Spec Kit standardizes portable markdown specifications (Constitution -> Specify -> Plan -> Tasks) with zero runtime state. GraphyLoop adds the live execution layer underneath: an MCP server for persistent BM25 memory, dependency-gated parallel wave dispatch, deterministic safety hooks, and native plugins for Claude Code, Codex and Antigravity.
- [GraphyLoop vs Oh-My-ClaudeCode](https://chadixearth.github.io/graphyloop/compare/graphyloop-vs-oh-my-claudecode/index.md): Choose Oh-My-ClaudeCode if you are 100% locked into Claude Code and want deep Claude-specific autonomous loops. Choose GraphyLoop if you want zero runtime dependencies, strict inline-first token/latency discipline (avoiding runaway fan-out), and one identical workflow + persistent memory across Claude Code, Codex, Antigravity, Cursor and OpenCode.

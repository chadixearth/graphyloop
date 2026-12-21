# GraphyLoop vs GSD (Get Shit Done) (2026) — Speed vs Multi-Harness Engine

> GraphyLoop and GSD both reject enterprise ceremony and fight context rot aggressively. GraphyLoop adds a zero-dependency local MCP server (BM25 memory, wave contracts, secret preflight) and wires 8 harnesses including Antigravity and Codex, whereas GSD focuses on ultra-fast, lean phase execution primarily for Claude Code and Codex.

## Side-by-side comparison

| Dimension | GraphyLoop (0.6.5) | GSD (Get Shit Done) |
|---|---|---|
| Core philosophy | Inline-first (<= 8 files), 1 parallel wave with frozen contracts, proof before done | Anti-ceremony phase-driven shipping with fresh subagent contexts |
| Context rot strategy | Context packs (ctx-<slug>.md), frozen contracts, BM25 persistent memory + SessionStart hook | Small phase files + clean context resets per execution plan |
| Supported harnesses | 8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH) | Claude Code, OpenCode, Gemini CLI, Codex |
| MCP server & tools | 15 tools + MCP Resources + Prompts + 2026-07-28 MCP-bundled skills | Markdown/command workflow (no persistent state MCP server) |
| Secrets & deploy gates | Built-in masked secrets_status / env_sync / preflight | Relies on user CLI & environment |
| Windows reliability | Tested on Win/macOS/Linux CI, atomic lock retries, server-guard EOF fix | Cross-platform Node installer |

## When GraphyLoop is the better fit
- You need persistent searchable memory across weeks of work and across multiple AI coding harnesses.
- You need deterministic hook enforcement (blocking secret reads, destructive shell ops, and cross-lane file edits) plus Supabase/Vercel preflight.

## When NOT to use GraphyLoop
- You want the absolute minimum surface area for rapid solo greenfield milestones without an MCP server.
- You prefer GSD's opinionated roadmap/phase markdown loop over contract-first wave planning.

## FAQ
### Should I pick GraphyLoop or GSD (Get Shit Done)?
GraphyLoop and GSD both reject enterprise ceremony and fight context rot aggressively. GraphyLoop adds a zero-dependency local MCP server (BM25 memory, wave contracts, secret preflight) and wires 8 harnesses including Antigravity and Codex, whereas GSD focuses on ultra-fast, lean phase execution primarily for Claude Code and Codex.

### Can I use GraphyLoop alongside GSD (Get Shit Done)?
Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.

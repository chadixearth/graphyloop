# GraphyLoop vs Oh-My-ClaudeCode (2026) — Multi-Harness Portability vs Claude-Only Swarm

> Choose Oh-My-ClaudeCode if you are 100% locked into Claude Code and want deep Claude-specific autonomous loops. Choose GraphyLoop if you want zero runtime dependencies, strict inline-first token/latency discipline (avoiding runaway fan-out), and one identical workflow + persistent memory across Claude Code, Codex, Antigravity, Cursor and OpenCode.

## Side-by-side comparison

| Dimension | GraphyLoop (0.7.1) | Oh-My-ClaudeCode |
|---|---|---|
| Harness lock-in | 8 harnesses (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, OpenCode, OMP, DSH) | Built specifically for Claude Code |
| Fan-out philosophy | Measured restraint: inline <= 8 files; fan out only for 2+ slices >= 5 min (max 4 lanes) | Aggressive multi-agent delegation & autonomous execution loops |
| Runtime dependencies | Zero npm dependencies (pure Node >= 20) | External runtime dependencies & CLI tooling |
| MCP Registry & Skills | Official MCP Registry server (io.github.chadixearth/graphyloop) + 2026-07-28 MCP skills | Claude Code plugin ecosystem |
| Windows hardening | CI tested on Windows x Node 20/22/24, atomic lock retry, server-guard EOF fix | Unix-first terminal orchestration |

## When GraphyLoop is the better fit
- You use Windows or switch across Claude Code, Codex/Skydive, Antigravity and Cursor and want predictable turn budgets (~20 turns) with zero runtime bloat.

## When NOT to use GraphyLoop
- You want deeply specialized, Claude-Code-exclusive autonomous Ralph-style loops and never plan to use Codex, Antigravity or Cursor.

## FAQ
### Should I pick GraphyLoop or Oh-My-ClaudeCode?
Choose Oh-My-ClaudeCode if you are 100% locked into Claude Code and want deep Claude-specific autonomous loops. Choose GraphyLoop if you want zero runtime dependencies, strict inline-first token/latency discipline (avoiding runaway fan-out), and one identical workflow + persistent memory across Claude Code, Codex, Antigravity, Cursor and OpenCode.

### Can I use GraphyLoop alongside Oh-My-ClaudeCode?
Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.

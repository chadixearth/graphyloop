# GraphyLoop vs GitHub Spec Kit (2026) — Portable Specs vs Live Wave Engine

> GitHub Spec Kit standardizes portable markdown specifications (Constitution -> Specify -> Plan -> Tasks) with zero runtime state. GraphyLoop adds the live execution layer underneath: an MCP server for persistent BM25 memory, dependency-gated parallel wave dispatch, deterministic safety hooks, and native plugins for Claude Code, Codex and Antigravity.

## Side-by-side comparison

| Dimension | GraphyLoop (0.7.1) | GitHub Spec Kit |
|---|---|---|
| Workflow model | Measured inline-first (<= 8 files) or 1 parallel wave with ctx pack + frozen contract | Linear SDD pipeline: Constitution -> Specify -> Plan -> Tasks -> Implement |
| Live state & enforcement | Local MCP engine enforces wave dependsOn, file ownership, secrets preflight, hooks | Static markdown checklists checked into the repo |
| Persistent memory | Cross-session BM25 + file-indexed memory store with supersedes decay | Manual updates to constitution/spec files |
| MCP 2026-07-28 skills | Serves skills, resources and prompts directly over MCP | CLI-scaffolded slash commands |
| Team portability | Works across 8 harnesses via npx, Claude plugin, Antigravity plugin, MCP Registry | Highly portable across any agent reading repo markdown |

## When GraphyLoop is the better fit
- You want the harness itself to track dependencies, block unsafe commands, inject prior decisions on SessionStart, and enforce proof before completion.

## When NOT to use GraphyLoop
- Your organization wants git-tracked specification documents as the sole artifact with no local MCP server or user-home config.

## FAQ
### Should I pick GraphyLoop or GitHub Spec Kit?
GitHub Spec Kit standardizes portable markdown specifications (Constitution -> Specify -> Plan -> Tasks) with zero runtime state. GraphyLoop adds the live execution layer underneath: an MCP server for persistent BM25 memory, dependency-gated parallel wave dispatch, deterministic safety hooks, and native plugins for Claude Code, Codex and Antigravity.

### Can I use GraphyLoop alongside GitHub Spec Kit?
Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.

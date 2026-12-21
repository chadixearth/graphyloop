# GraphyLoop Benchmarks — Measured MCP Latency, Windows Reliability & Dispatch Data

> Every performance claim in GraphyLoop is reproducible locally via `npm run bench` and `npm test` across Windows, macOS and Linux (Node 20/22/24).

## MCP server & engine latency (Node 24 / Windows, 800 memories)

| Operation | Before | After | Mechanism |
|---|---|---|---|
| swarm_state / agent_list (800 memories) | 2.9 ms | 0.013 ms | Stat-signature state cache (mtime + size + inode + ctime) |
| memory_search (800 memories) | 6.8 ms | 0.97 ms | WeakMap per-entry search index |
| memory_store (atomic write) | 7.5 ms | 3.0 ms | Compact JSON (~46% smaller) + atomic tmp rename |
| plan_feature | 7.7 ms | 2.8 ms | Cached stack detection |
| Stdio ping end-to-end | — | 0.12 ms | Pre-serialized JSON-RPC templates |
| Stdio throughput (swarm_state) | 311 calls/sec | 26,062 calls/sec | In-process engine + resumable newline splitter |

## Reliability & workflow measurements

| Scenario | Baseline | GraphyLoop | Notes |
|---|---|---|---|
| Windows dev-server EOF hang (server-guard) | 19,498 ms (or infinite) | 8 ms | ShellExecuteEx launcher with bInheritHandles=FALSE |
| Windows parallel writers (60 runs x 32 writers) | 2 lost writes in 40 runs | 0 lost writes in 60 runs | EPERM lock-recreate retry + 8x fewer stale-lock handles |
| Multi-agent dispatch vs inline edit | ~12 min driver wait / lane | ~7 sec / inline edit | Basis for Workflow v3/v4 inlineThreshold: 8 |

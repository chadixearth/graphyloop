# GraphyLoop for OpenCode — Native Plugin, 26 Agents & Windows Server Guard

> GraphyLoop integrates natively into OpenCode via plugin entries (graphyloop + server-guard), 26 specialist agents, 15 /chadi-* commands, 70 skills and zero-hang detached dev-server launching on Windows.

## Install

```bash
npx graphyloop --harness opencode
# Verify
npx graphyloop doctor
```

## What GraphyLoop installs

| Component | Location / Behavior |
|---|---|
| OpenCode plugins | ~/.config/opencode/plugins/graphyloop/plugin.js + server-guard/plugin.js |
| Config merge | ~/.config/opencode/opencode.json (preserves model, user plugins, custom commands, default_agent) |
| Squad & commands | 26 agent files in ~/.config/opencode/agents/ + 15 chadi-* slash commands |
| Skills & rules | ~/.config/opencode/skills/ + ~/.config/opencode/AGENTS.md |

## FAQ
### How does server-guard prevent Windows hangs in OpenCode?
On Windows, starting npm run dev inside an agent shell leaks the stdout pipe handle until the server dies. server-guard rewrites dev-server commands to a ShellExecuteEx launcher (bInheritHandles=FALSE), cutting EOF lag from 19,498 ms to 8 ms.

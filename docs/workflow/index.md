# GraphyLoop Workflow v4 — Inline-First, Hook-Enforced, Skydive-Ready Doctrine

> Workflow v4 keeps up to 8 known files inline, enforces safety and lane ownership via deterministic hooks, and adds Skydive / live computer-use verification and steering rules.

## The 12 rules
- **1. Recall first, record last:** BM25 + stemmed + file-indexed memory_search before planning; one dense memory_store line with commit/PR and supersedes metadata after.
- **2. Goal + proof up front:** State end state, measurable check and non-negotiable invariant before touching code. Never weaken a test to make it pass.
- **3. Inline first (<= 8 files):** Measured across real sessions: ~12 minutes of driver wait per subagent dispatch vs ~7 seconds per inline edit. Do up to 8 known files inline.
- **4. Fan out only for real parallelism:** Only for 2+ independent slices of ~5+ minutes each: 1-3 lanes (max 4), strictly disjoint files, one parallel call; driver keeps the most coupled slice.
- **5. Context pack before dispatch:** Write ctx-<slug>.md (path:line, current code excerpt, pattern file) in one batched read pass so lanes start editing instead of rediscovering.
- **6. Freeze the contract:** Write contract-<slug>.md (schema, API envelopes, error codes, props, test scenarios) as the sole cross-lane dependency.
- **7. Turn economy:** Batch reads, first edit by turn 5, finish in ~20 turns (40+ means mis-sized). Builder lanes skip project-wide test/build; driver runs centrally.
- **8. Isolate what collides:** Lanes running servers, databases or browsers get their own git worktree (isolation: worktree / Workspace: branch), port and DB name.
- **9. No polling; schedule & detach:** Use blocking commands or native schedulers/remote control (Claude /loop, Codex /rc & Automations, Antigravity schedule / agy server).
- **10. Proof, not claims:** Failing-before/passing-after tests, Playwright/axe or live Skydive/browser visual screenshot, same-machine perf numbers, live deploy URL.
- **11. Review by blast radius:** Dedicated reviewer/security lanes for migrations, auth/RBAC, payments, uploads, secrets, tenant boundaries, public API contracts and irreversible UI actions.
- **12. Evidence-first report:** End every task with Changed, Files, Verified (verbatim output), Skills and Blocked. Never claim an unrun check.

## Deterministic hooks & Skydive steering safety
- `npx graphyloop hook <session-start|pre-tool-use|post-tool-use|stop> [--harness claude|agy|gemini|codex]` translates prose rules into deterministic guards without auto-approving under Auto Mode.
- Two-tier UI verification separates deterministic Playwright/axe checks from live computer-use / Skydive visual verification, with micro-checkpoints for mid-flight steering interruptions.

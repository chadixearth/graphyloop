# GraphyLoop vs BMAD Method (2026) — Pragmatic Waves vs Agile Roleplay

> Use BMAD Method when you are starting a complex greenfield product with fuzzy requirements and want structured PM/Architect/Scrum PRD elicitation. Use GraphyLoop for day-to-day shipping on existing or multi-layer codebases where inline-first (<= 8 files) speed, deterministic hooks and persistent BM25 memory outperform heavy ceremony.

## Side-by-side comparison

| Dimension | GraphyLoop (0.7.1) | BMAD Method |
|---|---|---|
| Primary focus | Execution discipline: inline-first (<= 8 files), contract-first parallel waves, proof-not-claims | Full agile team simulation: Analyst, PM, Architect, Scrum Master, Dev, QA |
| Overhead on small tasks | Near zero (edits <= 8 known files run inline without spawning lanes) | High ceremony if applied to small bugfixes or refactors |
| Runtime engine | Zero-dep local MCP server (0.013 ms state reads) + cross-harness hooks | Document templates + agent persona prompts |
| Cross-harness memory | Searchable BM25 + file-indexed memory surviving restarts & harness switches | Stored in project planning markdown artifacts (PRDs, epics, stories) |
| Best pairing | Run BMAD to produce an initial PRD, then hand implementation to GraphyLoop waves | Greenfield discovery & stakeholder alignment |

## When GraphyLoop is the better fit
- You want fast, measurable execution on real repositories without spending 30 minutes generating PRDs for a 5-file change.
- You want runtime enforcement (file-ownership globs, secret guards, proof gates) backed by an MCP engine.

## When NOT to use GraphyLoop
- You need multi-stage business analysis, product briefs, user stories and formal epic breakdowns before writing code.
- Your team prefers non-technical product stakeholders collaborating through agile markdown personas.

## FAQ
### Should I pick GraphyLoop or BMAD Method?
Use BMAD Method when you are starting a complex greenfield product with fuzzy requirements and want structured PM/Architect/Scrum PRD elicitation. Use GraphyLoop for day-to-day shipping on existing or multi-layer codebases where inline-first (<= 8 files) speed, deterministic hooks and persistent BM25 memory outperform heavy ceremony.

### Can I use GraphyLoop alongside BMAD Method?
Yes. GraphyLoop never overwrites existing user skills or rules files, and its MCP server (io.github.chadixearth/graphyloop) can supply persistent BM25 memory and deploy preflight alongside any markdown spec methodology.

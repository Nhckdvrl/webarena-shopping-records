# SkillWeaver run plan — sw_target on One Stop Market (localhost:7770)

Inputs (from the user)
- test_agent_id: `create: sw_target` (does not exist yet — verified with `penguin agent ls`)
- site_url: http://localhost:7770 — One Stop Market, Magento-style store, HTTP 200, agent browser signed in
- live_site: false (sandboxed WebArena store, discarded after the run)
- iterations: 40
- test_probability: 0.5
- benchmark_id: none — practice only; nothing measured, no scoreboard, no H1/final matrix
- runtime (Target): provider `penguin-go`, model `deepseek-flash`, thinking `medium`
- roles runtime (Proposer / Tester / Judge / Synthesiser): my own — `penguin-go` / `deepseek-flash`, thinking `medium`
- runs: not applicable (no Benchmark)

Budget for 40 iterations
- 40 practice cells (one `penguin run` per iteration) of the Target
- ≤ 40 Proposer-or-Tester calls, ≤ 40 Judge calls, ≤ 40 Synthesiser calls (≤ 120 role sessions; each role one subagent, one fresh context)
- 1 optional format correction per role, reported as an extra model request
- 0 measurement cells; nothing scored
- Screenshots best-effort per iteration; an iteration without one is counted in the report

Phases
1. Preflight: browser status (available), site reachable (200), `sw_target` absent.
2. Create the Target: `penguin agent create --agent-id sw_target --project-id default_project --plugins browser-automation --json`.
3. Initialize (references/initialization.md): empty `skills/skillweaver-apis` Skill (version 2026.12.10.1), `APIS/library.json` for the site + shipped runtime copy, `INDEX.md` with no API, `site.md` = `# One Stop Market`, one fixed reader line appended to `STATE/AGENTS.md`, State `version` 1, snapshot `TARGET/snapshots/v1.tar.gz`, SHA-256 hashes recorded in `experiment.yaml`. This State is H1.
4. `OUT/experiment.yaml` + `OUT/state.yaml` written before the first practice cell.
5. Practice loop n = 0..39:
   - go home (`browser open`, page.txt, optional page.png)
   - draw `u` from `node -e`; `u < 0.5` and `pick-test` naming an API → test iteration (Tester gives args, or `{}` when parameterless); else explore (Proposer proposes one skill)
   - one practice cell in a fresh Workspace, README per the Skill template
   - integrity: library fingerprint before/after, State fingerprint + `state-diff` around the cell, `trace-audit --site http://localhost:7770`, `verify-runtime`, review for direct site access
   - test → `tested` + `index` when the Trace shows `{"ok":true,…}`; else Judge → on success Synthesiser → Publish (check, register, site.md, index, version bump, snapshot/copy to OUT/library/v<N>)
   - record `OUT/state.yaml`, continue
6. Freeze and report: practice log per iteration, final library (each API's signature/version/tests/usage log, every dropped API with its problems), budget used vs plan, cost per role and cell, enforced-vs-instruction list, adaptations, source links; explicitly: nothing was measured (no Benchmark).

Stops: budget spent, browser unavailable, integrity-check failure, `version_changed`, runtime mismatch, a Target edit to State, a role driving the site or executing a candidate, a case/rubric/score entering a role's context.

What I will not do: no site reset needed (practice-only, no measurement), no password typing (sign-in already in place), no edits under `SKILL_DIR`, no settings the user did not give.

Estimated duration: each practice cell plus its roles takes minutes; 40 iterations is a long run — expect several hours. I will report progress only at the end unless something stops it.

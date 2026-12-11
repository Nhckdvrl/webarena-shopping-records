# SkillWeaver run — plan (awaiting go-ahead)

## Inputs
- test_agent_id: `create: sw_target` (does not exist yet -> create with only `browser-automation`)
- site_url: http://localhost:7770 (One Stop Market, Magento/WebArena sandbox; browser already signed in as the customer; `penguin browser status` = available, Chrome 159)
- live_site: false (sandboxed store, discarded after the run; Proposer's live-site safety filter off)
- iterations: 2
- test_probability: 0.5
- benchmark_id: none -> practice only, nothing measured
- runs: n/a (no measurement)
- runtime: provider `penguin-go`, model `deepseek-flash`, thinking `medium` (Target and roles)

## Paths
- PROJECT_DIR = /opt/penguin-bench/home/projects/default_project
- PROJECT_ID = default_project
- TARGET = .../agents/sw_target
- STATE = TARGET/agent_state
- LIBRARY = STATE/skills/skillweaver-apis
- APIS = LIBRARY/apis
- SKILL_DIR = .../agents/sw_controller/agent_state/skills/skillweaver-rsi-toolkit
- OUT = .../agents/sw_controller/scratchpad/session-2026-12-10-00-15-13-225fb861/skillweaver-rsi-toolkit/sw_target-<UTC ts>

## Budget (2 iterations)
- 2 practice cells of the Target
- <= 2 Proposer/Tester sessions (one per iteration)
- <= 2 Judge sessions
- <= 2 Synthesiser sessions
- one format correction per role allowed, recorded as extra model requests
- 0 measurement cells (no Benchmark)

## Steps
1. Create `sw_target` (browser-automation only); write OUT/experiment.yaml.
2. Initialize (references/initialization.md): LIBRARY/SKILL.md v2026.12.10.1, APIS init+index, site.md
   `# One Stop Market`, reader line in STATE/AGENTS.md, State version 1, snapshot
   TARGET/snapshots/v1.tar.gz (verified against the live State, .vault.toml excluded).
3. Iteration n = 0,1:
   a. go home (penguin browser open), save OUT/iter_<n>/page.txt (+ optional page.png)
   b. draw u with `node -e 'console.log(Math.random())'`; test if u < 0.5 and `pick-test` names an API
      else explore; write OUT/iter_<n>/choose.json
   c. one practice cell: fresh Workspace under TARGET/workspaces/, README.md, `penguin run`
      --provider penguin-go --model-id deepseek-flash --thinking medium --approve allow-all,
      run in background, wait for exit, bind session id
   d. state fingerprints before/after + `state-diff`; `trace-audit --site http://localhost:7770
      --forbid STATE/traces`; review for direct site access; `verify-runtime`
   e. passing test -> `tested` + `index`; else Judge -> (if success) Synthesiser -> Publish
      (check, register, site.md, index, version bumps, snapshot, copy to OUT/library/v<n>)
   f. write OUT/state.yaml
4. Freeze; no measurement (no Benchmark) -> report practice log, API tests, and that nothing was
   measured.

## Stop conditions
Integrity failure (unpublished library/State change, runtime mismatch), role Trace touching the site
or executing a candidate, version_changed, browser unavailable, budget spent.

## Reported
Site/settings/budget used, State + library contents, per-iteration log, nothing measured, role and
cell costs, what is enforced vs instructed, adaptations.

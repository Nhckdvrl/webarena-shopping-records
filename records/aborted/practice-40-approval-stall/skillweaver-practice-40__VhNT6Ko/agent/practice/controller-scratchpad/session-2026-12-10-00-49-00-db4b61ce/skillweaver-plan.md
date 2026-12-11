# SkillWeaver plan (awaiting go-ahead)

- Method: SkillWeaver (Zheng et al. 2025), revision f2a63d65d0f6ff46ac30e817cede8797f8f25b97
- site_url: http://localhost:7770 (One Stop Market, WebArena store; agent browser signed in)
- live_site: false -> sandboxed store, proposals not filtered by live-site safety rules
- iterations: 40, test_probability: 0.5, max_actions: 10, return_home every iteration
- benchmark_id: none -> no H1/final measurement, no scoreboard; nothing is scored
- runtime: penguin-go / deepseek-flash / medium for the Target and all four roles
- Target: create sw_target (plugins: browser-automation only), initialize skillweaver-apis at v1 (H1)
- Budget: 40 Target practice cells, <=40 Proposer/Tester calls, <=40 Judge calls,
  <=40 Synthesiser calls (+1 format correction per role slot), up to 10 Synthesiser
  regeneration rounds per API file in Publish
- OUT: agents/sw_controller/scratchpad/<session>/skillweaver-rsi-toolkit/sw_target-<UTC>/
- Checks each iteration: library fingerprint before/after every cell and role call; Target State
  fingerprint + state-diff around every practice cell; verify-runtime; trace-audit per cell;
  check on every candidate API; snapshots per published version
- No site reset needed: the store is not measured, so practice drift cannot skew a score
- Harness time budget: PB_TIMEOUT=49590 s (~13.8 h) for the whole run including this plan turn

# Exact procedure and role prompts for the next context

All paths below are absolute; `source` the env file first:
`source /opt/penguin-bench/home/projects/default_project/agents/sw_controller/scratchpad/session-2026-12-10-05-44-08-85b66492/env.sh`
(this defines T, STATE, LIBRARY, APIS, SKILL_DIR, TOOL, OUT, SITE, PROJECT_ID, PROJECT_DIR)

## Per-iteration loop (n = 6 onward, one at a time)
1. `bash <scratchpad>/iter_begin.sh <n>` → writes OUT/iter_<n>/{page.txt,page.png,u.txt,pick-test.json,lib-digest-before-roles.txt} and prints u + pick-test JSON.
2. Decide: if u < 0.5 AND pick-test name is non-null → **test** that API, else **explore**. Write OUT/iter_<n>/choose.json:
   `{"iteration": n, "u": <u>, "test_probability": 0.5, "decision": "test|explore", "api": <name if test>, "utilities": <pick-test utilities>}`
3. Role call with `run_subagent` (omit agent_id → runs as sw_controller; `run_in_background: true`; then `input_subagent` with empty prompt and yield_time_ms 180000–300000 to wait). Prompts are exactly the blocks in SKILL_DIR/references/roles.md with fields filled; the four prompts used so far:

### Proposer (explore)
```
Read <SKILL_DIR>/references/roles.md, section "Proposer", and act as the SkillWeaver skill proposer. Reply with the JSON only.
library: <APIS>/INDEX.md
site_knowledge: <LIBRARY>/site.md
page_text: <OUT>/iter_<n>/page.txt
screenshot: <OUT>/iter_<n>/page.png, or none
live_site: false
```
### Tester (test)
```
Read <SKILL_DIR>/references/roles.md, section "Tester", and act as the SkillWeaver test-argument generator. Reply with the JSON only.
api: <APIS>/<name>.mjs
page_text: <OUT>/iter_<n>/page.txt
screenshot: <OUT>/iter_<n>/page.png
```
(an API with no params needs no Tester → test with `{}`)
### Judge (any attempt that is not a passing test)
```
Read <SKILL_DIR>/references/roles.md, section "Judge", and act as the SkillWeaver success checker. Reply with the JSON only.
task: <the Task line of OUT/iter_<n>/task.txt>
trace: <T>/traces/<date>/<cell session>_001.jsonl
final_screenshot: <workspace>/final.png
```
### Synthesiser (Judge said success)
```
Read <SKILL_DIR>/references/roles.md, section "Synthesiser", and act as the SkillWeaver API synthesiser. Work offline from the supplied files. Do not browse, execute or test your scripts, or invoke the checker. Reply as the format specifies.
format: <SKILL_DIR>/references/api-format.md
library: <APIS>/INDEX.md
api_sources: <the APIs the Trace called, absolute .mjs paths; or "none called by this Trace; the tested APIs are <paths> (documentation reference only)">
site_knowledge: <LIBRARY>/site.md
task: <task line>
trace: <cell trace>
verdict: <OUT>/iter_<n>/judge-verdict.json
reply_dir: <OUT>/iter_<n>/reply
```

4. After each role: save/validate the reply
```
$TOOL role-reply <role trace files in order> > OUT/iter_<n>/<role>-reply.json
python3 -c "import json;d=json.load(open('...'));print('problems:',d.get('problems'))"
$TOOL trace-audit <role trace> --site $SITE
```
Iteration-6 files for the running Tester: OUT/iter_6/tester-reply.json (valid, args {"department":"Electronics","min_reviews":5,"max_products":12}), OUT/iter_6/task.txt = `Test the API find_cheapest_reviewed_product with the arguments {"department": "Electronics", "min_reviews": 5, "max_products": 12}`, OUT/iter_6/is_test=1.

5. Practice cell: `bash <scratchpad>/run_cell.sh <n> <taskfile>` with run_in_background, then wait (~3–4 min; one iteration took ~5). It prints cell exit, session id, the last 1500 chars of the Target's text, library-unchanged, state-diff, trace path, trace-audit. Tasks are never scored.
   - Cell launcher inside run_cell.sh: `penguin run --message "Read README.md in the current Workspace and complete the task exactly as specified there." --provider penguin-go --model-id deepseek-flash --project-id default_project --agent-id sw_target --workspace <abs ws> --thinking medium --approve allow-all --json`.
6. Update:
   - **Test iteration that passed**: confirm from the cell trace that the Target ran `node .../apis/<name>.mjs --args '<exact args>'` and its output printed `{"ok":true,...}` (inspect with a small python loop over model_msg/tool_call records; grep for `apis/`). Then `$TOOL tested $APIS <name> iter_<n>` and `bash publish.sh <n>` (index, version bump, snapshot, OUT/library copy). Implementation/API version unchanged.
   - **Anything else**: Judge → success means Synthesiser → for each returned .mjs: copy to OUT/iter_<n>/candidates/ then APIS, `$TOOL check APIS/<name>.mjs`; on problems remove the file (restore nothing if new) and `input_subagent` the same Synthesiser with the code + problems, up to 10 attempts, then drop and record. On pass `$TOOL register $APIS <name> iter_<n>`. Then site.md: only replace LIBRARY/site.md if no section heading was lost (compare `grep '^#\+ '`). Then `bash publish.sh <n>`. Failed attempt → nothing published.
   - Update OUT/state.yaml (next_iteration, phase, state_version, skill_version, library_fingerprint, published list, stopped: null).
7. Stops (report them, never publish partial): browser unavailable, integrity check failure, version_changed, runtime mismatch, Target edit to State, a role that drove the site or executed a candidate, a case/rubric/score entering role context.

## Known, recurring friction (handle without changing the method)
- Roles very often wrap their JSON in ```json fences or add a sentence → `role-reply` returns `problems: ["The final assistant text must be exactly one JSON object"]`. Fix: one `input_subagent` to that same role: "Your reply must be exactly one JSON object and nothing else: no Markdown code fences, no prose before or after. Resend the same JSON object you produced, unchanged, as the only content of your final message." Then re-run role-reply. This has happened for every role at least once; record each as an extra model request (cost).
- Never answer a role with a tool call that is not `input_subagent` for that role (an accidental `exec_command`-shaped call happened once; the synthesiser id ca0ab7c3 was never launched — do not use it).
- `bash $SP/iter_begin.sh` fails (SP unset) — always use the absolute path.
- The Target may invent its own fetch() inside `penguin browser exec` (same origin) — that is allowed by trace-audit; there is no other-site access so far.
- Target cells have used between 7 and 47 tool calls; the 10-action limit is an instruction the Target mostly respects (iter_0 reported 7 actions, iter_2 4, iter_4 4, iter_5 8). Note none exceeded the browser-action count materially; if a cell's own message admits more than 10 browser actions, report it.

## After iteration 39
Freeze the library (no proposal/synthesis/write), keep the final State, ensure snapshot for the final version exists, then write the final report per the checklist in the other hand-off file. Nothing is measured (no Benchmark) — state that plainly; no scoreboard write; no site reset needed.

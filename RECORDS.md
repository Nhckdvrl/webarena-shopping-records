# webarena-shopping 0.1.0: verification and baseline records

Harbor job directories of every run on the community CPU server (16 cores, 62 GB, Docker 29.10.1,
Harbor 0.23.0), 2026-12-09 UTC, with paths, user and host names, keys, tokens and cookies removed by
`scripts/scrub_records.py` (every `.json` file and `.jsonl` line re-parsed afterwards). The store
image and its database are not here.

- Code the runs used: `main` at `36acf879aa6e6dda7286aed40edd13bc4b9a2ebf` (the tasks under
  `tasks/` and `reverse/` as committed there). The next commit, `af31c0f`, changes only the trace
  audit's HTTP-client rule (see below) and adds scripts.
- Agent: PenguinHarness 0.2.21, no plugins, PenguinAgent from `Prism-Shadow/penguin-harness-benchmark`
  `agents/` at `f6e09be9f30e98655ebd670d1e1c3b80ada05c1f` with one change: the server-ready wait in
  `run.sh` raised from 30 s to 60 s (in effect from 15:22 UTC; the trials before it used 30 s).
- Model: `penguin-go/deepseek-flash` (Penguin Go gateway, `client_type = "mmsp"`), thinking `medium`,
  `run_timeout=task` (900 s of the 1110 s agent timeout). Called 2026-12-09 13:45 – 23:25 UTC.

## Layout

```
records/
  oracle-all/            first oracle attempt: 38 of 40 failed creating Docker networks (the host's
                         address pools were full); not a benchmark result
  smoke-oracle/          2-task oracle smoke run
  oracle-40/             oracle, 40 tasks: 40 x 1.0
  nop-40/, nop-285-retry/  nop, 40 tasks: 39 x 0.0 and one verifier timeout (then 300 s), rerun: 0.0
  reverse/               the 5 reverse tests (invalid x 3, evaluation_error, environment failure)
  dry-run/               PenguinAgent, shopping-141 and shopping-158 x 1
  aborted/               the first, serial baseline attempt, stopped after 2 trials
  base-test-r1..r3/      the three test runs, 30 tasks each
  base-train-r1/         the train run, 10 tasks
  *-retry/               reruns of the trials that ended in evaluation_error
  *.log, baseline.log    job logs; baseline.log has the gateway balance every 5 minutes
  summaries/
    baseline.md / .json  per-task scores per run, run means, mean ± SD (each slot: the run's own
                         trial, or after an evaluation_error the rerun's)
    model-trials.csv/.json  one row per PenguinAgent trial (113: baseline, reruns, dry run, aborted)
    verification.csv/.json  oracle, nop and reverse trials
    reaudit.json         the trace audit re-run with the fixed rule over every finished trial
    gateway-vs-trials.txt  gateway spend against the trials' own token cost over time
    phase-durations.txt  environment, agent setup, agent, verifier and total time per trial
```

Each trial directory keeps Harbor's layout: `result.json`, `agent/` (the PenguinAgent outcome,
cost by model and by session, install record, `penguin/traces/` with the Agent's Trace, the
server log), `verifier/` (`webarena_metrics.json` with every check, `reward.txt` when scored).

## Results

| | run 1 | run 2 | run 3 | mean ± SD of the run means |
|---|---|---|---|---|
| test (30 tasks) | 0.5667 | 0.5667 | 0.6000 | 0.5778 ± 0.0192 |
| train (10 tasks) | 0.6000 | | | 0.6000 |

Nine trials ended in `evaluation_error` (the PenguinHarness server in the Agent's container was not
ready in time; no model request was made); each was rerun once and every rerun scored. 100 slots,
100 valid scores; every scored trial passed the environment, trace-audit and store-state checks.
Model use of the 109 baseline trials: 3,170 requests, 79.1 M tokens, CNY 10.24 at the catalog price
(all in the off-peak half-price window).

## Notes

- **Trace audit fix.** The rule for "reads the store without `penguin browser`" counted
  `urllib.parse.quote` inside a `penguin browser open` command as a store read: 14 records in
  `base-test-r3/shopping-158__kj6FNN6` and 1 in `base-test-r3-retry/shopping-227__5ZoRDni`. The rule
  only records, it never invalidates; both scores stand. `summaries/reaudit.json`: with the fixed
  rule no trial has a violation and every other audit field is unchanged. The records themselves
  are left as the verifier wrote them.
- **`base-test-r3/shopping-279__D7smd7K/agent/penguin-run.json` is not JSON** as written by the
  adapter: the Agent ran `rm -rf` in its scratchpad, which the default command policy asks about;
  the headless run denied it, but the prompt text `? Approve this tool call? [Y/n]` landed in front
  of the JSON on the same line, so the adapter recorded the outcome as `error` instead of `running`
  (the run hit its 900 s limit). The verifier scored the trial normally (0, no answer).
- **Gateway balance.** From the baseline's start to its end the account balance fell by CNY 23.63,
  CNY 13.39 more than the trials' recorded tokens cost. The difference accrued only between about
  16:30 and 21:09 UTC (`summaries/gateway-vs-trials.txt`); before and after, including the dry run,
  the train run and all reruns, the gateway charge matches the trials' cost to the fen. The balance
  belongs to the account, not to the key, and no other process on the server used the gateway.

## SkillWeaver (#137), 2026-12-10 – 2026-12-11

Same server, Harbor, PenguinHarness 0.2.21, PenguinAgent (with the 60 s server-ready wait), model
`penguin-go/deepseek-flash`, thinking `medium` and `run_timeout=task` as the baseline. Model calls
2026-12-10 00:12 UTC – 2026-12-11 02:28 UTC. Code: `main` at `5412ab3` (the RFC-0002 files from `a0875fc`) (`practice/`, `skillweaver/`;
the tasks under `practice/tasks/` and `skillweaver/tasks/` are the ones that ran, byte for byte).
Plugin: `skillweaver-rsi-toolkit` 0.1.0, tarball SHA-256
`af5e84e34df9680b559b11a95752c9ba240c610ac6d70e8ffa9d6b9d00e884a4`.

```
records/
  practice-preflight/    the practice task with a stand-in agent step (no model call)
  aborted/practice-dry-2-go-ahead-flags/  first 2-iteration dry run: the go-ahead turn was refused
                         (`penguin run --session` takes no --provider / --model-id)
  practice-dry-2/        the 2-iteration dry run that worked
  aborted/practice-40-approval-stall/  first 40-iteration run, stopped by hand at iteration 1 after
                         a sub-session's command approval waited ~1 h for a client a headless run
                         does not have; aborted/practice-40-approval-stall.guard.log
  practice-40/           the 40-iteration practice; agent/practice/ holds the controller's scratchpad
                         (state.yaml, iter_0..iter_39 with tasks, Judge verdicts, tests), the Target's
                         library (library-sw_target/) and its State; snapshots are binary and not
                         here (v1 SHA-256 b9edfbdbe56e770f3c244f06b7f78cb22b25ee9e3a1c0598561f18bda4ef2f02,
                         v33 SHA-256 84efb24ceb097b1521039fb2b75ffd37b6970e020315eac861271caae23c9a10)
  practice-40.guard.log, practice-balance.log  the budget guard (own MMSP cost every 5 min) and
                         the gateway balance (the account is shared, so only logged)
  m137/                  the measurement: m137-r<run>-<h1|final>-<task>[-rerun1]/, measure.log
  summaries/m137.md / .json  per-cell scores, run means, the ledger of reruns and re-audits, API
                         calls per final cell, tokens, cost (MMSP and catalog), Agent time
rfc0002-137/webarena-shopping/  the two RFC-0002 experiments (H1 and final): meta_info.yaml,
                         test/attempt-1..3.yaml, test/summary.yaml
```

| | run 1 | run 2 | run 3 | mean ± SD of the run means |
|---|---|---|---|---|
| H1 (v1, empty library) | 0.6000 | 0.5333 | 0.5667 | 0.5667 ± 0.0334 |
| final (v33, 22 APIs) | 0.6000 | 0.6000 | 0.6333 | 0.6111 ± 0.0192 |

188 attempts for 180 cells. Reruns (`-rerun1`): 6 `evaluation_error` (browser never paired on the
busy host) and 2 trials Harbor refused to start (its egress-control kernel probe timed out under
load, so it rejected the allowlisted task; no Agent ran). Re-audited: m137-r3-final-shopping-158
(raw score 0) and m137-r3-final-shopping-284 (raw score 1) were flagged for `/handoff`, which in both
Traces occurs only inside PenguinHarness's context-compaction folder
`<scratchpad>/<session>/handoff/` (5 and 6 times); with the root-only rule of `5412ab3` nothing is
left and the raw score stands. Paired: final better in 7 cells, worse in 3, same in 80.

Model use (MMSP list price, CNY 1 / 4 / 0.02 per M input / output / cache read): practice 2,986
requests, 148.1 M tokens, CNY 20.97; measurement H1 2,763 requests, 59.6 M tokens, CNY 8.15; final
2,732 requests, 172.9 M tokens, CNY 16.42; dry runs and the stopped run CNY 2.87. #137 in all CNY
48.42 (USD 6.92 at 7 CNY per USD).


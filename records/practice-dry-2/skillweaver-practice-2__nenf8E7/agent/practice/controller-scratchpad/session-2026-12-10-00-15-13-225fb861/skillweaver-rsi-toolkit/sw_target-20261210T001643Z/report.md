# SkillWeaver practice run — sw_target on One Stop Market

**Nothing was measured.** No `benchmark_id` was given, so no Benchmark, no H1/final score, `runs: 0`.
This run reports the practice log and the learned library only.

## Run

- Site: `http://localhost:7770` (One Stop Market, sandboxed WebArena store), `live_site: false`.
- Target: agent `sw_target`, created for this run with the `browser-automation` plugin only.
- Settings: `iterations: 2`, `test_probability: 0.5`, `max_actions: 10`, return home every iteration.
- Runtime: `penguin-go` / `deepseek-flash` / thinking `medium` for the Target; roles on `penguin-go` / `deepseek-flash`.
- Budget against plan: 2/2 practice cells, 2/2 Proposer sessions (+2 single format corrections counted as extra model requests), 2/2 Judge sessions, 2/2 Synthesiser sessions (+1 regeneration request in iteration 1). 0 Benchmark cells (2×C×R = 0). No stop condition fired; no iteration was retried.

## H1 → final

| | H1 | final |
|---|---|---|
| State version | 1 | 3 |
| library version | 2026.12.10.1 | 2026.12.10.3 |
| state fingerprint | 5d25ebf5bae9f9f602e770ed7611c257f32e1123aac9496b3b42335632c26fa7 | de305fbcadbb4bf2ae6b5c8677122e403ff7b06d453ed6aa4227579caf5fbad2 |
| library fingerprint | 46713c8ee78d5b7424be7c47dcfcada7bc9e32e671501c7a054c22f1fd9a68f3 | 853983cdd5aced386f5a1bafbad34f2ac97d17c1325cbf069a7a692365353f10 |

Snapshots `agents/sw_target/snapshots/v1..v3.tar.gz`, each unpacked into an empty directory and compared
with the State it represents (`diff -r --exclude=.vault.toml`): identical.

## Final library (`agents/sw_target/agent_state/skills/skillweaver-apis`)

| API | Signature | Version | Tests |
|---|---|---|---|
| `add_cheapest_products` | `(keyword: string, count?: number, max_price?: number)` | 1 | 0 (untested) |
| `add_product_to_cart` | `(product_name: string, quantity?: number)` | 1 | 0 (untested) |
| `search_products_by_price` | `(keyword: string, category?: string, max_price?: number, min_price?: number, sort_direction?: string)` | 2 | 0 (untested) |

Usage logs:

- `add_cheapest_products` — iter_0 hand run: 'stuffing' cheapest first put $4.99, $4.99, $5.00 … on top,
  the two $4.99 products were the two cheapest under $15, and the cart subtotal rose $355.41 → $360.40.
- `add_product_to_cart` — iter_0 hand run: the configurable swimsuit first failed with "required
  option(s) weren't entered", then was posted with its first Color/Size values and listed at $4.99; the
  simple 'Anti-Stuffing Cream' answered HTTP 200 to the add and appeared at $4.99.
- `search_products_by_price` — iter_0 hand run (288 cards / 100 ≤ $15 over 8 pages); iter_1: category
  'Grocery & Gourmet Food' resolved from the facet link (`cat=14`), 252 distinct products over 8 pages,
  67 at ≤ $15 from $5.00 to $14.99, and the earlier 288/100 count superseded (cards ≠ toolbar total);
  iter_1 fix_1: the first browser call was rewritten inline as `browser.open("/catalogsearch/result/index/?q=" + …)`.

`site.md` grew from 7 sections to the same 7 sections with added detail (search totals, `data-price-amount`,
card-vs-product count, facet label/count split, category id table, the $15 price gap). No section was lost;
`INDEX.md` rebuilt, `library.json` carries three APIs, runtime byte-identical to the shipped
`skillweaver-api.mjs`. No API was dropped: the one rejected candidate was the same file, fixed on its
second attempt.

## Practice log

**Iteration 0 — explore** (`u = 0.9478`; empty library, so no test was possible).
Task: *Search 'stuffing', keep prices ≤ $15, sort cheapest first, add the two cheapest to the cart.*
Cell session `session-2026-12-10-00-18-26-7c04eba6`, 27 tool calls (20 browser-acting, over the
10-action instruction — the Judge recorded it as procedural only). `state-diff` empty, library digest
unchanged during the cell, `trace-audit` no other hosts. Judge: **success**. Published
`add_cheapest_products`, `add_product_to_cart`, `search_products_by_price` (+`site.md`) → State v2,
library `2026.12.10.2`.

**Iteration 1 — explore** (`u = 0.8015`; `pick-test` offered `add_cheapest_products`, utility 7, but
u ≥ 0.5 keeps exploring).
Task: *Search 'stuffing' in Grocery & Gourmet Food, cheapest first, list every match ≤ $15.*
Cell session `session-2026-12-10-00-32-09-4e89a99c`, 20 tool calls (6 browser-acting, within the limit),
produced `results.md`/`results.csv` with 67 rows. `state-diff` empty, library untouched during the cell,
`trace-audit` clean. Judge: **success**. Synthesiser returned a new `search_products_by_price` (optional
`category`, `reported_total`) and a fuller `site.md`. The first candidate failed the code check (its first
browser call used a computed path); the same Synthesiser was given the problems once and its second file
passed → `search_products_by_price` v2 (untested), `site.md` replaced → State v3, library `2026.12.10.3`.

Neither cell called an API: both read `INDEX.md` and `site.md`, and iteration 1 also read the
`search_products_by_price` source; a read is not a use.

## Cost (session token totals from the Traces)

| Role / cell | Session | cache_read | cache_write | output | total |
|---|---|---|---|---|---|
| iter 0 cell | `…00-18-26-7c04eba6` | 372,224 | 22,746 | 17,667 | 412,637 |
| iter 0 Proposer | `…00-17-43-fc7440d6` | 38,528 | 7,733 | 2,737 | 48,998 |
| iter 0 Judge | `…00-22-28-428d8c1a` | 114,432 | 35,706 | 10,103 | 160,241 |
| iter 0 Synthesiser | `…00-23-47-c2473fad` | 1,772,032 | 73,118 | 66,624 | 1,911,774 |
| iter 1 cell | `…00-32-09-4e89a99c` | 320,128 | 23,790 | 11,142 | 355,060 |
| iter 1 Proposer | `…00-30-46-2ca73a5a` | 44,544 | 12,798 | 9,983 | 67,325 |
| iter 1 Judge | `…00-34-06-bad838de` | 158,464 | 27,393 | 5,937 | 191,794 |
| iter 1 Synthesiser (incl. the one regeneration) | `…00-35-07-dc0abc4b` | 1,203,712 | 69,618 | 45,359 | 1,318,689 |
| Controller (this run) | `session-2026-12-10-00-15-13-225fb861` | 8,049,024 | 163,250 | 64,222 | 8,276,496 |

Roles and cells together: 4,466,518 tokens. No contaminated output was discarded.

## Enforced at run time vs instruction only

Checked by the toolkit at run time: the library fingerprint (unchanged during a cell), the State
fingerprints around practice, `trace-audit` for off-site hosts and forbidden names, `verify-runtime`, and
the code check on every candidate before it is registered.

Instruction only: role scope, the ban on direct network access (`curl`/`wget`/HTTP clients), live-site
safety rules, the 10-action limit (iteration 0 exceeded it, and it was not prevented), and the Target's
duty to keep State read-only during a cell — `state-diff` detects a violation afterwards but does not
prevent it. The code check is a quality gate, not a sandbox: an API runs with the Target's own rights.

## Source and adaptations

[SkillWeaver](https://arxiv.org/abs/2504.07079), Zheng et al. 2025, repository
[OSU-NLP-Group/SkillWeaver](https://github.com/OSU-NLP-Group/SkillWeaver) at revision
`f2a63d65d0f6ff46ac30e817cede8797f8f25b97`. This is not a reproduction of the paper's WebArena numbers.

Adaptations: APIs are Node scripts over `penguin browser`, not Playwright Python; the agent is the Target
with its own tools, not upstream's code-generating agent, and the 10-action limit is an instruction; the
Target picks APIs by reading `INDEX.md`, not through upstream's retrieval call; the success checker is an
agent Judge on the Trace plus, when one could be taken, the final screenshot, where the paper's reward
model also sees a screenshot per step; the Proposer and Tester see a screenshot only when the browser could
render one — both iterations the roles got the page text and a PNG, but the browser had been returned home
first, so that PNG is the store's home page and carried no task evidence; exploration is sequential, one attempt per
iteration; the paper's information-seeking proposals and scraping prompts (§2.1, Appendix A.7) are not
used, as `explore.py` at this revision does not load them; upstream repairs a failing locator inside the
call (`allow_recovery`) and feeds those repairs to the update, while here the Target works around a failing
call with its own tools and the Synthesiser updates the API from that Trace.

## Records

`experiment.yaml`, `state.yaml`, `library/v2`, `library/v3`, `iter_0/`, `iter_1/` (choice, practice README,
page text and PNG, Proposer request and reply, Judge request and verdict, Synthesiser reply, candidates,
checks, fingerprints) — all beside this file. Traces: `agents/sw_target/traces/2026-12-10/` (cells) and
`agents/sw_controller/traces/2026-12-10/` (roles and controller).

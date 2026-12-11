# Verified findings about the `penguin browser exec` page-script evaluator (2026-12-10)

All probes were run directly by the controller in `/opt/penguin-bench` with `timeout 120 penguin browser exec '<script>'`, while the library was frozen between cells.

## The rule
The exec wrapper treats a page script as an **async function** only when the script's **last non-empty line starts with `return`** — and, as probe A shows, only when that trailing `return` is a **single line**. Otherwise the body is `eval`'d as a plain (non-async) script, where a top-level `await` is a `SyntaxError`.

## Probes
| probe | script shape | result |
|---|---|---|
| A | `return JSON.stringify({a:1,` / `b:2});` (multi-line return, no await) | **failed** `SyntaxError: Unexpected identifier 'b'` |
| B | `(await f()).doc` + **single-line** return | success |
| C | statement `await` + single-line return | success |
| D | `(await f()).doc`, no return at all | **failed** `SyntaxError: Unexpected identifier 'f'` |
| E | statement `await`, no return at all | success (still ran async! `return: 7`) |
| G | statement `await` + **multi-line** trailing return | success |
| H | `(await f()).doc` + **multi-line** trailing return | **failed** `SyntaxError: Unexpected identifier 'f'` ← the broken API's exact shape |
| I | `(await f()).doc` + **single-line** trailing return | success |

## Conclusion
- The breaking combination is a parenthesised `await` **together with** a trailing `return` that spans lines (D and H fail; I passes).
- Moving the trailing `return` onto one line fixes the same code (I vs H).
- `add_cheapest_department_products_within_budget` v1 has exactly shape H: its walk script ends `return JSON.stringify({ … });` spanning ~10 lines, with `const cartBefore = readRows((await load("/checkout/cart")).doc);` inside. It failed 5 times (iter_21, 23, 26, 27, 28) with `{"ok":false,"error":"penguin browser exec failed: SyntaxError: Unexpected identifier 'load'"}`.
- `node --check` accepts this script; only the browser-exec evaluator rejects it. That is why the code checker (`TOOL check`) cannot catch it.
- Iteration 28's Target (session-2026-12-10-09-53-48-2beaa61e) independently reached the same conclusion; iteration 26's Target (09-38-38-eff1aec0) had established that Node accepts what the evaluator rejects.

## How to use this in later iterations
Before registering any Synthesiser output, check every page-script template:
1. `grep -n '(await ' <api>.mjs` — any hit is a risk.
2. For each template literal that starts with `return \``, find the last non-empty line before the closing `;` and confirm it is a **single-line** `return JSON.stringify({...});`.
3. If a script with `await` ends with a multi-line return, tell the Synthesiser to make the trailing return one line — do not repair the file yourself.

`add_cheapest_rated_products_by_department` (iter_30) was checked this way and is safe.

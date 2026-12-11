import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "trim_cart_to_subtotal_cap",
  description:
    "Delete shopping-cart line items from the dearest unit price downwards until the cart's own Subtotal is at or " +
    "below a cap, then report every row removed with its title, quantity, option values and line subtotal, the rows " +
    "left behind, why the walk stopped, and the cart page read back afterwards with its remaining rows, Subtotal, " +
    "Shipping and Order Total. The procedure is the cart page's own delete route applied one row at a time in price " +
    "order: /checkout/cart is opened, its tr.item-info rows are read for each row's title, quantity, option values, " +
    "unit price, line subtotal and cart number (the number in the quantity field's name, cart[598][qty]) together " +
    "with the session form_key and the Summary block; the rows are ordered by unit price from dearest to cheapest; " +
    "and each is posted to /checkout/cart/delete with form_key, its cart number and cart[<n>][qty] = 0, the cart's " +
    "Subtotal being measured after each delete from the server-rendered rows of the delete response, until the first " +
    "removal that brings it to the cap. `keep_title_contains` names a row that must survive: it is taken out of the " +
    "walk before anything is deleted, so it is neither removed nor available to bring the Subtotal down. Unexpected " +
    "but normal: the walk cannot stop between rows, so a removal that overshoots the cap is kept — one observed walk " +
    "read $20.98 after five deletes, still above a $20.00 cap, and went on to remove a $2.62 row that took the " +
    "Subtotal to $18.36. A row disappears whole however many units it holds, and the ordering key is the unit price " +
    "rather than the line subtotal, so a two-unit row is judged by what a single unit costs; equal unit prices are " +
    "broken by the larger line subtotal and then by the cart's own row order, and a row whose unit price cannot be " +
    "read is walked last. The cart's Subtotal is the sum of its line subtotals (verified to the cent on a 14-row " +
    "$68.44 cart), which is why the running figure is measured from the remaining rows of each delete response: a " +
    "fetched cart page carries its line-item rows but not the Summary block, whose #cart-totals holds only the " +
    "totals component's configuration, so the printed totals are read from the live page at the end and never from " +
    "the delete responses. A delete answers with the cart page again and its message area still prints the earlier " +
    "'You added …' notices, so a removal is confirmed by that page no longer listing the row's cart number; a row " +
    "still present after one retry ends the walk with stopped_because 'delete_failed' instead of being assumed gone, " +
    "and a row whose quantity field carries no cart number cannot be addressed at all and is reported as " +
    "'unaddressable'. Shipping is not a constant despite its 'Flat Rate - Fixed' label (it read $75.00 on a $68.44 " +
    "cart and $45.00 on $18.36), so it and the Order Total are read back rather than computed. An emptied cart page " +
    "carries no line-item table and no Summary block at all, so its totals come back as empty strings rather than as '$0.00'.",
  params: {
    subtotal_cap: {
      type: "number",
      description:
        "Highest cart Subtotal allowed once the walk is done, in the store's currency units, for example 20 for " +
        "$20.00. The cart's own Subtotal is compared with it after every removal, and a Subtotal already at or below " +
        "it means nothing is removed.",
    },
    keep_title_contains: {
      type: "string",
      optional: true,
      description:
        "Text a line item's title must contain to be LEFT in the cart and never removed, matched without regard to " +
        "case, for example 'Stove Top'; every matching row is excluded from the walk whatever its price. Leave it " +
        "out when every row may go.",
    },
  },
  returns:
    "{subtotal_cap, keep_title_contains, before_count, subtotal_before, subtotal_before_value, before: [{name, " +
    "quantity, variant, price, price_value, subtotal, subtotal_value, protected}], walk_order: [{rank, name, " +
    "quantity, variant, price_value, subtotal, subtotal_value, outcome}], removed: [{rank, name, quantity, " +
    "variant, price_value, subtotal, subtotal_value, status, subtotal_after}], removed_count, removed_subtotal_value, " +
    "protected: [{name, quantity, variant, subtotal, subtotal_value}], delete_failures: [{name, status, attempts}], " +
    "stopped_because, stopped_at, subtotal_after_removals, cart: [{name, quantity, variant, price, subtotal}], " +
    "cart_count, protected_present, totals: {subtotal, shipping, order_total}, subtotal_after_value, within_cap} — " +
    "`before` is the cart as it was found, in cart order, with `price`/`subtotal` the row's own currency strings, " +
    "`price_value`/`subtotal_value` the same as numbers (null when unreadable) and `protected` true for a row " +
    "`keep_title_contains` shielded. `walk_order` is every row in the order the walk considered it, rank 1 the " +
    "dearest unit price, with `outcome` one of 'removed', 'protected', 'unaddressable' (no cart number), " +
    "'delete_failed' or 'not_needed' (behind the row that reached the cap). `removed` lists the rows actually " +
    "deleted, in the order they went, each with its `rank` in the walk, the `subtotal` it carried, the HTTP `status` " +
    "of its delete and `subtotal_after`, the cart's Subtotal as measured from the delete response's remaining rows. " +
    "`removed_count` and `removed_subtotal_value` total them, and `protected` lists the shielded rows that were left " +
    "alone. `stopped_because` is 'already_within_cap' (nothing was removed), 'cap_reached' (a removal took the " +
    "Subtotal to the cap), 'removable_rows_exhausted' (every row the call was allowed to remove is gone and the " +
    "Subtotal is still above the cap, so only shielded or unaddressable rows remain) or 'delete_failed', and " +
    "`stopped_at` names the deletion that reached the cap ({name, price_value, subtotal, subtotal_after}) or is " +
    "null. `subtotal_after_removals` is the last measured Subtotal from the delete responses (the figure before any " +
    "removal when nothing was deleted). `cart`, `cart_count`, `totals` and `subtotal_after_value` come from the live " +
    "cart page reopened after the walk, `protected_present` names the shielded rows still on it and `within_cap` is " +
    "true only when that page's own Subtotal is at or below `subtotal_cap`.",
  usage_log: [
    "iter_38: the cart page held 14 rows at one unit each except a two-unit GPS tracker SIM kit, with Subtotal " +
      "$68.44, Shipping (Flat Rate - Fixed) $75.00 and Order Total $143.44, exactly the sum of the fourteen line " +
      "subtotals ($0.24 + $1.01 + $4.74 + $1.32 + $1.39 + $1.59 + $11.57 + $11.57 + $11.58 + $2.34 + $2.62 + $1.98 + " +
      "$8.49 + $8.00). With subtotal_cap 20 and keep_title_contains 'Stove Top' the walk went $11.58 (strobe siren) " +
      "-> $11.57 (12 PCS 50ML soft tubes) -> $11.57 (Quiksilver Molokai sandal) -> $8.00 (light pink sprinkle mix) " +
      "-> $4.74 (Hirsh file cabinet), which measured $20.98 and was still above the cap, so it continued -> $2.62 " +
      "(Paleo Verde green coffee), measured $18.36, and stopped there.",
    "iter_38: the $8.49 Stove Top Turkey Stuffing Mix (option 'Size / 12 Ounce (Pack of 1)') was the fifth-dearest " +
      "row and was shielded, not removed: the walk stepped over it between the $11.57 sandal and the $8.00 sprinkle " +
      "mix, so the row that would otherwise have been the fourth deletion stayed on the cart and the walk had to " +
      "reach the $2.62 row to come down to the cap — shielding a row changes both the set of rows removed and how " +
      "many deletes the walk takes.",
    "iter_38: the two $11.57 rows tied on unit price and line subtotal, and the cart's own order decided them (the " +
      "tubes row stood before the sandal row); the two-unit row was judged by its $0.99 unit price and, had it been " +
      "reached, would have left whole at both units, its $1.98 line subtotal being what the Subtotal loses.",
    "iter_38: each of the six deletes answered 200 with the cart page and the deleted row's cart number absent, the " +
      "remaining rows counting down 13, 12, 11, 10, 9, 8; the delete responses carry no Summary block, so the " +
      "running Subtotal came from their line subtotals ($68.44 less $50.08 = $18.36), which the live cart page " +
      "confirmed to the cent.",
    "iter_38: the reopened cart page then held 8 rows (the two-unit SIM kit still at 2 units), Subtotal $18.36, " +
      "Shipping (Flat Rate - Fixed) $45.00 and Order Total $63.36 — the shipping charge moved from $75.00 to $45.00 " +
      "with the cart's value, so both figures were read back rather than computed, and the Stove Top row was still " +
      "listed among the eight.",
  ],
};

const CART_READY =
  '(function(){var m=document.querySelector("div.column.main");' +
  'if(!m) return false;' +
  'if(m.querySelectorAll("tr.item-info").length>0) return true;' +
  'return m.textContent.indexOf("You have no items in your shopping cart")!==-1;})()';

function readScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const rows = [];
const trs = document.querySelectorAll("div.column.main tr.item-info");
for (let i = 0; i < trs.length; i = i + 1) {
  const tr = trs[i];
  const nameEl = tr.querySelector(".product-item-name");
  const qtyEl = tr.querySelector("input.qty");
  let id = "";
  const idField = tr.querySelector('input[name^="cart["]');
  const nameAttr = idField ? idField.getAttribute("name") : "";
  if (nameAttr) {
    const found = nameAttr.match(/cart\\[(\\d+)\\]/);
    if (found) id = found[1];
  }
  const options = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
  const parts = [];
  for (let j = 0; j < options.length; j = j + 1) {
    const text = norm(options[j].textContent);
    if (options[j].tagName === "DT" || parts.length === 0) parts.push(text);
    else parts.push(parts.pop() + " / " + text);
  }
  const unitEl = tr.querySelector(".cart-price .price");
  let subEl = tr.querySelector(".subtotal .price");
  if (!subEl) subEl = tr.querySelector(".price");
  rows.push({
    id: id,
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(unitEl ? unitEl.textContent : ""),
    subtotal: norm(subEl ? subEl.textContent : "")
  });
}
const formKeyEl = document.querySelector('input[name="form_key"]');
const totals = { subtotal: "", shipping: "", order_total: "" };
const totalRows = document.querySelectorAll("#cart-totals tr");
for (let i = 0; i < totalRows.length; i = i + 1) {
  const row = totalRows[i];
  const labelEl = row.querySelector("th, .mark");
  let amountEl = row.querySelector(".amount .price");
  if (!amountEl) amountEl = row.querySelector(".price");
  if (!labelEl || !amountEl) continue;
  const label = norm(labelEl.textContent).toLowerCase();
  const value = norm(amountEl.textContent);
  if (!/[0-9]/.test(value)) continue;
  if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
  else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
  else if (label.indexOf("shipping") !== -1) totals.shipping = value;
}
return JSON.stringify({ rows: rows, totals: totals, form_key: <redacted> ? formKeyEl.value : "" });
`;
}

function deleteScript(targets, capCents) {
  return `
const targets = ${JSON.stringify(targets)};
const capCents = ${Number(capCents)};
const parseCents = function (text) {
  const raw = String(text === null || text === undefined ? "" : text).replace(/,/g, "");
  const found = raw.match(/\\d+(\\.\\d+)?/);
  if (!found) return null;
  return Math.round(Number(found[0]) * 100);
};
const readRows = function (doc) {
  const rows = [];
  const trs = doc.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    const field = tr.querySelector('input[name^="cart["]');
    const attr = field ? field.getAttribute("name") : "";
    const found = attr ? attr.match(/cart\\[(\\d+)\\]/) : null;
    let subEl = tr.querySelector(".subtotal .price");
    if (!subEl) subEl = tr.querySelector(".price");
    rows.push({ id: found ? found[1] : "", cents: subEl ? parseCents(subEl.textContent) : null });
  }
  return rows;
};
const sumCents = function (rows) {
  let total = 0;
  for (let i = 0; i < rows.length; i = i + 1) {
    if (typeof rows[i].cents !== "number") return null;
    total = total + rows[i].cents;
  }
  return total;
};
const formKeyEl = document.querySelector('input[name="form_key"]');
const formKey = formKeyEl ? formKeyEl.value : "";
const removed = [];
const failures = [];
let stop = false;
for (let i = 0; i < targets.length; i = i + 1) {
  if (stop) break;
  const target = targets[i];
  let status = 0;
  let attempts = 0;
  let still = true;
  let rowsLeft = null;
  let subtotalCents = null;
  while (attempts < 2 && still) {
    attempts = attempts + 1;
    const body = new URLSearchParams();
    body.append("form_key", formKey);
    body.append("id", target.id);
    body.append("cart[" + target.id + "][qty]", "0");
    const response = await fetch("/checkout/cart/delete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    status = response.status;
    const text = await response.text();
    const after = readRows(new DOMParser().parseFromString(text, "text/html"));
    let present = false;
    for (let j = 0; j < after.length; j = j + 1) {
      if (after[j].id === target.id) present = true;
    }
    still = present;
    rowsLeft = after.length;
    subtotalCents = sumCents(after);
  }
  if (still) {
    failures.push({ id: target.id, status: status, attempts: attempts });
    stop = true;
    break;
  }
  removed.push({
    id: target.id,
    status: status,
    attempts: attempts,
    rows_left: rowsLeft,
    subtotal_after_cents: subtotalCents
  });
  if (subtotalCents === null) {
    stop = true;
    break;
  }
  if (subtotalCents <= capCents) stop = true;
}
return JSON.stringify({ removed: removed, failures: failures });
`;
}

function asObject(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function cents(text) {
  const raw = String(text === null || text === undefined ? "" : text).replace(/,/g, "");
  const found = raw.match(/\d+(\.\d+)?/);
  return found ? Math.round(Number(found[0]) * 100) : null;
}

function amount(centsValue) {
  return typeof centsValue === "number" ? Number((centsValue / 100).toFixed(2)) : null;
}

function lineItem(row) {
  return {
    name: row.name,
    quantity: row.quantity,
    variant: row.variant,
    price: row.price,
    subtotal: row.subtotal,
  };
}

export async function run({ subtotal_cap, keep_title_contains }) {
  const capValue = Number(subtotal_cap);
  if (!Number.isFinite(capValue) || capValue < 0) {
    throw new Error("subtotal_cap must be a number of at least 0, for example 20 for $20.00");
  }
  const capCents = Math.round(capValue * 100);
  const keepKey = (keep_title_contains === undefined ? "" : String(keep_title_contains)).trim().toLowerCase();

  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const before = asObject(browser.exec(readScript()));

  const rows = [];
  let rowSumCents = 0;
  for (let i = 0; i < before.rows.length; i += 1) {
    const row = before.rows[i];
    const unitCents = cents(row.price);
    const lineCents = cents(row.subtotal);
    const quantity = typeof row.quantity === "number" ? row.quantity : 1;
    const rowCents =
      typeof lineCents === "number"
        ? lineCents
        : typeof unitCents === "number"
          ? unitCents * quantity
          : null;
    if (typeof rowCents === "number") rowSumCents += rowCents;
    rows.push({
      index: i,
      id: row.id,
      name: row.name,
      quantity: row.quantity,
      variant: row.variant,
      price: row.price,
      subtotal: row.subtotal,
      unit_cents: typeof unitCents === "number" ? unitCents : null,
      line_cents: rowCents,
      protected: keepKey !== "" && String(row.name).toLowerCase().indexOf(keepKey) !== -1,
    });
  }

  const summaryCents = cents(before.totals.subtotal);
  const subtotalBeforeCents = typeof summaryCents === "number" ? summaryCents : rowSumCents;

  const walk = rows.slice().sort((a, b) => {
    const au = a.unit_cents === null ? -1 : a.unit_cents;
    const bu = b.unit_cents === null ? -1 : b.unit_cents;
    if (bu !== au) return bu - au;
    const al = a.line_cents === null ? -1 : a.line_cents;
    const bl = b.line_cents === null ? -1 : b.line_cents;
    if (bl !== al) return bl - al;
    return a.index - b.index;
  });
  for (let i = 0; i < walk.length; i += 1) walk[i].rank = i + 1;

  const candidates = [];
  for (let i = 0; i < walk.length; i += 1) {
    const row = walk[i];
    if (row.protected) continue;
    if (!row.id) continue;
    candidates.push(row);
  }

  const removedRuns = [];
  const failures = [];
  if (subtotalBeforeCents > capCents && candidates.length > 0) {
    if (!before.form_key) {
      throw new Error("the cart page carried no session form key, so no line item could be deleted");
    }
    const targets = candidates.map((row) => ({ id: row.id, name: row.name }));
    const outcome = asObject(browser.exec(deleteScript(targets, capCents), { timeout: "120s" }));
    for (let i = 0; i < outcome.removed.length; i += 1) removedRuns.push(outcome.removed[i]);
    for (let i = 0; i < outcome.failures.length; i += 1) failures.push(outcome.failures[i]);
  }

  const removedById = new Map();
  for (let i = 0; i < removedRuns.length; i += 1) removedById.set(removedRuns[i].id, removedRuns[i]);
  const failedIds = new Set();
  for (let i = 0; i < failures.length; i += 1) failedIds.add(failures[i].id);

  const removed = [];
  for (let i = 0; i < removedRuns.length; i += 1) {
    const run = removedRuns[i];
    let row = null;
    for (let j = 0; j < walk.length; j += 1) {
      if (walk[j].id === run.id) row = walk[j];
    }
    removed.push({
      rank: row === null ? null : row.rank,
      name: run.name,
      quantity: row === null ? null : row.quantity,
      variant: row === null ? "" : row.variant,
      price_value: row === null ? null : amount(row.unit_cents),
      subtotal: row === null ? "" : row.subtotal,
      subtotal_value: row === null ? null : amount(row.line_cents),
      status: run.status,
      subtotal_after: amount(run.subtotal_after_cents),
    });
  }

  let removedCents = 0;
  for (let i = 0; i < removedRuns.length; i += 1) {
    for (let j = 0; j < walk.length; j += 1) {
      if (walk[j].id === removedRuns[i].id && typeof walk[j].line_cents === "number") {
        removedCents += walk[j].line_cents;
      }
    }
  }

  const walkOrder = [];
  for (let i = 0; i < walk.length; i += 1) {
    const row = walk[i];
    let outcome = "not_needed";
    if (row.protected) outcome = "protected";
    else if (!row.id) outcome = "unaddressable";
    else if (failedIds.has(row.id)) outcome = "delete_failed";
    else if (removedById.has(row.id)) outcome = "removed";
    walkOrder.push({
      rank: row.rank,
      name: row.name,
      quantity: row.quantity,
      variant: row.variant,
      price_value: amount(row.unit_cents),
      subtotal: row.subtotal,
      subtotal_value: amount(row.line_cents),
      outcome,
    });
  }

  const shielded = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (!rows[i].protected) continue;
    shielded.push({
      name: rows[i].name,
      quantity: rows[i].quantity,
      variant: rows[i].variant,
      subtotal: rows[i].subtotal,
      subtotal_value: amount(rows[i].line_cents),
    });
  }

  let stoppedBecause = null;
  if (subtotalBeforeCents <= capCents) stoppedBecause = "already_within_cap";
  else if (failures.length > 0) stoppedBecause = "delete_failed";
  else if (removedRuns.length === 0) stoppedBecause = "removable_rows_exhausted";
  else {
    const last = removedRuns[removedRuns.length - 1];
    if (last.subtotal_after_cents === null) stoppedBecause = "subtotal_unreadable";
    else if (last.subtotal_after_cents <= capCents) stoppedBecause = "cap_reached";
    else stoppedBecause = "removable_rows_exhausted";
  }

  let stoppedAt = null;
  if (stoppedBecause === "cap_reached") {
    const last = removed[removed.length - 1];
    stoppedAt = {
      name: last.name,
      price_value: last.price_value,
      subtotal: last.subtotal,
      subtotal_after: last.subtotal_after,
    };
  }

  const attemptCents =
    removedRuns.length > 0
      ? removedRuns[removedRuns.length - 1].subtotal_after_cents
      : subtotalBeforeCents;

  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const after = asObject(browser.exec(readScript()));

  const cart = [];
  const protectedPresent = [];
  for (let i = 0; i < after.rows.length; i += 1) {
    const row = after.rows[i];
    cart.push(lineItem(row));
    if (keepKey !== "" && String(row.name).toLowerCase().indexOf(keepKey) !== -1) {
      protectedPresent.push(row.name);
    }
  }
  const afterCents = cents(after.totals.subtotal);

  return {
    subtotal_cap: capValue,
    keep_title_contains: keep_title_contains === undefined ? "" : String(keep_title_contains),
    before_count: rows.length,
    subtotal_before: before.totals.subtotal,
    subtotal_before_value: amount(subtotalBeforeCents),
    before: rows.map((row) => ({
      name: row.name,
      quantity: row.quantity,
      variant: row.variant,
      price: row.price,
      price_value: amount(row.unit_cents),
      subtotal: row.subtotal,
      subtotal_value: amount(row.line_cents),
      protected: row.protected,
    })),
    walk_order: walkOrder,
    removed,
    removed_count: removed.length,
    removed_subtotal_value: amount(removedCents),
    protected: shielded,
    delete_failures: failures.map((failure) => {
      let name = "";
      for (let i = 0; i < walk.length; i += 1) {
        if (walk[i].id === failure.id) name = walk[i].name;
      }
      return { name, status: failure.status, attempts: failure.attempts };
    }),
    stopped_because: stoppedBecause,
    stopped_at: stoppedAt,
    subtotal_after_removals: amount(attemptCents),
    cart,
    cart_count: cart.length,
    protected_present: protectedPresent,
    totals: after.totals,
    subtotal_after_value: amount(afterCents),
    within_cap: typeof afterCents === "number" && afterCents <= capCents,
  };
}

runApi(import.meta.url, meta, run);

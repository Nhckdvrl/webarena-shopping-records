import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "empty_shopping_cart",
  description:
    "Delete every line item of the shopping cart and report what was removed, what is left and the cart's Summary " +
    "totals afterwards. The procedure is the cart page's own delete route: the cart page is opened, its tr.item-info " +
    "rows are read for each row's title, quantity, option values, line subtotal and cart number (the number in its " +
    "quantity field's name, cart[567][qty]), the session form_key is taken from the same page, and each row is posted " +
    "to /checkout/cart/delete with its cart number and that row's quantity set to 0. A row is identified by that cart " +
    "number and never by title, so two rows of the same product carrying different option values are removed " +
    "separately. `keep_matching` leaves in place the rows whose title holds a piece of text and removes the rest, " +
    "which is the way to empty a cart except for one's own products; without it every row goes. Unexpected but " +
    "normal: a row disappears whole however many units it holds — one observed cart's twelve rows held fifteen units " +
    "(nine at quantity 1, three at quantity 2) and emptied in twelve deletes with no remainder on the quantity-2 " +
    "rows — so rows and units are different counts and both are reported. A delete answers with the cart page again " +
    "and its message area still prints the earlier 'You added …' notices, so a removal is confirmed by that page no " +
    "longer listing the row, not by the message text. Once the last row is gone the cart page carries no line-item " +
    "table and no Summary block at all, so Subtotal, Shipping and Order Total come back as empty strings — the " +
    "Subtotal is gone rather than '$0.00' — and only the main content's 'You have no items in your shopping cart.' " +
    "sentence remains; the header mini-cart prints that same sentence even while the cart still holds rows, so it is " +
    "never evidence either way and emptiness is reported from the line-item rows. A delete that does not take effect " +
    "is retried on the next pass, up to three passes, and a row still present after them is reported in " +
    "`delete_failures` instead of failing the whole call. The totals before the deletes and those after them are read " +
    "from the opened cart page, never from a fetched copy, because the Summary block is rendered by the page's own " +
    "scripts and a fetched cart page holds only the totals component's configuration.",
  params: {
    keep_matching: {
      type: "string",
      optional: true,
      description:
        "Text a line item's title must contain to be LEFT in the cart, matched without regard to case; every other " +
        "row is removed. Leave it out to remove every line item.",
    },
  },
  returns:
    "{before: [{name, quantity, variant, subtotal}], before_count, removed: [{name, quantity, variant, subtotal}], " +
    "removed_count, removed_units, items: [{name, quantity, variant, subtotal}], item_count, empty, passes, " +
    "delete_failures: [{name, status, attempts}], totals_before: {subtotal, shipping, order_total}, totals: " +
    "{subtotal, shipping, order_total}, summary_present, cart_table_present} — `before` holds every line item the " +
    "cart held when the call began, in cart order; `removed` holds the rows actually deleted, each with the quantity " +
    "the cart held and its line subtotal, `removed_count` how many rows that was and `removed_units` the sum of their " +
    "quantities. `items` holds the line items still on the cart page at the end, in cart order (empty after a " +
    "complete emptying), `item_count` how many there are and `empty` true only when the cart page lists no line item " +
    "at all. `totals_before` and `totals` are the Summary block's currency strings as the live cart page showed them, " +
    "with an empty string for anything the block does not show — an emptied cart shows no Summary block, so all " +
    "three are empty there. `passes` is how many delete passes were run and `delete_failures` lists any row a delete " +
    "did not remove, with the HTTP status of its last attempt; `summary_present` and `cart_table_present` say " +
    "whether the final cart page carries its Summary block and its line-item table at all.",
  usage_log: [
    "iter_22: the cart page held 12 line items and 15 units (nine rows at quantity 1, three at quantity 2) with the " +
      "quantity fields named cart[567][qty] to cart[582][qty], and the live Summary read Subtotal $46.10, Shipping " +
      "(Flat Rate - Fixed) $75.00 and Order Total $121.10; all twelve deletes answered the cart page with the row " +
      "gone, and the cart page afterwards held no tr.item-info row, no line-item table and no Summary block — every " +
      "total an empty string, i.e. Subtotal gone rather than $0.00 — with its main content reading 'You have no items " +
      "in your shopping cart. Click here to continue shopping.'",
    "iter_22: the three quantity-2 rows (Sugoi 80X100 mini monocular, the wireless earbuds and the Bluetooth speaker) " +
      "disappeared whole in one delete each, so a cart's rows and its units are different counts and both matter: 12 " +
      "deletes removed 15 units, and nothing was left on any row.",
    "iter_22: the cart's titles had to be read from the page rather than assumed: the request named 15 line items and " +
      "listed products such as a Pre-baked Gingerbread House Kit Value Pack, V8 +Energy and Belle Of The Ball sprinkles " +
      "that the cart did not hold at all, while the cart held a $0.01 pair of running shoes and other cheap goods the " +
      "request never mentioned — twelve rows, fifteen units.",
    "iter_22: a fetched copy of /checkout/cart was enough to confirm each removal because the line-item rows are " +
      "server-rendered, but its #cart-totals held no Subtotal row at all, so the totals before and after were read " +
      "from the opened tab; the delete responses also kept printing earlier 'You added … to your shopping cart' " +
      "notices, which said nothing about what the cart then held.",
    "iter_22: the header mini-cart printed 'You have no items in your shopping cart.' both while the cart held twelve " +
      "rows and after it was empty, so the empty state was taken from the absence of tr.item-info rows inside " +
      "div.column.main and from that region's own sentence.",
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
const trs = document.querySelectorAll("tr.item-info");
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
  let subEl = tr.querySelector(".subtotal .price");
  if (!subEl) subEl = tr.querySelector(".price");
  rows.push({
    id: id,
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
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
return JSON.stringify({
  rows: rows,
  form_key: <redacted> ? formKeyEl.value : "",
  totals: totals,
  summary_present: !!document.querySelector("#cart-totals"),
  cart_table_present: !!document.querySelector("#shopping-cart-table")
});
`;
}

function deleteScript(targets, formKey) {
  return `
const targets = ${JSON.stringify(targets)};
const formKey = ${JSON.stringify(formKey)};
const maxPasses = 3;
const readRows = function (doc) {
  const rows = [];
  const trs = doc.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    let id = "";
    const idField = tr.querySelector('input[name^="cart["]');
    const nameAttr = idField ? idField.getAttribute("name") : "";
    if (nameAttr) {
      const found = nameAttr.match(/cart\\[(\\d+)\\]/);
      if (found) id = found[1];
    }
    rows.push({ id: id });
  }
  return rows;
};
const present = function (rows, id) {
  for (let i = 0; i < rows.length; i = i + 1) {
    if (rows[i].id === id) return true;
  }
  return false;
};
const removed = [];
const attempts = {};
const lastStatus = {};
let pending = targets.slice();
let passes = 0;
while (pending.length > 0 && passes < maxPasses) {
  passes = passes + 1;
  const retry = [];
  for (let i = 0; i < pending.length; i = i + 1) {
    const target = pending[i];
    attempts[target.id] = (attempts[target.id] || 0) + 1;
    const body = new URLSearchParams();
    body.append("form_key", formKey);
    body.append("id", target.id);
    body.append("cart[" + target.id + "][qty]", "0");
    let status = 0;
    let after = [];
    const response = await fetch("/checkout/cart/delete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    status = response.status;
    const text = await response.text();
    after = readRows(new DOMParser().parseFromString(text, "text/html"));
    lastStatus[target.id] = status;
    if (present(after, target.id)) retry.push(target);
    else removed.push(target);
  }
  pending = retry;
}
const failures = [];
for (let i = 0; i < pending.length; i = i + 1) {
  failures.push({
    name: pending[i].name,
    status: lastStatus[pending[i].id],
    attempts: attempts[pending[i].id]
  });
}
return JSON.stringify({ removed: removed, failures: failures, passes: passes });
`;
}

function asObject(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function lineItem(row) {
  return {
    name: row.name,
    quantity: row.quantity,
    variant: row.variant,
    subtotal: row.subtotal,
  };
}

export async function run({ keep_matching }) {
  const keepKey = (keep_matching === undefined ? "" : String(keep_matching)).trim().toLowerCase();

  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const before = asObject(browser.exec(readScript()));

  const targets = [];
  for (let i = 0; i < before.rows.length; i = i + 1) {
    const row = before.rows[i];
    if (!row.id) continue;
    if (keepKey && row.name.toLowerCase().indexOf(keepKey) !== -1) continue;
    targets.push(row);
  }

  let deleted = { removed: [], failures: [], passes: 0 };
  if (targets.length > 0) {
    if (!before.form_key) {
      throw new Error("the cart page carried no session form key, so no line item could be deleted");
    }
    deleted = asObject(browser.exec(deleteScript(targets, before.form_key), { timeout: "120s" }));
  }

  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const after = asObject(browser.exec(readScript()));

  const removed = deleted.removed.map(lineItem);
  let removedUnits = 0;
  for (let i = 0; i < removed.length; i = i + 1) {
    if (typeof removed[i].quantity === "number") removedUnits += removed[i].quantity;
  }

  return {
    before: before.rows.map(lineItem),
    before_count: before.rows.length,
    removed: removed,
    removed_count: removed.length,
    removed_units: removedUnits,
    items: after.rows.map(lineItem),
    item_count: after.rows.length,
    empty: after.rows.length === 0,
    passes: deleted.passes,
    delete_failures: deleted.failures,
    totals_before: before.totals,
    totals: after.totals,
    summary_present: after.summary_present,
    cart_table_present: after.cart_table_present,
  };
}

runApi(import.meta.url, meta, run);

import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "read_cart_contents",
  description:
    "Open the shopping cart page and return its line items — each title, quantity, chosen option values, unit price and " +
    "line subtotal — together with the cart totals, in page order. The cart may already hold items from earlier visits, so " +
    "the list is whatever is there now, not only what the caller added. `name_filter` narrows the list to titles containing " +
    "a piece of text. Unexpected but normal: the site's header mini-cart always shows 'You have no items in your shopping " +
    "cart.' even when the cart page below lists items, so emptiness is reported from the line items themselves and that " +
    "sentence must not be read as the cart being empty. An emptied cart's page carries no Summary block and no " +
    "line-item table at all, so its totals come back as empty strings rather than as '$0.00'. Option values appear " +
    "as 'Label / value' pairs, for example " +
    "'Size / 12 Ounce (Pack of 1)'.",
  params: {
    name_filter: {
      type: "string",
      optional: true,
      description: "Text a line item's title must contain, matched without regard to case; leave out to list every item.",
    },
  },
  returns:
    "{empty, items: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, order_total}, item_count} — " +
    "items in page order, `empty` true only when the cart lists no line item at all, and item_count the number of listed " +
    "items before filtering. `price` and `subtotal` are both read from the row's price cells, so at quantity 1 they are the " +
    "same figure. Totals hold the currency strings the Summary block shows ('$84.91', '$15.00', '$99.91' in the observed " +
    "cart) and an empty string for anything the block does not show.",
  usage_log: [
    "iter_0: after three products were added, the cart page listed exactly those three rows at quantity 1 each with subtotal " +
      "$8.49, $7.92 and $68.50, subtotal $84.91, flat-rate shipping $15.00 and order total $99.91; the Stove Top row carried " +
      "the option value 'Size / 12 Ounce (Pack of 1)'.",
    "iter_0: the same cart had started with three unrelated items, and the read showed them alongside the new ones — the list " +
      "is the whole cart, so a caller that needs exactly its own products must compare titles.",
    "iter_22: read before a cart was emptied, it returned empty:false and item_count:12 with Subtotal $46.10, " +
      "Shipping (Flat Rate - Fixed) $75.00 and Order Total $121.10; read again afterwards it returned empty:true, " +
      "item_count:0, items:[] and all three totals as empty strings, because the emptied cart page holds no " +
      "#cart-totals block and no line-item table — '$0.00' is never printed.",
    "iter_22: the header mini-cart printed 'You have no items in your shopping cart.' while that same cart still " +
      "listed twelve rows, which is the documented mismatch; the twelve rows and their totals came from the cart " +
      "page's own tr.item-info rows, not from that sentence.",
  ],
};

function pageScript(filter) {
  return `
const want = ${JSON.stringify(filter)};
const wantKey = want.toLowerCase();
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const items = [];
const trs = document.querySelectorAll("tr.item-info");
for (let i = 0; i < trs.length; i = i + 1) {
  const tr = trs[i];
  const nameEl = tr.querySelector(".product-item-name");
  const qtyEl = tr.querySelector("input.qty");
  const dds = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
  const parts = [];
  for (let j = 0; j < dds.length; j = j + 1) {
    const text = norm(dds[j].textContent);
    if (dds[j].tagName === "DT" || parts.length === 0) parts.push(text);
    else parts.push(parts.pop() + " / " + text);
  }
  let priceEl = tr.querySelector(".cart-price .price, .price");
  let subEl = tr.querySelector(".subtotal .price");
  if (!subEl) subEl = priceEl;
  items.push({
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(priceEl ? priceEl.textContent : ""),
    subtotal: norm(subEl ? subEl.textContent : "")
  });
}
const totals = { subtotal: "", shipping: "", order_total: "" };
const rows = document.querySelectorAll("tr");
for (let i = 0; i < rows.length; i = i + 1) {
  const labelEl = rows[i].querySelector("th, .mark");
  let amountEl = rows[i].querySelector(".amount .price");
  if (!amountEl) amountEl = rows[i].querySelector(".price");
  if (!labelEl || !amountEl) continue;
  const label = norm(labelEl.textContent).toLowerCase();
  const value = norm(amountEl.textContent);
  if (!/[0-9]/.test(value)) continue;
  if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
  else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
  else if (label.indexOf("shipping") !== -1) totals.shipping = value;
}
const listed = [];
for (let i = 0; i < items.length; i = i + 1) {
  if (!wantKey || items[i].name.toLowerCase().indexOf(wantKey) !== -1) listed.push(items[i]);
}
return JSON.stringify({ empty: items.length === 0, item_count: items.length, items: listed, totals: totals });
`;
}

export async function run({ name_filter }) {
  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 10_000 },
  );
  const raw = browser.exec(pageScript(name_filter === undefined ? "" : name_filter));
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

runApi(import.meta.url, meta, run);

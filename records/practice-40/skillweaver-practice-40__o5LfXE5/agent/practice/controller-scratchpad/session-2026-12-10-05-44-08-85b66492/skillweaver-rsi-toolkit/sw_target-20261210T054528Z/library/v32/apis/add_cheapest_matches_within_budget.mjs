import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "add_cheapest_matches_within_budget",
  description:
    "Turn a shopping list into a cart: resolve each listed item to the store's own best match, order the matches by price " +
    "from the cheapest up, then add them in that order only while the added products' combined subtotal stays within a " +
    "budget, skipping every product that would push it over, and report what went in, what was skipped and by how much, " +
    "and the cart as it then stands. An item is resolved by the store's relevance search for its words and the FIRST tile " +
    "of that page is taken as its match, because that is the store's own answer for the phrase. Unexpected but normal: an " +
    "exact and a title-word reading of 'cheapest match' disagree, and on this site the relevance page listed the genuine " +
    "product of every phrase first while the price-ascending page of the same phrase began with $0.01 goods that had " +
    "nothing to do with the words, so relevance order identifies the product and price order only sequences the adds; the " +
    "other tiles of each item's page are returned as `alternatives`, the near misses a cheaper, looser reading would have " +
    "chosen, and a caller whose list means the literal phrase can compare them with the titles in `matches`. Each product " +
    "page's own price is read before the add and the budget is compared against that figure, so a product that does not " +
    "fit is never posted to the cart at all — it is reported in `skipped` with the subtotal it would have made and the " +
    "amount it would have exceeded the budget by. The running subtotal is the sum of the products this call added, counted " +
    "as quantity times the product page's price; it is deliberately not read from the cart's subtotal, because the cart " +
    "may already hold unrelated rows from earlier visits and because a product ALREADY in the cart is not appended a " +
    "second time — the add raises that existing row's quantity instead, so the cart's figures cannot be attributed to this " +
    "call. Two list entries that resolve to the same product page are added once. A product with a required custom option " +
    "(a Size radio group whose choices are all unselected, such as '12 Ounce (Pack of 1)' and '12 Ounce (Pack of 3)') gets " +
    "that group's first listed choice, the label being read from the page's option configuration. The add answers with the " +
    "product page again plus a 'JavaScript seems to be disabled in your browser' notice instead of the cart and adds the " +
    "product anyway, so the outcome is judged by the cart read at the end. Flat-rate shipping is not a constant — it read " +
    "$15.00, $20.00, $25.00, $30.00 and $45.00 on different carts — so shipping and the order total are read from the cart " +
    "page after the adds and never computed.",
  params: {
    shopping_items: {
      type: "string",
      description:
        "Shopping-list entries, one per line (a semicolon separates them too), written as a shopper would type them, e.g. " +
        "'stove top turkey stuffing'.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined subtotal of the products added by this call, in the store's currency units, e.g. 50 for " +
        "$50.00; a product is kept while the running subtotal stays at or below it and skipped when it would exceed it.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each product that goes in; a whole number of at least 1, default 1.",
    },
    alternatives: {
      type: "number",
      optional: true,
      description:
        "How many further products of each item's search page to report beside its match, as the near misses a looser " +
        "reading would have chosen; a whole number of at least 0, default 4, and they cost no extra page load.",
    },
  },
  returns:
    "{budget, quantity, matches: [{item, matched, price, price_value, address, alternatives: [{name, price, price_value, " +
    "address}]}], order: [{rank, item, price_value}], added: [{rank, item, matched, price, price_value, cost, " +
    "running_subtotal}], skipped: [{item, matched, price, price_value, running_subtotal, would_be_subtotal, over_budget_by}], " +
    "added_count, added_subtotal, added_subtotal_text, cart: [{name, quantity, variant, subtotal}], totals: {subtotal, " +
    "shipping, order_total}, unmatched: [{item, candidates}]} — `matches` holds one entry per list item in list order, " +
    "`price` the currency string the product page prints and `price_value` the same as a number. `order` is those matches " +
    "in ascending price order, rank 1 the cheapest. `added` lists the products that went in, in the order they were added, " +
    "each with `cost` (quantity times price) and the subtotal of that product and the ones before it, the last one's " +
    "`running_subtotal` being `added_subtotal`; `skipped` lists each product that would have crossed the budget with the " +
    "subtotal it would have made and the amount it would have exceeded the budget by, both as numbers. `cart` holds every " +
    "line item the cart page showed afterwards in cart order, `variant` being the page's own 'Label / value' pair, and " +
    "`totals` the Summary block's currency strings. `unmatched` lists any list entry the search found no product for, with " +
    "the closest titles; nothing is added for it and the rest is still reported.",
  usage_log: [
    "iter_14: shopping_items were the five lines 'stove top turkey stuffing', 'dairy free cocowhip', 'orange vanilla tea', " +
      "'gingerbread house kit' and 'princess sprinkle mix' with budget 50. The relevance page of each phrase listed that " +
      "phrase's genuine product first — Stove Top Turkey Stuffing Mix (12 oz Boxes, Pack of 2) $8.49, So Delicious Dairy " +
      "Free CocoWhip Light 9 oz. Tub $15.62, Elmwood Inn Fine Teas Orange Vanilla 16-Ounce Pouch $19.36, Mini Elf on the " +
      "Shelf Gingerbread House Kit $2.04 and Belle Of The Ball Princess Sprinkle Mix 8OZ $23.50 — while the price-ascending " +
      "page of the same five phrases began with $0.01 goods that had nothing to do with the words (a Bluetooth speaker, lip " +
      "gloss, boxer briefs, a wig), so relevance order identified the products and only the adds followed price order.",
    "iter_14: ordered $2.04, $8.49, $15.62, $19.36, $23.50, the four cheapest accumulated to $45.51 inside the $50.00 " +
      "budget and the $23.50 sprinkle mix would have made $69.01, $19.01 over, so it was the one skipped; the cart page " +
      "then read four rows at quantity 1, subtotal $45.51, shipping $20.00 and order total $65.51.",
    "iter_14: the cart already held three unrelated rows when the build started (Stove Top x2 at $8.49, Tony Chachere's " +
      "seasoning, Q Mixers ginger ale x3, subtotal $230.40, shipping $30.00), and adding the Stove Top stuffing raised that " +
      "existing row from 2 to 3 units instead of creating a second row — a batch add of products the cart already held " +
      "doubled three rows — which is why the budget is tracked from the product prices and not from the cart subtotal.",
    "iter_14: the cheaper title-word near misses the store also lists were left out of the choice and are what " +
      "`alternatives` reports: $8.00 Pipette conditioner for 'orange vanilla tea', $18.65 Kusmi Prince Vladimir, $5.00 and " +
      "$8.00 sprinkle mixes and a $20.00 pink ombre one for 'princess sprinkle mix', $18.99 and $19.99 gingerbread kits.",
    "iter_14: adding the option-bearing Stove Top posted the Size group's first choice and the cart row then read " +
      "'Size / 12 Ounce (Pack of 1)'; the cart held Mini Elf, Stove Top, CocoWhip and Elmwood with those totals, and " +
      "shipping read $20.00 at that subtotal against $30.00, $20.00, $45.00 and $20.00 on other carts — never computed.",
  ],
};

function pageScript(items, units, budget, alternatives) {
  return `
const wanted = ${JSON.stringify(items)};
const units = ${JSON.stringify(units)};
const budgetCents = ${JSON.stringify(Math.round(budget * 100))};
const alternatives = ${JSON.stringify(alternatives)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const centsOf = function (text) {
  const value = Number(String(text).replace(/[^0-9.]/g, ""));
  return isNaN(value) || value <= 0 ? null : Math.round(value * 100);
};
const money = function (value) {
  return "$" + (value / 100).toFixed(2);
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "include" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const searchTiles = function (doc) {
  const found = [];
  const seen = {};
  const links = doc.querySelectorAll("li.product-item .product-item-link");
  for (let i = 0; i < links.length; i = i + 1) {
    const href = links[i].getAttribute("href");
    if (!href || seen[href]) continue;
    seen[href] = true;
    const tile = links[i].closest("li.product-item");
    const priceEl = tile ? tile.querySelector(".price") : null;
    const price = norm(priceEl ? priceEl.textContent : "");
    found.push({ name: norm(links[i].textContent), price: price, cents: centsOf(price), address: links[i].href });
  }
  return found;
};
const optionLabel = function (html, value) {
  const at = html.indexOf('"' + value + '":{"prices"');
  if (at < 0) return "";
  const nameAt = html.indexOf('"name":"', at);
  if (nameAt < 0 || nameAt - at > 400) return "";
  let i = nameAt + 8;
  let out = "";
  while (i < html.length) {
    const ch = html.charAt(i);
    if (ch === "\\\\") {
      out += html.charAt(i + 1);
      i = i + 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i = i + 1;
  }
  return norm(out);
};
const firstOptions = function (form, html) {
  const chosen = [];
  const order = [];
  const groups = {};
  const fields = form.querySelectorAll('select[name^="options["], input[type=radio][name^="options["]');
  for (let i = 0; i < fields.length; i = i + 1) {
    const field = fields[i];
    const name = field.getAttribute("name");
    if (!groups[name]) {
      groups[name] = [];
      order.push(name);
    }
    if (field.tagName === "SELECT") {
      for (let j = 0; j < field.options.length; j = j + 1) {
        const option = field.options[j];
        if (!option.value) continue;
        groups[name].push({ value: option.value, label: norm(option.textContent) });
      }
    } else {
      groups[name].push({ value: field.value, label: optionLabel(html, field.value) || field.value });
    }
  }
  for (let i = 0; i < order.length; i = i + 1) {
    const options = groups[order[i]];
    if (options.length > 0) chosen.push({ name: order[i], value: options[0].value, label: options[0].label });
  }
  return chosen;
};
const readPage = async function (address) {
  const url = new URL(address, location.origin);
  const page = await load(url.pathname + url.search);
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) throw new Error("no add-to-cart form on " + url.pathname);
  const main = page.doc.querySelector(".product-info-main") || page.doc;
  let priceEl = main.querySelector(".price-wrapper .price");
  if (!priceEl) priceEl = main.querySelector(".price");
  const price = norm(priceEl ? priceEl.textContent : "");
  return { page: page, form: form, price: price, price_value: centsOf(price) };
};
const postAdd = async function (info) {
  const body = new URLSearchParams();
  const product = info.form.querySelector('input[name="product"]');
  const itemField = info.form.querySelector('input[name="item"]');
  const formKey = info.form.querySelector('input[name="form_key"]');
  body.append("product", product ? product.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKey ? formKey.value : "");
  body.append("qty", String(units));
  const options = firstOptions(info.form, info.page.html);
  const labels = [];
  for (let i = 0; i < options.length; i = i + 1) {
    body.append(options[i].name, options[i].value);
    labels.push(options[i].label || options[i].value);
  }
  const action = new URL(info.form.getAttribute("action"), location.origin);
  const response = await fetch(action.pathname + action.search, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  await response.text();
  return { status: response.status, variant: labels.join(" / ") };
};
const readCart = function (doc) {
  const rows = [];
  const trs = doc.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    const nameEl = tr.querySelector(".product-item-name");
    const qtyEl = tr.querySelector("input.qty");
    const parts = [];
    const dds = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
    for (let j = 0; j < dds.length; j = j + 1) {
      const text = norm(dds[j].textContent);
      if (dds[j].tagName === "DT" || parts.length === 0) parts.push(text);
      else parts.push(parts.pop() + " / " + text);
    }
    let priceEl = tr.querySelector(".subtotal .price");
    if (!priceEl) priceEl = tr.querySelector(".price");
    rows.push({
      name: norm(nameEl ? nameEl.textContent : ""),
      quantity: qtyEl ? Number(qtyEl.value) : null,
      variant: parts.join(" / "),
      subtotal: norm(priceEl ? priceEl.textContent : "")
    });
  }
  return rows;
};
const readTotals = function (doc) {
  const totals = { subtotal: "", shipping: "", order_total: "" };
  const rows = doc.querySelectorAll("tr");
  for (let i = 0; i < rows.length; i = i + 1) {
    const labelEl = rows[i].querySelector("th, .mark");
    if (!labelEl) continue;
    let amountEl = rows[i].querySelector(".amount .price");
    if (!amountEl) amountEl = rows[i].querySelector(".price");
    if (!amountEl) continue;
    const label = norm(labelEl.textContent).toLowerCase();
    const value = norm(amountEl.textContent);
    if (!/[0-9]/.test(value)) continue;
    if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
    else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
    else if (label.indexOf("shipping") !== -1) totals.shipping = value;
  }
  return totals;
};
const matches = [];
const unmatched = [];
for (let i = 0; i < wanted.length; i = i + 1) {
  const page = await load("/catalogsearch/result/?q=" + encodeURIComponent(wanted[i]));
  const found = searchTiles(page.doc);
  if (found.length === 0) {
    unmatched.push({ item: wanted[i], candidates: [] });
    continue;
  }
  const others = [];
  for (let j = 1; j < found.length && others.length < alternatives; j = j + 1) {
    others.push({
      name: found[j].name,
      price: found[j].price,
      price_value: found[j].cents === null ? null : found[j].cents / 100,
      address: found[j].address
    });
  }
  matches.push({
    item: wanted[i],
    matched: found[0].name,
    price: found[0].price,
    price_value: found[0].cents === null ? null : found[0].cents / 100,
    cents: found[0].cents,
    address: found[0].address,
    alternatives: others
  });
}
const unique = [];
const byAddress = {};
for (let i = 0; i < matches.length; i = i + 1) {
  if (byAddress[matches[i].address]) continue;
  byAddress[matches[i].address] = true;
  unique.push(matches[i]);
}
const ordered = unique.slice().sort(function (a, b) {
  const left = a.cents === null ? Infinity : a.cents;
  const right = b.cents === null ? Infinity : b.cents;
  return left - right;
});
const order = [];
for (let i = 0; i < ordered.length; i = i + 1) {
  order.push({
    rank: i + 1,
    item: ordered[i].item,
    price_value: ordered[i].cents === null ? null : ordered[i].cents / 100
  });
}
const added = [];
const skipped = [];
let running = 0;
for (let i = 0; i < ordered.length; i = i + 1) {
  const entry = ordered[i];
  const info = await readPage(entry.address);
  const priceCents = info.price_value === null ? entry.cents : info.price_value;
  const priceText = info.price === "" ? entry.price : info.price;
  if (priceCents === null) throw new Error("no readable price on " + entry.address);
  const cost = priceCents * units;
  if (running + cost > budgetCents) {
    skipped.push({
      item: entry.item,
      matched: entry.matched,
      price: priceText,
      price_value: priceCents / 100,
      running_subtotal: running / 100,
      would_be_subtotal: (running + cost) / 100,
      over_budget_by: (running + cost - budgetCents) / 100
    });
    continue;
  }
  await postAdd(info);
  running = running + cost;
  added.push({
    rank: added.length + 1,
    item: entry.item,
    matched: entry.matched,
    price: priceText,
    price_value: priceCents / 100,
    cost: cost / 100,
    running_subtotal: running / 100
  });
}
const cartPage = await load("/checkout/cart");
const reported = [];
for (let i = 0; i < matches.length; i = i + 1) {
  reported.push({
    item: matches[i].item,
    matched: matches[i].matched,
    price: matches[i].price,
    price_value: matches[i].price_value,
    address: matches[i].address,
    alternatives: matches[i].alternatives
  });
}
return JSON.stringify({
  matches: reported,
  order: order,
  added: added,
  skipped: skipped,
  added_count: added.length,
  added_subtotal: running / 100,
  added_subtotal_text: money(running),
  cart: readCart(cartPage.doc),
  totals: readTotals(cartPage.doc),
  unmatched: unmatched
});
`;
}

export async function run({ shopping_items, budget, quantity, alternatives }) {
  const items = String(shopping_items)
    .split(/[\n;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (items.length === 0) throw new Error("shopping_items lists no entry");
  const units = quantity === undefined ? 1 : quantity;
  if (!Number.isInteger(units) || units < 1) {
    throw new Error(`quantity must be a whole number of at least 1, got ${JSON.stringify(quantity)}`);
  }
  if (!(budget > 0)) {
    throw new Error(`budget must be a positive number of currency units, got ${JSON.stringify(budget)}`);
  }
  const others = alternatives === undefined ? 4 : alternatives;
  if (!Number.isInteger(others) || others < 0) {
    throw new Error(`alternatives must be a whole number of at least 0, got ${JSON.stringify(alternatives)}`);
  }
  browser.open("/catalogsearch/result/?q=" + encodeURIComponent(items[0]));
  browser.waitFor(
    "document.querySelector('li.product-item') || /Search results for|no results/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );
  const raw = browser.exec(pageScript(items, units, budget, others), { timeout: "180s" });
  const out = typeof raw === "string" ? JSON.parse(raw) : raw;
  return {
    budget: budget,
    quantity: units,
    matches: out.matches,
    order: out.order,
    added: out.added,
    skipped: out.skipped,
    added_count: out.added_count,
    added_subtotal: out.added_subtotal,
    added_subtotal_text: out.added_subtotal_text,
    cart: out.cart,
    totals: out.totals,
    unmatched: out.unmatched,
  };
}

runApi(import.meta.url, meta, run);

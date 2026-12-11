import { browser, runApi } from "./skillweaver-api.mjs";

// A department page is the same product list as a search result page: cheapest first needs
// product_list_order=price together with product_list_dir=asc, and the store's own next-page link
// carries both on.
const CHEAPEST_FIRST_QUERY = "product_list_order=price&product_list_dir=asc";

// The header mini-cart prints its own li.product-item tiles, in cart order, before the main grid, so
// a document-wide tile query starts in the session cart instead of the department's cheapest goods.
const GRID_TILES = "div.column.main ol.product-items li.product-item";
const NOT_LIST_TILES = "#mini-cart, .minicart-items-wrapper, .block-related, .block-cross-sell, .block-upsell";

// A cart page is ready once its own main column shows rows or the empty sentence; the header
// mini-cart prints that sentence in every state, so it is never the signal.
const CART_READY =
  '(function(){var m=document.querySelector("div.column.main");' +
  "if(!m) return false;" +
  'if(m.querySelectorAll("tr.item-info").length>0) return true;' +
  'return m.textContent.indexOf("You have no items in your shopping cart")!==-1;})()';

export const meta = {
  name: "add_cheapest_rated_products_by_department",
  description:
    "Build a basket holding one unit of the cheapest product that clears a rating bar from each of several departments, " +
    "then report each department's pick, the products it skipped on the way with the reason, and the cart page the " +
    "basket left behind with its line items, Subtotal, Shipping and Order Total. Each department is named as the home " +
    "page's department menu prints it and is resolved to that menu entry, preferring the shallowest match, so a name " +
    "that matches nothing or several equally shallow entries fails naming the alternatives. The procedure per " +
    "department is: open it at its cheapest-first address, read its grid tiles in that order, open each product's own " +
    "page for its title, price, rating percentage and review count, and stop at the first product whose own page reaches " +
    "`min_rating_percent` — every cheaper product opened on the way is reported with its own figures and the reason it " +
    "was passed over, so the answer is shown to be the cheapest qualifying one rather than merely a cheap one. The picks " +
    "are then ordered as the departments were named and one unit of each is posted to the cart through that product " +
    "page's own add-to-cart form, the combined cost of the products this call adds being kept at or below `budget`, and " +
    "the live cart page is opened afterwards for its rows and its Summary figures. Unexpected but normal: a department's " +
    "cheap head is usually unreviewed — Grocery & Gourmet Food, Home & Kitchen and Office Products all began with " +
    "unreviewed goods at a few cents — and an unreviewed product has no rating element at all and reads 'Be the first to " +
    "review this product', so with a bar above 0 it can never qualify and is reported as 'no_rating'; the pick therefore " +
    "often sits three to five tiles into the listing, which is what `skipped` documents. The budget rule differs from a " +
    "price-ascending walk: one pick per department means the picks are not alternatives to one another, a department has " +
    "no cheaper product that also clears the bar, and the departments are not in price order, so a pick that would push " +
    "the running subtotal over `budget` is NOT posted and is reported in `left_out` with the subtotal it would have made " +
    "and the amount it would have exceeded the budget by, while the departments behind it are still considered. A pick " +
    "the cart ALREADY holds is not posted either, because re-adding a product the cart holds raises that row's quantity " +
    "instead of appending a unit; it is reported in `already_present` with the units the cart holds. Each add answers " +
    "with the product page again plus a 'JavaScript seems to be disabled in your browser' notice and the row appears " +
    "anyway, so the outcome is judged from the cart page. A product with option groups gets the FIRST listed choice of " +
    "each of its groups, and those defaults need not agree with the size or colour its title prints — a 3-piece " +
    "comforter set titled 'King, Grey' reached the cart as 'Color / Black / Size / Full' — so `added` reports the labels " +
    "that were posted and the cart's own `variant` is the authority on what was bought. The cart is kept server-side, so " +
    "its Subtotal counts every row and unit the session already holds, not only this basket: `cart_before`, `cart` and " +
    "`cart_matches_basket` say whether the totals belong to the basket alone, and a caller who needs exactly its own " +
    "products calls empty_shopping_cart first. Shipping is the store's own recalculation per cart and never a constant " +
    "($15.00 on a $5.99 subtotal, $20.00 to $75.00 on larger ones), so it is read from the cart page and never computed.",
  params: {
    departments: {
      type: "string",
      description:
        "Department names to take one product from each, one per line (a semicolon separates them too), written as the " +
        "home page's department menu prints them, e.g. 'Grocery & Gourmet Food'. A subdepartment is narrowed by naming " +
        "its parent too, as in 'Electronics > Headphones'. Commas are not separators, because a department name may " +
        "contain one ('Patio, Lawn & Garden').",
    },
    min_rating_percent: {
      type: "number",
      description:
        "Least score a product must be rated to be picked, as the percentage of 100 the product page reports — 70 is 3.5 " +
        "of 5 stars — a number from 0 to 100; an unreviewed product has no rating and so never meets a bar above 0, " +
        "while a bar of 0 leaves the rating unchecked and admits the department's cheapest product whatever its reviews.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined cost of the products this call adds, in the store's currency units, for example 75 for " +
        "$75.00; the running subtotal is kept at or below it, and a pick that would cross it is reported in `left_out` " +
        "rather than posted while the other departments are still considered.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each pick that goes in; a whole number of at least 1, default 1.",
    },
    max_products_per_department: {
      type: "number",
      optional: true,
      description:
        "Most product pages to open per department before giving up, a whole number of at least 1, default 24; each " +
        "opened product costs one page load, so raise it only when the bar is rare in that department.",
    },
  },
  returns:
    "{departments: [{department, department_parents, department_path, total_matches, amount_text, pages_read, " +
    "products_checked, stopped_because, chosen, skipped: [{rank, name, price, price_value, rating_percent, " +
    "review_count, reason, address}]}], min_rating_percent, budget, quantity, added: [{department, name, price, " +
    "price_value, rating_percent, rating_stars, cost, running_subtotal, quantity, variant, status, address}], " +
    "already_present: [{department, name, price, price_value, cart_quantity, address}], left_out: [{department, name, " +
    "price, price_value, cost, rating_percent, running_subtotal, would_be_subtotal, over_budget_by, reason, address}], " +
    "unfilled: [{department, stopped_because, total_matches, amount_text}], added_count, added_subtotal, " +
    "added_subtotal_text, cart_before, cart, cart_matches_basket, totals: {subtotal, shipping, order_total}} — " +
    "`departments` holds one entry per named department in the order given: `department` is the menu label resolved, " +
    "`department_path` the cheapest-first address opened, `total_matches` the department's whole product count and " +
    "`amount_text` the toolbar sentence it was read from, `pages_read` how many listing pages were walked, " +
    "`products_checked` how many product pages were opened and `stopped_because` 'found', 'page_budget' or " +
    "'end_of_catalog'. `chosen` is the cheapest product clearing the bar — `name` and `price` read from its own page, " +
    "`price_value` that price as a number, `rating_percent` the page's percentage, `rating_stars` that over 20 to one " +
    "decimal place, `review_count` (0 for a page inviting the first review), `reviews_summary` the page's review line " +
    "and `address` the page read — or null when nothing in the department cleared it; `skipped` lists every cheaper " +
    "product opened on the way with `rank` (1 is the cheapest opened) and `reason` one of 'no_rating', " +
    "'below_min_rating' or 'unreadable_price'. `added` lists the picks actually posted, in the order they went in, with " +
    "`cost` quantity times price, the `running_subtotal` after each and `variant` the option labels posted (' / ' " +
    "-joined, empty for a product with none) and the add's `status`; `already_present` holds the picks the cart already " +
    "held, with `cart_quantity` the units it held; `left_out` holds the picks that would have crossed the budget, with " +
    "`would_be_subtotal` and `over_budget_by`, and any repeat of a product the call had already chosen, with reason " +
    "'already_selected'; `unfilled` names each department that produced no pick with `stopped_because`. `added_count`, " +
    "`added_subtotal` (a number) and `added_subtotal_text` (the same with the store's dollar sign) describe this call's " +
    "own products only. `cart_before` and `cart` are the line items of the cart page before the adds and afterwards, " +
    "each {name, quantity, variant, price, subtotal}, `cart_matches_basket` true only when the final cart holds one row " +
    "per added product and nothing else, and `totals` the Summary block's currency strings — an emptied cart shows no " +
    "block at all, so all three come back as empty strings rather than '$0.00'.",
  usage_log: [
    "iter_30: this call was not run here; its walk was carried out with other APIs — empty_shopping_cart, three " +
      "find_cheapest_reviewed_product calls (department 'Grocery & Gourmet Food', 'Home & Kitchen' and 'Office " +
      "Products', each with min_reviews 1, min_rating_percent 70), add_products_to_cart and read_cart_contents — which " +
      "is the same procedure this API performs for departments 'Grocery & Gourmet Food', 'Home & Kitchen' and 'Office " +
      "Products' with min_rating_percent 70 and budget 75.",
    "iter_30: every department's pick sat a few tiles into its cheapest-first listing, its cheap head being unreviewed. " +
      "Grocery & Gourmet Food (17938 products, 'Items 1-12 of 17938') read $0.01 Gibobby running shoes, $0.05 StarKist " +
      "tuna pouch, $0.11 platform sandals and $0.12 wooden comb, each 'Be the first to review this product' with no " +
      "rating element, before rank 5 Kool-Aid Unsweetened Caffeine Free Tropical Punch Powdered Drink Mix at $0.24 read " +
      "91 % (4.6 stars) with 9 reviews. Home & Kitchen (17241 products) read $0.01 Charberry towel rack and $0.55 " +
      "Focussexy window film, both unreviewed, then rank 3 Elegant Comfort Micromink Sherpa 3-Piece Comforter Set at " +
      "$1.01 read 77 % (3.9 stars) with 12 reviews. Office Products (958 products) read $2.08 MUNBYN label printer, " +
      "$2.56 Canon PIXMA MG2120, $2.80 Mayline Medina conference table and $4.16 WPYYI POS receipt printer, all " +
      "unreviewed, then rank 5 Hirsh Industries 22\" Deep Vertical File Cabinet at $4.74 read 73 % (3.7 stars) with 12 " +
      "reviews. Each walk was one listing page and no next-page link was needed.",
    "iter_30: the three picks cost $0.24 + $1.01 + $4.74 = $5.99, far inside the $75.00 budget, so nothing was " +
      "reported in left_out and no department was left unfilled; a bar just under one of the ratings would have changed " +
      "the answer, since 77 % and 73 % sit close to a 70 % bar.",
    "iter_30: the cart arrived holding four unrelated rows — a $0.01 towel rack, a $0.55 window film, a $1.01 comforter " +
      "set and 3 x $19.36 Elmwood Inn tea ($58.08) — for a Subtotal of $59.65, Shipping $30.00 and Order Total $89.65, " +
      "and it was emptied first, which is what makes the final totals belong to the basket: afterwards the cart page " +
      "held exactly the three picks at one unit each with Subtotal $5.99, Shipping (Flat Rate - Fixed) $15.00 and Order " +
      "Total $20.99. Note the Home & Kitchen pick was one of those earlier rows: had the cart not been emptied, the " +
      "comforter would have been reported in 'already_present' and a re-add would have raised that row to quantity 2 rather than " +
      "adding a unit, which is why this API reads the cart before it posts.",
    "iter_30: the adds were posted as one batch of three titles and each answered 200 with the product page and the " +
      "JavaScript-disabled notice; the cart then showed the rows the batch asked for, except that the comforter's " +
      "options came out as 'Color / Black / Size / Full' although its title reads 'King, Grey' — the first listed choice " +
      "of each group, not the one the title names. Posting each product's own form, as this API does, keeps every " +
      "product's choices its own and reports the labels that went in.",
    "iter_30: the shipping charge was $15.00 on a $5.99 subtotal, against $20.00 on $45.51, $25.00 on $221.91, $30.00 " +
      "on $230.40 and $75.00 on $46.10 elsewhere, so it is a table keyed on the cart's value and both it and the order " +
      "total have to be read back from the cart page after the adds.",
  ],
};

function norm(value) {
  return String(value === null || value === undefined ? "" : value).replace(/\s+/g, " ").trim();
}

function slug(value) {
  return norm(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").replace(/-+$/, "");
}

function pathOf(address) {
  const href = String(address === null || address === undefined ? "" : address);
  const scheme = href.indexOf("://");
  if (scheme === -1) return href.charAt(0) === "/" ? href : "/" + href;
  const rest = href.slice(scheme + 3);
  const slash = rest.indexOf("/");
  return slash === -1 ? "/" : rest.slice(slash);
}

function segmentsOf(address) {
  const target = pathOf(address).split("?")[0].split("#")[0];
  return target
    .split("/")
    .filter(function (part) {
      return part !== "";
    })
    .map(function (part) {
      return part.replace(/\.html$/, "");
    });
}

function wholeNumber(value, label, minimum) {
  const number = Number(value);
  if (typeof value !== "number" || !isFinite(number) || Math.round(number) !== number || number < minimum) {
    throw new Error(label + " must be a whole number of at least " + minimum + ".");
  }
  return number;
}

function boundedNumber(value, label, minimum, maximum) {
  const number = Number(value);
  if (typeof value !== "number" || !isFinite(number) || number < minimum || number > maximum) {
    throw new Error(label + " must be a number from " + minimum + " to " + maximum + ".");
  }
  return number;
}

function priceValue(text) {
  const match = /(\d[\d,]*(?:\.\d+)?)/.exec(norm(text));
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ""));
  return isFinite(value) ? value : null;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function money(value) {
  return "$" + round2(value).toFixed(2);
}

function parse(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function menuScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const inMenu = document.querySelectorAll("nav a, .navigation a, .menu a");
const nodes = inMenu.length > 0 ? inMenu : document.querySelectorAll("a");
const items = [];
const seen = {};
for (let i = 0; i < nodes.length; i = i + 1) {
  const a = nodes[i];
  const href = a.href || "";
  if (href.indexOf(location.origin + "/") !== 0) continue;
  if (!/\\.html(?:[?#]|$)/.test(href)) continue;
  const text = norm(a.textContent);
  if (!text || seen[href]) continue;
  seen[href] = true;
  items.push({ text: text, href: href });
}
return JSON.stringify({ items: items });
`;
}

function listScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const value = Number(String(text).replace(/,/g, ""));
  return isNaN(value) ? null : value;
};
const grid = document.querySelectorAll(${JSON.stringify(GRID_TILES)});
let tiles = grid;
if (tiles.length === 0) {
  const all = document.querySelectorAll("li.product-item");
  tiles = [];
  for (let i = 0; i < all.length; i = i + 1) {
    if (all[i].closest(${JSON.stringify(NOT_LIST_TILES)})) continue;
    tiles.push(all[i]);
  }
}
const items = [];
const seen = {};
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  let link = tile.querySelector("a.product-item-link");
  if (!link) link = tile.querySelector(".product-item-name a");
  if (!link) link = tile.querySelector("a");
  if (!link) continue;
  const name = norm(link.textContent);
  const address = link.href;
  if (!name || !address || seen[address]) continue;
  seen[address] = true;
  const priceEl = tile.querySelector(".price");
  items.push({ name: name, price: norm(priceEl ? priceEl.textContent : ""), address: address });
}
const amountEl = document.querySelector(".toolbar-amount") || document.querySelector(".toolbar");
const amountText = norm(amountEl ? amountEl.textContent : "");
let totalMatches = null;
const range = /(\\d[\\d,]*)\\s*[\\-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
if (range) {
  totalMatches = toNumber(range[3]);
} else {
  const single = /(\\d[\\d,]*)\\s+Items?/i.exec(amountText);
  if (single) totalMatches = toNumber(single[1]);
}
let nextPage = "";
const nextEl = document.querySelector(".pages a.action.next");
if (nextEl) {
  const href = new URL(nextEl.href);
  nextPage = href.pathname + href.search;
}
return JSON.stringify({ total_matches: totalMatches, amount_text: amountText, next_page: nextPage, items: items });
`;
}

function productScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const first = function (selectors) {
  for (let i = 0; i < selectors.length; i = i + 1) {
    const el = document.querySelector(selectors[i]);
    if (el) return el;
  }
  return null;
};
const titleEl = first([".page-title span", "h1.page-title", ".product-info-main .page-title", "h1"]);
const priceEl = first([
  ".product-info-main .price-wrapper .price",
  ".price-wrapper .price",
  ".product-info-main .price",
  "span.price"
]);
const ratingEl = first([".product-reviews-summary .rating-result", ".rating-result"]);
const actionsEl = first([".product-reviews-summary .reviews-actions", ".reviews-actions"]);
let ratingPercent = null;
if (ratingEl) {
  const ratingRaw = norm(ratingEl.getAttribute("title") || ratingEl.textContent);
  const ratingMatch = /(\\d+(?:\\.\\d+)?)\\s*%/.exec(ratingRaw);
  if (ratingMatch) ratingPercent = Number(ratingMatch[1]);
}
if (ratingPercent === null) {
  const summaryEl = first([".product-reviews-summary"]);
  const summaryRaw = norm(summaryEl ? summaryEl.textContent : "");
  const percentMatch = /Rating:\\s*(\\d+(?:\\.\\d+)?)\\s*%/.exec(summaryRaw);
  if (percentMatch) ratingPercent = Number(percentMatch[1]);
}
const reviewsSummary = norm(actionsEl ? actionsEl.textContent : "");
let reviewCount = null;
const countMatch = /(\\d[\\d,]*)\\s+Reviews?\\b/i.exec(reviewsSummary);
if (countMatch) reviewCount = Number(countMatch[1].replace(/,/g, ""));
if (reviewCount === null && /be the first to review/i.test(reviewsSummary)) reviewCount = 0;
return JSON.stringify({
  name: norm(titleEl ? titleEl.textContent : ""),
  price: norm(priceEl ? priceEl.textContent : ""),
  rating_percent: ratingPercent,
  review_count: reviewCount,
  reviews_summary: reviewsSummary,
  address: location.href
});
`;
}

function cartScript() {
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
  const pairs = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
  const parts = [];
  for (let j = 0; j < pairs.length; j = j + 1) {
    const text = norm(pairs[j].textContent);
    if (pairs[j].tagName === "DT" || parts.length === 0) parts.push(text);
    else parts.push(parts.pop() + " / " + text);
  }
  let priceEl = tr.querySelector(".cart-price .price");
  if (!priceEl) priceEl = tr.querySelector(".price");
  let subEl = tr.querySelector(".subtotal .price");
  if (!subEl) subEl = priceEl;
  rows.push({
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(priceEl ? priceEl.textContent : ""),
    subtotal: norm(subEl ? subEl.textContent : "")
  });
}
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
  item_count: rows.length,
  totals: totals,
  summary_present: !!document.querySelector("#cart-totals"),
  cart_table_present: !!document.querySelector("#shopping-cart-table")
});
`;
}

function addScript(targets) {
  return `
const targets = ${JSON.stringify(targets)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "include" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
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
const chooseOptions = function (form, html) {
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
        groups[name].push({ value: option.value, label: norm(option.textContent), checked: option.selected });
      }
    } else {
      const label = optionLabel(html, field.value) || field.value;
      groups[name].push({ value: field.value, label: label, checked: field.checked });
    }
  }
  for (let i = 0; i < order.length; i = i + 1) {
    const options = groups[order[i]];
    let pick = null;
    for (let j = 0; j < options.length; j = j + 1) {
      if (options[j].checked) {
        pick = options[j];
        break;
      }
    }
    if (!pick && options.length > 0) pick = options[0];
    if (pick) chosen.push({ name: order[i], value: pick.value, label: pick.label });
  }
  return chosen;
};
const addOne = async function (target) {
  const page = await load(target.path);
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) return { path: target.path, variant: "", status: 0, error: "the product page carried no add-to-cart form" };
  const body = new URLSearchParams();
  const product = form.querySelector('input[name="product"]');
  const itemField = form.querySelector('input[name="item"]');
  const formKey = form.querySelector('input[name="form_key"]');
  body.append("product", product ? product.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKey ? formKey.value : "");
  body.append("qty", String(target.quantity));
  const options = chooseOptions(form, page.html);
  const labels = [];
  for (let i = 0; i < options.length; i = i + 1) {
    body.append(options[i].name, options[i].value);
    labels.push(options[i].label || options[i].value);
  }
  const action = new URL(form.getAttribute("action"), location.origin);
  const response = await fetch(action.pathname + action.search, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const text = await response.text();
  return { path: target.path, variant: labels.join(" / "), status: response.status, length: text.length };
};
const added = [];
for (let i = 0; i < targets.length; i = i + 1) {
  added.push(await addOne(targets[i]));
}
return JSON.stringify({ added: added });
`;
}

function resolveDepartment(links, name) {
  const parts = String(name)
    .split(/\s*[>\/]\s*/)
    .map(norm)
    .filter(function (part) {
      return part !== "";
    });
  if (parts.length === 0) throw new Error("one of the departments names no department");
  const leaf = parts[parts.length - 1];
  const parents = parts.slice(0, -1).map(slug);
  const lower = leaf.toLowerCase();
  let matches = links.filter(function (link) {
    return norm(link.text).toLowerCase() === lower;
  });
  if (matches.length === 0) {
    const top = links
      .filter(function (link) {
        return segmentsOf(link.href).length === 1;
      })
      .map(function (link) {
        return link.text;
      });
    throw new Error(
      'No department named "' +
        leaf +
        '" in the store\'s department menu; the top-level departments are: ' +
        top.slice(0, 20).join(", ") +
        ".",
    );
  }
  if (parents.length > 0) {
    matches = matches.filter(function (link) {
      const segments = segmentsOf(link.href);
      return parents.every(function (parent) {
        return segments.indexOf(parent) !== -1;
      });
    });
    if (matches.length === 0) {
      throw new Error('No subdepartment named "' + leaf + '" under "' + parts.slice(0, -1).join(" > ") + '".');
    }
  }
  const depth = function (link) {
    return segmentsOf(link.href).length;
  };
  if (matches.length > 1) {
    const shallowest = Math.min.apply(
      null,
      matches.map(function (link) {
        return depth(link);
      }),
    );
    matches = matches.filter(function (link) {
      return depth(link) === shallowest;
    });
  }
  if (matches.length > 1) {
    const paths = matches.map(function (link) {
      return pathOf(link.href);
    });
    const examples = matches.map(function (link) {
      const segments = segmentsOf(link.href);
      return segments.length > 1 ? segments[segments.length - 2] + " > " + leaf : leaf;
    });
    throw new Error(
      'Several departments are named "' +
        leaf +
        '": ' +
        paths.join(", ") +
        '. Name the parent too, as in "' +
        examples.join('" or "') +
        '".',
    );
  }
  const target = pathOf(matches[0].href);
  const cut = target.indexOf("?");
  const basePath = (cut === -1 ? target : target.slice(0, cut)).split("#")[0];
  const baseQuery = cut === -1 ? "" : target.slice(cut + 1);
  const pieces = [baseQuery, CHEAPEST_FIRST_QUERY].filter(function (piece) {
    return piece !== "";
  });
  return {
    department: norm(matches[0].text),
    department_parents: parts.slice(0, -1),
    department_path: basePath + "?" + pieces.join("&"),
  };
}

function sameTitle(a, b) {
  const left = norm(a).toLowerCase();
  const right = norm(b).toLowerCase();
  if (!left || !right) return false;
  return left === right || left.indexOf(right) !== -1 || right.indexOf(left) !== -1;
}

export async function run({ departments, min_rating_percent, budget, quantity, max_products_per_department }) {
  const names = String(departments === undefined ? "" : departments)
    .split(/[\n;]+/)
    .map(norm)
    .filter(function (part) {
      return part !== "";
    });
  if (names.length === 0) throw new Error("departments names no department; give one name per line");
  const bar = boundedNumber(min_rating_percent, "min_rating_percent", 0, 100);
  const cap = Number(budget);
  if (typeof budget !== "number" || !isFinite(cap) || cap <= 0) {
    throw new Error("budget must be a number of currency units above 0.");
  }
  const units = quantity === undefined ? 1 : wholeNumber(quantity, "quantity", 1);
  const pageBudget =
    max_products_per_department === undefined ? 24 : wholeNumber(max_products_per_department, "max_products_per_department", 1);

  browser.open("/");
  browser.waitFor("document.querySelector('a[href*=\".html\"]') || document.body.textContent.length > 0", {
    timeoutMs: 15_000,
  });
  const links = parse(browser.exec(menuScript())).items || [];

  const resolved = [];
  for (let i = 0; i < names.length; i = i + 1) {
    resolved.push(resolveDepartment(links, names[i]));
  }

  const walks = [];
  for (let d = 0; d < resolved.length; d = d + 1) {
    const target = resolved[d];
    const checked = [];
    const skipped = [];
    const seenAddress = {};
    let chosen = null;
    let pagesRead = 0;
    let totalMatches = null;
    let amountText = "";
    let stopped = "end_of_catalog";
    let nextPath = target.department_path;

    while (nextPath !== "") {
      browser.open(nextPath);
      browser.waitFor(
        "document.querySelector('li.product-item') || /can't find products|no products|wish list is empty/i.test(document.body.textContent)",
        { timeoutMs: 15_000 },
      );
      const page = parse(browser.exec(listScript()));
      pagesRead += 1;
      if (totalMatches === null) {
        totalMatches = page.total_matches;
        amountText = page.amount_text;
      }
      const tiles = page.items || [];
      for (let i = 0; i < tiles.length; i = i + 1) {
        const tile = tiles[i];
        if (seenAddress[tile.address]) continue;
        seenAddress[tile.address] = true;
        if (checked.length >= pageBudget) {
          stopped = "page_budget";
          break;
        }
        browser.open(pathOf(tile.address));
        browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
        const detail = parse(browser.exec(productScript()));
        const ratingPercent = detail.rating_percent === undefined ? null : detail.rating_percent;
        const priceText = norm(detail.price || tile.price);
        const value = priceValue(priceText);
        const entry = {
          rank: checked.length + 1,
          name: norm(detail.name || tile.name),
          price: priceText,
          price_value: value,
          rating_percent: ratingPercent,
          rating_stars: ratingPercent === null ? null : Math.round((ratingPercent / 20) * 10) / 10,
          review_count: detail.review_count === null || detail.review_count === undefined ? 0 : detail.review_count,
          reviews_summary: detail.reviews_summary || "",
          address: detail.address || tile.address,
        };
        checked.push(entry);
        let reason = "";
        if (value === null) reason = "unreadable_price";
        else if (bar > 0 && ratingPercent === null) reason = "no_rating";
        else if (bar > 0 && ratingPercent < bar) reason = "below_min_rating";
        if (reason === "") {
          chosen = entry;
          stopped = "found";
          break;
        }
        skipped.push({
          rank: entry.rank,
          name: entry.name,
          price: entry.price,
          price_value: entry.price_value,
          rating_percent: entry.rating_percent,
          review_count: entry.review_count,
          reason: reason,
          address: entry.address,
        });
      }
      if (chosen !== null || stopped === "page_budget") break;
      nextPath = page.next_page || "";
    }

    walks.push({
      department: target.department,
      department_parents: target.department_parents,
      department_path: target.department_path,
      total_matches: totalMatches,
      amount_text: amountText,
      pages_read: pagesRead,
      products_checked: checked.length,
      stopped_because: stopped,
      chosen: chosen,
      skipped: skipped,
    });
  }

  // The cart is read before anything is posted: a product it already holds would gain quantity
  // instead of being appended, and its existing rows also decide what the final totals count.
  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const cartBefore = parse(browser.exec(cartScript()));

  const added = [];
  const alreadyPresent = [];
  const leftOut = [];
  const unfilled = [];
  const toPost = [];
  const seenPick = {};
  let runningSubtotal = 0;

  for (let d = 0; d < walks.length; d = d + 1) {
    const walk = walks[d];
    const pick = walk.chosen;
    if (!pick) {
      unfilled.push({
        department: walk.department,
        stopped_because: walk.stopped_because,
        total_matches: walk.total_matches,
        amount_text: walk.amount_text,
      });
      continue;
    }
    const cost = round2(units * pick.price_value);
    if (seenPick[pick.address]) {
      leftOut.push({
        department: walk.department,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cost: cost,
        rating_percent: pick.rating_percent,
        running_subtotal: runningSubtotal,
        would_be_subtotal: round2(runningSubtotal + cost),
        over_budget_by: 0,
        reason: "already_selected",
        address: pick.address,
      });
      continue;
    }
    seenPick[pick.address] = true;
    let held = null;
    for (let i = 0; i < cartBefore.rows.length; i = i + 1) {
      if (sameTitle(cartBefore.rows[i].name, pick.name)) {
        held = cartBefore.rows[i];
        break;
      }
    }
    if (held) {
      alreadyPresent.push({
        department: walk.department,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cart_quantity: held.quantity,
        address: pick.address,
      });
      continue;
    }
    if (round2(runningSubtotal + cost) > cap) {
      leftOut.push({
        department: walk.department,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cost: cost,
        rating_percent: pick.rating_percent,
        running_subtotal: runningSubtotal,
        would_be_subtotal: round2(runningSubtotal + cost),
        over_budget_by: round2(runningSubtotal + cost - cap),
        reason: "over_budget",
        address: pick.address,
      });
      continue;
    }
    runningSubtotal = round2(runningSubtotal + cost);
    added.push({
      department: walk.department,
      name: pick.name,
      price: pick.price,
      price_value: pick.price_value,
      rating_percent: pick.rating_percent,
      rating_stars: pick.rating_stars,
      cost: cost,
      running_subtotal: runningSubtotal,
      quantity: units,
      variant: "",
      status: null,
      address: pick.address,
    });
    toPost.push({ path: pathOf(pick.address), quantity: units });
  }

  if (toPost.length > 0) {
    const posted = parse(browser.exec(addScript(toPost), { timeout: "180s" })).added || [];
    for (let i = 0; i < posted.length && i < added.length; i = i + 1) {
      added[i].variant = posted[i].variant || "";
      added[i].status = posted[i].status;
    }
  }

  browser.open("/checkout/cart");
  browser.waitFor(CART_READY, { timeoutMs: 10_000 });
  const cartAfter = parse(browser.exec(cartScript()));

  let matchesBasket = true;
  for (let i = 0; i < added.length && matchesBasket; i = i + 1) {
    let found = false;
    for (let j = 0; j < cartAfter.rows.length; j = j + 1) {
      if (sameTitle(cartAfter.rows[j].name, added[i].name)) {
        found = true;
        break;
      }
    }
    if (!found) matchesBasket = false;
  }
  if (matchesBasket && cartAfter.rows.length !== added.length) matchesBasket = false;

  return {
    departments: walks,
    min_rating_percent: bar,
    budget: cap,
    quantity: units,
    added: added,
    already_present: alreadyPresent,
    left_out: leftOut,
    unfilled: unfilled,
    added_count: added.length,
    added_subtotal: runningSubtotal,
    added_subtotal_text: money(runningSubtotal),
    cart_before: cartBefore.rows,
    cart: cartAfter.rows,
    cart_matches_basket: matchesBasket,
    totals: cartAfter.totals,
  };
}

runApi(import.meta.url, meta, run);

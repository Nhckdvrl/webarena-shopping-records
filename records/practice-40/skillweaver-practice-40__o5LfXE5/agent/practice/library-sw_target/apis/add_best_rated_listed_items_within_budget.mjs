import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "add_best_rated_listed_items_within_budget",
  description:
    "Fill a cart with one unit of the best-rated product for each of several listed items, choosing among the first few " +
    "relevance search matches of each item's words, never taking a product whose own page price is above a ceiling, " +
    "keeping the picks' combined cost within a budget, skipping any product the cart already holds, and then reporting " +
    "each item's choice and rejected candidates, the products passed over, and the cart's own line items with its " +
    "Subtotal, Shipping and Order Total. The procedure is: read the live cart page's line items first, because a product " +
    "the cart already holds is not appended a second time — its add raises that row's quantity instead; then, per listed " +
    "item, open the store's relevance search for the item's words (the plain /catalogsearch/result/?q=<item> address, no " +
    "order parameters, since a loose phrase is resolved by relevance and a price order over the same phrase leads to " +
    "unrelated one-cent goods) and read ONLY the grid's tiles, div.column.main ol.product-items; take the first " +
    "`candidates` tiles of that page in listing order; open each candidate's own product page and read its title, price, " +
    "rating percentage and review count there, because the search tiles carry no rating at all; reject a candidate whose " +
    "own page price is above `max_price`, whose page shows no rating at all, or whose title the cart already holds; and " +
    "choose as the item's pick the remaining candidate with the highest rating percentage. A tie on rating goes to the " +
    "cheaper product and then to the store's own listing order. The picks are then posted in the order the items were " +
    "listed, one unit each from that product page's own add-to-cart form, with the running subtotal checked before each " +
    "post, and the live cart page is opened again for its rows and Summary figures. Unexpected but normal: an item can " +
    "have no pick at all, and that is reported rather than replaced with a worse or dearer product — the observed " +
    "'ginger ale' search had all three of its first matches above the ceiling ($38.94, $51.77 and $40.00), so no ginger " +
    "ale was chosen and the item is listed in `unfilled` with the reason; an unreviewed candidate has no rating element " +
    "and its page reads 'Be the first to review this product', so it can never be the best rated and is reported as " +
    "'no_rating' rather than as a zero score. A relevance page is reached by a loose phrase and is not a title filter by " +
    "itself, but on this store the phrase's genuine product is normally its first tile, so the first few tiles are the " +
    "population the choice ranges over and the rest of the page is returned with the tiles read. The tiles must be read " +
    "from the grid: the header mini-cart renders one li.product-item per cart row AHEAD of the listing, so a " +
    "document-wide read starts in the session cart's order (with twelve rows in the cart a document-wide read would have " +
    "begun with those twelve). The budget is applied per pick in list order: a pick whose cost would push the running " +
    "subtotal above `budget` is not posted but reported in `left_out` with the subtotal it would have made and the amount " +
    "it would have exceeded by, and the items behind it are still considered. An add answers with the product page plus a " +
    "'JavaScript seems to be disabled in your browser' notice and the row appears anyway, so the outcome is read from " +
    "the cart page and each add's own HTTP status is reported; a product with a required option group is added with the " +
    "first listed choice of every group, whose label is what the cart row then shows. The cart's Subtotal, Shipping and " +
    "Order Total belong to the whole cart, not to the picks: rows from earlier visits stay in them, and the shipping " +
    "charge is a table keyed on the cart's value rather than a constant despite its 'Flat Rate - Fixed' label, so both " +
    "are read back from the page instead of computed. An emptied cart shows no Summary block at all, so its totals come " +
    "back as empty strings rather than '$0.00'.",
  params: {
    shopping_items: {
      type: "string",
      description:
        "The items to buy one product each for, written as a shopper would type them, one per line (a semicolon " +
        "separates them too), e.g. 'stove top turkey stuffing'. Each entry is searched as its own relevance query and " +
        "resolved from the first few tiles of that page.",
    },
    max_price: {
      type: "number",
      description:
        "Highest own product-page price a product may have to be chosen, in the store's currency units, e.g. 25 for " +
        "$25.00; a product priced exactly at it qualifies, one above it is rejected with reason 'above_price_cap' " +
        "whatever its rating.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined cost of the products this call adds, in the store's currency units, e.g. 60 for $60.00; the " +
        "running subtotal (quantity times each pick's page price) is kept at or below it and a pick that would cross it " +
        "is reported in `left_out` instead of posted.",
    },
    candidates: {
      type: "number",
      optional: true,
      description:
        "How many of each item's relevance search matches to consider, a whole number of at least 1, default 3; the " +
        "first tiles of the item's relevance page in listing order. Each one costs a product-page load.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each pick that goes in; a whole number of at least 1, default 1.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most relevance result pages to walk per item while fewer than `candidates` tiles have been collected, a whole " +
        "number of at least 1, default 3; one page normally holds twelve tiles, so this only matters for a tiny page.",
    },
  },
  returns:
    "{shopping_items, candidates, max_price, budget, quantity, items: [{item, total_matches, amount_text, pages_read, " +
    "tiles_read, candidates: [{rank, name, tile_price, price, price_value, rating_percent, rating_stars, review_count, " +
    "reviews_summary, outcome, cart_quantity, address}], pick_index, chosen}], added: [{rank, item, name, price, " +
    "price_value, rating_percent, cost, running_subtotal, quantity, option_values, add_notice, status, address}], " +
    "left_out: [{item, name, price, price_value, cost, rating_percent, running_subtotal, would_be_subtotal, " +
    "over_budget_by, reason, address}], unfilled: [{item, reason, total_matches, amount_text}], added_count, " +
    "added_subtotal, cart_before: [{name, quantity, variant, price, subtotal}], totals_before: {subtotal, shipping, " +
    "order_total}, cart: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, order_total}} — " +
    "`items` holds one entry per listed item in list order: `total_matches` and `amount_text` are that item's relevance " +
    "page toolbar count and the sentence it was read from ('Items 1-12 of 41791'), `pages_read` how many result pages " +
    "were walked and `tiles_read` how many distinct tiles they held. Its `candidates` are the first `candidates` tiles " +
    "in listing order with rank 1 first: `tile_price` the currency string the tile printed, `price` and `price_value` " +
    "the product page's own price (string and number, null when unreadable), `rating_percent` the page's score out of " +
    "100 or null when the page shows none, `rating_stars` that over 20 to one decimal place, `review_count` 0 for a " +
    "page inviting the first review, `reviews_summary` the page's review line, and `outcome` one of 'chosen', " +
    "'lower_rating' (eligible but another candidate was rated higher), 'above_price_cap', 'no_rating', " +
    "'already_in_cart' (with `cart_quantity`, the units the cart holds) or 'unreadable_price'. `pick_index` is the rank " +
    "of the chosen candidate or 0 when the item had none, and `chosen` its entry or null. `added` lists the picks " +
    "actually posted, in the order they went in, with `cost` quantity times price, the `running_subtotal` after each, " +
    "the `option_values` posted and the add's HTTP `status` and `add_notice`. `left_out` lists the picks not posted — " +
    "a pick over the budget with the `running_subtotal`, `would_be_subtotal` and `over_budget_by` it would have made, or " +
    "a pick whose product another item already put in, with reason 'over_budget' or 'already_added'. `unfilled` lists " +
    "each item with no pick, its `reason` ('all_above_price_cap', 'no_rated_candidate' or 'no_eligible_candidate'), and " +
    "that item's toolbar count and sentence. `cart_before` and `cart` are the cart page's line items before and after " +
    "this call in cart order, with option values as the page's own 'Label / value' pairs, and `totals_before` and " +
    "`totals` its Summary block's currency strings, empty for anything it does not show.",
  usage_log: [
    "iter_37: this call was not run here; its work was carried out by same-origin in-page scripts through penguin " +
      "browser. With candidates 3, max_price 25, budget 60 and quantity 1 over 'stove top turkey stuffing', 'ginger ale' " +
      "and 'princess sprinkle mix' in a cart that already held twelve unrelated rows, the answer this API reports is: " +
      "the stuffing search ('Items 1-12 of 41791') with Stove Top Turkey Stuffing Mix (12 oz Boxes, Pack of 2) $8.49 at " +
      "85 % chosen, Campbell's Gravy, Turkey $57.29 at 82 % rejected as 'above_price_cap' and Sadaf Stuffed Vine Leaves " +
      "$20.23 rejected as 'no_rating'; the ginger ale search ('… of 974') unfilled, all three of its matches above the " +
      "ceiling ($38.94 and $51.77 unrated, Reed's Zero Sugar Real Ginger Ale $40.00 at 70 %); the sprinkle search ('… of " +
      "7499') with Light Pink Decorating Sprinkle Mix 2OZ $8.00 at 70 % chosen over Belle Of The Ball $23.50 at 63 % " +
      "('lower_rating') and the unrated $5.00 Edible Cupcake Toppers ('no_rating').",
    "iter_37: the two picks cost $8.49 + $8.00 = $16.49 against the $60.00 budget, so nothing was left out for the " +
      "budget and the run reports added_count 2, added_subtotal $16.49.",
    "iter_37: the relevance page of each phrase held exactly twelve grid tiles, and because the walk read only " +
      "div.column.main ol.product-items the twelve rows the cart already held did not leak in — a document-wide read " +
      "would have begun with those twelve, in cart order, ahead of the matches.",
    "iter_37: every candidate's price and rating were read on its own product page, not from the tile: the tiles carry " +
      "only title, price and image, so a rating-ranked choice over the first three matches costs one product page per " +
      "candidate (nine here), and the page prices reproduced the tile prices exactly.",
    "iter_37: an unrated candidate is common in a relevance list — the $20.23 vine leaves and the $5.00 cupcake " +
      "toppers both read 'Be the first to review this product' with no rating element — so 'no_rating' is a real " +
      "outcome and never the same thing as a score of zero.",
    "iter_37: the ginger ale item had no lawful pick: all three of its first matches cost more than the $25.00 ceiling " +
      "on their own pages ($38.94, $51.77, $40.00), the last one being rated 70 %, so the cap removed it whatever its " +
      "rating. Reporting the item as unfilled, rather than substituting a dearer or unrated product, is what this API " +
      "does with no candidate left.",
    "iter_37: both adds posted the product page's own form and answered 200 with the product page and the " +
      "JavaScript-disabled notice, and the rows appeared anyway: the stuffing carried 'Size / 12 Ounce (Pack of 1)' and " +
      "the sprinkle mix 'Size / 2 Ounce (Pack of 1)', each the first listed choice of its single option group.",
    "iter_37: the cart page then held fourteen rows, the two picks last ($8.00 and $8.49) behind the twelve earlier " +
      "ones at one unit each, with Subtotal $68.44, Shipping (Flat Rate - Fixed) $75.00 and Order Total $143.44 — the " +
      "picks' $16.49 is only part of the Subtotal ($51.95 + $16.49), and the shipping charge was the store's own " +
      "recalculation on that cart, not a figure derived from the picks.",
  ],
};

function normText(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
}

function keyOf(value) {
  return normText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function money(value) {
  return Math.round(value * 100) / 100;
}

function parsePrice(text) {
  const match = /-?[0-9][0-9,]*(\.[0-9]+)?/.exec(normText(text).replace(/[^0-9.,-]/g, ""));
  if (!match) return null;
  const value = Number(match[0].replace(/,/g, ""));
  return Number.isFinite(value) ? money(value) : null;
}

function readJson(raw, what) {
  if (raw === null || raw === undefined) throw new Error(what + " returned nothing.");
  if (typeof raw !== "string") return raw;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(what + " did not return JSON: " + raw.slice(0, 200));
  }
  return parsed;
}

function wholeNumber(value, name, min) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min) {
    throw new Error(name + " must be a whole number of at least " + min + ".");
  }
  return number;
}

function pathOf(address) {
  const href = String(address === null || address === undefined ? "" : address);
  const scheme = href.indexOf("://");
  if (scheme === -1) return href.charAt(0) === "/" ? href : "/" + href;
  const rest = href.slice(scheme + 3);
  const slash = rest.indexOf("/");
  return slash === -1 ? "/" : rest.slice(slash);
}

function splitList(value) {
  return normText(value)
    .split(/[\n;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function cartRowFor(items, name) {
  const target = keyOf(name);
  if (target === "") return null;
  for (let i = 0; i < items.length; i += 1) {
    if (keyOf(items[i].name) === target) return items[i];
  }
  for (let i = 0; i < items.length; i += 1) {
    const key = keyOf(items[i].name);
    if (key.length < 12 || target.length < 12) continue;
    if (key.indexOf(target) !== -1 || target.indexOf(key) !== -1) return items[i];
  }
  return null;
}

function cartScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const items = [];
const rows = document.querySelectorAll("tr.item-info");
for (let i = 0; i < rows.length; i = i + 1) {
  const row = rows[i];
  const nameEl = row.querySelector(".product-item-name");
  const qtyEl = row.querySelector("input.qty");
  const pairs = row.querySelectorAll("dl.item-options dt, dl.item-options dd");
  const parts = [];
  for (let j = 0; j < pairs.length; j = j + 1) {
    const text = norm(pairs[j].textContent);
    if (pairs[j].tagName === "DT" || parts.length === 0) parts.push(text);
    else parts.push(parts.pop() + " / " + text);
  }
  let priceEl = row.querySelector(".cart-price .price, .price");
  let lineEl = row.querySelector(".subtotal .price");
  if (!lineEl) lineEl = priceEl;
  items.push({
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(priceEl ? priceEl.textContent : ""),
    subtotal: norm(lineEl ? lineEl.textContent : "")
  });
}
const totals = { subtotal: "", shipping: "", order_total: "" };
const allRows = document.querySelectorAll("tr");
for (let i = 0; i < allRows.length; i = i + 1) {
  const labelEl = allRows[i].querySelector("th, .mark");
  let amountEl = allRows[i].querySelector(".amount .price");
  if (!amountEl) amountEl = allRows[i].querySelector(".price");
  if (!labelEl || !amountEl) continue;
  const label = norm(labelEl.textContent).toLowerCase();
  const value = norm(amountEl.textContent);
  if (!/[0-9]/.test(value)) continue;
  if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
  else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
  else if (label.indexOf("shipping") !== -1) totals.shipping = value;
}
return JSON.stringify({ items: items, totals: totals, empty: items.length === 0 });
`;
}

function gridScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const digits = String(text).replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return isNaN(value) ? null : value;
};
const grid = document.querySelector("div.column.main ol.product-items") || document.querySelector("ol.product-items");
const tiles = [];
if (grid) {
  const inside = grid.querySelectorAll("li.product-item");
  for (let i = 0; i < inside.length; i = i + 1) tiles.push(inside[i]);
} else {
  const all = document.querySelectorAll("li.product-item");
  for (let i = 0; i < all.length; i = i + 1) {
    if (all[i].closest("ol#mini-cart")) continue;
    tiles.push(all[i]);
  }
}
const items = [];
const seen = {};
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  let link = tile.querySelector("a.product-item-link");
  if (!link) link = tile.querySelector(".product-item-name a");
  if (!link) continue;
  const name = norm(link.textContent);
  const address = link.href;
  if (!name || !address || seen[address]) continue;
  seen[address] = true;
  const priceEl = tile.querySelector(".price");
  const priceText = norm(priceEl ? priceEl.textContent : "");
  items.push({ name: name, price: priceText, price_value: toNumber(priceText), address: address });
}
const amountEl = document.querySelector(".toolbar-amount") || document.querySelector(".toolbar");
const amountText = norm(amountEl ? amountEl.textContent : "");
let totalMatches = null;
const range = /(\\d[\\d,]*)\\s*[\\-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
if (range) totalMatches = toNumber(range[3]);
let nextPage = "";
const nextEl = document.querySelector(".pages a.action.next");
if (nextEl) {
  const href = new URL(nextEl.href);
  nextPage = href.pathname + href.search;
}
return JSON.stringify({ total_matches: totalMatches, amount_text: amountText, next_page: nextPage, items: items });
`;
}

function pageScript() {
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
const toNumber = function (text) {
  const digits = String(text).replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return isNaN(value) ? null : value;
};
const titleEl = first([".page-title span", "h1.page-title", ".product-info-main .page-title", "h1"]);
const priceEl = first([
  ".product-info-main .price-wrapper .price",
  ".price-wrapper .price",
  ".product-info-main .price",
  "span.price"
]);
const priceText = norm(priceEl ? priceEl.textContent : "");
const ratingEl = first([
  ".product-info-main .rating-summary .rating-result",
  ".product-reviews-summary .rating-result",
  ".rating-summary .rating-result"
]);
const ratingTitle = ratingEl ? norm(ratingEl.getAttribute("title")) : "";
const reviewEl = first([".product-reviews-summary .reviews-actions", ".reviews-actions"]);
const reviewsLine = norm(reviewEl ? reviewEl.textContent : "");
let reviewCount = null;
const countMatch = /(\\d[\\d,]*)\\s+Review/i.exec(reviewsLine);
if (countMatch) reviewCount = toNumber(countMatch[1]);
else if (/be the first to review/i.test(reviewsLine)) reviewCount = 0;
let ratingPercent = null;
const percentMatch = /([0-9]+(?:\\.[0-9]+)?)\\s*%/.exec(ratingTitle);
if (percentMatch) ratingPercent = Number(percentMatch[1]);
return JSON.stringify({
  name: norm(titleEl ? titleEl.textContent : ""),
  price: priceText,
  price_value: toNumber(priceText),
  rating_percent: ratingPercent,
  review_count: reviewCount,
  reviews_summary: reviewsLine,
  has_add_form: !!document.querySelector("form#product_addtocart_form"),
  address: location.href
});
`;
}

function addScript(quantity) {
  return `
const form = document.querySelector("form#product_addtocart_form");
if (!form) return JSON.stringify({ status: 0, options: [], js_notice: false });
const body = new URLSearchParams();
const productField = form.querySelector('input[name="product"]');
const itemField = form.querySelector('input[name="item"]');
const keyField = form.querySelector('input[name="form_key"]');
body.append("product", productField ? productField.value : "");
if (itemField) body.append("item", itemField.value);
body.append("form_key", keyField ? keyField.value : "");
body.append("qty", String(${Number(quantity)}));
const fields = form.querySelectorAll('select[name^="options["], input[type=radio][name^="options["]');
const order = [];
const groups = {};
for (let i = 0; i < fields.length; i = i + 1) {
  const field = fields[i];
  const name = field.getAttribute("name");
  if (!name) continue;
  if (!groups[name]) {
    groups[name] = [];
    order.push(name);
  }
  if (field.tagName === "SELECT") {
    for (let j = 0; j < field.options.length; j = j + 1) {
      const option = field.options[j];
      if (!option.value) continue;
      groups[name].push({ value: option.value, checked: !!option.selected });
    }
  } else if (field.value) {
    groups[name].push({ value: field.value, checked: !!field.checked });
  }
}
const chosen = [];
for (let i = 0; i < order.length; i = i + 1) {
  const list = groups[order[i]];
  let pick = null;
  for (let j = 0; j < list.length; j = j + 1) {
    if (list[j].checked) {
      pick = list[j];
      break;
    }
  }
  if (!pick && list.length > 0) pick = list[0];
  if (!pick) continue;
  body.append(order[i], pick.value);
  chosen.push({ option: order[i], value: pick.value });
}
const action = new URL(form.getAttribute("action"), location.origin);
const response = await fetch(action.pathname + action.search, {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: body.toString()
});
const text = await response.text();
return JSON.stringify({ status: response.status, options: chosen, js_notice: /JavaScript seems to be disabled/i.test(text) });
`;
}

export async function run({ shopping_items, candidates, max_price, budget, quantity, max_pages }) {
  const list = splitList(shopping_items);
  if (list.length === 0) throw new Error("shopping_items holds no item to buy.");
  const wantedCount = candidates === undefined ? 3 : wholeNumber(candidates, "candidates", 1);
  const priceCap = Number(max_price);
  if (!Number.isFinite(priceCap) || priceCap < 0) throw new Error("max_price must be a number of at least 0.");
  const limit = Number(budget);
  if (!Number.isFinite(limit) || limit < 0) throw new Error("budget must be a number of at least 0.");
  const units = quantity === undefined ? 1 : wholeNumber(quantity, "quantity", 1);
  const pageBudget = max_pages === undefined ? 3 : wholeNumber(max_pages, "max_pages", 1);

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 10_000 },
  );
  const before = readJson(browser.exec(cartScript()), "The cart read");
  const cartBefore = before.items || [];

  const itemReports = [];

  for (let i = 0; i < list.length; i += 1) {
    const phrase = list[i];
    const collected = [];
    const seenAddress = {};
    let itemsFound = 0;
    let amountText = "";
    let pagesRead = 0;
    let nextPath = "/catalogsearch/result/?q=" + encodeURIComponent(phrase);

    while (nextPath !== "" && pagesRead < pageBudget && collected.length < wantedCount) {
      browser.open(nextPath);
      browser.waitFor(
        "document.querySelector('div.column.main ol.product-items li.product-item') || " +
          "/Your search returns no results|no results|Search Results/i.test(document.body.textContent)",
        { timeoutMs: 15_000 },
      );
      const page = readJson(browser.exec(gridScript()), "The search page read");
      pagesRead += 1;
      if (page.total_matches !== null && page.total_matches !== undefined) itemsFound = page.total_matches;
      if (page.amount_text) amountText = page.amount_text;
      const tiles = page.items || [];
      for (let t = 0; t < tiles.length && collected.length < wantedCount; t += 1) {
        const tile = tiles[t];
        if (seenAddress[tile.address]) continue;
        seenAddress[tile.address] = true;
        collected.push(tile);
      }
      nextPath = tiles.length > 0 ? page.next_page || "" : "";
    }

    const candidatesList = [];
    let pickIndex = 0;

    for (let c = 0; c < collected.length; c += 1) {
      const tile = collected[c];
      browser.open(pathOf(tile.address));
      browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
      const details = readJson(browser.exec(pageScript()), "The product page read");
      const name = details.name || tile.name;
      const priceValue =
        details.price_value === null || details.price_value === undefined
          ? parsePrice(details.price)
          : money(Number(details.price_value));
      const priceText = details.price ? details.price : tile.price;
      const rating = details.rating_percent === null || details.rating_percent === undefined ? null : Number(details.rating_percent);
      const entry = {
        rank: c + 1,
        name: name,
        tile_price: tile.price,
        price: priceText,
        price_value: priceValue,
        rating_percent: rating,
        rating_stars: rating === null ? null : Math.round((rating / 20) * 10) / 10,
        review_count: details.review_count === null || details.review_count === undefined ? 0 : Number(details.review_count),
        reviews_summary: details.reviews_summary || "",
        outcome: "",
        cart_quantity: null,
        address: details.address || tile.address,
      };
      const heldRow = cartRowFor(cartBefore, name);
      if (priceValue === null) entry.outcome = "unreadable_price";
      else if (priceValue > priceCap) entry.outcome = "above_price_cap";
      else if (heldRow) {
        entry.outcome = "already_in_cart";
        entry.cart_quantity = heldRow.quantity;
      } else if (rating === null) entry.outcome = "no_rating";
      else entry.outcome = "lower_rating";
      entry.has_add_form = details.has_add_form === true;
      candidatesList.push(entry);
    }

    let best = null;
    for (let c = 0; c < candidatesList.length; c += 1) {
      const entry = candidatesList[c];
      if (entry.outcome !== "lower_rating") continue;
      if (best === null) best = entry;
      else if (entry.rating_percent > best.rating_percent) best = entry;
      else if (
        entry.rating_percent === best.rating_percent &&
        entry.price_value !== null &&
        (best.price_value === null || entry.price_value < best.price_value)
      )
        best = entry;
    }
    if (best !== null) {
      best.outcome = "chosen";
      pickIndex = best.rank;
    }

    itemReports.push({
      item: phrase,
      total_matches: itemsFound,
      amount_text: amountText,
      pages_read: pagesRead,
      tiles_read: collected.length,
      candidates: candidatesList,
      pick_index: pickIndex,
      chosen: best,
    });
  }

  let running = 0;
  const added = [];
  const leftOut = [];
  const unfilled = [];
  const addedAddresses = {};

  for (let i = 0; i < itemReports.length; i += 1) {
    const report = itemReports[i];
    const pick = report.chosen;
    if (pick === null) {
      const reasons = report.candidates.map((entry) => entry.outcome);
      let reason = "no_eligible_candidate";
      if (reasons.length === 0) reason = "no_search_match";
      else if (reasons.every((value) => value === "above_price_cap")) reason = "all_above_price_cap";
      else if (reasons.every((value) => value === "no_rating" || value === "above_price_cap"))
        reason = "no_rated_candidate";
      unfilled.push({
        item: report.item,
        reason: reason,
        total_matches: report.total_matches,
        amount_text: report.amount_text,
      });
      continue;
    }
    if (addedAddresses[pick.address]) {
      leftOut.push({
        item: report.item,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cost: money(pick.price_value * units),
        rating_percent: pick.rating_percent,
        running_subtotal: money(running),
        would_be_subtotal: money(running + pick.price_value * units),
        over_budget_by: 0,
        reason: "already_added",
        address: pick.address,
      });
      continue;
    }
    const cost = money(pick.price_value * units);
    const wouldBe = money(running + cost);
    if (wouldBe > limit + 0.0001) {
      leftOut.push({
        item: report.item,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cost: cost,
        rating_percent: pick.rating_percent,
        running_subtotal: money(running),
        would_be_subtotal: wouldBe,
        over_budget_by: money(wouldBe - limit),
        reason: "over_budget",
        address: pick.address,
      });
      continue;
    }
    browser.open(pathOf(pick.address));
    browser.waitFor("document.querySelector('form#product_addtocart_form')", { timeoutMs: 15_000 });
    const posted = readJson(browser.exec(addScript(units)), "The add-to-cart post");
    const status = Number(posted.status || 0);
    if (status < 200 || status >= 300) {
      leftOut.push({
        item: report.item,
        name: pick.name,
        price: pick.price,
        price_value: pick.price_value,
        cost: cost,
        rating_percent: pick.rating_percent,
        running_subtotal: money(running),
        would_be_subtotal: money(running + cost),
        over_budget_by: 0,
        reason: "add_failed_" + status,
        address: pick.address,
      });
      continue;
    }
    running = wouldBe;
    addedAddresses[pick.address] = true;
    added.push({
      rank: added.length + 1,
      item: report.item,
      name: pick.name,
      price: pick.price,
      price_value: pick.price_value,
      rating_percent: pick.rating_percent,
      cost: cost,
      running_subtotal: running,
      quantity: units,
      option_values: (posted.options || []).map((option) => option.value),
      add_notice: posted.js_notice === true,
      status: status,
      address: pick.address,
    });
  }

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 10_000 },
  );
  const after = readJson(browser.exec(cartScript()), "The cart read after the adds");

  return {
    shopping_items: list,
    candidates: wantedCount,
    max_price: money(priceCap),
    budget: money(limit),
    quantity: units,
    items: itemReports.map((report) => ({
      item: report.item,
      total_matches: report.total_matches,
      amount_text: report.amount_text,
      pages_read: report.pages_read,
      tiles_read: report.tiles_read,
      candidates: report.candidates.map((entry) => ({
        rank: entry.rank,
        name: entry.name,
        tile_price: entry.tile_price,
        price: entry.price,
        price_value: entry.price_value,
        rating_percent: entry.rating_percent,
        rating_stars: entry.rating_stars,
        review_count: entry.review_count,
        reviews_summary: entry.reviews_summary,
        outcome: entry.outcome,
        cart_quantity: entry.cart_quantity,
        address: entry.address,
      })),
      pick_index: report.pick_index,
      chosen:
        report.chosen === null
          ? null
          : {
              rank: report.chosen.rank,
              name: report.chosen.name,
              price: report.chosen.price,
              price_value: report.chosen.price_value,
              rating_percent: report.chosen.rating_percent,
              rating_stars: report.chosen.rating_stars,
              review_count: report.chosen.review_count,
              address: report.chosen.address,
            },
    })),
    added: added,
    left_out: leftOut,
    unfilled: unfilled,
    added_count: added.length,
    added_subtotal: money(running),
    cart_before: cartBefore,
    totals_before: before.totals,
    cart: after.items || [],
    totals: after.totals,
  };
}

runApi(import.meta.url, meta, run);

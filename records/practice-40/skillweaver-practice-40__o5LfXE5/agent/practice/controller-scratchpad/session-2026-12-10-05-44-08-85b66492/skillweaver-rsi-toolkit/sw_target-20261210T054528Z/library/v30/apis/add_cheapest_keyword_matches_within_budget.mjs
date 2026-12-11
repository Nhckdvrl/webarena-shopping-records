import { browser, runApi } from "./skillweaver-api.mjs";

// The store lists a search cheapest first only with BOTH order parameters: product_list_order=price on its own
// lists the most expensive product first, and it is product_list_dir=asc that reverses it.
const PRICE_ASC = "&product_list_order=price&product_list_dir=asc";

export const meta = {
  name: "add_cheapest_keyword_matches_within_budget",
  description:
    "Fill a cart from a keyword search: order the matches by price from the cheapest up, keep only the products whose " +
    "own title really holds the required words, add one unit of each in that price order while the batch's combined " +
    "cost stays within a budget, skip every product the cart already holds, and stop once the wanted number has gone in " +
    "— then report which products went in, which were turned away and why, and the cart's own line items with its " +
    "Subtotal, Shipping and Order Total. The procedure is: read the live cart page's line items first (that is what a " +
    "product already held has to be compared against, because re-adding one raises its existing row's quantity instead " +
    "of adding a unit); open the search at /catalogsearch/result/?q=<keyword> with product_list_order=price and " +
    "product_list_dir=asc and read its grid tiles in listing order; drop the tiles whose title lacks the required words " +
    "as whole words; open each surviving candidate's own product page for its title and price and decide there; and for " +
    "each product that clears everything, post that page's own add-to-cart form (its session form key, the quantity and " +
    "the first listed choice of every required option group) before moving on. The live cart page is then opened again " +
    "for its rows and its Summary figures. Unexpected but normal: a keyword match is not a title filter — the 'tea' " +
    "search reported 'Items 1-12 of 3101' and only five of its twelve cheapest tiles held the word at all — so " +
    "`title_words` is what makes the title condition exact, and the words are matched as whole words on a " +
    "punctuation-and-case-insensitive key, so 'Tea', 'Tea Tree Oil' and 'High Tea' qualify while a title holding only " +
    "'teas' or 'steam' does not. The store's own order breaks price ties and it is the listing order that decides which " +
    "of them is taken: two $1.59 products sat at ranks 10 and 11 of one ascending page and the earlier one was added, " +
    "so a tie is never re-sorted by title. The first page's grid holds twelve products; the store's own next-page link " +
    "is followed through `max_pages` pages only when fewer than `count` products have gone in. The price ceiling ends " +
    "the walk: a tile priced above `max_price` cannot be a candidate and, since the listing ascends, nothing behind it " +
    "can be either, so that tile is reported in `stopped_at` and the walk stops there; a product whose own page price " +
    "turns out to be above the ceiling is skipped with reason 'above_price_cap' instead. The budget is applied per " +
    "product against the running subtotal, the cost being quantity times the product page's price, and a product that " +
    "would cross it is skipped and reported with the amount by which it would have exceeded it rather than posted; the " +
    "walk goes on considering the products behind it. A product the cart already holds is skipped and reported with the " +
    "units the cart holds of it, because a re-add would raise that row instead of creating a second one. Tiles have to " +
    "come from the grid inside div.column.main: the header mini-cart renders one li.product-item per cart row AHEAD of " +
    "the listing, so a document-wide tile query begins in the session cart's order and reports the cart's own products " +
    "as the cheapest matches (observed here: three cart rows at $4.74, $1.01 and $0.24 came back in front of the twelve " +
    "grid tiles, which is why this version reads the grid only, falling back to the document's tiles with the " +
    "mini-cart's dropped). An add answers with the product page again plus a 'JavaScript seems to be disabled in your " +
    "browser' notice instead of the cart, and the row is added anyway, so the outcome is read from the cart page at the " +
    "end and each add's own HTTP status is reported; a product with a required option group is added with the first " +
    "listed choice of every group, whose labels are not in the visible markup and are therefore reported as the posted " +
    "values while the cart read gives the labels it actually holds. The cart's Subtotal, Shipping and Order Total belong " +
    "to the whole cart, not to this batch: rows from earlier visits stay in them, the shipping charge is a table keyed " +
    "on the cart's value rather than a constant despite its 'Flat Rate - Fixed' label, and both it and the order total " +
    "are read back after the adds instead of computed. An emptied cart shows no Summary block at all, so its totals come " +
    "back as empty strings rather than '$0.00'.",
  params: {
    keyword: {
      type: "string",
      description:
        "Words to search the catalog for, as a shopper would type them into the header search box, e.g. 'tea'.",
    },
    count: {
      type: "number",
      description:
        "How many products to add; a whole number of at least 1. The walk stops as soon as this many have gone in, " +
        "whatever is left of the listing, so it is the size of the batch and not the number of products examined.",
    },
    max_price: {
      type: "number",
      description:
        "Highest own product-page price a product may have to be added, in the store's currency units, e.g. 20 for " +
        "$20.00; a product priced exactly at it qualifies, one above it is skipped, and the first tile priced above it " +
        "ends the walk.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined cost of the products this call adds, in the store's currency units, e.g. 30 for $30.00; the " +
        "running subtotal (quantity times each product page's price) is kept at or below it and a product that would " +
        "cross it is skipped and reported instead of posted.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each product that goes in; a whole number of at least 1, default 1.",
    },
    title_words: {
      type: "string",
      optional: true,
      description:
        "Words a product's own title must contain, each as a whole word, matched without regard to case or " +
        "punctuation, e.g. 'tea'; leave it out to require every word of `keyword`. A keyword search matches far more " +
        "than titles (the 'tea' search's cheapest page held a sundress and a tote bag), so this is what makes the title " +
        "condition exact.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most result pages of the price-ascending search to walk before giving up, a whole number of at least 1, " +
        "default 3; each page costs one page load and the store shows twelve products a page, so raise it only when a " +
        "long run of tiles fails the title or price test.",
    },
  },
  returns:
    "{keyword, title_words, count, max_price, budget, quantity, total_matches, amount_text, pages_read, title_excluded: " +
    "[{name, price, address}], added: [{rank, name, price, price_value, cost, running_subtotal, quantity, " +
    "option_values, add_notice, status, address}], added_count, added_subtotal, skipped: [{name, price, price_value, " +
    "reason, cost, running_subtotal, would_be_subtotal, over_budget_by, cart_quantity, address}], failed: [{name, " +
    "price, status, address}], stopped_because, stopped_at, cart_before: [{name, quantity, variant, price, subtotal}], " +
    "totals_before: {subtotal, shipping, order_total}, cart: [{name, quantity, variant, price, subtotal}], totals: " +
    "{subtotal, shipping, order_total}} — `title_words` is the list of words the titles were tested on, `total_matches` " +
    "and `amount_text` the search toolbar's whole match count and the sentence it was read from ('Items 1-12 of 3101'), " +
    "and `pages_read` how many result pages were walked. `title_excluded` holds the tiles whose title lacked the words " +
    "— products from other departments that the keyword reached — with the tile's own `price` string. `added` lists the " +
    "products that went in, in the order they were added, rank 1 first: `name` and `price` are read from the product " +
    "page (price as the currency string, e.g. '$1.32'), `price_value` the same as a number, `cost` quantity times price, " +
    "`running_subtotal` the subtotal of that product and the ones before it (the last one is `added_subtotal`), " +
    "`option_values` the custom option values posted (empty for a product without option groups), `add_notice` whether " +
    "the add answered with the JavaScript-disabled notice, and `status` its HTTP status. `skipped` lists every product " +
    "the rules turned away after its page was read, with `reason` one of 'title_without_word' (the product page's own " +
    "title lacks the words although the tile's did not), 'unreadable_price', 'above_price_cap', 'already_in_cart' (with " +
    "`cart_quantity`, the units the cart already held) or 'over_budget' (with `cost`, `running_subtotal`, " +
    "`would_be_subtotal` and `over_budget_by`). `failed` lists any add that did not answer a 2xx status; nothing is " +
    "counted for it. `stopped_because` is 'count_reached', 'price_cap', 'end_of_listing', 'page_budget' or " +
    "'no_result_tiles', and `stopped_at` names the tile that ended a walk on its price ({name, price, price_value}) or " +
    "is null. `cart_before` and `cart` are the cart page's line items before and after this call — every row it holds, " +
    "in cart order, with the option values as the page's own 'Label / value' pairs — and `totals_before` and `totals` " +
    "its Summary block's currency strings, empty strings for anything it does not show (an emptied cart shows none).",
  usage_log: [
    "iter_31: this call was not run here; its walk was carried out with search_products_by_keyword ('tea', sort " +
      "'price_low') plus same-origin in-page scripts that re-read the search grid, opened the title-'tea' candidates' " +
      "product pages and posted the three chosen forms. With count 3, max_price 20 and budget 30 in a cart that held " +
      "three unrelated rows (Kool-Aid drink mix $0.24, Elegant Comfort comforter set $1.01, Hirsh file cabinet $4.74 — " +
      "Subtotal $5.99, Shipping $15.00, Order Total $20.99) the answer this API reports is: title_excluded seven of the " +
      "twelve cheapest tiles ($0.48 sundress, $0.99 dress, $1.02 tote bag, $1.35 wedge sandals, $1.38 sneakers, $1.62 " +
      "bath bombs, $1.94 oatmilk), five candidates read, and three added — Honest Tea Organic Fair Trade Half Tea & Half " +
      "Lemonade $1.32, Hydrocolloid Acne Patches with Tea Tree Oil $1.39 and Monbof Women's Summer Sandals 'High Tea' " +
      "Wedge $1.59 — for added_subtotal $4.30, stopped_because 'count_reached'.",
    "iter_31: the price order of the store decided the third product: Monbof 'High Tea' sandal and Rose and Ivy Spiced " +
      "Tea Mix are both $1.59 and sat at consecutive tiles, the sandal earlier, so the sandal was the third cheapest and " +
      "the tea mix was never needed; every tile price was reproduced exactly by its own product page, so the ceiling " +
      "($20.00) excluded nothing and the budget ($30.00) never bound.",
    "iter_31: the 'tea' keyword reached products of every kind — only 5 of the 12 cheapest tiles held the word at all — " +
      "which is why the title test is applied to the product page's own title as well as the tile's: the tokens have to " +
      "match as whole words ('Honest Tea', 'Tea Tree Oil', 'High Tea'), so a plural or a lookalike word would not pass.",
    "iter_31: the search page's document-wide tile list began with the session cart's three rows ($4.74, $1.01, $0.24) " +
      "in cart order ahead of the grid's twelve tiles, so the price order of that list was broken by the header " +
      "mini-cart; re-reading div.column.main ol.product-items gave the same twelve tiles the caller saw, $0.48 to $1.94 " +
      "ascending. This API therefore reads the grid only.",
    "iter_31: the cart already held no tea candidate, so nothing was skipped as 'already_in_cart'; comparing the cart " +
      "page's tr.item-info rows against each candidate's own title is what makes that check possible, and it has to " +
      "happen because a re-add raises an existing row's quantity rather than adding a unit.",
    "iter_31: the two option-bearing products were added with the first listed choice of every group — the patches " +
      "posted one option value and reached the cart as 'Color / 1PC', the sandals posted two and reached it as " +
      "'Color / Black / Size / 7.5' — while the tea and the tea mix had no option group; all three adds answered 200 " +
      "with the product page and the JavaScript-disabled notice and the rows appeared anyway.",
    "iter_31: the cart afterwards held six rows, Subtotal $10.29 (the $5.99 it already held plus the batch's $4.30), " +
      "Shipping (Flat Rate - Fixed) $30.00 and Order Total $40.29 — the batch's own cost is only part of the Subtotal " +
      "and the shipping charge doubled with the cart's value, so both figures were read from the live cart page rather " +
      "than computed.",
  ],
};

function pathOf(address) {
  const href = String(address === null || address === undefined ? "" : address);
  const scheme = href.indexOf("://");
  if (scheme === -1) return href.charAt(0) === "/" ? href : "/" + href;
  const rest = href.slice(scheme + 3);
  const slash = rest.indexOf("/");
  return slash === -1 ? "/" : rest.slice(slash);
}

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
  const digits = normText(text).replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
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

function titleHasWords(title, words) {
  const key = " " + keyOf(title) + " ";
  for (let i = 0; i < words.length; i += 1) {
    const word = keyOf(words[i]);
    if (word === "") continue;
    if (key.indexOf(" " + word + " ") === -1) return false;
  }
  return true;
}

function findCartRow(cartItems, name) {
  const target = keyOf(name);
  if (target === "") return null;
  for (let i = 0; i < cartItems.length; i += 1) {
    if (keyOf(cartItems[i].name) === target) return cartItems[i];
  }
  for (let i = 0; i < cartItems.length; i += 1) {
    const key = keyOf(cartItems[i].name);
    if (key.length < 12 || target.length < 12) continue;
    if (key.indexOf(target) !== -1 || target.indexOf(key) !== -1) return cartItems[i];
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
const titleEl = first([".page-title span", "h1.page-title", ".product-info-main .page-title", "h1"]);
const priceEl = first([
  ".product-info-main .price-wrapper .price",
  ".price-wrapper .price",
  ".product-info-main .price",
  "span.price"
]);
const priceText = norm(priceEl ? priceEl.textContent : "");
const digits = priceText.replace(/[^0-9.]/g, "");
const out = { name: norm(titleEl ? titleEl.textContent : ""), price: priceText, price_value: digits === "" ? null : Number(digits), has_add_form: !!document.querySelector("form#product_addtocart_form"), address: location.href };
return JSON.stringify(out);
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

export async function run({ keyword, count, max_price, budget, quantity, title_words, max_pages }) {
  const wanted = normText(keyword);
  if (wanted === "") throw new Error("keyword is required.");
  const wantedCount = wholeNumber(count, "count", 1);
  const priceCap = Number(max_price);
  if (!Number.isFinite(priceCap) || priceCap < 0) throw new Error("max_price must be a number of at least 0.");
  const limit = Number(budget);
  if (!Number.isFinite(limit) || limit < 0) throw new Error("budget must be a number of at least 0.");
  const units = quantity === undefined ? 1 : wholeNumber(quantity, "quantity", 1);
  const pageBudget = max_pages === undefined ? 3 : wholeNumber(max_pages, "max_pages", 1);
  const wordList = normText(title_words === undefined ? wanted : title_words)
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (wordList.length === 0) throw new Error("title_words holds no words to test titles on.");

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 10_000 },
  );
  const before = readJson(browser.exec(cartScript()), "The cart read");
  const cartBefore = before.items || [];

  const added = [];
  const skipped = [];
  const failed = [];
  const titleExcluded = [];
  const seen = {};
  let running = 0;
  let pagesRead = 0;
  let totalMatches = null;
  let amountText = "";
  let stoppedBecause = "end_of_listing";
  let stoppedAt = null;
  let nextPath = "/catalogsearch/result/?q=" + encodeURIComponent(wanted) + PRICE_ASC;

  while (nextPath !== "" && pagesRead < pageBudget && added.length < wantedCount) {
    browser.open(nextPath);
    browser.waitFor(
      "document.querySelector('div.column.main ol.product-items li.product-item') || " +
        "/no results|Search Results/i.test(document.body.textContent)",
      { timeoutMs: 15_000 },
    );
    const page = readJson(browser.exec(gridScript()), "The search page read");
    pagesRead += 1;
    if (page.total_matches !== null && page.total_matches !== undefined) totalMatches = page.total_matches;
    if (page.amount_text) amountText = page.amount_text;
    const tiles = page.items || [];
    if (tiles.length === 0) {
      stoppedBecause = "no_result_tiles";
      stoppedAt = null;
      break;
    }
    let hitCap = false;
    for (let i = 0; i < tiles.length && added.length < wantedCount; i += 1) {
      const tile = tiles[i];
      if (!tile.address || seen[tile.address]) continue;
      seen[tile.address] = true;
      if (!titleHasWords(tile.name, wordList)) {
        titleExcluded.push({ name: tile.name, price: tile.price, address: tile.address });
        continue;
      }
      if (tile.price_value !== null && tile.price_value > priceCap) {
        hitCap = true;
        stoppedBecause = "price_cap";
        stoppedAt = { name: tile.name, price: tile.price, price_value: money(tile.price_value) };
        break;
      }
      browser.open(pathOf(tile.address));
      browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
      const details = readJson(browser.exec(pageScript()), "The product page read");
      const name = details.name || tile.name;
      const priceValue =
        details.price_value === null || details.price_value === undefined
          ? parsePrice(details.price)
          : money(Number(details.price_value));
      const pagePrice = details.price || tile.price;
      const address = details.address || tile.address;
      if (!titleHasWords(name, wordList)) {
        skipped.push({
          name: name,
          price: pagePrice,
          price_value: priceValue,
          reason: "title_without_word",
          address: address,
        });
        continue;
      }
      if (priceValue === null) {
        skipped.push({ name: name, price: pagePrice, price_value: null, reason: "unreadable_price", address: address });
        continue;
      }
      if (priceValue > priceCap) {
        skipped.push({
          name: name,
          price: pagePrice,
          price_value: priceValue,
          reason: "above_price_cap",
          address: address,
        });
        continue;
      }
      const heldRow = findCartRow(cartBefore, name);
      if (heldRow) {
        skipped.push({
          name: name,
          price: pagePrice,
          price_value: priceValue,
          reason: "already_in_cart",
          cart_quantity: heldRow.quantity,
          address: address,
        });
        continue;
      }
      const cost = money(priceValue * units);
      const wouldBe = money(running + cost);
      if (wouldBe > limit + 0.0001) {
        skipped.push({
          name: name,
          price: pagePrice,
          price_value: priceValue,
          reason: "over_budget",
          cost: cost,
          running_subtotal: money(running),
          would_be_subtotal: wouldBe,
          over_budget_by: money(wouldBe - limit),
          address: address,
        });
        continue;
      }
      if (!details.has_add_form) {
        failed.push({ name: name, price: pagePrice, status: 0, address: address });
        continue;
      }
      const posted = readJson(browser.exec(addScript(units)), "The add-to-cart post");
      const status = Number(posted.status || 0);
      if (status < 200 || status >= 300) {
        failed.push({ name: name, price: pagePrice, status: status, address: address });
        continue;
      }
      running = wouldBe;
      added.push({
        rank: added.length + 1,
        name: name,
        price: pagePrice,
        price_value: priceValue,
        cost: cost,
        running_subtotal: running,
        quantity: units,
        option_values: (posted.options || []).map((option) => option.value),
        add_notice: posted.js_notice === true,
        status: status,
        address: address,
      });
    }
    if (hitCap) break;
    if (added.length >= wantedCount) {
      stoppedBecause = "count_reached";
      break;
    }
    nextPath = page.next_page || "";
    if (nextPath === "") {
      stoppedBecause = "end_of_listing";
      break;
    }
  }

  if (added.length >= wantedCount) stoppedBecause = "count_reached";
  else if (stoppedBecause !== "price_cap" && stoppedBecause !== "no_result_tiles" && nextPath !== "") {
    stoppedBecause = "page_budget";
  }

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 10_000 },
  );
  const after = readJson(browser.exec(cartScript()), "The cart read after the adds");

  return {
    keyword: wanted,
    title_words: wordList,
    count: wantedCount,
    max_price: money(priceCap),
    budget: money(limit),
    quantity: units,
    total_matches: totalMatches,
    amount_text: amountText,
    pages_read: pagesRead,
    title_excluded: titleExcluded,
    added: added,
    added_count: added.length,
    added_subtotal: money(running),
    skipped: skipped,
    failed: failed,
    stopped_because: stoppedBecause,
    stopped_at: stoppedAt,
    cart_before: cartBefore,
    totals_before: before.totals,
    cart: after.items || [],
    totals: after.totals,
  };
}

runApi(import.meta.url, meta, run);

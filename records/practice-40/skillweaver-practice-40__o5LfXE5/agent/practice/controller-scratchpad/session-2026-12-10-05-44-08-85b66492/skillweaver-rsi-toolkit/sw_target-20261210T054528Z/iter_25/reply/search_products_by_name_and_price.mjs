import { browser, runApi } from "./skillweaver-api.mjs";

// The Advanced Search form is a GET form whose field names are the page's own; these are the ones this API fills.
const FIELDS = { name: "name", from: "price[from]", to: "price[to]", currency: "price[currency]" };

function formScript() {
  return `
const form = document.querySelector("#form-validate") || document.querySelector('form[action*="advanced"]');
if (!form) return JSON.stringify({ found: false, fields: [] });
const fields = [];
const els = form.querySelectorAll("input, select, textarea");
for (let i = 0; i < els.length; i = i + 1) {
  fields.push({ name: els[i].name || "", type: String(els[i].type || "").toLowerCase(), value: els[i].value || "" });
}
return JSON.stringify({
  found: true,
  action: form.action || "",
  method: String(form.method || "get").toLowerCase(),
  fields: fields
});
`;
}

function scanScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const value = Number(String(text).replace(/,/g, ""));
  return isNaN(value) ? null : value;
};
const items = [];
// Read the listing grid only: the header mini-cart renders the session cart's products as li.product-item
// tiles AHEAD of the grid, so a document-wide read would report the caller's own cart as the search's matches.
const grid = document.querySelector("div.column.main ol.product-items") ||
  document.querySelector("div.column.main ol.products");
const tiles = grid === null ? [] : grid.querySelectorAll("li.product-item");
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  let link = tile.querySelector("a.product-item-link");
  if (!link) link = tile.querySelector(".product-item-name a");
  if (!link) link = tile.querySelector("a[href]");
  // The grid emits placeholder tiles with no link, title or price; they are not products.
  if (!link) continue;
  const name = norm(link.textContent);
  const address = link.href;
  if (!name || !address) continue;
  const priceEl = tile.querySelector(".price");
  items.push({ name: name, price: norm(priceEl ? priceEl.textContent : ""), address: address });
}
const main = document.querySelector("div.column.main");
const amountEl = document.querySelector("div.column.main .toolbar-amount") ||
  document.querySelector(".toolbar-amount");
const amountText = norm(amountEl ? amountEl.textContent : "");
let shownFrom = null;
let shownTo = null;
let totalMatches = null;
const range = /(\\d[\\d,]*)\\s*[\\-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
if (range) {
  shownFrom = toNumber(range[1]);
  shownTo = toNumber(range[2]);
  totalMatches = toNumber(range[3]);
} else {
  const single = /(\\d[\\d,]*)\\s+Items?/i.exec(amountText);
  if (single) {
    totalMatches = toNumber(single[1]);
    shownFrom = totalMatches > 0 ? 1 : 0;
    shownTo = totalMatches;
  }
}
let nextPage = "";
const nextEl = document.querySelector(".pages a.action.next") || document.querySelector(".pages-item-next a");
if (nextEl) {
  const href = new URL(nextEl.href);
  nextPage = href.pathname + href.search;
}
return JSON.stringify({
  grid_present: grid !== null,
  main_text: norm(main === null ? "" : main.innerText).slice(0, 600),
  amount_text: amountText,
  shown_from: shownFrom,
  shown_to: shownTo,
  total_matches: totalMatches,
  next_page: nextPage,
  items: items
});
`;
}

function parseJson(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

export const meta = {
  name: "search_products_by_name_and_price",
  description:
    "Fill the store's Advanced Search with a product name and a price range, then read every result page and return " +
    "each product it finds with its title, price and product-page address, together with the match count the result " +
    "page states. The page is opened first so the address is built from the form's own action, field names and hidden " +
    "currency field rather than guessed, and then the store's own next-page links are followed until the list ends or " +
    "`max_pages` is reached, de-duplicating products by address. Unexpected but normal: the price range has to be sent " +
    "as BOTH of its fields; an address that names only price[to] (a ceiling with no price[from] parameter at all) " +
    "renders a result page whose main column holds no toolbar amount and no product grid — nothing but the hidden form " +
    "key and the authentication popup — so this version always sends price[from] and price[to], leaving the one the " +
    "caller did not give as an empty value, which the store accepts ('name=sprinkles' with an empty floor and a $25.00 " +
    "ceiling reported 'Items 1-12 of 108' against 119 for the name alone). Such a page is reported as a failure naming " +
    "the address rather than as a search that found nothing, and only a page whose own words say no results are treated " +
    "as an empty search. That same empty page is also why a document-wide tile read is dangerous: it holds the header " +
    "mini-cart's tiles for the session cart's products and nothing from the search, so the grid is read from " +
    "div.column.main ol.product-items only (one earlier run returned a session's four cart products — a $19.36 tea, a " +
    "$1.01 comforter set, a $0.55 window film and a $0.01 towel rack — as the matches of a 'sprinkles' search that had " +
    "in fact matched 108 products). The price range is applied by the store and is inclusive at both ends — a " +
    "$10.00–$20.00 range reported results from $10.16 to $20.00 with items priced exactly $20.00 kept — so a caller " +
    "narrows nothing by re-checking prices, and both bounds may be left out. The name criterion is looser than a title " +
    "filter: a search for 'coffee' under $10.00–$20.00 returned 243 products of which one title reads 'Coffe' (the " +
    "MAPOLO walking shoes at $19.33), and 'sprinkles' reached sprinkle cookies, cupcake toppers and printed t-shirts, " +
    "so pass `require_title_contains` to keep only titles that really hold the words, and read the entries that filter " +
    "dropped from `title_filter_excludes`. The result page prints twelve products a page but its grid emits fifteen " +
    "product-tile elements, the other three being empty placeholders with no link; they are skipped and are never " +
    "counted. The matches are reported in the store's own order, which is not a price order, and its tiles show no " +
    "rating or review count: add product_list_order=price with product_list_dir=asc to an Advanced Search address for " +
    "the cheapest first. A search that matches nothing has no toolbar amount, so `total_matches` is then null and " +
    "`products` empty.",
  params: {
    name: {
      type: "string",
      description: "Words to put in the Advanced Search 'Name' field, as a shopper would type them.",
    },
    price_from: {
      type: "number",
      optional: true,
      description:
        "Lowest price to accept, in the store's currency units, for example 10 for $10.00; the bound is inclusive and " +
        "leaving it out means no lower bound — the address still carries the field, empty.",
    },
    price_to: {
      type: "number",
      optional: true,
      description:
        "Highest price to accept, in the store's currency units, for example 20 for $20.00; the bound is inclusive and " +
        "leaving it out means no upper bound.",
    },
    require_title_contains: {
      type: "string",
      optional: true,
      description:
        "Words a product's title must contain to be returned, matched without regard to case, for when the caller " +
        "needs titles that really hold the words rather than everything the name criterion reaches; leave out to " +
        "return everything the store matched.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most result pages to read before stopping, a whole number of at least 1, default 40; the pages hold twelve " +
        "products each, so a match count above about 480 needs a larger value and each page costs one page load.",
    },
  },
  returns:
    "{name, price_from, price_to, require_title_contains, result_path, total_matches, amount_text, shown_from, " +
    "shown_to, pages_read, products_considered, stopped_because, match_count, products: [{name, price, price_value, " +
    "address}], title_filter_excludes: [{name, price, price_value, address}]} — `result_path` is the site-relative " +
    "result address actually opened and the search criteria echoed back (it always carries both price fields), " +
    "`total_matches` the whole match count the toolbar states (243 for the coffee search, null when the search found " +
    "nothing), `amount_text` the toolbar sentence it was read from ('Items 1-12 of 243'), `shown_from`/`shown_to` that " +
    "sentence's page range, `pages_read` how many result pages were read and `products_considered` how many distinct " +
    "products they listed. `stopped_because` is 'end_of_catalog', 'page_budget' or 'no_results'. `products` holds the " +
    "products kept, in the store's order, `price` the currency string the tile shows ('$18.69'), `price_value` that " +
    "price as a number (the first amount printed when the tile shows several) and `address` the product page's " +
    "absolute URL; `title_filter_excludes` holds the products the name criteria matched but `require_title_contains` " +
    "dropped, empty when that filter is not used, and `match_count` is how many `products` holds.",
  usage_log: [
    "iter_10: the walk this API performs was carried out here by hand for name 'coffee' with price_from 10 and " +
      "price_to 20: the Advanced Search page at /catalogsearch/advanced/ was opened and its form read — a GET form " +
      "posting to /catalogsearch/advanced/result/ with fields name, sku, description, short_description, " +
      "price[from], price[to] and a hidden price[currency] holding USD — the result address " +
      "'/catalogsearch/advanced/result/?name=coffee&price%5Bfrom%5D=10.00&price%5Bto%5D=20.00&price%5Bcurrency%5D=USD' " +
      "was opened and its toolbar read 'Items 1-12 of 243', and pages 1 to 21 were walked ('Items 241-243 of 243' on " +
      "the last, no next-page link) giving 243 distinct products. Filtering those titles on 'coffee' kept 242, priced " +
      "$10.16 to $20.00, which is exactly what this API reports for those arguments.",
    "iter_10: the name criterion is not a title-substring filter — of the 243 products the store returned, one title " +
      "reads 'MAPOLO Christmas Holiday Coffe Men's Boys Casual Walking Shoes Sneaker …' at $19.33, matched on 'Coffe' " +
      "and correctly dropped by a title filter, so `require_title_contains` is what makes the title condition exact.",
    "iter_10: the price range is the store's own and inclusive at both ends — every product returned sat between " +
      "$10.16 and $20.00 with items priced exactly $20.00 kept and nothing below $10.16 — so the ceiling and floor " +
      "need no client-side re-check.",
    "iter_10: each page's grid held fifteen li.product-item elements but only twelve products; the other three are " +
      "empty placeholders with no link, title or price (a tile count over the walk ran far above the product count), so " +
      "they are skipped by their missing link. The pager's next link carries the criteria on, as in " +
      "'/catalogsearch/advanced/result/?name=coffee&p=2&price%5Bfrom%5D=10.00&price%5Bto%5D=20.00&price%5Bcurrency%5D=USD'.",
    "iter_25: version 1 was called with name 'sprinkles', price_to 25 and max_pages 1 and returned ok:true with " +
      "total_matches null, amount_text '' and four products_considered — Elmwood Inn Fine Teas $19.36, Elegant Comfort " +
      "comforter set $1.01, Focussexy window film $0.55 and Charberry towel rack $0.01. Those four were the session " +
      "cart's products, read from the header mini-cart, not the search's matches: version 1 dropped price[from] from " +
      "the address when the caller did not give it, and the store renders a price range that carries only its ceiling " +
      "as an empty main column, so no grid was there to read. That is why this version always sends both price fields " +
      "and reads only the grid inside div.column.main.",
    "iter_25: the same search with the ceiling and an empty or a 0.01 floor both reported 'Items 1-12 of 108' with a " +
      "full grid, against 119 matches for the name alone, so the ceiling really filters and an unset floor is sent as " +
      "an empty value rather than left out. The name criterion is loose here too: the 119 matches held sprinkle " +
      "cookies, cupcake toppers, a $23.50 Belle Of The Ball sprinkle mix and a $18.95 printed t-shirt that merely says " +
      "'Sprinkle'.",
  ],
};

export async function run({ name, price_from, price_to, require_title_contains, max_pages }) {
  const wanted = String(name === undefined ? "" : name).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("name is required: the words to put in the Advanced Search Name field.");
  const from = price_from === undefined ? null : Number(price_from);
  const to = price_to === undefined ? null : Number(price_to);
  if (from !== null && !Number.isFinite(from)) throw new Error("price_from must be a number.");
  if (to !== null && !Number.isFinite(to)) throw new Error("price_to must be a number.");
  if (from !== null && to !== null && from > to) {
    throw new Error("price_from (" + from + ") is above price_to (" + to + "); give the smaller bound as price_from.");
  }
  const budgetRaw = max_pages === undefined ? 40 : Number(max_pages);
  const budget = Math.floor(budgetRaw);
  if (!Number.isFinite(budget) || budget < 1) throw new Error("max_pages must be a whole number of at least 1.");
  const needle = String(require_title_contains === undefined ? "" : require_title_contains)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  browser.open("/catalogsearch/advanced/");
  browser.waitFor("document.readyState === \"complete\"", { timeoutMs: 15_000 });
  const form = parseJson(browser.exec(formScript()));
  if (!form.found) throw new Error("The Advanced Search page has no search form; the page may have changed.");
  if (form.method !== "get") throw new Error("The Advanced Search form no longer submits with GET; its address cannot be built.");
  if (!/^https?:/i.test(form.action)) throw new Error("The Advanced Search form has no absolute action address.");
  const hasField = (fieldName) => form.fields.some((field) => field.name === fieldName);
  for (const fieldName of [FIELDS.name, FIELDS.from, FIELDS.to]) {
    if (!hasField(fieldName)) {
      throw new Error("The Advanced Search form has no field named '" + fieldName + "'; its fields are now " +
        form.fields.map((field) => field.name).filter((value) => value !== "").join(", ") + ".");
    }
  }

  // Both price bounds are always sent beside each other: a range that carries only its ceiling renders an empty main
  // column. With neither bound given the address keeps to the name alone, which needs no price field at all.
  const params = new URLSearchParams();
  params.set(FIELDS.name, wanted);
  if (from !== null || to !== null) {
    params.set(FIELDS.from, from === null ? "" : from.toFixed(2));
    params.set(FIELDS.to, to === null ? "" : to.toFixed(2));
  }
  const currency = form.fields.find((field) => field.name === FIELDS.currency);
  if (currency !== undefined && currency.value !== "") params.set(FIELDS.currency, currency.value);
  const resultPath = new URL(form.action).pathname + "?" + params.toString();

  const seen = {};
  const products = [];
  const titleFilterExcludes = [];
  let pagesRead = 0;
  let considered = 0;
  let amountText = "";
  let shownFrom = null;
  let shownTo = null;
  let totalMatches = null;
  let noResults = false;
  let stopped = "end_of_catalog";
  let path = resultPath;

  while (path !== "" && pagesRead < budget) {
    browser.open(path);
    browser.waitFor("document.readyState === \"complete\"", { timeoutMs: 15_000 });
    const page = parseJson(browser.exec(scanScript()));
    pagesRead += 1;
    if (pagesRead === 1) {
      amountText = page.amount_text;
      shownFrom = page.shown_from;
      shownTo = page.shown_to;
      totalMatches = page.total_matches;
      if (!page.grid_present && totalMatches === null) {
        if (/no results|returned no results/i.test(String(page.main_text))) {
          noResults = true;
          stopped = "no_results";
          break;
        }
        throw new Error(
          "The Advanced Search result page rendered no product list at all (" + path + "); the page held no toolbar " +
            "amount and no grid. The store renders nothing for a price range that carries only its ceiling, so make " +
            "sure the address holds both price bounds.",
        );
      }
    }
    if (page.items.length === 0 && totalMatches !== null && considered < totalMatches) {
      throw new Error(
        "Result page " + pagesRead + " (" + path + ") listed no product though the search reported " +
          totalMatches + " matches; the result page layout may have changed.",
      );
    }
    for (const tile of page.items) {
      if (seen[tile.address] === true) continue;
      seen[tile.address] = true;
      considered += 1;
      const priceMatch = /(\d[\d,]*\.\d{2})/.exec(tile.price);
      const entry = {
        name: tile.name,
        price: tile.price,
        price_value: priceMatch === null ? null : Number(priceMatch[1].replace(/,/g, "")),
        address: tile.address,
      };
      if (needle !== "" && entry.name.toLowerCase().indexOf(needle) === -1) {
        titleFilterExcludes.push(entry);
        continue;
      }
      products.push(entry);
    }
    path = String(page.next_page === undefined || page.next_page === null ? "" : page.next_page);
    stopped = path === "" ? "end_of_catalog" : "page_budget";
  }

  return {
    name: wanted,
    price_from: from,
    price_to: to,
    require_title_contains: needle,
    result_path: resultPath,
    total_matches: totalMatches,
    amount_text: amountText,
    shown_from: shownFrom,
    shown_to: shownTo,
    pages_read: pagesRead,
    products_considered: considered,
    stopped_because: noResults ? "no_results" : stopped,
    match_count: products.length,
    products: products,
    title_filter_excludes: titleFilterExcludes,
  };
}

runApi(import.meta.url, meta, run);

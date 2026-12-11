import { browser, runApi } from "./skillweaver-api.mjs";

// The store reads the order from the query string: product_list_order=price on its own lists the most expensive
// product first, and it is product_list_dir=asc that reverses it to the cheapest first.
const SORT_QUERIES = {
  relevance: "",
  price_low: "&product_list_order=price&product_list_dir=asc",
  price_high: "&product_list_order=price",
  name: "&product_list_order=name",
};

export const meta = {
  name: "search_products_by_keyword",
  description:
    "Search the catalog for a keyword and return the products of the first result page in the order the store lists " +
    "them, with each product's title, price and product-page address. `sort` picks the order. Unexpected but normal: " +
    "a keyword match is not confined to product titles — a search for 'tea' reported 'Items 1-12 of 3101' and its " +
    "cheapest page held a summer sundress, a dress, a tote bag and a pair of wedge sandals whose titles never show the " +
    "word — so a price-ordered list can begin with products from unrelated departments, and the results are reported " +
    "as the store lists them rather than filtered by the keyword. The price order runs cheapest first only with " +
    "product_list_dir=asc; product_list_order=price alone lists the most expensive first, and relevance order is not " +
    "price order (the same 'tea' search began at $69.00 by relevance, at $4,930.00 with price alone and at $0.48 with " +
    "price plus the ascending direction). One product can be listed by two tiles on a page, so results are de-duplicated " +
    "by address, keeping the first. Only the first page is read; `next_page` holds the path of the store's own " +
    "next-page link when the toolbar offers one.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them into the header search box.",
    },
    sort: {
      type: "string",
      optional: true,
      description:
        "One of 'relevance' (the default, no order parameter), 'price_low', 'price_high' or 'name'. 'price_low' sends " +
        "product_list_order=price with product_list_dir=asc, 'price_high' sends product_list_order=price alone, which " +
        "the store treats as most expensive first, and 'name' sends product_list_order=name.",
    },
  },
  returns:
    "{keyword, sort, total_matches, shown_from, shown_to, amount_text, next_page, products: [{name, price, address}]} — " +
    "total_matches is the whole match count the toolbar states (3101 for 'tea') and shown_from/shown_to the range of the " +
    "current page; amount_text is the toolbar sentence both were read from; next_page is a site-relative path to the " +
    "following result page, or an empty string when there is none; `price` is the currency string the tile shows " +
    "('$0.48') and `address` the product page's absolute URL. `products` is empty when nothing matched.",
  usage_log: [
    "iter_2: keyword 'tea' with sort 'price_low' listed 12 products on a list of 3,101 matches ('Items 1-12 of 3101'), " +
      "in non-decreasing price order from $0.48 and $0.99 to $1.02 and $1.32; the tile prices and titles matched the " +
      "search page the caller was looking at.",
    "iter_2: the same search with sort 'relevance' began at $69.00, $11.80 and $32.98; with sort 'price_high' it began " +
      "at $4,930.00, $4,639.67 and $4,400.00 — so product_list_order=price alone is the descending direction and " +
      "'price_low' needs product_list_dir=asc. Each of the three orders still reported 'Items 1-12 of 3101'.",
    "iter_2: the match is not a title filter — the 'tea' search's cheapest page held a sundress, a dress, a candy tote " +
      "bag, wedge sandals and sneakers while 'Honest Tea Organic Fair Trade Half Tea & Half Lemonade' sat fourth at " +
      "$1.32, so a price-ordered head of the list holds products from other departments.",
    "iter_7: keyword 'coffee' with sort 'price_low' returned ok:true and reported 'Items 1-12 of 4871' with the " +
      "twelve tiles running $0.01, $0.19, $0.39, $0.79, $1.03, $1.05, $1.06, $1.11 twice, $1.15, $1.48 and $1.52 — " +
      "the full page arrived with the first tile already the cheapest match, so one call was enough for a " +
      "'three cheapest' question and no next page was needed; `next_page` held " +
      "'/catalogsearch/result/index/?p=2&product_list_dir=asc&product_list_order=price&q=coffee', carrying both order " +
      "parameters on as documented.",
    "iter_7: the 'coffee' head held a women's top, leggings, a toothpaste powder and a lipstick, so the cheapest " +
      "matches of a keyword need not be products of that kind; a small `shown_to` (12) against a large " +
      "`total_matches` (4871) does not mean only twelve matched, only that the page shows twelve.",
  ],
};

function listScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const value = Number(String(text).replace(/,/g, ""));
  return isNaN(value) ? null : value;
};
const items = [];
const seen = {};
const tiles = document.querySelectorAll("li.product-item");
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
const nextEl = document.querySelector(".pages a.action.next");
if (nextEl) {
  const href = new URL(nextEl.href);
  nextPage = href.pathname + href.search;
}
return JSON.stringify({
  total_matches: totalMatches,
  shown_from: shownFrom,
  shown_to: shownTo,
  amount_text: amountText,
  next_page: nextPage,
  items: items
});
`;
}

export async function run({ keyword, sort }) {
  const wanted = String(keyword === undefined ? "" : keyword).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("keyword is required.");
  const order = sort === undefined ? "relevance" : String(sort).replace(/\s+/g, " ").trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(SORT_QUERIES, order)) {
    throw new Error(
      "Unknown sort '" + sort + "'; use one of " + Object.keys(SORT_QUERIES).join(", ") + ".",
    );
  }
  browser.open("/catalogsearch/result/?q=" + encodeURIComponent(wanted) + SORT_QUERIES[order]);
  browser.waitFor(
    "document.querySelector('li.product-item') || /Search results for|no results/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );
  const raw = browser.exec(listScript());
  const page = typeof raw === "string" ? JSON.parse(raw) : raw;
  return {
    keyword: wanted,
    sort: order,
    total_matches: page.total_matches,
    shown_from: page.shown_from,
    shown_to: page.shown_to,
    amount_text: page.amount_text,
    next_page: page.next_page,
    products: page.items,
  };
}

runApi(import.meta.url, meta, run);

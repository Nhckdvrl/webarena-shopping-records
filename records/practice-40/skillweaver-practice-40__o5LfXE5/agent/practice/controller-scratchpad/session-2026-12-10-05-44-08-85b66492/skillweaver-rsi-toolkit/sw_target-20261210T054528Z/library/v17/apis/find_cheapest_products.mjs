import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "find_cheapest_products",
  description:
    "Search the catalog for a keyword, order the matches by price from lowest to highest, and open the first `count` " +
    "products to return each one's title, price, rating, review count and product-page address in that price order. " +
    "The store sorts server-side, so the store's own order is trusted and the products are reported as it lists them: " +
    "the first page of an ascending search holds the cheapest matches, and reading its first `count` tiles is enough " +
    "while `count` stays within a page (the store shows 12 results per page by default). Unexpected but normal: a " +
    "keyword match is not confined to product titles — a search for 'tea' listed a summer sundress at $0.48 and a candy " +
    "tote bag at $1.02 whose titles never show the word — so the cheapest products for a keyword can come from unrelated " +
    "departments, and that is what the store's own sorted list reports. The ascending order needs both " +
    "product_list_order=price and product_list_dir=asc; the order parameter alone lists the most expensive first. A " +
    "product with reviews reports its score as a percentage of 100 (the rating element's title reads '24%', which is 1.2 " +
    "of 5 stars) beside a line such as '10 Reviews', while a product without reviews has no rating element and the line " +
    "reads 'Be the first to review this product', giving a null rating and 0 reviews. The rating element's own title " +
    "attribute is used because the reviews summary block's text also contains a piece of the page's inline script. A " +
    "result page can list the same product twice; duplicates are dropped by address.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them into the header search box.",
    },
    count: {
      type: "number",
      description:
        "How many of the cheapest products to open and report; a whole number of at least 1, at most one result page.",
    },
  },
  returns:
    "{keyword, total_matches, amount_text, cheapest: [{rank, name, price, rating_percent, rating_stars, review_count, " +
    "reviews_summary, address}]} — `total_matches` is the whole match count the toolbar states, `amount_text` its " +
    "sentence ('Items 1-12 of 3101'); `cheapest` holds `count` entries in ascending price order with rank 1 the " +
    "cheapest, `name` and `price` read from each product page (price as the currency string, e.g. '$0.48'), " +
    "`rating_percent` null when the product has no reviews, `rating_stars` that percentage over 20 to one decimal place, " +
    "`review_count` 0 for a product the page invites the first review of, `reviews_summary` the reviews line's own words " +
    "and `address` the absolute URL of the product page read.",
  usage_log: [
    "iter_2: keyword 'tea' with count 3 returned F_Gotal Women Summer Sundress at $0.48 (24 %, 1.2 stars, 10 reviews), " +
      "UOFOCO Summer Dress at $0.99 and Save The Bees Candy Tote Bag at $1.02, the last two with no rating and 0 " +
      "reviews; the search reported 'Items 1-12 of 3101' and the first tile of the ascending list was the cheapest " +
      "product, so the first three tiles were the three cheapest.",
    "iter_2: sorting the same search by relevance began at $69.00 and with product_list_order=price alone at $4,930.00, " +
      "so the ascending order really is product_list_order=price together with product_list_dir=asc.",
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
let totalMatches = null;
const range = /(\\d[\\d,]*)\\s*[\\-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
if (range) totalMatches = toNumber(range[3]);
else {
  const single = /(\\d[\\d,]*)\\s+Items?/i.exec(amountText);
  if (single) totalMatches = toNumber(single[1]);
}
return JSON.stringify({ total_matches: totalMatches, amount_text: amountText, items: items });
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

export async function run({ keyword, count }) {
  const wanted = String(keyword === undefined ? "" : keyword).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("keyword is required.");
  const howMany = Number(count);
  if (!isFinite(howMany) || Math.floor(howMany) !== howMany || howMany < 1) {
    throw new Error("count must be a whole number of at least 1; got " + JSON.stringify(count) + ".");
  }
  browser.open(
    "/catalogsearch/result/?q=" +
      encodeURIComponent(wanted) +
      "&product_list_order=price&product_list_dir=asc",
  );
  browser.waitFor(
    "document.querySelector('li.product-item') || /Search results for|no results/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );
  const rawList = browser.exec(listScript());
  const list = typeof rawList === "string" ? JSON.parse(rawList) : rawList;
  const results = list.items || [];
  if (results.length === 0) {
    throw new Error('Nothing in the catalog matched "' + wanted + '"; try fewer or different words.');
  }
  if (howMany > results.length) {
    throw new Error(
      "Only " +
        results.length +
        " products were listed on the first result page, fewer than count " +
        howMany +
        "; ask for a smaller count.",
    );
  }
  const chosen = results.slice(0, howMany);
  const cheapest = [];
  for (let i = 0; i < chosen.length; i = i + 1) {
    browser.open(pathOf(chosen[i].address));
    browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
    const rawPage = browser.exec(pageScript());
    const page = typeof rawPage === "string" ? JSON.parse(rawPage) : rawPage;
    cheapest.push({
      rank: i + 1,
      name: page.name || chosen[i].name,
      price: page.price || chosen[i].price,
      rating_percent: page.rating_percent,
      rating_stars:
        page.rating_percent === null ? null : Math.round((page.rating_percent / 20) * 10) / 10,
      review_count: page.review_count,
      reviews_summary: page.reviews_summary,
      address: page.address || chosen[i].address,
    });
  }
  return {
    keyword: wanted,
    total_matches: list.total_matches,
    amount_text: list.amount_text,
    cheapest: cheapest,
  };
}

runApi(import.meta.url, meta, run);

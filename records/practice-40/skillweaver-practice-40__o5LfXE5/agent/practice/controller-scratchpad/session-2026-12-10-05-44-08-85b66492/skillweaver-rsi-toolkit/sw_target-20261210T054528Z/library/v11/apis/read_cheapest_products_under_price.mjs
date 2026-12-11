import { browser, runApi } from "./skillweaver-api.mjs";

// The store sorts server-side: product_list_order=price together with product_list_dir=asc is the cheapest-first
// order (the order parameter alone would list the most expensive products first).
const SORT_QUERY = "&product_list_order=price&product_list_dir=asc";

export const meta = {
  name: "read_cheapest_products_under_price",
  description:
    "Search the catalog for a keyword, order the matches by price from the cheapest up, keep only the products " +
    "priced at or below a ceiling, and read those products' pages in price order until the wanted number of them " +
    "has been read; then report each one's title, price, star rating and review count, name the cheapest of them, " +
    "the best rated of them, and the one that is both. This is the procedure for a question of the form 'the " +
    "N cheapest <keyword> products with good ratings': the keyword search gives the price order, the ceiling drops " +
    "the expensive tail, and only the surviving products cost a page load each. Because the ascending list is " +
    "non-decreasing in price, a tile above the ceiling means the rest of the walk can add nothing, so the walk ends " +
    "there instead of paging through the catalog. Unexpected but normal: the store's own price order is trusted, so " +
    "the products are reported as it lists them. A keyword match is not confined to product titles — a search for " +
    "'coffee' began with a women's top at $0.01, leggings at $0.19 and a toothpaste powder at $0.39 — so the " +
    "cheapest products for a keyword can come from unrelated departments, and a $20.00 ceiling over a cheap head of " +
    "the list can exclude nothing at all. A product with reviews reports its score as a percentage of 100 (the " +
    "rating element's title reads '24%', which is 1.2 of 5 stars) beside a line such as '10 Reviews', while a " +
    "product without reviews has no rating element and the line reads 'Be the first to review this product', giving " +
    "a null rating and 0 reviews; a cheap head of a large result set is often entirely unreviewed, so 'best rated' " +
    "can come out null and no product can be both cheapest and well rated — the `note` field says which case " +
    "happened. 'Well rated' is defined here as tied for the highest star rating among the products read that have at " +
    "least one review. Prices are read as numbers as well as currency strings, so the ceiling is compared against the " +
    "number rather than the text; a tile with no readable price is skipped and does not count as reaching the " +
    "ceiling. Only products the walk actually reached are reported: when the ceiling or the page budget stops the " +
    "walk early, fewer than `count` products may be returned. A result page can list the same product twice; " +
    "duplicates are dropped by address, keeping the first.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them into the header search box.",
    },
    max_price: {
      type: "number",
      description:
        "Highest price to keep, as a number of the store's currency units, for example 20 for a $20.00 cut-off; " +
        "products priced exactly at it are kept.",
    },
    count: {
      type: "number",
      description: "How many of the cheapest products within the ceiling to open and report; a whole number of at least 1.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most result pages to walk while collecting products under the ceiling, a whole number of at least 1, " +
        "default 10; raise it when the ceiling is so low that a whole page passes without enough qualifying products.",
    },
  },
  returns:
    "{keyword, max_price, sort, total_matches, amount_text, shown_from, shown_to, pages_read, products_considered, " +
    "stopped_because, " +
    "products: [{rank, name, price, price_value, rating_percent, rating_stars, review_count, reviews_summary, " +
    "address}], cheapest, best_rated, cheapest_and_best_rated, note} — `total_matches` and `amount_text` are the " +
    "toolbar's match count and its sentence ('Items 1-12 of 4871'), `pages_read` how many result pages were walked, " +
    "`products_considered` how many distinct tiles were examined and `stopped_because` 'count_reached', " +
    "'price_ceiling', 'page_budget', 'end_of_catalog' or 'no_more_results'. `products` holds the opened products in " +
    "ascending price order with rank 1 the cheapest, `name` and `price` read from each product page (price as the " +
    "currency string, e.g. '$0.01'), `price_value` the same price as a number, `rating_percent` null when the " +
    "product has no reviews, `rating_stars` that percentage over 20 to one decimal place, `review_count` 0 for a " +
    "product the page invites the first review of, `reviews_summary` the reviews line's own words and `address` the " +
    "product page's absolute URL. `cheapest`, `best_rated` and `cheapest_and_best_rated` are entries of that list or " +
    "null — `best_rated` is null when none of the read products has reviews and `cheapest_and_best_rated` is null " +
    "when the cheapest product is not the best rated one — and `note` is one sentence saying what was found.",
  usage_log: [
    "iter_7: keyword 'coffee', max_price 20, count 3 read the three cheapest matches off a single ascending page " +
      "that reported 'Items 1-12 of 4871': a women's top at $0.01, leggings at $0.19 and a toothpaste powder at " +
      "$0.39, so the walk itself was one search page plus three product pages. Every price was far below the " +
      "ceiling, so nothing was excluded and `stopped_because` would be 'count_reached'.",
    "iter_7: all three read products had no rating element and the reviews line read 'Be the first to review this " +
      "product' (0 reviews), so `best_rated` and `cheapest_and_best_rated` come out null here: a cheap head of a " +
      "large result set is often entirely unreviewed and that answer is not an error.",
    "iter_7: the cheapest 'coffee' matches were not coffee goods — a top, leggings and a toothpaste powder, with a " +
      "lipstick next at $0.79 — confirming that the keyword is not a title filter and the price order ranges over " +
      "the whole catalog.",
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
  const price = norm(priceEl ? priceEl.textContent : "");
  const moneyMatch = /\\d[\\d,]*(?:\\.\\d+)?/.exec(price);
  items.push({
    name: name,
    price: price,
    price_value: moneyMatch ? toNumber(moneyMatch[0]) : null,
    address: address
  });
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

function money(value) {
  return "$" + Number(value).toFixed(2);
}

export async function run({ keyword, max_price, count, max_pages }) {
  const wanted = String(keyword === undefined ? "" : keyword).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("keyword is required.");
  const ceiling = Number(max_price);
  if (max_price === undefined || isNaN(ceiling) || ceiling < 0) {
    throw new Error("max_price must be a number of at least 0, e.g. 20 for a $20.00 cut-off.");
  }
  const wantedCount = Number(count);
  if (count === undefined || !isFinite(wantedCount) || Math.round(wantedCount) !== wantedCount || wantedCount < 1) {
    throw new Error("count must be a whole number of at least 1.");
  }
  const pageBudget = max_pages === undefined ? 10 : Number(max_pages);
  if (!isFinite(pageBudget) || Math.round(pageBudget) !== pageBudget || pageBudget < 1) {
    throw new Error("max_pages must be a whole number of at least 1.");
  }

  browser.open("/catalogsearch/result/?q=" + encodeURIComponent(wanted) + SORT_QUERY);
  browser.waitFor(
    "document.querySelector('li.product-item') || /Search results for|no results/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );

  const seen = {};
  const kept = [];
  let pagesRead = 0;
  let considered = 0;
  let totalMatches = null;
  let amountText = "";
  let shownFrom = null;
  let shownTo = null;
  let stoppedBecause = "";
  let nextPath = "";

  while (kept.length < wantedCount && pagesRead < pageBudget) {
    if (pagesRead > 0) {
      if (nextPath === "") {
        stoppedBecause = "end_of_catalog";
        break;
      }
      browser.open(nextPath);
      browser.waitFor(
        "document.querySelector('li.product-item') || /Search results for|no results/i.test(document.body.textContent)",
        { timeoutMs: 15_000 },
      );
    }
    pagesRead = pagesRead + 1;
    const rawList = browser.exec(listScript());
    const page = typeof rawList === "string" ? JSON.parse(rawList) : rawList;
    if (pagesRead === 1) {
      totalMatches = page.total_matches;
      amountText = page.amount_text;
      shownFrom = page.shown_from;
      shownTo = page.shown_to;
    }
    const items = page.items || [];
    if (items.length === 0) {
      stoppedBecause = "no_more_results";
      break;
    }
    let pastCeiling = false;
    for (let i = 0; i < items.length; i = i + 1) {
      const item = items[i];
      if (seen[item.address]) continue;
      seen[item.address] = true;
      considered = considered + 1;
      if (item.price_value === null) continue;
      if (item.price_value > ceiling) {
        pastCeiling = true;
        break;
      }
      kept.push(item);
      if (kept.length >= wantedCount) break;
    }
    if (kept.length >= wantedCount) {
      stoppedBecause = "count_reached";
      break;
    }
    if (pastCeiling) {
      stoppedBecause = "price_ceiling";
      break;
    }
    nextPath = page.next_page && page.next_page !== nextPath ? page.next_page : "";
    if (!nextPath) stoppedBecause = "end_of_catalog";
  }
  if (stoppedBecause === "" && kept.length < wantedCount) stoppedBecause = "page_budget";

  const products = [];
  for (let i = 0; i < kept.length; i = i + 1) {
    browser.open(pathOf(kept[i].address));
    browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
    const rawDetail = browser.exec(pageScript());
    const detail = typeof rawDetail === "string" ? JSON.parse(rawDetail) : rawDetail;
    products.push({
      rank: i + 1,
      name: detail.name || kept[i].name,
      price: detail.price || kept[i].price,
      price_value: kept[i].price_value,
      rating_percent: detail.rating_percent,
      rating_stars:
        detail.rating_percent === null ? null : Math.round((detail.rating_percent / 20) * 10) / 10,
      review_count: detail.review_count,
      reviews_summary: detail.reviews_summary,
      address: detail.address || kept[i].address,
    });
  }

  const cheapest = products.length > 0 ? products[0] : null;
  let bestRated = null;
  for (let i = 0; i < products.length; i = i + 1) {
    const item = products[i];
    if (item.rating_stars === null) continue;
    if (bestRated === null || item.rating_stars > bestRated.rating_stars) bestRated = item;
  }
  let cheapestAndBestRated = null;
  if (cheapest !== null && bestRated !== null && cheapest.rating_stars === bestRated.rating_stars) {
    cheapestAndBestRated = cheapest;
  }

  let note = "";
  if (products.length === 0) {
    note =
      'No "' + wanted + '" product priced at or below ' + money(ceiling) + " was found (walk stopped: " +
      stoppedBecause + ").";
  } else if (bestRated === null) {
    note =
      "None of the " + products.length + " products read has a rating (each page says 'Be the first to review " +
      "this product' with 0 reviews), so none is well rated and none is both cheapest and well rated; the cheapest " +
      "is " + cheapest.name + " at " + cheapest.price + ".";
  } else if (cheapestAndBestRated !== null) {
    note =
      "The cheapest product, " + cheapest.name + " at " + cheapest.price + ", is also the best rated of those " +
      "read at " + cheapest.rating_stars + " stars from " + cheapest.review_count + " reviews, so it is both the " +
      "cheapest and well rated.";
  } else if (cheapest.rating_stars === null) {
    note =
      "The cheapest product, " + cheapest.name + " at " + cheapest.price + ", has no reviews and so no rating; " +
      "the best rated of those read is " + bestRated.name + " at " + bestRated.price + " with " +
      bestRated.rating_stars + " stars from " + bestRated.review_count + " reviews, so no product is both cheapest " +
      "and well rated.";
  } else {
    note =
      "The cheapest product, " + cheapest.name + " at " + cheapest.price + ", is rated lower (" +
      cheapest.rating_stars + " stars) than " + bestRated.name + " at " + bestRated.price + " (" +
      bestRated.rating_stars + " stars), so no product is both cheapest and well rated.";
  }

  return {
    keyword: wanted,
    max_price: ceiling,
    sort: "price_low",
    total_matches: totalMatches,
    amount_text: amountText,
    shown_from: shownFrom,
    shown_to: shownTo,
    pages_read: pagesRead,
    products_considered: considered,
    stopped_because: stoppedBecause,
    products: products,
    cheapest: cheapest,
    best_rated: bestRated,
    cheapest_and_best_rated: cheapestAndBestRated,
    note: note,
  };
}

runApi(import.meta.url, meta, run);

import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "read_product_details",
  description:
    "Open one product's page and return its title, price, rating and number of reviews, with the address of the page " +
    "that was read. The product is named by a human title and resolved through the store search: an exact title match " +
    "wins, otherwise the first result whose title contains the whole name, otherwise the first result whose title the " +
    "name contains; when nothing matches, the call fails naming the closest titles so the caller can correct the " +
    "argument instead of reading the wrong product. Unexpected but normal: a product with reviews reports its score as " +
    "a percentage of 100 — a rating element whose title attribute reads '24%', which is 1.2 of 5 stars — beside a " +
    "reviews action line reading '10 Reviews'; a product without reviews has no rating element and that line reads " +
    "'Be the first to review this product', so its rating is null and its review count 0. The reviews summary block " +
    "also carries a piece of the page's inline JavaScript ('Rating: 24 % of 100 var elem…style.width = '24%''), so the " +
    "percentage is taken from the rating element's title attribute and the count read out of the reviews action line " +
    "with a pattern; `reviews_summary` holds only that line's own words, not the script. A search result can list the " +
    "same product twice; the first tile is the one opened.",
  params: {
    product_title: {
      type: "string",
      description:
        "Title of the product as the search results and product pages print it; a few distinctive words of it are " +
        "enough when they single one product out.",
    },
  },
  returns:
    "{name, price, rating_percent, rating_stars, review_count, has_reviews, reviews_summary, address} — `name` and " +
    "`price` are read from the product page itself (price as the currency string the page shows, e.g. '$0.48'); " +
    "`rating_percent` is the score on a 0–100 scale and null when the product has no reviews; `rating_stars` is that " +
    "percentage over 20 rounded to one decimal place (24 gives 1.2) and null likewise; `review_count` is the number of " +
    "reviews, 0 when the page says 'Be the first to review this product'; `address` is the absolute URL of the product " +
    "page actually read, so a redirecting result is reported by where it landed.",
  usage_log: [
    "iter_2: product_title 'F_Gotal Women Summer Sundress Boho Plain Midi Dress High Waist Empire Lace Dress Hollow " +
      "Out 3/4 Sleeve Swing Sundress' resolved by exact title match and returned price $0.48, rating_percent 24 " +
      "(1.2 stars) and review_count 10 from the reviews line '10 Reviews Add Your Review'.",
    "iter_2: 'UOFOCO Summer Dress Fashion Womens Mini Dress Sexy Bodycon Short Sleeve Party Business Style Pencil' and " +
      "'Save The Bees Candy Tote Bag Sugar Fruit Basket Food Snack Handbag For Halloween Holiday Party' returned " +
      "$0.99 and $1.02 with no rating element, reviews_summary 'Be the first to review this product' and review_count 0.",
    "iter_2: the summary block's raw text contained the inline script of the rating widget beside the words 'Rating: " +
      "24 % of 100' and '10 Reviews', so the title attribute of the rating element and a pattern on the reviews line " +
      "were used instead of the raw text.",
    "iter_7: three calls, each with a full title copied from a price-ordered search page, all resolved by exact title " +
      "match and returned ok:true with the page's own name and price: 'Kiolenxah Womens Tops Short Sleeve Raglan " +
      "Crewneck T-Shirts Vintage Summer Color Block Round Neck Tees Blouses Shirts' at $0.01, 'Manneey Flare Soft " +
      "Leggings … Legging' at $0.19 and 'Toothpaste Powder Teeth Whitener, Helps Remove Smoking Coffee Soda Wine " +
      "Stain, Freshen The Breath' at $0.39.",
    "iter_7: all three of those product pages had no rating element, reviews_summary 'Be the first to review this " +
      "product' and review_count 0, so rating_percent and rating_stars were null and has_reviews false — the cheapest " +
      "matches of a large result set can be entirely unreviewed, and a null rating here is a real observation, not a " +
      "failed read (the names and prices matched the tiles exactly).",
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
return JSON.stringify({ items: items });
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

export async function run({ product_title }) {
  const wanted = String(product_title === undefined ? "" : product_title).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("product_title is required.");
  browser.open("/catalogsearch/result/?q=" + encodeURIComponent(wanted));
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
  const lower = wanted.toLowerCase();
  let match = null;
  for (let i = 0; i < results.length; i = i + 1) {
    if (results[i].name.toLowerCase() === lower) {
      match = results[i];
      break;
    }
  }
  if (!match) {
    for (let i = 0; i < results.length; i = i + 1) {
      if (results[i].name.toLowerCase().indexOf(lower) !== -1) {
        match = results[i];
        break;
      }
    }
  }
  if (!match) {
    for (let i = 0; i < results.length; i = i + 1) {
      if (lower.indexOf(results[i].name.toLowerCase()) !== -1) {
        match = results[i];
        break;
      }
    }
  }
  if (!match) {
    const closest = results.slice(0, 5).map(function (item) {
      return item.name;
    });
    throw new Error(
      'No title matched "' + wanted + '"; the closest search results were: ' + closest.join(" | ") + ".",
    );
  }
  browser.open(pathOf(match.address));
  browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
  const rawPage = browser.exec(pageScript());
  const page = typeof rawPage === "string" ? JSON.parse(rawPage) : rawPage;
  const reviewCount = page.review_count === null ? null : page.review_count;
  return {
    name: page.name || match.name,
    price: page.price || match.price,
    rating_percent: page.rating_percent,
    rating_stars:
      page.rating_percent === null ? null : Math.round((page.rating_percent / 20) * 10) / 10,
    review_count: reviewCount,
    has_reviews: reviewCount !== null && reviewCount > 0,
    reviews_summary: page.reviews_summary,
    address: page.address || match.address,
  };
}

runApi(import.meta.url, meta, run);

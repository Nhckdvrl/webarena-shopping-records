import { browser, runApi } from "./skillweaver-api.mjs";

// The home page block this site calls its featured products; only a default heading, and a caller may name another.
const DEFAULT_SHOWCASE_TITLE = "Product Showcases";

export const meta = {
  name: "rank_featured_products",
  description:
    "Rank the featured products of a home page showcase across all of its pages, then read the product pages of the " +
    "leaders and answer the usual questions about them. The block is found by the heading it prints, its tiles are read " +
    "page by page through the block's own pager, duplicates are dropped by product address, and the products are ordered " +
    "by review count from most to fewest and then by lowest price. Each tile reports its title, the price it shows, its " +
    "review line and the review count parsed from that line; a tile with no rating counts as 0 reviews. The first " +
    "`leaders` products of that order are then opened on their own pages for their percentage rating and star score, and " +
    "the result also names the most-reviewed product, the cheapest product that has any review, the best-rated product " +
    "and every product with no reviews at all. Unexpected but normal: the home page holds product tiles that belong to " +
    "no showcase — its header mini-cart lists its items with the same tile markup — so a page carries more tiles than the " +
    "block shows (fifteen against the block's twelve when this was learned) and only the tiles inside the named block are " +
    "read. A showcase numbers its pages with a parameter of its own rather than the usual p=, and only the block's tiles " +
    "change between them: its pager's 'Page 2' and 'Next' links both read '/?pbaocw=2' and the block offered those two " +
    "pages, so the pages are followed until the block's next link stops or `max_pages` is reached, and a page that shows " +
    "no tile ends the walk. A tile's score is a percentage of 100 in the title attribute of its rating element ('20%', " +
    "'12 Reviews' beside it), while the enclosing reviews summary's raw text also carries the rating widget's inline " +
    "script, so that text is never read as a score. A featured product nobody has reviewed has no reviews summary at all: " +
    "no rating element and no review line, unlike its product page, which says 'Be the first to review this product'; such " +
    "a tile is reported with an empty review line and 0 reviews. Review counts repeat heavily on a showcase — a dozen " +
    "tiles carried the same '12 Reviews' line when this was learned, and the leaders' product pages confirmed that line — " +
    "so much of the order is decided by the price tie-break, and products of equal price keep the store's own order. " +
    "Prices are the final price each tile prints ('$7.92'), with the same value as a number for sorting; a tile whose " +
    "price cannot be read sorts after every readable price. The order is by review count and NOT by rating, and " +
    "`leaders` is the head of that order, so an API caller whose question is about ratings has to name as many leaders " +
    "as there are products (one page load per leader) and re-sort the returned `leaders` by `rating_percent` itself: " +
    "with the default three it would open the three most-reviewed products, which include low scores such as 57 %, 63 % " +
    "and 75 %, and miss a 95 % product with only four reviews. A review-based ranking is still the cheapest way to a " +
    "review-based answer, since it needs no product page until the leaders are opened.",
  params: {
    showcase_title: {
      type: "string",
      optional: true,
      description:
        "Heading of the home page block whose products to rank, as the block prints it, matched without regard to case " +
        "and on part of the words; leave it out for this site's 'Product Showcases' block, which is also what a single " +
        "featured block is used for whatever it is called.",
    },
    leaders: {
      type: "number",
      optional: true,
      description:
        "How many of the top-ranked products to open on their own pages for a rating percentage and star score; a whole " +
        "number of at least 1, default 3, and the cost is one page load each.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most pages of the showcase block to read before stopping, a whole number of at least 1, default 10; each page " +
        "costs one page load and the block's own pages hold a dozen products.",
    },
  },
  returns:
    "{showcase_title, pages_read, product_count, ranking: [{rank, title, price, price_value, review_line, " +
    "review_count, rating_percent, address}], leaders: [{rank, name, price, rating_percent, rating_stars, " +
    "review_count, reviews_summary, address}], most_reviewed, most_reviewed_tie_count, cheapest_with_reviews, " +
    "best_rated, unreviewed} — `showcase_title` is the heading of the block that was read, `pages_read` how many of its " +
    "pages were walked and `product_count` how many distinct products they held. `ranking` holds every product in the " +
    "asked order with rank 1 first: `price` the currency string the tile prints, `price_value` that price as a number " +
    "(null when the tile printed no readable price), `review_line` the tile's own review words ('1 Review', '12 " +
    "Reviews') or an empty string for a tile with no rating, `review_count` that line's number (0 for a tile with no " +
    "rating), `rating_percent` the tile's percentage or null and `address` the product page's absolute URL. `leaders` " +
    "holds the opened products in ranking order with the product page's own `name` and `price`, `rating_percent` null " +
    "when the page shows no rating, `rating_stars` that percentage over 20 to one decimal place, `review_count` 0 for a " +
    "page inviting the first review, `reviews_summary` the page's review line and `address` the page read. " +
    "`most_reviewed`, `cheapest_with_reviews` and `best_rated` are {rank, title, price, review_count, rating_percent} " +
    "entries of `ranking` or null when there is no such product, with `most_reviewed_tie_count` how many products share " +
    "the most reviews; a tie for best rated goes to the first of them in the ranking (more reviews, then cheaper), and " +
    "`unreviewed` lists {rank, title, price} for every product with 0 reviews in ranking order.",
  usage_log: [
    "iter_13: showcase_title left out, so 'Product Showcases' was used; it resolved to the home page's only featured " +
      "block and two pages were read — the home page's twelve tiles and '/?pbaocw=2''s twelve — giving 24 featured " +
      "products. Twelve carried '12 Reviews', then 11, 4, 3, 1 and 1, and seven tiles carried no rating at all " +
      "(Amosfun cupcake toppers, Briess DME, Campbell's cream of chicken soup, Cheongeun sweet potato starch, (NOT A " +
      "CASE) hot curry paste, Evaxo angostura bitters and the Lobster Cobbler pot pie). The ranking began Tony " +
      "Chachere's More Spice Creole Seasoning at $7.92, Stove Top Turkey Stuffing Mix at $8.49 and Chao Thai Coconut " +
      "Powder at $10.99, all at 12 reviews.",
    "iter_13: the same walk done by hand here read the tiles with a same-origin fetch in the tab and reported the same " +
      "figures, and it showed the page held fifteen li.product-item elements against the block's twelve because the " +
      "header mini-cart carries three more, which is why the block is located by its heading.",
    "iter_13: leaders 3 opened the three 12-review products with the lowest prices: their pages read 75 %, 85 % and 88 " +
      "(3.8, 4.3 and 4.4 stars) each beside '12 Reviews Add Your Review', matching their tiles' percentages and counts. " +
      "best_rated came out LoLo Collagen Creamer at 100 % (1 review, $34.99), cheapest_with_reviews the $7.92 seasoning " +
      "(which is also the first of the 12-way review tie, so most_reviewed_tie_count is 12), and the two products priced " +
      "$12.99 kept the store's own order beneath the tie.",
    "iter_13: an attempt to re-read a few tiles with a one-line filter threw a SyntaxError inside the page script, so " +
      "the read was rewritten with plain loops; the block's tiles then read as expected and a reviewed tile's detail " +
      "text confirmed its percentage ('Rating: 83%') while an unreviewed one held only the title, price and cart actions.",
    "iter_24: called with leaders 24 and max_pages 2, it read both showcase pages and opened all 24 product pages: every " +
      "page printed the rating and final price its tile had carried (95 %, 93 %, 93 %, 88 %, 85 %, 83 %, 78 % twice, " +
      "75 % twice, 63 %, 57 %, 62 %, 20 % and 100 %, plus seven products whose pages read 'Be the first to review this " +
      "product'), which is what makes the tiles trustworthy for a rating bar. Because the ranking is by review count, " +
      "its rank 1 to 3 were the 12-review products at 75 %, 85 % and 88 % and the 95 % Elmwood tea sat at rank 14, so a " +
      "caller wanting a rating order had to pass leaders 24 and sort `leaders` by `rating_percent` itself — the default " +
      "leaders 3 would have opened exactly the wrong three for such a question.",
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

function priceNumber(price) {
  if (price === null || price === undefined) return Number.MAX_VALUE;
  const value = Number(String(price).replace(/,/g, "").replace(/[^0-9.]/g, ""));
  return isNaN(value) || String(price).trim() === "" ? Number.MAX_VALUE : value;
}

function blockScript(title) {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const wanted = ` + JSON.stringify(String(title)) + `.replace(/\\s+/g, " ").trim().toLowerCase();
const headings = document.querySelectorAll(".block-title, .widget-title");
const blocks = [];
const titles = [];
for (let i = 0; i < headings.length; i = i + 1) {
  let holder = headings[i].parentElement;
  let depth = 0;
  while (holder && depth < 3 && !holder.querySelector("li.product-item a.product-item-link")) {
    holder = holder.parentElement;
    depth = depth + 1;
  }
  if (!holder || !holder.querySelector("li.product-item a.product-item-link")) continue;
  if (blocks.indexOf(holder) !== -1) continue;
  blocks.push(holder);
  titles.push(norm((holder.querySelector(".block-title, .widget-title") || {}).textContent));
}
let block = null;
if (wanted !== "") {
  for (let i = 0; i < blocks.length; i = i + 1) {
    if (titles[i].toLowerCase().indexOf(wanted) !== -1) {
      block = blocks[i];
      break;
    }
  }
}
if (block === null && blocks.length === 1) block = blocks[0];
if (block === null) {
  return JSON.stringify({ block_title: "", block_titles: titles, items: [], next_page: "" });
}
const tiles = block.querySelectorAll("li.product-item");
const items = [];
const seen = {};
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  const link = tile.querySelector("a.product-item-link") || tile.querySelector(".product-item-name a");
  if (!link) continue;
  const title = norm(link.textContent);
  const address = link.href;
  if (!title || !address || seen[address]) continue;
  seen[address] = true;
  const priceEl = tile.querySelector("[data-price-type='finalPrice'] .price") || tile.querySelector(".price");
  const price = norm(priceEl ? priceEl.textContent : "");
  const ratingEl = tile.querySelector(".rating-summary .rating-result") || tile.querySelector(".rating-result");
  const actionsEl = tile.querySelector(".reviews-actions a") || tile.querySelector(".reviews-actions");
  const hasSummary = !!tile.querySelector(".product-reviews-summary");
  let ratingPercent = null;
  if (ratingEl) {
    const match = /(\\d+(?:\\.\\d+)?)\\s*%/.exec(norm(ratingEl.getAttribute("title") || ratingEl.textContent));
    if (match) ratingPercent = Number(match[1]);
  }
  const reviewLine = actionsEl ? norm(actionsEl.textContent) : "";
  let reviewCount = 0;
  const countMatch = /(\\d[\\d,]*)\\s+Reviews?\\b/i.exec(reviewLine);
  if (countMatch) reviewCount = Number(countMatch[1].replace(/,/g, ""));
  items.push({
    title: title,
    price: price,
    rating_percent: ratingPercent,
    review_line: reviewLine,
    review_count: reviewCount,
    has_reviews_summary: hasSummary,
    address: address
  });
}
let nextPage = "";
const nextEl =
  block.querySelector(".pages a.action.next") ||
  block.querySelector(".pages a.next") ||
  block.querySelector(".pages a[title='Next']");
if (nextEl) {
  const url = new URL(nextEl.href);
  nextPage = url.pathname + url.search;
}
return JSON.stringify({
  block_title: norm((block.querySelector(".block-title, .widget-title") || {}).textContent),
  block_titles: titles,
  items: items,
  next_page: nextPage
});
`;
}

function leaderScript() {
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

function summaryOf(product) {
  if (!product) return null;
  return {
    rank: product.rank,
    title: product.title,
    price: product.price,
    review_count: product.review_count,
    rating_percent: product.rating_percent,
  };
}

export async function run({ showcase_title, leaders, max_pages }) {
  const wantedTitle = String(
    showcase_title === undefined ? DEFAULT_SHOWCASE_TITLE : showcase_title,
  )
    .replace(/\s+/g, " ")
    .trim();
  const leaderCount = leaders === undefined ? 3 : leaders;
  const pageBudget = max_pages === undefined ? 10 : max_pages;
  if (typeof leaderCount !== "number" || !Number.isInteger(leaderCount) || leaderCount < 1) {
    throw new Error("leaders must be a whole number of at least 1.");
  }
  if (typeof pageBudget !== "number" || !Number.isInteger(pageBudget) || pageBudget < 1) {
    throw new Error("max_pages must be a whole number of at least 1.");
  }

  browser.open("/");
  browser.waitFor("document.querySelector('.block-title') || document.querySelector('li.product-item')", {
    timeoutMs: 15_000,
  });

  const visited = {};
  const seenAddresses = {};
  const collected = [];
  const headingsSeen = [];
  let blockTitle = "";
  let pagesRead = 0;
  let path = "/";
  let nextPath = "/";

  for (let step = 0; step < pageBudget; step = step + 1) {
    visited[path] = true;
    const raw = browser.exec(blockScript(wantedTitle));
    const page = typeof raw === "string" ? JSON.parse(raw) : raw;
    for (const heading of page.block_titles || []) {
      if (headingsSeen.indexOf(heading) === -1) headingsSeen.push(heading);
    }
    if (!page.items || page.items.length === 0) {
      if (pagesRead === 0) {
        throw new Error(
          'No featured-products block with the heading "' +
            wantedTitle +
            '" held any product; the page offers: ' +
            (headingsSeen.length > 0 ? headingsSeen.join(" | ") : "no block with product tiles") +
            ".",
        );
      }
      break;
    }
    blockTitle = page.block_title || blockTitle;
    pagesRead = pagesRead + 1;
    for (const item of page.items) {
      if (seenAddresses[item.address]) continue;
      seenAddresses[item.address] = true;
      collected.push(item);
    }
    nextPath = page.next_page || "";
    if (!nextPath || visited[nextPath]) break;
    path = nextPath;
    browser.open(path);
    browser.waitFor("document.querySelector('li.product-item a.product-item-link')", { timeoutMs: 15_000 });
  }

  const ranked = collected
    .slice()
    .sort(
      (a, b) =>
        b.review_count - a.review_count ||
        priceNumber(a.price) - priceNumber(b.price) ||
        0,
    )
    .map((item, index) => ({ ...item, rank: index + 1 }));

  const reviewed = ranked.filter((item) => item.review_count > 0);
  const mostReviewed = ranked.length > 0 ? ranked[0] : null;
  const tieCount =
    mostReviewed === null
      ? 0
      : ranked.filter((item) => item.review_count === mostReviewed.review_count).length;

  let cheapestWithReviews = null;
  for (const item of reviewed) {
    if (cheapestWithReviews === null || priceNumber(item.price) < priceNumber(cheapestWithReviews.price)) {
      cheapestWithReviews = item;
    }
  }

  let bestRated = null;
  for (const item of reviewed) {
    if (item.rating_percent === null) continue;
    if (bestRated === null || item.rating_percent > bestRated.rating_percent) bestRated = item;
  }

  const opened = [];
  const top = ranked.slice(0, Math.min(leaderCount, ranked.length));
  for (const item of top) {
    browser.open(pathOf(item.address));
    browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
    const rawPage = browser.exec(leaderScript());
    const page = typeof rawPage === "string" ? JSON.parse(rawPage) : rawPage;
    const ratingPercent = page.rating_percent === null || page.rating_percent === undefined
      ? null
      : page.rating_percent;
    opened.push({
      rank: item.rank,
      name: page.name || item.title,
      price: page.price || item.price,
      rating_percent: ratingPercent,
      rating_stars: ratingPercent === null ? null : Math.round((ratingPercent / 20) * 10) / 10,
      review_count: page.review_count === null ? item.review_count : page.review_count,
      reviews_summary: page.reviews_summary || "",
      address: page.address || item.address,
    });
  }

  return {
    showcase_title: blockTitle,
    pages_read: pagesRead,
    product_count: ranked.length,
    ranking: ranked.map((item) => ({
      rank: item.rank,
      title: item.title,
      price: item.price,
      price_value: priceNumber(item.price) === Number.MAX_VALUE ? null : priceNumber(item.price),
      review_line: item.review_line,
      review_count: item.review_count,
      rating_percent: item.rating_percent,
      address: item.address,
    })),
    leaders: opened,
    most_reviewed: summaryOf(mostReviewed),
    most_reviewed_tie_count: tieCount,
    cheapest_with_reviews: summaryOf(cheapestWithReviews),
    best_rated: summaryOf(bestRated),
    unreviewed: ranked
      .filter((item) => item.review_count === 0)
      .map((item) => ({ rank: item.rank, title: item.title, price: item.price })),
  };
}

runApi(import.meta.url, meta, run);

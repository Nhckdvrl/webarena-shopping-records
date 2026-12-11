import { browser, runApi } from "./skillweaver-api.mjs";

// A department page is the same product list as a search result page: the cheapest product comes
// first only with product_list_order=price together with product_list_dir=asc, and the store's own
// next-page link carries that order on to the following pages.
const CHEAPEST_FIRST_QUERY = "product_list_order=price&product_list_dir=asc";

// The header mini-cart prints its own li.product-item tiles, in cart order, before the main grid, so
// a tile query over the whole document starts with the session cart's products instead of the
// department's cheapest ones. The grid inside the main column is what a department lists.
const GRID_TILES = "div.column.main ol.product-items li.product-item";
const NOT_LIST_TILES = "#mini-cart, .minicart-items-wrapper, .block-related, .block-cross-sell, .block-upsell";

export const meta = {
  name: "find_cheapest_reviewed_product",
  description:
    "Walk one department's products from the cheapest to the most expensive and return the first product that both " +
    "reaches a number of reviews and is rated at least a percentage, with everything read on the way. The department " +
    "is named as the home page's department menu prints it and is resolved to that menu entry, preferring the " +
    "shallowest match; a subdepartment is narrowed by naming its parent too, as in 'Electronics > Headphones', and a " +
    "name that matches no entry or several equally shallow ones fails naming the alternatives, so the caller corrects " +
    "the argument instead of browsing the wrong department. The procedure is: open the department page in the " +
    "cheapest-first order, take its grid tiles in that order, open each product page and read its title, price, rating " +
    "and review count, and continue through the store's own next-page links until a product meets both conditions or " +
    "the department's list ends; `checked` reports every product opened, so a caller sees why the cheaper products " +
    "were passed over, and `found` is null when the walk ended without one. Because the store offers no way to order or " +
    "filter a list by reviews or by rating, the check costs one page load per product, so `max_products` caps how many " +
    "product pages are opened. Unexpected but normal: the header mini-cart renders one li.product-item per cart row, in " +
    "cart order, inside ol#mini-cart.minicart-items and BEFORE the main grid, so a tile query over the whole document " +
    "begins the walk in the session cart's order and can report a cart product as the department's cheapest — this " +
    "version reads only div.column.main ol.product-items li.product-item, falling back to the document's tiles with " +
    "every tile inside the mini-cart or a related block dropped, and with a four-item cart the Grocery & Gourmet Food " +
    "page held 16 tiles for its 12 products, so a page's tile count overstates its listing and the surplus follows the " +
    "session's cart; the store keeps no review or rating column on a list page, so both figures are visible only on a " +
    "product's own page; a department is not a filter on the kind of goods — Grocery & Gourmet Food's cheapest-first " +
    "page opened with running shoes, a tuna pouch, sandals and a wooden comb at $0.01 to $0.12 — so the department's " +
    "own listing decides membership; prices repeat a lot ('$0.95' three times on that page), and the store's own order " +
    "breaks the tie, so the walk stays non-decreasing in price but is otherwise its own; a list page can hold the same " +
    "product twice, so each address is visited only once; a reviewed product reports its score as a percentage of 100 " +
    "— 67% is 3.4 of 5 stars, 91% is 4.6 — beside a line such as '12 Reviews', while an unreviewed product has no " +
    "rating element and a line reading 'Be the first to review this product', counted here as 0 reviews; an " +
    "unreviewed product therefore has no rating at all and never meets a rating threshold above 0, while " +
    "min_rating_percent 0 leaves the rating unchecked; the reviews summary block also carries a fragment of the page's " +
    "inline rating script, so the percentage is taken from the rating element's title attribute and the count from the " +
    "action line.",
  params: {
    department: {
      type: "string",
      description:
        "Department name as the home page's department menu prints it, for example 'Grocery & Gourmet Food' or " +
        "'Electronics'; narrow a subdepartment by naming its parent too, separated by '>' or '/', as in " +
        "'Electronics > Headphones'.",
    },
    min_reviews: {
      type: "number",
      description:
        "Least number of reviews a product must have to be returned; a whole number of at least 0, where 0 accepts " +
        "the department's cheapest product whatever its reviews.",
    },
    min_rating_percent: {
      type: "number",
      optional: true,
      description:
        "Least score a product must be rated to be returned, as the percentage of 100 the product page reports — 85 " +
        "is about 4.25 of 5 stars — a number from 0 to 100; default 0, which leaves the rating unchecked, and an " +
        "unreviewed product never meets a threshold above 0.",
    },
    max_products: {
      type: "number",
      optional: true,
      description:
        "Most product pages to open before giving up, a whole number of at least 1, default 24; raise it when the " +
        "conditions are rare, since each product costs one page load.",
    },
  },
  returns:
    "{department, department_parents, department_path, sort, total_matches, amount_text, min_reviews, " +
    "min_rating_percent, pages_read, products_checked, stopped_because, found, checked} — `department` is the menu " +
    "label resolved, `department_parents` the parent names given for a subdepartment (empty for a top-level one), " +
    "`department_path` the cheapest-first address opened first, `total_matches` the department's whole product count " +
    "from the toolbar and `amount_text` the sentence it was read from ('Items 1-12 of 17938' for Grocery & Gourmet " +
    "Food), `pages_read` how many list pages were walked, `products_checked` how many product pages were opened and " +
    "`stopped_because` 'found', 'budget' or 'end_of_catalog'. `found` is the first product in price order meeting both " +
    "conditions, or null, and carries the same fields as an entry of `checked`, which lists every product opened in " +
    "walking order with its `rank` (1 is the cheapest opened) and then `name` and `price` read from the product page " +
    "(price as the currency string, e.g. '$0.24'), `rating_percent` null when the product has no reviews, " +
    "`rating_stars` that percentage over 20 to one decimal place, `review_count` 0 for a product the page invites the " +
    "first review of, `reviews_summary` the reviews line's own words and `address` the product page's absolute URL.",
  usage_log: [
    "iter_5: the walk this API performs was carried out here with list_department_products ('Grocery & Gourmet Food', " +
      "sort 'price_low') followed by seven read_product_details calls: the department page reported 'Items 1-12 of " +
      "17938' with the direction read as ascending and ran $0.01, $0.05, $0.11, $0.12, $0.24, $0.72, $0.77, $0.85, " +
      "$0.95 three times and $0.98; ranks 1 to 4 had no reviews, rank 5 (Kool-Aid Unsweetened Caffeine Free Tropical " +
      "Punch Zero Calories Powdered Drink Mix 1 Count Pitcher Packet, $0.24) had 9 reviews at 91 % (4.6 stars) and " +
      "rank 6 ($0.72) none, so with min_reviews 10 the walk stops at rank 7, 'Amazon Brand - Happy Belly Sloppy Joe " +
      "Seasoning Mix, 1.3 oz' at $0.77 with 12 reviews at 67 % (3.4 stars), and rank 8 ($0.85) was never opened " +
      "because nothing cheaper than it could still qualify. That was one department listing plus seven product " +
      "pages, which is the same walk this API performs, and its `checked` list holds those seven products.",
    "iter_5: the review threshold is the only filter the walk needs — rank 5 sat just below it with 9 reviews, so a " +
      "caller wanting a margin above a count should pass a higher min_reviews rather than expect the cheapest product " +
      "with any reviews to be the answer.",
    "iter_5: the department's cheapest page is not confined to groceries — it opened with running shoes at $0.01, " +
      "tuna at $0.05, sandals at $0.11 and a wooden comb at $0.12 — while the qualifying product was a grocery item, " +
      "so the department's own list, not the look of the goods, decides what is reported.",
    "iter_17: called with department 'Grocery & Gourmet Food', min_reviews 8 and max_products 8 in a session whose " +
      "cart held four products, the earlier version answered found rank 2 'So Delicious Dairy Free CocoWhip Light' at " +
      "$15.62 with 12 reviews at 78 % and stopped_because 'found' — wrong on both counts, because the four products it " +
      "read first ($19.36 Elmwood Inn Fine Teas, $15.62 CocoWhip, $8.49 Stove Top, $2.04 Mini Elf) were the HEADER " +
      "MINI-CART's tiles, i.e. the session cart in cart order, and it reported one of them as the department's " +
      "cheapest qualifying product with a rating below any sensible bar. The mini-cart sits in " +
      "ol#mini-cart.minicart-items < div.minicart-items-wrapper and precedes the grid " +
      "ol.products.list.items.product-items < div.products.wrapper.grid.products-grid < div.column.main, so a " +
      "document-wide li.product-item query reads the cart before the listing; that is why this version reads the grid " +
      "only.",
    "iter_17: reading the same page's grid tiles gave ranks to 5 of the department alone — $0.01 Gibobby women's " +
      "running shoes, $0.05 StarKist AmazonFresh tuna pouch, $0.11 women's platform sandals, $0.12 wooden comb and " +
      "$0.24 Kool-Aid Unsweetened Caffeine Free Tropical Punch Zero Calories Powdered Drink Mix 1 Count Pitcher " +
      "Packet — and only rank 5 qualified for at least 8 reviews and at least 85 %: it read '9 Reviews Add Your " +
      "Review' with a 91 % rating element, i.e. 4.6 of 5 stars, while ranks 1 to 4 each read 'Be the first to review " +
      "this product' with no rating element; five product pages were opened and nothing more expensive was read.",
    "iter_17: the department page held 16 li.product-item elements for its 12-product listing, the four surplus ones " +
      "being the mini-cart's, so a tile count overstates a page and the surplus is not fixed — it follows the session " +
      "cart (three mini-cart tiles on the home page earlier in the session, four here).",
    "iter_17: the two conditions interact — CocoWhip's 12 reviews meet a count bar while its 78 % fails an 85 % bar, " +
      "so a caller asking for well-reviewed AND well-rated products needs both figures read on every page it opens, " +
      "which is what `checked` reports.",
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

export async function run({ department, min_reviews, min_rating_percent, max_products }) {
  const parts = String(department === undefined ? "" : department)
    .split(/\s*[>\/]\s*/)
    .map(norm)
    .filter(function (part) {
      return part !== "";
    });
  if (parts.length === 0) throw new Error("department is required; name it as the department menu prints it.");
  const threshold = wholeNumber(min_reviews, "min_reviews", 0);
  const ratingThreshold =
    min_rating_percent === undefined ? 0 : boundedNumber(min_rating_percent, "min_rating_percent", 0, 100);
  const budget = max_products === undefined ? 24 : wholeNumber(max_products, "max_products", 1);

  const leaf = parts[parts.length - 1];
  const parents = parts.slice(0, -1).map(slug);

  browser.open("/");
  browser.waitFor("document.querySelector('a[href*=\".html\"]') || document.body.textContent.length > 0", {
    timeoutMs: 15_000,
  });
  const links = parse(browser.exec(menuScript())).items || [];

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
      throw new Error(
        'No subdepartment named "' + leaf + '" under "' + parts.slice(0, -1).join(" > ") + '".',
      );
    }
  }
  if (matches.length > 1) {
    const depth = function (link) {
      return segmentsOf(link.href).length;
    };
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
  const firstPath = basePath + (pieces.length > 0 ? "?" + pieces.join("&") : "");

  const checked = [];
  const seenAddress = {};
  let found = null;
  let stopped = "end_of_catalog";
  let pagesRead = 0;
  let totalMatches = null;
  let amountText = "";
  let nextPath = firstPath;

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
      if (checked.length >= budget) {
        stopped = "budget";
        break;
      }
      browser.open(pathOf(tile.address));
      browser.waitFor("document.querySelector('.page-title, h1')", { timeoutMs: 15_000 });
      const detail = parse(browser.exec(productScript()));
      const ratingPercent = detail.rating_percent === undefined ? null : detail.rating_percent;
      const starValue =
        ratingPercent === null || ratingPercent === undefined ? null : Math.round((ratingPercent / 20) * 10) / 10;
      const entry = {
        rank: checked.length + 1,
        name: detail.name || tile.name,
        price: detail.price || tile.price,
        rating_percent: ratingPercent,
        rating_stars: starValue,
        review_count: detail.review_count === null || detail.review_count === undefined ? 0 : detail.review_count,
        reviews_summary: detail.reviews_summary || "",
        address: detail.address || tile.address,
      };
      checked.push(entry);
      const enoughReviews = entry.review_count >= threshold;
      const ratedHighEnough =
        ratingThreshold <= 0 || (entry.rating_percent !== null && entry.rating_percent >= ratingThreshold);
      if (enoughReviews && ratedHighEnough) {
        found = entry;
        stopped = "found";
        break;
      }
    }
    if (found !== null || stopped === "budget") break;
    nextPath = page.next_page || "";
  }

  return {
    department: matches[0].text,
    department_parents: parts.slice(0, -1),
    department_path: firstPath,
    sort: "price_low",
    total_matches: totalMatches,
    amount_text: amountText,
    min_reviews: threshold,
    min_rating_percent: ratingThreshold,
    pages_read: pagesRead,
    products_checked: checked.length,
    stopped_because: stopped,
    found: found,
    checked: checked,
  };
}

runApi(import.meta.url, meta, run);

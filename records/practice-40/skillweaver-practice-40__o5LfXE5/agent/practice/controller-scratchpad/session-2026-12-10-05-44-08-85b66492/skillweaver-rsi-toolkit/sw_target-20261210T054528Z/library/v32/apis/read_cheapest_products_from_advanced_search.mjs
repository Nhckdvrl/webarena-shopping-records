import { browser, runApi } from "./skillweaver-api.mjs";

// The Advanced Search form is a GET form whose field names are the page's own; these are the ones this API fills.
const FIELDS = { name: "name", from: "price[from]", to: "price[to]", currency: "price[currency]" };
// Cheapest first needs both order parameters: the order alone lists the most expensive products first.
const ORDER_QUERY = "product_list_order=price&product_list_dir=asc";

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

function pageScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const value = Number(String(text).replace(/,/g, ""));
  return isNaN(value) ? null : value;
};
// Read the listing grid only: the header mini-cart renders the session cart's products as li.product-item
// tiles AHEAD of the grid, and on a result page whose grid did not render they are the only tiles there.
const grid = document.querySelector("div.column.main ol.product-items") ||
  document.querySelector("div.column.main ol.products");
const tiles = grid === null ? [] : grid.querySelectorAll("li.product-item");
const items = [];
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  let link = tile.querySelector("a.product-item-link");
  if (!link) link = tile.querySelector(".product-item-name a");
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
const sorterEl = document.querySelector("select.sorter-options");
const dirEl = document.querySelector("a.sorter-action");
// One page's text, used only to tell a search with no match from a page that did not render at all.
const mainText = norm(main === null ? "" : main.innerText).slice(0, 600);
return JSON.stringify({
  grid_present: grid !== null,
  main_text: mainText,
  amount_text: amountText,
  shown_from: shownFrom,
  shown_to: shownTo,
  total_matches: totalMatches,
  sorter_value: sorterEl === null ? null : String(sorterEl.value || ""),
  direction_text: norm(dirEl === null ? "" : dirEl.textContent),
  next_page: nextPage,
  items: items
});
`;
}

function detailsScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const heading = document.querySelector("h1.page-title span") || document.querySelector("h1.page-title");
const priceEl = document.querySelector(".product-info-main .price-final_price .price") ||
  document.querySelector(".product-info-main .price");
// The rating is the percentage of 100 in the element's title attribute; the summary's text also holds
// the rating widget's inline script, so it is never read as a score.
const ratingEl = document.querySelector(".product-reviews-summary .rating-result");
const ratingTitle = ratingEl === null ? "" : String(ratingEl.getAttribute("title") || "");
const actionsEl = document.querySelector(".product-reviews-summary .reviews-actions");
const reviewsLine = norm(actionsEl === null ? "" : actionsEl.textContent);
const percentMatch = /(\\d+)\\s*%/.exec(ratingTitle);
const countMatch = /(\\d[\\d,]*)\\s+Review/i.exec(reviewsLine);
return JSON.stringify({
  name: norm(heading === null ? "" : heading.textContent),
  price: norm(priceEl === null ? "" : priceEl.textContent),
  rating_title: ratingTitle,
  rating_percent: percentMatch === null ? null : Number(percentMatch[1]),
  reviews_line: reviewsLine,
  review_count: countMatch === null ? 0 : Number(countMatch[1].replace(/,/g, "")),
  rating_element_present: ratingEl !== null
});
`;
}

function parseJson(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function priceOf(text) {
  const match = /(\d[\d,]*\.\d{2})/.exec(String(text === null || text === undefined ? "" : text));
  return match === null ? null : Number(match[1].replace(/,/g, ""));
}

function sortByPrice(list) {
  return list.slice().sort((left, right) => {
    const leftValue = left.price_value === null ? Number.MAX_SAFE_INTEGER : left.price_value;
    const rightValue = right.price_value === null ? Number.MAX_SAFE_INTEGER : right.price_value;
    return leftValue - rightValue;
  });
}

function isNonDecreasing(list) {
  const priced = list.filter((item) => item.price_value !== null);
  for (let i = 1; i < priced.length; i += 1) {
    if (priced[i].price_value < priced[i - 1].price_value) return false;
  }
  return priced.length > 0;
}

function sitePath(address) {
  const url = new URL(address);
  return url.pathname + url.search;
}

export const meta = {
  name: "read_cheapest_products_from_advanced_search",
  description:
    "Search the store's Advanced Search for a product name inside a price range, order the matches cheapest first, and " +
    "open the first `count` of them on their own product pages for their price, rating percentage and review count, then " +
    "name the cheapest of them and the best rated among those with at least one review. The Advanced Search page is " +
    "opened first so the result address is built from the form's own action, field names and hidden currency field, and " +
    "the result order is asked for with product_list_order=price AND product_list_dir=asc, since the order parameter on " +
    "its own lists the most expensive products first. Unexpected but normal: a result address has to carry BOTH price " +
    "bounds; one that names only price[to] (the ceiling, with no price[from] parameter at all) renders an empty main " +
    "column — no toolbar amount, no product grid, just the hidden form key and the authentication popup — so this API " +
    "always sends price[from] and price[to], leaving the one the caller did not give as an empty value, which the store " +
    "accepts (name=sprinkles with an empty floor and a $25.00 ceiling reported 'Items 1-12 of 108' against 119 for the " +
    "name alone). The price range is the store's own filter and inclusive at both ends, so a product priced exactly at " +
    "the ceiling is kept. The name criterion is looser than a title filter: 'sprinkles' matched 119 products including " +
    "sprinkle cookies, cupcake toppers and printed t-shirts, so pass `require_title_contains` when only titles that " +
    "really hold the words count, and read `title_filter_excludes` for what it dropped. The match count is the store's " +
    "own and the price order is trusted as the store lists it: the tiles of one observed cheapest-first page ran $1.05, " +
    "$5.00, $5.95, $5.99, $6.00, $6.03, $6.95, $6.99, $7.99 and $8.00 three times. When the page's Sort By control and " +
    "direction link do not confirm that ascending price order, the tiles read are ordered by their own prices instead " +
    "and the walk stops at that page, because pages in an unknown order cannot be paged through — `order_source` says " +
    "which of the two happened. The listing is read from div.column.main ol.product-items only: the header mini-cart " +
    "renders the session cart's products as li.product-item tiles ahead of the grid and, on a result page whose grid did " +
    "not render, they were the only tiles on it, which is why a document-wide tile read reported a session's four cart " +
    "products as the search's matches. A grid page holds twelve products beside three placeholder tiles that carry no " +
    "link and are skipped. On the product pages a reviewed product reports its score as a percentage of 100 in the " +
    "rating element's title attribute (78% is 3.9 of 5 stars) beside a line such as '12 Reviews Add Your Review', while " +
    "an unreviewed one has no rating element at all and reads 'Be the first to review this product', giving a null " +
    "rating and 0 reviews — a cheap head of a result set is often entirely unreviewed, and five of the first six " +
    "'sprinkles' matches were, so `best_rated` can be null and is then a real observation rather than a failed read. " +
    "'Best rated' means the highest percentage among the products read that have at least one review, ties going to the " +
    "one with more reviews, then the cheaper one, then the earlier rank; `best_rated_tie_count` says how many share the " +
    "top percentage. A product page priced above the ceiling (which the store's own filter should prevent) is reported " +
    "in `over_price_cap` instead of being dropped silently.",
  params: {
    name: {
      type: "string",
      description: "Words to put in the Advanced Search 'Name' field, as a shopper would type them, e.g. 'sprinkles'.",
    },
    count: {
      type: "number",
      description:
        "How many of the cheapest matching products to open and report; a whole number of at least 1. Each one costs " +
        "one product-page load, and the walk pages through the result list only when this many do not fit on one page.",
    },
    price_to: {
      type: "number",
      optional: true,
      description:
        "Highest price to accept, in the store's currency units, for example 25 for $25.00; the bound is inclusive and " +
        "leaving it out means no upper bound.",
    },
    price_from: {
      type: "number",
      optional: true,
      description:
        "Lowest price to accept, in the store's currency units, for example 1 for $1.00; the bound is inclusive and " +
        "leaving it out means no lower bound — the address still carries the field, empty, because the store renders " +
        "nothing for a price range that has only its ceiling.",
    },
    require_title_contains: {
      type: "string",
      optional: true,
      description:
        "Words a product's title must contain to be reported, matched without regard to case, for when the loose name " +
        "criterion reaches goods of another kind; leave it out to take everything the store matched. The first `count` " +
        "titles that survive it are the ones opened.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most result pages to walk while collecting cheaper matches than `count` needs, a whole number of at least 1, " +
        "default 5; a page holds twelve products, so a larger `count` pages through them and each page costs a load.",
    },
  },
  returns:
    "{name, count, price_from, price_to, require_title_contains, result_path, order_source, total_matches, " +
    "amount_text, shown_from, shown_to, pages_read, tiles_read, products_considered, stopped_because, products: " +
    "[{rank, name, price, price_value, rating_percent, rating_stars, review_count, has_reviews, reviews_summary, " +
    "address}], cheapest, best_rated, best_rated_tie_count, cheapest_reviewed, over_price_cap, title_filter_excludes, " +
    "note} — `result_path` is the site-relative result address actually opened, `order_source` " +
    "'store_order_parameters' (the page confirmed ascending price), 'store_listing_prices_ascending' (the tiles " +
    "themselves were non-decreasing in price) or 'caller_sorted_first_page' (the page did not confirm the order, so " +
    "only the tiles of that page were sorted and the walk stopped there), " +
    "`total_matches` and `amount_text` the toolbar's match count and its sentence ('Items 1-12 of 108', both null and " +
    "empty when nothing matched), `pages_read` how many result pages were read, `tiles_read` how many product tiles they " +
    "held and `products_considered` how many distinct products that was. `stopped_because` is 'count_reached', " +
    "'end_of_catalog', 'page_budget', 'caller_sorted_first_page' or 'no_results'. `products` holds the opened products in " +
    "ascending price order, rank 1 the cheapest, with `name` and `price` read from each product page (price as the " +
    "currency string, e.g. '$1.05'), `price_value` that price as a number, `rating_percent` null when the product has no " +
    "reviews, `rating_stars` that percentage over 20 to one decimal place (78 gives 3.9), `review_count` 0 for a page " +
    "inviting the first review, `reviews_summary` the reviews line's own words and `address` the product page read. " +
    "`cheapest` and `cheapest_reviewed` are entries of `products` (the lowest-priced one, and the lowest-priced one with " +
    "at least one review) or null, `best_rated` the entry chosen by the tie rules above or null when none of the read " +
    "products has a review, `best_rated_tie_count` how many share its percentage, `over_price_cap` the products whose " +
    "page price exceeded `price_to` ({name, price, price_value}), `title_filter_excludes` the products the name " +
    "criterion matched but `require_title_contains` dropped (empty when that filter is not used) and `note` one " +
    "sentence saying what was found.",
  usage_log: [
    "iter_25: the walk this API performs was carried out here by hand for name 'sprinkles', price_to 25 and count 6. " +
      "The Advanced Search page at /catalogsearch/advanced/ was opened and its form read — a GET form posting to " +
      "/catalogsearch/advanced/result/ with fields name, sku, description, short_description, price[from], price[to] and " +
      "a hidden price[currency] holding USD. The result address " +
      "'/catalogsearch/advanced/result/?name=sprinkles&price%5Bfrom%5D=0.01&price%5Bto%5D=25.00&price%5Bcurrency%5D=USD&product_list_order=price&product_list_dir=asc' " +
      "reported 'Items 1-12 of 108' with its sorter select reading 'price' and its direction link 'Set Descending " +
      "Direction' (i.e. the page was already ascending), and its twelve tiles ran $1.05, $5.00, $5.95, $5.99, $6.00, " +
      "$6.03, $6.95, $6.99, $7.99, $8.00, $8.00, $8.00.",
    "iter_25: the ceiling alone is not enough — 'name=sprinkles&price[to]=25.00&price[currency]=USD' (no price[from] " +
      "parameter at all) rendered a page whose main column was empty (no toolbar amount, only the hidden form key and " +
      "the authentication popup), while the same ceiling with price[from] empty and with price[from]=0.01 both returned " +
      "'Items 1-12 of 108' with a full grid, and the name alone returned 'Items 1-12 of 119'. So an unset bound is sent " +
      "as an empty field rather than left out.",
    "iter_25: the first six products in price order were Owl Fimo Slices … M62 (15 gram bag) $1.05, Edible Cupcake " +
      "Toppers For Arabian Princess $5.00, Bakers Choice Hanukkah Sprinkles 2.8 oz. $5.95, Green's Kosher Individually " +
      "Wrapped Sprinkle Cookies - Package of 12 $5.99, Clover Nonpareil Sprinkle Mix 2OZ $6.00 and Molly Mcbutter " +
      "Sprinkles Butter Flavor, 2 oz $6.03. The first five pages had no rating element and read 'Be the first to review " +
      "this product' (0 reviews); the sixth read 78 % (3.9 stars) with '12 Reviews Add Your Review'. So best_rated is " +
      "the $6.03 Molly Mcbutter product with best_rated_tie_count 1, cheapest is the $1.05 Owl Fimo product, and " +
      "cheapest_reviewed is the same Molly Mcbutter product — the only reviewed one of the six.",
    "iter_25: the name criterion is loose — 'sprinkles' also matched 'Green's Kosher Individually Wrapped Sprinkle " +
      "Cookies', printed t-shirts ('Bigfoot Carrying Donut Funny Cute Sprinkle Sasquatch Gift T-Shirt' $18.95) and " +
      "cupcake toppers — so this API reports what the store matched and leaves a title filter to " +
      "`require_title_contains`.",
    "iter_25: the grid's pages held twelve products beside three placeholder li.product-item elements with no link, and " +
      "a document-wide tile read on the empty rendered page picked up the session cart's four products ($19.36 tea, " +
      "$1.01 comforter set, $0.55 window film, $0.01 towel rack) as if they were the search's matches, which is why the " +
      "read is confined to div.column.main ol.product-items.",
  ],
};

export async function run({ name, count, price_from, price_to, require_title_contains, max_pages }) {
  const wanted = String(name === undefined ? "" : name).replace(/\s+/g, " ").trim();
  if (wanted === "") throw new Error("name is required: the words to put in the Advanced Search Name field.");
  const wantedCount = Number(count);
  if (!Number.isFinite(wantedCount) || Math.floor(wantedCount) !== wantedCount || wantedCount < 1) {
    throw new Error("count must be a whole number of at least 1.");
  }
  const from = price_from === undefined ? null : Number(price_from);
  const to = price_to === undefined ? null : Number(price_to);
  if (from !== null && (!Number.isFinite(from) || from < 0)) throw new Error("price_from must be a number of at least 0.");
  if (to !== null && (!Number.isFinite(to) || to < 0)) throw new Error("price_to must be a number of at least 0.");
  if (from !== null && to !== null && from > to) {
    throw new Error("price_from (" + from + ") is above price_to (" + to + "); give the smaller bound as price_from.");
  }
  const maxPagesRaw = max_pages === undefined ? 5 : Number(max_pages);
  const maxPages = Math.floor(maxPagesRaw);
  if (!Number.isFinite(maxPages) || maxPages < 1) throw new Error("max_pages must be a whole number of at least 1.");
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
  const query = new URLSearchParams();
  query.set(FIELDS.name, wanted);
  if (from !== null || to !== null) {
    query.set(FIELDS.from, from === null ? "" : from.toFixed(2));
    query.set(FIELDS.to, to === null ? "" : to.toFixed(2));
  }
  const currency = form.fields.find((field) => field.name === FIELDS.currency);
  if (currency !== undefined && currency.value !== "") query.set(FIELDS.currency, currency.value);
  const resultPath = new URL(form.action).pathname + "?" + query.toString() + "&" + ORDER_QUERY;

  const seen = {};
  const kept = [];
  const titleFilterExcludes = [];
  let pagesRead = 0;
  let tilesRead = 0;
  let considered = 0;
  let amountText = "";
  let shownFrom = null;
  let shownTo = null;
  let totalMatches = null;
  let orderSource = "";
  let noResults = false;
  let nextPath = "";

  while (nextPath !== "" || pagesRead === 0) {
    if (pagesRead >= maxPages) break;
    browser.open(pagesRead === 0 ? resultPath : nextPath);
    browser.waitFor("document.readyState === \"complete\"", { timeoutMs: 15_000 });
    const page = parseJson(browser.exec(pageScript()));
    pagesRead += 1;
    if (pagesRead === 1) {
      amountText = page.amount_text;
      shownFrom = page.shown_from;
      shownTo = page.shown_to;
      totalMatches = page.total_matches;
      if (!page.grid_present) {
        if (totalMatches === null && /no results|returned no results/i.test(String(page.main_text))) {
          noResults = true;
          nextPath = "";
          break;
        }
        throw new Error(
          "The Advanced Search result page rendered no product list at all (" + resultPath + "); the page held " +
            (totalMatches === null ? "no toolbar amount" : totalMatches + " matches but no grid") + ". The store renders " +
            "nothing for a price range that carries only its ceiling, so make sure the address holds both price bounds.",
        );
      }
    }

    let pageItems = [];
    for (const tile of page.items) {
      tilesRead += 1;
      if (seen[tile.address] === true) continue;
      seen[tile.address] = true;
      considered += 1;
      pageItems.push({ name: tile.name, price: tile.price, price_value: priceOf(tile.price), address: tile.address });
    }

    if (pagesRead === 1) {
      const toolbarAscending = page.sorter_value === "price" && /descending/i.test(String(page.direction_text));
      if (toolbarAscending) {
        orderSource = "store_order_parameters";
      } else if (isNonDecreasing(pageItems)) {
        orderSource = "store_listing_prices_ascending";
      } else {
        // The page did not confirm the order it was asked for: order this page's own tiles and stop here, since the
        // pages of an unknown order cannot be walked for the cheapest products.
        pageItems = sortByPrice(pageItems);
        orderSource = "caller_sorted_first_page";
      }
    }

    for (const entry of pageItems) {
      if (needle !== "" && entry.name.toLowerCase().indexOf(needle) === -1) {
        titleFilterExcludes.push(entry);
        continue;
      }
      kept.push(entry);
    }
    nextPath = String(page.next_page === undefined || page.next_page === null ? "" : page.next_page);
    if (orderSource === "caller_sorted_first_page") break;
    if (kept.length >= wantedCount) break;
  }

  const chosen = kept.slice(0, wantedCount);
  const products = [];
  const overPriceCap = [];

  for (let i = 0; i < chosen.length; i += 1) {
    const candidate = chosen[i];
    browser.open(sitePath(candidate.address));
    browser.waitFor("document.readyState === \"complete\"", { timeoutMs: 15_000 });
    const details = parseJson(browser.exec(detailsScript()));
    const pagePrice = priceOf(details.price);
    const percent = details.rating_percent === null || details.rating_percent === undefined
      ? null
      : Number(details.rating_percent);
    const reviewCount = details.review_count === undefined ? 0 : Number(details.review_count);
    const entry = {
      rank: i + 1,
      name: details.name === "" ? candidate.name : details.name,
      price: details.price === "" ? candidate.price : details.price,
      price_value: pagePrice === null ? candidate.price_value : pagePrice,
      rating_percent: percent,
      rating_stars: percent === null ? null : Math.round((percent / 20) * 10) / 10,
      review_count: reviewCount,
      has_reviews: percent !== null || reviewCount > 0,
      reviews_summary: details.reviews_line === "" ? "" : details.reviews_line,
      address: candidate.address,
    };
    products.push(entry);
    if (to !== null && entry.price_value !== null && entry.price_value > to) {
      overPriceCap.push({ name: entry.name, price: entry.price, price_value: entry.price_value });
    }
  }

  let cheapest = null;
  for (const entry of products) {
    if (cheapest === null) {
      cheapest = entry;
      continue;
    }
    const left = entry.price_value === null ? Number.MAX_SAFE_INTEGER : entry.price_value;
    const right = cheapest.price_value === null ? Number.MAX_SAFE_INTEGER : cheapest.price_value;
    if (left < right) cheapest = entry;
  }

  let cheapestReviewed = null;
  for (const entry of products) {
    if (!entry.has_reviews) continue;
    if (cheapestReviewed === null) {
      cheapestReviewed = entry;
      continue;
    }
    const left = entry.price_value === null ? Number.MAX_SAFE_INTEGER : entry.price_value;
    const right = cheapestReviewed.price_value === null ? Number.MAX_SAFE_INTEGER : cheapestReviewed.price_value;
    if (left < right) cheapestReviewed = entry;
  }

  let bestRated = null;
  let bestRatedTieCount = 0;
  for (const entry of products) {
    if (!entry.has_reviews || entry.rating_percent === null) continue;
    if (bestRated === null) {
      bestRated = entry;
      continue;
    }
    if (entry.rating_percent > bestRated.rating_percent) {
      bestRated = entry;
    } else if (entry.rating_percent === bestRated.rating_percent) {
      const moreReviews = entry.review_count > bestRated.review_count;
      const sameReviews = entry.review_count === bestRated.review_count;
      const cheaper = entry.price_value !== null &&
        (bestRated.price_value === null || entry.price_value < bestRated.price_value);
      if (moreReviews || (sameReviews && cheaper)) bestRated = entry;
    }
  }
  if (bestRated !== null) {
    bestRatedTieCount = products.filter((entry) =>
      entry.rating_percent === bestRated.rating_percent && entry.has_reviews).length;
  }

  let stopped;
  if (noResults) {
    stopped = "no_results";
  } else if (kept.length >= wantedCount) {
    stopped = "count_reached";
  } else if (orderSource === "caller_sorted_first_page") {
    stopped = "caller_sorted_first_page";
  } else if (pagesRead >= maxPages && nextPath !== "") {
    stopped = "page_budget";
  } else {
    stopped = "end_of_catalog";
  }

  let note;
  if (products.length === 0) {
    note = "The Advanced Search found no product for '" + wanted + "' inside the given price range.";
  } else {
    const parts = [];
    parts.push(products.length + " of the cheapest matches were read");
    if (cheapest !== null) parts.push("the cheapest is " + cheapest.name + " at " + cheapest.price);
    if (bestRated === null) {
      parts.push("none of them has a review, so there is no best rated one");
    } else {
      parts.push("the best rated among those with at least one review is " + bestRated.name + " at " +
        bestRated.rating_percent + " % (" + bestRated.rating_stars + " stars) with " + bestRated.review_count + " reviews");
    }
    note = parts.join("; ") + ".";
  }

  return {
    name: wanted,
    count: wantedCount,
    price_from: from,
    price_to: to,
    require_title_contains: needle,
    result_path: resultPath,
    order_source: orderSource,
    total_matches: totalMatches,
    amount_text: amountText,
    shown_from: shownFrom,
    shown_to: shownTo,
    pages_read: pagesRead,
    tiles_read: tilesRead,
    products_considered: considered,
    stopped_because: stopped,
    products: products,
    cheapest: cheapest,
    best_rated: bestRated,
    best_rated_tie_count: bestRatedTieCount,
    cheapest_reviewed: cheapestReviewed,
    over_price_cap: overPriceCap,
    title_filter_excludes: titleFilterExcludes,
    note: note,
  };
}

runApi(import.meta.url, meta, run);

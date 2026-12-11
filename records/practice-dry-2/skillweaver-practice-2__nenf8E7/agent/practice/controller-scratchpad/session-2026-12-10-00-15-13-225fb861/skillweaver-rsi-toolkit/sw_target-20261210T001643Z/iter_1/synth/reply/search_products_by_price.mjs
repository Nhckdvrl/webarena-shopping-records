import { browser, runApi } from "./skillweaver-api.mjs";

// A page size the store's result toolbar accepts; it only changes how many result pages are read.
const PER_PAGE = 36;
// A stop for the paging loop, so a store that never shortens a page cannot loop forever.
const PAGE_GUARD = 40;

export const meta = {
  name: "search_products_by_price",
  description:
    "Search the store's catalogue and return every matching product with its price, ordered by price, " +
    "optionally narrowed to one category and limited to a price range. A category is named the way the " +
    "store labels it ('Grocery & Gourmet Food'), not by id: the search page's layered navigation lists " +
    "one link per category reading like 'Grocery & Gourmet Food 252item', the trailing item count is " +
    "stripped, and the label is matched case-insensitively — exact first, then a label starting with the " +
    "name, then a label merely containing it. The id from that link, never a guessed one, is then carried " +
    "as cat= on every listing request. A name that matches no category throws with the labels the search " +
    "does offer, and a search with no results at all says so, since nothing else can be tried. Only one " +
    "category can be applied, and the categories of a search add up to its uncategorised total. " +
    "The store's search page offers no price facet, so the price bounds are applied here to the whole " +
    "result set: every result page is read (product_list_limit 36, following p= until the toolbar's own " +
    "'of <n>' total is reached or a page comes back short), so a range is exact in either sort direction. " +
    "Ordering is the store's own product_list_order=price with product_list_dir=asc or desc; products " +
    "that tie keep the order the store returned them in. " +
    "Two store quirks matter to a caller reading counts: a page's DOM can hold more .product-item elements " +
    "than the products per page asked for (36 asked, 39 matched), so products are deduplicated by their " +
    "product page path and the toolbar total, not the card count, is the result set's size; and prices " +
    "are the exact decimals in each finalPrice span's data-price-amount attribute, with the rendered text " +
    "('$4.99' becomes 4.99, commas dropped) only as a fallback. A card whose price cannot be read is left " +
    "out. Search is a substring match on product names, so unrelated products can match a keyword. A " +
    "keyword with no matches returns an empty list instead of failing.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them.",
    },
    category: {
      type: "string",
      optional: true,
      description:
        "One category to narrow to, named as the store labels it; case-insensitive, and its trailing " +
        "item count may be included or left out. Left out, every category is searched.",
    },
    max_price: {
      type: "number",
      optional: true,
      description: "Highest price to keep, inclusive, in the store's currency.",
    },
    min_price: {
      type: "number",
      optional: true,
      description: "Lowest price to keep, inclusive, in the store's currency.",
    },
    sort_direction: {
      type: "string",
      optional: true,
      description: "\"asc\" (the default) for cheapest first, \"desc\" for most expensive first.",
    },
  },
  returns:
    "An object {keyword, category, sort_direction, max_price, min_price, reported_total, total_matched, " +
    "returned, products}: category is the facet label the name resolved to (null when none was asked " +
    "for), reported_total the size the list's toolbar announced (null when it showed none), " +
    "total_matched counts the distinct products read, returned counts those the price bounds kept, and " +
    "products is an array of {name, price, product_path} in price order, product_path being the " +
    "site-relative page of the product.",
  usage_log: [
    "iter_0: done by hand before this API existed; keyword 'stuffing' ordered cheapest first held 288 products over 8 result pages at 36 per page, 100 of them at or below $15, the cheapest prices being 4.99, 4.99, 5.00, 5.47, 6.13, 6.28; this API follows that procedure.",
    "iter_1: keyword 'stuffing', category 'Grocery & Gourmet Food', max_price 15, ascending: the facet link read 'Grocery & Gourmet Food 252item' (cat=14, the same order and page size carried through), and the category listing held 252 distinct products over 8 pages at 39 cards per full page (3 on the last), 67 of them at or below $15 from $5.00 to $14.99 with the next product at $15.99; data-price-amount and the rendered $ text agreed on all 252, and the toolbar's 'of 252' matched the distinct count. The earlier hand count of 288 and 100 over-budget items for the same keyword is superseded: it counted cards, and pages carry more cards than the products the toolbar counts (the uncategorised search itself reports 415).",
    "iter_1 fix_1: the checker rejected the version above because its first browser call was browser.open(listingPath(...)), a computed path; that call is now written inline as browser.open(\"/catalogsearch/result/index/?q=\" + …). Nothing else changed — same parameters, returns and behaviour — and the API is still untested in a run.",
  ],
};

/** A category name as a caller gives it, without the facet's trailing item count. */
function categoryName(value) {
  return String(value === undefined ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\d[\d,]*\s*items?$/i, "")
    .trim();
}

export async function run({ keyword, category, max_price, min_price, sort_direction }) {
  const direction = sort_direction === "desc" ? "desc" : "asc";
  const wanted = categoryName(category);

  // Open the keyword search already ordered and paged the way the listing will be read, so its
  // category facet links carry the same state and one open serves both steps.
  browser.open(
    "/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
      "&product_list_order=price&product_list_dir=" + direction +
      "&product_list_limit=" + PER_PAGE,
  );
  browser.waitFor("document.querySelector('a[href*=\"cat=\"], .product-item, .message.notice')");

  let cat = null;
  let resolved = null;
  if (wanted !== "") {
    const facet = browser.exec(`
      const wanted = ${JSON.stringify(wanted.toLowerCase())};
      const normalize = (text) => String(text || "").replace(/\\s+/g, " ").trim();
      const stripCount = (text) => normalize(text).replace(/\\s*\\d[\\d,]*\\s*items?$/i, "").trim();
      // The layered navigation is the facet list; any cat= link elsewhere is only a fallback.
      let anchors = [...document.querySelectorAll('.filter-options-content a[href*="cat="], .block.filter a[href*="cat="]')];
      if (anchors.length === 0) anchors = [...document.querySelectorAll('a[href*="cat="]')];
      const byCat = new Map();
      for (const anchor of anchors) {
        const url = new URL(anchor.getAttribute("href") || "", location.origin);
        const id = url.searchParams.get("cat");
        const label = stripCount(anchor.textContent);
        if (id && label && !byCat.has(id)) byCat.set(id, label);
      }
      const links = [...byCat].map(([id, label]) => ({ cat: id, label: label }));
      let match = links.find((entry) => entry.label.toLowerCase() === wanted);
      if (!match) match = links.find((entry) => entry.label.toLowerCase().startsWith(wanted));
      if (!match) match = links.find((entry) => entry.label.toLowerCase().includes(wanted));
      return {
        category: match ? match.label : null,
        cat: match ? match.cat : null,
        available: links.map((entry) => entry.label),
        hasResults: Boolean(document.querySelector(".product-item")),
      };
    `);
    if (!facet || typeof facet !== "object" || !facet.cat) {
      const offered =
        facet && Array.isArray(facet.available) && facet.available.length > 0
          ? `; it offers: ${facet.available.join(", ")}`
          : facet && facet.hasResults === false
            ? "; the search returned no results at all"
            : "";
      throw new Error(`the search for "${keyword}" has no category "${wanted}"${offered}`);
    }
    cat = facet.cat;
    resolved = facet.category;
  }

  const listing = browser.exec(`
    const keyword = ${JSON.stringify(keyword)};
    const cat = ${JSON.stringify(cat === null ? null : String(cat))};
    const direction = ${JSON.stringify(direction)};
    const perPage = ${PER_PAGE};
    const pageGuard = ${PAGE_GUARD};
    const normalize = (text) => String(text || "").replace(/\\s+/g, " ").trim();
    const parsePrice = (element) => {
      if (!element) return NaN;
      const amount = element.getAttribute("data-price-amount");
      if (amount !== null && amount !== "") {
        const value = parseFloat(amount);
        if (isFinite(value)) return value;
      }
      const found = String(element.textContent || "").replace(/,/g, "").match(/[0-9]+(?:[.][0-9]+)?/);
      return found ? parseFloat(found[0]) : NaN;
    };
    const pathFor = (page) => "/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
      (cat === null ? "" : "&cat=" + encodeURIComponent(cat)) +
      "&product_list_order=price&product_list_dir=" + direction +
      "&product_list_limit=" + perPage + "&p=" + page;
    const products = new Map();
    let reported = null;
    for (let page = 1; page <= pageGuard; page += 1) {
      const response = await fetch(pathFor(page), { credentials: "include" });
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      if (reported === null) {
        const amount = doc.querySelector(".toolbar-amount");
        const found = amount ? String(amount.textContent).replace(/,/g, "").match(/of\\s+([0-9]+)/i) : null;
        if (found) reported = parseInt(found[1], 10);
      }
      const cards = [...doc.querySelectorAll(".product-item")];
      if (cards.length === 0) break;
      for (const card of cards) {
        const link = card.querySelector("a.product-item-link");
        const name = link ? normalize(link.textContent) : "";
        const priceElement =
          card.querySelector('[data-price-type="finalPrice"][data-price-amount]') ||
          card.querySelector(".price") ||
          card.querySelector('[data-price-type="finalPrice"]');
        const price = parsePrice(priceElement);
        if (!name || !isFinite(price)) continue;
        const href = link ? link.getAttribute("href") || "" : "";
        const productPath = href ? new URL(href, location.origin).pathname : null;
        const key = productPath || name;
        if (!products.has(key)) products.set(key, { name: name, price: price, product_path: productPath });
      }
      if (reported !== null && products.size >= reported) break;
      if (cards.length < perPage) break;
    }
    const sign = direction === "desc" ? -1 : 1;
    return {
      reported_total: reported,
      products: [...products.values()].sort((a, b) => (a.price - b.price) * sign),
    };
  `);

  const found = listing && Array.isArray(listing.products) ? listing.products : [];
  const kept = found.filter((product) =>
    (max_price === undefined || product.price <= max_price) &&
    (min_price === undefined || product.price >= min_price));

  return {
    keyword: keyword,
    category: resolved,
    sort_direction: direction,
    max_price: max_price === undefined ? null : max_price,
    min_price: min_price === undefined ? null : min_price,
    reported_total: listing && listing.reported_total !== undefined ? listing.reported_total : null,
    total_matched: found.length,
    returned: kept.length,
    products: kept,
  };
}

runApi(import.meta.url, meta, run);

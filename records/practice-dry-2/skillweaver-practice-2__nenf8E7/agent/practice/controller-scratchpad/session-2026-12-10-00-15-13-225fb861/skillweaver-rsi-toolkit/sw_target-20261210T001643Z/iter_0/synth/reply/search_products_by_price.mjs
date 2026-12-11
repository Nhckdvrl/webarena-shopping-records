import { browser, runApi } from "./skillweaver-api.mjs";

// A page size the store's result toolbar accepts; it only changes how many result pages are read.
const PER_PAGE = 36;
// A stop for the paging loop, so a store that never shortens a page cannot loop forever.
const PAGE_GUARD = 40;

export const meta = {
  name: "search_products_by_price",
  description:
    "Search the store's catalogue and return every matching product with its price, ordered by price " +
    "and optionally limited to a price range. The store's search page offers only a Category facet and " +
    "no price filter, so the price bound is applied here, to the whole result set: every result page is " +
    "read (product_list_limit at its largest, following p= until a short page) and the product cards are " +
    "parsed. Ordering is the store's own product_list_order=price with product_list_dir=asc or desc; " +
    "products that tie keep the order the store returned them in. Prices are numbers parsed from the " +
    "price shown on each card ('$4.99' becomes 4.99, commas are dropped); a card whose price cannot be " +
    "read is left out. Search is a substring match on product names, so unrelated products can match a " +
    "keyword. A keyword with no matches returns an empty list instead of failing.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them.",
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
    "An object {keyword, sort_direction, max_price, min_price, total_matched, returned, products}: " +
    "total_matched counts every product the search found, returned counts those the price bounds kept, " +
    "and products is an array of {name, price, product_path} in price order, product_path being the " +
    "site-relative page of the product.",
  usage_log: [
    "iter_0: done by hand before this API existed; keyword 'stuffing' ordered cheapest first held 288 products over 8 result pages at 36 per page, 100 of them at or below $15, the cheapest prices being 4.99, 4.99, 5.00, 5.47, 6.13, 6.28; this API follows that procedure.",
  ],
};

export async function run({ keyword, max_price, min_price, sort_direction }) {
  const direction = sort_direction === "desc" ? "desc" : "asc";
  // Open the store's listing already ordered by price, so the first page a caller reads is meaningful.
  browser.open("/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
    "&product_list_order=price&product_list_dir=" + direction +
    "&product_list_limit=" + PER_PAGE);
  browser.waitFor("document.querySelector('.product-item, .message.notice, [data-role=\"sorter\"]')");
  const all = browser.exec(`
    const keyword = ${JSON.stringify(keyword)};
    const direction = ${JSON.stringify(direction)};
    const perPage = ${PER_PAGE};
    const pageGuard = ${PAGE_GUARD};
    const normalize = (text) => String(text || "").replace(/\\s+/g, " ").trim();
    const parsePrice = (text) => {
      const found = String(text || "").replace(/,/g, "").match(/[0-9]+(?:[.][0-9]+)?/);
      return found ? parseFloat(found[0]) : NaN;
    };
    const products = new Map();
    for (let page = 1; page <= pageGuard; page += 1) {
      const path = "/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
        "&product_list_order=price&product_list_dir=" + direction +
        "&product_list_limit=" + perPage + "&p=" + page;
      const response = await fetch(path, { credentials: "include" });
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const cards = [...doc.querySelectorAll(".product-item")];
      if (cards.length === 0) break;
      for (const card of cards) {
        const link = card.querySelector("a.product-item-link");
        const priceElement =
          card.querySelector(".price") || card.querySelector('[data-price-type="finalPrice"]');
        const name = link ? normalize(link.textContent) : "";
        const price = priceElement ? parsePrice(priceElement.textContent) : NaN;
        if (!name || !isFinite(price)) continue;
        const href = link ? link.getAttribute("href") || "" : "";
        const productPath = href ? new URL(href, location.origin).pathname : null;
        const key = productPath || name;
        if (!products.has(key)) products.set(key, { name: name, price: price, product_path: productPath });
      }
      if (cards.length < perPage) break;
    }
    const sign = direction === "desc" ? -1 : 1;
    return [...products.values()].sort((a, b) => (a.price - b.price) * sign);
  `);

  const found = Array.isArray(all) ? all : [];
  const kept = found.filter((product) =>
    (max_price === undefined || product.price <= max_price) &&
    (min_price === undefined || product.price >= min_price));

  return {
    keyword: keyword,
    sort_direction: direction,
    max_price: max_price === undefined ? null : max_price,
    min_price: min_price === undefined ? null : min_price,
    total_matched: found.length,
    returned: kept.length,
    products: kept,
  };
}

runApi(import.meta.url, meta, run);

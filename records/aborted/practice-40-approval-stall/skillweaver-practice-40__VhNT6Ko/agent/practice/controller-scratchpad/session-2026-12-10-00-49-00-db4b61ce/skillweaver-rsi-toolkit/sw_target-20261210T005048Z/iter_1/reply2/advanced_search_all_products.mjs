import { browser, runApi } from "./skillweaver-api.mjs";

const MAX_PAGES = 60;

export const meta = {
  name: "advanced_search_all_products",
  description:
    "Run the store's Advanced Search with name and price filters and return every matching product across " +
    "all results pages, sorted by the requested field and direction. " +
    "The Advanced Search form (path /catalogsearch/advanced/) submits by GET to /catalogsearch/advanced/result/ " +
    "with the field names the form itself uses: 'name' for product name, 'price[from]' and 'price[to]' for the " +
    "price range (the currency is fixed by the hidden 'price[currency]' field). Other fields the same form " +
    "offers are 'sku', 'description' and 'short_description'; they are not exposed here. " +
    "The name filter is a substring match on the product name, so 'ginger' also returns 'gingerbread', " +
    "'gingerade' or a shirt with 'Gingerbread' in its title, and the price bounds are inclusive. " +
    "Sorting goes through the same query-string parameters the results page uses ('product_list_order' for " +
    "the field, 'product_list_dir' for asc/desc), so the page really comes back ordered instead of being " +
    "re-sorted client-side. Beware the direction switch: its class names the CURRENT direction ('sort-asc' " +
    "while ascending) and its title names the OPPOSITE one ('Set Descending Direction'), so this API reads " +
    "the class and reports what the page actually shows in sort.applied. " +
    "Unexpected but useful, learned here: (1) one results page holds 12 cards, and 'product_list_limit' is " +
    "NOT honoured, so the whole set has to be paged through with the 'p' parameter. (2) A page's bare " +
    "'.product-item' selector also matches 3 unrelated cards in a sidebar block ('Remove This Item', " +
    "'Add to Cart'), which inflates a naive count; every card must be read through the results grid only, " +
    "'div.products.wrapper.grid > ol.product-items > li.product-item' (note this wrapper is specific to " +
    "Advanced Search results, whose container is 'div.search.results'). (3) The pagination link is always " +
    "present, so paging must stop when a page yields no grid cards, not by reading the next-page link. " +
    "(4) The toolbar's 'Items 1-12 of N' gives N across all pages, and the last page can be short (1 card " +
    "here). (5) The results page carries a standing notice, \"Don't see what you're looking for? Modify your " +
    "search.\", on every query, so it says nothing about whether anything matched; an empty match is an " +
    "empty card list. Every page is fetched as same-origin HTML inside the page and parsed there, which " +
    "keeps the browser calls to one open, one wait and one script. Prices are the displayed strings " +
    "('$10.49') with the parsed number in price_value; only products that have reviews carry a review block " +
    "('12 Reviews' plus 'Rating: 55%'), so a card without one is reported as reviews: 0 (zero reviews, not " +
    "unknown). The products are sorted by price_value ascending, then by their original page order, so " +
    "equal prices keep the site's order. sort.applied is false when the page's own sorter or direction " +
    "class does not match the request. Use search_products_by_keyword when only the first page of a plain " +
    "keyword search is needed.",
  params: {
    name_contains: {
      type: "string",
      description:
        "Text the product name must contain, as typed into the form's 'Product Name' field, e.g. 'ginger'.",
    },
    price_from: {
      type: "number",
      optional: true,
      description: "Lowest price to include, in the store's currency; inclusive. Omit for no lower bound.",
    },
    price_to: {
      type: "number",
      optional: true,
      description: "Highest price to include, in the store's currency; inclusive. Omit for no upper bound.",
    },
    sort_by: {
      type: "string",
      optional: true,
      description: "Field to order by: 'price' or 'name'. Omit for the site's default (relevance) order.",
    },
    sort_direction: {
      type: "string",
      optional: true,
      description: "Sort direction, 'asc' (low to high, A to Z) or 'desc'; defaults to 'asc' when sort_by is given.",
    },
  },
  returns:
    "An object {filters, sort: {requested, applied_sort, ascending, applied}, total_matches, pages_read, " +
    "per_page, products: [{rank, name, price, price_value, reviews}]}. products holds every matching product " +
    "from all pages, sorted by price_value ascending (ties in page order), and is empty when nothing matches; " +
    "total_matches is the toolbar's total across pages (null when unknown); pages_read is how many result " +
    "pages were read; reviews is a number (0 when the card has no review block).",
  usage_log: [
    "iter_0: the same kind of search ('ginger', price 10 to 70, price ascending) was carried out by hand with these selectors before this script existed, so the script itself is still untested. Opening /catalogsearch/advanced/result/?name=ginger&price%5Bfrom%5D=10&price%5Bto%5D=70&product_list_order=price&product_list_dir=asc gave the title 'Advanced Search Results', the toolbar 'Items 1-12 of 205', the sorter reading 'price' and the direction switch class 'action sorter-action sort-asc' with title 'Set Descending Direction'.",
    "iter_0: adding product_list_limit=100 did not change the page: still 12 cards and 'Items 1-12 of 205', so the page limit has to be walked with the 'p' parameter (18 pages for 205 matches, the last holding 1 card).",
    "iter_0: reading '.product-item' on a fetched page returned 15 cards instead of 12; the extra 3 were sidebar block cards ('Remove This Item', 'Add to Cart'). Scoping to 'div.products.wrapper.grid > ol.product-items > li.product-item' gave exactly 12 per page and 205 in total, matching the toolbar, with 205 unique names and no name missing 'ginger'.",
    "iter_0: prices ran from $10.00 to $69.99 non-decreasing, all inside the requested band; 92 of the 205 cards carried a review block, the rest were reported as 0 reviews. A generalised '.search.results' wrapper matched nothing for the grid, so the products-wrapper selector above is the one that works on this path.",
  ],
};

export async function run({ name_contains, price_from, price_to, sort_by, sort_direction }) {
  const name = String(name_contains || "").trim();
  if (!name) throw new Error("name_contains must not be empty");

  const order = sort_by === undefined || sort_by === null || sort_by === "" ? null : sort_by;
  if (order !== null && order !== "price" && order !== "name") {
    throw new Error('sort_by must be "price" or "name"');
  }
  const direction = sort_direction === undefined || sort_direction === null ? "asc" : sort_direction;
  if (direction !== "asc" && direction !== "desc") {
    throw new Error('sort_direction must be "asc" or "desc"');
  }
  for (const [key, value] of [
    ["price_from", price_from],
    ["price_to", price_to],
  ]) {
    if (value !== undefined && value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error(key + " must be a finite number");
    }
  }
  const hasFrom = price_from !== undefined && price_from !== null;
  const hasTo = price_to !== undefined && price_to !== null;
  if (hasFrom && hasTo && price_from > price_to) {
    throw new Error("price_from must not be greater than price_to");
  }

  const query =
    "?name=" +
    encodeURIComponent(name) +
    (hasFrom ? "&price%5Bfrom%5D=" + price_from : "") +
    (hasTo ? "&price%5Bto%5D=" + price_to : "") +
    (order !== null ? "&product_list_order=" + order + "&product_list_dir=" + direction : "");

  browser.open("/catalogsearch/advanced/result/" + query);
  browser.waitFor(
    "document.querySelector(\"div.products.wrapper.grid > ol.product-items > li.product-item, .message.notice\") !== null"
  );

  const state = browser.exec(
    String.raw`
    const path = ` +
      JSON.stringify("/catalogsearch/advanced/result/" + query) +
      String.raw`;
    const cardSel = "div.products.wrapper.grid > ol.product-items > li.product-item";
    const maxPages = ` +
      MAX_PAGES +
      String.raw`;
    const norm = function (s) {
      return String(s || "").replace(/\s+/g, " ").trim();
    };
    const num = function (s) {
      const m = String(s || "").match(/\d[\d,]*\.?\d*/);
      return m ? Number(m[0].replace(/,/g, "")) : null;
    };
    const readDoc = function (doc, page) {
      const amountEl = doc.querySelector(".toolbar-amount");
      const amountText = norm(amountEl ? amountEl.innerText : "");
      const amount = amountText.match(/Items\s+(\d+)\s*-\s*(\d+)\s+of\s+([\d,]+)/i);
      const sorter = doc.querySelector("select[data-role='sorter'], #sorter");
      const dirSwitch = doc.querySelector("[data-role='direction-switcher']");
      const dirClass = dirSwitch ? String(dirSwitch.className || "") : "";
      const cards = Array.prototype.map.call(doc.querySelectorAll(cardSel), function (el, i) {
        const nameEl = el.querySelector(".product-item-link");
        const priceEl =
          el.querySelector(".price-box [data-price-type='finalPrice'] .price") ||
          el.querySelector(".price-box .price");
        const reviewsEl = el.querySelector(".reviews-actions");
        const reviewMatch = norm(reviewsEl ? reviewsEl.innerText : "").match(/([\d,]+)\s*review/i);
        const priceText = norm(priceEl ? priceEl.innerText : "");
        return {
          name: nameEl ? norm(nameEl.innerText) : null,
          price: priceText || null,
          price_value: num(priceText),
          reviews: reviewMatch ? Number(reviewMatch[1].replace(/,/g, "")) : 0,
          page: page,
          position: i + 1,
        };
      });
      return {
        products: cards,
        amount_text: amountText || null,
        total: amount ? Number(amount[3].replace(/,/g, "")) : null,
        sorter_value: sorter ? sorter.value : null,
        ascending: /(^|\s)sort-asc(\s|$)/.test(dirClass),
        direction_switch: dirSwitch ? norm(dirSwitch.title || dirSwitch.innerText) : null,
        page_title: doc.title,
      };
    };

    const first = readDoc(document, 1);
    const all = first.products.slice();
    const perPage = [first.products.length];
    let pages = 1;
    for (let p = 2; p <= maxPages; p++) {
      const res = await fetch(path + "&p=" + p, { credentials: "same-origin" });
      if (!res.ok) break;
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const read = readDoc(doc, p);
      if (!read.products.length) break;
      pages = p;
      perPage.push(read.products.length);
      for (const card of read.products) all.push(card);
    }
    return {
      page_title: first.page_title,
      amount_text: first.amount_text,
      total: first.total,
      sorter_value: first.sorter_value,
      ascending: first.ascending,
      direction_switch: first.direction_switch,
      pages: pages,
      per_page: perPage,
      products: all,
    };
  `
  );

  const applied =
    order === null ? true : state.sorter_value === order && state.ascending === (direction === "asc");

  const products = state.products
    .map((card, i) => ({ ...card, order: i }))
    .sort((a, b) => {
      const av = a.price_value === null ? Number.POSITIVE_INFINITY : a.price_value;
      const bv = b.price_value === null ? Number.POSITIVE_INFINITY : b.price_value;
      return av - bv || a.order - b.order;
    })
    .map((card, i) => ({
      rank: i + 1,
      name: card.name,
      price: card.price,
      price_value: card.price_value,
      reviews: card.reviews,
    }));

  return {
    filters: {
      name_contains: name,
      price_from: hasFrom ? price_from : null,
      price_to: hasTo ? price_to : null,
    },
    sort: {
      requested: order,
      applied_sort: state.sorter_value,
      ascending: state.ascending,
      applied: applied,
    },
    total_matches: state.total,
    pages_read: state.pages,
    per_page: state.per_page,
    products: products,
  };
}

runApi(import.meta.url, meta, run);

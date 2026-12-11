import { browser, runApi } from "./skillweaver-api.mjs";

const SORT_FIELDS = ["relevance", "name", "price"];

export const meta = {
  name: "search_products_by_keyword",
  description:
    "Search the catalogue for a keyword and return the products on the first results page, optionally sorted. " +
    "Search and sort are combined into one page load: the site's search results path takes the query in the 'q' parameter, " +
    "and the sorter is driven from the same query string ('product_list_order' for the field, 'product_list_dir' for asc/desc), " +
    "which the results page then reflects in its own sorter control. " +
    "The search is a substring match on product names, and the sorted page opens with the title \"Search results for: '<keyword>'\". " +
    "Sorting defaults to the site's Relevance order when sort_by is left out; with a sort_by the default direction is ascending. " +
    "Unexpected but useful: the direction switch in the toolbar names the CURRENT direction in its class ('sort-asc' while the page " +
    "is ascending) and the OPPOSITE one in its title (\"Set Descending Direction\"), so a reader that trusts the title or the label " +
    "gets the direction backwards; this API reads the class. " +
    "Also: only products that have reviews carry a review block on their card (\"11 Reviews\", plus \"Rating: 55%\"); cards " +
    "without one are reported as reviews: 0. Prices are the displayed strings (\"$0.05\"), with the parsed number in price_value. " +
    "The result's sort.applied says whether the page really shows the requested order and direction, and page.amount_text is the " +
    "toolbar's own wording (\"Items 1-12 of 792\"), the total being the count across all pages, not the cards on this page. " +
    "Only the first page is read; pagination is not followed in either direction.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them, e.g. 'ginger' or 'green tea'.",
    },
    sort_by: {
      type: "string",
      optional: true,
      description: "Field to sort by: 'price', 'name' or 'relevance'. Omit for the site's default order.",
    },
    sort_direction: {
      type: "string",
      optional: true,
      description: "Sort direction, 'asc' (low to high, A to Z) or 'desc'; defaults to 'asc' when sort_by is given.",
    },
  },
  returns:
    "An object {keyword, page_title, sort: {requested, applied_sort, ascending, applied}, " +
    "page: {from, to, total, amount_text}, products: [{position, name, price, price_value, reviews}]}. " +
    "products holds the cards of the first results page in page order and is empty when the page shows no product cards; " +
    "reviews is a number (0 when the card has no review block).",
  usage_log: [
    "iter_0: task 'ginger' + price low to high was carried out by hand in the browser, with these selectors but before this script existed, so the script itself is still untested. It worked: one page load with product_list_order=price&product_list_dir=asc gave 12 cards, the toolbar read 'Items 1-12 of 792', the sorter control read 'price' and the direction switch carried class 'sort-asc' (title 'Set Descending Direction'). The keyword search alone (no sort parameters) opened the same page in Relevance order.",
    "iter_0: 11 of the 12 cards had no review block at all, so 0 reviews; only 'Ginger People, Pickled Sushi Ginger, 6.7 oz' showed 'Rating: 55%' and '11 Reviews'. A card's price sat in its final-price element as a displayed string such as '$0.05'.",
    "iter_0: reading the total from the page body text instead of the toolbar gave a wrong count, so use the toolbar's 'Items a-b of n' line, which is what this API returns in page.amount_text.",
  ],
};

export async function run({ keyword, sort_by, sort_direction }) {
  const query = String(keyword || "").trim();
  if (!query) throw new Error("keyword must not be empty");

  const order = sort_by === undefined ? null : sort_by;
  const direction = sort_direction === undefined ? "asc" : sort_direction;

  if (order !== null && !SORT_FIELDS.includes(order)) {
    throw new Error("sort_by must be one of " + SORT_FIELDS.join(", "));
  }
  if (direction !== "asc" && direction !== "desc") {
    throw new Error("sort_direction must be \"asc\" or \"desc\"");
  }

  let sortQuery = "";
  if (order !== null && order !== "relevance") {
    sortQuery = "&product_list_order=" + order + "&product_list_dir=" + direction;
  }

  browser.open("/catalogsearch/result/?q=" + encodeURIComponent(query) + sortQuery);
  browser.waitFor("document.querySelector('.product-item, .message.notice')");

  const state = browser.exec(String.raw`
    const norm = function (s) {
      return String(s || "").replace(/\s+/g, " ").trim();
    };
    const num = function (s) {
      const m = String(s || "").match(/\d[\d,]*\.?\d*/);
      return m ? Number(m[0].replace(/,/g, "")) : null;
    };
    const sorter = document.querySelector("select[data-role='sorter'], #sorter");
    const dirSwitch = document.querySelector("[data-role='direction-switcher']");
    const dirClass = dirSwitch ? String(dirSwitch.className || "") : "";
    const amountEl = document.querySelector(".toolbar-amount");
    const amountText = norm(amountEl ? amountEl.innerText : "");
    const amount = amountText.match(/Items\s+(\d+)\s*-\s*(\d+)\s+of\s+([\d,]+)/i);
    const products = Array.prototype.map.call(
      document.querySelectorAll(".product-item"),
      function (el, i) {
        const nameEl = el.querySelector(".product-item-link");
        const priceEl =
          el.querySelector(".price-box [data-price-type='finalPrice'] .price") ||
          el.querySelector(".price-box .price");
        const reviewsEl = el.querySelector(".reviews-actions");
        const reviewMatch = norm(reviewsEl ? reviewsEl.innerText : "").match(/([\d,]+)\s*review/i);
        const priceText = norm(priceEl ? priceEl.innerText : "");
        return {
          position: i + 1,
          name: nameEl ? norm(nameEl.innerText) : null,
          price: priceText || null,
          price_value: num(priceText),
          reviews: reviewMatch ? Number(reviewMatch[1].replace(/,/g, "")) : 0,
        };
      }
    );
    return {
      page_title: document.title,
      sort: {
        sorter_value: sorter ? sorter.value : null,
        ascending: /(^|\s)sort-asc(\s|$)/.test(dirClass),
        direction_switch_label: dirSwitch ? norm(dirSwitch.title || dirSwitch.innerText) : null,
      },
      page: {
        from: amount ? Number(amount[1]) : null,
        to: amount ? Number(amount[2]) : null,
        total: amount ? Number(amount[3].replace(/,/g, "")) : null,
        amount_text: amountText || null,
      },
      products: products,
    };
  `);

  const applied =
    order === null
      ? true
      : state.sort.sorter_value === order &&
        (order === "relevance" || state.sort.ascending === (direction === "asc"));

  return {
    keyword: query,
    page_title: state.page_title,
    sort: {
      requested: order,
      applied_sort: state.sort.sorter_value,
      ascending: state.sort.ascending,
      applied: applied,
    },
    page: state.page,
    products: state.products,
  };
}

runApi(import.meta.url, meta, run);

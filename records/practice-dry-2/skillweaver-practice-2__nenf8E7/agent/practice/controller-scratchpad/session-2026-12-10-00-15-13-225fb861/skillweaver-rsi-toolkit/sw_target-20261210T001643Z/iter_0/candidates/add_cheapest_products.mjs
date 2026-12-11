import { browser, runApi } from "./skillweaver-api.mjs";

// How many products a listing page is asked for; it only changes how many pages must be read.
const PER_PAGE = 36;
// A stop for the paging loop, so a store that never shortens a page cannot loop forever.
const PAGE_GUARD = 40;

export const meta = {
  name: "add_cheapest_products",
  description:
    "Add the cheapest few products matching a keyword to the shopping cart in one call. The store's " +
    "search is opened sorted by price ascending (product_list_order=price&product_list_dir=asc) with a " +
    "large page size, and further result pages are read in that same order until enough products are " +
    "collected; an optional price ceiling is applied to the products read. Because the store offers no " +
    "price facet, the ceiling is applied here rather than on the site, which is sound because the " +
    "listing is cheapest-first: every product kept is cheaper than every product dropped. Products that " +
    "tie on price are taken in the store's order, so which of two equally cheap products is added is the " +
    "store's choice, not the caller's. " +
    "Each product is added from its own product page, which supplies the store's product id and form " +
    "key; a configurable product is added with the first value of each of its required option groups " +
    "(colour, size and so on), since the store refuses an add that leaves them out with \"The product's " +
    "required option(s) weren't entered.\" Those defaults can decide the variant and its price. " +
    "The cart page is read once at the end and the call throws, naming the products it could not " +
    "confirm, when the cart does not list every product it added. A keyword with fewer matching " +
    "products than asked for is an error rather than a partial cart.",
  params: {
    keyword: {
      type: "string",
      description: "Words to search for, as a shopper would type them.",
    },
    count: {
      type: "number",
      optional: true,
      description: "How many of the cheapest matches to add; 1 when left out.",
    },
    max_price: {
      type: "number",
      optional: true,
      description: "Highest price a product may have to be added, inclusive, in the store's currency.",
    },
  },
  returns:
    "An object {keyword, count, max_price, added, cart_items, cart_subtotal}: added is an array of " +
    "{name, price} in the order they were added (price as a number read from the listing card), " +
    "cart_items the product names the cart page lists afterwards, and cart_subtotal the subtotal amount " +
    "the cart totals show (null when the page shows none).",
  usage_log: [
    "iter_0: done by hand before this API existed; 'stuffing' sorted by price ascending put $4.99, $4.99, $5.00, $5.47, $6.13 and $6.28 at the top of the results, the two $4.99 products were the two cheapest under $15, and after adding both the cart subtotal rose from $355.41 to $360.40; this API follows that procedure.",
  ],
};

export async function run({ keyword, count, max_price }) {
  const wanted = count === undefined ? 1 : count;
  if (!Number.isInteger(wanted) || wanted < 1) {
    throw new Error(`count must be a whole number of at least 1, got ${wanted}`);
  }

  browser.open(
    "/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
      "&product_list_order=price&product_list_dir=asc&product_list_limit=" + PER_PAGE,
  );
  browser.waitFor("document.querySelector('.product-item, .message.notice')");
  const cheap = browser.exec(`
    const limit = ${JSON.stringify(max_price === undefined ? null : max_price)};
    const wanted = ${JSON.stringify(wanted)};
    const keyword = ${JSON.stringify(keyword)};
    const perPage = ${PER_PAGE};
    const pageGuard = ${PAGE_GUARD};
    const normalize = (text) => String(text || "").replace(/\\s+/g, " ").trim();
    const parsePrice = (text) => {
      const found = String(text || "").replace(/,/g, "").match(/[0-9]+(?:[.][0-9]+)?/);
      return found ? parseFloat(found[0]) : NaN;
    };
    const picked = [];
    for (let page = 1; page <= pageGuard && picked.length < wanted; page += 1) {
      const path = "/catalogsearch/result/index/?q=" + encodeURIComponent(keyword) +
        "&product_list_order=price&product_list_dir=asc&product_list_limit=" + perPage + "&p=" + page;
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
        if (limit !== null && price > limit) continue;
        picked.push({ name: name, price: price, path: new URL(link.href, location.origin).pathname });
        if (picked.length === wanted) break;
      }
      if (cards.length < perPage) break;
    }
    return picked;
  `);

  if (!Array.isArray(cheap) || cheap.length === 0) {
    throw new Error(
      max_price === undefined
        ? `no products on the store's search results for "${keyword}"`
        : `no products for "${keyword}" at or below ${max_price}`,
    );
  }
  if (cheap.length < wanted) {
    throw new Error(
      `only ${cheap.length} product(s) for "${keyword}" match the price limit, but ${wanted} were asked for`,
    );
  }

  const added = [];
  for (const product of cheap) {
    browser.open(product.path);
    browser.waitFor("document.querySelector('#product_addtocart_form, .product-info-main .page-title')");
    const details = browser.exec(`
      const form =
        document.querySelector("#product_addtocart_form") ||
        document.querySelector("form[data-role='tocart-form']");
      const optionFields = new Map();
      for (const input of document.querySelectorAll(
        "#product-options-wrapper input[type='radio'][name^='options['], #product-options-wrapper textarea[name^='options[']")) {
        if (!optionFields.has(input.name)) optionFields.set(input.name, input.value);
      }
      for (const select of document.querySelectorAll("#product-options-wrapper select[name^='options[']")) {
        const choice = [...select.options].find((option) => option.value);
        if (choice && !optionFields.has(select.name)) optionFields.set(select.name, choice.value);
      }
      const productInput = form ? form.querySelector("input[name='product']") : null;
      const keyInput = document.querySelector("input[name='form_key']");
      return {
        product: productInput ? productInput.value : null,
        form_key: <redacted> ? keyInput.value : "",
        options: [...optionFields].map(([field, value]) => ({ field: field, value: value })),
      };
    `);
    if (typeof details !== "object" || details === null || !details.form_key || !details.product) {
      throw new Error(`the page for "${product.name}" shows no usable add-to-cart form`);
    }
    browser.exec(`
      const body = new URLSearchParams();
      body.set("product", ${JSON.stringify(String(details.product))});
      body.set("qty", "1");
      body.set("form_key", ${JSON.stringify(details.form_key)});
      for (const option of ${JSON.stringify(details.options)}) body.set(option.field, option.value);
      const response = await fetch("/checkout/cart/add/", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest" },
        body: body.toString(),
      });
      return { status: response.status, answer: String(await response.text() || "").slice(0, 200) };
    `);
    added.push({ name: product.name, price: product.price });
  }

  const cart = browser.exec(`
    const response = await fetch("/checkout/cart/", { credentials: "include" });
    const doc = new DOMParser().parseFromString(await response.text(), "text/html");
    const names = [...doc.querySelectorAll("#shopping-cart-table .product-item-name")]
      .map((cell) => String(cell.textContent).replace(/\\s+/g, " ").trim())
      .filter(Boolean);
    const amount = doc.querySelector("#cart-totals .subtotal .amount, .cart-totals .subtotal .amount");
    return {
      cart_items: names,
      cart_subtotal: amount ? String(amount.textContent).replace(/\\s+/g, " ").trim() : null,
    };
  `);

  const items = Array.isArray(cart?.cart_items) ? cart.cart_items : [];
  const missing = added.filter((product) =>
    !items.some((item) => item === product.name || item.includes(product.name) || product.name.includes(item)));
  if (missing.length > 0) {
    throw new Error(
      `the cart does not list ${missing.map((product) => `"${product.name}"`).join(", ")} after the add; the cart holds ${items.length} item(s)`,
    );
  }

  return {
    keyword: keyword,
    count: wanted,
    max_price: max_price === undefined ? null : max_price,
    added: added,
    cart_items: items,
    cart_subtotal: cart.cart_subtotal === undefined ? null : cart.cart_subtotal,
  };
}

runApi(import.meta.url, meta, run);

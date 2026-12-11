import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "add_product_to_cart",
  description:
    "Add one product to the shopping cart, named as the store shows it, and report the cart afterwards. " +
    "The product is found through the store's own search (the best-matching card on the first result " +
    "page wins; card names are truncated, so a name that starts with the words given counts), its " +
    "product page is opened, and that page's product id, form key and required options are posted to " +
    "the store's add-to-cart endpoint. " +
    "A configurable product needs its options: posted without them the store answers \"The product's " +
    "required option(s) weren't entered.\" and adds nothing, so this API sends the first value of every " +
    "required option group the page renders as options[<number>] radios or selects (colour, size and so " +
    "on). Those first values are the store's own defaults and can decide the variant and its price; a " +
    "caller that cares about the variant must choose it on the page instead. " +
    "The add is confirmed by reading /checkout/cart/; when the product's name is not among the cart's " +
    "lines the API throws with the store's message, since nothing sensible is left to try. A product " +
    "already in the cart gains another unit instead of a second line.",
  params: {
    product_name: {
      type: "string",
      description: "The product's name as the store lists it, or enough of its beginning to be recognised.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "How many to add; 1 when left out.",
    },
  },
  returns:
    "An object {product, chosen_options, cart_items, cart_subtotal}: product is the full name shown on " +
    "the product page, chosen_options the {field, value} pairs sent for its required options ([] for a " +
    "simple product), cart_items the names the cart page lists after the add, and cart_subtotal the " +
    "subtotal amount the cart totals show (null when the page shows none).",
  usage_log: [
    "iter_0: done by hand before this API existed; the configurable 'Summer Bikini Sets for Women Funky Digital Print Swimsuit...' first failed with \"The product's required option(s) weren't entered.\", then was posted with the first Color and Size option values and the cart page listed it at $4.99; this API follows that procedure.",
    "iter_0: done by hand before this API existed; the simple '20 g Skin Soothing Cream Body Soothing Cream- Anti-Stuffing Cream...' answered HTTP 200 to the add and appeared in the cart at $4.99.",
  ],
};

export async function run({ product_name, quantity }) {
  const qty = quantity === undefined ? 1 : quantity;
  if (!Number.isInteger(qty) || qty < 1) {
    throw new Error(`quantity must be a whole number of at least 1, got ${qty}`);
  }
  const wanted = product_name.replace(/\s+/g, " ").trim();

  const findProduct = (term) => {
    browser.open("/catalogsearch/result/?q=" + encodeURIComponent(term));
    browser.waitFor("document.querySelector('.product-item, .message.notice')");
    return browser.exec(`
      const wanted = ${JSON.stringify(wanted)}.toLowerCase();
      const wantedWords = wanted.split(" ").filter(Boolean);
      const normalize = (text) => String(text || "").replace(/\\s+/g, " ").trim();
      const cards = [...document.querySelectorAll(".product-item")].map((item) => {
        const link = item.querySelector("a.product-item-link");
        return link
          ? { name: normalize(link.textContent), path: new URL(link.href, location.origin).pathname }
          : null;
      }).filter(Boolean);
      let best = null;
      let bestScore = 0;
      for (const card of cards) {
        const name = card.name.toLowerCase();
        let score = 0;
        if (name === wanted) score = 4;
        else if (name.includes(wanted)) score = 3;
        else if (wanted.includes(name) && name.length >= 20) score = 3;
        else if (wantedWords.length > 0 && wantedWords.every((word) => name.includes(word))) score = 2;
        else if (wantedWords.length > 0 && name.includes(wantedWords.slice(0, 3).join(" "))) score = 1;
        if (score > bestScore) {
          best = card;
          bestScore = score;
        }
      }
      return best;
    `);
  };

  const usable = (card) =>
    card !== null && typeof card === "object" && typeof card.path === "string" && card.path !== "";

  let card = findProduct(wanted);
  if (!usable(card)) {
    // A long name is also the query; its leading words still find the product when the whole fails.
    const words = wanted.split(" ").slice(0, 5).join(" ");
    if (words !== wanted) card = findProduct(words);
    if (!usable(card)) {
      throw new Error(`no product on the store's search results matches "${product_name}"`);
    }
  }

  browser.open(card.path);
  browser.waitFor("document.querySelector('#product_addtocart_form, .product-info-main .page-title')");

  const details = browser.exec(`
    const form =
      document.querySelector("#product_addtocart_form") ||
      document.querySelector("form[data-role='tocart-form']");
    const title = document.querySelector(".product-info-main .page-title, h1.page-title");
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
      name: title ? String(title.textContent).replace(/\\s+/g, " ").trim() : ${JSON.stringify(wanted)},
      product: productInput ? productInput.value : null,
      form_key: <redacted> ? keyInput.value : "",
      options: [...optionFields].map(([field, value]) => ({ field: field, value: value })),
    };
  `);
  if (typeof details !== "object" || details === null || !details.form_key || !details.product) {
    throw new Error(`the page for "${product_name}" shows no usable add-to-cart form`);
  }

  const added = browser.exec(`
    const body = new URLSearchParams();
    body.set("product", ${JSON.stringify(String(details.product))});
    body.set("qty", ${JSON.stringify(String(qty))});
    body.set("form_key", ${JSON.stringify(details.form_key)});
    for (const option of ${JSON.stringify(details.options)}) body.set(option.field, option.value);
    const response = await fetch("/checkout/cart/add/", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Requested-With": "XMLHttpRequest" },
      body: body.toString(),
    });
    const text = await response.text();
    let message = String(text || "").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim().slice(0, 300);
    try {
      const parsed = JSON.parse(text);
      if (parsed && parsed.message) message = String(parsed.message);
    } catch (error) {
      // An empty array, a backUrl object or a redirect is the normal success answer.
    }
    const cart = await fetch("/checkout/cart/", { credentials: "include" });
    const doc = new DOMParser().parseFromString(await cart.text(), "text/html");
    const names = [...doc.querySelectorAll("#shopping-cart-table .product-item-name")]
      .map((cell) => String(cell.textContent).replace(/\\s+/g, " ").trim())
      .filter(Boolean);
    const amount = doc.querySelector("#cart-totals .subtotal .amount, .cart-totals .subtotal .amount");
    return {
      status: response.status,
      message: message,
      cart_items: names,
      cart_subtotal: amount
        ? String(amount.textContent).replace(/\\s+/g, " ").trim()
        : null,
    };
  `);

  const items = Array.isArray(added?.cart_items) ? added.cart_items : [];
  const name = String(details.name);
  const landed = items.some((item) => item === name || item.includes(name) || name.includes(item));
  if (!landed) {
    throw new Error(
      `the cart does not list "${name}" after the add (HTTP ${added?.status}); the store said: ${added?.message || "nothing"}`,
    );
  }

  return {
    product: name,
    chosen_options: details.options,
    cart_items: items,
    cart_subtotal: added.cart_subtotal === undefined ? null : added.cart_subtotal,
  };
}

runApi(import.meta.url, meta, run);

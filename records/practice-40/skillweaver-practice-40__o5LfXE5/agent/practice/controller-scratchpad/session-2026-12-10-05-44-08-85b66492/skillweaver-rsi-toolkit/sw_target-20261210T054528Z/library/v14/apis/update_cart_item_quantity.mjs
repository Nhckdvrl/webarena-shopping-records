import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "update_cart_item_quantity",
  description:
    "Set one shopping-cart line item to a new quantity through the cart page's own quantity field and the cart's Update " +
    "Shopping Cart button, then report that row's new line subtotal and the cart's recalculated subtotal, shipping and " +
    "order total. The line item is named by its title: an exact title match wins, otherwise the first row whose title " +
    "contains the given text is used, so a few distinctive words of a title are enough. The row's own quantity field (named " +
    "cart[<line number>][qty], the number being that line's own cart number) is written with a native value setter plus " +
    "input and change events, and the cart's 'Update Shopping Cart' button (button[name=\"update_cart_action\"], value " +
    "'update_qty') is pressed with a trusted click; the button submits the cart form and the answer is a freshly rendered " +
    "cart page, so the outcome is always read from the cart page after the click rather than from that response. " +
    "Unexpected but normal: pressing the button navigates, so a row count taken in the same script that clicked would see " +
    "the old page; the cart table's item rows are tr.item-info and each is followed by a second row holding only that line's " +
    "action links (Move to Wishlist, Edit, Remove item), so counting the table's rows overstates the item count; a row's unit " +
    "price does not change — its line subtotal becomes quantity times that unit price — and the cart totals are recalculated " +
    "from the rows; flat-rate shipping is not a constant: it read $15.00 on a $84.91 subtotal and $25.00 on a $221.91 one " +
    "while its label still read 'Shipping (Flat Rate - Fixed)', so shipping and the order total have to be read back, never " +
    "assumed. When the cart does not already hold the named product it is added at quantity 1 from its own product page " +
    "first, using that page's add-to-cart form and session form key, a product that requires a custom option taking that " +
    "group's first listed choice, and the cart is reopened to find the new row before the quantity is set there; that add " +
    "answers with the product page again plus a 'JavaScript seems to be disabled in your browser' notice instead of the " +
    "cart, and the row is added anyway. A title that matches nothing in the cart and nothing in the store's search fails " +
    "with the closest search results. A row already holding the requested quantity is left alone and no update is posted. " +
    "Passing a quantity below 1 is refused: removing a line is remove_cart_items' business.",
  params: {
    product_title: {
      type: "string",
      description:
        "Title of the cart line item as the cart page prints it; a few distinctive words of it are enough when they single one row out.",
    },
    quantity: {
      type: "number",
      description: "The quantity to set for that line item; a whole number of at least 1.",
    },
  },
  returns:
    "{product, added, previous, item, cart, totals} — `added` true when the cart did not hold the product and it was added " +
    "from its product page at quantity 1 before the quantity was set; `previous` the row's quantity and line subtotal " +
    "before the change, or null for a row that was just added. `item` is the changed row as the cart page shows it " +
    "afterwards, with `name`, `quantity` the quantity now on the row, `variant` its option values as 'Label / value' pairs " +
    "(empty when it has none), `price` the unit price and `subtotal` the line subtotal. `cart` lists every line item the " +
    "cart page shows after the update in cart order, and `totals` holds the currency strings of the Summary block — " +
    "`subtotal`, `shipping` and `order_total` — with an empty string for anything it does not show.",
  usage_log: [
    "iter_11: product_title 'Q Mixers Premium Ginger Ale: Real Ingredients & Less Sweet, 6.7 Fl Oz (24 Bottles)' with " +
      "quantity 3 in a cart that already held that row at quantity 1 beside two others: the row matched exactly, its " +
      "quantity field was cart[560][qty], the trusted click on button[name=\"update_cart_action\"] reloaded the cart, and the " +
      "new page showed the row at quantity 3 with unit price $68.50 and line subtotal $205.50 while the other two rows kept " +
      "quantity 1 and $8.49 and $7.92; the cart totals then read Subtotal $221.91, Shipping (Flat Rate - Fixed) $25.00 and " +
      "Order Total $246.91, i.e. 68.50 x 3 = 205.50, 8.49 + 7.92 + 205.50 = 221.91 and 221.91 + 25.00 = 246.91.",
    "iter_11: shipping moved from $15.00 to $25.00 with the larger subtotal while its label stayed 'Shipping (Flat Rate - " +
      "Fixed)', so the flat rate is a table keyed on the cart's value and the totals must be read back after an update.",
    "iter_11: a read of the cart's tbody rows returned one extra row per item holding only 'Move to Wishlist Edit Remove " +
      "item'; the item rows themselves are tr.item-info, which is what this API matches on.",
  ],
};

const UPDATE_BUTTON = 'button[name="update_cart_action"]';

// Page-side helpers shared by every script: normalisation, a cart reader, a totals reader and the row matcher.
function helpers() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const keyOf = function (value) {
  return norm(value).toLowerCase();
};
const readRows = function (root) {
  const rows = [];
  const trs = root.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    const nameEl = tr.querySelector(".product-item-name");
    const qtyEl = tr.querySelector('input.qty, input[name*="qty"]');
    const dds = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
    const parts = [];
    for (let j = 0; j < dds.length; j = j + 1) {
      const text = norm(dds[j].textContent);
      if (dds[j].tagName === "DT" || parts.length === 0) parts.push(text);
      else parts.push(parts.pop() + " / " + text);
    }
    let priceEl = tr.querySelector(".cart-price .price, .price");
    let subEl = tr.querySelector(".subtotal .price");
    if (!subEl) subEl = priceEl;
    rows.push({
      index: i,
      name: norm(nameEl ? nameEl.textContent : ""),
      quantity: qtyEl ? Number(qtyEl.value) : null,
      variant: parts.join(" / "),
      price: norm(priceEl ? priceEl.textContent : ""),
      subtotal: norm(subEl ? subEl.textContent : "")
    });
  }
  return rows;
};
const readTotals = function (root) {
  const totals = { subtotal: "", shipping: "", order_total: "" };
  const table = root.querySelector("#cart-totals");
  const trs = table ? table.querySelectorAll("tr") : root.querySelectorAll("table tr");
  for (let i = 0; i < trs.length; i = i + 1) {
    const labelEl = trs[i].querySelector("th, .mark, .label");
    let valueEl = trs[i].querySelector(".amount .price");
    if (!valueEl) valueEl = trs[i].querySelector("td .price");
    if (!valueEl) valueEl = trs[i].querySelector("td");
    if (!labelEl || !valueEl) continue;
    const label = norm(labelEl.textContent).toLowerCase();
    const value = norm(valueEl.textContent);
    if (!/[0-9]/.test(value)) continue;
    if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
    else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
    else if (label.indexOf("shipping") !== -1) totals.shipping = value;
  }
  return totals;
};
const matchRow = function (rows, wanted) {
  const want = keyOf(wanted);
  if (!want) return null;
  for (let i = 0; i < rows.length; i = i + 1) if (keyOf(rows[i].name) === want) return rows[i];
  for (let i = 0; i < rows.length; i = i + 1) {
    if (keyOf(rows[i].name).indexOf(want) !== -1) return rows[i];
  }
  for (let i = 0; i < rows.length; i = i + 1) {
    const name = keyOf(rows[i].name);
    if (name && want.indexOf(name) !== -1) return rows[i];
  }
  return null;
};
`;
}

// Read the cart, match the named row and write the requested quantity into that row's own field.
function prepareScript(title, quantity, force) {
  return (
    helpers() +
    `
const wanted = ${JSON.stringify(title)};
const target = ${JSON.stringify(quantity)};
const force = ${JSON.stringify(force)};
const trs = document.querySelectorAll("tr.item-info");
const rows = readRows(document);
const match = matchRow(rows, wanted);
const out = { found: match !== null, set: false, previous: null, qty_field: "", rows: rows, totals: readTotals(document) };
if (match !== null) {
  out.previous = { quantity: match.quantity, subtotal: match.subtotal };
  const input = trs[match.index].querySelector('input.qty, input[name*="qty"]');
  if (!input) throw new Error("the matched cart row has no quantity field");
  out.qty_field = input.name;
  if (force || match.quantity !== target) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(input, String(target));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    out.set = input.value === String(target);
  }
}
return JSON.stringify(out);
`
  );
}

// Read the cart page as it stands and report the named row with the whole cart and its totals.
function readScript(title) {
  return (
    helpers() +
    `
const wanted = ${JSON.stringify(title)};
const rows = readRows(document);
return JSON.stringify({ item: matchRow(rows, wanted), cart: rows, totals: readTotals(document) });
`
  );
}

// Resolve the product through the store search, add it at quantity 1 from its own product page form, and report the add.
function addScript(title) {
  return (
    helpers() +
    `
const wanted = ${JSON.stringify(title)};
const load = async function (path) {
  const response = await fetch(path, { credentials: "include" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const searchTitles = async function (query) {
  const page = await load("/catalogsearch/result/?q=" + encodeURIComponent(query));
  const seen = {};
  const found = [];
  const links = page.doc.querySelectorAll("li.product-item .product-item-link");
  for (let i = 0; i < links.length; i = i + 1) {
    const href = links[i].getAttribute("href");
    if (!href || seen[href]) continue;
    seen[href] = true;
    found.push({ name: norm(links[i].textContent), href: href });
  }
  return found;
};
const resolveTitle = async function (name) {
  const target = keyOf(name);
  const words = target.split(" ").filter(function (word) { return word.length > 0; });
  const queries = [name, words.slice(0, 5).join(" "), words.slice(0, 3).join(" ")];
  const seenHref = {};
  const candidates = [];
  const tried = {};
  let match = null;
  for (let q = 0; q < queries.length && !match; q = q + 1) {
    const query = norm(queries[q]);
    if (!query || tried[query]) continue;
    tried[query] = true;
    const found = await searchTitles(query);
    for (let i = 0; i < found.length; i = i + 1) {
      if (seenHref[found[i].href]) continue;
      seenHref[found[i].href] = true;
      candidates.push(found[i]);
    }
    for (let i = 0; i < candidates.length && !match; i = i + 1) {
      if (keyOf(candidates[i].name) === target) match = candidates[i];
    }
    for (let i = 0; i < candidates.length && !match; i = i + 1) {
      if (keyOf(candidates[i].name).indexOf(target) !== -1) match = candidates[i];
    }
  }
  const names = [];
  for (let i = 0; i < candidates.length && i < 5; i = i + 1) names.push(candidates[i].name);
  return { match: match, candidates: names };
};
const found = await resolveTitle(wanted);
if (!found.match) return JSON.stringify({ unresolved: true, candidates: found.candidates });
const url = new URL(found.match.href, location.origin);
const page = await load(url.pathname + url.search);
const form = page.doc.querySelector("form#product_addtocart_form");
if (!form) throw new Error("the product page has no add-to-cart form: " + url.pathname);
const body = new URLSearchParams();
const product = form.querySelector('input[name="product"]');
const item = form.querySelector('input[name="item"]');
const formKey = form.querySelector('input[name="form_key"]');
body.append("product", product ? product.value : "");
if (item) body.append("item", item.value);
body.append("form_key", formKey ? formKey.value : "");
body.append("qty", "1");
const fields = form.querySelectorAll('select[name^="options["], input[name^="options["]');
const groups = {};
const order = [];
for (let i = 0; i < fields.length; i = i + 1) {
  const field = fields[i];
  const name = field.getAttribute("name");
  if (!groups[name]) {
    groups[name] = [];
    order.push(name);
  }
  const value = field.tagName === "SELECT" ? field.value : field.value;
  groups[name].push({ value: value, checked: field.tagName === "SELECT" ? true : field.checked, tag: field.tagName });
}
const chosen = [];
for (let i = 0; i < order.length; i = i + 1) {
  const options = groups[order[i]];
  let pick = null;
  for (let j = 0; j < options.length; j = j + 1) {
    if (options[j].checked && options[j].value) { pick = options[j]; break; }
  }
  if (!pick) {
    for (let j = 0; j < options.length; j = j + 1) {
      if (options[j].value) { pick = options[j]; break; }
    }
  }
  if (pick) {
    body.append(order[i], pick.value);
    chosen.push(pick.value);
  }
}
const action = new URL(form.getAttribute("action"), location.origin);
const response = await fetch(action.pathname + action.search, {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: body.toString()
});
return JSON.stringify({ unresolved: false, matched: found.match.name, status: response.status, options: chosen });
`
  );
}

function parse(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

function strip(row) {
  if (row === null || row === undefined) return null;
  return {
    name: row.name,
    quantity: row.quantity,
    variant: row.variant,
    price: row.price,
    subtotal: row.subtotal,
  };
}

export async function run({ product_title, quantity }) {
  const title = String(product_title).trim();
  if (title.length === 0) throw new Error("product_title is empty");
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error(`quantity must be a whole number of at least 1, got ${JSON.stringify(quantity)}`);
  }

  browser.open("/checkout/cart");
  browser.waitFor("document.body.textContent.indexOf('Shopping Cart') !== -1", { timeoutMs: 15_000 });

  // Defined after the opening navigation, so the first browser call run() makes is browser.open.
  const waitForCart = () =>
    browser.waitFor("document.querySelectorAll('tr.item-info').length > 0", { timeoutMs: 15_000 });
  const readCart = () => parse(browser.exec(readScript(title)));

  let state = parse(browser.exec(prepareScript(title, quantity, false)));
  let added = false;
  let previous = state.found ? state.previous : null;

  if (!state.found) {
    const outcome = parse(browser.exec(addScript(title), { timeout: "120s" }));
    if (outcome.unresolved) {
      const detail =
        outcome.candidates.length > 0
          ? `closest search results: ${outcome.candidates.join(" | ")}`
          : "the store search returned nothing";
      throw new Error(`the cart does not hold "${title}" and no such product was found (${detail})`);
    }
    added = true;
    browser.open("/checkout/cart");
    waitForCart();
    state = parse(browser.exec(prepareScript(title, quantity, true)));
    if (!state.found) {
      const names = state.rows.map((row) => row.name).join(" | ");
      throw new Error(
        `"${outcome.matched}" was added from its product page but the cart page does not list it (rows: ${names || "none"})`,
      );
    }
  }

  if (state.set) {
    browser.click(UPDATE_BUTTON);
    waitForCart();
  }

  let after = readCart();
  if (after.item === null || after.item.quantity !== quantity) {
    // The update did not take: write the field once more and press the button again before giving up.
    const retry = parse(browser.exec(prepareScript(title, quantity, true)));
    if (!retry.found) {
      const names = retry.rows.map((row) => row.name).join(" | ");
      throw new Error(`the cart no longer lists "${title}" after the update (rows: ${names || "none"})`);
    }
    browser.click(UPDATE_BUTTON);
    waitForCart();
    after = readCart();
    if (after.item === null || after.item.quantity !== quantity) {
      const seen = after.item === null ? "no such row" : `quantity ${after.item.quantity}`;
      throw new Error(
        `the cart page still shows ${seen} instead of quantity ${quantity} for "${title}" after two updates`,
      );
    }
  }

  return {
    product: title,
    added: added,
    previous: previous,
    item: strip(after.item),
    cart: after.cart.map(strip),
    totals: after.totals,
  };
}

runApi(import.meta.url, meta, run);

import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "add_products_to_cart",
  description:
    "Add each named product to the shopping cart at a given quantity, all in one pass over the products, and return the " +
    "cart as it stands afterwards. Titles are resolved through the store search: an exact title match wins, otherwise the " +
    "first result whose title contains the whole name is used, so give titles as the search results print them; when a long " +
    "title finds nothing, it is retried with its first five and then its first three words. Each add " +
    "posts the product page's own add-to-cart form with its session form key, so a product the cart does not hold yet is " +
    "appended as a new row beside whatever is there. Unexpected but normal: a product the cart ALREADY holds is not " +
    "appended a second time — the add raises that existing row's quantity by the requested amount instead, so a batch add " +
    "of a product the cart already holds leaves one row with its quantity grown and no second row; compare the returned " +
    "cart against the quantity each product asks for instead of counting rows, and remove or set the row's quantity first " +
    "when exactly the requested units are wanted. Also unexpected but normal: the add answers with the product page again " +
    "plus a 'JavaScript seems to be disabled in your browser' notice instead of the cart, and the row is added anyway; judge " +
    "the outcome by the returned cart, not by that response. When a name matches nothing, nothing is added at all and the " +
    "call fails with the closest search results, so a half-filled batch cannot happen. A product with a required custom " +
    "option (for example a Size radio group whose choices are all unselected, such as '12 Ounce (Pack of 1)' and '12 Ounce " +
    "(Pack of 3)') gets its first listed choice unless `variant` names another; the choice labels are read from the product " +
    "page's option configuration. `variant` applies to every named product that has an option group, so a single batch " +
    "add carrying one option label puts that label on unrelated products too — a Kusmi tea added beside a Size-bearing " +
    "stuffing took the tea's own 'Bouquet of Flowers N°108' choice — and products with options of their own are best " +
    "added in their own call. Products without options post product, item, form key and quantity alone.",
  params: {
    product_names: {
      type: "string",
      description:
        "Titles to add, one per line (a semicolon separates them too), written as the search results and product pages print them.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each named product; a whole number of at least 1, default 1.",
    },
    variant: {
      type: "string",
      optional: true,
      description:
        "Label of a required custom option to use for every named product that has one, e.g. '12 Ounce (Pack of 1)'; default is that group's first listed choice. It reaches every product in the batch that carries an option group, so name a label only when the batch's products share that option.",
    },
  },
  returns:
    "{added: [{requested, matched, quantity, variant, status}], cart: [{name, quantity, variant, subtotal}]} — one `added` " +
    "entry per product in the order given: `matched` is the product page actually used, `variant` the chosen option label or " +
    "an empty string, `status` the HTTP status of the add. `cart` holds every line item the cart page shows afterwards in cart " +
    "order, where a row's `variant` is the page's own label-and-value pair such as 'Size / 12 Ounce (Pack of 1)'; a row's " +
    "`quantity` is what the cart holds now, not what was requested, so a product that was already there shows the grown " +
    "quantity rather than the batch's.",
  usage_log: [
    "iter_0: product_names 'Stove Top Turkey Stuffing Mix (12 oz Boxes, Pack of 2)' with variant '12 Ounce (Pack of 1)', " +
      "\"Tony Chachere's More Spice Creole Seasoning - 14 oz\" and 'Q Mixers Premium Ginger Ale: Real Ingredients & Less Sweet, " +
      "6.7 Fl Oz (24 Bottles)', quantity 1: all three matched exactly; each add answered 200 with the product page and the " +
      "JavaScript-disabled notice; the returned cart then listed exactly those three rows at quantity 1, while three unrelated " +
      "items the cart already held stayed in place.",
    "iter_0: the store renders a product's Size radio group with no choice preselected, so without `variant` such a product " +
      "takes the first listed choice; the caller who needs another one names it.",
    "iter_14: five titles at quantity 1 with variant '12 Ounce (Pack of 1)' answered ok:true with every `status` 200, but the " +
      "returned cart held Mini Elf, Stove Top and CocoWhip at quantity 2 and one extra Kusmi tea row: those three products " +
      "were already in the cart from earlier visits, so each add raised the existing row instead of appending, while the " +
      "user asked for one unit each. Re-adding is therefore not idempotent, and a caller that wants exactly its own units " +
      "should clear the row first (remove_cart_items) or set the quantity afterwards (update_cart_item_quantity).",
    "iter_14: the same batch's variant label landed on an unrelated product — the Kusmi tea, which has a 'Flavor Name' option " +
      "group of its own, reported `variant` 'Bouquet of Flowers Nu00b0108' in `added` and reached the cart as " +
      "'Flavor Name / Bouquet of Flowers N°108' — so one variant per batch is only safe when every named product shares " +
      "that one option, and option-bearing products are better added in a call of their own.",
    "iter_14: a follow-up batch of four titles at quantity 1 in an emptied cart added exactly those four rows at quantity 1 " +
      "($2.04, $8.00, $8.49, $15.62, the Stove Top carrying 'Size / 12 Ounce (Pack of 1)' and the Light Pink sprinkle mix " +
      "'Size / 2 Ounce (Pack of 1)'), confirming that a cart which does not hold the product gets a new row each.",
  ],
};

function pageScript(items) {
  return `
const wanted = ${JSON.stringify(items)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const keyOf = function (value) {
  return norm(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
};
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
  const triedQuery = {};
  let match = null;
  for (let q = 0; q < queries.length && !match; q = q + 1) {
    const query = norm(queries[q]);
    if (!query || triedQuery[query]) continue;
    triedQuery[query] = true;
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
const optionLabel = function (html, value) {
  const at = html.indexOf('"' + value + '":{"prices"');
  if (at < 0) return "";
  const nameAt = html.indexOf('"name":"', at);
  if (nameAt < 0 || nameAt - at > 400) return "";
  let i = nameAt + 8;
  let out = "";
  while (i < html.length) {
    const ch = html.charAt(i);
    if (ch === "\\\\") {
      out += html.charAt(i + 1);
      i = i + 2;
      continue;
    }
    if (ch === '"') break;
    out += ch;
    i = i + 1;
  }
  return norm(out);
};
const chooseOptions = function (form, html, variant) {
  const chosen = [];
  const wantKey = variant ? keyOf(variant) : "";
  const order = [];
  const groups = {};
  const fields = form.querySelectorAll('select[name^="options["], input[type=radio][name^="options["]');
  for (let i = 0; i < fields.length; i = i + 1) {
    const field = fields[i];
    const name = field.getAttribute("name");
    if (!groups[name]) {
      groups[name] = [];
      order.push(name);
    }
    if (field.tagName === "SELECT") {
      for (let j = 0; j < field.options.length; j = j + 1) {
        const option = field.options[j];
        if (!option.value) continue;
        groups[name].push({ value: option.value, label: norm(option.textContent), checked: option.selected });
      }
    } else {
      const label = optionLabel(html, field.value) || field.value;
      groups[name].push({ value: field.value, label: label, checked: field.checked });
    }
  }
  for (let i = 0; i < order.length; i = i + 1) {
    const options = groups[order[i]];
    let pick = null;
    if (wantKey) {
      for (let j = 0; j < options.length; j = j + 1) {
        if (keyOf(options[j].label) === wantKey || keyOf(options[j].value) === wantKey) {
          pick = options[j];
          break;
        }
      }
    }
    if (!pick) {
      for (let j = 0; j < options.length; j = j + 1) {
        if (options[j].checked) {
          pick = options[j];
          break;
        }
      }
    }
    if (!pick && options.length > 0) pick = options[0];
    if (pick) chosen.push({ name: order[i], value: pick.value, label: pick.label });
  }
  return chosen;
};
const readCartRows = function (doc) {
  const rows = [];
  const trs = doc.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    const nameEl = tr.querySelector(".product-item-name");
    const qtyEl = tr.querySelector("input.qty");
    const options = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
    const parts = [];
    for (let j = 0; j < options.length; j = j + 1) {
      const text = norm(options[j].textContent);
      if (options[j].tagName === "DT" || parts.length === 0) parts.push(text);
      else parts.push(parts.pop() + " / " + text);
    }
    let priceEl = tr.querySelector(".subtotal .price");
    if (!priceEl) priceEl = tr.querySelector(".price");
    rows.push({
      name: norm(nameEl ? nameEl.textContent : ""),
      quantity: qtyEl ? Number(qtyEl.value) : null,
      variant: parts.join(" / "),
      subtotal: norm(priceEl ? priceEl.textContent : "")
    });
  }
  return rows;
};
const addOne = async function (item, target) {
  const url = new URL(target.href, location.origin);
  const page = await load(url.pathname + url.search);
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) throw new Error("no add-to-cart form on " + url.pathname);
  const body = new URLSearchParams();
  const product = form.querySelector('input[name="product"]');
  const itemField = form.querySelector('input[name="item"]');
  const formKey = form.querySelector('input[name="form_key"]');
  body.append("product", product ? product.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKey ? formKey.value : "");
  body.append("qty", String(item.quantity));
  const options = chooseOptions(form, page.html, item.variant);
  const labels = [];
  for (let i = 0; i < options.length; i = i + 1) {
    body.append(options[i].name, options[i].value);
    labels.push(options[i].label || options[i].value);
  }
  const action = new URL(form.getAttribute("action"), location.origin);
  const response = await fetch(action.pathname + action.search, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const text = await response.text();
  return { status: response.status, variant: labels.join(" / "), length: text.length };
};
const resolved = [];
const unresolved = [];
for (let i = 0; i < wanted.length; i = i + 1) {
  const found = await resolveTitle(wanted[i].name);
  if (found.match) resolved.push({ item: wanted[i], target: found.match });
  else unresolved.push({ requested: wanted[i].name, candidates: found.candidates });
}
if (unresolved.length > 0) return JSON.stringify({ unresolved: unresolved });
const added = [];
for (let i = 0; i < resolved.length; i = i + 1) {
  const entry = resolved[i];
  const result = await addOne(entry.item, entry.target);
  added.push({
    requested: entry.item.name,
    matched: entry.target.name,
    quantity: entry.item.quantity,
    variant: result.variant,
    status: result.status
  });
}
const cartPage = await load("/checkout/cart");
return JSON.stringify({ added: added, cart: readCartRows(cartPage.doc) });
`;
}

export async function run({ product_names, quantity, variant }) {
  const names = String(product_names)
    .split(/[\n;]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (names.length === 0) throw new Error("product_names lists no product title");
  const units = quantity === undefined ? 1 : quantity;
  if (!Number.isInteger(units) || units < 1) {
    throw new Error(`quantity must be a whole number of at least 1, got ${JSON.stringify(quantity)}`);
  }
  const wantedVariant = variant === undefined ? "" : variant;
  const items = names.map((name) => ({ name: name, quantity: units, variant: wantedVariant }));
  browser.open("/");
  const raw = browser.exec(pageScript(items), { timeout: "120s" });
  const out = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (out.unresolved !== undefined) {
    const detail = out.unresolved.map((entry) =>
      entry.candidates.length > 0
        ? `${entry.requested} (closest search results: ${entry.candidates.join(" | ")})`
        : `${entry.requested} (the search returned nothing)`,
    );
    throw new Error(`nothing was added, no product matched: ${detail.join("; ")}`);
  }
  return { added: out.added, cart: out.cart };
}

runApi(import.meta.url, meta, run);

import { browser, runApi } from "./skillweaver-api.mjs";

// A department page is the same product list as a search result page: product_list_order=price on its own
// lists the most expensive product first, and product_list_dir=asc is what puts the cheapest first.
const PRICE_ORDER_QUERY = "product_list_order=price&product_list_dir=asc";

export const meta = {
  name: "add_cheapest_department_products_within_budget",
  description:
    "Fill a cart straight from one department's product listing: open the department in the cheapest-first order, walk " +
    "its tiles in that order — through the store's own next-page links when the page runs out — and add the first products " +
    "that pass three rules, one per product, until the wanted number has gone in. The rules, in the order they are applied " +
    "to each tile: a tile priced above `max_price` ENDS the walk, so products above the per-product ceiling are never added " +
    "however cheap the rest would be; a tile whose title the cart already holds is skipped and the walk continues, because " +
    "re-adding such a product would raise the existing row's quantity instead of adding one unit; and a product whose cost " +
    "would push the batch's running subtotal above `budget` is skipped and ends the walk too, since the listing ascends in " +
    "price and every later product costs at least as much. The department is named as the home page's department menu " +
    "prints it and is resolved to that menu's own link, preferring the shallowest match; a subdepartment is narrowed by " +
    "naming its parent too, as in 'Grocery & Gourmet Food > Snacks', and a name that matches nothing fails naming the menu's " +
    "top-level departments. Unexpected but normal: the header mini-cart renders every cart row as a full li.product-item " +
    "tile AHEAD of the listing's own grid, so a document-wide tile query would begin the walk in the cart's order and report " +
    "the session's own products as the department's cheapest — this walks only the tiles inside div.column.main " +
    "(ol.product-items), falling back to that container's tiles with the mini-cart's excluded. Each candidate's product page " +
    "is opened and its own price read before the add, so the per-product ceiling and the batch budget are compared against " +
    "the product page's figure and the running subtotal, and the reported price is that page's; the tile price only orders " +
    "and pre-checks the walk, and a page price that turns out to be above `max_price` skips that product with reason " +
    "'above_price_cap' and ends the walk. The running subtotal is the sum of the products this call added — quantity times " +
    "the product page's price — and is never read from the cart's subtotal, which also counts rows the cart held before this " +
    "call. A product with custom option groups (a Size radio group and a Color radio group, both unselected when the page " +
    "loads) gets the first listed choice of EVERY group, one value per options[...] field, the labels being read from the " +
    "page's option configuration. The add answers with the product page again plus a 'JavaScript seems to be disabled in " +
    "your browser' notice instead of the cart and adds the product anyway, so the outcome is judged by the cart page read " +
    "afterwards. That cart read is done on the live /checkout/cart page, not on a fetched copy: the cart's Summary block is " +
    "rendered by the page's own scripts, so a fetched cart document holds no Subtotal / Shipping / Order Total rows at all. " +
    "Flat-rate shipping is not a constant — it has read $15.00, $20.00, $25.00, $30.00 and $45.00 on different carts — so it " +
    "and the order total are read from that page and never computed.",
  params: {
    department: {
      type: "string",
      description:
        "Department name as the home page's department menu prints it, for example 'Grocery & Gourmet Food' or " +
        "'Electronics'; narrow a subdepartment by naming its parent too, separated by '>' or '/', as in " +
        "'Electronics > Headphones'.",
    },
    count: {
      type: "number",
      description:
        "How many different products to add; a whole number of at least 1. The walk stops as soon as this many have gone " +
        "in, whatever is left of the listing.",
    },
    max_price: {
      type: "number",
      description:
        "Highest price a product may have to be added, in the store's currency units, e.g. 12 for $12.00; a product priced " +
        "at or below it is a candidate, and the first tile priced above it ends the walk.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined cost of the products this call adds, in the store's currency units, e.g. 40 for $40.00; the " +
        "running subtotal is kept at or below it, and the first product that would cross it is skipped and ends the walk.",
    },
    quantity: {
      type: "number",
      optional: true,
      description: "Units of each product that goes in; a whole number of at least 1, default 1.",
    },
    max_pages: {
      type: "number",
      optional: true,
      description:
        "Most listing pages to walk before giving up, a whole number of at least 1, default 10; each page costs one page " +
        "load and the store shows twelve products a page, so raise it for a department whose cheap head is long.",
    },
  },
  returns:
    "{department, department_parents, department_path, sort, count, max_price, budget, quantity, total_matches, " +
    "amount_text, pages_read, tiles_read, added: [{rank, matched, price, price_value, cost, running_subtotal, variant, " +
    "status, address}], skipped: [{name, price, price_value, reason, address, cart_quantity, running_subtotal, " +
    "would_be_subtotal, over_budget_by}], added_count, added_subtotal, added_subtotal_text, stopped_because, stopped_at, " +
    "cart_before: [{name, quantity, variant, price, subtotal}], cart: [{name, quantity, variant, price, subtotal}], " +
    "totals: {subtotal, shipping, order_total}, verified} — `department` is the menu label resolved and `department_path` " +
    "the site-relative cheapest-first address opened, `total_matches` and `amount_text` the listing's whole product count " +
    "and the toolbar sentence it was read from, `pages_read` how many listing pages were walked and `tiles_read` how many " +
    "distinct tiles they held. `added` lists the products that went in, in the order they were added: `matched` is the " +
    "product page's own title, `price` the currency string that page prints and `price_value` the same as a number, `cost` " +
    "quantity times price and `running_subtotal` the subtotal of that product and the ones before it, the last one being " +
    "`added_subtotal`; `variant` holds the option labels chosen, ' / '-joined, and `status` the HTTP status of the add. " +
    "`skipped` lists each product the rules turned away, with `reason` one of 'already_in_cart' (and `cart_quantity`, the " +
    "units the cart already holds), 'already_added' (another tile of the same product earlier in this walk), 'over_budget' " +
    "(with `running_subtotal`, `would_be_subtotal` and `over_budget_by`) or 'above_price_cap' (the product page's price " +
    "exceeded `max_price` although its tile did not). `stopped_because` is 'count_reached', 'price_cap', 'batch_budget', " +
    "'end_of_listing', 'page_budget' or 'unreadable_price', and `stopped_at` names the tile that ended a walk on its price " +
    "({name, price, price_value}) or is null. `cart_before` is the cart as the walk found it, and `cart` every line item " +
    "the cart page shows afterwards in cart order, `variant` being the page's own 'Label / value' pair and `price` the " +
    "unit price; `totals` holds the Summary block's currency strings. `verified` is true when every added product is in " +
    "that cart at no fewer than `quantity` units.",
  usage_log: [
    "iter_20: department 'Grocery & Gourmet Food' with count 5, max_price 12, budget 40 in a session whose cart held four " +
      "products: the cheapest-first page ran $0.01, $0.05, $0.11, $0.12, $0.24, $0.72, $0.77, $0.85, $0.95 three times " +
      "and $0.98, so the walk took the first five tiles one unit each — Gibobby Womens Running Shoes $0.01, StarKist " +
      "AmazonFresh Tuna Creations Ginger Sesame 2.6 oz pouch $0.05, Womens Platform Sandals $0.11, Double-Sided Wooden " +
      "Comb $0.12 and Kool-Aid Unsweetened Tropical Punch Powdered Drink Mix $0.24 — with running $0.01, $0.06, $0.17, " +
      "$0.29 and $0.53, every product page printing the tile's own price, and count reached on page 1.",
    "iter_20: no tile was anywhere near the two ceilings, so neither skip rule met a candidate: pages 1 and 2 of that " +
      "listing ran $0.01 to $0.98 and then $0.98 to $1.05, and the four products the cart already held (Mini Elf kit " +
      "$2.04, Stove Top stuffing $8.49, CocoWhip $15.62, Elmwood Inn tea $19.36) were not among the cheap head at all — a " +
      "scan of pages 1 to 15 met only the Mini Elf kit, at $2.04 on page 9. So 'stopped_because' was 'count_reached' with " +
      "an empty `skipped`, which is the normal answer when the cart's earlier products are dear and the ceiling is high.",
    "iter_20: the department page held twelve tiles inside div.column.main ol.product-items while the document carried " +
      "nothing else in that container, but a session cart puts its own tiles into ol#mini-cart AHEAD of the grid, so the " +
      "grid, not the document, is what the walk reads; reading the document's tiles would have started this walk in the " +
      "cart's order and reported $19.36, $15.62, $8.49 and $2.04 products as the department's cheapest.",
    "iter_20: the two option-bearing products needed one value for EACH of two option groups — the shoes " +
      "'Color / Black' with 'Size / 7' and the sandals 'Color / A-1 Black' with 'Size / 6.5-7' — so a product is not " +
      "limited to one custom option and the first-listed choice of every options[...] group has to be posted.",
    "iter_20: the adds answered 200 with the product page and the JavaScript-disabled notice; the cart page then held the " +
      "four earlier rows and the five new ones, all at quantity 1, with Subtotal $46.04, Shipping (Flat Rate - Fixed) " +
      "$45.00 and Order Total $91.04 — none of the five raised an existing row, and the shipping figure is another value " +
      "of that table-keyed charge.",
    "iter_20: the cart's Summary block is rendered by the page's own scripts: reading /checkout/cart with a fetch returned " +
      "no totals rows at all, the #cart-totals block holding only the totals component's JSON configuration, so the totals " +
      "in the report were read from the live cart page after opening it.",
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
  return pathOf(address)
    .split("?")[0]
    .split("#")[0]
    .split("/")
    .filter(function (part) {
      return part !== "";
    })
    .map(function (part) {
      return part.replace(/\.html$/, "");
    });
}

function menuScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const menuLinks = document.querySelectorAll("nav a, .navigation a, .menu a");
const nodes = menuLinks.length > 0 ? menuLinks : document.querySelectorAll("a");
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

function walkScript(deptPath, count, maxCents, budgetCents, units, maxPages) {
  return `
const deptPath = ${JSON.stringify(deptPath)};
const wantedCount = ${JSON.stringify(count)};
const maxCents = ${JSON.stringify(maxCents)};
const budgetCents = ${JSON.stringify(budgetCents)};
const units = ${JSON.stringify(units)};
const maxPages = ${JSON.stringify(maxPages)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const keyOf = function (value) {
  return norm(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
};
const centsOf = function (text) {
  const found = /([0-9][0-9,]*)(?:\\.([0-9]{1,2}))?/.exec(String(text === null || text === undefined ? "" : text));
  if (!found) return null;
  const whole = Number(found[1].replace(/,/g, ""));
  const frac = found[2] === undefined ? 0 : Number((found[2] + "0").slice(0, 2));
  const value = whole * 100 + frac;
  return isNaN(value) ? null : value;
};
const money = function (value) {
  return "$" + (value / 100).toFixed(2);
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "include" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const readRows = function (doc) {
  const rows = [];
  const trs = doc.querySelectorAll("tr.item-info");
  for (let i = 0; i < trs.length; i = i + 1) {
    const tr = trs[i];
    const nameEl = tr.querySelector(".product-item-name");
    const qtyEl = tr.querySelector("input.qty");
    const parts = [];
    const dds = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
    for (let j = 0; j < dds.length; j = j + 1) {
      const text = norm(dds[j].textContent);
      if (dds[j].tagName === "DT" || parts.length === 0) parts.push(text);
      else parts.push(parts.pop() + " / " + text);
    }
    let priceEl = tr.querySelector(".cart-price .price, .price");
    let subEl = tr.querySelector(".subtotal .price");
    if (!subEl) subEl = priceEl;
    rows.push({
      name: norm(nameEl ? nameEl.textContent : ""),
      quantity: qtyEl ? Number(qtyEl.value) : null,
      variant: parts.join(" / "),
      price: norm(priceEl ? priceEl.textContent : ""),
      subtotal: norm(subEl ? subEl.textContent : "")
    });
  }
  return rows;
};
const gridTiles = function (doc) {
  const main = doc.querySelector("div.column.main") || doc.body;
  let nodes = main.querySelectorAll("ol.product-items li.product-item");
  if (nodes.length === 0) nodes = main.querySelectorAll("li.product-item");
  const tiles = [];
  const seen = {};
  for (let i = 0; i < nodes.length; i = i + 1) {
    const tile = nodes[i];
    let link = tile.querySelector("a.product-item-link");
    if (!link) link = tile.querySelector(".product-item-name a");
    if (!link) link = tile.querySelector("a");
    if (!link) continue;
    let address = "";
    try {
      address = new URL(link.getAttribute("href"), location.origin).toString();
    } catch (err) {
      address = "";
    }
    if (!address || seen[address]) continue;
    seen[address] = true;
    const priceEl = tile.querySelector(".price");
    const price = norm(priceEl ? priceEl.textContent : "");
    tiles.push({ name: norm(link.textContent), price: price, cents: centsOf(price), address: address });
  }
  return tiles;
};
const nextPathOf = function (doc) {
  const nextEl = doc.querySelector(".pages a.action.next");
  if (!nextEl) return "";
  const url = new URL(nextEl.getAttribute("href"), location.origin);
  return url.pathname + url.search;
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
const firstOptions = function (form, html) {
  const chosen = [];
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
        groups[name].push({ value: option.value, label: norm(option.textContent) });
      }
    } else {
      groups[name].push({ value: field.value, label: optionLabel(html, field.value) || field.value });
    }
  }
  for (let i = 0; i < order.length; i = i + 1) {
    const options = groups[order[i]];
    if (options.length > 0) chosen.push({ name: order[i], value: options[0].value, label: options[0].label });
  }
  return chosen;
};
const openProduct = async function (address) {
  const url = new URL(address, location.origin);
  const page = await load(url.pathname + url.search);
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) throw new Error("no add-to-cart form on " + url.pathname);
  const main = page.doc.querySelector(".product-info-main") || page.doc;
  let priceEl = main.querySelector(".price-wrapper .price");
  if (!priceEl) priceEl = main.querySelector(".price");
  const price = norm(priceEl ? priceEl.textContent : "");
  const titleEl = page.doc.querySelector(".page-title span") || page.doc.querySelector("h1");
  return {
    html: page.html,
    form: form,
    name: norm(titleEl ? titleEl.textContent : ""),
    price: price,
    price_value: centsOf(price)
  };
};
const postAdd = async function (info) {
  const body = new URLSearchParams();
  const product = info.form.querySelector('input[name="product"]');
  const itemField = info.form.querySelector('input[name="item"]');
  const formKey = info.form.querySelector('input[name="form_key"]');
  body.append("product", product ? product.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKey ? formKey.value : "");
  body.append("qty", String(units));
  const options = firstOptions(info.form, info.html);
  const labels = [];
  for (let i = 0; i < options.length; i = i + 1) {
    body.append(options[i].name, options[i].value);
    labels.push(options[i].label || options[i].value);
  }
  const action = new URL(info.form.getAttribute("action"), location.origin);
  const response = await fetch(action.pathname + action.search, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  await response.text();
  return { status: response.status, variant: labels.join(" / ") };
};
const amountEl = document.querySelector(".toolbar-amount") || document.querySelector(".toolbar");
const amountText = norm(amountEl ? amountEl.textContent : "");
const rangeMatch = /(\\d[\\d,]*)\\s*[-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
const totalMatches = rangeMatch ? Number(rangeMatch[3].replace(/,/g, "")) : null;
const cartBefore = readRows((await load("/checkout/cart")).doc);
const held = {};
for (let i = 0; i < cartBefore.length; i = i + 1) {
  held[keyOf(cartBefore[i].name)] = cartBefore[i];
}
const added = [];
const skipped = [];
const addedKeys = {};
let running = 0;
let pagesRead = 0;
let tilesRead = 0;
let stopped = "";
let stoppedAt = null;
let pageDoc = document;
let pagePath = deptPath;
const tilesSeen = {};
while (stopped === "") {
  if (pagesRead >= maxPages) {
    stopped = "page_budget";
    break;
  }
  if (pagePath !== deptPath) {
    const page = await load(pagePath);
    if (page.status >= 400) throw new Error("listing page " + pagePath + " answered " + page.status);
    pageDoc = page.doc;
  }
  pagesRead = pagesRead + 1;
  const tiles = gridTiles(pageDoc);
  if (tiles.length === 0) {
    stopped = "end_of_listing";
    break;
  }
  for (let i = 0; i < tiles.length; i = i + 1) {
    const tile = tiles[i];
    if (tilesSeen[tile.address]) continue;
    tilesSeen[tile.address] = true;
    if (added.length >= wantedCount) {
      stopped = "count_reached";
      break;
    }
    tilesRead = tilesRead + 1;
    if (tile.cents === null) {
      stopped = "unreadable_price";
      stoppedAt = { name: tile.name, price: tile.price, price_value: null };
      break;
    }
    if (tile.cents > maxCents) {
      stopped = "price_cap";
      stoppedAt = { name: tile.name, price: tile.price, price_value: tile.cents / 100 };
      break;
    }
    const heldRow = held[keyOf(tile.name)];
    if (heldRow) {
      skipped.push({
        name: tile.name,
        price: tile.price,
        price_value: tile.cents / 100,
        reason: "already_in_cart",
        address: tile.address,
        cart_quantity: heldRow.quantity,
        running_subtotal: running / 100,
        would_be_subtotal: null,
        over_budget_by: null
      });
      continue;
    }
    if (addedKeys[keyOf(tile.name)]) {
      skipped.push({
        name: tile.name,
        price: tile.price,
        price_value: tile.cents / 100,
        reason: "already_added",
        address: tile.address,
        cart_quantity: null,
        running_subtotal: running / 100,
        would_be_subtotal: null,
        over_budget_by: null
      });
      continue;
    }
    const tileCost = tile.cents * units;
    if (running + tileCost > budgetCents) {
      skipped.push({
        name: tile.name,
        price: tile.price,
        price_value: tile.cents / 100,
        reason: "over_budget",
        address: tile.address,
        cart_quantity: null,
        running_subtotal: running / 100,
        would_be_subtotal: (running + tileCost) / 100,
        over_budget_by: (running + tileCost - budgetCents) / 100
      });
      stopped = "batch_budget";
      break;
    }
    const info = await openProduct(tile.address);
    const priceCents = info.price_value === null ? tile.cents : info.price_value;
    const cost = priceCents * units;
    if (priceCents > maxCents) {
      skipped.push({
        name: info.name || tile.name,
        price: info.price === "" ? tile.price : info.price,
        price_value: priceCents / 100,
        reason: "above_price_cap",
        address: tile.address,
        cart_quantity: null,
        running_subtotal: running / 100,
        would_be_subtotal: null,
        over_budget_by: null
      });
      stopped = "price_cap";
      stoppedAt = {
        name: info.name || tile.name,
        price: info.price === "" ? tile.price : info.price,
        price_value: priceCents / 100
      };
      break;
    }
    if (running + cost > budgetCents) {
      skipped.push({
        name: info.name || tile.name,
        price: info.price === "" ? tile.price : info.price,
        price_value: priceCents / 100,
        reason: "over_budget",
        address: tile.address,
        cart_quantity: null,
        running_subtotal: running / 100,
        would_be_subtotal: (running + cost) / 100,
        over_budget_by: (running + cost - budgetCents) / 100
      });
      stopped = "batch_budget";
      break;
    }
    const posted = await postAdd(info);
    running = running + cost;
    addedKeys[keyOf(info.name || tile.name)] = true;
    added.push({
      rank: added.length + 1,
      matched: info.name || tile.name,
      price: info.price === "" ? tile.price : info.price,
      price_value: priceCents / 100,
      cost: cost / 100,
      running_subtotal: running / 100,
      variant: posted.variant,
      status: posted.status,
      address: tile.address
    });
  }
  if (stopped !== "") break;
  if (added.length >= wantedCount) {
    stopped = "count_reached";
    break;
  }
  const nextPath = nextPathOf(pageDoc);
  if (!nextPath) {
    stopped = "end_of_listing";
    break;
  }
  pagePath = nextPath;
}
return JSON.stringify({
  total_matches: totalMatches,
  amount_text: amountText,
  pages_read: pagesRead,
  tiles_read: tilesRead,
  added: added,
  skipped: skipped,
  added_subtotal: running / 100,
  added_subtotal_text: money(running),
  stopped_because: stopped,
  stopped_at: stoppedAt,
  cart_before: cartBefore
});
`;
}

function cartScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const items = [];
const trs = document.querySelectorAll("tr.item-info");
for (let i = 0; i < trs.length; i = i + 1) {
  const tr = trs[i];
  const nameEl = tr.querySelector(".product-item-name");
  const qtyEl = tr.querySelector("input.qty");
  const parts = [];
  const dds = tr.querySelectorAll("dl.item-options dt, dl.item-options dd");
  for (let j = 0; j < dds.length; j = j + 1) {
    const text = norm(dds[j].textContent);
    if (dds[j].tagName === "DT" || parts.length === 0) parts.push(text);
    else parts.push(parts.pop() + " / " + text);
  }
  let priceEl = tr.querySelector(".cart-price .price, .price");
  let subEl = tr.querySelector(".subtotal .price");
  if (!subEl) subEl = priceEl;
  items.push({
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(priceEl ? priceEl.textContent : ""),
    subtotal: norm(subEl ? subEl.textContent : "")
  });
}
const totals = { subtotal: "", shipping: "", order_total: "" };
const block = document.querySelector("#cart-totals");
const rows = block ? block.querySelectorAll("tr") : document.querySelectorAll("tr");
for (let i = 0; i < rows.length; i = i + 1) {
  const labelEl = rows[i].querySelector("th, .mark");
  let amountEl = rows[i].querySelector(".amount .price");
  if (!amountEl) amountEl = rows[i].querySelector(".price");
  if (!labelEl || !amountEl) continue;
  const label = norm(labelEl.textContent).toLowerCase();
  const value = norm(amountEl.textContent);
  if (!/[0-9]/.test(value)) continue;
  if (label.indexOf("order total") !== -1 || label.indexOf("grand total") !== -1) totals.order_total = value;
  else if (label.indexOf("subtotal") !== -1) totals.subtotal = value;
  else if (label.indexOf("shipping") !== -1) totals.shipping = value;
}
return JSON.stringify({ items: items, totals: totals });
`;
}

export async function run({ department, count, max_price, budget, quantity, max_pages }) {
  const parts = String(department === undefined ? "" : department)
    .split(/\s*[>\/]\s*/)
    .map(norm)
    .filter(function (part) {
      return part !== "";
    });
  if (parts.length === 0) throw new Error("department is required; name it as the department menu prints it.");
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`count must be a whole number of at least 1, got ${JSON.stringify(count)}`);
  }
  if (!(max_price > 0)) {
    throw new Error(`max_price must be a positive number of currency units, got ${JSON.stringify(max_price)}`);
  }
  if (!(budget > 0)) {
    throw new Error(`budget must be a positive number of currency units, got ${JSON.stringify(budget)}`);
  }
  const units = quantity === undefined ? 1 : quantity;
  if (!Number.isInteger(units) || units < 1) {
    throw new Error(`quantity must be a whole number of at least 1, got ${JSON.stringify(quantity)}`);
  }
  const pages = max_pages === undefined ? 10 : max_pages;
  if (!Number.isInteger(pages) || pages < 1) {
    throw new Error(`max_pages must be a whole number of at least 1, got ${JSON.stringify(max_pages)}`);
  }

  const leaf = parts[parts.length - 1];
  const parents = parts.slice(0, -1).map(slug);

  browser.open("/");
  browser.waitFor("document.querySelector('a[href*=\".html\"]') || document.body.textContent.length > 0", {
    timeoutMs: 15_000,
  });
  const rawMenu = browser.exec(menuScript());
  const menu = typeof rawMenu === "string" ? JSON.parse(rawMenu) : rawMenu;
  const links = menu.items || [];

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
      'No department named "' + leaf + '" in the store\'s department menu; the top-level departments are: ' +
        top.slice(0, 20).join(", ") + ".",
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
      throw new Error('No subdepartment named "' + leaf + '" under "' + parts.slice(0, -1).join(" > ") + '".');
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
      'Several departments are named "' + leaf + '": ' + paths.join(", ") +
        '. Name the parent too, as in "' + examples.join('" or "') + '".',
    );
  }

  const target = pathOf(matches[0].href);
  const cut = target.indexOf("?");
  const basePath = (cut === -1 ? target : target.slice(0, cut)).split("#")[0];
  const baseQuery = cut === -1 ? "" : target.slice(cut + 1);
  const pieces = [baseQuery, PRICE_ORDER_QUERY].filter(function (piece) {
    return piece !== "";
  });
  const path = basePath + "?" + pieces.join("&");

  browser.open(path);
  browser.waitFor(
    "document.querySelector('div.column.main li.product-item') || /can't find products|no products/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );
  const rawWalk = browser.exec(
    walkScript(path, count, Math.round(max_price * 100), Math.round(budget * 100), units, pages),
    { timeout: "180s" },
  );
  const walk = typeof rawWalk === "string" ? JSON.parse(rawWalk) : rawWalk;

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 15_000 },
  );
  const rawCart = browser.exec(cartScript());
  const cart = typeof rawCart === "string" ? JSON.parse(rawCart) : rawCart;
  const items = cart.items || [];

  const keyOf = function (value) {
    return norm(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  };
  const cartKeys = {};
  for (const row of items) cartKeys[keyOf(row.name)] = row;
  const verified = walk.added.every(function (entry) {
    const row = cartKeys[keyOf(entry.matched)];
    return row !== undefined && (row.quantity === null || row.quantity >= units);
  });

  return {
    department: matches[0].text,
    department_parents: parts.slice(0, -1),
    department_path: path,
    sort: "price_low",
    count: count,
    max_price: max_price,
    budget: budget,
    quantity: units,
    total_matches: walk.total_matches,
    amount_text: walk.amount_text,
    pages_read: walk.pages_read,
    tiles_read: walk.tiles_read,
    added: walk.added,
    skipped: walk.skipped,
    added_count: walk.added.length,
    added_subtotal: walk.added_subtotal,
    added_subtotal_text: walk.added_subtotal_text,
    stopped_because: walk.stopped_because,
    stopped_at: walk.stopped_at,
    cart_before: walk.cart_before,
    cart: items,
    totals: cart.totals,
    verified: verified,
  };
}

runApi(import.meta.url, meta, run);

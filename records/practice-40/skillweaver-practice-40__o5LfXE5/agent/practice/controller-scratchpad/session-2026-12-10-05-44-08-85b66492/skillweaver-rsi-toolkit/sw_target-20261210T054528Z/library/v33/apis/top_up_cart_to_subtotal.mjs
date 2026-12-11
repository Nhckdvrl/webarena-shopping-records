import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "top_up_cart_to_subtotal",
  description:
    "Raise the shopping cart's Subtotal into a wanted window by adding one unit of each of the store's cheapest products " +
    "that close the gap, and report what was added together with the cart's own Subtotal, Shipping and Order Total " +
    "afterwards. The procedure is: open the live cart page and read its line items and its Summary figures for the Subtotal " +
    "the cart holds now; take the gap to `min_subtotal` and the room left under `max_subtotal`; work out the cheapest price " +
    "a product must have for `max_items` of them to be able to close the gap at all (the gap divided by `max_items`, rounded " +
    "up to a cent); read the store's whole catalog in price order between that floor and `max_item_price` from the Advanced " +
    "Search result address with an empty name criterion and both price bounds; and walk those tiles from the cheapest up, " +
    "opening each candidate's own product page for its title and price, until the products planned close the gap. Nothing is " +
    "posted until the batch is decided in full, so a batch that cannot close the gap inside the window adds nothing at all " +
    "rather than a partial top-up. Each planned product is then posted through its own product page's add-to-cart form at one " +
    "unit, with that form's session key and the first listed choice of every option group, and the live cart page is opened " +
    "again for its rows and its Summary figures. Unexpected but normal: the floor is what makes a gap closable at all — with " +
    "`max_items` products each costing at least the gap over `max_items`, `max_items` of them are guaranteed to reach it — and " +
    "the walk stops the moment the running total reaches the gap, so fewer products than `max_items` may close it when the " +
    "store's prices jump (a $20.00 item closes a $15.00 gap on its own). The store's price order ranges over the whole " +
    "catalog, not over the departments the cart suggests, so the cheapest products in a band are usually unrelated goods (the " +
    "batch observed here was a tube of cosmetic bottles, a men's sandal and a security siren). The tile price only orders the " +
    "walk: each product page's own price is read before it is planned, that figure is what a unit costs, and an ascending list " +
    "means a tile above `max_item_price` ends the walk. A product the cart already holds is skipped and reported rather than " +
    "planned, because re-adding it raises that row's quantity instead of adding a unit. Both price bounds MUST be sent, because " +
    "an Advanced Search address carrying only `price[to]` renders an empty main column and reports no products at all. A cart " +
    "Subtotal includes rows left by earlier visits, so the gap is measured against the cart's own Subtotal and the reported " +
    "totals belong to the whole cart, never to the batch. The adds answer with the product page plus a 'JavaScript seems to be " +
    "disabled in your browser' notice and the row appears anyway, and the first listed option choice decides the variant, so a " +
    "product titled 50ML can reach the cart as 'Size / 100ml'. Shipping is keyed on the cart's value rather than fixed, so it " +
    "and the Order Total are read back from the cart page after the adds and never computed from the batch.",
  params: {
    min_subtotal: {
      type: "number",
      description:
        "Least cart Subtotal wanted after the adds, in the store's currency units, e.g. 45 for $45.00; the batch is sized " +
        "to close the gap between the cart's current Subtotal and this figure.",
    },
    max_subtotal: {
      type: "number",
      description:
        "Most cart Subtotal allowed after the adds, in the store's currency units, e.g. 55 for $55.00; a product whose cost " +
        "would push the Subtotal past it is not planned, and a batch that cannot close the gap without crossing it adds nothing.",
    },
    max_items: {
      type: "number",
      description:
        "Most products to add, one unit each; a whole number of at least 1. It also sets the price floor, because the gap " +
        "divided by this number is the least a batch of this many products can average.",
    },
    max_item_price: {
      type: "number",
      description:
        "Highest own product-page price a single product may have, in the store's currency units, e.g. 15 for $15.00; a " +
        "product priced exactly at it qualifies, and the walk ends at the first tile above it, the list being in price order.",
    },
  },
  returns:
    "{min_subtotal, max_subtotal, max_items, max_item_price, subtotal_before, subtotal_before_value, gap_to_min, " +
    "headroom, price_floor, cart_before: [{name, quantity, variant, price, subtotal}], listing: {address, amount_text, " +
    "total_matches, pages_read, tiles_read}, considered: [{name, price, price_value, address}], planned: [{rank, name, " +
    "tile_price, price, price_value, cost, running_subtotal, address, page_path}], skipped: [{name, price, price_value, " +
    "reason, " +
    "cart_quantity, running_subtotal, would_be_added, would_be_subtotal, over_max_subtotal_by, address}], planned_subtotal, " +
    "plan_ok, added: [{rank, name, price, price_value, cost, running_subtotal, status, variant, address}], added_count, " +
    "added_subtotal, expected_subtotal, cart: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, " +
    "order_total}, subtotal_after_value, within_window, stopped_because, stopped_at, note} — `subtotal_before_value` is the " +
    "cart's Subtotal as a number (0 for an empty cart, whose page shows no Summary block at all), `gap_to_min` how much had " +
    "to be added, `headroom` how much could be added without crossing `max_subtotal` and `price_floor` the least price a " +
    "planned product could have. `listing` names the price-ordered Advanced Search address read, its toolbar sentence and " +
    "whole match count, and how many of its pages and tiles were walked. `considered` holds every tile examined in price " +
    "order, `planned` the products the batch decided on with the tile's own `tile_price` beside the product page's `price`, " +
    "`price_value` the latter as a number, `cost` one unit, and `running_subtotal` the batch's own running total (never the " +
    "cart's); `planned_subtotal` is its last value and `plan_ok` whether it reached the gap. `skipped` lists each candidate " +
    "turned away with `reason` one of 'unreadable_price', 'already_in_cart' (with `cart_quantity`, the units the cart holds), " +
    "'above_item_price_cap' or 'over_max_subtotal' (with the subtotal the batch would have reached and the amount over the " +
    "window). `added` holds the products actually posted, in the order they went in, with the HTTP `status` of the add and " +
    "`variant` the option label the cart row shows afterwards (empty for a product without options); `added_count` and " +
    "`added_subtotal` summarise it and `expected_subtotal` is the cart Subtotal those adds should make. `cart` and `totals` " +
    "are the live cart page after the adds, `subtotal_after_value` its Subtotal as a number and `within_window` true only when " +
    "that number is between `min_subtotal` and `max_subtotal`. `stopped_because` is 'already_within_window', 'gap_closed', " +
    "'price_ceiling', 'max_items_reached', 'end_of_listing', 'listing_empty', 'listing_failed', 'max_subtotal' (the batch's " +
    "next product would have crossed the window, and every later product costs at least as much), 'subtotal_unreadable', " +
    "'already_above_max_subtotal' or " +
    "'max_item_price_below_floor' (the per-product ceiling is under the floor, so no batch of `max_items` products can close " +
    "the gap); `stopped_at` the tile that ended a walk on its price, and `note` one sentence saying what happened.",
  usage_log: [
    "iter_32: a cart holding six one-unit rows (Kool-Aid drink mix $0.24, comforter set $1.01, Hirsh file cabinet $4.74, " +
      "Honest Tea $1.32, acne patches $1.39, Monbof 'High Tea' sandal $1.59) read Subtotal $10.29, Shipping (Flat Rate - " +
      "Fixed) $30.00 and Order Total $40.29, so with min_subtotal 45, max_subtotal 55, max_items 3 and max_item_price 15 " +
      "the gap was $34.71, the headroom $44.71 and the floor $11.57.",
    "iter_32: this batch was carried out by hand before the API existed: the Advanced Search address " +
      "'/catalogsearch/advanced/result/?name=&price[from]=11.57&price[to]=15.00&price[currency]=USD&product_list_order=price&product_list_dir=asc' " +
      "answered 200 with 'Items 1-12 of 10198' and its grid ran $11.57, $11.57, then a run at $11.58 — the empty `name` " +
      "criterion is accepted and returns the whole catalog inside the bracket, which is what makes a price band readable.",
    "iter_32: the walk planned three products and stopped there because the third closed the gap: 12 PCS 50ML Empty " +
      "Refillable Plastic Soft Tubes $11.57, Quiksilver Men's Molokai Print Sandal $11.57 and DC9 to 12V Wired Strobe Siren " +
      "$11.58 — $34.72 against the $34.71 gap, running $11.57, $23.14, $34.72, every page price reproducing its tile's.",
    "iter_32: the three adds posted each product page's own form with the first listed choice of every group (one option " +
      "group on the tubes, two on the sandal, one on the siren) and answered 200 with the product page and the " +
      "JavaScript-disabled notice; the cart page then held nine rows at one unit each, the new ones reading 'Size / 100ml', " +
      "'Color / Black/Blue/Black Aqyl101204 / Size / 10' and 'Size / 103 Siren' — the title's 50ML is not the variant that " +
      "went in.",
    "iter_32: the cart afterwards read Subtotal $45.01, Shipping (Flat Rate - Fixed) $45.00 and Order Total $90.01, so both " +
      "figures were read back from the page rather than computed and the shipping charge is keyed on the cart's value " +
      "($45.00 on $45.01, against $30.00 on the same cart at $10.29).",
  ],
};

function planScript(config) {
  return `
const config = ${JSON.stringify(config)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const moneyOf = function (text) {
  const match = /\\d[\\d,]*(?:\\.\\d+)?/.exec(String(text === null || text === undefined ? "" : text).replace(/,/g, ""));
  return match ? Number(match[0].replace(/,/g, "")) : null;
};
const keyOf = function (value) {
  return norm(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
};
const toCents = function (value) {
  return Math.round(value * 100) / 100;
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "same-origin" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const pathOf = function (address) {
  const url = new URL(address, location.origin);
  return url.pathname + url.search;
};
const readRows = function (root) {
  const rows = [];
  const trs = root.querySelectorAll("tr.item-info");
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
const readTotals = function (root) {
  const totals = { subtotal: "", shipping: "", order_total: "" };
  const rows = root.querySelectorAll("tr");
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
  return totals;
};
const tilesOf = function (doc) {
  const out = [];
  const grid = doc.querySelector("div.column.main ol.product-items");
  if (!grid) return out;
  const lis = grid.querySelectorAll("li.product-item");
  for (let i = 0; i < lis.length; i = i + 1) {
    const tile = lis[i];
    let link = tile.querySelector("a.product-item-link");
    if (!link) link = tile.querySelector(".product-item-name a");
    if (!link) link = tile.querySelector("a");
    if (!link) continue;
    const name = norm(link.textContent);
    const address = link.getAttribute("href");
    const priceEl = tile.querySelector(".price");
    const price = norm(priceEl ? priceEl.textContent : "");
    if (!name || !address) continue;
    out.push({ name: name, address: address, price: price, price_value: moneyOf(price) });
  }
  return out;
};
const detailOf = function (doc) {
  const first = function (selectors) {
    for (let i = 0; i < selectors.length; i = i + 1) {
      const el = doc.querySelector(selectors[i]);
      if (el) return el;
    }
    return null;
  };
  const titleEl = first([".page-title span", "h1.page-title", ".product-info-main .page-title", "h1"]);
  const priceEl = first([
    ".product-info-main .price-wrapper .price",
    ".price-wrapper .price",
    ".product-info-main .price",
    "span.price"
  ]);
  return {
    name: norm(titleEl ? titleEl.textContent : ""),
    price: norm(priceEl ? priceEl.textContent : "")
  };
};

const cartRows = readRows(document);
const totalsBefore = readTotals(document);
let subtotalText = totalsBefore.subtotal;
let subtotalValue = subtotalText ? moneyOf(subtotalText) : null;
if (subtotalValue === null) {
  if (cartRows.length === 0) {
    subtotalText = "";
    subtotalValue = 0;
  } else {
    // The Summary block is drawn by the page's own scripts; a cart whose block has not rendered yet still
    // shows every row's line subtotal, and the Subtotal is their sum.
    let summed = 0;
    let complete = true;
    for (let i = 0; i < cartRows.length; i = i + 1) {
      const line = moneyOf(cartRows[i].subtotal);
      if (line === null) {
        complete = false;
        break;
      }
      summed = toCents(summed + line);
    }
    if (complete) {
      subtotalValue = summed;
      subtotalText = summed.toFixed(2);
    }
  }
}
const report = {
  cart_before: cartRows,
  totals_before: totalsBefore,
  subtotal_before: subtotalText,
  subtotal_before_value: subtotalValue,
  gap_to_min: 0,
  headroom: 0,
  price_floor: null,
  listing: null,
  considered: [],
  planned: [],
  skipped: [],
  planned_subtotal: 0,
  plan_ok: false,
  stopped_because: "",
  stopped_at: null
};
if (subtotalValue === null) {
  report.stopped_because = "subtotal_unreadable";
  return JSON.stringify(report);
}
const gap = toCents(config.minSubtotal - subtotalValue);
const headroom = toCents(config.maxSubtotal - subtotalValue);
report.gap_to_min = gap > 0 ? gap : 0;
report.headroom = headroom;
if (gap <= 0) {
  report.stopped_because = "already_within_window";
  return JSON.stringify(report);
}
const floor = Math.max(0.01, Math.ceil((gap / config.maxItems) * 100 - 0.000001) / 100);
report.price_floor = floor;
if (headroom <= 0) {
  report.stopped_because = "already_above_max_subtotal";
  return JSON.stringify(report);
}
if (floor > config.maxItemPrice) {
  report.stopped_because = "max_item_price_below_floor";
  return JSON.stringify(report);
}

const cartKeys = {};
for (let i = 0; i < cartRows.length; i = i + 1) {
  const key = keyOf(cartRows[i].name);
  const units = cartRows[i].quantity === null ? 1 : cartRows[i].quantity;
  cartKeys[key] = (cartKeys[key] || 0) + units;
}
const firstPath =
  "/catalogsearch/advanced/result/?name=&price%5Bfrom%5D=" + floor.toFixed(2) +
  "&price%5Bto%5D=" + Number(config.maxItemPrice).toFixed(2) +
  "&price%5Bcurrency%5D=USD&product_list_order=price&product_list_dir=asc";
let listingPath = firstPath;
let pagesRead = 0;
let tilesRead = 0;
let amountText = "";
let totalMatches = null;
let running = 0;
let stopped = "";
let stoppedAt = null;
const seenAddress = {};

while (listingPath && report.planned.length < config.maxItems && running < gap && stopped === "") {
  const page = await load(listingPath);
  if (page.status !== 200) {
    stopped = "listing_failed";
    break;
  }
  pagesRead = pagesRead + 1;
  if (pagesRead === 1) {
    const amountEl = page.doc.querySelector(".toolbar-amount");
    amountText = norm(amountEl ? amountEl.textContent : "");
    const range = /(\\d[\\d,]*)\\s*[-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
    if (range) totalMatches = Number(range[3].replace(/,/g, ""));
  }
  const tiles = tilesOf(page.doc);
  tilesRead = tilesRead + tiles.length;
  if (tiles.length === 0) {
    stopped = "listing_empty";
    break;
  }
  for (let i = 0; i < tiles.length; i = i + 1) {
    if (report.planned.length >= config.maxItems || running >= gap) break;
    const tile = tiles[i];
    if (seenAddress[tile.address]) continue;
    seenAddress[tile.address] = true;
    report.considered.push({
      name: tile.name,
      price: tile.price,
      price_value: tile.price_value,
      address: tile.address
    });
    if (tile.price_value === null) {
      report.skipped.push({
        name: tile.name,
        price: tile.price,
        price_value: null,
        reason: "unreadable_price",
        address: tile.address
      });
      continue;
    }
    if (tile.price_value > config.maxItemPrice) {
      stopped = "price_ceiling";
      stoppedAt = { name: tile.name, price: tile.price, price_value: tile.price_value };
      break;
    }
    const cartKey = keyOf(tile.name);
    if (cartKeys[cartKey]) {
      report.skipped.push({
        name: tile.name,
        price: tile.price,
        price_value: tile.price_value,
        reason: "already_in_cart",
        cart_quantity: cartKeys[cartKey],
        address: tile.address
      });
      continue;
    }
    const detail = await load(pathOf(tile.address));
    const info = detailOf(detail.doc);
    const pageName = info.name || tile.name;
    const pagePrice = moneyOf(info.price);
    if (pagePrice === null) {
      report.skipped.push({
        name: pageName,
        price: info.price,
        price_value: null,
        reason: "unreadable_price",
        address: tile.address
      });
      continue;
    }
    if (pagePrice > config.maxItemPrice) {
      // The tile's price is what orders the list; a page dearer than its tile says nothing about the
      // products behind it, so this one is skipped and the walk continues.
      report.skipped.push({
        name: pageName,
        price: info.price,
        price_value: pagePrice,
        reason: "above_item_price_cap",
        address: tile.address
      });
      continue;
    }
    const nextRunning = toCents(running + pagePrice);
    if (nextRunning > headroom) {
      report.skipped.push({
        name: pageName,
        price: info.price,
        price_value: pagePrice,
        reason: "over_max_subtotal",
        running_subtotal: running,
        would_be_added: nextRunning,
        would_be_subtotal: toCents(subtotalValue + nextRunning),
        over_max_subtotal_by: toCents(nextRunning - headroom),
        address: tile.address
      });
      stopped = "max_subtotal";
      stoppedAt = { name: pageName, price: info.price, price_value: pagePrice };
      break;
    }
    report.planned.push({
      rank: report.planned.length + 1,
      name: pageName,
      tile_price: tile.price,
      price: info.price,
      price_value: pagePrice,
      cost: pagePrice,
      running_subtotal: nextRunning,
      address: tile.address,
      page_path: pathOf(tile.address)
    });
    running = nextRunning;
  }
  if (stopped !== "") break;
  if (report.planned.length >= config.maxItems || running >= gap) break;
  const nextEl = page.doc.querySelector(".pages a.action.next");
  const nextHref = nextEl ? nextEl.getAttribute("href") : null;
  listingPath = nextHref ? pathOf(nextHref) : "";
  if (!listingPath) stopped = "end_of_listing";
}

report.listing = {
  address: firstPath,
  amount_text: amountText,
  total_matches: totalMatches,
  pages_read: pagesRead,
  tiles_read: tilesRead
};
report.planned_subtotal = running;
report.stopped_at = stoppedAt;
if (running >= gap) {
  report.plan_ok = true;
  report.stopped_because = "gap_closed";
} else if (stopped === "") {
  report.stopped_because = report.planned.length >= config.maxItems ? "max_items_reached" : "end_of_listing";
} else {
  report.stopped_because = stopped;
}
return JSON.stringify(report);
`;
}

function addScript(items) {
  return `
const wanted = ${JSON.stringify(items)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "same-origin" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const chooseOptions = function (form) {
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
        groups[name].push({ value: option.value, label: norm(option.textContent), chosen: option.selected });
      }
    } else {
      groups[name].push({ value: field.value, label: "", chosen: field.checked });
    }
  }
  const picked = [];
  for (let i = 0; i < order.length; i = i + 1) {
    const options = groups[order[i]];
    let pick = null;
    for (let j = 0; j < options.length; j = j + 1) {
      if (options[j].chosen) {
        pick = options[j];
        break;
      }
    }
    if (!pick && options.length > 0) pick = options[0];
    if (pick) picked.push({ name: order[i], value: pick.value });
  }
  return picked;
};
const results = [];
for (let i = 0; i < wanted.length; i = i + 1) {
  const item = wanted[i];
  const page = await load(item.page_path);
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) {
    results.push({ name: item.name, status: 0, error: "no add-to-cart form on the product page" });
    continue;
  }
  const body = new URLSearchParams();
  const productField = form.querySelector('input[name="product"]');
  const itemField = form.querySelector('input[name="item"]');
  const formKeyField = form.querySelector('input[name="form_key"]');
  body.append("product", productField ? productField.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKeyField ? formKeyField.value : "");
  body.append("qty", "1");
  const options = chooseOptions(form);
  for (let j = 0; j < options.length; j = j + 1) body.append(options[j].name, options[j].value);
  const actionUrl = new URL(form.getAttribute("action"), location.origin);
  const response = await fetch(actionUrl.pathname + actionUrl.search, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const text = await response.text();
  results.push({
    name: item.name,
    index: i,
    status: response.status,
    option_groups: options.length,
    disabled_notice: /JavaScript seems to be disabled/i.test(text)
  });
}
return JSON.stringify(results);
`;
}

function readCartScript() {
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
  items.push({
    name: norm(nameEl ? nameEl.textContent : ""),
    quantity: qtyEl ? Number(qtyEl.value) : null,
    variant: parts.join(" / "),
    price: norm(priceEl ? priceEl.textContent : ""),
    subtotal: norm(subEl ? subEl.textContent : "")
  });
}
const totals = { subtotal: "", shipping: "", order_total: "" };
const rows = document.querySelectorAll("tr");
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
return JSON.stringify({ empty: items.length === 0, item_count: items.length, items: items, totals: totals });
`;
}

function moneyOf(text) {
  const match = /\d[\d,]*(?:\.\d+)?/.exec(String(text === null || text === undefined ? "" : text).replace(/,/g, ""));
  return match ? Number(match[0].replace(/,/g, "")) : null;
}

function keyOf(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function money(value) {
  return "$" + Number(value).toFixed(2);
}

export async function run({ min_subtotal, max_subtotal, max_items, max_item_price }) {
  const minSubtotal = Number(min_subtotal);
  const maxSubtotal = Number(max_subtotal);
  const maxItems = Number(max_items);
  const maxItemPrice = Number(max_item_price);
  if (min_subtotal === undefined || isNaN(minSubtotal) || minSubtotal < 0) {
    throw new Error("min_subtotal must be a number of at least 0, e.g. 45 for $45.00.");
  }
  if (max_subtotal === undefined || isNaN(maxSubtotal) || maxSubtotal <= minSubtotal) {
    throw new Error("max_subtotal must be a number greater than min_subtotal, e.g. 55 for $55.00.");
  }
  if (max_items === undefined || !isFinite(maxItems) || Math.round(maxItems) !== maxItems || maxItems < 1) {
    throw new Error("max_items must be a whole number of at least 1.");
  }
  if (max_item_price === undefined || isNaN(maxItemPrice) || maxItemPrice <= 0) {
    throw new Error("max_item_price must be a number greater than 0, e.g. 15 for $15.00.");
  }

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 15_000 },
  );
  const rawPlan = browser.exec(
    planScript({
      minSubtotal: minSubtotal,
      maxSubtotal: maxSubtotal,
      maxItems: maxItems,
      maxItemPrice: maxItemPrice,
    }),
    { timeout: "150s" },
  );
  const plan = typeof rawPlan === "string" ? JSON.parse(rawPlan) : rawPlan;

  const result = {
    min_subtotal: minSubtotal,
    max_subtotal: maxSubtotal,
    max_items: maxItems,
    max_item_price: maxItemPrice,
    subtotal_before: plan.subtotal_before,
    subtotal_before_value: plan.subtotal_before_value,
    gap_to_min: plan.gap_to_min,
    headroom: plan.headroom,
    price_floor: plan.price_floor,
    cart_before: plan.cart_before,
    listing: plan.listing,
    considered: plan.considered,
    planned: plan.planned,
    skipped: plan.skipped,
    planned_subtotal: plan.planned_subtotal,
    plan_ok: plan.plan_ok,
    added: [],
    added_count: 0,
    added_subtotal: 0,
    expected_subtotal: null,
    cart: plan.cart_before,
    totals: plan.totals_before,
    subtotal_after_value: plan.subtotal_before_value,
    within_window: false,
    stopped_because: plan.stopped_because,
    stopped_at: plan.stopped_at,
    note: "",
  };

  if (!plan.plan_ok) {
    let why;
    if (plan.subtotal_before_value === null) {
      why = "the cart page's Subtotal could not be read, so the gap could not be measured and nothing was added";
    } else if (plan.stopped_because === "already_within_window") {
      why = "the cart's Subtotal of " + money(plan.subtotal_before_value) + " already reaches " +
        money(minSubtotal) + ", so nothing was added";
    } else if (plan.stopped_because === "already_above_max_subtotal") {
      why = "the cart's Subtotal of " + money(plan.subtotal_before_value) + " already exceeds " +
        money(maxSubtotal) + ", so nothing was added";
    } else {
      why = "no batch of at most " + maxItems + " products costing at most " + money(maxItemPrice) +
        " each could close the " + money(plan.gap_to_min) + " gap without crossing " + money(maxSubtotal) +
        " (walk stopped: " + plan.stopped_because + "), so nothing was added";
    }
    result.note = "Nothing was added: " + why + "; the cart still holds " + plan.cart_before.length +
      " line item(s) at Subtotal " + (plan.subtotal_before || "none") + ".";
    result.within_window = plan.subtotal_before_value !== null &&
      plan.subtotal_before_value >= minSubtotal && plan.subtotal_before_value <= maxSubtotal;
    return result;
  }

  const items = plan.planned.map((entry) => ({ name: entry.name, page_path: entry.page_path }));
  const rawAdded = browser.exec(addScript(items), { timeout: "120s" });
  const added = typeof rawAdded === "string" ? JSON.parse(rawAdded) : rawAdded;

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 15_000 },
  );
  const rawCart = browser.exec(readCartScript());
  const cart = typeof rawCart === "string" ? JSON.parse(rawCart) : rawCart;

  const variantByKey = {};
  for (let i = 0; i < cart.items.length; i = i + 1) {
    const key = keyOf(cart.items[i].name);
    if (variantByKey[key] === undefined) variantByKey[key] = cart.items[i].variant;
  }
  const addedByIndex = {};
  for (let i = 0; i < added.length; i = i + 1) {
    if (added[i].index !== undefined) addedByIndex[added[i].index] = added[i];
  }
  let addedSubtotal = 0;
  for (let i = 0; i < plan.planned.length; i = i + 1) {
    const entry = plan.planned[i];
    const posted = addedByIndex[i] || {};
    addedSubtotal = Math.round((addedSubtotal + entry.cost) * 100) / 100;
    result.added.push({
      rank: entry.rank,
      name: entry.name,
      price: entry.price,
      price_value: entry.price_value,
      cost: entry.cost,
      running_subtotal: entry.running_subtotal,
      status: posted.status === undefined ? null : posted.status,
      variant: variantByKey[keyOf(entry.name)] === undefined ? "" : variantByKey[keyOf(entry.name)],
      address: entry.address,
    });
  }
  result.added_count = result.added.length;
  result.added_subtotal = addedSubtotal;
  result.expected_subtotal = Math.round((plan.subtotal_before_value + addedSubtotal) * 100) / 100;
  result.cart = cart.items;
  result.totals = cart.totals;
  const afterValue = cart.totals.subtotal ? moneyOf(cart.totals.subtotal) : null;
  result.subtotal_after_value = afterValue;
  result.within_window = afterValue !== null && afterValue >= minSubtotal && afterValue <= maxSubtotal;
  result.note =
    "Added " + result.added_count + " product(s) for " + money(addedSubtotal) + " (" +
    result.added.map((entry) => entry.price).join(" + ") + "), which turns the cart's " +
    money(plan.subtotal_before_value) + " Subtotal into " + (cart.totals.subtotal || "none") +
    "; the cart reads Shipping " + (cart.totals.shipping || "none") + " and Order Total " +
    (cart.totals.order_total || "none") + ", and the Subtotal is " +
    (result.within_window ? "inside" : "outside") + " the " + money(minSubtotal) + "-" + money(maxSubtotal) +
    " window asked for.";
  return result;
}

runApi(import.meta.url, meta, run);

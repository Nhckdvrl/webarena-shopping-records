import { browser, runApi } from "./skillweaver-api.mjs";

// The home page block this site calls its featured products; only a default heading, and a caller may name another.
const DEFAULT_SHOWCASE_TITLE = "Product Showcases";

export const meta = {
  name: "add_best_rated_featured_products_within_budget",
  description:
    "Fill a cart from the home page's featured showcase: keep the featured products that are rated at least a " +
    "percentage AND cost at most a price on their own product page, order them by their rating from best to worst, add " +
    "one unit of each in that order while the batch's combined cost stays within a budget, then report which products " +
    "went in, which the batch budget turned away, and what the cart holds with its Subtotal, Shipping and Order Total. " +
    "The procedure is: walk the showcase block through its own pager and read its tiles, take the tiles whose own rating " +
    "already clears the bar, open each of those candidates' own product pages and read the title, price and rating " +
    "there, order the ones that clear both bars by rating from best to worst, and post each product's own " +
    "add-to-cart form in that order while the running subtotal stays at or below the budget; the live cart page is then " +
    "opened for its line items and totals. Unexpected but normal: a showcase tile already prints its rating as a " +
    "percentage of 100 beside its final price, and on every featured product observed those two agreed with the product " +
    "page, so the tile's rating is the only test worth applying there — an unrated or lower-rated product can never " +
    "qualify — while both bars are finally decided on the product page's own figures, which are the authority: a page " +
    "rating below the bar, a page price above the ceiling or a figure that cannot be read drops that product and is " +
    "reported in `excluded` with the reason. `checked` reports every product page the walk spent on that, and `check_all` " +
    "opens every featured product's page instead when a caller wants each tile's figures confirmed. The budget is " +
    "applied product by product in rating order: the first product whose cost would push the running subtotal above " +
    "the budget is NOT added but reported in `left_out` " +
    "with the subtotal it would have made and the amount it would have exceeded the budget by, and the run continues " +
    "with the products behind it, so a cheaper product later in the rating order can still go in after a dearer one was " +
    "left out. That is the run's difference from a price-ascending walk, where the first product over the budget ends " +
    "the walk: a rating order says nothing about price, so nothing follows from one product being too dear. Review " +
    "counts repeat heavily on this showcase and the store offers no tie-break, so equal ratings are ordered by the lower " +
    "price first and then by the showcase's own page order, and `rating_stars` is the percentage over 20 to one decimal " +
    "place. A product the cart ALREADY holds is not appended as a second row — the add raises that existing row's " +
    "quantity instead — so a batch that must hold exactly one unit of each needs the cart cleared first " +
    "(empty_shopping_cart) or the rows fixed afterwards. The returned cart is the whole cart, rows from earlier visits " +
    "included, which is why the batch's own cost is `added_subtotal` and never the cart's Subtotal. The adds answer " +
    "with the product page again plus a 'JavaScript seems to be disabled in your browser' notice instead of the cart, " +
    "and the product is added anyway, so the outcome is judged by the cart page. Shipping is not the fixed amount its " +
    "label suggests: it is keyed on the cart's value and read $15.00, $20.00, $25.00, $30.00, $45.00 and $75.00 on " +
    "different observed carts, so Subtotal, Shipping and Order Total are read from the live cart page and never " +
    "computed. That Summary block is rendered by the page's own script, so it exists only on the cart page opened in " +
    "the tab and not in a fetched copy of it, while the line items are server-rendered either way. The home page's " +
    "header mini-cart carries product tiles with the same markup as the showcase's, so only the tiles inside the " +
    "showcase block are read; the block numbers its pages with a parameter of its own ('?pbaocw=2') rather than the " +
    "product-list 'p=', and a page of the block that shows no tile ends the walk. A product with required custom " +
    "options gets the first listed choice of EACH of its option groups, which is what its add posts. A featured product " +
    "nobody has reviewed has no rating at all: it never meets a bar above 0, and with a bar of 0 it is opened and " +
    "reported in `excluded` as 'no_rating' rather than added. A batch of a single product, or of none, is a normal " +
    "answer.",
  params: {
    showcase_title: {
      type: "string",
      optional: true,
      description:
        "Heading of the home page block whose featured products to take, as the block prints it, matched without regard " +
        "to case and on part of the words; leave it out for this site's 'Product Showcases' block, which is also what a " +
        "single featured block is used for whatever it is called.",
    },
    min_rating_percent: {
      type: "number",
      description:
        "Least score a product must be rated to qualify, as the percentage of 100 the showcase tile and the product page " +
        "report — 80 is 4.0 of 5 stars — a number from 0 to 100; an unreviewed product has no rating and so never meets " +
        "a bar above 0, while a bar of 0 admits it to the check and it is then reported as 'no_rating'.",
    },
    max_price: {
      type: "number",
      description:
        "Highest own product-page price a product may have to qualify, in the store's currency units, for example 20 " +
        "for $20.00; a product priced exactly at it qualifies, and one above it is reported in `excluded` as " +
        "'above_price_cap' rather than added.",
    },
    budget: {
      type: "number",
      description:
        "Highest combined cost of the products this call adds, in the store's currency units, for example 25 for " +
        "$25.00; the running subtotal is kept at or below it, and a product that would cross it is skipped and reported " +
        "in `left_out` while the products behind it in rating order are still considered.",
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
        "Most pages of the showcase block to read before stopping, a whole number of at least 1, default 10; each page " +
        "costs one page load and the block's own pages hold a dozen products.",
    },
    check_all: {
      type: "boolean",
      optional: true,
      description:
        "Open every featured product's own page rather than only those whose tile rating already reaches the bar; " +
        "default false, which spends one product page per rated candidate and trusts each tile's rating as the pre-" +
        "selection for that one bar. Set it when the tiles' ratings are doubted or every price is wanted: with two " +
        "showcase pages that is twenty-four page loads.",
    },
  },
  returns:
    "{showcase_title, pages_read, product_count, min_rating_percent, max_price, budget, quantity, check_all, " +
    "candidates_checked, " +
    "checked: [{title, name, price, price_value, rating_percent, review_count, reviews_summary, address, eligibility}], " +
    "excluded: [{name, price, price_value, rating_percent, reason}], qualified: [{rank, name, price, price_value, " +
    "rating_percent, rating_stars, review_count, address}], added: [{rank, name, price, price_value, rating_percent, " +
    "cost, running_subtotal, quantity, variant, status, address}], left_out: [{rank, name, price, price_value, cost, " +
    "rating_percent, running_subtotal, would_be_subtotal, over_budget_by}], added_count, added_subtotal, " +
    "stopped_because, stopped_at, cart: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, " +
    "order_total}} — `showcase_title` is the heading of the block that was read, `pages_read` how many of its pages were " +
    "walked, `product_count` how many distinct featured products they held and `candidates_checked` how many product " +
    "pages were opened. `checked` holds one entry per opened candidate with the product page's own `name` and `price`, " +
    "`price_value` that price as a number (null when unreadable), `rating_percent` null when the page shows no rating, " +
    "`review_count` (0 for a page inviting the first review) and `eligibility` the reason it was excluded or an empty " +
    "string when it qualified; `excluded` lists the same products compactly with `reason` one of 'no_rating', " +
    "'below_min_rating', 'above_price_cap' or 'unreadable_price'. Unopened featured products appear in neither list, so " +
    "`product_count` against `candidates_checked` says how many the tile rating alone ruled out. `qualified` holds the products that passed both bars in " +
    "rating order, rank 1 the best rated, with `rating_stars` the percentage over 20 to one decimal place. `added` lists " +
    "the products that went in, in the order they were added, with `cost` quantity times price, the `running_subtotal` " +
    "after each, the option `variant` labels chosen (' / '-joined) and the `status` of the add; its last " +
    "`running_subtotal` is `added_subtotal`. `left_out` lists every qualified product the budget turned away, in rating " +
    "order, each with the subtotal it would have made and `over_budget_by`; a skipped product does not stop the run, so " +
    "a cheaper one behind it can still be added. `stopped_because` is 'all_qualified_added', 'batch_budget' or " +
    "'no_qualifying_product', and `stopped_at` names the first product the budget turned away ({rank, name, price, " +
    "price_value}) or is null when nothing was. `cart` holds every line item the live cart page " +
    "showed afterwards in cart order, `variant` being the page's own 'Label / value' pair, and `totals` the Summary " +
    "block's currency strings, empty when the cart page shows no Summary block.",
  usage_log: [
    "iter_24: this call was not run here; its walk was carried out with rank_featured_products (leaders 24, " +
      "max_pages 2), which read both pages of 'Product Showcases' (24 featured products) and opened all 24 product " +
      "pages. Nothing was left out wrong: every page printed the rating and final price its tile had shown, so a " +
      "tile-rating pre-selection agrees with the pages, and the nine tiles at 80 % or above were the nine products " +
      "whose pages were worth reading for the answer.",
    "iter_24: with min_rating_percent 80, max_price 20 and budget 25 the qualified set would be exactly Elmwood Inn " +
      "Fine Teas Orange Vanilla 95 % $19.36, A.C. Legg Mesquite Marinade 93 % $7.95, Viva Doria Tellicherry Peppercorn " +
      "93 % $12.99, Chao Thai Coconut Powder 88 % $10.99, Stove Top Turkey Stuffing Mix 85 % $8.49 and Crunchy Rice " +
      "Rollers 83 % $11.50; Krusteaz pancake mix 93 % $37.91, Q Mixers ginger ale 88 % $68.50 and the 100 % LoLo " +
      "Collagen Creamer $34.99 are 'above_price_cap', the products at 75 %, 78 %, 78 %, 63 %, 57 %, 62 %, 75 % and " +
      "20 % are 'below_min_rating', and seven featured products had no rating at all — their pages read 'Be the first " +
      "to review this product' — so they are 'no_rating'.",
    "iter_24: in rating order the $19.36 Elmwood tea came first and its unit fit ($19.36 of the $25.00 budget), after " +
      "which every product behind it was turned away by the remaining $5.64: A.C. Legg $7.95 wanted $27.31 ($2.31 " +
      "over), Viva Doria $12.99 $32.35 ($7.35 over), Chao Thai $10.99 $30.35 ($5.35 over), Stove Top $8.49 $27.85 " +
      "($2.85 over) and Crunchy Rice Rollers $11.50 $30.86 ($5.86 over) — the run continued past each of them and " +
      "still added nothing more, so added_count 1, added_subtotal $19.36, stopped_because 'batch_budget' with " +
      "stopped_at the A.C. Legg product.",
    "iter_24: the one qualifying add was posted with add_products_to_cart ('Elmwood Inn Fine Teas, Orange Vanilla " +
      "Caffeine-free Fruit Infusion, 16-Ounce Pouch', quantity 1), which resolved the title exactly and answered " +
      "status 200 with the product page and the JavaScript-disabled notice; its returned cart already showed the new " +
      "$19.36 row at quantity 1 beside the three rows the session held.",
    "iter_24: the cart page then held the three rows the session already had (a $0.01 towel rack, a $0.55 window film " +
      "and a $1.01 comforter set, $1.57 together) beside the $19.36 Elmwood row, with Subtotal $20.93, Shipping " +
      "(Flat Rate - Fixed) $20.00 and Order Total $40.93 — the batch's $19.36 is only part of the cart's Subtotal, " +
      "and the shipping charge was the store's own recalculation on that cart, not a figure derived from the batch.",
  ],
};

function showcaseScript(wantedTitle) {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const priceNumber = function (price) {
  const digits = String(price === null || price === undefined ? "" : price).replace(/,/g, "").replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return isNaN(value) ? null : value;
};
const wanted = ` + JSON.stringify(String(wantedTitle)) + `.replace(/\\s+/g, " ").trim().toLowerCase();
const headings = document.querySelectorAll(".block-title, .widget-title");
const blocks = [];
const titles = [];
for (let i = 0; i < headings.length; i = i + 1) {
  let holder = headings[i].parentElement;
  let depth = 0;
  while (holder && depth < 3 && !holder.querySelector("li.product-item a.product-item-link")) {
    holder = holder.parentElement;
    depth = depth + 1;
  }
  if (!holder || !holder.querySelector("li.product-item a.product-item-link")) continue;
  if (blocks.indexOf(holder) !== -1) continue;
  blocks.push(holder);
  titles.push(norm((holder.querySelector(".block-title, .widget-title") || {}).textContent));
}
let block = null;
if (wanted !== "") {
  for (let i = 0; i < blocks.length; i = i + 1) {
    if (titles[i].toLowerCase().indexOf(wanted) !== -1) {
      block = blocks[i];
      break;
    }
  }
}
if (block === null && blocks.length === 1) block = blocks[0];
if (block === null) {
  return JSON.stringify({ block_title: "", block_titles: titles, items: [], next_page: "" });
}
const tiles = block.querySelectorAll("li.product-item");
const items = [];
const seen = {};
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  const link = tile.querySelector("a.product-item-link") || tile.querySelector(".product-item-name a");
  if (!link) continue;
  const title = norm(link.textContent);
  const address = link.href;
  if (!title || !address || seen[address]) continue;
  seen[address] = true;
  const priceEl = tile.querySelector("[data-price-type='finalPrice'] .price") || tile.querySelector(".price");
  const price = norm(priceEl ? priceEl.textContent : "");
  const ratingEl = tile.querySelector(".rating-summary .rating-result") || tile.querySelector(".rating-result");
  const actionsEl = tile.querySelector(".reviews-actions a") || tile.querySelector(".reviews-actions");
  let ratingPercent = null;
  if (ratingEl) {
    const match = /(\\d+(?:\\.\\d+)?)\\s*%/.exec(norm(ratingEl.getAttribute("title") || ratingEl.textContent));
    if (match) ratingPercent = Number(match[1]);
  }
  const reviewLine = actionsEl ? norm(actionsEl.textContent) : "";
  let reviewCount = 0;
  const countMatch = /(\\d[\\d,]*)\\s+Reviews?\\b/i.exec(reviewLine);
  if (countMatch) reviewCount = Number(countMatch[1].replace(/,/g, ""));
  items.push({
    title: title,
    price: price,
    price_value: priceNumber(price),
    rating_percent: ratingPercent,
    review_line: reviewLine,
    review_count: reviewCount,
    address: address
  });
}
let nextPage = "";
const nextEl =
  block.querySelector(".pages a.action.next") ||
  block.querySelector(".pages a.next") ||
  block.querySelector(".pages a[title='Next']");
if (nextEl) {
  const url = new URL(nextEl.href);
  nextPage = url.pathname + url.search;
}
return JSON.stringify({
  block_title: norm((block.querySelector(".block-title, .widget-title") || {}).textContent),
  block_titles: titles,
  items: items,
  next_page: nextPage
});
`;
}

function selectionScript(plan) {
  return `
const plan = ${JSON.stringify(plan)};
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const priceToNumber = function (text) {
  const digits = String(text === null || text === undefined ? "" : text).replace(/,/g, "").replace(/[^0-9.]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return isNaN(value) ? null : value;
};
const roundMoney = function (value) {
  return Math.round(value * 100) / 100;
};
const load = async function (path) {
  const response = await fetch(path, { credentials: "include" });
  const text = await response.text();
  return { status: response.status, html: text, doc: new DOMParser().parseFromString(text, "text/html") };
};
const firstOf = function (doc, selectors) {
  for (let i = 0; i < selectors.length; i = i + 1) {
    const el = doc.querySelector(selectors[i]);
    if (el) return el;
  }
  return null;
};
const readProduct = function (doc) {
  const titleEl = firstOf(doc, [".page-title span", "h1.page-title", ".product-info-main .page-title", "h1"]);
  const priceEl = firstOf(doc, [
    ".product-info-main .price-wrapper .price",
    ".price-wrapper .price",
    ".product-info-main .price",
    "span.price"
  ]);
  const ratingEl = firstOf(doc, [".product-reviews-summary .rating-result", ".rating-result"]);
  const actionsEl = firstOf(doc, [".product-reviews-summary .reviews-actions", ".reviews-actions"]);
  let ratingPercent = null;
  if (ratingEl) {
    const ratingMatch = /(\\d+(?:\\.\\d+)?)\\s*%/.exec(norm(ratingEl.getAttribute("title") || ratingEl.textContent));
    if (ratingMatch) ratingPercent = Number(ratingMatch[1]);
  }
  const summary = norm(actionsEl ? actionsEl.textContent : "");
  let reviewCount = null;
  const countMatch = /(\\d[\\d,]*)\\s+Reviews?\\b/i.exec(summary);
  if (countMatch) reviewCount = Number(countMatch[1].replace(/,/g, ""));
  if (reviewCount === null && /be the first to review/i.test(summary)) reviewCount = 0;
  const price = norm(priceEl ? priceEl.textContent : "");
  return {
    name: norm(titleEl ? titleEl.textContent : ""),
    price: price,
    price_value: priceToNumber(price),
    rating_percent: ratingPercent,
    review_count: reviewCount,
    reviews_summary: summary
  };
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
const chooseOptions = function (form, html) {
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
    for (let j = 0; j < options.length; j = j + 1) {
      if (options[j].checked) {
        pick = options[j];
        break;
      }
    }
    if (!pick && options.length > 0) pick = options[0];
    if (pick) chosen.push({ name: order[i], value: pick.value, label: pick.label });
  }
  return chosen;
};
const addOne = async function (entry, units) {
  const page = entry.page;
  const form = page.doc.querySelector("form#product_addtocart_form");
  if (!form) throw new Error("no add-to-cart form on " + entry.path);
  const body = new URLSearchParams();
  const productField = form.querySelector('input[name="product"]');
  const itemField = form.querySelector('input[name="item"]');
  const formKey = form.querySelector('input[name="form_key"]');
  body.append("product", productField ? productField.value : "");
  if (itemField) body.append("item", itemField.value);
  body.append("form_key", formKey ? formKey.value : "");
  body.append("qty", String(units));
  const options = chooseOptions(form, page.html);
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
  await response.text();
  return { status: response.status, variant: labels.join(" / ") };
};
const checked = [];
const excluded = [];
const qualified = [];
for (let i = 0; i < plan.candidates.length; i = i + 1) {
  const candidate = plan.candidates[i];
  const address = new URL(candidate.address, location.origin);
  const path = address.pathname + address.search;
  const page = await load(path);
  const product = readProduct(page.doc);
  const priceValue = product.price_value;
  const ratingPercent = product.rating_percent;
  let reason = "";
  if (ratingPercent === null) reason = "no_rating";
  else if (ratingPercent < plan.min_rating_percent) reason = "below_min_rating";
  else if (priceValue === null) reason = "unreadable_price";
  else if (priceValue > plan.max_price) reason = "above_price_cap";
  const entry = {
    title: candidate.title,
    name: product.name || candidate.title,
    price: product.price || candidate.price,
    price_value: priceValue,
    rating_percent: ratingPercent,
    review_count: product.review_count,
    reviews_summary: product.reviews_summary,
    address: candidate.address,
    path: path,
    showcase_order: candidate.order,
    eligibility: reason,
    page: page
  };
  checked.push(entry);
  if (reason !== "") {
    excluded.push({
      name: entry.name,
      price: entry.price,
      price_value: priceValue,
      rating_percent: ratingPercent,
      reason: reason
    });
  } else {
    qualified.push(entry);
  }
}
qualified.sort(function (a, b) {
  const ratingA = a.rating_percent === null ? -1 : a.rating_percent;
  const ratingB = b.rating_percent === null ? -1 : b.rating_percent;
  if (ratingB !== ratingA) return ratingB - ratingA;
  const priceA = a.price_value === null ? Number.MAX_VALUE : a.price_value;
  const priceB = b.price_value === null ? Number.MAX_VALUE : b.price_value;
  if (priceA !== priceB) return priceA - priceB;
  return a.showcase_order - b.showcase_order;
});
const added = [];
const leftOut = [];
let running = 0;
let stoppedAt = null;
for (let i = 0; i < qualified.length; i = i + 1) {
  const entry = qualified[i];
  const rank = i + 1;
  const cost = roundMoney(entry.price_value * plan.quantity);
  const wouldBe = roundMoney(running + cost);
  if (wouldBe > plan.budget) {
    leftOut.push({
      rank: rank,
      name: entry.name,
      price: entry.price,
      price_value: entry.price_value,
      cost: cost,
      rating_percent: entry.rating_percent,
      running_subtotal: running,
      would_be_subtotal: wouldBe,
      over_budget_by: roundMoney(wouldBe - plan.budget)
    });
    if (stoppedAt === null) {
      stoppedAt = { rank: rank, name: entry.name, price: entry.price, price_value: entry.price_value };
    }
    continue;
  }
  const result = await addOne(entry, plan.quantity);
  added.push({
    rank: rank,
    name: entry.name,
    price: entry.price,
    price_value: entry.price_value,
    rating_percent: entry.rating_percent,
    rating_stars: entry.rating_percent === null ? null : Math.round((entry.rating_percent / 20) * 10) / 10,
    cost: cost,
    running_subtotal: wouldBe,
    quantity: plan.quantity,
    variant: result.variant,
    status: result.status,
    address: entry.address
  });
  running = wouldBe;
}
let stoppedBecause = "all_qualified_added";
if (qualified.length === 0) stoppedBecause = "no_qualifying_product";
else if (leftOut.length > 0) stoppedBecause = "batch_budget";
return JSON.stringify({
  checked: checked.map(function (entry) {
    return {
      title: entry.title,
      name: entry.name,
      price: entry.price,
      price_value: entry.price_value,
      rating_percent: entry.rating_percent,
      review_count: entry.review_count,
      reviews_summary: entry.reviews_summary,
      address: entry.address,
      eligibility: entry.eligibility
    };
  }),
  excluded: excluded,
  qualified: qualified.map(function (entry, index) {
    return {
      rank: index + 1,
      name: entry.name,
      price: entry.price,
      price_value: entry.price_value,
      rating_percent: entry.rating_percent,
      rating_stars: entry.rating_percent === null ? null : Math.round((entry.rating_percent / 20) * 10) / 10,
      review_count: entry.review_count,
      address: entry.address
    };
  }),
  added: added,
  left_out: leftOut,
  added_count: added.length,
  added_subtotal: running,
  stopped_because: stoppedBecause,
  stopped_at: stoppedAt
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
return JSON.stringify({ cart: items, totals: totals });
`;
}

export async function run({ showcase_title, min_rating_percent, max_price, budget, quantity, max_pages, check_all }) {
  const wantedTitle = String(
    showcase_title === undefined ? DEFAULT_SHOWCASE_TITLE : showcase_title,
  )
    .replace(/\s+/g, " ")
    .trim();
  const minRating = min_rating_percent;
  const priceCap = max_price;
  const batchBudget = budget;
  const units = quantity === undefined ? 1 : quantity;
  const pageBudget = max_pages === undefined ? 10 : max_pages;
  const checkEvery = check_all === undefined ? false : check_all;
  if (typeof minRating !== "number" || isNaN(minRating) || minRating < 0 || minRating > 100) {
    throw new Error("min_rating_percent must be a number from 0 to 100.");
  }
  if (typeof priceCap !== "number" || isNaN(priceCap) || priceCap < 0) {
    throw new Error("max_price must be a number of at least 0.");
  }
  if (typeof batchBudget !== "number" || isNaN(batchBudget) || batchBudget < 0) {
    throw new Error("budget must be a number of at least 0.");
  }
  if (typeof units !== "number" || !Number.isInteger(units) || units < 1) {
    throw new Error("quantity must be a whole number of at least 1.");
  }
  if (typeof pageBudget !== "number" || !Number.isInteger(pageBudget) || pageBudget < 1) {
    throw new Error("max_pages must be a whole number of at least 1.");
  }
  if (typeof checkEvery !== "boolean") {
    throw new Error("check_all must be true or false.");
  }

  browser.open("/");
  browser.waitFor("document.querySelector('.block-title') || document.querySelector('li.product-item')", {
    timeoutMs: 15_000,
  });

  const visited = {};
  const seenAddresses = {};
  const collected = [];
  const headingsSeen = [];
  let blockTitle = "";
  let pagesRead = 0;
  let path = "/";

  for (let step = 0; step < pageBudget; step = step + 1) {
    visited[path] = true;
    const raw = browser.exec(showcaseScript(wantedTitle));
    const page = typeof raw === "string" ? JSON.parse(raw) : raw;
    for (const heading of page.block_titles || []) {
      if (headingsSeen.indexOf(heading) === -1) headingsSeen.push(heading);
    }
    if (!page.items || page.items.length === 0) {
      if (pagesRead === 0) {
        throw new Error(
          'No featured-products block with the heading "' +
            wantedTitle +
            '" held any product; the page offers: ' +
            (headingsSeen.length > 0 ? headingsSeen.join(" | ") : "no block with product tiles") +
            ".",
        );
      }
      break;
    }
    blockTitle = page.block_title || blockTitle;
    pagesRead = pagesRead + 1;
    for (const item of page.items) {
      if (seenAddresses[item.address]) continue;
      seenAddresses[item.address] = true;
      collected.push(item);
    }
    const nextPath = page.next_page || "";
    if (!nextPath || visited[nextPath]) break;
    path = nextPath;
    browser.open(path);
    browser.waitFor("document.querySelector('li.product-item a.product-item-link')", { timeoutMs: 15_000 });
  }

  const candidates = [];
  for (const item of collected) {
    if (!checkEvery) {
      if (item.rating_percent === null) {
        // An unrated featured product can never meet a bar above 0; with a bar of 0 it is opened so it can be reported.
        if (minRating > 0) continue;
      } else if (item.rating_percent < minRating) {
        continue;
      }
    }
    candidates.push({
      title: item.title,
      price: item.price,
      price_value: item.price_value,
      rating_percent: item.rating_percent,
      address: item.address,
      order: candidates.length + 1,
    });
  }

  let selection = {
    checked: [],
    excluded: [],
    qualified: [],
    added: [],
    left_out: [],
    added_count: 0,
    added_subtotal: 0,
    stopped_because: "no_qualifying_product",
    stopped_at: null,
  };
  if (candidates.length > 0) {
    const raw = browser.exec(
      selectionScript({
        candidates: candidates,
        min_rating_percent: minRating,
        max_price: priceCap,
        budget: batchBudget,
        quantity: units,
      }),
      { timeout: "240s" },
    );
    selection = typeof raw === "string" ? JSON.parse(raw) : raw;
  }

  browser.open("/checkout/cart");
  browser.waitFor(
    "document.querySelectorAll('tr.item-info').length > 0 || document.body.textContent.indexOf('Shopping Cart') !== -1",
    { timeoutMs: 15_000 },
  );
  const cartRaw = browser.exec(cartScript());
  const cartPage = typeof cartRaw === "string" ? JSON.parse(cartRaw) : cartRaw;

  return {
    showcase_title: blockTitle,
    pages_read: pagesRead,
    product_count: collected.length,
    min_rating_percent: minRating,
    max_price: priceCap,
    budget: batchBudget,
    quantity: units,
    check_all: checkEvery,
    candidates_checked: selection.checked.length,
    checked: selection.checked,
    excluded: selection.excluded,
    qualified: selection.qualified,
    added: selection.added,
    left_out: selection.left_out,
    added_count: selection.added_count,
    added_subtotal: selection.added_subtotal,
    stopped_because: selection.stopped_because,
    stopped_at: selection.stopped_at,
    cart: cartPage.cart,
    totals: cartPage.totals,
  };
}

runApi(import.meta.url, meta, run);

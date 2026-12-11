import { browser, runApi } from "./skillweaver-api.mjs";

// A department page is the same product list as a search result page and reads its order from the
// query string in the same way: product_list_order=price on its own lists the most expensive product
// first, and it is product_list_dir=asc that makes the cheapest come first.
const SORT_QUERIES = {
  relevance: "",
  price_low: "product_list_order=price&product_list_dir=asc",
  price_high: "product_list_order=price",
  name: "product_list_order=name",
};

export const meta = {
  name: "list_department_products",
  description:
    "Browse one department of the store and return the products of its first page in the order asked for, with each " +
    "product's title, price and product-page address. The department is named as the home page's department menu " +
    "prints it and is resolved to the menu's own link: the store opens the home page, reads the menu's links, and takes " +
    "the menu entry whose text matches the name exactly, preferring the shallowest such entry; a subdepartment is " +
    "narrowed by naming its parent first, as in 'Electronics > Headphones', because the menu prints only the leaf name " +
    "and different departments can share one ('Accessories' is listed under both Camera & Photo and Security & " +
    "Surveillance). A name that matches no menu entry fails with the top-level departments the menu offers, and one " +
    "that matches several departments of the same depth fails listing their paths, so the caller corrects the argument " +
    "instead of browsing the wrong department. Unexpected but normal: a department page behaves exactly like a search " +
    "result page — the order is the category address plus product_list_order and product_list_dir, so the cheapest " +
    "first needs both parameters and the order parameter alone lists the most expensive first; the toolbar states the " +
    "page's range and the department's whole total ('Items 1-12 of 14539' for Electronics) and the store shows twelve " +
    "tiles per page; the page's Sort By toolbar reports the order it applied, its direction link offering 'Set " +
    "Descending Direction' while the page runs ascending and 'Set Ascending Direction' while it runs descending, so " +
    "`sort_direction` is read from that offer rather than assumed; and prices are the currency strings the tiles print " +
    "('$0.01', '$1.17'), many products sharing one price, in which case the store's own order breaks the tie and the " +
    "reported order stays non-decreasing in price but is otherwise its own. Tiles are de-duplicated by address, keeping " +
    "the first. Only the first page is read; `next_page` holds the path of the store's own next-page link when the " +
    "toolbar offers one.",
  params: {
    department: {
      type: "string",
      description:
        "Department name as the home page's department menu prints it, for example 'Electronics' or 'Home & Kitchen'; " +
        "narrow a subdepartment by naming its parent too, separated by '>' or '/', as in 'Electronics > Headphones'.",
    },
    sort: {
      type: "string",
      optional: true,
      description:
        "One of 'relevance' (the default, no order parameter), 'price_low', 'price_high' or 'name'. 'price_low' sends " +
        "product_list_order=price with product_list_dir=asc and lists the department's cheapest products first; " +
        "'price_high' sends product_list_order=price alone, which the store treats as most expensive first; 'name' " +
        "sends product_list_order=name.",
    },
  },
  returns:
    "{department, department_parents, department_path, sort, sorter_value, sort_direction, total_matches, shown_from, " +
    "shown_to, amount_text, next_page, products: [{rank, name, price, address}]} — `department` is the menu label that " +
    "was resolved, `department_parents` the parent names given for a subdepartment (empty for a top-level one), " +
    "`department_path` the site-relative address actually opened including the order query, `sorter_value` the page's " +
    "own sorter selection (the order key it reports, e.g. 'price'), `sort_direction` 'ascending' or 'descending' as the " +
    "page's direction link says, or null when it offers neither, `total_matches` the department's whole product count " +
    "from the toolbar, `shown_from`/`shown_to` the range of the page read, `amount_text` the toolbar sentence all three " +
    "were read from, and `next_page` a site-relative path to the following page or an empty string. `products` holds " +
    "every tile of the page in page order, rank 1 the first, `price` the currency string the tile shows and `address` " +
    "the product page's absolute URL; it is empty when the department shows no product.",
  usage_log: [
    "iter_4: department 'Electronics' with sort 'price_low' resolved to /electronics.html, since the home page's " +
      "department menu lists 'Electronics' there and no other entry carries that text; the page reported 'Items 1-12 of " +
      "14539', its sorter select read 'price', its direction link offered 'Set Descending Direction' (so ascending), and " +
      "the twelve tiles ran non-decreasing from $0.01 four times, then $0.14, $0.70, $0.99 twice, $1.09, $1.14 twice " +
      "and $1.17 — the cheapest-first order the caller asked for.",
    "iter_4: the menu prints leaf names only, so one name can belong to several departments — 'Accessories' is a " +
      "subdepartment of both 'Camera & Photo' (/electronics/camera-photo/accessories.html) and 'Security & " +
      "Surveillance' (/electronics/security-surveillance/accessories.html) — and the parent name is what tells them " +
      "apart.",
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
  const target = pathOf(address).split("?")[0].split("#")[0];
  return target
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
const inMenu = document.querySelectorAll("nav a, .navigation a, .menu a");
const nodes = inMenu.length > 0 ? inMenu : document.querySelectorAll("a");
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

function listScript() {
  return `
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
};
const toNumber = function (text) {
  const value = Number(String(text).replace(/,/g, ""));
  return isNaN(value) ? null : value;
};
const items = [];
const seen = {};
const tiles = document.querySelectorAll("li.product-item");
for (let i = 0; i < tiles.length; i = i + 1) {
  const tile = tiles[i];
  let link = tile.querySelector("a.product-item-link");
  if (!link) link = tile.querySelector(".product-item-name a");
  if (!link) link = tile.querySelector("a");
  if (!link) continue;
  const name = norm(link.textContent);
  const address = link.href;
  if (!name || !address || seen[address]) continue;
  seen[address] = true;
  const priceEl = tile.querySelector(".price");
  items.push({ name: name, price: norm(priceEl ? priceEl.textContent : ""), address: address });
}
const amountEl = document.querySelector(".toolbar-amount") || document.querySelector(".toolbar");
const amountText = norm(amountEl ? amountEl.textContent : "");
let shownFrom = null;
let shownTo = null;
let totalMatches = null;
const range = /(\\d[\\d,]*)\\s*[\\-\\u2013]\\s*(\\d[\\d,]*)\\s+of\\s+(\\d[\\d,]*)/i.exec(amountText);
if (range) {
  shownFrom = toNumber(range[1]);
  shownTo = toNumber(range[2]);
  totalMatches = toNumber(range[3]);
} else {
  const single = /(\\d[\\d,]*)\\s+Items?/i.exec(amountText);
  if (single) {
    totalMatches = toNumber(single[1]);
    shownFrom = totalMatches > 0 ? 1 : 0;
    shownTo = totalMatches;
  }
}
let nextPage = "";
const nextEl = document.querySelector(".pages a.action.next");
if (nextEl) {
  const href = new URL(nextEl.href);
  nextPage = href.pathname + href.search;
}
const sorterEl = document.querySelector("#sorter, select.sorter-options");
const sorterValue = norm(sorterEl ? sorterEl.value : "");
let sortDirection = null;
const actions = document.querySelectorAll(".toolbar-sorter a, a.sorter-action");
for (let i = 0; i < actions.length; i = i + 1) {
  const label = norm((actions[i].getAttribute("title") || "") + " " + actions[i].textContent);
  if (/set\\s+descending\\s+direction/i.test(label)) { sortDirection = "ascending"; break; }
  if (/set\\s+ascending\\s+direction/i.test(label)) { sortDirection = "descending"; break; }
}
return JSON.stringify({
  sorter_value: sorterValue,
  sort_direction: sortDirection,
  total_matches: totalMatches,
  shown_from: shownFrom,
  shown_to: shownTo,
  amount_text: amountText,
  next_page: nextPage,
  items: items
});
`;
}

export async function run({ department, sort }) {
  const parts = String(department === undefined ? "" : department)
    .split(/\s*[>\/]\s*/)
    .map(norm)
    .filter(function (part) {
      return part !== "";
    });
  if (parts.length === 0) throw new Error("department is required; name it as the department menu prints it.");
  const leaf = parts[parts.length - 1];
  const parents = parts.slice(0, -1).map(slug);
  const order = sort === undefined ? "relevance" : norm(sort).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(SORT_QUERIES, order)) {
    throw new Error(
      "Unknown sort '" + sort + "'; use one of " + Object.keys(SORT_QUERIES).join(", ") + ".",
    );
  }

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
      'No department named "' +
        leaf +
        '" in the store\'s department menu; the top-level departments are: ' +
        top.slice(0, 20).join(", ") +
        ".",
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
      throw new Error(
        'No subdepartment named "' + leaf + '" under "' + parts.slice(0, -1).join(" > ") + '".',
      );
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
      'Several departments are named "' +
        leaf +
        '": ' +
        paths.join(", ") +
        '. Name the parent too, as in "' +
        examples.join('" or "') +
        '".',
    );
  }

  const target = pathOf(matches[0].href);
  const cut = target.indexOf("?");
  const basePath = (cut === -1 ? target : target.slice(0, cut)).split("#")[0];
  const baseQuery = cut === -1 ? "" : target.slice(cut + 1);
  const pieces = [baseQuery, SORT_QUERIES[order]].filter(function (piece) {
    return piece !== "";
  });
  const path = basePath + (pieces.length > 0 ? "?" + pieces.join("&") : "");

  browser.open(path);
  browser.waitFor(
    "document.querySelector('li.product-item') || /can't find products|no products|wish list is empty/i.test(document.body.textContent)",
    { timeoutMs: 15_000 },
  );
  const rawList = browser.exec(listScript());
  const page = typeof rawList === "string" ? JSON.parse(rawList) : rawList;

  const products = (page.items || []).map(function (item, index) {
    return {
      rank: index + 1,
      name: item.name,
      price: item.price,
      address: item.address,
    };
  });

  return {
    department: matches[0].text,
    department_parents: parts.slice(0, -1),
    department_path: path,
    sort: order,
    sorter_value: page.sorter_value,
    sort_direction: page.sort_direction,
    total_matches: page.total_matches,
    shown_from: page.shown_from,
    shown_to: page.shown_to,
    amount_text: page.amount_text,
    next_page: page.next_page,
    products: products,
  };
}

runApi(import.meta.url, meta, run);

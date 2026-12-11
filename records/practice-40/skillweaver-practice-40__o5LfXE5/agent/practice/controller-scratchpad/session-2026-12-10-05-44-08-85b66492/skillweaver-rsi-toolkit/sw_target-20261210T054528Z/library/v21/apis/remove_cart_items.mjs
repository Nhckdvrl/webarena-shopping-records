import { browser, runApi } from "./skillweaver-api.mjs";

export const meta = {
  name: "remove_cart_items",
  description:
    "Delete shopping-cart line items whose title contains a piece of text, matching without regard to case, and return the " +
    "cart afterwards. Useful to leave the cart holding only certain products when it already held others. Only items whose " +
    "title matches are removed; everything else stays untouched. Unexpected but normal: the delete answers with a fresh cart " +
    "page whose message area still shows the earlier 'You added …' notices, so a removal is confirmed by the returned cart " +
    "no longer listing the titles, not by the message text. Calling it with text that matches nothing changes nothing and " +
    "returns the cart unchanged, reporting zero removals.",
  params: {
    title_text: {
      type: "string",
      description: "Text a line item's title must contain to be removed, for example a brand name; every match is removed.",
    },
  },
  returns:
    "{removed: [{name, quantity}], cart: [{name, quantity, variant, subtotal}]} — the items actually deleted, then every " +
    "line item the cart page shows afterwards in cart order.",
  usage_log: [
    "iter_0: the cart held three unrelated items (a table lamp, a coat rack, a lingerie bodysuit) beside the three products " +
      "just added; removing them by title text left exactly the three wanted rows at quantity 1, and each delete answered 200 " +
      "with the row gone from the re-read cart.",
  ],
};

function pageScript(titleText) {
  return `
const wantKey = ${JSON.stringify(String(titleText))}.toLowerCase();
const norm = function (value) {
  return String(value === null || value === undefined ? "" : value).replace(/\\s+/g, " ").trim();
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
    let idField = tr.querySelector('input[name^="cart["]');
    let id = "";
    const nameAttr = idField ? idField.getAttribute("name") : "";
    if (nameAttr) {
      const found = nameAttr.match(/cart\\[(\\d+)\\]/);
      if (found) id = found[1];
    }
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
      id: id,
      name: norm(nameEl ? nameEl.textContent : ""),
      quantity: qtyEl ? Number(qtyEl.value) : null,
      variant: parts.join(" / "),
      subtotal: norm(priceEl ? priceEl.textContent : "")
    });
  }
  return rows;
};
const firstCart = await load("/checkout/cart");
const formKeyEl = firstCart.doc.querySelector('input[name="form_key"]');
const formKey = formKeyEl ? formKeyEl.value : "";
const targets = [];
const rows = readRows(firstCart.doc);
for (let i = 0; i < rows.length; i = i + 1) {
  if (rows[i].id && rows[i].name.toLowerCase().indexOf(wantKey) !== -1) targets.push(rows[i]);
}
const removed = [];
for (let i = 0; i < targets.length; i = i + 1) {
  const target = targets[i];
  const body = new URLSearchParams();
  body.append("form_key", formKey);
  body.append("id", target.id);
  body.append("cart[" + target.id + "][qty]", "0");
  const response = await fetch("/checkout/cart/delete", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });
  const text = await response.text();
  const after = readRows(new DOMParser().parseFromString(text, "text/html"));
  let still = false;
  for (let j = 0; j < after.length; j = j + 1) {
    if (after[j].id === target.id) still = true;
  }
  if (!still) removed.push({ name: target.name, quantity: target.quantity });
}
const finalPage = await load("/checkout/cart");
const cart = readRows(finalPage.doc).map(function (row) {
  return { name: row.name, quantity: row.quantity, variant: row.variant, subtotal: row.subtotal };
});
return JSON.stringify({ removed: removed, cart: cart });
`;
}

export async function run({ title_text }) {
  const text = String(title_text).trim();
  if (text.length === 0) throw new Error("title_text must not be empty");
  browser.open("/");
  const raw = browser.exec(pageScript(text), { timeout: "120s" });
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

runApi(import.meta.url, meta, run);

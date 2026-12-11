# Skill library for http://localhost:7770

Each API below is a script beside this file. Call it from the shell as
`node <this directory>/<name>.mjs --args '<JSON object of its parameters>'`; it drives the agent
browser and prints one JSON line, `{"ok":true,"result":…}` or `{"ok":false,"error":"…"}`.
Where the shell mangles quotes (Windows PowerShell), write the JSON to a file and pass
`--args-file <file>` instead.

## add_products_to_cart(product_names: string, quantity?: number, variant?: string)

Add each named product to the shopping cart at a given quantity, all in one pass over the products, and return the cart as it stands afterwards. Titles are resolved through the store search: an exact title match wins, otherwise the first result whose title contains the whole name is used, so give titles as the search results print them; when a long title finds nothing, it is retried with its first five and then its first three words. Each add posts the product page's own add-to-cart form with its session form key, so the new rows are appended to whatever the cart already holds and no existing row is changed. Unexpected but normal: the add answers with the product page again plus a 'JavaScript seems to be disabled in your browser' notice instead of the cart, and the row is added anyway; judge the outcome by the returned cart, not by that response. When a name matches nothing, nothing is added at all and the call fails with the closest search results, so a half-filled batch cannot happen. A product with a required custom option (for example a Size radio group whose choices are all unselected, such as '12 Ounce (Pack of 1)' and '12 Ounce (Pack of 3)') gets its first listed choice unless `variant` names another; the choice labels are read from the product page's option configuration. Products without options post product, item, form key and quantity alone.

- `product_names` (string): Titles to add, one per line (a semicolon separates them too), written as the search results and product pages print them.
- `quantity` (number, optional): Units of each named product; a whole number of at least 1, default 1.
- `variant` (string, optional): Label of a required custom option to use for every named product that has one, e.g. '12 Ounce (Pack of 1)'; default is that group's first listed choice.

Returns: {added: [{requested, matched, quantity, variant, status}], cart: [{name, quantity, variant, subtotal}]} — one `added` entry per product in the order given: `matched` is the product page actually used, `variant` the chosen option label or an empty string, `status` the HTTP status of the add. `cart` holds every line item the cart page shows afterwards in cart order, where a row's `variant` is the page's own label-and-value pair such as 'Size / 12 Ounce (Pack of 1)'.

Version 1; untested.

Usage log:
- iter_0: product_names 'Stove Top Turkey Stuffing Mix (12 oz Boxes, Pack of 2)' with variant '12 Ounce (Pack of 1)', "Tony Chachere's More Spice Creole Seasoning - 14 oz" and 'Q Mixers Premium Ginger Ale: Real Ingredients & Less Sweet, 6.7 Fl Oz (24 Bottles)', quantity 1: all three matched exactly; each add answered 200 with the product page and the JavaScript-disabled notice; the returned cart then listed exactly those three rows at quantity 1, while three unrelated items the cart already held stayed in place.
- iter_0: the store renders a product's Size radio group with no choice preselected, so without `variant` such a product takes the first listed choice; the caller who needs another one names it.

## read_cart_contents(name_filter?: string)

Open the shopping cart page and return its line items — each title, quantity, chosen option values, unit price and line subtotal — together with the cart totals, in page order. The cart may already hold items from earlier visits, so the list is whatever is there now, not only what the caller added. `name_filter` narrows the list to titles containing a piece of text. Unexpected but normal: the site's header mini-cart always shows 'You have no items in your shopping cart.' even when the cart page below lists items, so emptiness is reported from the line items themselves and that sentence must not be read as the cart being empty. Option values appear as 'Label / value' pairs, for example 'Size / 12 Ounce (Pack of 1)'.

- `name_filter` (string, optional): Text a line item's title must contain, matched without regard to case; leave out to list every item.

Returns: {empty, items: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, order_total}, item_count} — items in page order, `empty` true only when the cart lists no line item at all, and item_count the number of listed items before filtering. `price` and `subtotal` are both read from the row's price cells, so at quantity 1 they are the same figure. Totals hold the currency strings the Summary block shows ('$84.91', '$15.00', '$99.91' in the observed cart) and an empty string for anything the block does not show.

Version 1; tested 1 time(s).

Usage log:
- iter_0: after three products were added, the cart page listed exactly those three rows at quantity 1 each with subtotal $8.49, $7.92 and $68.50, subtotal $84.91, flat-rate shipping $15.00 and order total $99.91; the Stove Top row carried the option value 'Size / 12 Ounce (Pack of 1)'.
- iter_0: the same cart had started with three unrelated items, and the read showed them alongside the new ones — the list is the whole cart, so a caller that needs exactly its own products must compare titles.

## remove_cart_items(title_text: string)

Delete shopping-cart line items whose title contains a piece of text, matching without regard to case, and return the cart afterwards. Useful to leave the cart holding only certain products when it already held others. Only items whose title matches are removed; everything else stays untouched. Unexpected but normal: the delete answers with a fresh cart page whose message area still shows the earlier 'You added …' notices, so a removal is confirmed by the returned cart no longer listing the titles, not by the message text. Calling it with text that matches nothing changes nothing and returns the cart unchanged, reporting zero removals.

- `title_text` (string): Text a line item's title must contain to be removed, for example a brand name; every match is removed.

Returns: {removed: [{name, quantity}], cart: [{name, quantity, variant, subtotal}]} — the items actually deleted, then every line item the cart page shows afterwards in cart order.

Version 1; untested.

Usage log:
- iter_0: the cart held three unrelated items (a table lamp, a coat rack, a lingerie bodysuit) beside the three products just added; removing them by title text left exactly the three wanted rows at quantity 1, and each delete answered 200 with the row gone from the re-read cart.

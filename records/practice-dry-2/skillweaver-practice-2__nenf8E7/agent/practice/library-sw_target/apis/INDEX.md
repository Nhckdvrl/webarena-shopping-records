# Skill library for http://localhost:7770

Each API below is a script beside this file. Call it from the shell as
`node <this directory>/<name>.mjs --args '<JSON object of its parameters>'`; it drives the agent
browser and prints one JSON line, `{"ok":true,"result":…}` or `{"ok":false,"error":"…"}`.
Where the shell mangles quotes (Windows PowerShell), write the JSON to a file and pass
`--args-file <file>` instead.

## add_cheapest_products(keyword: string, count?: number, max_price?: number)

Add the cheapest few products matching a keyword to the shopping cart in one call. The store's search is opened sorted by price ascending (product_list_order=price&product_list_dir=asc) with a large page size, and further result pages are read in that same order until enough products are collected; an optional price ceiling is applied to the products read. Because the store offers no price facet, the ceiling is applied here rather than on the site, which is sound because the listing is cheapest-first: every product kept is cheaper than every product dropped. Products that tie on price are taken in the store's order, so which of two equally cheap products is added is the store's choice, not the caller's. Each product is added from its own product page, which supplies the store's product id and form key; a configurable product is added with the first value of each of its required option groups (colour, size and so on), since the store refuses an add that leaves them out with "The product's required option(s) weren't entered." Those defaults can decide the variant and its price. The cart page is read once at the end and the call throws, naming the products it could not confirm, when the cart does not list every product it added. A keyword with fewer matching products than asked for is an error rather than a partial cart.

- `keyword` (string): Words to search for, as a shopper would type them.
- `count` (number, optional): How many of the cheapest matches to add; 1 when left out.
- `max_price` (number, optional): Highest price a product may have to be added, inclusive, in the store's currency.

Returns: An object {keyword, count, max_price, added, cart_items, cart_subtotal}: added is an array of {name, price} in the order they were added (price as a number read from the listing card), cart_items the product names the cart page lists afterwards, and cart_subtotal the subtotal amount the cart totals show (null when the page shows none).

Version 1; untested.

Usage log:
- iter_0: done by hand before this API existed; 'stuffing' sorted by price ascending put $4.99, $4.99, $5.00, $5.47, $6.13 and $6.28 at the top of the results, the two $4.99 products were the two cheapest under $15, and after adding both the cart subtotal rose from $355.41 to $360.40; this API follows that procedure.

## add_product_to_cart(product_name: string, quantity?: number)

Add one product to the shopping cart, named as the store shows it, and report the cart afterwards. The product is found through the store's own search (the best-matching card on the first result page wins; card names are truncated, so a name that starts with the words given counts), its product page is opened, and that page's product id, form key and required options are posted to the store's add-to-cart endpoint. A configurable product needs its options: posted without them the store answers "The product's required option(s) weren't entered." and adds nothing, so this API sends the first value of every required option group the page renders as options[<number>] radios or selects (colour, size and so on). Those first values are the store's own defaults and can decide the variant and its price; a caller that cares about the variant must choose it on the page instead. The add is confirmed by reading /checkout/cart/; when the product's name is not among the cart's lines the API throws with the store's message, since nothing sensible is left to try. A product already in the cart gains another unit instead of a second line.

- `product_name` (string): The product's name as the store lists it, or enough of its beginning to be recognised.
- `quantity` (number, optional): How many to add; 1 when left out.

Returns: An object {product, chosen_options, cart_items, cart_subtotal}: product is the full name shown on the product page, chosen_options the {field, value} pairs sent for its required options ([] for a simple product), cart_items the names the cart page lists after the add, and cart_subtotal the subtotal amount the cart totals show (null when the page shows none).

Version 1; untested.

Usage log:
- iter_0: done by hand before this API existed; the configurable 'Summer Bikini Sets for Women Funky Digital Print Swimsuit...' first failed with "The product's required option(s) weren't entered.", then was posted with the first Color and Size option values and the cart page listed it at $4.99; this API follows that procedure.
- iter_0: done by hand before this API existed; the simple '20 g Skin Soothing Cream Body Soothing Cream- Anti-Stuffing Cream...' answered HTTP 200 to the add and appeared in the cart at $4.99.

## search_products_by_price(keyword: string, category?: string, max_price?: number, min_price?: number, sort_direction?: string)

Search the store's catalogue and return every matching product with its price, ordered by price, optionally narrowed to one category and limited to a price range. A category is named the way the store labels it ('Grocery & Gourmet Food'), not by id: the search page's layered navigation lists one link per category reading like 'Grocery & Gourmet Food 252item', the trailing item count is stripped, and the label is matched case-insensitively — exact first, then a label starting with the name, then a label merely containing it. The id from that link, never a guessed one, is then carried as cat= on every listing request. A name that matches no category throws with the labels the search does offer, and a search with no results at all says so, since nothing else can be tried. Only one category can be applied, and the categories of a search add up to its uncategorised total. The store's search page offers no price facet, so the price bounds are applied here to the whole result set: every result page is read (product_list_limit 36, following p= until the toolbar's own 'of <n>' total is reached or a page comes back short), so a range is exact in either sort direction. Ordering is the store's own product_list_order=price with product_list_dir=asc or desc; products that tie keep the order the store returned them in. Two store quirks matter to a caller reading counts: a page's DOM can hold more .product-item elements than the products per page asked for (36 asked, 39 matched), so products are deduplicated by their product page path and the toolbar total, not the card count, is the result set's size; and prices are the exact decimals in each finalPrice span's data-price-amount attribute, with the rendered text ('$4.99' becomes 4.99, commas dropped) only as a fallback. A card whose price cannot be read is left out. Search is a substring match on product names, so unrelated products can match a keyword. A keyword with no matches returns an empty list instead of failing.

- `keyword` (string): Words to search for, as a shopper would type them.
- `category` (string, optional): One category to narrow to, named as the store labels it; case-insensitive, and its trailing item count may be included or left out. Left out, every category is searched.
- `max_price` (number, optional): Highest price to keep, inclusive, in the store's currency.
- `min_price` (number, optional): Lowest price to keep, inclusive, in the store's currency.
- `sort_direction` (string, optional): "asc" (the default) for cheapest first, "desc" for most expensive first.

Returns: An object {keyword, category, sort_direction, max_price, min_price, reported_total, total_matched, returned, products}: category is the facet label the name resolved to (null when none was asked for), reported_total the size the list's toolbar announced (null when it showed none), total_matched counts the distinct products read, returned counts those the price bounds kept, and products is an array of {name, price, product_path} in price order, product_path being the site-relative page of the product.

Version 2; untested.

Usage log:
- iter_0: done by hand before this API existed; keyword 'stuffing' ordered cheapest first held 288 products over 8 result pages at 36 per page, 100 of them at or below $15, the cheapest prices being 4.99, 4.99, 5.00, 5.47, 6.13, 6.28; this API follows that procedure.
- iter_1: keyword 'stuffing', category 'Grocery & Gourmet Food', max_price 15, ascending: the facet link read 'Grocery & Gourmet Food 252item' (cat=14, the same order and page size carried through), and the category listing held 252 distinct products over 8 pages at 39 cards per full page (3 on the last), 67 of them at or below $15 from $5.00 to $14.99 with the next product at $15.99; data-price-amount and the rendered $ text agreed on all 252, and the toolbar's 'of 252' matched the distinct count. The earlier hand count of 288 and 100 over-budget items for the same keyword is superseded: it counted cards, and pages carry more cards than the products the toolbar counts (the uncategorised search itself reports 415).
- iter_1 fix_1: the checker rejected the version above because its first browser call was browser.open(listingPath(...)), a computed path; that call is now written inline as browser.open("/catalogsearch/result/index/?q=" + …). Nothing else changed — same parameters, returns and behaviour — and the API is still untested in a run.

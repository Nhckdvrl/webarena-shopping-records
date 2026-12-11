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

## find_cheapest_products(keyword: string, count: number)

Search the catalog for a keyword, order the matches by price from lowest to highest, and open the first `count` products to return each one's title, price, rating, review count and product-page address in that price order. The store sorts server-side, so the store's own order is trusted and the products are reported as it lists them: the first page of an ascending search holds the cheapest matches, and reading its first `count` tiles is enough while `count` stays within a page (the store shows 12 results per page by default). Unexpected but normal: a keyword match is not confined to product titles — a search for 'tea' listed a summer sundress at $0.48 and a candy tote bag at $1.02 whose titles never show the word — so the cheapest products for a keyword can come from unrelated departments, and that is what the store's own sorted list reports. The ascending order needs both product_list_order=price and product_list_dir=asc; the order parameter alone lists the most expensive first. A product with reviews reports its score as a percentage of 100 (the rating element's title reads '24%', which is 1.2 of 5 stars) beside a line such as '10 Reviews', while a product without reviews has no rating element and the line reads 'Be the first to review this product', giving a null rating and 0 reviews. The rating element's own title attribute is used because the reviews summary block's text also contains a piece of the page's inline script. A result page can list the same product twice; duplicates are dropped by address.

- `keyword` (string): Words to search for, as a shopper would type them into the header search box.
- `count` (number): How many of the cheapest products to open and report; a whole number of at least 1, at most one result page.

Returns: {keyword, total_matches, amount_text, cheapest: [{rank, name, price, rating_percent, rating_stars, review_count, reviews_summary, address}]} — `total_matches` is the whole match count the toolbar states, `amount_text` its sentence ('Items 1-12 of 3101'); `cheapest` holds `count` entries in ascending price order with rank 1 the cheapest, `name` and `price` read from each product page (price as the currency string, e.g. '$0.48'), `rating_percent` null when the product has no reviews, `rating_stars` that percentage over 20 to one decimal place, `review_count` 0 for a product the page invites the first review of, `reviews_summary` the reviews line's own words and `address` the absolute URL of the product page read.

Version 1; untested.

Usage log:
- iter_2: keyword 'tea' with count 3 returned F_Gotal Women Summer Sundress at $0.48 (24 %, 1.2 stars, 10 reviews), UOFOCO Summer Dress at $0.99 and Save The Bees Candy Tote Bag at $1.02, the last two with no rating and 0 reviews; the search reported 'Items 1-12 of 3101' and the first tile of the ascending list was the cheapest product, so the first three tiles were the three cheapest.
- iter_2: sorting the same search by relevance began at $69.00 and with product_list_order=price alone at $4,930.00, so the ascending order really is product_list_order=price together with product_list_dir=asc.

## list_department_products(department: string, sort?: string)

Browse one department of the store and return the products of its first page in the order asked for, with each product's title, price and product-page address. The department is named as the home page's department menu prints it and is resolved to the menu's own link: the store opens the home page, reads the menu's links, and takes the menu entry whose text matches the name exactly, preferring the shallowest such entry; a subdepartment is narrowed by naming its parent first, as in 'Electronics > Headphones', because the menu prints only the leaf name and different departments can share one ('Accessories' is listed under both Camera & Photo and Security & Surveillance). A name that matches no menu entry fails with the top-level departments the menu offers, and one that matches several departments of the same depth fails listing their paths, so the caller corrects the argument instead of browsing the wrong department. Unexpected but normal: a department page behaves exactly like a search result page — the order is the category address plus product_list_order and product_list_dir, so the cheapest first needs both parameters and the order parameter alone lists the most expensive first; the toolbar states the page's range and the department's whole total ('Items 1-12 of 14539' for Electronics) and the store shows twelve tiles per page; the page's Sort By toolbar reports the order it applied, its direction link offering 'Set Descending Direction' while the page runs ascending and 'Set Ascending Direction' while it runs descending, so `sort_direction` is read from that offer rather than assumed; and prices are the currency strings the tiles print ('$0.01', '$1.17'), many products sharing one price, in which case the store's own order breaks the tie and the reported order stays non-decreasing in price but is otherwise its own. Tiles are de-duplicated by address, keeping the first. Only the first page is read; `next_page` holds the path of the store's own next-page link when the toolbar offers one.

- `department` (string): Department name as the home page's department menu prints it, for example 'Electronics' or 'Home & Kitchen'; narrow a subdepartment by naming its parent too, separated by '>' or '/', as in 'Electronics > Headphones'.
- `sort` (string, optional): One of 'relevance' (the default, no order parameter), 'price_low', 'price_high' or 'name'. 'price_low' sends product_list_order=price with product_list_dir=asc and lists the department's cheapest products first; 'price_high' sends product_list_order=price alone, which the store treats as most expensive first; 'name' sends product_list_order=name.

Returns: {department, department_parents, department_path, sort, sorter_value, sort_direction, total_matches, shown_from, shown_to, amount_text, next_page, products: [{rank, name, price, address}]} — `department` is the menu label that was resolved, `department_parents` the parent names given for a subdepartment (empty for a top-level one), `department_path` the site-relative address actually opened including the order query, `sorter_value` the page's own sorter selection (the order key it reports, e.g. 'price'), `sort_direction` 'ascending' or 'descending' as the page's direction link says, or null when it offers neither, `total_matches` the department's whole product count from the toolbar, `shown_from`/`shown_to` the range of the page read, `amount_text` the toolbar sentence all three were read from, and `next_page` a site-relative path to the following page or an empty string. `products` holds every tile of the page in page order, rank 1 the first, `price` the currency string the tile shows and `address` the product page's absolute URL; it is empty when the department shows no product.

Version 1; untested.

Usage log:
- iter_4: department 'Electronics' with sort 'price_low' resolved to /electronics.html, since the home page's department menu lists 'Electronics' there and no other entry carries that text; the page reported 'Items 1-12 of 14539', its sorter select read 'price', its direction link offered 'Set Descending Direction' (so ascending), and the twelve tiles ran non-decreasing from $0.01 four times, then $0.14, $0.70, $0.99 twice, $1.09, $1.14 twice and $1.17 — the cheapest-first order the caller asked for.
- iter_4: the menu prints leaf names only, so one name can belong to several departments — 'Accessories' is a subdepartment of both 'Camera & Photo' (/electronics/camera-photo/accessories.html) and 'Security & Surveillance' (/electronics/security-surveillance/accessories.html) — and the parent name is what tells them apart.

## read_cart_contents(name_filter?: string)

Open the shopping cart page and return its line items — each title, quantity, chosen option values, unit price and line subtotal — together with the cart totals, in page order. The cart may already hold items from earlier visits, so the list is whatever is there now, not only what the caller added. `name_filter` narrows the list to titles containing a piece of text. Unexpected but normal: the site's header mini-cart always shows 'You have no items in your shopping cart.' even when the cart page below lists items, so emptiness is reported from the line items themselves and that sentence must not be read as the cart being empty. Option values appear as 'Label / value' pairs, for example 'Size / 12 Ounce (Pack of 1)'.

- `name_filter` (string, optional): Text a line item's title must contain, matched without regard to case; leave out to list every item.

Returns: {empty, items: [{name, quantity, variant, price, subtotal}], totals: {subtotal, shipping, order_total}, item_count} — items in page order, `empty` true only when the cart lists no line item at all, and item_count the number of listed items before filtering. `price` and `subtotal` are both read from the row's price cells, so at quantity 1 they are the same figure. Totals hold the currency strings the Summary block shows ('$84.91', '$15.00', '$99.91' in the observed cart) and an empty string for anything the block does not show.

Version 1; tested 1 time(s).

Usage log:
- iter_0: after three products were added, the cart page listed exactly those three rows at quantity 1 each with subtotal $8.49, $7.92 and $68.50, subtotal $84.91, flat-rate shipping $15.00 and order total $99.91; the Stove Top row carried the option value 'Size / 12 Ounce (Pack of 1)'.
- iter_0: the same cart had started with three unrelated items, and the read showed them alongside the new ones — the list is the whole cart, so a caller that needs exactly its own products must compare titles.

## read_product_details(product_title: string)

Open one product's page and return its title, price, rating and number of reviews, with the address of the page that was read. The product is named by a human title and resolved through the store search: an exact title match wins, otherwise the first result whose title contains the whole name, otherwise the first result whose title the name contains; when nothing matches, the call fails naming the closest titles so the caller can correct the argument instead of reading the wrong product. Unexpected but normal: a product with reviews reports its score as a percentage of 100 — a rating element whose title attribute reads '24%', which is 1.2 of 5 stars — beside a reviews action line reading '10 Reviews'; a product without reviews has no rating element and that line reads 'Be the first to review this product', so its rating is null and its review count 0. The reviews summary block also carries a piece of the page's inline JavaScript ('Rating: 24 % of 100 var elem…style.width = '24%''), so the percentage is taken from the rating element's title attribute and the count read out of the reviews action line with a pattern; `reviews_summary` holds only that line's own words, not the script. A search result can list the same product twice; the first tile is the one opened.

- `product_title` (string): Title of the product as the search results and product pages print it; a few distinctive words of it are enough when they single one product out.

Returns: {name, price, rating_percent, rating_stars, review_count, has_reviews, reviews_summary, address} — `name` and `price` are read from the product page itself (price as the currency string the page shows, e.g. '$0.48'); `rating_percent` is the score on a 0–100 scale and null when the product has no reviews; `rating_stars` is that percentage over 20 rounded to one decimal place (24 gives 1.2) and null likewise; `review_count` is the number of reviews, 0 when the page says 'Be the first to review this product'; `address` is the absolute URL of the product page actually read, so a redirecting result is reported by where it landed.

Version 1; tested 1 time(s).

Usage log:
- iter_2: product_title 'F_Gotal Women Summer Sundress Boho Plain Midi Dress High Waist Empire Lace Dress Hollow Out 3/4 Sleeve Swing Sundress' resolved by exact title match and returned price $0.48, rating_percent 24 (1.2 stars) and review_count 10 from the reviews line '10 Reviews Add Your Review'.
- iter_2: 'UOFOCO Summer Dress Fashion Womens Mini Dress Sexy Bodycon Short Sleeve Party Business Style Pencil' and 'Save The Bees Candy Tote Bag Sugar Fruit Basket Food Snack Handbag For Halloween Holiday Party' returned $0.99 and $1.02 with no rating element, reviews_summary 'Be the first to review this product' and review_count 0.
- iter_2: the summary block's raw text contained the inline script of the rating widget beside the words 'Rating: 24 % of 100' and '10 Reviews', so the title attribute of the rating element and a pattern on the reviews line were used instead of the raw text.

## remove_cart_items(title_text: string)

Delete shopping-cart line items whose title contains a piece of text, matching without regard to case, and return the cart afterwards. Useful to leave the cart holding only certain products when it already held others. Only items whose title matches are removed; everything else stays untouched. Unexpected but normal: the delete answers with a fresh cart page whose message area still shows the earlier 'You added …' notices, so a removal is confirmed by the returned cart no longer listing the titles, not by the message text. Calling it with text that matches nothing changes nothing and returns the cart unchanged, reporting zero removals.

- `title_text` (string): Text a line item's title must contain to be removed, for example a brand name; every match is removed.

Returns: {removed: [{name, quantity}], cart: [{name, quantity, variant, subtotal}]} — the items actually deleted, then every line item the cart page shows afterwards in cart order.

Version 1; untested.

Usage log:
- iter_0: the cart held three unrelated items (a table lamp, a coat rack, a lingerie bodysuit) beside the three products just added; removing them by title text left exactly the three wanted rows at quantity 1, and each delete answered 200 with the row gone from the re-read cart.

## search_products_by_keyword(keyword: string, sort?: string)

Search the catalog for a keyword and return the products of the first result page in the order the store lists them, with each product's title, price and product-page address. `sort` picks the order. Unexpected but normal: a keyword match is not confined to product titles — a search for 'tea' reported 'Items 1-12 of 3101' and its cheapest page held a summer sundress, a dress, a tote bag and a pair of wedge sandals whose titles never show the word — so a price-ordered list can begin with products from unrelated departments, and the results are reported as the store lists them rather than filtered by the keyword. The price order runs cheapest first only with product_list_dir=asc; product_list_order=price alone lists the most expensive first, and relevance order is not price order (the same 'tea' search began at $69.00 by relevance, at $4,930.00 with price alone and at $0.48 with price plus the ascending direction). One product can be listed by two tiles on a page, so results are de-duplicated by address, keeping the first. Only the first page is read; `next_page` holds the path of the store's own next-page link when the toolbar offers one.

- `keyword` (string): Words to search for, as a shopper would type them into the header search box.
- `sort` (string, optional): One of 'relevance' (the default, no order parameter), 'price_low', 'price_high' or 'name'. 'price_low' sends product_list_order=price with product_list_dir=asc, 'price_high' sends product_list_order=price alone, which the store treats as most expensive first, and 'name' sends product_list_order=name.

Returns: {keyword, sort, total_matches, shown_from, shown_to, amount_text, next_page, products: [{name, price, address}]} — total_matches is the whole match count the toolbar states (3101 for 'tea') and shown_from/shown_to the range of the current page; amount_text is the toolbar sentence both were read from; next_page is a site-relative path to the following result page, or an empty string when there is none; `price` is the currency string the tile shows ('$0.48') and `address` the product page's absolute URL. `products` is empty when nothing matched.

Version 1; untested.

Usage log:
- iter_2: keyword 'tea' with sort 'price_low' listed 12 products on a list of 3,101 matches ('Items 1-12 of 3101'), in non-decreasing price order from $0.48 and $0.99 to $1.02 and $1.32; the tile prices and titles matched the search page the caller was looking at.
- iter_2: the same search with sort 'relevance' began at $69.00, $11.80 and $32.98; with sort 'price_high' it began at $4,930.00, $4,639.67 and $4,400.00 — so product_list_order=price alone is the descending direction and 'price_low' needs product_list_dir=asc. Each of the three orders still reported 'Items 1-12 of 3101'.
- iter_2: the match is not a title filter — the 'tea' search's cheapest page held a sundress, a dress, a candy tote bag, wedge sandals and sneakers while 'Honest Tea Organic Fair Trade Half Tea & Half Lemonade' sat fourth at $1.32, so a price-ordered head of the list holds products from other departments.

# One Stop Market

A Magento-based general-merchandise store with a "Product Showcases" home page of featured products, a department menu, a header search box, and a cart and account area in the header. Customers find a product by searching or browsing a department, open its product page, choose any variant options, add it to a persistent server-side shopping cart, and then review or edit that cart before checkout. Pages are server-rendered.

## Catalog search

The header search box submits to the search results address, which also accepts a `q` query parameter holding the words to look for. Matching is a substring match over product titles, so a few distinctive words of a title find it, and two different phrasings of the same title can lead to the same product. Each result is a product tile whose link text is the product's full title and whose target is the product page; the same product can appear more than once in one result list, so titles are best de-duplicated by their link. The department menu on the home page (Beauty & Personal Care, Sports & Outdoors, Clothing, Shoes & Jewelry, Home & Kitchen, Office Products, Tools & Home Improvement, Health & Household, Patio, Lawn & Garden, Electronics, Cell Phones & Accessories, Video Games, Grocery & Gourmet Food) offers category browsing as an alternative to search.

A search for the word "tea" reported "Items 1-12 of 3101", so that term alone matches most of the catalog and a keyword does not reliably confine the results to products of the kind searched for: the same list held a sundress, dresses, a candy tote bag, wedge sandals and sneakers beside the teas, and the four cheapest matches contained none of the obvious teas. A keyword search is a way to reach a product whose title is known; it is not a reliable department filter, and a price order taken from it ranges over the whole catalog.

The results page is twelve products to a page and states its range and total in a toolbar-amount sentence, for example "Items 1-12 of 3101", with a pager offering the following pages as a next-page link. It is ordered by relevance until an order is asked for, and the toolbar shows a Sort By choice of Product Name, Price and Relevance together with a "Set Descending Direction" link that flips the order.

## Ordering the search results

The order lives in the query string, as `product_list_order` with a value of `name`, `price` or `relevance`, and the direction as `product_list_dir` with `asc` or `desc`. Only `product_list_order=price` together with `product_list_dir=asc` gives cheapest first: the order parameter on its own lists the most expensive products first. The three orders of one "tea" search differed exactly this way — the plain relevance list began at $69.00, $11.80 and $32.98, `product_list_order=price` alone began at $4,930.00, $4,639.67 and $4,400.00, and `product_list_order=price&product_list_dir=asc` began at $0.48, $0.99, $1.02 and $1.32 — while all three still reported the same total of 3,101 matches. The ascending list is therefore non-decreasing in price across a page, and its first tiles are the cheapest matches of the whole result set, not only of that page. Each tile shows the product's title, price with a currency sign and image, and no rating.

## Department browsing

The department menu is a tree of links, one address per department, keyed by the department's name in lower case with hyphens for spaces: a top-level department is a page at the site root such as `/electronics.html`, and a subdepartment hangs beneath its parent's path, as in `/electronics/home-audio.html`, `/electronics/home-audio/speakers.html`, `/electronics/camera-photo/digital-cameras.html` and `/electronics/computers-accessories.html`. The Electronics department alone runs from `/electronics.html` into the branches Home Audio, Video Projectors, Accessories & Supplies, Television & Video, Camera & Photo, Computers & Accessories, Headphones, Portable Audio & Video, Security & Surveillance, Power Accessories, Car & Vehicle Electronics, Wearable Technology and GPS, Finders & Accessories.

The menu prints a department's own name only, not its parent's, so one label can belong to more than one department: "Accessories" is listed both under Camera & Photo (`/electronics/camera-photo/accessories.html`) and under Security & Surveillance (`/electronics/security-surveillance/accessories.html`), and the parent path is what tells them apart. A department page is the same product list as a search result page and takes the same order parameters, so the department's whole catalog can be read in an order the same way, including the price order with `product_list_order=price&product_list_dir=asc`. Electronics reports "Items 1-12 of 14539" and lists twelve products a page, so a department fills many pages while its first page already holds its cheapest products once the ascending order is applied; observed there, the twelve first tiles ran from $0.01 four times over to $1.17 with no rating shown on the tiles. A department page states its own sort state in its toolbar: the Sort By select carries the order key the page applied (`price` for a price order) and the direction link offers the opposite of the current direction — "Set Descending Direction" while the page is ascending and "Set Ascending Direction" while it is descending — which is how the applied direction is confirmed rather than assumed. The home page's featured products and its department menu are the entry points to browsing; every department address is reachable from that menu, and a department page carries the same toolbar, pager, sort controls and product tiles as a search result page.

## Product pages

A product page has a readable address ending in `.html`, formed from the product title, for example `/stove-top-turkey-stuffing-mix-12-oz-boxes-pack-of-2.html`. The page shows the title, the price with a currency sign, a description and specification block, and an add-to-cart form identified by the id `product_addtocart_form`.

That form posts to a cart-add address that carries a `uenc` path segment encoding the referring page and the product identifier inside the path. Its hidden fields hold the product identifier, a session form key, and any selected custom option values; a visible quantity field is present and defaults to 1, and the form has a submit button. Products whose titles end in a multi-pack description are ordinary products with no options to choose.

Some products carry a Size choice offered as a group of radio buttons named after the option's internal option number, and those buttons are marked required in the page. No choice is selected when such a page loads, and the choice labels are not in the visible markup: the page's price-option configuration lists them together with their internal values (for example "12 Ounce (Pack of 1)" and "12 Ounce (Pack of 3)"). A product with such a choice therefore needs one value supplied with the add.

## Ratings and reviews

The reviews area of a product page reports a reviewed product's score as a percentage of 100, held in the title attribute of the rating element, and its review count in the reviews action line beneath it, for example a rating element reading "24%" beside "10 Reviews Add Your Review". The percentage is not a star count: 24 is about 1.2 of 5 stars. A product nobody has reviewed has no rating element at all, and its reviews action line reads "Be the first to review this product" instead of a count, so a product's number of reviews is 0 rather than absent while its rating is simply unknown. The text of the whole reviews summary block cannot be read as a score, because it also carries a fragment of the page's inline script that sets the rating bar's width, so the percentage is taken from the element's title attribute and the count from the action line.

## Shopping cart

The cart page is at `/checkout/cart`. After any add it greets the visitor with one "You added … to your shopping cart" notice per product; those notices stay on later cart pages even after the items they mention are removed, so they are not a record of the cart's current contents. Below them comes a Summary block giving the Subtotal, a flat-rate Shipping estimate and the Order Total, and then the line-item table.

Each line item shows the product title, any chosen options as a label and value pair (for example "Size" and "12 Ounce (Pack of 1)"), the unit price, an editable quantity field whose name encodes the line item's own cart number, the line subtotal, and the actions Move to Wishlist, Edit and Remove item. Observed on the cart page: three items at $8.49, $7.92 and $68.50 gave a subtotal of $84.91, shipping of $15.00 and an order total of $99.91, so the subtotal is the sum of the line subtotals and the order total is the subtotal plus shipping.

The cart is kept server-side for the browsing session, so a session may already hold items added earlier, including products the current task never asked for; adding a product appends a row beside whatever is there instead of replacing it. The header's mini-cart widget is a static element: it still read "You have no items in your shopping cart." while the cart page below it listed three items, so only the cart page's line items show what the cart holds.

## Adding to the cart

Posting a product page's own form fields to that form's action address adds the product at the given quantity with the chosen options. The answer is not the cart: the store responds with the product page again, together with a "JavaScript seems to be disabled in your browser" notice, and the product has nonetheless been added — the outcome is read from the cart page afterwards. Because the form carries a form key bound to the browsing session, an add that omits it, or omits a required option value, is rejected and nothing reaches the cart. Several products can be added in one pass by posting each product's form in turn.

## Changing and removing cart items

A cart row's quantity can be changed in the cart page's own form, and a row is removed by posting to `/checkout/cart/delete` with the session form key, the line item's cart number and that line's quantity field set to 0. A successful removal answers with the cart page, the row gone; the "You added …" notices from earlier adds are still shown there. Removing the last row leaves the cart empty.

## Account area

The header offers My Account, My Wish List and Sign Out, and each cart row offers Move to Wishlist and Edit beside Remove item. These belong to the customer account area rather than to anonymous shopping.

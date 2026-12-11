# One Stop Market

A Magento-based general-merchandise store with a "Product Showcases" home page of featured products, a department menu, a header search box, and a cart and account area in the header. Customers find a product by searching or browsing a department, open its product page, choose any variant options, add it to a persistent server-side shopping cart, and then review or edit that cart before checkout. Pages are server-rendered.

## Catalog search

The header search box submits to the search results address, which also accepts a `q` query parameter holding the words to look for. Matching is a substring match over product titles, so a few distinctive words of a title find it, and two different phrasings of the same title can lead to the same product. Each result is a product tile whose link text is the product's full title and whose target is the product page; the same product can appear more than once in one result list, so titles are best de-duplicated by their link. The department menu on the home page (Beauty & Personal Care, Sports & Outdoors, Clothing, Shoes & Jewelry, Home & Kitchen, Office Products, Tools & Home Improvement, Health & Household, Patio, Lawn & Garden, Electronics, Cell Phones & Accessories, Video Games, Grocery & Gourmet Food) offers category browsing as an alternative to search.

## Product pages

A product page has a readable address ending in `.html`, formed from the product title, for example `/stove-top-turkey-stuffing-mix-12-oz-boxes-pack-of-2.html`. The page shows the title, the price with a currency sign, a description and specification block, and an add-to-cart form identified by the id `product_addtocart_form`.

That form posts to a cart-add address that carries a `uenc` path segment encoding the referring page and the product identifier inside the path. Its hidden fields hold the product identifier, a session form key, and any selected custom option values; a visible quantity field is present and defaults to 1, and the form has a submit button. Products whose titles end in a multi-pack description are ordinary products with no options to choose.

Some products carry a Size choice offered as a group of radio buttons named after the option's internal option number, and those buttons are marked required in the page. No choice is selected when such a page loads, and the choice labels are not in the visible markup: the page's price-option configuration lists them together with their internal values (for example "12 Ounce (Pack of 1)" and "12 Ounce (Pack of 3)"). A product with such a choice therefore needs one value supplied with the add.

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

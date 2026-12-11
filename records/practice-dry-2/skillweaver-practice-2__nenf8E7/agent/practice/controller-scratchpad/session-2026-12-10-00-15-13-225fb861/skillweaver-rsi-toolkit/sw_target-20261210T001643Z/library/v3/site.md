# One Stop Market

The storefront's home page is a product showcase with the shop's category tree in the main menu, a
"My Cart" link in the header and a single search box. A customer session is already open in this
browser — the header offers "My Account", "My Wish List" and "Sign Out" — and the cart persists
between visits as server-side state.

## Search

The header holds one search field (named `q`, placeholder "Search entire store here...") in a form
that submits to `/catalogsearch/result/`. Submitting reloads onto
`/catalogsearch/result/?q=<term>`, titled "Search results for: '<term>'". The match is a substring
match on product names, so a keyword also returns products that merely contain the word somewhere in
a long name (searching "stuffing" turns up a skin cream and a bikini as well as actual stuffing). A
term with no match shows "Your search returned no results."

The result count is the toolbar's "Items 1-36 of <n>" line, which states the whole result set, not
the page: "stuffing" reports 415 products while its first page holds 36.

## Search results page

`/catalogsearch/result/index/` carries the query and the listing state in its query string, so a
listing can be shaped by URL and shared:

- `q` — the keyword.
- `product_list_order` — `relevance` (the default), `name` or `price`; these are the values the
  toolbar's sorter offers.
- `product_list_dir` — `asc` or `desc`, applied to the chosen order; ordering by price ascending
  puts the cheapest match first.
- `product_list_limit` — products per page; the toolbar's limiter accepts the larger values and 36
  is honoured, which cuts the number of pages to walk.
- `p` — the page number.
- `cat` — one category id, added when a category facet is applied.

Each product is a card holding the name link, the final price, the rating, and an add-to-cart form
whose hidden `product` input is the store's product id. Cards truncate long names; the product page
shows them in full. A common keyword can match hundreds of products over many pages, so a listing
must be paged through, not judged from its first page.

The price of a card is a span carrying both `data-price-type="finalPrice"` and
`data-price-amount` (the exact decimal, `16` for $16.00), inside a `price-wrapper` `span.price`
showing the rendered "$16.00". The attribute is the dependable source: the rendered text adds a
currency sign and thousands separators and is rounded to two decimals.

A page's DOM holds **more `.product-item` elements than the number of products the toolbar counts**:
asking for 36 products per page returned pages with 39 such elements each and a last page of 3, so
276 cards covered the 252 products the toolbar reported. Deduplicating the cards by product page path
— not by counting elements — is what reconciles the two, and it is also what a paged walk needs to
avoid repeating products across pages. Following `p=` up to the page whose card count drops below the
requested limit is the end condition: "stuffing" in one category took 8 pages for 252 products.

### Filtering

The sidebar's layered navigation ("Shop By" → "Shopping Options") lists **Category only**: one entry
per category with a count, each linking to the same search with `cat=<id>`. There is **no price
facet and no other attribute filter anywhere on the store**, so a price bound cannot be applied by
the site. Any price filter has to be applied to the parsed cards, which is sound when the listing is
already sorted by price ascending — but not when it is unsorted or relevance-ordered. Because both
directions can be walked completely, an exact price range can also be taken from the full result set.

A facet entry's text runs the label straight into its count, e.g. `Grocery & Gourmet Food 252item`
or `Sports & Outdoors 1 item`, so the label must be separated from the trailing count to be matched
by name. The links keep the listing state (`q`, `product_list_order`, `product_list_dir`,
`product_list_limit`) and only add `cat`, so applying a category does not disturb the sort. The
categories of "stuffing" add up to the uncategorised total — 12 Beauty & Personal Care, 1 Sports &
Outdoors, 18 Clothing, Shoes & Jewelry, 124 Home & Kitchen, 1 Health & Household, 1 Patio, Lawn &
Garden, 5 Electronics, 1 Video Games, 252 Grocery & Gourmet Food = 415 — so a search belongs to
exactly one category and these counts are the per-category result totals. Visible ids at the time of
writing: `cat=3` Beauty & Personal Care, `4` Sports & Outdoors, `5` Clothing, Shoes & Jewelry, `6`
Home & Kitchen, `9` Health & Household, `10` Patio, Lawn & Garden, `11` Electronics, `13` Video Games,
`14` Grocery & Gourmet Food; an id is the site's business, so it should be read from the facet rather
than assumed.

### Sorting

Changing the toolbar sorter navigates to the same listing with `product_list_order` set, and the
reloaded page shows the chosen value. Sorting by price ascending is the dependable way to find the
cheapest matches, and because equal prices keep the store's own order among themselves, a tie at the
lowest price is normal: two or more products can each be "the cheapest", and any of them satisfies a
request for one cheapest product. Sorted listings are strictly ordered but not richly priced: the
"stuffing" category ran from $5.00 to $272.99 with no product at exactly $15.00, so a $15 cut fell
between four products at $14.99 and the next at $15.99.

## Product page

A product page lives at the product's own slug path and shows the full name, the price, the
description and an add-to-cart form carrying the session's form key and the product id.

Two kinds of product appear:

- **Simple products** show a price and a quantity field only; posting the form's product id and form
  key to `/checkout/cart/add/` adds one unit.
- **Configurable products** also render required option groups in the options area: a heading such
  as "Color" or "Size" above a set of radios (occasionally a select) whose names are the group and
  whose values are the option values. The price shown is that of the chosen variant. Adding one
  without choosing its options returns to the product page with "The product's required option(s)
  weren't entered. Make sure the options are entered and try again." and adds nothing; the add
  succeeds once the first value of each required group is sent along with it. The cart line does not
  name the chosen variant, only its price reveals it.

The add endpoint `/checkout/cart/add/` accepts a form-encoded POST of the product id, quantity and
form key, plus the option values for a configurable product. Its answer is an empty JSON array, a
JSON object with a backUrl, or a redirect — none of which proves the item landed; a stale or missing
form key is refused. The buttons on a listing post through the card's own form, whose action carries
the store's `uenc` token. Adding a product that is already in the cart raises its quantity instead
of creating a second line.

## Cart

`/checkout/cart/`, titled "Shopping Cart", shows the cart table with one row per distinct product —
name, unit price, quantity, subtotal and a remove link — and beneath it the cart totals: Subtotal,
Shipping (Flat Rate - Fixed) and Order Total. Because the cart is server-side, reading the page after
an add is the reliable confirmation that the item is there, and the Subtotal moves by exactly the
added amount. An untouched visit reports "You have no items in your shopping cart."

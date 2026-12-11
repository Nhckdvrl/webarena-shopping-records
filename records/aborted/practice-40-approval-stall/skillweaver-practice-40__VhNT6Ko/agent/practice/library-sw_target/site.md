# One Stop Market

A Magento-style storefront catalogue served at `http://localhost:7770`. Products are listed in a grid of cards; there is no account-free shortcut for most shopping actions, but searching and ordering results are plain page loads driven by the query string, so they can be reproduced exactly by opening one URL.

## Search

The home page carries the store's search form, which submits to the path `/catalogsearch/result/` with the query in the parameter `q`. Opening that path directly, `/catalogsearch/result/?q=<keyword>`, performs the same search.

The search matches substrings of product names, not categories: a keyword such as `ginger` returns ginger products, but also anything whose name merely contains the word (lip plumpers, hair serums, gingerbread cookies), and the relevance order may place a product whose name does not look related near the top. The results page titles itself `Search results for: '<keyword>'`.

## Search results page

A results page holds **12 product cards per page**.

Above the grid, the toolbar (`div.toolbar.toolbar-products`) reports the slice of the whole result set in its amount line, in the form `Items 1-12 of 792`, where the three numbers are the first and last item of the page and the total across all pages. The total is therefore much larger than the number of cards on the page; a reliable count of "results on this page" has to come from the cards themselves, not from any number in the page text.

The same toolbar holds two view modes, Grid (active by default) and List, switched client-side and not needed for reading data.

## Sorting

The sorter is a `select` with `data-role="sorter"` (id `sorter`) whose options are `Product Name`, `Price` and `Relevance`; the current choice is the element's value. Beside it sits a direction switch, an anchor with `data-role="direction-switcher"`, and its markup reads backwards from natural expectations:

- its **class** names the direction the page is *currently* in — `sort-asc` while the results are ascending, `sort-desc` while descending;
- its **title and label** name the direction a click would *switch to* — "Set Ascending Direction" appears on a descending page, "Set Descending Direction" on an ascending one.

Because the switch is a client-side control, the reliable way to order results is to load the results path with the parameters the site uses for the same job: `product_list_order` for the field (`name`, `price`) and `product_list_dir` for the direction (`asc`, `desc`). After such a load, `/catalogsearch/result/?q=<keyword>&product_list_order=price&product_list_dir=asc`, the sorter's value reads `price`, the direction switch carries `sort-asc`, and the prices run from low to high; `relevance` is the default order on a plain search URL. Prices are sorted by their numeric value, so `$0.05` precedes `$0.39` and `$1.99` follows `$1.98`.

## Product cards

Each card is a `li.product-item`. It holds:

- the product name as the text of `.product-item-link`, a link to the product page in the form `/<slug>.html`;
- the price as the text of the final-price element inside `.price-box` (`[data-price-type="finalPrice"] .price`), displayed with a currency sign and cents, e.g. `$0.05`;
- a reviews block (`.reviews-actions`) **only when the product has reviews**, e.g. `11 Reviews` beside a `Rating: 55%` summary. A card without the block has no rating summary either, which is the storefront's way of saying the product has no reviews yet — zero, not unknown;
- the action links `Add to Cart`, `Add to Wish List` and `Add to Compare`, which were not used.

## Pagination

Below the grid, paging links move through the rest of the result set; with `792` results a keyword search spans many pages. Every read described above concerns the first page only.

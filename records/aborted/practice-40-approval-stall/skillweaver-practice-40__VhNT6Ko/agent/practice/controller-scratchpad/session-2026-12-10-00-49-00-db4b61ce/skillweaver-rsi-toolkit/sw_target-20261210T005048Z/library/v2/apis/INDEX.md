# Skill library for http://localhost:7770

Each API below is a script beside this file. Call it from the shell as
`node <this directory>/<name>.mjs --args '<JSON object of its parameters>'`; it drives the agent
browser and prints one JSON line, `{"ok":true,"result":…}` or `{"ok":false,"error":"…"}`.
Where the shell mangles quotes (Windows PowerShell), write the JSON to a file and pass
`--args-file <file>` instead.

## search_products_by_keyword(keyword: string, sort_by?: string, sort_direction?: string)

Search the catalogue for a keyword and return the products on the first results page, optionally sorted. Search and sort are combined into one page load: the site's search results path takes the query in the 'q' parameter, and the sorter is driven from the same query string ('product_list_order' for the field, 'product_list_dir' for asc/desc), which the results page then reflects in its own sorter control. The search is a substring match on product names, and the sorted page opens with the title "Search results for: '<keyword>'". Sorting defaults to the site's Relevance order when sort_by is left out; with a sort_by the default direction is ascending. Unexpected but useful: the direction switch in the toolbar names the CURRENT direction in its class ('sort-asc' while the page is ascending) and the OPPOSITE one in its title ("Set Descending Direction"), so a reader that trusts the title or the label gets the direction backwards; this API reads the class. Also: only products that have reviews carry a review block on their card ("11 Reviews", plus "Rating: 55%"); cards without one are reported as reviews: 0. Prices are the displayed strings ("$0.05"), with the parsed number in price_value. The result's sort.applied says whether the page really shows the requested order and direction, and page.amount_text is the toolbar's own wording ("Items 1-12 of 792"), the total being the count across all pages, not the cards on this page. Only the first page is read; pagination is not followed in either direction.

- `keyword` (string): Words to search for, as a shopper would type them, e.g. 'ginger' or 'green tea'.
- `sort_by` (string, optional): Field to sort by: 'price', 'name' or 'relevance'. Omit for the site's default order.
- `sort_direction` (string, optional): Sort direction, 'asc' (low to high, A to Z) or 'desc'; defaults to 'asc' when sort_by is given.

Returns: An object {keyword, page_title, sort: {requested, applied_sort, ascending, applied}, page: {from, to, total, amount_text}, products: [{position, name, price, price_value, reviews}]}. products holds the cards of the first results page in page order and is empty when the page shows no product cards; reviews is a number (0 when the card has no review block).

Version 1; untested.

Usage log:
- iter_0: task 'ginger' + price low to high was carried out by hand in the browser, with these selectors but before this script existed, so the script itself is still untested. It worked: one page load with product_list_order=price&product_list_dir=asc gave 12 cards, the toolbar read 'Items 1-12 of 792', the sorter control read 'price' and the direction switch carried class 'sort-asc' (title 'Set Descending Direction'). The keyword search alone (no sort parameters) opened the same page in Relevance order.
- iter_0: 11 of the 12 cards had no review block at all, so 0 reviews; only 'Ginger People, Pickled Sushi Ginger, 6.7 oz' showed 'Rating: 55%' and '11 Reviews'. A card's price sat in its final-price element as a displayed string such as '$0.05'.
- iter_0: reading the total from the page body text instead of the toolbar gave a wrong count, so use the toolbar's 'Items a-b of n' line, which is what this API returns in page.amount_text.

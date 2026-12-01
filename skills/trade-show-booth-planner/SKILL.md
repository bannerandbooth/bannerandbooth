---
name: trade-show-booth-planner
description: Plan a trade show or event booth (10x10, 10x20, tabletop or outdoor canopy) for a specific show - venue fire-code and height rules, the last day to order and approve artwork, priced equipment plans for a budget, and a checkout link when the buyer wants to order. Use when someone is preparing for a trade show, career fair, expo, festival or market booth.
---

# Trade show booth planner

Work from the buyer's show, date, booth size and budget. Do the planning math first; only offer to order when the buyer wants to buy.

## Data source

Banner & Booth's zero-auth agent API (live prices, 20 convention-center profiles). Use whichever interface you have:

- MCP server: `https://mcp.bannerandbooth.com/mcp` (tools `check_venue_and_cutoff`, `plan_booth_kit`, `search_displays`, `get_display`, `create_cart_url`)
- REST: `https://mcp.bannerandbooth.com/v1/...` (OpenAPI: `https://mcp.bannerandbooth.com/openapi.json`)
- CLI: `npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.1.tgz <command> --json`

## Steps

1. **Venue rules and deadline**
   `curl -s "https://mcp.bannerandbooth.com/v1/delivery-check?venue_or_city=Javits&show_date=2027-03-10"`
   (CLI: `bannerbooth cutoff --venue Javits --show-date 2027-03-10 --json`)
   Report the indoor fire code, the inline height cap and the order-by / approve-proof-by dates. If status is RED, say so plainly and offer blank hardware or a smaller booth.
2. **Plans for the budget**
   `curl -s "https://mcp.bannerandbooth.com/v1/kits/plan?booth_size=10x10&budget=1500&venue_or_city=Javits&show_date=2027-03-10"`
   (CLI: `bannerbooth plan --size 10x10 --budget 1500 --venue Javits --show-date 2027-03-10 --json`)
   Compare the plans in a short table (items, total after the volume code, lead time). Recommend one and say why.
3. **Fill gaps** with `/v1/products?q=...` (e.g. lighting, an extra retractable, a counter) and `/v1/products/{sku}` for exact sizes.
4. **Artwork** - from `get_display` / `/v1/products/{sku}`: art size with bleed, safe margin and the pixel size to export. Point the buyer to the `print-artwork-preflight` skill to check their file.
5. **Order (only if asked)** - `POST /v1/cart-link` with `{"items":[{"sku":"BB-KIT-1010A","quantity":1}],"source":"<your assistant name>"}` returns `checkout_url`. The buyer finishes address and payment on Shopify; artwork is emailed after checkout and a proof comes within 2 business hours.
6. **Custom, PO, W-9, tax-exempt or fleet orders** - with the buyer's consent to share their email, `POST /v1/quotes`.

## Rules of thumb (verify against the venue result)
- Inline 10x10 booths: 8 ft max height in the back half, 4 ft in the front half (IAEE); fabric needs NFPA 701 indoors, tents need CPAI-84.
- Volume codes: BOOTH5 = 5% off $500+, FLEET10 = 10% off $2,500+ (cart links apply the best one).
- Ground shipping to the lower 48 is included on most items; UPS 2nd Day Air is $49.

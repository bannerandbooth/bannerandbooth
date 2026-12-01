# Banner & Booth extension

This extension connects the Banner & Booth MCP server (`bannerbooth`) and three skills: trade show booth planning, print artwork preflight and ordering. Use them when the user wants to plan, price, proof or buy trade show displays (booth kits, backdrops, table throws, banners, canopies).

## Tools
- MCP: `https://mcp.bannerandbooth.com/mcp` (all tools) or `https://mcp.bannerandbooth.com/mcp/readonly` (browse and plan only).
- CLI: `npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.1.tgz <command> --json` (`--schema` on any command prints its inputs).
- REST: `https://api.bannerandbooth.com/v1`, OpenAPI at `https://api.bannerandbooth.com/openapi.json`. Docs: `https://docs.bannerandbooth.com/llms.txt`.

## Rules
1. Never invent SKUs, prices, sizes or lead times. Look them up (`search_displays` / `get_display` / `bannerbooth get <sku>`).
2. Work in test mode (`"test": true` / `--test`) until the buyer approves the items and the total.
3. Before a live order, show the buyer: every line and price, the volume code (BOOTH5 5% at $500+, FLEET10 10% at $2,500+), shipping (ground included in the lower 48; UPS 2nd Day Air $49), that sales tax is added at payment, the seller (Banner & Booth, Packrift LLC) and the refund policy https://bannerandbooth.com/policies/refund-policy.
4. Send an `Idempotency-Key` (REST) or `idempotency_key` (MCP) when creating orders, so a retry can't create a duplicate.
5. Ask before uploading the buyer's files, approving a proof or emailing a payment link. Approving a proof authorizes printing exactly as shown.
6. Never ask for card numbers. The buyer pays at `pay_url` (Shopify-hosted).
7. Keep `order_key` private (env var `BB_ORDER_KEY` or `~/.bannerbooth/orders.json`); it controls the order.
8. Follow `next_actions` in every order response; it lists the exact next call or command.

## Common jobs
- Plan a show: `bannerbooth plan --size 10x10 --budget 1500 --venue LVCC --show-date 2027-01-06 --json`
- Check a file: `bannerbooth preflight ./wall.pdf --sku BB-TB-10ST --json` (only measurements leave the machine)
- Start art on the right canvas: `bannerbooth template BB-TB-10ST --out wall.svg`
- Order with only a logo: `bannerbooth order brief <id> --sku BB-TB-10ST --logo ./logo.png --headline "Acme"`
- Same booth as last year: `bannerbooth order reorder <old_id> --show-name "CES 2028" --show-date 2028-01-05 --yes`
- Ship to the show's advance warehouse: add `--ship-to-show advance_warehouse --warehouse-deadline YYYY-MM-DD --booth N1234 --exhibitor "Acme" --contractor Freeman`

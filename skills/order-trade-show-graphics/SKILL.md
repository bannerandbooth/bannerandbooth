---
name: order-trade-show-graphics
description: Order printed trade show displays, banners, backdrops, table throws and signs from Banner & Booth end to end from the terminal - quote, create the order, upload artwork, review and approve the proof, hand the buyer a payment link, and track shipping. Use when someone wants to actually buy booth graphics or reorder them, not just browse.
---

# Order trade show graphics (Banner & Booth)

The Banner & Booth API (https://docs.bannerandbooth.com) requires an order key to access an existing order. Use the CLI if Node 18+ is available, otherwise curl. Start in test mode and switch to live only after the buyer approves items and total.

```
alias bb='npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.1.tgz'
```

## 1. Pick products and price them
- Find skus: `bb search "10x10 booth kit" --max-price 1500 --json` and `bb get BB-KIT-1010A --json` (sizes, artwork template, lead time).
- Deadline for a show: `bb cutoff --show-date 2027-01-06 --venue LVCC --sku BB-KIT-1010A --json`.
- Exact total: `bb order quote BB-KIT-1010A:1 BB-ACC-LED2:1 --show-date 2027-01-06 --venue LVCC --json`.
Show the buyer: each line and price, the volume code (BOOTH5 5% at $500+, FLEET10 10% at $2,500+), shipping (ground included in the lower 48; UPS 2nd Day Air $49), that sales tax is added at payment, the seller (Banner & Booth, Packrift LLC) and the refund policy https://bannerandbooth.com/policies/refund-policy.

## 2. Create the order
- Dry run: `bb order create BB-KIT-1010A:1 --test --json` (free, nothing prints).
- Live, after the buyer says yes:
  `bb order create BB-KIT-1010A:1 --email buyer@company.com --ship-to "Jane Buyer, 500 E 4th St, Austin, TX 78701" --show-name "CES 2027" --show-date 2027-01-06 --venue LVCC --booth N1234 --yes --json`
- The order key is saved to `~/.bannerbooth/orders.json` and printed once. Never paste it into public places.

## 3. Artwork
- Get the buyer's approval to share the file with Banner & Booth before uploading it. Use `bb preflight` for a check that shares only measurements.
- `bb order upload <order_id> ./backdrop.pdf --sku BB-KIT-1010A --json` preflights the file locally first (size, DPI at print size, bleed, color mode, fonts) and uploads it. Files over 95 MB are split automatically (max 500 MB).
- If the preflight says FAIL, tell the buyer exactly what the fix is before they pay.
- PNG/JPG/SVG uploads get an instant layout preview (`bb order proofs <order_id>`); prepress also sends a proof within 2 business hours.
- No print-ready file? Upload the logo and describe the layout: `bb order brief <order_id> --sku BB-KIT-1010A --logo ./logo.png --headline "Acme Robotics" --colors "#C2411F,PMS 186 C"`. Prepress lays it out free and sends a proof.
- Designing from scratch? Start on the real-size template: `bb template BB-KIT-1010A --out wall-template.svg` (bleed, finished edge and safe zone on a "guides" layer).

## 4. Proof
- Show the buyer the preview/proof link. Only after they approve: `bb order approve <order_id> --by "Jane Buyer"`.
- Changes: `bb order changes <order_id> "Move the logo up 6 inches"`.

## 5. Pay
- `bb order pay <order_id> --open` opens Shopify's hosted checkout (card, Shop Pay, Apple Pay, Google Pay). Use `--send-email` only when the buyer asks to receive the link by email. Never ask for card numbers.

## 6. Track
- `bb order watch <order_id>` prints changes until it ships, then the tracking link. `bb order status <order_id> --json` returns `next_actions` with the exact next command.

Without Node: the same steps are `POST https://api.bannerandbooth.com/v1/orders/quote`, `POST /v1/orders` (header `Idempotency-Key`), `PUT /v1/orders/{id}/artwork?sku=&filename=` (`curl -T file -H "Authorization: Bearer $BB_ORDER_KEY"`), `POST /v1/orders/{id}/proofs/latest/approve`, `POST /v1/orders/{id}/pay`, `GET /v1/orders/{id}`. Reference: https://docs.bannerandbooth.com/reference/api

## Changes and repeat orders
- Before payment, fix anything with `bb order update <order_id> --ship-to "..." --speed 2nd_day_air --po PO-2` (items, address, speed, show details, PO, notes).
- Shipping to a show: add `--show-name "CES 2027" --show-date 2027-01-06 --booth N1234 --exhibitor "Acme" --ship-to-show advance_warehouse --warehouse-deadline 2026-12-28 --contractor Freeman` on create/update; the deadline then targets the warehouse date and the boxes get labeled.
- Next year's show: `bb order reorder <old_order_id> --show-name "CES 2028" --show-date 2028-01-05 --yes` reuses the artwork and carries over approved proofs.

# bannerbooth

Zero-dependency Node.js 18+ CLI for [Banner & Booth](https://bannerandbooth.com) trade show displays, built for AI agents and scripts. Every command takes `--json`, `--fields a,b` and `--schema`. Exit codes: 0 ok, 1 usage, 2 network/API, 3 not found, 4 preflight FAIL.

```sh
npx bannerbooth search retractable --limit 3 --json
npx bannerbooth plan --size 10x10 --budget 1500 --venue LVCC --show-date 2027-01-06 --json
npx bannerbooth preflight ./artwork.pdf --sku BB-RB-33STD --json
npx bannerbooth template BB-TB-10ST --out wall-template.svg
```

Until the npm release is live, use the hosted tarball: `npx -y https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.0.tgz <command>`.

## Ordering

```sh
npx bannerbooth order quote BB-KIT-1010A:1 --show-date 2027-01-06 --venue LVCC
npx bannerbooth order create BB-KIT-1010A:1 --test                       # free test order
npx bannerbooth order create BB-KIT-1010A:1 --email you@company.com \
  --ship-to "Jane Buyer, 500 E 4th St, Austin, TX 78701" --yes           # live: needs --yes
npx bannerbooth order upload <id> ./wall.pdf --sku BB-KIT-1010A          # preflights locally, chunks big files
npx bannerbooth order brief <id> --sku BB-KIT-1010A --logo ./logo.png --headline "Acme"   # logo only
npx bannerbooth order approve <id>            # latest pending proof
npx bannerbooth order pay <id> --open         # hosted checkout: card, Shop Pay, Apple Pay, Google Pay
npx bannerbooth order watch <id>              # until it ships
npx bannerbooth order update <id> --speed 2nd_day_air          # unpaid orders
npx bannerbooth order reorder <old_id> --show-date 2028-01-05 --yes   # reuses art + approvals
```

Order keys are saved to `~/.bannerbooth/orders.json` (mode 600); `--key` or `BB_ORDER_KEY` also work.

`preflight` and `inspect` read PNG, JPEG, TIFF, PSD, PDF/AI, EPS and SVG locally and send only measurements. `npx -y bannerbooth mcp` is a stdio bridge to the remote MCP server for clients without Streamable HTTP support.

[Developer documentation](https://docs.bannerandbooth.com) · [Source code](https://github.com/bannerandbooth/bannerandbooth)

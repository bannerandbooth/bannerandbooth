# Banner & Booth for AI agents

[![Banner & Booth MCP connector](https://glama.ai/mcp/connectors/com.bannerandbooth/mcp/badges/score.svg)](https://glama.ai/mcp/connectors/com.bannerandbooth/mcp)

Buy U.S.-printed trade show displays from an AI agent, end to end: search the catalog, plan a booth for a show and budget, check the order deadline, create the order, upload artwork (or just a logo), approve the proof, pay through a hosted checkout link, and track shipping. No account or API key to sign up for.

- **Docs:** https://docs.bannerandbooth.com (every page also as Markdown; [llms.txt](https://docs.bannerandbooth.com/llms.txt))
- **MCP server:** `https://mcp.bannerandbooth.com/mcp` (Streamable HTTP, no auth, 26 tools; MCP 2026-07-28 and 2025-11-25; in-chat widgets for Claude and ChatGPT) · read-only: `https://mcp.bannerandbooth.com/mcp/readonly`
- **REST API:** `https://api.bannerandbooth.com/v1` · [OpenAPI 3.1](https://api.bannerandbooth.com/openapi.json)
- **Official MCP Registry:** [`com.bannerandbooth/mcp`](https://registry.modelcontextprotocol.io/v0.1/servers/com.bannerandbooth%2Fmcp/versions/latest)
- **Store:** https://bannerandbooth.com (Packrift LLC dba Banner & Booth)

## Connect

| Client | Setup |
|---|---|
| Claude Code (plugin: MCP + 3 skills) | `/plugin marketplace add bannerandbooth/bannerandbooth` then `/plugin install bannerbooth@bannerandbooth` |
| Claude Code (MCP only) | `claude mcp add --transport http banner-and-booth https://mcp.bannerandbooth.com/mcp` |
| Codex CLI | `codex mcp add banner-and-booth --url https://mcp.bannerandbooth.com/mcp` |
| Claude.ai / Claude Desktop | Customize > Connectors > Add custom connector, URL above, Authentication: No sign-in |
| ChatGPT | Plugins > + > Add custom MCP server, URL above, No authentication |
| Cursor | [Add to Cursor](https://cursor.com/install-mcp?name=banner-and-booth&config=eyJ1cmwiOiJodHRwczovL21jcC5iYW5uZXJhbmRib290aC5jb20vbWNwIn0%3D) |
| VS Code | `code --add-mcp '{"name":"banner-and-booth","type":"http","url":"https://mcp.bannerandbooth.com/mcp"}'` |
| Gemini CLI (extension: MCP + 3 skills) | `gemini extensions install https://github.com/bannerandbooth/bannerandbooth` |
| Gemini CLI (MCP only) | `gemini mcp add --transport http banner-and-booth https://mcp.bannerandbooth.com/mcp` |
| Skills only | `npx skills add bannerandbooth/bannerandbooth` |
| Anything else | `{"mcpServers":{"banner-and-booth":{"type":"http","url":"https://mcp.bannerandbooth.com/mcp"}}}` |

More clients (Windsurf, Goose, OpenAI Responses API, Anthropic Messages API): https://docs.bannerandbooth.com/connect

## What an agent can do

| Step | MCP tool | REST | CLI |
|---|---|---|---|
| Find products | `search_displays`, `get_display` | `GET /v1/products` | `bannerbooth search` |
| Plan a booth for a budget | `plan_booth_kit` | `GET /v1/kits/plan` | `bannerbooth plan` |
| Venue rules + order deadline | `check_venue_and_cutoff` | `GET /v1/delivery-check` | `bannerbooth cutoff` |
| Real-size print template | (`get_display` → `template_url`) | `GET /v1/products/{sku}/template.svg` | `bannerbooth template` |
| Check artwork | `preflight_artwork` | `POST /v1/artwork/preflight` | `bannerbooth preflight` (reads the file locally) |
| Quote / order | `quote_order`, `create_order` | `POST /v1/orders/quote`, `POST /v1/orders` | `bannerbooth order quote/create` |
| Upload artwork, or a logo + design brief | `add_artwork`, `submit_design_brief` | `PUT /v1/orders/{id}/artwork`, `POST .../design-brief` | `bannerbooth order upload/brief` |
| Approve the proof | `approve_proof`, `request_proof_changes` | `POST .../proofs/{id}/approve` | `bannerbooth order approve/changes` |
| Pay (hosted checkout link) | `get_payment_link` | `POST .../pay` | `bannerbooth order pay --open` |
| Change, track, reorder | `update_order`, `get_order`, `reorder` | `PATCH /v1/orders/{id}`, `GET`, `POST .../reorder` | `bannerbooth order update/watch/reorder` |

Every order call works in **test mode** (`"test": true`): nothing is charged, printed or shipped. Card data never passes through the API; the buyer pays on Shopify's hosted checkout (card, Shop Pay, Apple Pay, Google Pay).

## Agent protocols

| Protocol | Where |
|---|---|
| MCP 2026-07-28 + 2025-11-25 (one endpoint) | `https://mcp.bannerandbooth.com/mcp` |
| MCP Apps widgets (product cards, booth plans, order status, proof viewer, show deadlines) | `ui://bannerbooth/*` on the MCP server |
| Skills over MCP | `skills/list`, `skill://<name>/SKILL.md` |
| Server card · AI Catalog | `https://mcp.bannerandbooth.com/mcp/server-card` · `https://mcp.bannerandbooth.com/.well-known/ai-catalog.json` |
| A2A 1.0 | `https://api.bannerandbooth.com/.well-known/agent-card.json` → `https://api.bannerandbooth.com/a2a/v1` |
| NLWeb 0.55 | `https://api.bannerandbooth.com/ask?query=...` |
| REST + OpenAPI 3.1 | `https://api.bannerandbooth.com/v1` |

Details: https://docs.bannerandbooth.com/reference/protocols

## CLI

Node.js 18+, no dependencies. Published on npm as [`bannerbooth`](https://www.npmjs.com/package/bannerbooth).

```sh
npx -y bannerbooth@latest search "10x10 booth kit" --max-price 1500 --json
npx -y bannerbooth@latest order create BB-KIT-1010A:1 --test --json
```

The same release is also served at `https://mcp.bannerandbooth.com/cli/bannerbooth-1.2.1.tgz` (`GET https://api.bannerandbooth.com/health` returns the current `cli_url`). Source and command reference: [`cli/`](cli/).

## Examples

[`examples/`](examples/): a full test order in bash (curl + jq), Python and Node; webhook signature verification; Claude (Messages API MCP connector) and OpenAI (Responses API MCP tool) booth planning.

## For coding agents

[`AGENTS.md`](AGENTS.md) has rules and commands to paste into a repo's AGENTS.md / CLAUDE.md.

Questions: [support@bannerandbooth.com](mailto:support@bannerandbooth.com) · MIT license

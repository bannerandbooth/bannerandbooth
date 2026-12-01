# Examples

All order examples use **test mode**: nothing is charged, printed or shipped, and no person is notified.

| File | What it does |
|---|---|
| `order_test.sh` | Full order with curl + jq: quote, create, upload a file, approve the automatic preview, pay (test link), track. `./order_test.sh ./artwork.png` |
| `order_test.py` | Same in Python (stdlib only). Without a file it sends design briefs instead (logo-only flow). `python3 order_test.py [artwork.png]` |
| `order_test.mjs` | Node 18+: ship-to-show order (advance warehouse deadline, box labeling) and `next_actions`. `node order_test.mjs [artwork.pdf]` |
| `verify_webhook.py`, `verify_webhook.mjs` | Verify the `BB-Signature` header on webhooks sent to your `notify_url`. |
| `claude_api_mcp.py` | Claude plans a booth through the Anthropic Messages API MCP connector (needs `ANTHROPIC_API_KEY`). |
| `openai_responses_mcp.py` | Same through the OpenAI Responses API hosted MCP tool (needs `OPENAI_API_KEY`). |

Read-only CLI examples, from the repository root:

```sh
node cli/bannerbooth.mjs search retractable --limit 3 --json
node cli/bannerbooth.mjs plan --size 10x10 --budget 1500 --json
node cli/bannerbooth.mjs template BB-RB-33STD --out retractable-template.svg
node cli/bannerbooth.mjs preflight ./artwork.pdf --sku BB-RB-33STD --json
```

`preflight` and `inspect` read the file locally and send only its measurements. Upload a file to an order only when the buyer has approved sharing it.

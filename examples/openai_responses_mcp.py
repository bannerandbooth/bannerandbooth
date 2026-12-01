"""Same booth question through the OpenAI Responses API hosted MCP tool. Needs OPENAI_API_KEY."""
import json, os, urllib.request

body = {
    "model": os.environ.get("OPENAI_MODEL", "gpt-5"),
    "tools": [{"type": "mcp", "server_label": "banner_and_booth", "server_description": "Trade show displays: catalog, booth plans, venue deadlines, artwork checks",
               "server_url": "https://mcp.bannerandbooth.com/mcp/readonly", "require_approval": "never"}],
    "input": "Plan a 10x10 booth for CES (LVCC) starting 2027-01-06 under $1,500 and tell me the order deadline.",
}
req = urllib.request.Request("https://api.openai.com/v1/responses", data=json.dumps(body).encode(), method="POST",
                             headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}", "Content-Type": "application/json"})
resp = json.load(urllib.request.urlopen(req, timeout=180))
print(resp.get("output_text") or json.dumps(resp)[:2000])

"""Let Claude plan a booth with the Banner & Booth MCP server through the Anthropic Messages API (MCP connector).
Needs ANTHROPIC_API_KEY. Uses the read-only endpoint so the model can't place orders."""
import json, os, urllib.request

body = {
    "model": os.environ.get("CLAUDE_MODEL", "claude-sonnet-5-5"),
    "max_tokens": 2000,
    "mcp_servers": [{"type": "url", "url": "https://mcp.bannerandbooth.com/mcp/readonly", "name": "banner-and-booth"}],
    "tools": [{"type": "mcp_toolset", "mcp_server_name": "banner-and-booth"}],
    "messages": [{"role": "user", "content": "Plan a 10x10 booth for CES (LVCC) starting 2027-01-06 under $1,500 and tell me the order deadline."}],
}
req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(), method="POST", headers={
    "x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01", "anthropic-beta": "mcp-client-2025-11-20", "content-type": "application/json"})
resp = json.load(urllib.request.urlopen(req, timeout=180))
print("\n".join(b["text"] for b in resp["content"] if b.get("type") == "text"))

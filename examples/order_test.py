"""End-to-end TEST order with the Python standard library. Nothing is charged, printed or shipped.
Usage: python3 order_test.py [artwork.png]"""
import json, os, sys, time, urllib.request

API = "https://api.bannerandbooth.com"

def call(method, path, body=None, key=None, raw=None, headers=None):
    h = {"User-Agent": "bannerandbooth-example/1.0", "Accept": "application/json"}
    if key: h["Authorization"] = f"Bearer {key}"
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    if body is not None: h["Content-Type"] = "application/json"
    h.update(headers or {})
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers=h), timeout=60) as r:
        return json.loads(r.read() or b"{}")

items = [{"sku": "BB-RB-33STD", "quantity": 1}, {"sku": "BB-TT-6FIT", "quantity": 1}]
quote = call("POST", "/v1/orders/quote", {"items": items})
print("quote:", quote["total"], "USD +", "tax at payment;", "refunds:", quote["policies"]["refunds"])

order = call("POST", "/v1/orders", {"items": items, "test": True, "source": "example-python"}, headers={"Idempotency-Key": f"example-{int(time.time())}"})
oid, key = order["id"], order["order_key"]
print("created", oid, order["status"], [a["action"] for a in order["next_actions"]])

if len(sys.argv) > 1:
    path = sys.argv[1]
    up = call("PUT", f"/v1/orders/{oid}/artwork?sku=BB-RB-33STD&filename={os.path.basename(path)}", key=key, raw=open(path, "rb").read())
    print("artwork:", up["artwork"]["status"], "preflight:", (up["artwork"]["preflight"] or {}).get("verdict"))
else:  # no file: send a design brief instead (prepress builds the layout)
    call("POST", f"/v1/orders/{oid}/design-brief", {"sku": "BB-RB-33STD", "headline": "Example Co.", "website": "example.com", "colors": ["#C2411F"]}, key=key)
call("POST", f"/v1/orders/{oid}/design-brief", {"sku": "BB-TT-6FIT", "notes": "White logo centered on a black throw"}, key=key)

call("POST", f"/v1/orders/{oid}/simulate", {"event": "proof_ready"}, key=key)   # test only: prepress proof arrives
while True:
    o = call("GET", f"/v1/orders/{oid}", key=key)
    pending = [a for a in o["next_actions"] if a["action"] == "review_proof"]
    if not pending: break
    call("POST", f"/v1/orders/{oid}/proofs/{pending[0]['proof_id']}/approve", {"approved_by": "Example Buyer"}, key=key)

pay = call("POST", f"/v1/orders/{oid}/pay", {}, key=key)
urllib.request.urlopen(pay["pay_url"], timeout=30).read()                        # test pay link marks it paid
call("POST", f"/v1/orders/{oid}/simulate", {"event": "shipped"}, key=key)
o = call("GET", f"/v1/orders/{oid}", key=key)
print("final:", o["status"], o["payment"]["status"], o["fulfillment"]["tracking"])

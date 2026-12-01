// End-to-end TEST order with Node 18+ fetch. Nothing is charged, printed or shipped.
// Usage: node order_test.mjs [artwork.pdf]
import { readFileSync } from "node:fs";
import { basename } from "node:path";
const API = "https://api.bannerandbooth.com";
async function call(method, path, { body, key, raw, headers } = {}) {
  const h = Object.assign({ Accept: "application/json" }, key ? { Authorization: `Bearer ${key}` } : {}, body ? { "Content-Type": "application/json" } : {}, headers || {});
  const r = await fetch(API + path, { method, headers: h, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${j.error?.code}: ${j.error?.message}`);
  return j;
}
const items = [{ sku: "BB-KIT-1010A", quantity: 1 }];
const show = { name: "CES 2027", date: "2027-01-06", venue: "LVCC", booth_number: "N1234", ship_to: "advance_warehouse", warehouse_deadline: "2026-12-28", contractor: "Freeman" };
const q = await call("POST", "/v1/orders/quote", { body: { items, show } });
console.log("quote", q.total, q.discount?.code, "deadline", q.deadline?.status, q.deadline?.order_by_ground);
const o = await call("POST", "/v1/orders", { body: { items, show, test: true, source: "example-node" }, headers: { "Idempotency-Key": `example-${Date.now()}` } });
console.log("created", o.id, o.status, "| label:", o.show.labeling);
const file = process.argv[2];
if (file) {
  const up = await call("PUT", `/v1/orders/${o.id}/artwork?sku=BB-KIT-1010A&filename=${encodeURIComponent(basename(file))}`, { key: o.order_key, raw: readFileSync(file) });
  console.log("artwork", up.artwork.status, "preflight", up.artwork.preflight?.verdict);
} else console.log("template for the wall:", `${API}/v1/products/BB-KIT-1010A/template.svg`);
const now = await call("GET", `/v1/orders/${o.id}`, { key: o.order_key });
for (const a of now.next_actions) console.log(`next: ${a.action} — ${a.description}${a.cli ? "\n  $ " + a.cli : ""}`);

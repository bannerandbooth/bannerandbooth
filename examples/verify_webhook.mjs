// Verify a Banner & Booth webhook in Node (use the raw request body, before JSON.parse).
import { createHmac, timingSafeEqual } from "node:crypto";
export function verify(rawBody, signatureHeader, webhookSecret, toleranceS = 300) {
  const parts = Object.fromEntries(String(signatureHeader).split(",").map(p => p.split("=")));
  const t = Number(parts.t), v1 = Buffer.from(parts.v1 || "", "hex");
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceS) return false;
  const expected = createHmac("sha256", webhookSecret).update(`${t}.`).update(rawBody).digest();
  return v1.length === expected.length && timingSafeEqual(v1, expected);
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const secret = "whsec_example", body = Buffer.from('{"type":"order.paid"}'), t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.`).update(body).digest("hex");
  console.log(verify(body, `t=${t},v1=${sig}`, secret), verify(Buffer.from("x"), `t=${t},v1=${sig}`, secret)); // true false
}

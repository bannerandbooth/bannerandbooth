"""Verify a Banner & Booth webhook (BB-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" keyed with webhook_secret>)."""
import hashlib, hmac, time

def verify(raw_body: bytes, signature_header: str, webhook_secret: str, tolerance_s: int = 300) -> bool:
    parts = dict(p.split("=", 1) for p in signature_header.split(",") if "=" in p)
    t, v1 = parts.get("t", ""), parts.get("v1", "")
    if not t.isdigit() or abs(time.time() - int(t)) > tolerance_s:
        return False
    expected = hmac.new(webhook_secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)

if __name__ == "__main__":
    secret, body, t = "whsec_example", b'{"type":"order.paid"}', str(int(time.time()))
    sig = hmac.new(secret.encode(), f"{t}.".encode() + body, hashlib.sha256).hexdigest()
    print(verify(body, f"t={t},v1={sig}", secret), verify(body + b" ", f"t={t},v1={sig}", secret))   # True False

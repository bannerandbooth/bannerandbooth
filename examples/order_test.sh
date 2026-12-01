#!/usr/bin/env bash
# End-to-end TEST order with curl + jq: quote, create, upload, approve the preview, pay (test), track.
# Nothing is charged, printed or shipped. Usage: ./order_test.sh ./artwork.png
set -euo pipefail
API=https://api.bannerandbooth.com
FILE=${1:?pass a PNG/JPG/PDF file}
SKU=BB-RB-33STD   # 33.5x80 in retractable banner stand

curl -fsS -X POST $API/v1/orders/quote -H 'content-type: application/json' \
  -d "{\"items\":[{\"sku\":\"$SKU\",\"quantity\":1}]}" | jq '{lines: [.lines[] | {sku, line_total}], total, seller: .seller.name}'

ORDER=$(curl -fsS -X POST $API/v1/orders -H 'content-type: application/json' -H "Idempotency-Key: example-$(date +%s)" \
  -d "{\"items\":[{\"sku\":\"$SKU\",\"quantity\":1}],\"test\":true,\"source\":\"example-script\"}")
ID=$(jq -r .id <<<"$ORDER"); export BB_ORDER_KEY=$(jq -r .order_key <<<"$ORDER")
echo "order $ID: $(jq -r .status <<<"$ORDER")"

curl -fsS -T "$FILE" -H "Authorization: Bearer $BB_ORDER_KEY" \
  "$API/v1/orders/$ID/artwork?sku=$SKU&filename=$(basename "$FILE")" | jq '{preflight: .artwork.preflight.verdict, proof: .order.proof.status}'

curl -fsS -X POST -H "Authorization: Bearer $BB_ORDER_KEY" -H 'content-type: application/json' \
  -d '{"approved_by":"Example Buyer"}' "$API/v1/orders/$ID/proofs/latest/approve" | jq '{status, proof: .proof.status}' || echo "no preview to approve (PDF artwork waits for a prepress proof)"

PAY=$(curl -fsS -X POST -H "Authorization: Bearer $BB_ORDER_KEY" -H 'content-type: application/json' -d '{}' "$API/v1/orders/$ID/pay" | jq -r .pay_url)
curl -fsS -o /dev/null "$PAY"   # test-mode pay link: marks the order paid
for ev in in_production shipped; do
  curl -fsS -X POST -H "Authorization: Bearer $BB_ORDER_KEY" -H 'content-type: application/json' -d "{\"event\":\"$ev\"}" "$API/v1/orders/$ID/simulate" >/dev/null
done
curl -fsS -H "Authorization: Bearer $BB_ORDER_KEY" "$API/v1/orders/$ID" | jq '{status, payment: .payment.status, tracking: .fulfillment.tracking, next: [.next_actions[].action]}'

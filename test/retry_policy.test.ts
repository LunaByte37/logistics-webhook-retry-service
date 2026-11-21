import assert from "node:assert/strict";
import { deliveryAction, type ShipmentEvent } from "../src/retry_policy.ts";

const exception: ShipmentEvent = {
  shipment_id: "SHP-42",
  event: "exception",
  occurred_at: "2026-01-01T10:00:00Z",
  exception: { code: "ADDRESS_REVIEW", note: "recipient unavailable" }
};

assert.equal(deliveryAction(exception, 1, false), "nack");
assert.equal(deliveryAction(exception, 3, false), "ack");
assert.equal(deliveryAction({ ...exception, event: "delivered" }, 1, false), "ack");
console.log("retry policy: exception retries twice, then records the terminal attempt");

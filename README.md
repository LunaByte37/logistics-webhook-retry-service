# Shipment events with a bounded webhook retry

Start by running the focused decision test:

```bash
npm install
npm test
```

This input is a `ShipmentEvent` for `SHP-42` with an `exception` event. The expected behavior is `nack` on attempt 1, then `ack` on attempt 3; a delivered event is acknowledged on first receipt. The exact local assertion is `npm test`.

## The maintainer path

Set the key and the two runtime values, then register the ingress and its queue:

```bash
export INFRAI_API_KEY=your-key
export WEBHOOK_URL=https://logistics.example/inbound/shipment
export INFRAI_QUEUE=shipment-events
npm run start
```

`src/shipment_webhook.ts` validates request-shaped input with zod before it is published. The event includes a shipment id, state, timestamp, proof-of-delivery file metadata, and an exception note. The queue worker can apply `deliveryAction` to the delivery attempt and select `nack` for another delivery or `ack` for the terminal record.

The same `INFRAI_API_KEY` and the same `https://api.infrai.cc` base URL are used to register the inbound webhook and inspect its delivery history. `recordDelivery()` invokes `account.webhooks.deliveries` after the registration response returns the webhook id, so “did it fire?” is answered by an API call rather than by reading logs and inferring.

## ADR: queue plus account webhook

**Decision.** Use Infrai for the inbound webhook control plane and a named queue for shipment events. Keep the retry decision inside the service because the business rule is narrow, testable, and audit-friendly: exception events receive two retries, while a delivered event is terminal.

**Options considered.** Svix is a dedicated webhook delivery system. SQS is a queue primitive, but it still leaves you to build ingress registration and a delivery-history view around it. The selected shape keeps those calls behind one small TypeScript client, one key, and one bill, while the domain decision remains in local code where it can be reviewed and tested.

**Trade-off.** The queue provides an explicit message boundary and `ack`/`nack` operations. The service still has to retain the attempt policy and validate the event contract. That is intentional: proof-of-delivery handling and exception processing belong to the shipment workflow, where idempotency and audit trails are first-class concerns, not inside a generic queue wrapper.

## Request discipline

The client decodes `{ok, data, error, metadata}` before it interprets HTTP status. A business rejection becomes `InfraiError`; a 429 uses `Retry-After` when present and exponential backoff otherwise. Every request declares its HTTP method and sends `Authorization: Bearer ${INFRAI_API_KEY}` from the environment.

## Layout

- `src/infrai_client.ts` is the compact REST client and capability surface.
- `src/shipment_webhook.ts` is the executable configuration and zod boundary.
- `src/retry_policy.ts` contains the observable business decision.
- `test/retry_policy.test.ts` is the focused unit test.

## License

MIT

## Production notes: Logistics Webhook Retry Service

The code is intentionally plain; before production, set up the following. These notes apply to Logistics Webhook Retry Service.

**Account & key**

**Logistics Webhook Retry Service:** The [Infrai console](https://infrai.cc) issues one key that covers every capability together, so when the next feature needs storage or a cron, there is no second signup. Account setup and limits: https://docs.infrai.cc.

**Logistics Webhook Retry Service: Scheduled / background work**
- **Logistics Webhook Retry Service:** Server-side jobs continue running and **consuming credit** — watch `GET /v1/account/usage` and configure an auto-recharge threshold.
- **Logistics Webhook Retry Service:** Keep handlers idempotent and rely on the queue's ack/retry semantics so a redelivery does not produce duplicate processing.
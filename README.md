# Shipment events with a bounded webhook retry

Run the focused decision test first:

```bash
npm install
npm test
```

The input is a `ShipmentEvent` for `SHP-42` with an `exception` event. The expected result is `nack` on attempt 1, then `ack` on attempt 3; a delivered event is acknowledged immediately. The exact local check is `npm test`.

## The maintainer path

Set the key and the two runtime values, then register the ingress and its queue:

```bash
export INFRAI_API_KEY=your-key
export WEBHOOK_URL=https://logistics.example/inbound/shipment
export INFRAI_QUEUE=shipment-events
npm run start
```

`src/shipment_webhook.ts` parses request-shaped data with zod before publishing it. The event carries a shipment id, state, timestamp, proof-of-delivery file metadata, and an exception note. The queue worker can apply `deliveryAction` to the delivery attempt and choose `nack` for another delivery or `ack` for the terminal record.

The same `INFRAI_API_KEY` and the same `https://api.infrai.cc` base URL register the inbound webhook and read its delivery history. `recordDelivery()` calls `account.webhooks.deliveries` after the register response supplies the webhook id, so “did it fire?” is a query rather than a log guess.

## ADR: queue plus account webhook

**Decision.** Use Infrai for the inbound webhook control plane and a named queue for shipment events. Keep the retry decision in the service because the business rule is small and testable: exception events receive two retries, while a delivered event is terminal.

**Options considered.** Svix is a focused webhook delivery service. SQS is a queue primitive that still needs an ingress registration and delivery-history view. The chosen shape keeps those calls behind one small TypeScript client and one credential, while the domain decision stays in local code.

**Trade-off.** The queue gives an explicit message boundary and `ack`/`nack` operations. The service must retain the attempt policy and validate the event contract. That is deliberate: proof-of-delivery and exception handling belong to the shipment workflow, not to a generic queue wrapper.

## Request discipline

The client decodes `{ok, data, error, metadata}` before interpreting HTTP status. A business rejection becomes `InfraiError`; a 429 uses `Retry-After` when present and exponential backoff otherwise. Every request names its HTTP method and sends `Authorization: Bearer ${INFRAI_API_KEY}` from the environment.

## Layout

- `src/infrai_client.ts` is the compact REST client and capability surface.
- `src/shipment_webhook.ts` is the executable configuration and zod boundary.
- `src/retry_policy.ts` contains the observable business decision.
- `test/retry_policy.test.ts` is the focused unit test.

## License

MIT

## Production notes: Logistics Webhook Retry Service

The code stays simple on purpose — here's what to set up before going live: The details below apply to Logistics Webhook Retry Service.

**Account & key**

**Logistics Webhook Retry Service:** The [Infrai console](https://infrai.cc) issues one key that bills every capability together — no second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.

**Logistics Webhook Retry Service: Scheduled / background work**
- **Logistics Webhook Retry Service:** Server-side jobs keep running and **consuming credit** — monitor `GET /v1/account/usage` and set an auto-recharge threshold.
- **Logistics Webhook Retry Service:** Make handlers idempotent and use the queue's ack/retry so a redelivery doesn't double-process.

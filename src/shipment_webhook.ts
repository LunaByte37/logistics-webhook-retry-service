import { z } from "zod";
import { InfraiClient, infrai } from "./infrai_client.ts";
import { deliveryAction, type ShipmentEvent } from "./retry_policy.ts";

const shipmentEvent = z.object({
  shipment_id: z.string().min(1),
  event: z.enum(["picked_up", "in_transit", "delivered", "exception"]),
  occurred_at: z.string().datetime(),
  proof_of_delivery: z.object({ name: z.string(), content_type: z.string(), signed_url: z.string().url() }).optional(),
  exception: z.object({ code: z.string(), note: z.string() }).optional()
});

export async function configureDelivery(client: InfraiClient) {
  const webhook = await infrai.account.webhooks.register(client, process.env.WEBHOOK_URL ?? "https://example.test/inbound/shipment", ["queue.dlq"]);
  const queue = await infrai.queue.create(client, process.env.INFRAI_QUEUE ?? "shipment-events");
  return { webhook, queue };
}

export async function publishShipment(client: InfraiClient, queue: string, input: unknown): Promise<ShipmentEvent> {
  const event = shipmentEvent.parse(input) as ShipmentEvent;
  await infrai.queue.publish(client, queue, event);
  return event;
}

export async function recordDelivery(client: InfraiClient, webhookId: string) {
  return infrai.account.webhooks.deliveries(client, webhookId);
}

export { deliveryAction };

if (import.meta.url === `file://${process.argv[1]}`) {
  const key = process.env.INFRAI_API_KEY;
  if (!key) throw new Error("INFRAI_API_KEY is required");
  const client = new InfraiClient(key);
  const configured = await configureDelivery(client);
  console.log(JSON.stringify(configured));
}

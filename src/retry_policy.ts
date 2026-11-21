export type ShipmentEvent = {
  shipment_id: string;
  event: "picked_up" | "in_transit" | "delivered" | "exception";
  occurred_at: string;
  proof_of_delivery?: { name: string; content_type: string; signed_url: string };
  exception?: { code: string; note: string };
};

export function deliveryAction(event: ShipmentEvent, attempt: number, accepted: boolean): "ack" | "nack" {
  if (accepted || event.event === "delivered") return "ack";
  return attempt < 3 ? "nack" : "ack";
}

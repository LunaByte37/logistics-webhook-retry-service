import { setTimeout as wait } from "node:timers/promises";

type Envelope<T> = { ok: boolean; data?: T; error?: { code?: string; message?: string }; metadata?: unknown };

export class InfraiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export class InfraiClient {
  private key: string;
  private baseUrl = "https://api.infrai.cc";

  constructor(key: string) {
    this.key = key;
  }

  async request<T>(path: string, method: string, body?: unknown, query?: Record<string, string>): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [name, value] of Object.entries(query ?? {})) url.searchParams.set(name, value);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const envelope = await response.json() as Envelope<T>;
      if (envelope.ok) return envelope.data as T;
      if (response.status === 429 && attempt < 3) {
        const retryAfter = Number(response.headers.get("retry-after"));
        await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** attempt);
        continue;
      }
      const error = envelope.error ?? {};
      throw new InfraiError(error.code ?? "REQUEST_REJECTED", error.message ?? "Infrai request rejected", response.status);
    }
    throw new Error("request retry limit reached");
  }
}

export const infrai = {
  queue: {
    create: async (client: InfraiClient, name: string) => (await client.request<{ name: string }>("/v1/queue/create", "POST", { name })).name,
    publish: (client: InfraiClient, queue: string, payload: unknown) => client.request("/v1/queue/publish", "POST", { queue, payload }),
    consume: (client: InfraiClient, queue: string, max_messages = 1) => client.request("/v1/queue/consume", "POST", { queue, max_messages, visibility_timeout: 30 }),
    ack: (client: InfraiClient, queue: string, message_id: string) => client.request("/v1/queue/ack", "POST", { queue, message_id }),
    nack: (client: InfraiClient, queue: string, message_id: string) => client.request("/v1/queue/nack", "POST", { queue, message_id })
  },
  account: {
    webhooks: {
      register: (client: InfraiClient, url: string, events: string[]) => client.request<{ id: string }>("/v1/account/webhooks/register", "POST", { url, events, description: "shipment event ingress" }),
      deliveries: (client: InfraiClient, id: string) => client.request("/v1/account/webhooks/deliveries/" + id, "GET")
    }
  }
};

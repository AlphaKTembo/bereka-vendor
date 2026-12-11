// Server transport configuration and anonymous contract discovery only.
export const CLOUD_DEV_ORIGIN = "https://core.bereka.dev";
export type ConnectionConfig = { mode?: string; environment?: string; baseUrl?: string; instanceId?: string };
export type ConnectionStatus = {
  environment: "local" | "cloud-dev"; ready: boolean; message: string;
  checks: { api: boolean; authentication: boolean; session: boolean; catalog: boolean; noOtpDelivery: boolean };
};
export class ConnectionError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export function connectionSettings(c: ConnectionConfig) {
  if ((c.mode ?? "core") !== "core") throw new ConnectionError(404, "Merchant integration is not enabled.");
  const environment = c.environment ?? "local";
  if (environment !== "local" && environment !== "cloud-dev") throw new ConnectionError(503, "Select an approved Core environment.");
  let url: URL;
  try { url = new URL(c.baseUrl ?? ""); } catch { throw new ConnectionError(503, "The Core connection is not configured."); }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new ConnectionError(503, "Only an approved Core origin is allowed.");
  if (environment === "cloud-dev") {
    if (url.origin !== CLOUD_DEV_ORIGIN || c.instanceId) throw new ConnectionError(503, "Cloud dev requires its exact approved HTTPS origin and separate configuration.");
  } else if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || !/^[a-f0-9]{32}$/.test(c.instanceId ?? "")) {
    throw new ConnectionError(503, "Only the configured isolated local Core sandbox is allowed.");
  }
  return { environment, base: url.origin, instance: c.instanceId, identity: `${environment}:${url.origin}:${c.instanceId ?? ""}` } as const;
}

export function connectionFetchOptions(): RequestInit {
  return { cache: "no-store", redirect: "error", credentials: "omit", signal: AbortSignal.timeout(8_000) };
}

export async function boundedJson(response: Response, maxBytes = 8 * 1024 * 1024): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new ConnectionError(503, "Core returned an empty response.");
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) { await reader.cancel(); throw new ConnectionError(503, "Core returned an oversized response."); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function advertisedContracts(spec: unknown) {
  const doc = object(spec), paths = object(doc.paths), schemas = object(object(doc.components).schemas);
  const operation = (path: string, method: string) => object(object(paths[path])[method]);
  const auth = operation("/v1/merchant/authenticate", "post");
  let schema = object(object(object(object(auth.requestBody).content)["application/json"]).schema);
  const seen = new Set<string>();
  while (typeof schema.$ref === "string" && /^#\/components\/schemas\/[\w.-]+$/.test(schema.$ref) && !seen.has(schema.$ref)) {
    seen.add(schema.$ref); schema = object(schemas[schema.$ref.split("/").at(-1)!]);
  }
  const flag = object(object(schema.properties).allowOtpDelivery);
  return {
    authentication: Object.keys(auth).length > 0,
    session: Object.keys(operation("/v1/merchant/session", "get")).length > 0,
    catalog: Object.keys(operation("/v1/merchant/{merchantId}/catalog", "get")).length > 0,
    noOtpDelivery: flag.type === "boolean" && flag.readOnly !== true,
  };
}

export async function inspectCloudDev(fetcher: typeof fetch): Promise<ConnectionStatus> {
  const checks = { api: false, authentication: false, session: false, catalog: false, noOtpDelivery: false };
  try {
    const health = await fetcher(CLOUD_DEV_ORIGIN + "/health/live", connectionFetchOptions());
    if (!health.ok) throw new Error("health");
    await health.body?.cancel(); checks.api = true;
    const response = await fetcher(CLOUD_DEV_ORIGIN + "/swagger/v1/swagger.json", connectionFetchOptions());
    if (!response.ok) throw new Error("contract");
    Object.assign(checks, advertisedContracts(await boundedJson(response)));
  } catch {
    return { environment: "cloud-dev", ready: false, checks, message: "Cloud dev could not be verified. Check connectivity and retry. No credentials were sent." };
  }
  const ready = Object.values(checks).every(Boolean);
  return { environment: "cloud-dev", ready, checks, message: ready
    ? "Cloud dev supports read-only sign-in with OTP delivery disabled."
    : "Cloud dev is reachable but required contracts are not ready. Sign-in is paused; no credentials were sent." };
}

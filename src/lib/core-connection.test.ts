import assert from "node:assert/strict";
import { test } from "node:test";
import { advertisedContracts, boundedJson, CLOUD_DEV_ORIGIN, connectionSettings, inspectCloudDev, type ConnectionConfig } from "./core-connection.ts";
import { createMerchantGateway } from "./merchant-gateway.ts";

function contract(catalog = true, noDelivery = true) {
  return { paths: {
    "/v1/merchant/authenticate": { post: { requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/Auth" } } } } } },
    "/v1/merchant/session": { get: { responses: {} } },
    ...(catalog ? { "/v1/merchant/{merchantId}/catalog": { get: { responses: {} } } } : {}),
  }, components: { schemas: { Auth: { properties: noDelivery ? { allowOtpDelivery: { type: "boolean" } } : {} } } } };
}
function fixture() {
  const config: ConnectionConfig = { mode: "core", environment: "cloud-dev", baseUrl: CLOUD_DEV_ORIGIN };
  let spec: unknown = contract(), fail = false;
  const calls: { url: string; method: string; token: string | null; body?: Record<string, unknown> }[] = [];
  const member = { merchantId: "synthetic", merchantName: "Test merchant", permissions: ["catalog.read"], locationScopeMode: "all_locations" };
  const session = { user: { firstName: "Test", lastName: "Viewer" }, merchantContext: member, availableMerchantContexts: [member] };
  const gateway = createMerchantGateway({ config: () => config, fetcher: (async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(options?.redirect, "error"); assert.equal(options?.credentials, "omit");
    assert.equal(options?.cache, "no-store"); assert.ok(options?.signal);
    assert.equal(new URL(String(url)).origin, CLOUD_DEV_ORIGIN);
    const body = options?.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ url: String(url), method: options?.method ?? "GET", token: new Headers(options?.headers).get("Authorization"), body });
    if (fail) throw new Error("TLS failure with private details that must not be returned");
    if (String(url).endsWith("/health/live")) return Response.json({ status: "Healthy" });
    if (String(url).endsWith("/swagger/v1/swagger.json")) return Response.json(spec);
    if (String(url).endsWith("/authenticate")) return Response.json({ ...session, authToken: "core-bearer-secret" });
    if (String(url).endsWith("/session")) return Response.json(session);
    if (String(url).endsWith("/catalog")) return Response.json({ merchantId: "synthetic", merchantName: "Test merchant", canManage: false, allLocations: true, locationIds: [], extensionSchemaReady: true, items: [], categories: [] });
    assert.fail("Unexpected upstream request");
  }) as typeof fetch });
  const cookies = new Map<string, string>(); let csrf = "";
  async function send(action: "session" | "login" | "catalog" | "logout", method = "GET", payload?: unknown) {
    const response = await gateway.handle(new Request(`http://127.0.0.1:47230/api/merchant/${action}?merchantId=synthetic`, { method,
      headers: { Origin: "http://127.0.0.1:47230", Host: "127.0.0.1:47230", Cookie: [...cookies].map(([k,v]) => `${k}=${v}`).join("; "), "X-CSRF-Token": csrf, "Content-Type": "application/json" },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    }), action);
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0], at = pair.indexOf("=");
      if (header.includes("Max-Age=0")) cookies.delete(pair.slice(0, at)); else cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const body = await response.json(); if (body.csrfToken) csrf = body.csrfToken;
    return { response, body };
  }
  return { send, calls, config, setSpec: (value: unknown) => { spec = value; }, fail: () => { fail = true; } };
}

test("cloud dev requires explicit environment and exact HTTPS origin; production and lookalikes fail closed", () => {
  assert.equal(connectionSettings({ environment: "cloud-dev", baseUrl: CLOUD_DEV_ORIGIN }).base, CLOUD_DEV_ORIGIN);
  for (const base of ["https://core.bereka.io", "http://core.bereka.dev", "https://core.bereka.dev.evil.invalid", "https://core.bereka.dev:444", "https://user:password@core.bereka.dev", "https://core.bereka.dev/path", "https://core.bereka.dev?to=other", "https://core.bereka.dev#other", "http://127.0.0.1:47220"]) {
    assert.throws(() => connectionSettings({ environment: "cloud-dev", baseUrl: base }));
  }
  assert.throws(() => connectionSettings({ baseUrl: CLOUD_DEV_ORIGIN }));
  assert.throws(() => connectionSettings({ environment: "production", baseUrl: CLOUD_DEV_ORIGIN }));
  assert.throws(() => connectionSettings({ environment: "cloud-dev", baseUrl: CLOUD_DEV_ORIGIN, instanceId: "a".repeat(32) }));
});

test("missing catalog or no-delivery capability prevents credential forwarding even with direct POST", async () => {
  for (const spec of [contract(false, true), contract(true, false), {}, { paths: {} }]) {
    const f = fixture(); f.setSpec(spec);
    const boot = await f.send("session"); assert.equal(boot.response.status, 200);
    assert.equal(boot.body.connection.ready, false); assert.equal(boot.body.session, null);
    const login = await f.send("login", "POST", { login: "test", password: "never-forward-this" });
    assert.equal(login.response.status, 503);
    assert.ok(f.calls.every(c => c.method === "GET" && c.token === null && c.body === undefined));
  }
});

test("ready cloud dev forwards no-delivery false, keeps credentials server-side and allows only authenticated reads", async () => {
  const f = fixture();
  assert.equal((await f.send("session")).body.connection.ready, true);
  const login = await f.send("login", "POST", { login: "test", password: "test-only" });
  assert.equal(login.response.status, 200);
  assert.ok(login.response.headers.getSetCookie().every(c => c.startsWith("bereka_vendor_cloud_dev_")));
  assert.ok(!JSON.stringify(login.body).includes("core-bearer-secret"));
  const forwarded = f.calls.find(c => c.method === "POST")!;
  assert.equal(forwarded.body?.allowOtpDelivery, false); assert.equal(forwarded.body?.rememberDevice, false);
  assert.equal((await f.send("catalog")).response.status, 200);
  assert.equal((await f.send("catalog", "PUT", {})).response.status, 405);
  assert.equal((await f.send("logout", "POST")).response.status, 200);
  assert.equal((await f.send("catalog")).response.status, 401);
  assert.ok(f.calls.every(c => c.method === "GET" || c.url === CLOUD_DEV_ORIGIN + "/v1/merchant/authenticate"));
  assert.ok(f.calls.filter(c => /health|swagger/.test(c.url)).every(c => c.token === null));
});

test("deployed contract withdrawal and TLS errors block before secrets leave the portal", async () => {
  const f = fixture(); await f.send("session"); f.setSpec(contract(true, false));
  assert.equal((await f.send("login", "POST", { login: "test", password: "private" })).response.status, 503);
  assert.ok(f.calls.every(c => c.body === undefined));
  const tls = fixture(); tls.fail();
  const result = await tls.send("session"); assert.equal(result.body.connection.ready, false);
  assert.ok(!JSON.stringify(result.body).includes("private details"));
});

test("sessions cannot move between cloud dev and isolated local Core", async () => {
  const f = fixture(); await f.send("session"); await f.send("login", "POST", { login: "test", password: "test-only" });
  const before = f.calls.length;
  f.config.environment = "local"; f.config.baseUrl = "http://127.0.0.1:47220"; f.config.instanceId = "a".repeat(32);
  assert.equal((await f.send("catalog")).response.status, 401);
  assert.equal(f.calls.length, before);
});

test("browser input cannot override no-delivery policy or request unknown authentication options", async () => {
  const f = fixture(); await f.send("session");
  assert.equal((await f.send("login", "POST", { login: "test", password: "test-only", allowOtpDelivery: true })).response.status, 400);
  assert.ok(f.calls.every(c => c.method === "GET"));
});

test("contract parser rejects wrong flag types, read-only flags and cyclic references", () => {
  const spec = contract(); spec.components.schemas.Auth.properties.allowOtpDelivery = { type: "string" };
  assert.equal(advertisedContracts(spec).noOtpDelivery, false);
  assert.equal(advertisedContracts({ paths: spec.paths, components: { schemas: { Auth: { $ref: "#/components/schemas/Auth" } } } }).noOtpDelivery, false);
  assert.equal(advertisedContracts({ paths: spec.paths, components: { schemas: { Auth: { properties: { allowOtpDelivery: { type: "boolean", readOnly: true } } } } } }).noOtpDelivery, false);
});

test("anonymous discovery handles an unavailable health endpoint and oversized contracts", async () => {
  const result = await inspectCloudDev((async () => new Response(null, { status: 503 })) as typeof fetch);
  assert.equal(result.ready, false); assert.equal(result.checks.api, false);
  await assert.rejects(boundedJson(Response.json({ data: "x".repeat(100) }), 20), /oversized/);
});

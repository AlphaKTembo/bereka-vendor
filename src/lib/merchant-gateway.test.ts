import assert from "node:assert/strict";
import { test } from "node:test";
import { createMerchantGateway, createMerchantState } from "./merchant-gateway.ts";

const instance = "a".repeat(32), origin = "http://127.0.0.1:47210";
const membership = { merchantId: "test-shop", merchantName: "Synthetic shop", permissions: ["catalog.read"], locationScopeMode: "all_locations" };
const session = { user: { firstName: "Local", lastName: "Viewer" }, merchantContext: membership, availableMerchantContexts: [membership] };
const catalog = { merchantId: "test-shop", merchantName: "Synthetic shop", items: [], categories: [], canManage: false, allLocations: true, locationIds: [], extensionSchemaReady: true, structure: null };
function fixture() {
  let clock = 0, health: unknown = { instanceId: instance, syntheticOnly: true, outboundHttp: "blocked", catalogPublishing: "paused", backgroundWorkers: false };
  let authStatus = 200, sessionStatus = 200, catalogStatus = 200, authExtra = {}, catalogExtra = {}, permissions = ["catalog.read"];
  const calls: { path: string; method: string; authorization: string | null }[] = [];
  const config = { mode: "core", baseUrl: "http://127.0.0.1:47220", instanceId: instance };
  const gateway = createMerchantGateway({ config: () => config, now: () => clock, fetcher: (async (input: string | URL | Request, options?: RequestInit) => {
    assert.equal(options?.redirect, "error"); assert.equal(options?.cache, "no-store");
    const path = new URL(String(input)).pathname;
    calls.push({ path, method: options?.method ?? "GET", authorization: new Headers(options?.headers).get("Authorization") });
    if (path === "/health/sandbox") return Response.json(health);
    if (path === "/v1/merchant/authenticate") return Response.json({ ...session, authToken: "server-only-secret", ...authExtra }, { status: authStatus });
    if (path === "/v1/merchant/session") return Response.json({ ...session, availableMerchantContexts: [{ ...membership, permissions }] }, { status: sessionStatus });
    if (path === "/v1/merchant/test-shop/catalog") return Response.json({ ...catalog, ...catalogExtra }, { status: catalogStatus });
    assert.fail("Unexpected upstream route " + path);
  }) as typeof fetch });
  let cookies = "", csrf = "";
  async function send(action: "session" | "login" | "logout" | "catalog", options: { method?: string; body?: unknown; headers?: Record<string, string>; query?: string; useCookies?: boolean; internalOrigin?: string } = {}) {
    const response = await gateway.handle(new Request(`${options.internalOrigin ?? origin}/api/merchant/${action}${options.query ?? ""}`, {
      method: options.method ?? "GET", headers: { ...(options.useCookies === false ? {} : { Cookie: cookies }), Origin: origin, "X-CSRF-Token": csrf, "Content-Type": "application/json", ...options.headers }, ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }), action);
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0], name = pair.split("=")[0];
      cookies = cookies.split("; ").filter(c => c && !c.startsWith(name + "=")).concat(header.includes("Max-Age=0") ? [] : [pair]).join("; ");
    }
    assert.match(response.headers.get("cache-control")!, /no-store/);
    const body = await response.json();
    if (body.csrfToken) csrf = body.csrfToken;
    return { response, body };
  }
  const login = () => send("login", { method: "POST", body: { login: "viewer@test.invalid", password: "synthetic-only" } });
  return { send, login, config, calls, get cookies() { return cookies; }, advance: () => { clock += 31 * 60_000; }, badHealth: () => { health = { instanceId: "b".repeat(32), syntheticOnly: false }; }, expireCore: () => { sessionStatus = 401; }, deny: () => { permissions = []; }, badLogin: () => { authStatus = 400; }, otp: () => { authExtra = { requiresOtp: true, authToken: "" }; }, pinReset: () => { authExtra = { user: { ...session.user, pinResetRequired: true } }; }, mismatch: () => { catalogExtra = { merchantId: "foreign" }; }, unavailable: (status: number) => { catalogStatus = status; } };
}

test("read-only sign-in, live session validation, catalog and logout keep bearer off browser", async () => {
  const f = fixture();
  await f.send("session");
  const signedIn = await f.login(); assert.equal(signedIn.response.status, 200);
  assert.ok(!JSON.stringify(signedIn.body).includes("server-only-secret"));
  assert.ok(!f.cookies.includes("server-only-secret"));
  const cookie = signedIn.response.headers.getSetCookie()[0]; assert.match(cookie, /HttpOnly; SameSite=Strict/);
  const read = await f.send("catalog", { query: "?merchantId=test-shop" }); assert.equal(read.response.status, 200);
  assert.equal(read.body.catalog.canManage, false);
  assert.equal(f.calls.find(c => c.path.endsWith("/catalog"))?.authorization, "Bearer server-only-secret");
  assert.equal((await f.send("logout", { method: "POST" })).response.status, 200);
  assert.equal((await f.send("catalog", { query: "?merchantId=test-shop" })).response.status, 401);
  assert.ok(f.calls.every(c => c.method === "GET" || c.path === "/v1/merchant/authenticate"));
});

test("anonymous, forged and expired sessions cannot read catalog", async () => {
  const f = fixture();
  assert.equal((await f.send("catalog", { query: "?merchantId=test-shop" })).response.status, 401);
  assert.equal((await f.send("catalog", { query: "?merchantId=test-shop", headers: { Cookie: "bereka_vendor_session=forged" } })).response.status, 401);
  await f.send("session"); await f.login(); f.advance();
  assert.equal((await f.send("catalog", { query: "?merchantId=test-shop" })).response.status, 401);
});

test("CSRF and foreign-origin sign-in/logout fail before Core access", async () => {
  const f = fixture(); await f.send("session");
  const cases: Record<string, string>[] = [{ Origin: "https://foreign.invalid" }, { "X-CSRF-Token": "" }];
  for (const headers of cases) {
    assert.equal((await f.send("login", { method: "POST", body: {}, headers })).response.status, 403);
    assert.equal((await f.send("logout", { method: "POST", headers })).response.status, 403);
  }
  assert.equal(f.calls.length, 0);
});

test("credentials never go to a remote URL, unverified sandbox or redirects", async () => {
  for (const base of ["https://core.invalid", "http://localhost:47220", "http://user:secret@127.0.0.1:47220", "http://127.0.0.1:47220/path", "http://127.0.0.1:47220?next=x"]) {
    const f = fixture(); f.config.baseUrl = base;
    assert.equal((await f.send("session")).response.status, 503); assert.equal(f.calls.length, 0);
  }
  const f = fixture(); await f.send("session"); f.badHealth();
  assert.equal((await f.login()).response.status, 503);
  assert.ok(f.calls.every(c => c.path === "/health/sandbox" && c.authorization === null));
});

test("foreign merchant and revoked permissions are checked afresh, never catalog-fetched", async () => {
  const f = fixture(); await f.send("session"); await f.login();
  assert.equal((await f.send("catalog", { query: "?merchantId=foreign" })).response.status, 403);
  f.deny(); assert.equal((await f.send("catalog", { query: "?merchantId=test-shop" })).response.status, 403);
  assert.ok(!f.calls.some(c => c.path.endsWith("/catalog")));
});

test("wrong credentials/code, OTP challenge and required PIN reset never create sessions", async () => {
  for (const kind of ["badLogin", "otp", "pinReset"] as const) {
    const f = fixture(); await f.send("session"); f[kind](); const result = await f.login();
    assert.equal(result.response.status, kind === "badLogin" ? 400 : kind === "pinReset" ? 403 : 200);
    if (kind === "otp") assert.equal(result.body.requiresOtp, true);
    assert.ok(!f.cookies.includes("bereka_vendor_session="));
  }
});

test("Core token revocation clears the portal session", async () => {
  const f = fixture(); await f.send("session"); await f.login(); f.expireCore();
  const result = await f.send("catalog", { query: "?merchantId=test-shop" });
  assert.equal(result.response.status, 401); assert.match(result.response.headers.get("set-cookie")!, /Max-Age=0/);
});

test("catalog mismatch, missing, forbidden and conflict responses display no stale data", async () => {
  for (const status of [403, 404, 409]) {
    const f = fixture(); await f.send("session"); await f.login(); f.unavailable(status);
    const result = await f.send("catalog", { query: "?merchantId=test-shop" }); assert.equal(result.response.status, status); assert.equal(result.body.catalog, undefined);
  }
  const f = fixture(); await f.send("session"); await f.login(); f.mismatch();
  assert.equal((await f.send("catalog", { query: "?merchantId=test-shop" })).response.status, 502);
});

test("write methods and unknown mode fail closed; practice mode stays explicit", async () => {
  const f = fixture();
  assert.equal((await f.send("catalog", { method: "POST", body: {} })).response.status, 405);
  assert.equal((await f.send("catalog", { method: "PUT", body: {} })).response.status, 405);
  assert.equal(f.calls.length, 0);
  f.config.mode = "typo"; assert.equal((await f.send("session")).response.status, 404);
  f.config.mode = "practice"; assert.equal((await f.send("session")).body.mode, "practice");
});

test("bounded login attempts and request validation block before forwarding secrets", async () => {
  const f = fixture(); await f.send("session");
  assert.equal((await f.send("login", { method: "POST", body: { login: "", password: "" } })).response.status, 400);
  assert.equal((await f.send("login", { method: "POST", body: { login: "x", password: "x".repeat(5000) } })).response.status, 413);
  for (let i = 0; i < 18; i++) await f.send("login", { method: "POST", body: {} });
  assert.equal((await f.login()).response.status, 429);
  assert.equal(f.calls.length, 0);
});

test("default mode requires configured Core and never silently enters practice", async () => {
  const gateway = createMerchantGateway({ config: () => ({}) });
  const result = await gateway.handle(new Request(origin + "/api/merchant/session"), "session");
  assert.equal(result.status, 503);
  assert.equal((await result.json()).mode, undefined);
});

test("browser-visible Host is checked when Next normalizes its internal URL", async () => {
  const f = fixture(); await f.send("session");
  const result = await f.send("logout", { method: "POST", headers: { Host: "127.0.0.1:47210" }, internalOrigin: "http://localhost:47210" });
  assert.equal(result.response.status, 200);
  assert.equal((await f.send("logout", { method: "POST", headers: { Host: "127.0.0.1:1234" } })).response.status, 403);
  const state = createMerchantState();
  const first = createMerchantGateway({ config: () => ({ mode: "practice" }), state });
  const second = createMerchantGateway({ config: () => ({ mode: "core" }), state });
  assert.equal((await first.handle(new Request(origin + "/api/merchant/session"), "session")).status, 200);
  assert.equal((await second.handle(new Request(origin + "/api/merchant/session"), "session")).status, 503);
});

// Actual portal -> Core HTTP checks. Only generated synthetic sandbox accounts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [base, accountsFile] = process.argv.slice(2);
const url = new URL(base);
assert.equal(url.protocol, "http:"); assert.equal(url.hostname, "127.0.0.1"); assert.ok(url.port);
const config = JSON.parse(await readFile(accountsFile, "utf8"));
assert.equal(new URL(config.baseUrl).hostname, "127.0.0.1");
const proof = await (await fetch(config.baseUrl + "/health/sandbox", { redirect: "error", signal: AbortSignal.timeout(5000) })).json();
assert.equal(proof.syntheticOnly, true); assert.equal(proof.outboundHttp, "blocked"); assert.equal(proof.catalogPublishing, "paused"); assert.equal(proof.backgroundWorkers, false);
let checks = 0;
function check(condition, label) { assert.ok(condition, label); checks++; console.log("PASS " + label); }
function client() {
  let cookies = new Map(), csrf = "";
  async function request(path, method = "GET", body, extra = {}) {
    const response = await fetch(base + path, { method, redirect: "error", signal: AbortSignal.timeout(20000), headers: { Origin: base, Cookie: [...cookies].map(([k,v]) => `${k}=${v}`).join("; "), "Content-Type": "application/json", "X-CSRF-Token": csrf, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0], at = pair.indexOf("=");
      if (cookie.includes("Max-Age=0")) cookies.delete(pair.slice(0, at));
      else cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = {}; }
    if (data.csrfToken) csrf = data.csrfToken;
    return { response, data, text };
  }
  async function signIn(key, wrong = false) {
    await request("/api/merchant/session");
    const account = config.accounts.find(a => a.Key === key); assert.ok(account);
    return request("/api/merchant/login", "POST", { login: account.Login, password: wrong ? "wrong-synthetic-password" : account.Password });
  }
  return { request, signIn, getCookie: () => [...cookies].map(([k,v]) => `${k}=${v}`).join("; ") };
}

const anon = client();
check((await anon.request("/api/merchant/catalog?merchantId=m2shop01")).response.status === 401, "anonymous catalog denied");
check((await anon.signIn("manager", true)).response.status === 400, "wrong password rejected");
check((await anon.request("/api/merchant/login", "POST", {}, { Origin: "https://foreign.invalid" })).response.status === 403, "cross-origin login rejected");

let baseline;
for (const key of ["manager", "viewer", "location_manager", "foreign_manager", "no_catalog"]) {
  const c = client(), login = await c.signIn(key);
  check(login.response.status === 200, key + " signed in through actual Core");
  check(!login.text.includes("authToken") && !login.text.includes("trustedDeviceToken"), key + " has no browser bearer");
  check(login.response.headers.getSetCookie().every(v => v.includes("HttpOnly") && v.includes("SameSite=Strict")), key + " cookie protection");
  const own = key === "foreign_manager" ? "m2shop02" : "m2shop01";
  const read = await c.request("/api/merchant/catalog?merchantId=" + own);
  check(read.response.status === (key === "no_catalog" ? 403 : 200), key + " catalog permission enforced");
  check(read.response.headers.get("cache-control").includes("no-store"), key + " catalog not cached");
  if (key === "manager" || key === "viewer") {
    const coffee = read.data.catalog.items.find(i => i.item.id === 21);
    check(coffee?.item.details.price === 3 && coffee.item.details.currency === "USD" && coffee.productId === 201 && coffee.variantId === 301, key + " exact shared coffee values and identities");
    const snapshot = JSON.stringify(read.data.catalog.items);
    baseline ??= snapshot;
    check(baseline === snapshot, key + " same shared catalog, no second master");
    check((await c.request("/api/merchant/catalog?merchantId=" + own)).text === read.text, key + " reload unchanged");
  }
  check((await c.request("/api/merchant/catalog?merchantId=" + (own === "m2shop01" ? "m2shop02" : "m2shop01"))).response.status === 403, key + " foreign merchant denied");
  check((await c.request("/api/merchant/catalog?merchantId=" + own, "POST", {})).response.status === 405, key + " catalog POST blocked");
  check((await c.request("/api/merchant/catalog?merchantId=" + own, "PUT", {})).response.status === 405, key + " catalog PUT blocked");
  const oldCookie = c.getCookie();
  check((await c.request("/api/merchant/logout", "POST")).response.status === 200, key + " signed out");
  check((await c.request("/api/merchant/catalog?merchantId=" + own, "GET", undefined, { Cookie: oldCookie })).response.status === 401, key + " old cookie revoked");
}
const importer = await anon.request("/api/menu-import", "POST", { images: [] });
check(importer.response.status === 403, "paid photo import blocked in read-only mode");
check((await anon.request("/api/merchant/catalog/items", "POST", {})).response.status === 404, "no item write route");
console.log(`${checks} actual portal/Core HTTP checks passed. No catalog writes or external providers.`);

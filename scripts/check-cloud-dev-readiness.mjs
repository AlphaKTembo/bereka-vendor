// Anonymous deployed-contract check. This runner cannot send credentials or POST.
import assert from "node:assert/strict";
import { createMerchantGateway } from "../src/lib/merchant-gateway.ts";
import { CLOUD_DEV_ORIGIN } from "../src/lib/core-connection.ts";

let requests = 0;
const gateway = createMerchantGateway({ config: () => ({ environment: "cloud-dev", baseUrl: CLOUD_DEV_ORIGIN }),
  fetcher: async (url, options) => {
    assert.equal(new URL(String(url)).origin, CLOUD_DEV_ORIGIN);
    assert.equal(options?.method ?? "GET", "GET");
    assert.equal(options?.body, undefined);
    assert.equal(new Headers(options?.headers).has("Authorization"), false);
    assert.ok(["/health/live", "/swagger/v1/swagger.json"].includes(new URL(String(url)).pathname));
    requests++;
    return fetch(url, options);
  },
});
const response = await gateway.handle(new Request("http://127.0.0.1:47230/api/merchant/session"), "session");
assert.equal(response.status, 200);
const data = await response.json();
assert.equal(data.session, null);
console.log(JSON.stringify({ ...data.connection, anonymousRequests: requests, credentialsSent: false, deploymentPerformed: false }, null, 2));

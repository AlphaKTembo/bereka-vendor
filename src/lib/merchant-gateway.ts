// Server-only gateway: no generic proxy, merchant API keys or catalog write path.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { authenticationSchema, canReadCatalog, catalogSchema, sessionSchema } from "./core-contract.ts";
import { boundedJson, connectionFetchOptions, ConnectionError, connectionSettings, inspectCloudDev, type ConnectionConfig } from "./core-connection.ts";

const SESSION = "bereka_vendor_session";
const CSRF = "bereka_vendor_csrf";
const TTL = 30 * 60_000;
const loginSchema = z.object({ login: z.string().trim().min(1).max(254), password: z.string().min(1).max(256), otpCode: z.string().regex(/^\d{6}$/).optional() }).strict();
type GatewayState = { sessions: Map<string, { token: string; expires: number; connection: string }>; attempts: number; windowStart: number };
type Dependencies = { config: () => ConnectionConfig; fetcher?: typeof fetch; now?: () => number; state?: GatewayState };
export function createMerchantState(now = Date.now()): GatewayState {
  return { sessions: new Map(), attempts: 0, windowStart: now };
}
const GatewayError = ConnectionError;
function equal(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
function cookie(request: Request, name: string) {
  return request.headers.get("cookie")?.split(";").map(p => p.trim()).find(p => p.startsWith(name + "="))?.slice(name.length + 1) ?? "";
}
function setCookie(request: Request, name: string, value: string, maxAge: number) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store, private", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" } });
}

export function createMerchantGateway({ config, fetcher = fetch, now = Date.now, state = createMerchantState(now()) }: Dependencies) {
  const { sessions } = state;
  // Bound unauthenticated attempts across all clients. Core also enforces its own rules.
  const settings = () => connectionSettings(config());
  const cookieNames = () => settings().environment === "cloud-dev"
    ? { session: "bereka_vendor_cloud_dev_session", csrf: "bereka_vendor_cloud_dev_csrf" }
    : { session: SESSION, csrf: CSRF };
  async function upstream(path: string, token?: string, body?: unknown) {
    const c = settings();
    const options = connectionFetchOptions();
    if (c.environment === "cloud-dev") {
      const proof = await inspectCloudDev(fetcher);
      if (!proof.ready) throw new GatewayError(503, proof.message);
    } else {
      // Local ownership/provider proof remains mandatory and is not reusable for cloud dev.
      const health = await fetcher(c.base + "/health/sandbox", options);
      const proof = await boundedJson(health) as Record<string, unknown>;
      if (!health.ok || proof.instanceId !== c.instance || proof.syntheticOnly !== true || proof.outboundHttp !== "blocked" || proof.catalogPublishing !== "paused" || proof.backgroundWorkers !== false)
        throw new GatewayError(503, "The isolated Core sandbox could not be verified.");
    }
    return fetcher(c.base + path, { ...options, signal: AbortSignal.timeout(8_000),
      method: body === undefined ? "GET" : "POST",
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  function csrf(request: Request) {
    const supplied = request.headers.get("x-csrf-token") ?? "";
    // Next's internal request URL may normalize the hostname to localhost.
    // Validate the browser-visible Host instead; this local-only mode never trusts forwarded hosts.
    const host = request.headers.get("host") ?? new URL(request.url).host;
    const visible = new URL(`http://${host}`);
    if (visible.hostname !== "127.0.0.1" || !visible.port || request.headers.get("origin") !== visible.origin || !/^[a-f0-9]{64}$/.test(supplied) || !equal(cookie(request, cookieNames().csrf), supplied))
      throw new GatewayError(403, "Reload this page before trying again.");
  }
  function removeSession(request: Request) { sessions.delete(cookie(request, cookieNames().session)); }
  async function current(request: Request) {
    const c = settings();
    const id = cookie(request, cookieNames().session), saved = sessions.get(id);
    if (!saved || saved.expires <= now() || saved.connection !== c.identity) {
      sessions.delete(id);
      throw new GatewayError(401, "Your session has expired. Please sign in again.");
    }
    const response = await upstream("/v1/merchant/session", saved.token);
    if (response.status === 401 || response.status === 403) {
      sessions.delete(id);
      throw new GatewayError(401, "Your session has expired. Please sign in again.");
    }
    if (!response.ok) throw new GatewayError(503, "Core is unavailable. Try again shortly.");
    const parsed = sessionSchema.parse(await boundedJson(response));
    if (parsed.user.pinResetRequired) {
      sessions.delete(id);
      throw new GatewayError(403, "Your sign-in details need to be updated in the merchant administration portal.");
    }
    return { saved, session: parsed };
  }
  async function handle(request: Request, action: "session" | "login" | "logout" | "catalog") {
    try {
      if (action === "session" && request.method === "GET") {
        // Reading the URL ensures this response is resolved at request time in Next.
        new URL(request.url);
        const mode = config().mode ?? "core";
        if (mode === "practice") return json({ mode });
        const c = settings();
        const connection = c.environment === "cloud-dev" ? await inspectCloudDev(fetcher) : {
          environment: "local", ready: true, message: "Isolated local Core sandbox.",
          checks: { api: true, authentication: true, session: true, catalog: true, noOtpDelivery: true },
        };
        const seed = randomBytes(32).toString("hex");
        let session = null;
        try { if (connection.ready) session = (await current(request)).session; }
        catch (e) { if (!(e instanceof GatewayError) || e.status !== 401) throw e; }
        const response = json({ mode: "core", connection, session, csrfToken: seed });
        response.headers.append("Set-Cookie", setCookie(request, cookieNames().csrf, seed, 24 * 60 * 60));
        if (!session) response.headers.append("Set-Cookie", setCookie(request, cookieNames().session, "", 0));
        return response;
      }
      settings();
      if (action === "login" && request.method === "POST") {
        csrf(request);
        if (now() - state.windowStart >= 60_000) { state.attempts = 0; state.windowStart = now(); }
        if (++state.attempts > 20) throw new GatewayError(429, "Too many sign-in attempts. Please wait a minute.");
        if (!request.headers.get("content-type")?.startsWith("application/json")) throw new GatewayError(415, "Use the sign-in form to continue.");
        const text = await request.text();
        if (Buffer.byteLength(text) > 4096) throw new GatewayError(413, "The sign-in request is too large.");
        let input: z.infer<typeof loginSchema>;
        try { input = loginSchema.parse(JSON.parse(text)); } catch { throw new GatewayError(400, "Enter your login, password or PIN, and a valid code if requested."); }
        const c = settings();
        const response = await upstream("/v1/merchant/authenticate", undefined, { ...input, rememberDevice: false,
          ...(c.environment === "cloud-dev" ? { allowOtpDelivery: false } : {}) });
        if (response.status === 429) throw new GatewayError(429, "Too many sign-in attempts. Please wait a minute.");
        if (response.status === 400 || response.status === 401 || response.status === 403) throw new GatewayError(400, input.otpCode ? "We could not verify that code. Check it and try again." : "We could not sign you in. Check your details and try again.");
        if (!response.ok) throw new GatewayError(503, "Core is unavailable. Try again shortly.");
        const data = authenticationSchema.parse(await boundedJson(response));
        if (data.requiresOtp) {
          if (c.environment === "cloud-dev") throw new GatewayError(503, "OTP delivery remains paused. Use an approved password-based test account.");
          return json({ requiresOtp: true });
        }
        if (!data.authToken || data.user.pinResetRequired) throw new GatewayError(403, "Your sign-in details need to be updated in the merchant administration portal.");
        removeSession(request);
        for (const [id, value] of sessions) if (value.expires <= now()) sessions.delete(id);
        if (sessions.size >= 1000) throw new GatewayError(503, "The local portal is busy. Try again shortly.");
        const id = randomBytes(32).toString("hex");
        sessions.set(id, { token: data.authToken, expires: now() + TTL, connection: c.identity });
        const result = json({ session: sessionSchema.parse(data) });
        result.headers.append("Set-Cookie", setCookie(request, cookieNames().session, id, TTL / 1000));
        return result;
      }
      if (action === "logout" && request.method === "POST") {
        csrf(request); removeSession(request);
        const result = json({ signedOut: true });
        result.headers.append("Set-Cookie", setCookie(request, cookieNames().session, "", 0));
        return result;
      }
      if (action === "catalog" && request.method === "GET") {
        const { saved, session } = await current(request);
        const merchantId = new URL(request.url).searchParams.get("merchantId");
        const matches = session.availableMerchantContexts.filter(m => m.merchantId === merchantId);
        if (matches.length !== 1 || !canReadCatalog(matches[0])) throw new GatewayError(403, "This account cannot view that merchant’s catalog.");
        const response = await upstream(`/v1/merchant/${encodeURIComponent(merchantId!)}/catalog`, saved.token);
        if (response.status === 401) { removeSession(request); throw new GatewayError(401, "Your session has expired. Please sign in again."); }
        if (response.status === 403) throw new GatewayError(403, "This account cannot view that merchant’s catalog.");
        if (response.status === 404) throw new GatewayError(404, "This merchant has no shared catalog available yet.");
        if (response.status === 409) throw new GatewayError(409, "This catalog needs configuration before it can be viewed. Contact your administrator.");
        if (!response.ok) throw new GatewayError(503, "The catalog could not be loaded. Try again shortly.");
        const data = catalogSchema.parse(await boundedJson(response));
        if (data.merchantId !== merchantId) throw new GatewayError(502, "Core returned a different merchant’s catalog. Nothing was displayed.");
        return json({ catalog: data });
      }
      return json({ message: "This portal supports catalog reads only." }, 405);
    } catch (error) {
      const response = json({ message: error instanceof GatewayError ? error.message : "The Core connection could not be verified. Try again shortly." }, error instanceof GatewayError ? error.status : 503);
      if (response.status === 401) response.headers.append("Set-Cookie", setCookie(request, cookieNames().session, "", 0));
      return response;
    }
  }
  return { handle };
}

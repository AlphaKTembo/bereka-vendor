"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Shell } from "./shell";
import { canReadCatalog, money, type MerchantSession, type Membership, type SharedCatalog, type SharedItem } from "@/lib/core-contract";
import type { ConnectionStatus } from "@/lib/core-connection";

const control = "min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base";
const buttonBase = "min-h-12 rounded-xl border border-line px-4 font-semibold disabled:opacity-50";
const button = `${buttonBase} bg-surface`;
type Bootstrap = { mode: "core" | "practice"; connection: ConnectionStatus; session: MerchantSession | null; csrfToken: string };
type ApiResult = { message?: string; session?: MerchantSession; requiresOtp?: boolean; catalog?: SharedCatalog };

async function api(path: string, options?: RequestInit): Promise<{ response: Response; body: ApiResult }> {
  const response = await fetch(`/api/merchant/${path}`, { ...options, cache: "no-store", credentials: "same-origin", redirect: "error" });
  const body = await response.json();
  return { response, body };
}

function locationName(id: number | null | undefined, member: Membership, catalog: SharedCatalog) {
  if (id == null) return "All merchant locations";
  const location = member.locationScopes?.find(l => l.merchantLocationId === id);
  return location?.name ?? location?.merchantLocationName ?? `Merchant location ${catalog.locationIds.indexOf(id) + 1 || "specific"}`;
}
function scopeName(channel: number | null | undefined) {
  return channel == null ? "Both channels / shared" : channel === 30 ? "Customer app" : channel === 10 ? "WhatsApp" : "Channel-specific";
}
function ItemCard({ entry, catalog, member }: { entry: SharedItem; catalog: SharedCatalog; member: Membership }) {
  const details = entry.item.details;
  const category = catalog.categories.find(c => c.id === details.categoryId);
  const availability = ({ "in stock": "In stock", in_stock: "In stock", "out of stock": "Out of stock", out_of_stock: "Out of stock", available: "Available", unavailable: "Unavailable", preorder: "Pre-order" } as Record<string, string>)[details.availability.toLowerCase()] ?? "Availability not specified";
  const steps = catalog.structure?.steps.filter(s => s.productId === entry.productId).sort((a, b) => a.displayOrder - b.displayOrder) ?? [];
  return <article className="space-y-4 rounded-2xl border border-line bg-surface p-5">
    <div className="flex flex-wrap justify-between gap-3">
      <div><p className="text-sm text-muted">{category?.label || category?.name || "Uncategorised"}</p><h2 className="text-lg font-bold">{details.title}</h2></div>
      <p className="font-semibold tabular-nums">{money(details.price, details.currency)}</p>
    </div>
    <p>{details.description || "No description"}</p>
    <p className="text-sm">{entry.item.status.toLowerCase() === "active" ? "Active" : entry.item.status.toLowerCase() === "archived" ? "Archived" : "Inactive"} · {availability}</p>
    {entry.reconciliationRequired && <p className="text-sm text-warn">Catalog identity mapping needs review.</p>}
    {!!entry.definition?.scopes.length && <details>
      <summary className="cursor-pointer font-semibold">Maintained prices and quantity rules</summary>
      <ul className="mt-3 space-y-3">
        {entry.definition.scopes.map((scope, index) => <li key={index} className="rounded-xl bg-surface-2 p-3 text-sm">
          <p className="font-semibold">{locationName(scope.merchantLocationId, member, catalog)} · {scopeName(scope.channelType)}{scope.active ? "" : " · Inactive scope"}</p>
          {scope.prices.length === 0 && <p>No additional maintained price in this scope.</p>}
          {scope.prices.map((price, i) => <p key={i}>{money(price.amount, price.currency)}{price.active ? "" : " · Inactive price"}{price.effectiveFrom ? ` · From ${price.effectiveFrom}` : ""}{price.effectiveTo ? ` · Until ${price.effectiveTo}` : ""}</p>)}
          {scope.policy && <p>Quantity step: {scope.policy.quantityIncrement}{scope.policy.maxQuantityPerOrder != null ? ` · Maximum per order: ${scope.policy.maxQuantityPerOrder}` : ""}{scope.policy.inventoryMode === "sold_out" ? " · Sold out" : scope.policy.inventoryMode === "tracked" ? ` · Stock tracked${scope.policy.stockQuantity != null ? `: ${scope.policy.stockQuantity}` : ""}` : " · Stock not tracked"}</p>}
        </li>)}
      </ul>
    </details>}
    {!!steps.length && <details><summary className="cursor-pointer font-semibold">Choices and extras</summary>
      <ul className="mt-3 space-y-3">{steps.map(step => <li key={step.compositionStepId}>
        <p className="font-semibold">{step.name}{step.active ? "" : " · Inactive"}</p>
        <p className="text-sm">{step.required ? "Required" : "Optional"} · Choose {step.minSelections}–{step.maxSelections}</p>
        <ul className="ms-4 list-disc text-sm">{catalog.structure?.options.filter(o => o.compositionStepId === step.compositionStepId).sort((a, b) => a.displayOrder - b.displayOrder).map((option, i) => <li key={i}>{option.displayName || option.name} · {money(option.priceDelta, details.currency)}{option.active ? "" : " · Inactive"}</li>)}</ul>
      </li>)}</ul>
    </details>}
    <details className="text-sm text-muted"><summary className="cursor-pointer">Technical catalog identities</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 break-all"><dt>Item</dt><dd>{entry.item.id}</dd><dt>External ID</dt><dd>{entry.item.externalId}</dd><dt>Product</dt><dd>{entry.productId ?? "Not mapped"}</dd><dt>Variant</dt><dd>{entry.variantId ?? "Not mapped"}</dd><dt>Version</dt><dd>{entry.item.version}</dd></dl>
    </details>
  </article>;
}

export function MerchantPortal({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [session, setSession] = useState<MerchantSession | null>(null);
  const [merchantId, setMerchantId] = useState("");
  const [catalog, setCatalog] = useState<SharedCatalog | null>(null);
  const [message, setMessage] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [requiresOtp, setRequiresOtp] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const epoch = useRef(0);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const version = ++epoch.current;
      setCatalog(null); setCatalogError(""); setSession(null); setQuery("");
      try {
        const response = await fetch("/api/merchant/session", { cache: "no-store", credentials: "same-origin", redirect: "error" });
        const data = await response.json();
        if (!active || version !== epoch.current) return;
        if (!response.ok) { setMessage(data.message ?? "The merchant connection is unavailable."); return; }
        setBoot(data); setMessage(""); setRequiresOtp(false);
        setSession(data.session ?? null); setMerchantId(data.session?.merchantContext.merchantId ?? "");
      } catch { if (active && version === epoch.current) setMessage("The merchant connection is unavailable. Reload to try again."); }
    }
    void bootstrap();
    const visible = () => { if (document.visibilityState === "visible") void bootstrap(); };
    // Revalidate after returning to a tab or restoring a page from browser history.
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", visible);
    return () => { active = false; document.removeEventListener("visibilitychange", visible); window.removeEventListener("pageshow", visible); };
  }, []);

  useEffect(() => {
    if (!session || !merchantId) return;
    const abort = new AbortController();
    void api(`catalog?merchantId=${encodeURIComponent(merchantId)}`, { signal: abort.signal }).then(({ response, body }) => {
      if (abort.signal.aborted) return;
      if (response.status === 401) { setSession(null); setMessage(body.message ?? "Please sign in again."); }
      else if (!response.ok) setCatalogError(body.message ?? "The catalog could not be loaded.");
      else setCatalog(body.catalog ?? null);
    }).catch(() => { if (!abort.signal.aborted) setCatalogError("The catalog could not be loaded. Try again shortly."); });
    return () => abort.abort();
  }, [session, merchantId, refresh]);

  useEffect(() => { if (message) errorRef.current?.focus(); }, [message]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!boot?.connection.ready) return;
    const form = event.currentTarget, fields = new FormData(form), version = ++epoch.current;
    setBusy(true); setMessage(""); setCatalog(null); setCatalogError(""); setQuery("");
    try {
      const { response, body } = await api("login", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": boot.csrfToken },
        body: JSON.stringify({ login: fields.get("login"), password: fields.get("password"), ...(requiresOtp ? { otpCode: fields.get("otpCode") } : {}) }) });
      if (version !== epoch.current) return;
      if (!response.ok) setMessage(body.message ?? "Sign-in failed. Try again.");
      else if (body.requiresOtp) { setRequiresOtp(true); setMessage("Enter the six-digit verification code for your test account."); }
      else if (body.session) { form.reset(); setRequiresOtp(false); setSession(body.session); setMerchantId(body.session.merchantContext.merchantId); }
    } catch { setMessage("Sign-in could not reach Core. Try again shortly."); }
    finally { setBusy(false); }
  }
  async function signOut() {
    if (!boot) return;
    setBusy(true);
    try {
      const { response, body } = await api("logout", { method: "POST", headers: { "X-CSRF-Token": boot.csrfToken } });
      if (!response.ok) { setMessage(body.message ?? "Sign-out failed. Reload and try again."); return; }
      epoch.current++; setCatalog(null); setSession(null); setMerchantId(""); setQuery(""); setMessage("");
    } catch { setMessage("Sign-out could not be confirmed. Try again."); }
    finally { setBusy(false); }
  }

  if (boot?.mode === "practice") return <Shell>{children}</Shell>;
  const cloudDev = boot?.connection.environment === "cloud-dev";
  const member = session?.availableMerchantContexts.find(m => m.merchantId === merchantId);
  const entries = catalog?.items.filter(i => `${i.item.details.title} ${i.item.details.description}`.toLowerCase().includes(query.toLowerCase())) ?? [];
  return <div className="core-portal min-h-screen bg-bg text-ink">
    <header className="border-b border-line bg-surface px-5 py-4"><div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
      <p className="font-bold">Bereka · Merchant portal</p>
      {session && <div className="flex flex-wrap items-center gap-3"><span>{session.user.firstName} {session.user.lastName}</span><button type="button" className={button} disabled={busy} onClick={signOut}>Sign out</button></div>}
    </div></header>
    <main className="mx-auto max-w-4xl space-y-6 px-5 py-6">
      <p className="rounded-xl border border-line bg-surface-2 p-4 text-sm"><strong>{boot ? cloudDev ? "Cloud dev" : "Local test" : "Core connection"} · Read only.</strong> {boot && !cloudDev ? "Synthetic Core data. " : ""}Catalog editing and publishing are paused.</p>
      {cloudDev && <section aria-labelledby="connection-heading" className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h1 id="connection-heading" className="text-xl font-bold">Cloud-dev connection</h1>
        <p role="status" aria-live="polite">{boot.connection.message}</p>
        <ul className="space-y-1 text-sm">{([
          ["api", "Core API reachable"], ["authentication", "Merchant sign-in"], ["session", "Merchant sessions"],
          ["catalog", "Shared catalog reads"], ["noOtpDelivery", "Sign-in with SMS delivery disabled"],
        ] as const).map(([key, label]) => <li key={key}>{label}: <strong>{boot.connection.checks[key] ? "Available" : "Not verified"}</strong></li>)}</ul>
        <button type="button" className={button} onClick={() => window.location.reload()}>Check connection again</button>
      </section>}
      {message && <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl border border-danger p-4">{message}</p>}
      {!boot && !message && <p role="status">Checking your merchant session…</p>}
      <noscript>JavaScript is required for this merchant preview.</noscript>
      {boot?.connection.ready && !session && <form method="post" action="/api/merchant/login" onSubmit={signIn} aria-labelledby="sign-in-title" className="mx-auto max-w-md space-y-5 rounded-2xl border border-line bg-surface p-6">
        <h1 id="sign-in-title" className="text-2xl font-bold">Merchant sign-in</h1>
        <p className="text-sm text-muted">Use your {cloudDev ? "approved cloud-dev" : "isolated test"} merchant account. All fields are required.</p>
        <div><label htmlFor="merchant-login" className="mb-2 block font-medium">Email or login</label><input id="merchant-login" name="login" type="text" required maxLength={254} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={control} onChange={() => setMessage("")} /></div>
        <div><label htmlFor="merchant-password" className="mb-2 block font-medium">Password or PIN</label><input id="merchant-password" name="password" type={showPassword ? "text" : "password"} required maxLength={256} autoComplete="current-password" className={control} onChange={() => setMessage("")} />
          <button type="button" aria-pressed={showPassword} className="mt-1 min-h-12 underline" onClick={() => setShowPassword(v => !v)}>{showPassword ? "Hide password or PIN" : "Show password or PIN"}</button></div>
        {requiresOtp && <div><label htmlFor="merchant-otp" className="mb-2 block font-medium">Verification code (6 digits)</label><input id="merchant-otp" name="otpCode" type="text" required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code" className={control} /></div>}
        <button type="submit" disabled={busy} className={`${buttonBase} w-full bg-brand text-brand-ink`}>{busy ? "Signing in…" : requiresOtp ? "Verify and sign in" : "Sign in"}</button>
        <p className="text-sm text-muted">For account recovery, contact your Modern backend administrator.</p>
      </form>}
      {session && <>
        <h1 className="text-2xl font-bold">Shared catalog</h1>
        <p className="text-muted">Merchant configuration used by the customer app and WhatsApp. These are authoring values; customer publication is separate.</p>
        <form onSubmit={e => e.preventDefault()} className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1"><label htmlFor="merchant-selection" className="mb-2 block font-medium">Merchant</label><select id="merchant-selection" name="merchantId" className={control} value={merchantId} onChange={e => { setCatalog(null); setCatalogError(""); setQuery(""); setMerchantId(e.target.value); }}>
            {session.availableMerchantContexts.map(m => <option key={m.merchantId} value={m.merchantId}>{m.merchantName}</option>)}
          </select></div><button type="button" className={button} onClick={() => { setCatalog(null); setCatalogError(""); setQuery(""); setRefresh(v => v + 1); }}>Refresh catalog</button>
        </form>
        {member && <p className="text-sm">{member.locationScopeMode === "all_locations" ? "All merchant locations" : `Assigned merchant locations${member.locationScopes?.length ? `: ${member.locationScopes.map(l => l.name ?? l.merchantLocationName ?? "Merchant location").join(", ")}` : ""}`} · {canReadCatalog(member) ? "Catalog viewing permitted" : "No catalog viewing permission"}. This portal provides read-only access for every role.</p>}
        {catalogError ? <p role="alert" className="rounded-xl border border-danger p-4">{catalogError}</p> : !catalog ? <p role="status">Loading shared catalog…</p> : <>
          {!catalog.extensionSchemaReady && <p role="status">Additional catalog definitions are not available in this Core environment.</p>}
          <search><label htmlFor="catalog-search" className="mb-2 block font-medium">Search catalog</label><input id="catalog-search" name="q" type="search" className={control} value={query} onChange={e => setQuery(e.target.value)} /></search>
          <p role="status" className="text-sm text-muted">{entries.length} of {catalog.items.length} items</p>
          {catalog.items.length === 0 ? <p>This merchant’s shared catalog is empty.</p> : entries.length === 0 ? <p>No items match your search.</p> : <div className="space-y-4">{entries.map(entry => <ItemCard key={entry.item.id} entry={entry} catalog={catalog} member={member!} />)}</div>}
        </>}
      </>}
    </main>
  </div>;
}

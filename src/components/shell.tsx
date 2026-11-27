"use client";

import {
  BarChart3,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  History,
  LifeBuoy,
  MessageCircle,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Store,
  Sun,
  Tag,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn, formatTime } from "@/lib/format";
import { setVendorStatus, useNow, usePortal, vendorStatus } from "@/lib/store";
import { isOn, useNotify } from "@/lib/notify";
import { playRing, primeAudio } from "@/lib/sound";
import { useToasts } from "@/lib/toast";
import type { VendorStatus } from "@/lib/types";
import { NotificationsDrawer } from "./notifications-drawer";
import { Button, Drawer } from "./ui";

const navGroups = [
  {
    label: "Operations",
    items: [
      { href: "/", label: "Orders", icon: ClipboardList },
      { href: "/history", label: "History", icon: History },
      { href: "/menu", label: "Menu", icon: UtensilsCrossed },
    ],
  },
  {
    label: "Growth",
    items: [
      { href: "/insights", label: "Insights", icon: BarChart3 },
      { href: "/offers", label: "Offers", icon: Tag },
    ],
  },
  {
    label: "Restaurant",
    items: [
      { href: "/team", label: "Team", icon: Users },
      { href: "/profile", label: "Profile", icon: Store },
    ],
  },
];
const nav = navGroups.flatMap((g) => g.items);

/** Label that slides out beside an icon while the sidebar is collapsed. */
function RailTooltip({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-x-1 -translate-y-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-bg opacity-0 shadow-xl transition duration-150 group-hover/item:translate-x-0 group-hover/item:opacity-100 group-focus-visible/item:translate-x-0 group-focus-visible/item:opacity-100 lg:expanded:hidden"
    >
      {children}
    </span>
  );
}

function toggleRail() {
  const root = document.documentElement;
  const next = root.dataset.rail === "closed" ? "open" : "closed";
  root.dataset.rail = next;
  try {
    localStorage.setItem("bereka-rail", next);
  } catch {
    // Storage can be blocked; the toggle still works for this visit.
  }
}

// Placeholder contact details; the real ones come from the marketplace.
const SUPPORT_PHONE = "+263 77 000 0000";

function toggleTheme() {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("bereka-theme", next);
  } catch {
    // Private windows can block storage; the toggle still works for this visit.
  }
}

const statusDot: Record<VendorStatus, string> = {
  open: "bg-ok",
  paused: "bg-warn",
  closed: "bg-danger",
};

function StatusControl() {
  const portal = usePortal();
  const now = useNow();
  const [open, setOpen] = useState(false);
  if (!portal) return <div className="h-10 w-40 rounded-lg bg-surface-2" />;

  const status = vendorStatus(portal.vendor, now);
  const label =
    status === "open"
      ? "Receiving orders"
      : status === "paused" && portal.vendor.pausedUntil
        ? `Paused until ${formatTime(portal.vendor.pausedUntil)}`
        : "Closed";
  const options: { label: string; hint: string; current: boolean; run: () => void }[] = [
    {
      label: "Receive orders",
      hint: "Customers can order from you now",
      current: status === "open",
      run: () => setVendorStatus("open"),
    },
    {
      label: "Pause for 30 minutes",
      hint: "Reopens by itself afterwards",
      current: false,
      run: () => setVendorStatus("paused", 30),
    },
    {
      label: "Pause for 1 hour",
      hint: "Reopens by itself afterwards",
      current: false,
      run: () => setVendorStatus("paused", 60),
    },
    {
      label: "Close",
      hint: "Stays closed until you reopen",
      current: status === "closed",
      run: () => setVendorStatus("closed"),
    },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Restaurant status: ${label}. Change`}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2"
      >
        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", statusDot[status])} />
        <span className="hidden max-w-40 truncate sm:inline">{label}</span>
        <span className="sm:hidden">{status === "open" ? "Open" : status === "paused" ? "Paused" : "Closed"}</span>
        <ChevronDown size={16} className="shrink-0 text-muted" />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-lg"
          >
            {options.map((o) => (
              <button
                key={o.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  o.run();
                  setOpen(false);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className="block text-sm text-muted">{o.hint}</span>
                </span>
                {o.current && <Check size={18} className="shrink-0 text-ok" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const RING_EVERY_MS = 3000;

/**
 * Rings on every screen while a new order waits, until it is accepted,
 * declined or silenced here. A later order rings again even after silencing.
 */
function NewOrderRinger() {
  const portal = usePortal();
  const pathname = usePathname();
  const [silenced, setSilenced] = useState<string[]>([]);
  const ringing = portal && !portal.muted
    ? portal.orders.filter((o) => o.status === "new" && !silenced.includes(o.id))
    : [];
  const shouldRing = ringing.length > 0;

  useEffect(() => primeAudio(), []);
  useEffect(() => {
    if (!shouldRing) return;
    playRing();
    const timer = setInterval(playRing, RING_EVERY_MS);
    return () => clearInterval(timer);
  }, [shouldRing]);

  if (!shouldRing) return null;
  const label =
    ringing.length === 1 ? `New order #${ringing[0].number} is waiting` : `${ringing.length} new orders are waiting`;

  return (
    <div
      role="alert"
      className="attention mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand bg-brand-soft px-4 py-2.5 text-brand"
    >
      <div className="flex items-center gap-3">
        <BellRing size={20} className="ring-wiggle shrink-0" />
        <div>
          <p className="font-semibold">{label}</p>
          <p className="text-sm">Ringing until you accept or decline{pathname === "/" ? " below" : ""}.</p>
        </div>
      </div>
      <div className="flex gap-2">
        {pathname !== "/" && (
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink hover:opacity-90"
          >
            View orders
          </Link>
        )}
        <Button onClick={() => setSilenced((s) => [...s, ...ringing.map((o) => o.id)])}>
          <BellOff size={16} />
          Silence
        </Button>
      </div>
    </div>
  );
}

/** Shown on every screen so nobody misses that orders are switched off. */
function NotReceivingBanner() {
  const portal = usePortal();
  const now = useNow();
  if (!portal || !now) return null;
  const status = vendorStatus(portal.vendor, now);
  if (status === "open") return null;

  return (
    <div
      role="status"
      className={cn(
        "mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5",
        status === "paused" ? "border-warn bg-warn-soft text-warn" : "border-danger bg-danger-soft text-danger",
      )}
    >
      <div>
        <p className="font-semibold">
          {status === "paused" && portal.vendor.pausedUntil
            ? `Orders are paused until ${formatTime(portal.vendor.pausedUntil)}`
            : "You are closed and not receiving orders"}
        </p>
        <p className="text-sm">Customers cannot order from you right now.</p>
      </div>
      <Button onClick={() => setVendorStatus("open")}>Start receiving orders</Button>
    </div>
  );
}

function Toaster() {
  const toasts = useToasts();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex max-w-md items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-bg shadow-lg"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** The restaurant's logo from its profile, or the Bereka mark until one is set. */
function BrandMark({ logo, className }: { logo: string | null; className?: string }) {
  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- data URL from the profile editor
      <img src={logo} alt="" className={cn("h-8 w-8 shrink-0 rounded-lg border border-line object-cover", className)} />
    );
  }
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand font-bold text-brand-ink",
        className,
      )}
    >
      B
    </span>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const portal = usePortal();
  const [support, setSupport] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const notifyState = useNotify();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const newCount = portal?.orders.filter((o) => o.status === "new").length ?? 0;
  const me = portal?.team[0];
  const now = useNow();
  const railStatus = portal && now ? vendorStatus(portal.vendor, now) : null;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 z-30 hidden h-screen w-[4.5rem] shrink-0 flex-col border-r border-rail-line bg-rail text-rail-ink transition-[width] duration-300 ease-out md:flex lg:expanded:w-64">
        <Link
          href="/profile"
          aria-label={`${portal?.vendor.name ?? "Restaurant"} profile`}
          className="group/item relative mx-3 mt-4 mb-2 flex items-center justify-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-rail-2 lg:expanded:justify-start"
        >
          <BrandMark
            logo={portal?.profile.logo ?? null}
            className="h-9 w-9 rounded-xl shadow-[0_6px_18px_-6px_var(--rail-brand)]"
          />
          <span className="hidden min-w-0 lg:expanded:block">
            <span className="block truncate leading-tight font-semibold">{portal?.vendor.name ?? "Bereka"}</span>
            <span className="mt-0.5 block text-xs leading-tight text-rail-muted">Vendor portal</span>
          </span>
          <RailTooltip>{portal?.vendor.name ?? "Profile"}</RailTooltip>
        </Link>

        <nav aria-label="Main" className="flex-1 px-3 py-2">
          {navGroups.map((group, i) => (
            <div key={group.label} className={i > 0 ? "mt-5" : undefined}>
              <p className="mb-2 hidden px-3 text-[0.6875rem] font-semibold tracking-[0.14em] text-rail-muted/60 uppercase lg:expanded:block">
                {group.label}
              </p>
              {i > 0 && <div aria-hidden className="mx-auto mb-3 h-px w-6 bg-rail-line lg:expanded:hidden" />}
              <ul className="space-y-1">
                {group.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group/item relative flex h-10 items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150 lg:expanded:justify-start",
                          active
                            ? "bg-rail-brand/[0.08] font-semibold text-rail-ink"
                            : "text-rail-muted hover:bg-rail-2 hover:text-rail-ink",
                        )}
                      >
                        {active && (
                          <span
                            aria-hidden
                            className="rail-active-bar absolute top-2 bottom-2 -left-3 w-[3px] rounded-r-full bg-rail-brand"
                          />
                        )}
                        <Icon
                          size={18}
                          strokeWidth={active ? 2.25 : 2}
                          className={cn("shrink-0 transition-colors", active && "text-rail-brand")}
                        />
                        <span className="sr-only lg:expanded:not-sr-only lg:expanded:flex-1 lg:expanded:truncate">
                          {label}
                        </span>
                        {href === "/" && newCount > 0 && (
                          <>
                            <span className="hidden items-center gap-1.5 rounded-full bg-rail-brand/15 py-0.5 pr-2 pl-1.5 text-[0.6875rem] font-semibold text-rail-brand tabular-nums lg:expanded:inline-flex">
                              <span className="relative flex h-1.5 w-1.5">
                                <span className="absolute inset-0 animate-ping rounded-full bg-rail-brand opacity-75 motion-reduce:hidden" />
                                <span className="relative h-1.5 w-1.5 rounded-full bg-rail-brand" />
                              </span>
                              {newCount} new
                            </span>
                            <span className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-rail-brand px-1 text-center text-[0.625rem] leading-4 font-semibold text-white tabular-nums ring-2 ring-rail lg:expanded:hidden">
                              {newCount}
                            </span>
                          </>
                        )}
                        <RailTooltip>
                          {label}
                          {href === "/" && newCount > 0 ? ` · ${newCount} new` : ""}
                        </RailTooltip>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-1 px-3 pb-3">
          <button
            type="button"
            onClick={() => setSupport(true)}
            className="group/item relative flex h-10 w-full items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium text-rail-muted transition-colors hover:bg-rail-2 hover:text-rail-ink lg:expanded:justify-start"
          >
            <LifeBuoy size={18} className="shrink-0" />
            <span className="sr-only lg:expanded:not-sr-only">Help and support</span>
            <RailTooltip>Help and support</RailTooltip>
          </button>
          <button
            type="button"
            onClick={toggleRail}
            aria-label="Collapse or expand sidebar"
            className="group/item relative hidden h-10 w-full items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium text-rail-muted transition-colors hover:bg-rail-2 hover:text-rail-ink lg:flex lg:expanded:justify-start"
          >
            <PanelLeftClose size={18} className="hidden shrink-0 expanded:block" />
            <PanelLeftOpen size={18} className="hidden shrink-0 collapsed:block" />
            <span className="hidden lg:expanded:inline">Collapse</span>
            <RailTooltip>Expand sidebar</RailTooltip>
          </button>

          {me && (
            <Link
              href="/team"
              className="group/item relative mt-2 flex items-center justify-center gap-3 rounded-2xl p-1.5 ring-rail-line transition-colors hover:bg-rail-2 lg:expanded:p-2 lg:expanded:ring-1"
            >
              <span className="relative shrink-0">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-linear-to-br from-rail-brand to-[#ff9a62] text-sm font-bold text-white">
                  {me.name.slice(0, 1)}
                </span>
                {railStatus && (
                  <span
                    aria-hidden
                    className={cn("absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-rail", statusDot[railStatus])}
                  />
                )}
              </span>
              <span className="hidden min-w-0 flex-1 lg:expanded:block">
                <span className="block truncate text-sm font-semibold">{me.name}</span>
                <span className="block truncate text-xs text-rail-muted">{me.position}</span>
              </span>
              <span className="sr-only">
                {me.name}, {me.position}
                {railStatus ? `. Restaurant is ${railStatus}` : ""}
              </span>
              <RailTooltip>{me.name}</RailTooltip>
            </Link>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-md md:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="shrink-0 md:hidden">
              <BrandMark logo={portal?.profile.logo ?? null} />
            </span>
            <span className="truncate font-bold">{portal?.vendor.name ?? ""}</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusControl />
            <Button
              variant="ghost"
              icon
              aria-label={isOn(notifyState) ? "Notifications are on. Open settings" : "Notifications are off. Open settings"}
              title="Notifications"
              onClick={() => setAlerts(true)}
              className="relative"
            >
              <BellRing size={18} />
              {notifyState && !isOn(notifyState) && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-brand" />
              )}
            </Button>
            <Button variant="ghost" icon aria-label="Help and support" onClick={() => setSupport(true)} className="md:hidden">
              <LifeBuoy size={18} />
            </Button>
            <Button variant="ghost" icon aria-label="Switch light or dark theme" onClick={toggleTheme}>
              <Moon size={18} className="theme-light-only" />
              <Sun size={18} className="theme-dark-only" />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 md:px-8 md:py-8">
          <div className="mx-auto max-w-7xl">
            <NewOrderRinger />
            <NotReceivingBanner />
            {children}
          </div>
        </main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-7 border-t border-line bg-surface md:hidden"
      >
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className={cn(
              "relative flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-[0.625rem] font-medium",
              isActive(href) ? "text-brand" : "text-muted",
            )}
          >
            <Icon size={21} />
            {label}
            {href === "/" && newCount > 0 && (
              <span className="absolute top-1.5 left-1/2 ml-1.5 rounded-full bg-brand px-1.5 text-[0.625rem] font-semibold text-brand-ink tabular-nums">
                {newCount}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <Drawer open={support} onClose={() => setSupport(false)} title="Help and support">
        <p className="text-[0.9375rem] text-muted">
          Our team is available every day from 08:00 to 21:00 (Sunday from 11:00).
        </p>
        <div className="mt-4 space-y-3">
          <a
            href={`tel:${SUPPORT_PHONE.replace(/\s/g, "")}`}
            className="flex items-center gap-4 rounded-xl border border-line p-4 hover:bg-surface-2"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Phone size={20} />
            </span>
            <span>
              <span className="block font-medium">Call about an order</span>
              <span className="block text-sm text-muted">{SUPPORT_PHONE}</span>
            </span>
          </a>
          <a
            href={`https://wa.me/${SUPPORT_PHONE.replace(/\D/g, "")}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-4 rounded-xl border border-line p-4 hover:bg-surface-2"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
              <MessageCircle size={20} />
            </span>
            <span>
              <span className="block font-medium">Get help with your menu</span>
              <span className="block text-sm text-muted">Message us on WhatsApp</span>
            </span>
          </a>
        </div>
      </Drawer>

      <NotificationsDrawer open={alerts} onClose={() => setAlerts(false)} />

      <Toaster />
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="h-8 w-48 rounded-lg bg-surface-2" />
      <div className="h-40 rounded-xl bg-surface-2" />
      <div className="h-40 rounded-xl bg-surface-2" />
    </div>
  );
}

"use client";

import { Check, CircleAlert, CircleCheck, Clock, MessageSquare, Minus, PackageX, Plus, Search, Volume2, VolumeX, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { OrderDrawer, OrderLines } from "@/components/order-drawer";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Chips, Drawer, Modal, PageHeader, Switch, inputClass, textareaClass } from "@/components/ui";
import { cn, formatCountdown, formatDuration, formatMoney, formatTime } from "@/lib/format";
import {
  acceptOrder,
  declineOrder,
  extendOrder,
  dismissGuide,
  handOver,
  isItemAvailable,
  markReady,
  removeOrderItems,
  setBusyExtra,
  setItemAvailability,
  setOptionAvailability,
  setSectionPrep,
  simulateOrder,
  toggleMuted,
  useNow,
  usePortal,
} from "@/lib/store";
import { DELAY_REASONS, delayMessage, itemsRemovedMessage, type DelayReason } from "@/lib/customer-update";
import { removeLines } from "@/lib/remove-items";
import type { Order, PortalState } from "@/lib/types";

const DECLINE_REASONS = ["Item out of stock", "Kitchen too busy", "Closing soon"];

function itemCount(order: Order): string {
  const n = order.lines.reduce((sum, l) => sum + l.qty, 0);
  return `${n} item${n === 1 ? "" : "s"}`;
}

function CardShell({
  order,
  onOpen,
  highlight,
  meta,
  onRemoveLine,
  children,
}: {
  order: Order;
  onOpen: () => void;
  highlight?: boolean;
  /** Shows a "−" button on each dish, for when the kitchen has run out of it. */
  onRemoveLine?: (index: number) => void;
  meta: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      aria-label={`Order ${order.number}`}
      className={cn(
        "rounded-2xl border bg-surface p-4",
        highlight ? "attention border-brand" : "border-line",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base leading-tight font-bold tabular-nums">#{order.number}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm text-muted">{order.customerName}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">{meta}</div>
      </div>

      <div className="mt-3 border-t border-line pt-3">
        <OrderLines order={order} onRemove={onRemoveLine} />
      </div>
      {order.note && (
        <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
          <span className="font-semibold">Note from customer:</span> {order.note}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm text-muted">
        <span>
          {itemCount(order)} · <span className="tabular-nums">{formatMoney(order.total)}</span>
        </span>
        <button type="button" onClick={onOpen} className="font-semibold text-ink hover:text-brand">
          View details
        </button>
      </div>

      <div className="mt-3">{children}</div>
    </article>
  );
}

function DeclinePanel({ order, onBack }: { order: Order; onBack: () => void }) {
  const [preset, setPreset] = useState<string | null>(null);
  const [text, setText] = useState("");
  const reason = [preset, text.trim()].filter(Boolean).join(": ");

  return (
    <div className="rounded-xl border border-line p-3">
      <p className="text-sm font-semibold">Decline this order?</p>
      <p className="mb-3 text-sm text-muted">A reason is optional. Pick one, type your own, or both.</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Common reasons">
        {DECLINE_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={preset === r}
            onClick={() => setPreset((p) => (p === r ? null : r))}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
              preset === r ? "border-danger bg-danger-soft text-danger" : "border-line text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <textarea
        aria-label="Reason in your own words (optional)"
        placeholder="Type a reason (optional)"
        maxLength={200}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={cn(textareaClass, "mt-3 h-20 resize-none")}
      />
      <div className="mt-3 flex gap-2">
        <Button variant="ghost" onClick={onBack}>
          Go back
        </Button>
        <Button variant="dangerSolid" className="flex-1" onClick={() => declineOrder(order.id, reason)}
        >
          {reason ? "Decline order" : "Decline without a reason"}
        </Button>
      </div>
    </div>
  );
}

function RemoveItemsPanel({
  order,
  first,
  onDone,
  onDecline,
}: {
  order: Order;
  /** The dish whose "−" was pressed; starts with one of it selected. */
  first: number;
  onDone: () => void;
  /** Offered when nothing on the order can be made; only new orders can be declined. */
  onDecline?: () => void;
}) {
  const restaurant = usePortal()?.vendor.name ?? "";
  const [counts, setCounts] = useState<number[]>(() => order.lines.map((_, i) => (i === first ? 1 : 0)));
  const [markSoldOut, setMarkSoldOut] = useState(true);
  const removals = counts.map((qty, index) => ({ index, qty })).filter((r) => r.qty > 0);
  const result = removals.length > 0 ? removeLines(order.lines, removals) : null;
  const everything = counts.every((qty, i) => qty === order.lines[i].qty);
  const message =
    result?.ok &&
    itemsRemovedMessage({
      restaurant,
      orderNumber: order.number,
      removed: result.removed,
      refund: formatMoney(result.refund),
    });
  const setCount = (index: number, qty: number) =>
    setCounts((c) => c.map((n, i) => (i === index ? Math.min(order.lines[i].qty, Math.max(0, qty)) : n)));

  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-sm font-semibold">Remove dishes you can&rsquo;t make</p>
      <p className="mb-3 text-sm text-muted">They come off the order and the customer is refunded for them.</p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {order.lines.map((line, index) => {
          const qty = counts[index];
          const label = line.modifiers.length ? `${line.name} (${line.modifiers.join(", ")})` : line.name;
          return (
            <li key={index} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className={cn("block", qty === line.qty && "text-muted line-through")}>
                  {line.qty}× {line.name}
                </span>
                {line.modifiers.length > 0 && <span className="block text-muted">{line.modifiers.join(", ")}</span>}
              </span>
              {line.qty === 1 ? (
                <Button
                  size="sm"
                  variant={qty ? "danger" : "secondary"}
                  aria-pressed={qty > 0}
                  aria-label={`Remove ${label}`}
                  onClick={() => setCount(index, qty ? 0 : 1)}
                >
                  {qty ? "Removing" : "Remove"}
                </Button>
              ) : (
                <span className="flex items-center gap-1">
                  <Button size="sm" icon aria-label={`Remove one less ${label}`} disabled={qty === 0} onClick={() => setCount(index, qty - 1)}>
                    <Minus size={14} />
                  </Button>
                  <span className={cn("w-16 text-center tabular-nums", qty ? "font-semibold text-danger" : "text-muted")}>
                    {qty ? `−${qty}` : "Keep all"}
                  </span>
                  <Button size="sm" icon aria-label={`Remove one more ${label}`} disabled={qty === line.qty} onClick={() => setCount(index, qty + 1)}>
                    <Plus size={14} />
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={markSoldOut}
          onChange={(e) => setMarkSoldOut(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
        />
        <span>
          <span className="block font-medium">Also mark these as sold out</span>
          <span className="block text-muted">So new customers can&rsquo;t order them. Switch them back on under Sold-out items.</span>
        </span>
      </label>

      {everything ? (
        <p className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          That is every dish on the order.{" "}
          {onDecline ? "Decline the order instead, so the customer gets a full refund." : "Contact support to cancel this order."}
        </p>
      ) : (
        message && (
          <div className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-brand">
              <MessageSquare size={13} />
              The customer will get
            </span>
            <span className="mt-1 block font-medium">{message.title}</span>
            <span className="block text-muted">{message.body}</span>
          </div>
        )
      )}

      <div className="mt-3 grid gap-2">
        {everything && onDecline ? (
          <Button variant="danger" size="lg" onClick={onDecline}>
            Decline order instead
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            disabled={!result?.ok}
            onClick={() => {
              if (removeOrderItems(order.id, removals, markSoldOut)) onDone();
            }}
          >
            {result?.ok ? `Remove and refund ${formatMoney(result.refund)}` : "Choose what to remove"}
          </Button>
        )}
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function NewCard({ order, now, onOpen }: { order: Order; now: number; onOpen: () => void }) {
  const [prep, setPrep] = useState(order.prepMinutes);
  const [mode, setMode] = useState<"decline" | "remove" | null>(null);
  const [first, setFirst] = useState(0);
  const removeLine = (index: number) => {
    setFirst(index);
    setMode("remove");
  };

  return (
    <CardShell
      order={order}
      onOpen={onOpen}
      highlight
      onRemoveLine={mode ? undefined : removeLine}
      meta={
        <>
          <Badge tone="brand">New</Badge>
          <span className="mt-1 block text-sm text-muted">{formatDuration(now - order.placedAt)} ago</span>
        </>
      }
    >
      {mode === "decline" ? (
        <DeclinePanel order={order} onBack={() => setMode(null)} />
      ) : mode === "remove" ? (
        <RemoveItemsPanel order={order} first={first} onDone={() => setMode(null)} onDecline={() => setMode("decline")} />
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium whitespace-nowrap">Ready in</span>
            <div className="flex items-center gap-1">
              <Button icon aria-label="5 minutes less" onClick={() => setPrep((p) => Math.max(5, p - 5))}>
                <Minus size={16} />
              </Button>
              <span className="w-16 text-center font-semibold tabular-nums">{prep} min</span>
              <Button icon aria-label="5 minutes more" onClick={() => setPrep((p) => Math.min(120, p + 5))}>
                <Plus size={16} />
              </Button>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="danger" size="lg" onClick={() => setMode("decline")}>
              Decline
            </Button>
            <Button variant="primary" size="lg" className="flex-1" onClick={() => acceptOrder(order.id, prep)}>
              <Check size={18} />
              Accept order
            </Button>
          </div>
        </>
      )}
    </CardShell>
  );
}

function AddTimePanel({ order, due, onDone }: { order: Order; due: number; onDone: () => void }) {
  const restaurant = usePortal()?.vendor.name ?? "";
  const [minutes, setMinutes] = useState(10);
  const [reason, setReason] = useState<DelayReason>("busy");
  const message = delayMessage({
    restaurant,
    orderNumber: order.number,
    minutes,
    newTime: formatTime(due + minutes * 60_000),
    reason,
  });

  return (
    <div className="rounded-lg border border-line p-3">
      <p className="mb-2 text-sm font-medium">How much longer do you need?</p>
      <Chips
        label="Extra time"
        value={String(minutes)}
        onChange={(v) => setMinutes(Number(v))}
        options={[5, 10, 15, 20].map((m) => ({ value: String(m), label: `+${m} min` }))}
      />
      <p className="mt-3 mb-2 text-sm font-medium">Why? (shown to the customer)</p>
      <Chips
        label="Reason"
        value={reason}
        onChange={setReason}
        options={DELAY_REASONS.map((r) => ({ value: r.value, label: r.label }))}
      />
      <div className="mt-3 rounded-lg bg-brand-soft px-3 py-2 text-sm">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-brand">
          <MessageSquare size={13} />
          The customer will get
        </span>
        <span className="mt-1 block font-medium">{message.title}</span>
        <span className="block text-muted">{message.body}</span>
      </div>
      <div className="mt-3 grid gap-2">
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            extendOrder(order.id, minutes, reason);
            onDone();
          }}
        >
          Add {minutes} min and tell customer
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function PreparingCard({ order, now, onOpen }: { order: Order; now: number; onOpen: () => void }) {
  const start = order.acceptedAt ?? order.placedAt;
  const totalMs = order.prepMinutes * 60_000;
  const due = start + totalMs;
  const remaining = due - now;
  const late = remaining < 0;
  const soon = !late && remaining < 5 * 60_000;
  const progress = Math.min(100, Math.max(0, ((now - start) / totalMs) * 100));
  const [mode, setMode] = useState<"time" | "remove" | null>(null);
  const [first, setFirst] = useState(0);

  return (
    <CardShell
      order={order}
      onOpen={onOpen}
      onRemoveLine={
        mode
          ? undefined
          : (index) => {
              setFirst(index);
              setMode("remove");
            }
      }
      meta={
        <>
          <span
            className={cn(
              "block text-xl font-semibold tabular-nums",
              late ? "text-danger" : soon ? "text-warn" : "text-ink",
            )}
          >
            {formatCountdown(remaining)}
          </span>
          <span className={cn("block text-sm", late ? "font-medium text-danger" : "text-muted")}>
            {late ? "Running late" : "left"}
          </span>
        </>
      }
    >
      <div className="mb-2.5">
        <div
          role="progressbar"
          aria-label="Preparation progress"
          aria-valuenow={Math.round(progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 overflow-hidden rounded-full bg-surface-2"
        >
          <div
            className={cn("h-full rounded-full", late ? "bg-danger" : soon ? "bg-warn" : "bg-ok")}
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-1 text-sm text-muted">
          Promised for {formatTime(due)}
          {order.addedMinutes ? ` · ${order.addedMinutes} min added` : ""}
        </p>
      </div>
      {mode === "time" ? (
        <AddTimePanel order={order} due={due} onDone={() => setMode(null)} />
      ) : mode === "remove" ? (
        <RemoveItemsPanel order={order} first={first} onDone={() => setMode(null)} />
      ) : (
        <div className="flex gap-2">
          <Button size="lg" className="px-3" onClick={() => setMode("time")}>
            More time
          </Button>
          <Button variant="primary" size="lg" className="flex-1" onClick={() => markReady(order.id)}>
            Food is ready
          </Button>
        </div>
      )}
    </CardShell>
  );
}

function HandOverDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [override, setOverride] = useState(false);
  const matches = code === order.courierCode;
  const wrong = code.length === 4 && !matches;
  const canConfirm = matches || override;

  return (
    <Modal
      open
      onClose={onClose}
      title="Give to courier"
      footer={
        <>
          <Button variant="ghost" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            disabled={!canConfirm}
            onClick={() => {
              handOver(order.id, matches ? "code" : "override");
              onClose();
            }}
          >
            <Check size={18} />
            {matches ? "Yes, give to courier" : "Hand over without code"}
          </Button>
        </>
      }
    >
      <p className="text-[0.9375rem] text-muted">Are you sure this is the correct order? Check the bag before it leaves.</p>

      <div className="mt-4 rounded-xl border border-line p-3">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span className="text-xl font-bold tabular-nums">#{order.number}</span>
          <span className="truncate text-sm text-muted">{order.customerName}</span>
        </div>
        <OrderLines order={order} />
        <p className="mt-2 border-t border-line pt-2 text-right text-sm font-semibold tabular-nums">
          {itemCount(order)} · {formatMoney(order.total)}
        </p>
      </div>

      <label className="mt-5 block">
        <span className="block text-sm font-semibold">Courier&rsquo;s code</span>
        <span className="mb-2 block text-sm text-muted">Ask the courier for the 4-digit code in their app.</span>
        <input
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="••••"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
          aria-invalid={wrong}
          className={cn(
            inputClass,
            "h-14 text-center text-2xl font-bold tracking-[0.5em] tabular-nums",
            matches && "border-ok focus:border-ok",
            wrong && "border-danger focus:border-danger",
          )}
        />
      </label>
      <p aria-live="polite" className="mt-2 min-h-5 text-sm">
        {matches && (
          <span className="inline-flex items-center gap-1.5 font-medium text-ok">
            <CircleCheck size={16} /> Code matches. This is the right order.
          </span>
        )}
        {wrong && (
          <span className="inline-flex items-center gap-1.5 font-medium text-danger">
            <CircleAlert size={16} /> That code is for a different order. Check the bag and ask again.
          </span>
        )}
      </p>

      {!matches && (
        <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 hover:bg-surface-2">
          <input
            type="checkbox"
            checked={override}
            onChange={(e) => setOverride(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
          />
          <span className="text-sm">
            <span className="block font-medium">Hand over without the code</span>
            <span className="block text-muted">For when the courier can&rsquo;t show one. This is noted on the order.</span>
          </span>
        </label>
      )}

      <p className="mt-4 text-xs text-muted">
        Practice mode: this order&rsquo;s code is <span className="font-semibold tabular-nums">{order.courierCode}</span>.
      </p>
    </Modal>
  );
}

function ReadyCard({ order, now, onOpen }: { order: Order; now: number; onOpen: () => void }) {
  const waiting = now - (order.readyAt ?? now);
  const [confirming, setConfirming] = useState(false);
  return (
    <CardShell
      order={order}
      onOpen={onOpen}
      meta={
        <>
          <Badge tone="ok">Ready</Badge>
          <span className={cn("mt-1 block text-sm", waiting > 10 * 60_000 ? "font-medium text-warn" : "text-muted")}>
            Waiting {formatDuration(waiting)}
          </span>
        </>
      }
    >
      <p className="mb-2.5 text-sm text-muted">
        Give this order to the courier when they arrive.
      </p>
      <Button variant="primary" size="lg" className="w-full" onClick={() => setConfirming(true)}>
        <Check size={18} />
        Give to courier
      </Button>
      {confirming && <HandOverDialog order={order} onClose={() => setConfirming(false)} />}
    </CardShell>
  );
}

function Column({
  step,
  title,
  hint,
  count,
  tone,
  emptyTitle,
  emptyHint,
  children,
}: {
  step: number;
  title: string;
  hint: string;
  count: number;
  tone: string;
  emptyTitle: string;
  emptyHint: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="mb-3 flex items-center gap-2.5">
        <span
          aria-hidden
          className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold", tone)}
        >
          {step}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 leading-tight font-bold">
            {title}
            <span className="text-sm font-semibold text-muted tabular-nums">{count}</span>
          </h2>
          <p className="text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div className="space-y-3">
        {count === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">{emptyTitle}</p>
            <p className="mt-1 text-sm text-muted">{emptyHint}</p>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function SoldOutDrawer({ portal, now, onClose }: { portal: PortalState; now: number; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  return (
    <Drawer open onClose={onClose} title="Sold-out items">
      <p className="text-[0.9375rem] text-muted">
        Run out of something? Switch it off here and customers will stop seeing it straight away. Switch it back on
        when you have it again.
      </p>
      <div className="relative mt-4">
        <Search size={16} className="pointer-events-none absolute top-3 left-3 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for an item"
          aria-label="Search for an item"
          className={cn(inputClass, "pl-9")}
        />
      </div>

      {portal.sections.map((section) => {
        const items = portal.items.filter((i) => i.sectionId === section.id && i.name.toLowerCase().includes(q));
        if (items.length === 0) return null;
        return (
          <div key={section.id} className="mt-6">
            <h3 className="mb-1 text-sm font-semibold">{section.name}</h3>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {items.map((item) => {
                const available = isItemAvailable(item, now);
                return (
                  <li key={item.id} className="px-3 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-medium">{item.name}</span>
                        <span className={cn("block text-sm", available ? "text-ok" : "text-danger")}>
                          {available
                            ? "On sale"
                            : item.unavailableUntil
                              ? `Sold out until ${formatTime(item.unavailableUntil)}`
                              : "Sold out until you switch it on"}
                        </span>
                      </span>
                      <Switch
                        checked={available}
                        label={`${item.name} on sale`}
                        onChange={(next) => setItemAvailability(item.id, next)}
                      />
                    </div>
                    {!available && !item.unavailableUntil && (
                      <Button size="sm" className="mt-2" onClick={() => setItemAvailability(item.id, false, 60)}>
                        Bring back automatically in 1 hour
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {portal.modifierGroups.map((group) => {
        const options = group.options.filter((o) => o.name.toLowerCase().includes(q));
        if (options.length === 0) return null;
        return (
          <div key={group.id} className="mt-6">
            <h3 className="mb-1 text-sm font-semibold">{group.name}</h3>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {options.map((option) => (
                <li key={option.id} className="flex items-center justify-between gap-3 px-3 py-3">
                  <span className="min-w-0">
                    <span className="block font-medium">{option.name}</span>
                    <span className={cn("block text-sm", option.available ? "text-ok" : "text-danger")}>
                      {option.available ? "On sale" : "Sold out"}
                    </span>
                  </span>
                  <Switch
                    checked={option.available}
                    label={`${option.name} on sale`}
                    onChange={(next) => setOptionAvailability(group.id, option.id, next)}
                  />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Drawer>
  );
}

function PrepTimeDrawer({ portal, onClose }: { portal: PortalState; onClose: () => void }) {
  return (
    <Drawer open onClose={onClose} title="Preparation time">
      <h3 className="font-semibold">Is the kitchen busy right now?</h3>
      <p className="mt-1 mb-3 text-[0.9375rem] text-muted">
        Add extra time to every new order. Customers see the longer wait before they order. Remember to switch it
        off when things calm down.
      </p>
      <Chips
        label="Extra time while busy"
        value={String(portal.busyExtra)}
        onChange={(v) => setBusyExtra(Number(v))}
        options={[
          { value: "0", label: "Not busy" },
          { value: "10", label: "+10 min" },
          { value: "20", label: "+20 min" },
          { value: "30", label: "+30 min" },
        ]}
      />

      <h3 className="mt-8 font-semibold">Usual time for each section</h3>
      <p className="mt-1 mb-3 text-[0.9375rem] text-muted">
        How long it normally takes to prepare food from each part of your menu.
      </p>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {portal.sections.map((section) => (
          <li key={section.id} className="flex items-center justify-between gap-3 px-3 py-3">
            <span className="font-medium">{section.name}</span>
            <div className="flex items-center gap-1">
              <Button
                icon
                aria-label={`${section.name}: 5 minutes less`}
                onClick={() => setSectionPrep(section.id, section.prepMinutes - 5)}
              >
                <Minus size={16} />
              </Button>
              <span className="w-16 text-center font-semibold tabular-nums">{section.prepMinutes} min</span>
              <Button
                icon
                aria-label={`${section.name}: 5 minutes more`}
                onClick={() => setSectionPrep(section.id, section.prepMinutes + 5)}
              >
                <Plus size={16} />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}

function Guide() {
  const steps = [
    { title: "Accept the order", text: "A new order rings until you accept or decline it. Check it and press Accept order." },
    { title: "Prepare the food", text: "The timer shows how long you have. Press Food is ready when it is packed." },
    { title: "Hand it over", text: "Check the courier's code, give them the bag and confirm. The order moves to History." },
  ];
  return (
    <div className="relative mb-6 rounded-2xl border border-line bg-surface px-5 py-4">
      <Button variant="ghost" size="sm" icon aria-label="Hide this guide" onClick={dismissGuide} className="absolute top-2 right-2">
        <X size={16} />
      </Button>
      <h2 className="font-semibold">How orders work</h2>
      <ol className="mt-2 grid gap-3 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
              {i + 1}
            </span>
            <span>
              <span className="block font-medium">{step.title}</span>
              <span className="block text-sm text-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <Button size="sm" className="mt-3" onClick={dismissGuide}>
        Got it
      </Button>
    </div>
  );
}

export default function OrdersPage() {
  const portal = usePortal();
  const now = useNow();
  const [openId, setOpenId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"soldout" | "prep" | null>(null);

  if (!portal || !now) return <PageSkeleton />;

  const byStatus = (status: Order["status"]) =>
    portal.orders.filter((o) => o.status === status).sort((a, b) => a.placedAt - b.placedAt);
  const fresh = byStatus("new");
  const preparing = byStatus("preparing");
  const ready = byStatus("ready");
  const soldOut = portal.items.filter((i) => !isItemAvailable(i, now)).length;
  const opened = portal.orders.find((o) => o.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="New orders appear here by themselves. Each one moves through three steps: New, Preparing and Ready."
        actions={
          <>
            <Button onClick={() => setPanel("soldout")}>
              <PackageX size={17} />
              Sold-out items
              {soldOut > 0 && <Badge tone="danger">{soldOut}</Badge>}
            </Button>
            <Button onClick={() => setPanel("prep")}>
              <Clock size={17} />
              Preparation time
              {portal.busyExtra > 0 && <Badge tone="warn">Busy +{portal.busyExtra} min</Badge>}
            </Button>
            <Button
              aria-pressed={!portal.muted}
              aria-label={portal.muted ? "Order sound is off. Turn on" : "Order sound is on. Turn off"}
              onClick={toggleMuted}
            >
              {portal.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
              {portal.muted ? "Sound off" : "Sound on"}
            </Button>
          </>
        }
      />

      {portal.showGuide && <Guide />}

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <Column
          step={1}
          title="New"
          hint="Accept or decline each order"
          count={fresh.length}
          tone="bg-brand-soft text-brand"
          emptyTitle="No new orders"
          emptyHint="A new order rings until you accept, decline or silence it."
        >
          {fresh.map((o) => (
            <NewCard key={o.id} order={o} now={now} onOpen={() => setOpenId(o.id)} />
          ))}
        </Column>
        <Column
          step={2}
          title="Preparing"
          hint="Mark it ready when packed"
          count={preparing.length}
          tone="bg-warn-soft text-warn"
          emptyTitle="Nothing to prepare"
          emptyHint="Accepted orders move here."
        >
          {preparing.map((o) => (
            <PreparingCard key={o.id} order={o} now={now} onOpen={() => setOpenId(o.id)} />
          ))}
        </Column>
        <Column
          step={3}
          title="Ready"
          hint="Hand the order over"
          count={ready.length}
          tone="bg-ok-soft text-ok"
          emptyTitle="Nothing waiting"
          emptyHint="Finished orders wait here for handover."
        >
          {ready.map((o) => (
            <ReadyCard key={o.id} order={o} now={now} onOpen={() => setOpenId(o.id)} />
          ))}
        </Column>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line px-4 py-2.5">
        <p className="text-sm text-muted">
          <span className="font-medium text-ink">Practice mode.</span> This is sample data. Send yourself a test order
          to try the steps.
        </p>
        <Button size="sm" onClick={simulateOrder}>
          Send test order
        </Button>
      </div>

      <OrderDrawer order={opened} onClose={() => setOpenId(null)} />
      {panel === "soldout" && <SoldOutDrawer portal={portal} now={now} onClose={() => setPanel(null)} />}
      {panel === "prep" && <PrepTimeDrawer portal={portal} onClose={() => setPanel(null)} />}
    </>
  );
}

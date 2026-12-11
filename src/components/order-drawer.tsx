"use client";

import { Minus } from "lucide-react";
import { cn, formatDateTime, formatDuration, formatMoney, formatTime } from "@/lib/format";
import { usePortal } from "@/lib/store";
import type { Order, OrderEventType, OrderLine, OrderStatus } from "@/lib/types";
import { Badge, Drawer, type Tone } from "./ui";

export const statusLabel: Record<OrderStatus, string> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  completed: "Completed",
  declined: "Declined",
  canceled: "Canceled",
};

export const statusTone: Record<OrderStatus, Tone> = {
  new: "brand",
  preparing: "warn",
  ready: "ok",
  completed: "neutral",
  declined: "danger",
  canceled: "danger",
};

const eventLabel: Record<OrderEventType, string> = {
  placed: "Order placed",
  accepted: "Accepted by restaurant",
  extended: "More time added",
  items_removed: "Unavailable items removed",
  ready: "Marked ready",
  handed_over: "Given to courier",
  declined: "Declined by restaurant",
  canceled: "Canceled",
};

/** Picture of each ordered dish, looked up from the menu. */
function useLineImages(order: Order): Map<string, string> {
  const items = usePortal()?.items ?? [];
  const images = new Map<string, string>();
  for (const line of order.lines) {
    const image = items.find((i) => i.id === line.itemId)?.image;
    if (image) images.set(line.itemId, image);
  }
  return images;
}

function LineImage({ src, size }: { src: string | undefined; size: "sm" | "md" }) {
  const box = size === "sm" ? "h-10 w-10" : "h-12 w-12";
  if (!src) return <span className={cn(box, "shrink-0 rounded-lg bg-surface-2")} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- menu photo from any host
    <img src={src} alt="" loading="lazy" className={cn(box, "shrink-0 rounded-lg border border-line object-cover")} />
  );
}

/** Price of each item, plus the line total when more than one was ordered. */
function LinePrice({ line }: { line: OrderLine }) {
  return (
    <span className="shrink-0 text-right tabular-nums">
      <span className="block font-medium">{formatMoney(line.unitPrice * line.qty)}</span>
      {line.qty > 1 && <span className="block text-xs text-muted">{formatMoney(line.unitPrice)} each</span>}
    </span>
  );
}

/** With `onRemove`, each dish gets a "−" button for when the kitchen has run out of it. */
export function OrderLines({ order, onRemove }: { order: Order; onRemove?: (index: number) => void }) {
  const images = useLineImages(order);
  const withImages = images.size > 0;
  return (
    <ul className={withImages ? "space-y-2" : "space-y-1"}>
      {order.lines.map((line, index) => (
        <li key={index} className={cn("flex gap-3 text-sm", withImages && "items-center")}>
          {withImages && <LineImage src={images.get(line.itemId)} size="sm" />}
          <span className="w-6 shrink-0 font-semibold tabular-nums">{line.qty}×</span>
          <span className="min-w-0 flex-1">
            <span className="block">{line.name}</span>
            {line.modifiers.length > 0 && (
              <span className="block text-muted">{line.modifiers.join(", ")}</span>
            )}
          </span>
          <LinePrice line={line} />
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(index)}
              aria-label={`${line.name} not available: remove from order`}
              title="Not available: remove from order"
              className="flex h-8 w-8 shrink-0 items-center justify-center self-start rounded-lg border border-line text-danger transition-colors hover:bg-danger-soft"
            >
              <Minus size={16} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function OrderDrawer({ order, onClose }: { order: Order | null; onClose: () => void }) {
  if (!order) return null;
  return <OrderDrawerBody order={order} onClose={onClose} />;
}

function OrderDrawerBody({ order, onClose }: { order: Order; onClose: () => void }) {
  const images = useLineImages(order);
  const prepActual =
    order.acceptedAt && order.readyAt ? order.readyAt - order.acceptedAt : null;

  return (
    <Drawer open onClose={onClose} title={`Order #${order.number}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={statusTone[order.status]}>{statusLabel[order.status]}</Badge>
        <span className="text-sm text-muted">{order.customerName}</span>
      </div>

      {order.reason && (
        <p className="mt-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">Reason: {order.reason}</p>
      )}
      {order.note && (
        <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">Customer note: {order.note}</p>
      )}

      <h3 className="mt-6 mb-2 text-sm font-semibold">Items</h3>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {order.lines.map((line) => (
          <li key={line.itemId} className={cn("flex gap-3 px-3 py-2.5 text-sm", images.size > 0 && "items-center")}>
            {images.size > 0 && <LineImage src={images.get(line.itemId)} size="md" />}
            <span className="w-6 shrink-0 font-semibold tabular-nums">{line.qty}×</span>
            <span className="min-w-0 flex-1">
              <span className="block">{line.name}</span>
              {line.modifiers.length > 0 && <span className="block text-muted">{line.modifiers.join(", ")}</span>}
            </span>
            <LinePrice line={line} />
          </li>
        ))}
        {order.refunded ? (
          <li className="flex justify-between px-3 py-2.5 text-sm text-danger">
            <span>Refunded for unavailable items</span>
            <span className="tabular-nums">−{formatMoney(order.refunded)}</span>
          </li>
        ) : null}
        <li className="flex justify-between px-3 py-2.5 text-sm font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(order.total)}</span>
        </li>
      </ul>

      <h3 className="mt-6 mb-2 text-sm font-semibold">Timeline</h3>
      <ol className="space-y-3 border-l border-line pl-4">
        {order.events.map((event) => (
          <li key={event.type + event.at} className="relative text-sm">
            <span className="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full bg-muted" />
            <span className="block">
              {eventLabel[event.type]}
              {(event.type === "extended" || event.type === "items_removed" || event.type === "handed_over") && event.note ? `: ${event.note}` : ""}
            </span>
            <span className="block text-muted">{formatDateTime(event.at)}</span>
            {event.customerMessage && (
              <span className="mt-1 block rounded-lg bg-brand-soft px-3 py-2 text-ink">
                <span className="block text-xs font-semibold text-brand">Sent to customer</span>
                {event.customerMessage}
              </span>
            )}
          </li>
        ))}
      </ol>

      {prepActual !== null && (
        <p className="mt-6 text-sm text-muted">
          Prepared in {formatDuration(prepActual)} against a first promise of{" "}
          {order.prepMinutes - (order.addedMinutes ?? 0)} min
          {order.addedMinutes ? ` (${order.addedMinutes} min added later)` : ""}. Placed at{" "}
          {formatTime(order.placedAt)}.
        </p>
      )}
    </Drawer>
  );
}

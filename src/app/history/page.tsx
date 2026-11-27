"use client";

import { Download, Search } from "lucide-react";
import { useState } from "react";
import { OrderDrawer, statusLabel, statusTone } from "@/components/order-drawer";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Chips, EmptyState, PageHeader, inputClass } from "@/components/ui";
import { cn, formatDateTime, formatDuration, formatMoney } from "@/lib/format";
import { usePortal } from "@/lib/store";
import type { Order } from "@/lib/types";

type Filter = "all" | "completed" | "declined" | "canceled";
const PAGE = 25;

function prepResult(order: Order): { text: string; late: boolean } | null {
  if (!order.acceptedAt || !order.readyAt) return null;
  const actual = order.readyAt - order.acceptedAt;
  // Judge against the first promise, so adding time never hides a late order.
  const diff = Math.round(actual / 60_000) - (order.prepMinutes - (order.addedMinutes ?? 0));
  return {
    text: `${formatDuration(actual)} (${diff > 0 ? `${diff} min late` : diff < 0 ? `${-diff} min early` : "on time"})`,
    late: diff > 0,
  };
}

function exportCsv(orders: Order[]) {
  const header = ["Number", "Status", "Customer", "Total (USD)", "Placed", "Closed", "Reason"];
  const rows = orders.map((o) => [
    o.number,
    statusLabel[o.status],
    o.customerName,
    (o.total / 100).toFixed(2),
    new Date(o.placedAt).toISOString(),
    o.closedAt ? new Date(o.closedAt).toISOString() : "",
    o.reason ?? "",
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "bereka-orders.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export default function HistoryPage() {
  const portal = usePortal();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!portal) return <PageSkeleton />;

  const closed = portal.orders
    .filter((o) => o.status === "completed" || o.status === "declined" || o.status === "canceled")
    .sort((a, b) => b.placedAt - a.placedAt);
  const q = query.trim().toLowerCase().replace(/^#/, "");
  const matches = closed.filter(
    (o) =>
      (filter === "all" || o.status === filter) &&
      (q === "" || o.number.includes(q) || o.customerName.toLowerCase().includes(q)),
  );
  const visible = matches.slice(0, shown);
  const count = (status: Filter) => closed.filter((o) => status === "all" || o.status === status).length;
  const opened = portal.orders.find((o) => o.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Order history"
        subtitle="Every finished order from the last 30 days. Tap View to see what was ordered and when."
        actions={
          <Button onClick={() => exportCsv(matches)} disabled={matches.length === 0}>
            <Download size={16} />
            Export {matches.length} to CSV
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Chips
          label="Filter by status"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setShown(PAGE);
          }}
          options={[
            { value: "all", label: "All", count: count("all") },
            { value: "completed", label: "Completed", count: count("completed") },
            { value: "declined", label: "Declined", count: count("declined") },
            { value: "canceled", label: "Canceled", count: count("canceled") },
          ]}
        />
        <div className="relative w-full sm:w-64">
          <Search size={16} className="pointer-events-none absolute top-3 left-3 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Order number or customer"
            aria-label="Search orders"
            className={cn(inputClass, "pl-9")}
          />
        </div>
      </div>

      {matches.length === 0 ? (
        <EmptyState title="No orders match" hint="Try a different status or search." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[45rem] text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Placed</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Time to prepare</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3" aria-label="Details" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((order) => {
                  const prep = prepResult(order);
                  return (
                    <tr key={order.id} className="hover:bg-surface-2">
                      <td className="px-4 py-3">
                        <span className="font-semibold tabular-nums">#{order.number}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDateTime(order.placedAt)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={statusTone[order.status]}>{statusLabel[order.status]}</Badge>
                        {order.reason && <span className="mt-1 block text-xs text-muted">{order.reason}</span>}
                      </td>
                      <td className={cn("px-4 py-3 whitespace-nowrap", prep?.late ? "text-warn" : "text-muted")}>
                        {prep?.text ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">{formatMoney(order.total)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" aria-label={`View order ${order.number}`} onClick={() => setOpenId(order.id)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {matches.length > shown && (
            <div className="border-t border-line p-3 text-center">
              <Button variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
                Show more ({matches.length - shown} left)
              </Button>
            </div>
          )}
        </Card>
      )}

      <OrderDrawer order={opened} onClose={() => setOpenId(null)} />
    </>
  );
}

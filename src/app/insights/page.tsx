"use client";

import { Ban, Banknote, Receipt, Timer, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { PageSkeleton } from "@/components/shell";
import { Button, Card, Chips, PageHeader } from "@/components/ui";
import { formatDate, formatMoney, startOfDay } from "@/lib/format";
import { useNow, usePortal } from "@/lib/store";
import type { Order } from "@/lib/types";

const DAY = 86_400_000;

function Stat({ label, value, hint, icon: Icon }: { label: string; value: string; hint?: string; icon: LucideIcon }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
          <Icon size={15} />
        </span>
        <p className="text-sm text-muted">{label}</p>
      </div>
      <p className="mt-2 text-2xl leading-tight font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
    </Card>
  );
}

interface DayBucket {
  start: number;
  orders: number;
  revenue: number;
}

function DailyChart({ days }: { days: DayBucket[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...days.map((d) => d.revenue));
  // Round the axis top up to a clean figure in whole dollars.
  const step = max > 20_000 ? 5000 : max > 8000 ? 2000 : 1000;
  const top = Math.ceil(max / step) * step;
  const shown = active !== null ? days[active] : null;

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">Sales per day</h2>
          <p className="text-sm text-muted">
            {shown
              ? `${formatDate(shown.start)}: ${formatMoney(shown.revenue)} from ${shown.orders} orders`
              : "Completed orders. Hover or tap a bar for the figures."}
          </p>
        </div>
        <Button size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Show chart" : "Show table"}
        </Button>
      </div>

      {asTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 font-medium">Day</th>
                <th className="py-2 text-right font-medium">Orders</th>
                <th className="py-2 text-right font-medium">Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {days.map((d) => (
                <tr key={d.start}>
                  <td className="py-2">{formatDate(d.start)}</td>
                  <td className="py-2 text-right tabular-nums">{d.orders}</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(d.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-2">
          <div className="flex h-44 flex-col justify-between text-right text-xs text-muted tabular-nums">
            <span>{formatMoney(top).replace(".00", "")}</span>
            <span>{formatMoney(top / 2).replace(".00", "")}</span>
            <span>$0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="relative flex h-44 items-end gap-0.5 border-b border-line"
              onMouseLeave={() => setActive(null)}
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-line" />
              <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line" />
              {days.map((d, i) => (
                <button
                  key={d.start}
                  type="button"
                  aria-label={`${formatDate(d.start)}: ${formatMoney(d.revenue)}, ${d.orders} orders`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(i)}
                  className="relative flex h-full min-w-0 flex-1 items-end"
                >
                  <span
                    className={
                      "block w-full rounded-t-md " + (active === null || active === i ? "bg-chart" : "bg-chart-soft")
                    }
                    style={{ height: `${Math.max(d.revenue > 0 ? 2 : 0, (d.revenue / top) * 100)}%` }}
                  />
                </button>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted">
              <span>{formatDate(days[0].start)}</span>
              {days.length > 10 && <span>{formatDate(days[Math.floor(days.length / 2)].start)}</span>}
              <span>Today</span>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function TopItems({ orders }: { orders: Order[] }) {
  const totals = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const order of orders) {
    for (const line of order.lines) {
      const entry = totals.get(line.itemId) ?? { name: line.name, qty: 0, revenue: 0 };
      entry.qty += line.qty;
      entry.revenue += line.qty * line.unitPrice;
      totals.set(line.itemId, entry);
    }
  }
  const top = [...totals.values()].sort((a, b) => b.qty - a.qty).slice(0, 6);
  const max = Math.max(1, ...top.map((t) => t.qty));

  return (
    <Card className="p-4">
      <h2 className="font-semibold">Best sellers</h2>
      <p className="mb-3 text-sm text-muted">By number sold</p>
      {top.length === 0 ? (
        <p className="text-sm text-muted">No completed orders in this period.</p>
      ) : (
        <ul className="space-y-3">
          {top.map((t) => (
            <li key={t.name}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="truncate">{t.name}</span>
                <span className="shrink-0 tabular-nums">
                  {t.qty} <span className="text-muted">· {formatMoney(t.revenue)}</span>
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-ink/25" style={{ width: `${(t.qty / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Problems({ orders }: { orders: Order[] }) {
  const reasons = new Map<string, number>();
  for (const order of orders) {
    const key = `${order.status === "declined" ? "Declined" : "Canceled"}: ${order.reason ?? "No reason given"}`;
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  }
  const rows = [...reasons.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <Card className="p-4">
      <h2 className="font-semibold">Why orders were lost</h2>
      <p className="mb-3 text-sm text-muted">Declined by you or canceled after acceptance</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">None in this period.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map(([reason, count]) => (
            <li key={reason} className="flex justify-between gap-3 py-2 text-sm">
              <span>{reason}</span>
              <span className="tabular-nums">{count}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function InsightsPage() {
  const portal = usePortal();
  const now = useNow();
  const [range, setRange] = useState<"7" | "30">("7");

  if (!portal || !now) return <PageSkeleton />;

  const dayCount = Number(range);
  const from = startOfDay(now) - (dayCount - 1) * DAY;
  const inRange = portal.orders.filter((o) => o.placedAt >= from);
  const completed = inRange.filter((o) => o.status === "completed");
  const failed = inRange.filter((o) => o.status === "declined" || o.status === "canceled");
  const closedCount = completed.length + failed.length;

  const revenue = completed.reduce((sum, o) => sum + o.total, 0);
  const timed = completed.filter((o) => o.acceptedAt && o.readyAt);
  const avgPrep = timed.length
    ? timed.reduce((sum, o) => sum + (o.readyAt! - o.acceptedAt!), 0) / timed.length / 60_000
    : 0;
  // Measured against the first promise; time added later does not count as on time.
  const onTime = timed.filter(
    (o) => o.readyAt! - o.acceptedAt! <= (o.prepMinutes - (o.addedMinutes ?? 0)) * 60_000,
  ).length;

  const days: DayBucket[] = Array.from({ length: dayCount }, (_, i) => ({
    start: from + i * DAY,
    orders: 0,
    revenue: 0,
  }));
  for (const order of completed) {
    const bucket = days[Math.floor((startOfDay(order.placedAt) - from) / DAY)];
    if (bucket) {
      bucket.orders += 1;
      bucket.revenue += order.total;
    }
  }

  return (
    <>
      <PageHeader
        title="Insights"
        subtitle="How your restaurant is doing. Figures below are sample data for now."
        actions={
          <Chips
            label="Period"
            value={range}
            onChange={setRange}
            options={[
              { value: "7", label: "Last 7 days" },
              { value: "30", label: "Last 30 days" },
            ]}
          />
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Banknote} label="Total sales" value={formatMoney(revenue)} hint={`From ${completed.length} completed orders`} />
        <Stat
          icon={Receipt}
          label="Average order"
          value={completed.length ? formatMoney(revenue / completed.length) : "—"}
          hint="What a customer usually spends"
        />
        <Stat
          icon={Timer}
          label="Ready on time"
          value={timed.length ? `${Math.round((onTime / timed.length) * 100)}%` : "—"}
          hint={timed.length ? `Average ${Math.round(avgPrep)} min to prepare` : undefined}
        />
        <Stat
          icon={Ban}
          label="Orders lost"
          value={closedCount ? `${Math.round((failed.length / closedCount) * 100)}%` : "—"}
          hint={`${failed.length} of ${closedCount} were declined or canceled`}
        />
      </div>

      <div className="mt-4">
        <DailyChart key={range} days={days} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <TopItems orders={completed} />
        <Problems orders={failed} />
      </div>
    </>
  );
}

"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Drawer, EmptyState, PageHeader } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { joinOffer, leaveOffer, usePortal } from "@/lib/store";
import type { Offer, PortalState } from "@/lib/types";

function OfferEditor({ portal, offer, onClose }: { portal: PortalState; offer: Offer; onClose: () => void }) {
  const [percent, setPercent] = useState(Math.max(offer.percent, offer.minPercent));
  const [itemIds, setItemIds] = useState(offer.itemIds);
  const toggle = (id: string) =>
    setItemIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <Drawer
      open
      onClose={onClose}
      title={offer.title}
      footer={
        <>
          {offer.joined && (
            <Button
              variant="danger"
              onClick={() => {
                leaveOffer(offer.id);
                onClose();
              }}
            >
              Leave offer
            </Button>
          )}
          <Button
            variant="primary"
            className="flex-1"
            disabled={itemIds.length === 0}
            onClick={() => {
              joinOffer(offer.id, percent, itemIds);
              onClose();
            }}
          >
            {offer.joined ? "Save changes" : `Join with ${itemIds.length} item${itemIds.length === 1 ? "" : "s"}`}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">{offer.description}</p>

      <h3 className="mt-4 mb-2 text-sm font-semibold">Your discount</h3>
      <div className="flex items-center gap-2">
        <Button
          icon
          aria-label="5 percent less"
          disabled={percent - 5 < offer.minPercent}
          onClick={() => setPercent((p) => p - 5)}
        >
          <Minus size={16} />
        </Button>
        <span className="w-20 text-center text-xl font-semibold tabular-nums">{percent}%</span>
        <Button icon aria-label="5 percent more" disabled={percent >= 50} onClick={() => setPercent((p) => p + 5)}>
          <Plus size={16} />
        </Button>
        <span className="text-sm text-muted">Minimum {offer.minPercent}%</span>
      </div>

      <h3 className="mt-4 mb-2 text-sm font-semibold">Items in the offer</h3>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {portal.items.map((item) => (
          <li key={item.id}>
            <label className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--brand)]"
                checked={itemIds.includes(item.id)}
                onChange={() => toggle(item.id)}
              />
              <span className="flex-1">{item.name}</span>
              {itemIds.includes(item.id) ? (
                <span className="tabular-nums">
                  <span className="text-muted line-through">{formatMoney(item.price)}</span>{" "}
                  {formatMoney(Math.round(item.price * (1 - percent / 100)))}
                </span>
              ) : (
                <span className="text-muted tabular-nums">{formatMoney(item.price)}</span>
              )}
            </label>
          </li>
        ))}
      </ul>
    </Drawer>
  );
}

export default function OffersPage() {
  const portal = usePortal();
  const [editingId, setEditingId] = useState<string | null>(null);
  if (!portal) return <PageSkeleton />;
  const editing = portal.offers.find((o) => o.id === editingId) ?? null;

  return (
    <>
      <PageHeader
        title="Offers"
        subtitle="Promotions run by Bereka. Join one to give customers a discount and appear in the Offers row of the app."
      />

      {portal.offers.length === 0 ? (
        <EmptyState title="No offers right now" hint="New marketplace promotions will show up here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {portal.offers.map((offer) => (
            <Card key={offer.id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold">{offer.title}</h2>
                {offer.joined ? <Badge tone="ok">Joined</Badge> : <Badge>Not joined</Badge>}
              </div>
              <p className="mt-1 flex-1 text-sm text-muted">{offer.description}</p>
              <p className="mt-3 text-sm">
                {offer.joined
                  ? `${offer.percent}% off ${offer.itemIds.length} item${offer.itemIds.length === 1 ? "" : "s"}`
                  : `Discount from ${offer.minPercent}%`}
                <span className="text-muted"> · ends {formatDate(offer.endsAt)}</span>
              </p>
              <Button
                variant={offer.joined ? "secondary" : "primary"}
                className="mt-4 self-start"
                onClick={() => setEditingId(offer.id)}
              >
                {offer.joined ? "Manage" : "Join offer"}
              </Button>
            </Card>
          ))}
        </div>
      )}

      {editing && <OfferEditor key={editing.id} portal={portal} offer={editing} onClose={() => setEditingId(null)} />}
    </>
  );
}

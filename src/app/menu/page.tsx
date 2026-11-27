"use client";

import { ArrowDown, ArrowUp, Camera, ChevronRight, Pencil, Plus, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Drawer, Field, PageHeader, Switch, inputClass, textareaClass } from "@/components/ui";
import { cn, formatMoney, formatTime } from "@/lib/format";
import { newId } from "@/lib/ids";
import {
  addSection,
  deleteItem,
  isItemAvailable,
  moveSection,
  publishMenu,
  saveItem,
  setItemAvailability,
  setScheduleDay,
  useNow,
  usePortal,
} from "@/lib/store";
import type { Item, PortalState } from "@/lib/types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MAX_POPULAR = 9;

function blankItem(sectionId: string): Item {
  return {
    id: "",
    sectionId,
    name: "",
    description: "",
    price: 0,
    available: true,
    unavailableUntil: null,
    popular: false,
    modifierGroupIds: [],
  };
}

function ItemEditor({ portal, initial, onClose }: { portal: PortalState; initial: Item; onClose: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [price, setPrice] = useState(initial.price ? (initial.price / 100).toFixed(2) : "");
  const isNew = initial.id === "";
  const cents = Math.round(Number(price) * 100);
  const valid = draft.name.trim() !== "" && price !== "" && Number.isFinite(cents) && cents >= 0;
  const popularCount = portal.items.filter((i) => i.popular && i.id !== draft.id).length;
  const popularFull = popularCount >= MAX_POPULAR;
  const [confirmRemove, setConfirmRemove] = useState(false);
  const now = useNow();
  const onSale = isItemAvailable(draft, now);

  // Availability is live: it reaches customers straight away, with no publish.
  // The draft follows along so pressing Save later keeps the new state.
  const setAvailable = (available: boolean, forMinutes?: number) => {
    const unavailableUntil = !available && forMinutes ? Date.now() + forMinutes * 60_000 : null;
    setDraft((d) => ({ ...d, available, unavailableUntil }));
    if (!isNew) setItemAvailability(draft.id, available, forMinutes);
  };

  const save = () => {
    saveItem({ ...draft, name: draft.name.trim(), price: cents, id: isNew ? newId("it") : draft.id });
    onClose();
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={isNew ? "New item" : "Edit item"}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              onClick={() => {
                // Ask once more before removing, since it cannot be undone here.
                if (!confirmRemove) {
                  setConfirmRemove(true);
                  return;
                }
                deleteItem(draft.id);
                onClose();
              }}
            >
              <Trash2 size={16} />
              {confirmRemove ? "Yes, remove it" : "Remove"}
            </Button>
          )}
          <Button variant="primary" className="flex-1" disabled={!valid} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          className={cn(
            "rounded-xl border p-3",
            onSale ? "border-line" : "border-danger bg-danger-soft",
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">
              <span className="block font-semibold">Available to order</span>
              <span className={cn("block", onSale ? "text-muted" : "font-medium text-danger")}>
                {onSale
                  ? "Customers can order this now."
                  : draft.unavailableUntil
                    ? `Not available until ${formatTime(draft.unavailableUntil)}`
                    : "Not available. Customers can't order it until you switch it back on."}
              </span>
            </span>
            <Switch checked={onSale} label="Available to order" onChange={(next) => setAvailable(next)} />
          </div>
          {!onSale && !draft.unavailableUntil && (
            <Button size="sm" className="mt-2" onClick={() => setAvailable(false, 60)}>
              Bring back automatically in 1 hour
            </Button>
          )}
        </div>

        <Field label="Name">
          <input
            className={inputClass}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field label="Description">
          <textarea
            className={cn(textareaClass, "h-20")}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price (US$)">
            <input
              className={inputClass}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))}
            />
          </Field>
          <Field label="Section">
            <select
              className={inputClass}
              value={draft.sectionId}
              onChange={(e) => setDraft({ ...draft, sectionId: e.target.value })}
            >
              {portal.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">Add-ons customers can choose with this item</legend>
          <div className="space-y-2">
            {portal.modifierGroups.map((group) => {
              const checked = draft.modifierGroupIds.includes(group.id);
              return (
                <label key={group.id} className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                    checked={checked}
                    onChange={() =>
                      setDraft({
                        ...draft,
                        modifierGroupIds: checked
                          ? draft.modifierGroupIds.filter((id) => id !== group.id)
                          : [...draft.modifierGroupIds, group.id],
                      })
                    }
                  />
                  <span>
                    <span className="block font-medium">
                      {group.name} {group.required && <span className="text-muted">(customer must choose)</span>}
                    </span>
                    <span className="block text-muted">{group.options.map((o) => o.name).join(", ")}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
          <span className="text-sm">
            <span className="block font-medium">Feature as popular</span>
            <span className="block text-muted">
              {popularFull && !draft.popular
                ? `All ${MAX_POPULAR} popular slots are in use`
                : `${popularCount + (draft.popular ? 1 : 0)} of ${MAX_POPULAR} slots used`}
            </span>
          </span>
          <Switch
            checked={draft.popular}
            label="Feature as popular"
            onChange={(next) => {
              if (next && popularFull) return;
              setDraft({ ...draft, popular: next });
            }}
          />
        </div>
      </div>
    </Drawer>
  );
}

function HoursEditor({ portal, onClose }: { portal: PortalState; onClose: () => void }) {
  return (
    <Drawer open onClose={onClose} title="Opening hours">
      <ul className="divide-y divide-line">
        {portal.schedule.map((day, i) => (
          <li key={DAYS[i]} className="flex flex-wrap items-center gap-3 py-3">
            <span className="w-24 text-sm font-medium">{DAYS[i]}</span>
            <Switch
              checked={!day.closed}
              label={`${DAYS[i]} open`}
              onChange={(open) => setScheduleDay(i, { ...day, closed: !open })}
            />
            {day.closed ? (
              <span className="text-sm text-muted">Closed</span>
            ) : (
              <span className="flex items-center gap-2 text-sm">
                <input
                  type="time"
                  aria-label={`${DAYS[i]} opens`}
                  className={cn(inputClass, "w-28")}
                  value={day.open}
                  onChange={(e) => setScheduleDay(i, { ...day, open: e.target.value })}
                />
                to
                <input
                  type="time"
                  aria-label={`${DAYS[i]} closes`}
                  className={cn(inputClass, "w-28")}
                  value={day.close}
                  onChange={(e) => setScheduleDay(i, { ...day, close: e.target.value })}
                />
              </span>
            )}
          </li>
        ))}
      </ul>
    </Drawer>
  );
}

export default function MenuPage() {
  const portal = usePortal();
  const now = useNow();
  const [editing, setEditing] = useState<Item | null>(null);
  const [hours, setHours] = useState(false);
  const [newSection, setNewSection] = useState("");

  if (!portal || !now) return <PageSkeleton />;

  const changes = portal.unpublished;
  const hoursSummary = portal.schedule.every(
    (d) => !d.closed && d.open === portal.schedule[0].open && d.close === portal.schedule[0].close,
  )
    ? `Every day ${portal.schedule[0].open} – ${portal.schedule[0].close}`
    : `${portal.schedule.filter((d) => !d.closed).length} days a week, hours vary`;

  return (
    <>
      <PageHeader
        title="Menu"
        subtitle="Tap an item to change its name, price or details. Customers only see your changes after you press Publish."
        actions={
          <>
            <Link
              href="/menu/import"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium whitespace-nowrap hover:bg-surface-2"
            >
              <Camera size={16} />
              Import menu
            </Link>
            <Button variant="primary" disabled={changes.length === 0} onClick={publishMenu}>
              {changes.length === 0 ? "Menu is up to date" : `Publish ${changes.length} change${changes.length === 1 ? "" : "s"}`}
            </Button>
          </>
        }
      />

      {changes.length > 0 && (
        <div className="mb-4 rounded-2xl bg-warn-soft px-4 py-3 text-sm text-warn">
          <p className="font-semibold">You have changes that customers cannot see yet.</p>
          <p className="mt-1">{[...new Set(changes)].join(" · ")}. Press Publish when you are happy with them.</p>
        </div>
      )}

      <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-semibold">Opening hours</h2>
          <p className="text-sm text-muted">{hoursSummary}. Customers can only order during these hours.</p>
        </div>
        <Button onClick={() => setHours(true)}>
          <Pencil size={16} />
          Edit hours
        </Button>
      </Card>

      <div className="space-y-4">
        {portal.sections.map((section, index) => {
          const items = portal.items.filter((i) => i.sectionId === section.id);
          return (
            <Card key={section.id}>
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <h2 className="font-semibold">
                  {section.name} <span className="font-normal text-muted">· {items.length}</span>
                </h2>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    aria-label={`Move ${section.name} up`}
                    disabled={index === 0}
                    onClick={() => moveSection(section.id, -1)}
                  >
                    <ArrowUp size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon
                    aria-label={`Move ${section.name} down`}
                    disabled={index === portal.sections.length - 1}
                    onClick={() => moveSection(section.id, 1)}
                  >
                    <ArrowDown size={16} />
                  </Button>
                  <Button size="sm" onClick={() => setEditing(blankItem(section.id))}>
                    <Plus size={14} />
                    Add item
                  </Button>
                </div>
              </div>
              {items.length === 0 ? (
                <p className="px-4 py-6 text-sm text-muted">No items in this section yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {items.map((item) => {
                    const available = isItemAvailable(item, now);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setEditing(item)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2"
                        >
                          {item.image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- remote menu photo, any host
                            <img
                              src={item.image}
                              alt=""
                              loading="lazy"
                              className="h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                            />
                          ) : (
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm font-semibold text-muted">
                              {item.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                              {item.name}
                              {item.popular && (
                                <Badge tone="brand">
                                  <Star size={11} /> Popular
                                </Badge>
                              )}
                              {!available && <Badge tone="danger">Not available</Badge>}
                            </span>
                            <span className="block truncate text-sm text-muted">{item.description}</span>
                          </span>
                          <span className="shrink-0 font-medium tabular-nums">{formatMoney(item.price)}</span>
                          <ChevronRight size={18} className="shrink-0 text-muted" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })}

        {portal.sections.length === 0 && (
          <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">Your menu is empty</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              Import it from a photo of your printed menu or from a menu file, or add sections and items by hand below.
            </p>
            <Link
              href="/menu/import"
              className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-[0.9375rem] font-medium text-brand-ink hover:opacity-90"
            >
              <Camera size={18} />
              Import menu
            </Link>
          </div>
        )}

        <form
          className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newSection.trim()) return;
            addSection(newSection.trim());
            setNewSection("");
          }}
        >
          <span className="w-full text-sm text-muted">
            Sections group similar items together, for example Burgers or Drinks.
          </span>
          <input
            className={cn(inputClass, "max-w-xs")}
            placeholder="New section name"
            aria-label="New section name"
            value={newSection}
            onChange={(e) => setNewSection(e.target.value)}
          />
          <Button type="submit" disabled={!newSection.trim()}>
            <Plus size={16} />
            Add section
          </Button>
        </form>

        <Card>
          <div className="border-b border-line px-4 py-3">
            <h2 className="font-semibold">Add-ons</h2>
            <p className="text-sm text-muted">
              Choices customers can add to an item, such as extra cheese or a larger size.
            </p>
          </div>
          <ul className="divide-y divide-line">
            {portal.modifierGroups.map((group) => (
              <li key={group.id} className="px-4 py-3 text-sm">
                <span className="font-medium">{group.name}</span>{" "}
                <span className="text-muted">
                  {group.required
                    ? group.multiSelect
                      ? "· customer must choose at least one"
                      : "· customer must choose one"
                    : "· optional"}
                </span>
                <span className="mt-1 block text-muted">
                  {group.options
                    .map((o) => `${o.name}${o.price ? ` +${formatMoney(o.price)}` : ""}`)
                    .join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {editing && (
        <ItemEditor key={editing.id || "new"} portal={portal} initial={editing} onClose={() => setEditing(null)} />
      )}
      {hours && <HoursEditor portal={portal} onClose={() => setHours(false)} />}
    </>
  );
}

"use client";

import { CheckCircle2, CircleAlert, ImagePlus, Mail, MapPin, Pencil, Phone, Star } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { OrderDrawer } from "@/components/order-drawer";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Drawer, Field, PageHeader, inputClass, textareaClass } from "@/components/ui";
import { cn, formatDate } from "@/lib/format";
import { shrinkImage } from "@/lib/shrink-image";
import { saveProfile, setVendorStatus, useNow, usePortal, vendorStatus } from "@/lib/store";
import type { PortalState, Profile, Review } from "@/lib/types";

type Editing = "identity" | "contact" | "courier" | "tax" | "legal" | null;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

function SectionCard({
  title,
  hint,
  onEdit,
  editLabel,
  children,
}: {
  title: string;
  hint?: string;
  onEdit?: () => void;
  editLabel?: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
        {onEdit && (
          <Button size="sm" aria-label={editLabel ?? `Edit ${title.toLowerCase()}`} onClick={onEdit}>
            <Pencil size={14} />
            Edit
          </Button>
        )}
      </div>
      <div className="p-4">{children}</div>
    </Card>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="text-muted italic">{children}</span>;
}

function Stars({ rating, size = 16 }: { rating: number; size?: number }) {
  return (
    <span className="inline-flex text-warn" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} fill={n <= Math.round(rating) ? "currentColor" : "none"} />
      ))}
    </span>
  );
}

function ImageField({
  label,
  hint,
  value,
  onChange,
  wide,
}: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (next: string | null) => void;
  wide?: boolean;
}) {
  const [error, setError] = useState("");
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      setError("That image is larger than 15 MB. Please choose a smaller one.");
      return;
    }
    setError("");
    // Kept small: a logo is shown tiny, a header at most page-wide.
    shrinkImage(file, wide ? 1600 : 512)
      .then(onChange)
      .catch(() => setError("That file could not be opened as an image. Please choose a JPEG, PNG or WebP picture."));
  };

  return (
    <div>
      <p className="mb-1 text-sm font-medium">{label}</p>
      <p className="mb-2 text-sm text-muted">{hint}</p>
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden border border-line bg-surface-2 text-muted",
            wide ? "h-20 w-36 rounded-lg" : "h-20 w-20 rounded-full",
          )}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of a user-picked file
            <img src={value} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus size={22} />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2">
            {value ? "Change image" : "Choose image"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {value && (
            <Button variant="ghost" onClick={() => onChange(null)}>
              Remove
            </Button>
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function EditDrawer({ portal, editing, onClose }: { portal: PortalState; editing: Exclude<Editing, null>; onClose: () => void }) {
  const [draft, setDraft] = useState<Profile>(portal.profile);
  const [name, setName] = useState(portal.vendor.name);
  const set = (patch: Partial<Profile>) => setDraft((d) => ({ ...d, ...patch }));

  const titles: Record<Exclude<Editing, null>, string> = {
    identity: "Name and images",
    contact: "Address and contact",
    courier: "Instructions for couriers",
    tax: "Tax rate",
    legal: "Legal details",
  };
  const emailOk = draft.email.trim() === "" || /^\S+@\S+\.\S+$/.test(draft.email);
  const taxOk = draft.taxMode === "marketplace" || (draft.taxPercent >= 0 && draft.taxPercent <= 100);
  const valid =
    (editing !== "identity" || name.trim() !== "") &&
    (editing !== "contact" || (draft.address.trim() !== "" && emailOk)) &&
    (editing !== "tax" || taxOk);

  return (
    <Drawer
      open
      onClose={onClose}
      title={titles[editing]}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!valid}
            onClick={() => {
              saveProfile(draft, name.trim());
              onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {editing === "identity" && (
          <>
            <Field label="Restaurant name">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <ImageField
              label="Logo"
              hint="Shown next to your name in the app. A square image works best."
              value={draft.logo}
              onChange={(logo) => set({ logo })}
            />
            <ImageField
              label="Header image"
              hint="The large picture at the top of your restaurant page. Use a wide photo of your food."
              value={draft.headerImage}
              onChange={(headerImage) => set({ headerImage })}
              wide
            />
          </>
        )}

        {editing === "contact" && (
          <>
            <Field label="Address">
              <textarea
                className={cn(textareaClass, "h-20")}
                value={draft.address}
                onChange={(e) => set({ address: e.target.value })}
              />
            </Field>
            <p className="-mt-3 text-sm text-muted">Couriers use this address to find you.</p>
            <Field label="Phone number">
              <input
                className={inputClass}
                type="tel"
                value={draft.phone}
                onChange={(e) => set({ phone: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <input
                className={inputClass}
                type="email"
                value={draft.email}
                onChange={(e) => set({ email: e.target.value })}
              />
            </Field>
            {!emailOk && <p className="-mt-3 text-sm text-danger">Please enter a valid email address.</p>}
          </>
        )}

        {editing === "courier" && (
          <>
            <p className="text-[0.9375rem] text-muted">
              Tell couriers anything that helps them collect orders quickly, for example &ldquo;Use the side
              entrance from the car park&rdquo;.
            </p>
            <Field label="Instructions">
              <textarea
                className={cn(textareaClass, "h-32")}
                maxLength={300}
                value={draft.courierNote}
                onChange={(e) => set({ courierNote: e.target.value })}
              />
            </Field>
            <p className="-mt-3 text-sm text-muted tabular-nums">{draft.courierNote.length} / 300</p>
          </>
        )}

        {editing === "tax" && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[0.9375rem] text-muted">Choose which tax rate applies to your prices.</legend>
            <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
              <input
                type="radio"
                name="tax"
                className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                checked={draft.taxMode === "marketplace"}
                onChange={() => set({ taxMode: "marketplace" })}
              />
              <span>
                <span className="block font-medium">Use the Bereka standard rate</span>
                <span className="block text-muted">Recommended. Bereka keeps it up to date for you.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
              <input
                type="radio"
                name="tax"
                className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                checked={draft.taxMode === "custom"}
                onChange={() => set({ taxMode: "custom" })}
              />
              <span className="flex-1">
                <span className="block font-medium">Set my own rate</span>
                <span className="block text-muted">Only if your accountant has told you to.</span>
                {draft.taxMode === "custom" && (
                  <span className="mt-2 flex items-center gap-2">
                    <input
                      aria-label="Tax rate in percent"
                      className={cn(inputClass, "w-24")}
                      inputMode="decimal"
                      value={String(draft.taxPercent)}
                      onChange={(e) => set({ taxPercent: Number(e.target.value.replace(/[^0-9.]/g, "")) || 0 })}
                    />
                    %
                  </span>
                )}
              </span>
            </label>
            {!taxOk && <p className="text-sm text-danger">The rate must be between 0 and 100.</p>}
          </fieldset>
        )}

        {editing === "legal" && (
          <>
            <p className="text-[0.9375rem] text-muted">Used on invoices and payouts. Customers do not see these.</p>
            <Field label="Registered business name">
              <input className={inputClass} value={draft.legalName} onChange={(e) => set({ legalName: e.target.value })} />
            </Field>
            <Field label="Company registration number">
              <input
                className={inputClass}
                value={draft.registrationNumber}
                onChange={(e) => set({ registrationNumber: e.target.value })}
              />
            </Field>
            <Field label="Tax number">
              <input className={inputClass} value={draft.taxNumber} onChange={(e) => set({ taxNumber: e.target.value })} />
            </Field>
          </>
        )}
      </div>
    </Drawer>
  );
}

function Reviews({ reviews, onOpenOrder }: { reviews: Review[]; onOpenOrder: (id: string) => void }) {
  const [shown, setShown] = useState(5);
  const sorted = [...reviews].sort((a, b) => b.at - a.at);
  const average = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
  const counts = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: reviews.filter((r) => r.rating === n).length }));
  const max = Math.max(1, ...counts.map((c) => c.count));

  if (reviews.length === 0) {
    return <p className="text-sm text-muted">No ratings yet. Customers can rate you after each completed order.</p>;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <div>
          <p className="text-4xl font-semibold tabular-nums">{average.toFixed(1)}</p>
          <Stars rating={average} />
          <p className="mt-1 text-sm text-muted">
            {reviews.length} rating{reviews.length === 1 ? "" : "s"}
          </p>
        </div>
        <ul className="min-w-48 flex-1 space-y-1.5" aria-label="Ratings by number of stars">
          {counts.map((c) => (
            <li key={c.stars} className="flex items-center gap-3 text-sm">
              <span className="w-12 shrink-0 text-muted">
                {c.stars} star{c.stars === 1 ? "" : "s"}
              </span>
              <span className="h-2 flex-1 rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-chart" style={{ width: `${(c.count / max) * 100}%` }} />
              </span>
              <span className="w-6 shrink-0 text-right tabular-nums">{c.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <h3 className="mt-6 mb-1 text-sm font-semibold">Latest ratings</h3>
      <ul className="divide-y divide-line">
        {sorted.slice(0, shown).map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
            <Stars rating={r.rating} size={14} />
            <span className="min-w-0 flex-1 basis-40 text-sm">{r.comment || <Missing>No comment</Missing>}</span>
            <span className="text-sm text-muted">{formatDate(r.at)}</span>
            <Button size="sm" onClick={() => onOpenOrder(r.orderId)}>
              Order #{r.orderNumber}
            </Button>
          </li>
        ))}
      </ul>
      {sorted.length > shown && (
        <Button variant="ghost" className="mt-2" onClick={() => setShown((n) => n + 10)}>
          Show more ({sorted.length - shown} left)
        </Button>
      )}
    </>
  );
}

export default function ProfilePage() {
  const portal = usePortal();
  const now = useNow();
  const [editing, setEditing] = useState<Editing>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!portal || !now) return <PageSkeleton />;

  const { profile, vendor } = portal;
  const status = vendorStatus(vendor, now);
  const published = portal.unpublished.length === 0;
  const average = portal.reviews.length
    ? portal.reviews.reduce((sum, r) => sum + r.rating, 0) / portal.reviews.length
    : null;
  const opened = portal.orders.find((o) => o.id === openId) ?? null;

  const todo = [
    !profile.logo && "Add a logo",
    !profile.headerImage && "Add a header image",
    !profile.courierNote && "Add instructions for couriers",
    !profile.legalName && "Fill in your legal details",
  ].filter((t): t is string => Boolean(t));

  const checks = [
    {
      ok: status === "open",
      label: status === "open" ? "You are receiving orders" : status === "paused" ? "Orders are paused" : "You are closed",
      action:
        status === "open" ? null : (
          <Button size="sm" onClick={() => setVendorStatus("open")}>
            Open now
          </Button>
        ),
    },
    {
      ok: published,
      label: published
        ? "Your menu is published"
        : `${portal.unpublished.length} menu change${portal.unpublished.length === 1 ? "" : "s"} not published yet`,
      action: published ? null : (
        <Link href="/menu" className="text-sm font-medium underline underline-offset-2">
          Go to menu
        </Link>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Restaurant profile"
        subtitle="How your restaurant appears to customers and couriers, plus your business details."
      />

      <Card className="mb-4 overflow-hidden">
        <div className="relative h-36 bg-surface-2 sm:h-44">
          {profile.headerImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- local preview of a user-picked file
            <img src={profile.headerImage} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-muted">
              <ImagePlus size={24} />
              <span className="text-sm">No header image yet</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-4 px-4 pb-4">
          <div className="relative z-10 -mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-surface bg-brand text-3xl font-bold text-brand-ink">
            {profile.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview of a user-picked file
              <img src={profile.logo} alt="" className="h-full w-full object-cover" />
            ) : (
              vendor.name.slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0 flex-1 basis-56 pt-3">
            <p className="flex flex-wrap items-center gap-2 text-xl font-semibold">
              {vendor.name}
              <Badge tone={status === "open" ? "ok" : status === "paused" ? "warn" : "danger"}>
                {status === "open" ? "Open" : status === "paused" ? "Paused" : "Closed"}
              </Badge>
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              {average !== null ? (
                <span className="inline-flex items-center gap-1">
                  <Star size={14} className="text-warn" fill="currentColor" />
                  <span className="font-medium text-ink tabular-nums">{average.toFixed(1)}</span>({portal.reviews.length})
                </span>
              ) : (
                <span>No ratings yet</span>
              )}
              <span className="truncate">{profile.address}</span>
            </p>
          </div>
          <Button onClick={() => setEditing("identity")}>
            <Pencil size={16} />
            Edit name and images
          </Button>
        </div>
      </Card>

      {todo.length > 0 && (
        <div className="mb-4 rounded-xl border border-line bg-brand-soft px-4 py-3">
          <p className="font-semibold">Finish setting up your profile</p>
          <p className="mt-0.5 text-sm">{todo.join(" · ")}</p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionCard
            title="Address and contact"
            hint="Where couriers collect orders and how Bereka reaches you."
            onEdit={() => setEditing("contact")}
          >
            <ul className="space-y-3 text-[0.9375rem]">
              <li className="flex items-start gap-3">
                <MapPin size={18} className="mt-0.5 shrink-0 text-muted" />
                {profile.address || <Missing>No address yet</Missing>}
              </li>
              <li className="flex items-start gap-3">
                <Phone size={18} className="mt-0.5 shrink-0 text-muted" />
                {profile.phone || <Missing>No phone number yet</Missing>}
              </li>
              <li className="flex items-start gap-3">
                <Mail size={18} className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0 break-words">{profile.email || <Missing>No email yet</Missing>}</span>
              </li>
            </ul>
          </SectionCard>

          <SectionCard
            title="Instructions for couriers"
            hint="Shown to the courier when they come to collect an order."
            onEdit={() => setEditing("courier")}
          >
            <p className="text-[0.9375rem] whitespace-pre-line">
              {profile.courierNote || (
                <Missing>Nothing yet. For example: &ldquo;Use the side entrance from the car park.&rdquo;</Missing>
              )}
            </p>
          </SectionCard>

          <SectionCard title="Ratings and reviews" hint="What customers said after their orders.">
            <Reviews reviews={portal.reviews} onOpenOrder={setOpenId} />
          </SectionCard>
        </div>

        <div className="space-y-4">
          <SectionCard title="Can customers order?" hint="Both need a green tick.">
            <ul className="space-y-3">
              {checks.map((c) => (
                <li key={c.label} className="flex items-center gap-3">
                  {c.ok ? (
                    <CheckCircle2 size={20} className="shrink-0 text-ok" />
                  ) : (
                    <CircleAlert size={20} className="shrink-0 text-danger" />
                  )}
                  <span className="min-w-0 flex-1 text-[0.9375rem]">{c.label}</span>
                  {c.action}
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Commission" hint="The share Bereka keeps from each order. Set by Bereka.">
            <p className="text-3xl font-semibold tabular-nums">{profile.commissionPercent}%</p>
          </SectionCard>

          <SectionCard title="Tax rate" onEdit={() => setEditing("tax")}>
            <p className="text-[0.9375rem]">
              {profile.taxMode === "marketplace"
                ? "Using the Bereka standard rate"
                : `Your own rate: ${profile.taxPercent}%`}
            </p>
          </SectionCard>

          <SectionCard title="Legal details" hint="For invoices and payouts. Not shown to customers." onEdit={() => setEditing("legal")}>
            <dl className="space-y-2 text-[0.9375rem]">
              {[
                ["Business name", profile.legalName],
                ["Registration number", profile.registrationNumber],
                ["Tax number", profile.taxNumber],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd>{value || <Missing>Not provided</Missing>}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
        </div>
      </div>

      {editing && <EditDrawer key={editing} portal={portal} editing={editing} onClose={() => setEditing(null)} />}
      <OrderDrawer order={opened} onClose={() => setOpenId(null)} />
    </>
  );
}

"use client";

import { ArrowLeft, Camera, Check, CheckCircle2, FileSpreadsheet, ImagePlus, Loader2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Chips, PageHeader, inputClass } from "@/components/ui";
import { readCatalogFile, type CatalogFileError, type CatalogFileSummary } from "@/lib/catalog-file";
import { cn } from "@/lib/format";
import {
  MAX_PHOTOS,
  SAMPLE_RESULT,
  type ReadAddOnGroup,
  type ReadMenuError,
  type ReadMenuResult,
} from "@/lib/menu-import";
import { importMenu, usePortal } from "@/lib/store";

interface Photo {
  id: string;
  /** Data URL for the on-screen preview. */
  url: string;
  mediaType: "image/jpeg";
  data: string;
}

interface Row {
  id: string;
  include: boolean;
  name: string;
  description: string;
  /** Text as typed, in dollars. */
  price: string;
  unsure: boolean;
  duplicate: boolean;
  image?: string;
  sku?: string;
  hidden?: boolean;
  addOnKeys?: string[];
}

interface Group {
  id: string;
  name: string;
  rows: Row[];
}

type Step = "photo" | "reading" | "check" | "done";
type Source = "photo" | "file";

const fileErrorText: Record<CatalogFileError, string> = {
  numbers:
    "This is a Numbers file, which the browser cannot open. In Numbers, choose File → Export To → CSV, then choose the CSV file here.",
  excel: "This is an Excel file. In Excel, choose File → Save As → CSV, then choose the CSV file here.",
  empty: "That file has no menu rows in it.",
  columns: "That file does not look like a menu export.",
};

const LONG_EDGE = 2000;

const errorText: Record<ReadMenuError, string> = {
  not_configured: "Menu reading is not switched on for this portal yet.",
  bad_request: "Those photos could not be sent. Please try again with different photos.",
  unreadable: "We could not find a menu in those photos. Try again with a sharper, well-lit photo taken straight on.",
  busy: "The menu reader is busy right now. Please wait a minute and try again.",
  failed: "Something went wrong while reading the menu. Please try again.",
};

/** Shrinks a phone photo so it uploads quickly and fits the reader's size limit. */
async function preparePhoto(file: File): Promise<Photo> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.85);
  return {
    id: `${file.name}-${file.lastModified}-${file.size}`,
    url,
    mediaType: "image/jpeg",
    data: url.slice(url.indexOf(",") + 1),
  };
}

function priceValid(text: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(text.trim());
}

function toGroups(result: ReadMenuResult, existingNames: Set<string>): Group[] {
  return result.sections.map((section, si) => ({
    id: `g${si}`,
    name: section.name,
    rows: section.items.map((item, ii) => {
      const duplicate = existingNames.has(item.name.trim().toLowerCase());
      return {
        id: `g${si}r${ii}`,
        // Items already on the menu, or hidden in the file, start unticked so nothing is added by accident.
        include: !duplicate && !item.hidden,
        name: item.name,
        description: item.description,
        price: item.price === null ? "" : item.price.toFixed(2),
        unsure: item.unsure,
        duplicate,
        image: item.image,
        sku: item.sku,
        hidden: item.hidden,
        addOnKeys: item.addOnKeys,
      };
    }),
  }));
}

function Steps({ step }: { step: Step }) {
  const labels = ["Add a photo or file", "Check the items", "Add to your menu"];
  const current = step === "photo" || step === "reading" ? 0 : step === "check" ? 1 : 2;
  return (
    <ol className="mb-4 flex flex-wrap gap-x-6 gap-y-2">
      {labels.map((label, i) => {
        const done = i < current || step === "done";
        return (
          <li key={label} aria-current={i === current ? "step" : undefined} className="flex items-center gap-2 text-sm">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                done ? "bg-ok text-surface" : i === current ? "bg-brand text-brand-ink" : "bg-surface-2 text-muted",
              )}
            >
              {done ? <Check size={14} /> : i + 1}
            </span>
            <span className={i === current ? "font-semibold" : "text-muted"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function MenuImportPage() {
  const portal = usePortal();
  const [step, setStep] = useState<Step>("photo");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<ReadMenuError | "photo" | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [isSample, setIsSample] = useState(false);
  const [viewing, setViewing] = useState(0);
  const [addedCount, setAddedCount] = useState(0);
  const [source, setSource] = useState<Source>("photo");
  const [addOns, setAddOns] = useState<ReadAddOnGroup[]>([]);
  const [fileError, setFileError] = useState<{ error: CatalogFileError; missing?: string[] } | null>(null);
  const [fileInfo, setFileInfo] = useState<{ name: string; summary: CatalogFileSummary } | null>(null);

  if (!portal) return <PageSkeleton />;

  const existingNames = new Set(portal.items.map((i) => i.name.trim().toLowerCase()));

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const room = MAX_PHOTOS - photos.length;
    try {
      const prepared = await Promise.all([...files].slice(0, room).map(preparePhoto));
      setPhotos((current) => [...current, ...prepared.filter((p) => !current.some((c) => c.id === p.id))]);
    } catch {
      setError("photo");
    }
  };

  const showResult = (result: ReadMenuResult, sample: boolean) => {
    setGroups(toGroups(result, existingNames));
    setAddOns(result.addOns ?? []);
    setIsSample(sample);
    setViewing(0);
    setStep("check");
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    const text = file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv" ? await file.text() : "";
    const outcome = readCatalogFile(file.name, text);
    if (!outcome.ok) {
      setFileError({ error: outcome.error, missing: outcome.missing });
      return;
    }
    setFileInfo({ name: file.name, summary: outcome.summary });
    showResult(outcome.result, false);
  };

  const read = async () => {
    setError(null);
    setStep("reading");
    try {
      const response = await fetch("/api/menu-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: photos.map((p) => ({ mediaType: p.mediaType, data: p.data })) }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError((body?.error as ReadMenuError) ?? "failed");
        setStep("photo");
        return;
      }
      showResult(body as ReadMenuResult, false);
    } catch {
      setError("failed");
      setStep("photo");
    }
  };

  const patchRow = (groupId: string, rowId: string, patch: Partial<Row>) =>
    setGroups((current) =>
      current.map((g) =>
        g.id === groupId ? { ...g, rows: g.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)) } : g,
      ),
    );

  const included = groups.flatMap((g) => g.rows.filter((r) => r.include));
  const problems = included.filter((r) => r.name.trim() === "" || !priceValid(r.price)).length;
  const unnamedSection = groups.some((g) => g.name.trim() === "" && g.rows.some((r) => r.include));
  const toCheck = included.filter((r) => r.unsure).length;

  const accept = () => {
    importMenu(
      groups.map((g) => ({
        name: g.name.trim(),
        items: g.rows
          .filter((r) => r.include)
          .map((r) => ({
            name: r.name.trim(),
            description: r.description.trim(),
            price: Math.round(Number(r.price) * 100),
            image: r.image,
            sku: r.sku,
            addOnKeys: r.addOnKeys,
          })),
      })),
      addOns.map((g) => ({
        ...g,
        options: g.options.map((o) => ({ name: o.name, price: Math.round(o.price * 100), isDefault: o.isDefault })),
      })),
      source,
    );
    setAddedCount(included.length);
    setStep("done");
  };

  const restart = () => {
    setPhotos([]);
    setGroups([]);
    setAddOns([]);
    setFileInfo(null);
    setFileError(null);
    setError(null);
    setStep("photo");
  };

  return (
    <>
      <Link href="/menu" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <ArrowLeft size={15} />
        Back to menu
      </Link>
      <PageHeader
        title="Import menu"
        subtitle="Add items from a photo of your printed menu or from a menu file. You check everything before it is added."
      />
      <Steps step={step} />

      {step === "photo" && (
        <div className="mb-4">
          <Chips
            label="Import from"
            value={source}
            onChange={setSource}
            options={[
              { value: "photo", label: "Photo of a printed menu" },
              { value: "file", label: "Menu file (CSV)" },
            ]}
          />
        </div>
      )}

      {step === "photo" && source === "file" && (
        <Card className="p-4 sm:p-6">
          <h2 className="font-semibold">Choose a menu file</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Use the catalog export from your previous ordering platform, saved as CSV.</li>
            <li>Sections, prices, descriptions, pictures and add-on choices are copied across.</li>
            <li>The file is read on this device. Nothing is uploaded until you publish.</li>
          </ul>
          <label className="mt-4 inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-[0.9375rem] font-medium text-brand-ink hover:opacity-90">
            <FileSpreadsheet size={18} />
            Choose a file
            <input
              type="file"
              accept=".csv,text/csv,.numbers,.xlsx,.xls"
              className="sr-only"
              onChange={(e) => {
                void openFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {fileError && (
            <div role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <p className="font-medium">{fileErrorText[fileError.error]}</p>
              {fileError.missing && (
                <p className="mt-1">It needs these columns: {fileError.missing.join(", ")}.</p>
              )}
            </div>
          )}
        </Card>
      )}

      {((step === "photo" && source === "photo") || step === "reading") && (
        <Card className="p-4 sm:p-6">
          <h2 className="font-semibold">Add a photo of your menu</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Lay the menu flat in good light and hold the phone straight above it.</li>
            <li>Make sure all the text is sharp and nothing is cut off.</li>
            <li>For a long menu, add up to {MAX_PHOTOS} photos, one per page.</li>
          </ul>

          {photos.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-3">
              {photos.map((photo, i) => (
                <li key={photo.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a user-picked file */}
                  <img
                    src={photo.url}
                    alt={`Menu photo ${i + 1}`}
                    className="h-32 w-24 rounded-lg border border-line object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Remove photo ${i + 1}`}
                    disabled={step === "reading"}
                    onClick={() => setPhotos((current) => current.filter((p) => p.id !== photo.id))}
                    className="absolute -top-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface shadow-sm disabled:opacity-50"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {photos.length < MAX_PHOTOS && step === "photo" && (
            <div className="mt-4 flex flex-wrap gap-2">
              <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-[0.9375rem] font-medium text-brand-ink hover:opacity-90">
                <Camera size={18} />
                Take a photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    void addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-4 text-[0.9375rem] font-medium hover:bg-surface-2">
                <ImagePlus size={18} />
                Choose from this device
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    void addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}

          {error && (
            <div role="alert" className="mt-4 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <p className="font-medium">
                {error === "photo"
                  ? "That file could not be opened as a photo. Please choose a JPG or PNG image."
                  : errorText[error]}
              </p>
              {error === "not_configured" && (
                <>
                  <p className="mt-1">
                    The person who set up this portal needs to add an Anthropic API key. Until then you can try the
                    next step with a made-up sample menu.
                  </p>
                  <Button size="sm" className="mt-2" onClick={() => showResult(SAMPLE_RESULT, true)}>
                    Try with a sample menu
                  </Button>
                </>
              )}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button variant="primary" size="lg" disabled={photos.length === 0 || step === "reading"} onClick={read}>
              {step === "reading" ? <Loader2 size={18} className="animate-spin" /> : null}
              {step === "reading" ? "Reading your menu…" : "Read my menu"}
            </Button>
            <p className="text-sm text-muted" aria-live="polite">
              {step === "reading"
                ? "This usually takes under a minute. Please keep this page open."
                : "Your photos are sent to our menu reader and are not saved in the portal."}
            </p>
          </div>
        </Card>
      )}

      {step === "check" && (
        <>
          {isSample && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-warn bg-warn-soft px-4 py-3 text-sm text-warn">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" />
              <p>
                <span className="font-semibold">This is a made-up sample.</span> It was not read from your photo. It
                is here so you can see how checking works.
              </p>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card className="p-4">
                <h2 className="font-semibold">
                  We found {groups.reduce((n, g) => n + g.rows.length, 0)} items in {groups.length} section
                  {groups.length === 1 ? "" : "s"}
                  {fileInfo ? ` in ${fileInfo.name}` : ""}
                </h2>
                {fileInfo ? (
                  <ul className="mt-1 space-y-0.5 text-sm text-muted">
                    <li>Check the names and prices, and untick anything you do not want to add.</li>
                    {addOns.length > 0 && (
                      <li>
                        {addOns.length === 1 ? "1 add-on choice" : `${addOns.length} add-on choices`} (
                        {addOns.map((g) => g.name).join(", ")}) will be attached to the items that use{" "}
                        {addOns.length === 1 ? "it" : "them"}.
                      </li>
                    )}
                    {fileInfo.summary.otherLanguage > 0 && (
                      <li>
                        {fileInfo.summary.otherLanguage} item{fileInfo.summary.otherLanguage === 1 ? " is" : "s are"}{" "}
                        only listed under another locale in the file (not &ldquo;en&rdquo;), so that version is used.
                        Please check {fileInfo.summary.otherLanguage === 1 ? "its name" : "their names"}.
                      </li>
                    )}
                    {fileInfo.summary.hidden > 0 && (
                      <li>
                        {fileInfo.summary.hidden} item{fileInfo.summary.hidden === 1 ? " was" : "s were"} hidden in the
                        file and {fileInfo.summary.hidden === 1 ? "starts" : "start"} unticked.
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-muted">
                    Compare each line with your photo. Fix any names or prices that are wrong, and untick anything you
                    do not want to add.
                    {toCheck > 0 &&
                      ` ${toCheck} item${toCheck === 1 ? " is" : "s are"} marked "Please check" because the photo was hard to read there.`}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={restart}>
                    {fileInfo ? "Start again with a different file" : "Start again with a different photo"}
                  </Button>
                  {included.length < groups.reduce((n, g) => n + g.rows.length, 0) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setGroups((current) =>
                          current.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, include: true })) })),
                        )
                      }
                    >
                      Tick all
                    </Button>
                  )}
                </div>
              </Card>

              {groups.map((group) => (
                <Card key={group.id}>
                  <div className="border-b border-line px-4 py-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-muted">Section name</span>
                      <input
                        className={cn(inputClass, "max-w-sm font-semibold")}
                        value={group.name}
                        onChange={(e) =>
                          setGroups((current) =>
                            current.map((g) => (g.id === group.id ? { ...g, name: e.target.value } : g)),
                          )
                        }
                      />
                    </label>
                  </div>
                  <ul className="divide-y divide-line">
                    {group.rows.map((row) => {
                      const badPrice = row.include && !priceValid(row.price);
                      const badName = row.include && row.name.trim() === "";
                      return (
                        <li key={row.id} className={cn("flex gap-3 px-4 py-3", !row.include && "opacity-60")}>
                          <input
                            type="checkbox"
                            aria-label={`Add ${row.name || "this item"} to the menu`}
                            className="mt-2.5 h-5 w-5 shrink-0 accent-[var(--brand)]"
                            checked={row.include}
                            onChange={(e) => patchRow(group.id, row.id, { include: e.target.checked })}
                          />
                          {row.image && (
                            // eslint-disable-next-line @next/next/no-img-element -- remote picture from the menu file
                            <img
                              src={row.image}
                              alt=""
                              loading="lazy"
                              className="mt-0.5 h-11 w-11 shrink-0 rounded-lg border border-line object-cover"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap gap-2">
                              <input
                                aria-label="Item name"
                                className={cn(inputClass, "min-w-40 flex-1", badName && "border-danger")}
                                value={row.name}
                                onChange={(e) => patchRow(group.id, row.id, { name: e.target.value })}
                              />
                              <span className="relative w-28 shrink-0">
                                <span className="pointer-events-none absolute top-2.5 left-3 text-sm text-muted">
                                  $
                                </span>
                                <input
                                  aria-label={`Price of ${row.name || "this item"} in US dollars`}
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  className={cn(inputClass, "pl-6 tabular-nums", badPrice && "border-danger")}
                                  value={row.price}
                                  onChange={(e) =>
                                    patchRow(group.id, row.id, { price: e.target.value.replace(/[^0-9.]/g, "") })
                                  }
                                />
                              </span>
                            </div>
                            <input
                              aria-label={`Description of ${row.name || "this item"}`}
                              placeholder="Description (optional)"
                              className={cn(inputClass, "mt-2 h-9 text-muted")}
                              value={row.description}
                              onChange={(e) => patchRow(group.id, row.id, { description: e.target.value })}
                            />
                            {(row.unsure ||
                              row.duplicate ||
                              row.hidden ||
                              (row.addOnKeys?.length ?? 0) > 0 ||
                              badPrice ||
                              badName) && (
                              <div className="mt-2 flex flex-wrap gap-2">
                                {row.unsure && <Badge tone="warn">Please check</Badge>}
                                {row.hidden && <Badge>Hidden in the file</Badge>}
                                {row.addOnKeys?.map((key) => {
                                  const group = addOns.find((g) => g.key === key);
                                  return group ? (
                                    <Badge key={key} tone="brand">
                                      {group.name}: {group.options.map((o) => o.name).join(" or ")}
                                    </Badge>
                                  ) : null;
                                })}
                                {row.duplicate && <Badge>Already on your menu</Badge>}
                                {badName && <Badge tone="danger">Needs a name</Badge>}
                                {badPrice && (
                                  <Badge tone="danger">{row.price.trim() === "" ? "Needs a price" : "Price not valid"}</Badge>
                                )}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              ))}
            </div>

            {photos.length > 0 && (
              <div className="order-first lg:order-none">
                <Card className="p-3 lg:sticky lg:top-20">
                  <p className="mb-2 text-sm font-semibold">Your photo</p>
                  {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a user-picked file */}
                  <img
                    src={photos[Math.min(viewing, photos.length - 1)].url}
                    alt="The menu photo being checked"
                    className="max-h-56 w-full rounded-lg border border-line object-contain lg:max-h-[60vh]"
                  />
                  {photos.length > 1 && (
                    <div className="mt-2 flex gap-2">
                      {photos.map((photo, i) => (
                        <Button
                          key={photo.id}
                          size="sm"
                          aria-pressed={viewing === i}
                          variant={viewing === i ? "primary" : "secondary"}
                          onClick={() => setViewing(i)}
                        >
                          Page {i + 1}
                        </Button>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            )}
          </div>

          <div className="sticky bottom-16 z-10 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface p-3 shadow-lg md:bottom-4">
            <Button
              variant="primary"
              size="lg"
              disabled={included.length === 0 || problems > 0 || unnamedSection}
              onClick={accept}
            >
              <Check size={18} />
              Add {included.length} item{included.length === 1 ? "" : "s"} to my menu
            </Button>
            <p className="min-w-0 flex-1 basis-48 text-sm text-muted" aria-live="polite">
              {problems > 0
                ? `${problems} ticked item${problems === 1 ? " needs" : "s need"} a name or a valid price first.`
                : unnamedSection
                  ? "Give every section a name first."
                  : included.length === 0
                    ? "Tick at least one item."
                    : "Nothing is shown to customers until you publish the menu."}
            </p>
          </div>
        </>
      )}

      {step === "done" && (
        <Card className="p-6 text-center">
          <CheckCircle2 size={40} className="mx-auto text-ok" />
          <h2 className="mt-3 text-lg font-semibold">
            {addedCount} item{addedCount === 1 ? "" : "s"} added to your menu
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Customers cannot see them yet. Open your menu to review them, add photos or add-ons, then press Publish.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              href="/menu"
              className="inline-flex h-11 items-center rounded-xl bg-brand px-4 text-[0.9375rem] font-medium text-brand-ink hover:opacity-90"
            >
              Go to my menu
            </Link>
            <Button size="lg" onClick={restart}>
              Import more
            </Button>
          </div>
        </Card>
      )}
    </>
  );
}

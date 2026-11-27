// Checks the restaurant setup saved in this browser before the portal uses it.
//
// Saved data can be from an older version of the portal, cut short, or edited
// by hand. Each part (menu sections, items, profile, ...) is checked on its
// own, so one damaged part falls back to the default without throwing away
// the rest of the restaurant's menu.

import { z } from "zod";
import type { DayHours, Item, ModifierGroup, Profile, Section } from "./types";

const SectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  prepMinutes: z.number(),
});

const ItemSchema = z.object({
  id: z.string(),
  sectionId: z.string(),
  name: z.string(),
  description: z.string(),
  price: z.number().nonnegative(),
  available: z.boolean(),
  unavailableUntil: z.number().nullable(),
  popular: z.boolean(),
  modifierGroupIds: z.array(z.string()),
  image: z.string().nullable().optional(),
  sku: z.string().optional(),
});

const ModifierGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  required: z.boolean(),
  multiSelect: z.boolean().optional(),
  options: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      price: z.number().nonnegative(),
      available: z.boolean(),
      isDefault: z.boolean().optional(),
    }),
  ),
});

const ProfileSchema = z.object({
  logo: z.string().nullable(),
  headerImage: z.string().nullable(),
  address: z.string(),
  phone: z.string(),
  email: z.string(),
  courierNote: z.string(),
  commissionPercent: z.number(),
  taxMode: z.enum(["marketplace", "custom"]),
  taxPercent: z.number(),
  legalName: z.string(),
  registrationNumber: z.string(),
  taxNumber: z.string(),
});

const DayHoursSchema = z.object({ closed: z.boolean(), open: z.string(), close: z.string() });

const PARTS = {
  sections: z.array(SectionSchema),
  items: z.array(ItemSchema),
  modifierGroups: z.array(ModifierGroupSchema),
  unpublished: z.array(z.string()),
  profile: ProfileSchema,
  schedule: z.array(DayHoursSchema).length(7),
  name: z.string().min(1),
};

export interface SavedSetup {
  sections: Section[];
  items: Item[];
  modifierGroups: ModifierGroup[];
  unpublished: string[];
  profile: Profile;
  schedule: DayHours[];
  name: string;
}

/**
 * The parts of `raw` (the saved JSON text) that are valid. Missing or damaged
 * parts are left out, and the caller keeps its defaults for them.
 */
export function readSavedSetup(raw: string | null): Partial<SavedSetup> {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof data !== "object" || data === null) return {};
  const record = data as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(PARTS)) {
    const parsed = schema.safeParse(record[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  // Items that point at a section which did not survive would never be shown.
  if (out.items && out.sections) {
    const ids = new Set((out.sections as Section[]).map((s) => s.id));
    out.items = (out.items as Item[]).filter((i) => ids.has(i.sectionId));
  } else if (out.items && !out.sections) {
    delete out.items;
  }
  return out as Partial<SavedSetup>;
}

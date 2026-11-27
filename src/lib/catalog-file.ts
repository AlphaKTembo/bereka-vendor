// Reads a catalog export (the CSV the current platform produces, one row per
// product × language × add-on choice) into the same shape the photo reader
// returns, so both go through the same checking screen.
//
// Columns used: id, sku, visible, section, locale, name, description, price,
// image, optionId, optionName, optionIsMultiSelect, optionRequired,
// optionMaxCount, optionValueId, optionValue, optionValueDefault,
// optionValuePrice. Others are ignored.

import type { ReadAddOnGroup, ReadMenuResult } from "./menu-import";

export type CatalogFileError = "numbers" | "excel" | "empty" | "columns";

export interface CatalogFileSummary {
  products: number;
  sections: number;
  addOnGroups: number;
  hidden: number;
  /** Products whose only name is in a language other than the preferred one. */
  otherLanguage: number;
}

export type CatalogFileResult =
  | { ok: true; result: ReadMenuResult; summary: CatalogFileSummary }
  | { ok: false; error: CatalogFileError; missing?: string[] };

const REQUIRED = ["id", "section", "name", "price"];
const PREFERRED_LOCALE = "en";

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/** "20798.0" and "20798" are the same id; spreadsheets add the ".0". */
function cleanId(value: string): string {
  return value.trim().replace(/\.0+$/, "");
}

function truthy(value: string | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v === "1" || v === "1.0" || v === "true" || v === "yes";
}

function falsy(value: string | undefined): boolean {
  const v = (value ?? "").trim().toLowerCase();
  return v === "0" || v === "0.0" || v === "false" || v === "no";
}

function money(value: string | undefined): number | null {
  const cleaned = (value ?? "").replace(/[^0-9.]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export function readCatalogFile(fileName: string, text: string): CatalogFileResult {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".numbers")) return { ok: false, error: "numbers" };
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) return { ok: false, error: "excel" };

  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: "empty" };
  const header = table[0].map((h) => h.trim());
  const missing = REQUIRED.filter((name) => !header.includes(name));
  if (missing.length > 0) return { ok: false, error: "columns", missing };

  const records = table.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    header.forEach((name, i) => (record[name] = (cells[i] ?? "").trim()));
    return record;
  });

  // Group rows by product, keeping file order.
  const products = new Map<string, Record<string, string>[]>();
  for (const record of records) {
    const id = cleanId(record.id);
    if (!id) continue;
    if (!products.has(id)) products.set(id, []);
    products.get(id)!.push(record);
  }

  const addOns = new Map<string, ReadAddOnGroup>();
  const sections = new Map<string, ReadMenuResult["sections"][number]>();
  let hidden = 0;
  let otherLanguage = 0;

  for (const [id, rows] of products) {
    const preferred = rows.filter((r) => (r.locale ?? "").toLowerCase() === PREFERRED_LOCALE);
    if (preferred.length === 0 && rows.some((r) => r.locale)) otherLanguage += 1;
    const main = (preferred.length > 0 ? preferred : rows)[0];
    const isHidden = falsy(main.visible);
    if (isHidden) hidden += 1;

    // Add-on groups attached to this product (from any language's rows; they share ids).
    const groupKeys: string[] = [];
    for (const r of preferred.length > 0 ? preferred : rows) {
      const groupId = cleanId(r.optionId ?? "");
      if (!groupId || !r.optionValue) continue;
      const key = `file-${groupId}`;
      if (!groupKeys.includes(key)) groupKeys.push(key);
      let group = addOns.get(key);
      if (!group) {
        group = {
          key,
          name: r.optionName || "Choice",
          required: truthy(r.optionRequired),
          multiSelect: truthy(r.optionIsMultiSelect),
          options: [],
        };
        addOns.set(key, group);
      }
      const valueId = cleanId(r.optionValueId ?? "") || r.optionValue;
      if (!group.options.some((o) => o.key === valueId)) {
        group.options.push({
          key: valueId,
          name: r.optionValue,
          price: money(r.optionValuePrice) ?? 0,
          isDefault: truthy(r.optionValueDefault),
        });
      }
    }

    const sectionName = main.section.trim() || "Other";
    const sectionKey = sectionName.toLowerCase();
    if (!sections.has(sectionKey)) sections.set(sectionKey, { name: sectionName, items: [] });
    sections.get(sectionKey)!.items.push({
      name: main.name.replace(/\s+/g, " ").trim(),
      description: (main.description ?? "").replace(/\s+/g, " ").trim(),
      price: money(main.price),
      unsure: false,
      image: main.image || undefined,
      sku: main.sku || id,
      hidden: isHidden,
      addOnKeys: groupKeys,
    });
  }

  const result: ReadMenuResult = { sections: [...sections.values()], addOns: [...addOns.values()] };
  if (result.sections.length === 0) return { ok: false, error: "empty" };
  return {
    ok: true,
    result,
    summary: {
      products: products.size,
      sections: result.sections.length,
      addOnGroups: addOns.size,
      hidden,
      otherLanguage,
    },
  };
}

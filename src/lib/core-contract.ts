import { z } from "zod";

const location = z.object({ merchantLocationId: z.number(), merchantLocationName: z.string().nullish(), name: z.string().nullish(), scopeType: z.string().optional() });
export const membershipSchema = z.object({
  merchantId: z.string().min(1), merchantName: z.string(), permissions: z.array(z.string()),
  locationScopeMode: z.string(), merchantLocationName: z.string().nullish(),
  locationScopes: z.array(location).nullish(),
});
export const sessionSchema = z.object({
  user: z.object({ firstName: z.string(), lastName: z.string(), pinResetRequired: z.boolean().optional() }),
  merchantContext: membershipSchema, availableMerchantContexts: z.array(membershipSchema).min(1),
});
export const authenticationSchema = sessionSchema.extend({ authToken: z.string(), requiresOtp: z.boolean().optional() });
export type MerchantSession = z.infer<typeof sessionSchema>;
export type Membership = z.infer<typeof membershipSchema>;

const price = z.object({ currency: z.string().regex(/^[A-Z]{3}$/), amount: z.number().finite(), active: z.boolean(), effectiveFrom: z.string().nullish(), effectiveTo: z.string().nullish() });
const policy = z.object({ inventoryMode: z.string(), stockQuantity: z.number().nullish(), quantityIncrement: z.number(), maxQuantityPerOrder: z.number().nullish() });
const scope = z.object({ merchantLocationId: z.number().nullish(), channelType: z.number().nullish(), prices: z.array(price), active: z.boolean(), policy: policy.nullish() });
const item = z.object({
  item: z.object({ id: z.number(), externalId: z.string(), version: z.string(), status: z.string(),
    details: z.object({ title: z.string(), description: z.string(), availability: z.string(), price: z.number().finite(), currency: z.string().regex(/^[A-Z]{3}$/), categoryId: z.number().nullish() }) }),
  productId: z.number().nullish(), variantId: z.number().nullish(), reconciliationRequired: z.boolean(),
  definition: z.object({ scopes: z.array(scope) }).nullish(),
});
export const catalogSchema = z.object({
  merchantId: z.string(), merchantName: z.string(), canManage: z.boolean(), allLocations: z.boolean(),
  locationIds: z.array(z.number()), extensionSchemaReady: z.boolean(), items: z.array(item),
  categories: z.array(z.object({ id: z.number(), name: z.string(), label: z.string() })),
  structure: z.object({
    steps: z.array(z.object({ compositionStepId: z.number(), productId: z.number(), name: z.string(), displayOrder: z.number(), minSelections: z.number(), maxSelections: z.number(), required: z.boolean(), active: z.boolean() })),
    options: z.array(z.object({ compositionStepId: z.number(), name: z.string(), displayName: z.string().nullish(), displayOrder: z.number(), priceDelta: z.number(), active: z.boolean() })),
  }).nullish(),
});
export type SharedCatalog = z.infer<typeof catalogSchema>;
export type SharedItem = SharedCatalog["items"][number];

export function canReadCatalog(membership: Membership) {
  return membership.permissions.some(p => ["catalog.read", "catalog.manage", "menu.manage"].includes(p.toLowerCase()));
}

export function money(amount: number, currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code" }).format(amount);
}

// Front-end data model. These shapes are a working assumption until the real
// database schema arrives; reconcile this file with it first.

export type OrderStatus =
  | "new"
  | "preparing"
  | "ready"
  | "completed"
  | "declined"
  | "canceled";

export type OrderEventType =
  | "placed"
  | "accepted"
  | "extended"
  | "items_removed"
  | "ready"
  | "handed_over"
  | "declined"
  | "canceled";

export interface OrderEvent {
  type: OrderEventType;
  at: number;
  note?: string;
  /** Message sent to the customer with this event, e.g. when more time is added. */
  customerMessage?: string;
}

export interface OrderLine {
  itemId: string;
  name: string;
  qty: number;
  /** cents */
  unitPrice: number;
  modifiers: string[];
}

export interface Order {
  id: string;
  number: string;
  status: OrderStatus;
  customerName: string;
  /** Code the courier reads out at collection, so the right bag goes to the right courier. */
  courierCode: string;
  lines: OrderLine[];
  /** cents */
  total: number;
  note?: string;
  placedAt: number;
  acceptedAt?: number;
  readyAt?: number;
  closedAt?: number;
  /** Target preparation time in minutes, fixed when the order is accepted. */
  prepMinutes: number;
  /** Minutes added after acceptance because the kitchen needed longer. */
  addedMinutes?: number;
  /** cents refunded for dishes the kitchen ran out of; `total` is already reduced by this. */
  refunded?: number;
  reason?: string;
  events: OrderEvent[];
}

export interface Section {
  id: string;
  name: string;
  prepMinutes: number;
}

export interface Item {
  id: string;
  sectionId: string;
  name: string;
  description: string;
  /** cents */
  price: number;
  available: boolean;
  /** When set and in the future, the item comes back on sale by itself. */
  unavailableUntil: number | null;
  popular: boolean;
  modifierGroupIds: string[];
  /** Picture URL, when the item has one. */
  image?: string | null;
  /** Product code from an imported catalog. */
  sku?: string;
}

export interface ModifierOption {
  id: string;
  name: string;
  /** cents */
  price: number;
  available: boolean;
  /** Pre-selected for the customer. */
  isDefault?: boolean;
}

export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  /** Customer may pick more than one option. */
  multiSelect?: boolean;
  options: ModifierOption[];
}

export type Role = "owner" | "manager" | "staff";

export interface Member {
  id: string;
  name: string;
  position: string;
  email: string;
  role: Role;
  blocked: boolean;
  joinedAt: number;
}

export interface Offer {
  id: string;
  title: string;
  description: string;
  endsAt: number;
  minPercent: number;
  joined: boolean;
  percent: number;
  itemIds: string[];
}

export interface DayHours {
  closed: boolean;
  open: string;
  close: string;
}

export type VendorStatus = "open" | "paused" | "closed";

export interface Vendor {
  name: string;
  status: VendorStatus;
  pausedUntil: number | null;
}

export interface Profile {
  /** Image data URLs for now; real uploads need the backend. */
  logo: string | null;
  headerImage: string | null;
  address: string;
  phone: string;
  email: string;
  courierNote: string;
  /** Set by the marketplace; read-only for the restaurant. */
  commissionPercent: number;
  taxMode: "marketplace" | "custom";
  taxPercent: number;
  legalName: string;
  registrationNumber: string;
  taxNumber: string;
}

export interface Review {
  id: string;
  orderId: string;
  orderNumber: string;
  rating: 1 | 2 | 3 | 4 | 5;
  comment: string;
  at: number;
}

export interface PortalState {
  vendor: Vendor;
  profile: Profile;
  reviews: Review[];
  sections: Section[];
  items: Item[];
  modifierGroups: ModifierGroup[];
  orders: Order[];
  team: Member[];
  offers: Offer[];
  /** Monday first. */
  schedule: DayHours[];
  /** Menu edits made since the last publish. */
  unpublished: string[];
  /** Extra minutes added to every new order while the kitchen is busy. */
  busyExtra: number;
  muted: boolean;
  /** First-visit explainer on the Orders screen. */
  showGuide: boolean;
  nextOrderNumber: number;
}

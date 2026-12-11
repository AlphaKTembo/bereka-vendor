// What the customer is told when the kitchen needs more time.
//
// The portal decides the wording; the backend delivers it (a push notification
// in the customer app, with SMS as a fallback if the app is not installed) and
// moves the order's promised time. See `sendDelayUpdate` for the contract.

export type DelayReason = "busy" | "large" | "remake" | "none";

export const DELAY_REASONS: { value: DelayReason; label: string; sentence: string }[] = [
  { value: "busy", label: "Kitchen is busy", sentence: "Our kitchen is busier than usual." },
  { value: "large", label: "Large order", sentence: "Your order is a big one and needs a little longer." },
  { value: "remake", label: "Making it fresh", sentence: "We are remaking part of your order so it's just right." },
  { value: "none", label: "No reason", sentence: "" },
];

export interface DelayMessage {
  title: string;
  body: string;
}

export function delayMessage(input: {
  restaurant: string;
  orderNumber: string;
  minutes: number;
  newTime: string;
  reason: DelayReason;
}): DelayMessage {
  const sentence = DELAY_REASONS.find((r) => r.value === input.reason)?.sentence ?? "";
  return {
    title: `Order #${input.orderNumber} will be ${input.minutes} minutes later`,
    body: [`${input.restaurant} now expects it ready around ${input.newTime}.`, sentence, "Sorry for the wait."]
      .filter(Boolean)
      .join(" "),
  };
}

/** What the customer is told when dishes are taken off their order because the kitchen ran out. */
export function itemsRemovedMessage(input: {
  restaurant: string;
  orderNumber: string;
  removed: { name: string; qty: number }[];
  /** Already formatted, e.g. "$12.50". */
  refund: string;
}): DelayMessage {
  const count = input.removed.reduce((sum, r) => sum + r.qty, 0);
  const list = input.removed.map((r) => `${r.qty} × ${r.name}`).join(", ");
  return {
    title: `${count === 1 ? "An item" : `${count} items`} removed from order #${input.orderNumber}`,
    body: `Sorry, ${input.restaurant} has run out of ${list}. You will be refunded ${input.refund}. The rest of your order is still coming.`,
  };
}

/**
 * Backend seam. Replace the body with a call such as
 *   POST /orders/{orderId}/remove-items  { lines: [{ index, qty }], refund, message: { title, body } }
 * The backend should change the order, refund the customer, notify them and
 * report whether the message was delivered.
 */
export async function sendItemsRemoved(
  orderId: string,
  lines: { index: number; qty: number }[],
  refund: number,
  message: DelayMessage,
): Promise<{ delivered: boolean }> {
  void orderId;
  void lines;
  void refund;
  void message;
  return { delivered: true };
}

/**
 * Backend seam. Replace the body with a call such as
 *   POST /orders/{orderId}/delay  { minutes, reason, message: { title, body } }
 * The backend should update the promised time and notify the customer, and
 * report whether the message was delivered.
 */
export async function sendDelayUpdate(
  orderId: string,
  minutes: number,
  reason: DelayReason,
  message: DelayMessage,
): Promise<{ delivered: boolean }> {
  void orderId;
  void minutes;
  void reason;
  void message;
  return { delivered: true };
}

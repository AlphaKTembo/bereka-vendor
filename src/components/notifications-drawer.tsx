"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import {
  isOn,
  refreshNotify,
  sendTestNotification,
  setNotifyPref,
  turnOnNotifications,
  useNotify,
  type NotifyKind,
} from "@/lib/notify";
import { toast } from "@/lib/toast";
import { Button, Drawer, Switch } from "./ui";

const KINDS: { kind: NotifyKind; title: string; hint: string }[] = [
  { kind: "newOrders", title: "New orders", hint: "When a customer places an order that needs accepting." },
  {
    kind: "statusChanges",
    title: "Order status changes",
    hint: "When an order is accepted, gets more time, is ready, handed over or declined.",
  },
];

export function NotificationsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const notify = useNotify();
  const [asking, setAsking] = useState(false);

  // The person may have changed the browser's permission while the drawer was closed.
  useEffect(() => {
    if (open) refreshNotify();
  }, [open]);

  if (!notify) return null;
  const on = isOn(notify);

  async function handleTurnOn() {
    setAsking(true);
    const granted = await turnOnNotifications();
    setAsking(false);
    if (granted) {
      toast("Notifications are on for this device.");
      sendTestNotification();
    }
  }

  return (
    <Drawer open={open} onClose={onClose} title="Notifications">
      <div className="flex items-start gap-4 rounded-xl bg-brand-soft p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-brand">
          <BellRing size={20} />
        </span>
        <div className="min-w-0">
          <p className="font-medium">{on ? "Notifications are on" : "Get told about orders"}</p>
          <p className="mt-0.5 text-sm text-muted">
            {on
              ? "This device shows a notification for the order events you choose below, even when you are on another tab or app."
              : "See new orders and status changes as notifications on this device, even when you are on another tab or app."}
          </p>
        </div>
      </div>

      {!notify.supported ? (
        <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          This browser cannot show notifications. On an iPhone or iPad, open the portal in Safari, tap Share, then
          &ldquo;Add to Home Screen&rdquo;, and open it from there.
        </p>
      ) : notify.permission === "denied" ? (
        <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
          Notifications are blocked for this site. Click the icon to the left of the web address, allow
          notifications, then come back here.
        </p>
      ) : !on ? (
        <Button size="lg" className="mt-4 w-full" onClick={handleTurnOn} disabled={asking}>
          {asking ? "Waiting for your answer…" : "Turn on notifications"}
        </Button>
      ) : null}

      {notify.supported && notify.permission === "granted" && (
        <>
          <h3 className="mt-6 mb-2 text-sm font-semibold">What to notify</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            <li className="flex items-center justify-between gap-4 p-4">
              <span>
                <span className="block font-medium">Notifications on this device</span>
                <span className="block text-sm text-muted">Switch off to pause them all.</span>
              </span>
              <Switch
                checked={notify.prefs.enabled}
                onChange={(enabled) => setNotifyPref({ enabled })}
                label="Notifications on this device"
              />
            </li>
            {KINDS.map(({ kind, title, hint }) => (
              <li key={kind} className={notify.prefs.enabled ? "flex items-center justify-between gap-4 p-4" : "flex items-center justify-between gap-4 p-4 opacity-50"}>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-muted">{hint}</span>
                </span>
                <Switch
                  checked={notify.prefs[kind]}
                  onChange={(value) => setNotifyPref({ [kind]: value })}
                  label={title}
                />
              </li>
            ))}
          </ul>
          {on && (
            <Button variant="secondary" className="mt-4" onClick={sendTestNotification}>
              Send a test notification
            </Button>
          )}
        </>
      )}

      <p className="mt-6 text-sm text-muted">
        Each device is set up separately, so turn this on for every phone, tablet or computer your team uses.
      </p>
    </Drawer>
  );
}

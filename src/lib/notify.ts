"use client";

// Device notifications for order events: a new order arriving, and every
// status change after that (accepted, more time added, ready, handed over,
// declined). They appear outside the browser tab, so staff see them while
// looking at something else.
//
// Today the events come from this device's own mock store. With the real
// backend, the same service worker receives Web Push messages, so every
// signed-in device is told, even with the portal closed.

import { useSyncExternalStore } from "react";

export type NotifyKind = "newOrders" | "statusChanges";

export interface NotifyPrefs {
  enabled: boolean;
  newOrders: boolean;
  statusChanges: boolean;
}

export interface NotifyState {
  /** False where the browser has no notification support (for example an iPhone tab not added to the home screen). */
  supported: boolean;
  permission: NotificationPermission;
  prefs: NotifyPrefs;
}

const PREFS_KEY = "bereka-notify";
const DEFAULT_PREFS: NotifyPrefs = { enabled: false, newOrders: true, statusChanges: true };

let state: NotifyState | null = null;
const listeners = new Set<() => void>();
let registration: Promise<ServiceWorkerRegistration | null> | null = null;

function readPrefs(): NotifyPrefs {
  try {
    const saved = localStorage.getItem(PREFS_KEY);
    if (saved) return { ...DEFAULT_PREFS, ...JSON.parse(saved) };
  } catch {
    // Private windows can block storage; fall back to the defaults.
  }
  return DEFAULT_PREFS;
}

function read(prefs: NotifyPrefs): NotifyState {
  const supported = typeof window !== "undefined" && "Notification" in window;
  return { supported, permission: supported ? Notification.permission : "denied", prefs };
}

function getSnapshot(): NotifyState {
  if (!state) {
    state = read(readPrefs());
    if (isOn(state)) register();
  }
  return state;
}

function set(next: NotifyState) {
  state = next;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next.prefs));
  } catch {
    // Not saved; the choice still holds until the page is closed.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useNotify(): NotifyState | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export function isOn(s: NotifyState | null): boolean {
  return !!s && s.supported && s.permission === "granted" && s.prefs.enabled;
}

function register(): Promise<ServiceWorkerRegistration | null> {
  if (!registration) {
    registration =
      "serviceWorker" in navigator
        ? navigator.serviceWorker
            .register(new URL("./service-worker.js", import.meta.url), { scope: "/", updateViaCache: "none" })
            .then(() => navigator.serviceWorker.ready)
            .catch(() => null)
        : Promise.resolve(null);
  }
  return registration;
}

/** The browser may have been allowed or blocked in its own settings since we last looked. */
export function refreshNotify() {
  const current = getSnapshot();
  const next = read(current.prefs);
  if (next.permission !== current.permission) set(next);
}

/** Asks the browser for permission (must be called from a tap) and switches notifications on. */
export async function turnOnNotifications(): Promise<boolean> {
  const current = getSnapshot();
  if (!current.supported) return false;
  const permission = await Notification.requestPermission();
  const granted = permission === "granted";
  set({ ...current, permission, prefs: { ...current.prefs, enabled: granted } });
  if (granted) await register();
  return granted;
}

export function setNotifyPref(patch: Partial<NotifyPrefs>) {
  const current = getSnapshot();
  set({ ...current, prefs: { ...current.prefs, ...patch } });
}

async function show(title: string, body: string, tag: string) {
  const options: NotificationOptions = { body, tag, data: { url: "/" } };
  const worker = await register();
  try {
    if (worker) {
      await worker.showNotification(title, options);
      return;
    }
    new Notification(title, options);
  } catch {
    // Nothing to do: the on-screen message in the portal still appears.
  }
}

/** Shows a device notification if the person has switched this kind on. */
export function notify(kind: NotifyKind, title: string, body: string, tag: string) {
  if (typeof window === "undefined") return;
  const current = getSnapshot();
  if (!isOn(current) || !current.prefs[kind]) return;
  void show(title, body, tag);
}

export function sendTestNotification() {
  if (!isOn(getSnapshot())) return;
  void show("Bereka notifications are on", "This is how new orders and order updates will appear.", "bereka-test");
}

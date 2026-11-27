"use client";

// Short confirmation messages ("Order #123 accepted") shown after an action.

import { useSyncExternalStore } from "react";

export interface Toast {
  id: number;
  text: string;
}

const EMPTY: Toast[] = [];
let toasts: Toast[] = EMPTY;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function toast(text: string) {
  const id = nextId++;
  // Keep at most three on screen so they never cover the page.
  toasts = [...toasts, { id, text }].slice(-3);
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 3500);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    subscribe,
    () => toasts,
    () => EMPTY,
  );
}

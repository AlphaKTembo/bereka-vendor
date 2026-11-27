// Fixed-window request counter kept in server memory.
//
// It holds per server process: a restart clears it, and several server
// instances each keep their own count. That is enough to stop one page or
// script from running up the bill; the real protection is sign-in, which
// comes with the backend.

export interface Limiter {
  /** True when this request is allowed, and counts it. */
  take(key: string, now?: number): boolean;
}

export function createLimiter(max: number, windowMs: number): Limiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    take(key, now = Date.now()) {
      const current = windows.get(key);
      if (!current || now - current.start >= windowMs) {
        // Drop expired entries now and then so the map cannot grow without end.
        if (windows.size > 10_000) {
          for (const [k, w] of windows) if (now - w.start >= windowMs) windows.delete(k);
        }
        windows.set(key, { start: now, count: 1 });
        return true;
      }
      if (current.count >= max) return false;
      current.count += 1;
      return true;
    },
  };
}

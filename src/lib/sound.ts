"use client";

// The new-order ring. One shared AudioContext: browsers start it suspended
// until the person taps the page, so the first tap anywhere unlocks it.

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
    const unlock = () => {
      void ctx?.resume();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
  }
  return ctx;
}

/** One ring: a bright double chime, played twice. */
export function playRing() {
  const c = context();
  if (!c || c.state !== "running") {
    void c?.resume();
    return;
  }
  const start = c.currentTime;
  const notes = [880, 1175, 880, 1175];
  notes.forEach((freq, i) => {
    const at = start + i * 0.16 + (i >= 2 ? 0.25 : 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.28, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
    osc.connect(gain).connect(c.destination);
    osc.start(at);
    osc.stop(at + 0.35);
  });
}

/** Call early so the first tap on the page unlocks audio before any order arrives. */
export function primeAudio() {
  context();
}

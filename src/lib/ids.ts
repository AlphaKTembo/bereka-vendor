// Unique ids for things created in the portal (sections, items, team members).
//
// `crypto.randomUUID` only exists on https and localhost, and the portal is
// also opened over plain http on the local network, so build the id from
// `crypto.getRandomValues`, which works everywhere.

export function newId(prefix: string): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}-${hex}`;
}

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** FNV-1a hash of the name, base-36, so the same name always maps to the same fallback slug. */
function shortHash(input: string): string {
  let h = 0x811c9dc5;
  for (const ch of input.normalize("NFC").toLowerCase()) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/**
 * Like slugify, but never returns "": names with no Latin letters or digits (e.g. "红色", "أحمر", "!!!")
 * get a stable "n-<hash>" slug instead, so distinct names never collapse onto one empty slug.
 */
export function slugifyOrHash(input: string): string {
  return slugify(input) || (input.trim() ? `n-${shortHash(input)}` : "");
}
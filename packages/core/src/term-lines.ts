import { termInput } from "./schemas";

export interface TermLine {
  name: string;
  slug: string;
  /** Slug of the existing term this line renames ("Old => New"). */
  renameFrom?: string;
}

/**
 * Parses the attribute form's terms textarea: one term per line (commas are part of the name),
 * `Old name => New name` renames in place. Invalid or duplicate lines are reported, never dropped silently.
 */
export function parseTermLines(text: string): { terms: TermLine[]; problems: string[] } {
  const terms: TermLine[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const [from, to] = line.includes("=>") ? line.split("=>", 2).map((s) => s.trim()) : [null, line];
    const t = termInput.safeParse({ name: to });
    if (!t.success) {
      problems.push(`"${line}": ${t.error.issues.map((i) => i.message).join(", ")}`);
      continue;
    }
    if (seen.has(t.data.slug)) {
      problems.push(`"${t.data.name}" is listed twice`);
      continue;
    }
    seen.add(t.data.slug);
    const old = from ? termInput.safeParse({ name: from }) : null;
    terms.push({ name: t.data.name, slug: t.data.slug, ...(old?.success ? { renameFrom: old.data.slug } : {}) });
  }
  return { terms, problems };
}

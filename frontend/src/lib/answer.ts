/** Ask page logic: citation markers in answers and the per-workspace chat history. Pure. */

export type Part = { kind: "text"; text: string } | { kind: "cite"; number: number };

/**
 * Splits "Payment is due in 45 days [1][3]." into text and citation parts. Only numbers the
 * backend returned as citations become chips; anything else stays text, so a marker the
 * model invented is never shown as a source.
 */
export function splitCitations(answer: string, cited: number[]): Part[] {
  const known = new Set(cited);
  const parts: Part[] = [];
  let last = 0;
  for (const match of answer.matchAll(/\s?\[(\d+)\]/g)) {
    const number = Number(match[1]);
    if (!known.has(number)) continue;
    if (match.index > last) parts.push({ kind: "text", text: answer.slice(last, match.index) });
    parts.push({ kind: "cite", number });
    last = match.index + match[0].length;
  }
  if (last < answer.length) parts.push({ kind: "text", text: answer.slice(last) });
  return parts;
}

export const INTENT_LABEL: Record<string, string> = {
  search: "Searched your documents",
  totals: "Calculated from invoices",
  document_lookup: "Looked up documents",
  findings: "Checked findings",
  unsupported: "Not something I can do",
};

/**
 * Chat history per workspace, kept outside React so it survives leaving the page, including
 * an answer that arrives after the page was closed. Pages subscribe to it.
 */
export class ChatStore<T> {
  private threads = new Map<string, T[]>();
  private waiting = new Set<string>();
  private listeners = new Set<() => void>();

  get(owner: string): T[] {
    return this.threads.get(owner) ?? EMPTY;
  }
  isPending(owner: string): boolean {
    return this.waiting.has(owner);
  }
  append(owner: string, message: T): void {
    this.threads.set(owner, [...this.get(owner), message]);
    this.notify();
  }
  setPending(owner: string, pending: boolean): void {
    if (pending) this.waiting.add(owner);
    else this.waiting.delete(owner);
    this.notify();
  }
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

// One shared empty array, so "no messages" is the same snapshot every time.
const EMPTY: never[] = [];

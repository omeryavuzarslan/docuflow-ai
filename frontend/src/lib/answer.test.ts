import { describe, expect, it } from "vitest";
import { ChatStore, splitCitations } from "./answer";

describe("splitCitations", () => {
  it("turns known markers into citation parts", () => {
    expect(splitCitations("Due in 45 days [1][3].", [1, 3])).toEqual([
      { kind: "text", text: "Due in 45 days" },
      { kind: "cite", number: 1 },
      { kind: "cite", number: 3 },
      { kind: "text", text: "." },
    ]);
  });

  it("leaves markers that are not real citations as text", () => {
    expect(splitCitations("See [2] and [9].", [2])).toEqual([
      { kind: "text", text: "See" },
      { kind: "cite", number: 2 },
      { kind: "text", text: " and [9]." },
    ]);
  });

  it("handles answers without citations", () => {
    expect(splitCitations("No invoices were found.", [])).toEqual([{ kind: "text", text: "No invoices were found." }]);
    expect(splitCitations("", [])).toEqual([]);
  });
});

describe("ChatStore", () => {
  it("keeps a separate thread per workspace and notifies subscribers", () => {
    const store = new ChatStore<string>();
    let calls = 0;
    const unsubscribe = store.subscribe(() => (calls += 1));
    store.append("demo", "hi");
    store.setPending("demo", true);
    expect(store.get("demo")).toEqual(["hi"]);
    expect(store.isPending("demo")).toBe(true);
    expect(store.get("sandbox")).toEqual([]);
    expect(store.isPending("sandbox")).toBe(false);
    expect(calls).toBe(2);
    unsubscribe();
    store.append("demo", "again");
    expect(calls).toBe(2);
  });

  it("returns the same empty snapshot each time", () => {
    const store = new ChatStore<string>();
    expect(store.get("a")).toBe(store.get("b"));
  });
});

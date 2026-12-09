import { describe, expect, it } from "vite-plus/test";

import { inView } from "./mailbox";

describe("inView", () => {
  const primary = { direction: "in" as const, category: "primary", trashed_at: null };
  const promo = { direction: "in" as const, category: "promotions", trashed_at: null };
  const sent = { direction: "out" as const, category: "primary", trashed_at: null };
  const trashed = {
    direction: "in" as const,
    category: "primary",
    trashed_at: "2026-01-01T00:00:00Z",
  };

  it("matches inbox", () => {
    expect(inView(primary, "inbox")).toBe(true);
    expect(inView(promo, "inbox")).toBe(false);
    expect(inView(sent, "inbox")).toBe(false);
    expect(inView(trashed, "inbox")).toBe(false);
  });

  it("matches promotions", () => {
    expect(inView(promo, "promotions")).toBe(true);
    expect(inView(primary, "promotions")).toBe(false);
    expect(inView(sent, "promotions")).toBe(false);
  });

  it("matches sent", () => {
    expect(inView(sent, "sent")).toBe(true);
    expect(inView(primary, "sent")).toBe(false);
    expect(inView({ ...sent, trashed_at: "2026-01-01T00:00:00Z" }, "sent")).toBe(false);
  });

  it("matches trash", () => {
    expect(inView(trashed, "trash")).toBe(true);
    expect(inView(primary, "trash")).toBe(false);
    expect(inView(sent, "trash")).toBe(false);
  });
});

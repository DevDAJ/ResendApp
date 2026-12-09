import { describe, expect, it } from "vite-plus/test";

import { demoClient } from "./demo";

type Row = { id: string; category: string; read: boolean; trashed_at: string | null };

const inbox = () =>
  demoClient
    .from("emails")
    .select("*")
    .eq("direction", "in")
    .eq("category", "primary")
    .is("trashed_at", null);

describe("demo client", () => {
  it("filters, sorts newest first and pages", async () => {
    const { data } = await inbox().range(0, 1);
    const all = (await inbox()).data as Row[];
    expect((data as Row[]).map((r) => r.id)).toEqual(all.slice(0, 2).map((r) => r.id));
    expect(all.every((r) => r.category === "primary" && r.trashed_at === null)).toBe(true);
  });

  it("counts unread with head requests", async () => {
    const { data, count } = await demoClient
      .from("emails")
      .select("id", { count: "exact", head: true })
      .eq("category", "promotions")
      .eq("read", false);
    expect(data).toBeNull();
    expect(count).toBeGreaterThan(0);
  });

  it("searches subject, sender and body", async () => {
    const { data } = await demoClient
      .from("emails")
      .select("*")
      .or("subject.ilike.%invoice%,from_addr.ilike.%invoice%,text_body.ilike.%invoice%");
    expect((data as Row[]).length).toBeGreaterThan(0);
  });

  it("updates and deletes rows", async () => {
    const [first] = (await inbox()).data as Row[];
    await demoClient
      .from("emails")
      .update({ trashed_at: "2026-01-01T00:00:00Z" })
      .in("id", [first!.id]);
    const trashed = (await demoClient.from("emails").select("*").not("trashed_at", "is", null))
      .data as Row[];
    expect(trashed.some((r) => r.id === first!.id)).toBe(true);

    await demoClient.from("emails").delete().in("id", [first!.id]);
    const { count } = await demoClient.from("emails").select("*").eq("id", first!.id);
    expect(count).toBe(0);
  });

  it("puts sent mail in Sent", async () => {
    await demoClient.functions.invoke("send-email", {
      body: { to: "a@example.com", subject: "Hello demo", text: "Hi", attachments: [] },
    });
    const { data } = await demoClient.from("emails").select("*").eq("direction", "out");
    expect((data as { subject: string }[])[0]?.subject).toBe("Hello demo");
  });
});

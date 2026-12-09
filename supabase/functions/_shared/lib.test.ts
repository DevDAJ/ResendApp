import { assertEquals } from "jsr:@std/assert";
import {
  categorize,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_BODY,
  parseRecipients,
  parseUploads,
  pushPayload,
  safeName,
  toRow,
  truncate,
} from "./lib.ts";

Deno.test("truncate returns an empty string for null and undefined", () => {
  assertEquals(truncate(null), "");
  assertEquals(truncate(undefined), "");
});

Deno.test("truncate keeps short strings unchanged", () => {
  assertEquals(truncate("hello"), "hello");
});

Deno.test("truncate cuts strings over the limit", () => {
  const long = "a".repeat(MAX_BODY + 10);
  const result = truncate(long);
  assertEquals(result.length, MAX_BODY);
  assertEquals(result, long.slice(0, MAX_BODY));
});

Deno.test("parseRecipients accepts a single address", () => {
  assertEquals(parseRecipients("a@example.com"), ["a@example.com"]);
});

Deno.test("parseRecipients accepts multiple addresses with spaces", () => {
  assertEquals(parseRecipients(" a@example.com , b@example.com , "), [
    "a@example.com",
    "b@example.com",
  ]);
});

Deno.test("parseRecipients rejects empty input", () => {
  assertEquals(parseRecipients(""), null);
  assertEquals(parseRecipients(" , "), null);
});

Deno.test("parseRecipients rejects entries without an @", () => {
  assertEquals(parseRecipients("a@example.com, nope"), null);
});

Deno.test("safeName keeps a normal filename", () => {
  assertEquals(safeName("report.pdf"), "report.pdf");
});

Deno.test("safeName replaces slashes and control chars", () => {
  assertEquals(safeName("a/b\\c\u0000d\u001fe"), "a_b_c_d_e");
});

Deno.test("safeName trims and falls back for empty or dots", () => {
  assertEquals(safeName("   "), "attachment");
  assertEquals(safeName("."), "attachment");
  assertEquals(safeName(".."), "attachment");
  assertEquals(safeName(undefined), "attachment");
});

Deno.test("safeName cuts long names to 200 chars", () => {
  const long = "x".repeat(250);
  assertEquals(safeName(long).length, 200);
});

Deno.test("parseUploads accepts valid uploads for the user", () => {
  assertEquals(parseUploads([{ path: "uploads/u1/abc/file.pdf", name: "file.pdf" }], "u1"), [
    { path: "uploads/u1/abc/file.pdf", name: "file.pdf" },
  ]);
});

Deno.test("parseUploads accepts an empty array", () => {
  assertEquals(parseUploads([], "u1"), []);
});

Deno.test("parseUploads rejects non-arrays and bad items", () => {
  assertEquals(parseUploads("nope", "u1"), null);
  assertEquals(parseUploads([null], "u1"), null);
  assertEquals(parseUploads([{ path: "uploads/u1/a/f", name: 1 }], "u1"), null);
  assertEquals(parseUploads([{ name: "f" }], "u1"), null);
});

Deno.test("parseUploads rejects too many attachments", () => {
  const items = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) => ({
    path: `uploads/u1/${i}/f`,
    name: "f",
  }));
  assertEquals(parseUploads(items, "u1"), null);
});

Deno.test("parseUploads rejects wrong uid prefix or path traversal", () => {
  assertEquals(parseUploads([{ path: "uploads/u2/a/f", name: "f" }], "u1"), null);
  assertEquals(parseUploads([{ path: "uploads/u1/a/../f", name: "f" }], "u1"), null);
});

Deno.test("parseUploads sanitizes names", () => {
  assertEquals(parseUploads([{ path: "uploads/u1/a/f", name: "../evil" }], "u1"), [
    { path: "uploads/u1/a/f", name: ".._evil" },
  ]);
});

Deno.test("toRow normalises a string to field into an array", () => {
  assertEquals(toRow({ to: "a@example.com" }, "in").to_addrs, ["a@example.com"]);
});

Deno.test("toRow keeps an array to field", () => {
  assertEquals(toRow({ to: ["a@example.com", "b@example.com"] }, "out").to_addrs, [
    "a@example.com",
    "b@example.com",
  ]);
});

Deno.test("toRow fills in missing fields and default attachments", () => {
  const before = Date.now();
  const row = toRow({}, "in");
  const after = Date.now();

  assertEquals(row.direction, "in");
  assertEquals(row.from_addr, "");
  assertEquals(row.to_addrs, []);
  assertEquals(row.subject, "");
  assertEquals(row.text_body, "");
  assertEquals(row.html_body, "");
  assertEquals(row.attachments, []);
  const t = new Date(row.created_at).getTime();
  assertEquals(Number.isNaN(t), false);
  assertEquals(t >= before && t <= after, true);
});

Deno.test("toRow parses created_at and includes attachments", () => {
  const attachments = [{ name: "a.txt", size: 1, contentType: "text/plain", path: "p" }];
  const row = toRow({ created_at: "2024-01-02T03:04:05.000Z" }, "in", attachments);

  assertEquals(row.created_at, "2024-01-02T03:04:05.000Z");
  assertEquals(row.attachments, attachments);
});

Deno.test("pushPayload builds notification data", () => {
  assertEquals(pushPayload({ from: "a@example.com", subject: "Hi" }, "id1"), {
    title: "a@example.com",
    body: "Hi",
    emailId: "id1",
  });
});

Deno.test("pushPayload falls back for missing from and subject", () => {
  assertEquals(pushPayload({}, "id1"), {
    title: "New email",
    body: "(no subject)",
    emailId: "id1",
  });
});

Deno.test("pushPayload truncates long values and keeps strings", () => {
  const data = pushPayload({ from: "f".repeat(150), subject: "s".repeat(300) }, "id1");

  assertEquals(data.title.length, 100);
  assertEquals(data.body.length, 200);
  assertEquals(typeof data.emailId, "string");
});

Deno.test("attachment constants are set", () => {
  assertEquals(MAX_ATTACHMENT_BYTES, 25 * 1024 * 1024);
  assertEquals(MAX_ATTACHMENTS, 10);
});

Deno.test("categorize marks linkedin mail as promotions", () => {
  assertEquals(categorize("jobs-noreply@linkedin.com", null), "promotions");
  assertEquals(categorize("Name <x@e.linkedin.com>", null), "promotions");
});

Deno.test("categorize does not misclassify lookalike domains", () => {
  assertEquals(categorize("person@notlinkedin.com", null), "primary");
});

Deno.test("categorize marks bulk mail headers as promotions", () => {
  assertEquals(categorize("news@example.com", { "List-Unsubscribe": "<mailto:u@example.com>" }), "promotions");
  assertEquals(categorize("news@example.com", { "list-id": "<list.example.com>" }), "promotions");
  assertEquals(categorize("news@example.com", { Precedence: "bulk" }), "promotions");
});

Deno.test("categorize keeps normal mail primary", () => {
  assertEquals(categorize("person@example.com", { subject: "x" }), "primary");
  assertEquals(categorize("person@example.com", null), "primary");
});

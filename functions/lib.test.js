import assert from "node:assert/strict";
import test from "node:test";

import {
  deadTokens,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_BODY,
  parseRecipients,
  parseUploads,
  pushData,
  safeName,
  toDoc,
  truncate,
} from "./lib.js";

test("truncate returns an empty string for null and undefined", () => {
  assert.equal(truncate(null), "");
  assert.equal(truncate(undefined), "");
});

test("truncate keeps short strings unchanged", () => {
  assert.equal(truncate("hello"), "hello");
});

test("truncate cuts strings over the limit", () => {
  const long = "a".repeat(MAX_BODY + 10);
  const result = truncate(long);

  assert.equal(result.length, MAX_BODY);
  assert.equal(result, long.slice(0, MAX_BODY));
});

test("parseRecipients accepts a single address", () => {
  assert.deepEqual(parseRecipients("a@example.com"), ["a@example.com"]);
});

test("parseRecipients accepts multiple addresses with spaces", () => {
  assert.deepEqual(parseRecipients(" a@example.com , b@example.com , "), [
    "a@example.com",
    "b@example.com",
  ]);
});

test("parseRecipients rejects empty input", () => {
  assert.equal(parseRecipients(""), null);
  assert.equal(parseRecipients(" , "), null);
});

test("parseRecipients rejects entries without an @", () => {
  assert.equal(parseRecipients("a@example.com, nope"), null);
});

test("safeName keeps a normal filename", () => {
  assert.equal(safeName("report.pdf"), "report.pdf");
});

test("safeName replaces slashes and control chars", () => {
  assert.equal(safeName("a/b\\c\u0000d\u001fe"), "a_b_c_d_e");
});

test("safeName trims and falls back for empty or dots", () => {
  assert.equal(safeName("   "), "attachment");
  assert.equal(safeName("."), "attachment");
  assert.equal(safeName(".."), "attachment");
  assert.equal(safeName(undefined), "attachment");
});

test("safeName cuts long names to 200 chars", () => {
  const long = "x".repeat(250);
  assert.equal(safeName(long).length, 200);
});

test("parseUploads accepts valid uploads for the user", () => {
  assert.deepEqual(parseUploads([{ path: "uploads/u1/abc/file.pdf", name: "file.pdf" }], "u1"), [
    { path: "uploads/u1/abc/file.pdf", name: "file.pdf" },
  ]);
});

test("parseUploads accepts an empty array", () => {
  assert.deepEqual(parseUploads([], "u1"), []);
});

test("parseUploads rejects non-arrays and bad items", () => {
  assert.equal(parseUploads("nope", "u1"), null);
  assert.equal(parseUploads([null], "u1"), null);
  assert.equal(parseUploads([{ path: "uploads/u1/a/f", name: 1 }], "u1"), null);
  assert.equal(parseUploads([{ name: "f" }], "u1"), null);
});

test("parseUploads rejects too many attachments", () => {
  const items = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) => ({
    path: `uploads/u1/${i}/f`,
    name: "f",
  }));
  assert.equal(parseUploads(items, "u1"), null);
});

test("parseUploads rejects wrong uid prefix or path traversal", () => {
  assert.equal(parseUploads([{ path: "uploads/u2/a/f", name: "f" }], "u1"), null);
  assert.equal(parseUploads([{ path: "uploads/u1/a/../f", name: "f" }], "u1"), null);
});

test("parseUploads sanitizes names", () => {
  assert.deepEqual(parseUploads([{ path: "uploads/u1/a/f", name: "../evil" }], "u1"), [
    { path: "uploads/u1/a/f", name: ".._evil" },
  ]);
});

test("toDoc normalises a string to field into an array", () => {
  assert.deepEqual(toDoc({ to: "a@example.com" }, "in").to, ["a@example.com"]);
});

test("toDoc keeps an array to field", () => {
  assert.deepEqual(toDoc({ to: ["a@example.com", "b@example.com"] }, "out").to, [
    "a@example.com",
    "b@example.com",
  ]);
});

test("toDoc fills in missing fields and default attachments", () => {
  const before = Date.now();
  const doc = toDoc({}, "in");
  const after = Date.now();

  assert.equal(doc.direction, "in");
  assert.equal(doc.from, "");
  assert.deepEqual(doc.to, []);
  assert.equal(doc.subject, "");
  assert.equal(doc.text, "");
  assert.equal(doc.html, "");
  assert.deepEqual(doc.attachments, []);
  assert.ok(doc.createdAt instanceof Date);
  assert.ok(doc.createdAt.getTime() >= before);
  assert.ok(doc.createdAt.getTime() <= after);
});

test("toDoc parses created_at and includes attachments", () => {
  const attachments = [{ name: "a.txt", size: 1, contentType: "text/plain", path: "p" }];
  const doc = toDoc({ created_at: "2024-01-02T03:04:05.000Z" }, "in", attachments);

  assert.ok(doc.createdAt instanceof Date);
  assert.equal(doc.createdAt.toISOString(), "2024-01-02T03:04:05.000Z");
  assert.deepEqual(doc.attachments, attachments);
});

test("pushData builds notification data", () => {
  assert.deepEqual(pushData({ from: "a@example.com", subject: "Hi" }, "id1"), {
    title: "a@example.com",
    body: "Hi",
    emailId: "id1",
  });
});

test("pushData falls back for missing from and subject", () => {
  assert.deepEqual(pushData({}, "id1"), {
    title: "New email",
    body: "(no subject)",
    emailId: "id1",
  });
});

test("pushData truncates long values and keeps strings", () => {
  const data = pushData({ from: "f".repeat(150), subject: "s".repeat(300) }, "id1");

  assert.equal(data.title.length, 100);
  assert.equal(data.body.length, 200);
  assert.equal(typeof data.emailId, "string");
});

test("deadTokens returns unregistered and invalid tokens", () => {
  const tokens = ["a", "b", "c", "d"];
  const responses = [
    { success: true },
    { success: false, error: { code: "messaging/registration-token-not-registered" } },
    { success: false, error: { code: "messaging/invalid-registration-token" } },
    { success: false, error: { code: "messaging/internal-error" } },
  ];

  assert.deepEqual(deadTokens(tokens, responses), ["b", "c"]);
});

test("deadTokens ignores successes and other error codes", () => {
  assert.deepEqual(deadTokens(["a"], [{ success: true }]), []);
  assert.deepEqual(deadTokens(["a"], [{ success: false }]), []);
  assert.deepEqual(
    deadTokens(["a"], [{ success: false, error: { code: "messaging/quota-exceeded" } }]),
    [],
  );
});

test("attachment constants are set", () => {
  assert.equal(MAX_ATTACHMENT_BYTES, 25 * 1024 * 1024);
  assert.equal(MAX_ATTACHMENTS, 10);
});

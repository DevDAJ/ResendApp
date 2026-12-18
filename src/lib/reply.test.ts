import { describe, expect, it } from "vite-plus/test";

import { bareAddress, htmlToText, replyDraft } from "./reply";

describe("bareAddress", () => {
  it("returns a plain address trimmed", () => {
    expect(bareAddress("  a@b.c  ")).toBe("a@b.c");
  });

  it("extracts the address from a display-name form", () => {
    expect(bareAddress("Alice <alice@example.com>")).toBe("alice@example.com");
  });

  it("uses the last angle-bracket address", () => {
    expect(bareAddress("Bob <oops> <bob@example.com>")).toBe("bob@example.com");
  });
});

describe("htmlToText", () => {
  it("turns block tags into lines, decodes entities, and drops style", () => {
    const html = "<style>body{color:red}</style><p>a</p><p>b&amp;c</p>";
    const out = htmlToText(html);
    expect(out).toContain("a");
    expect(out).toContain("b&c");
    expect(out).not.toContain("color:red");
    expect(out).toMatch(/a\n+b&c/);
  });
});

describe("replyDraft", () => {
  const base = {
    from: "Alice <alice@example.com>",
    to: ["me@example.com"],
    subject: "Hello",
    text: "Hi there\n\nSecond line",
    html: "<p>Hi there</p>",
    createdAt: new Date("2026-05-13T10:30:00Z"),
  };

  it("adds Re: once and not twice", () => {
    expect(replyDraft({ ...base, direction: "in" }).subject).toBe("Re: Hello");
    expect(replyDraft({ ...base, direction: "in", subject: "RE: x" }).subject).toBe("RE: x");
    expect(replyDraft({ ...base, direction: "in", subject: "  Re: spaced  " }).subject).toBe(
      "Re: spaced",
    );
  });

  it("replies to sender for inbox mail", () => {
    const draft = replyDraft({ ...base, direction: "in" });
    expect(draft.to).toBe("alice@example.com");
  });

  it("replies to recipients for sent mail", () => {
    const draft = replyDraft({
      ...base,
      direction: "out",
      to: ["Bob <bob@example.com>", "carol@example.com"],
    });
    expect(draft.to).toBe("bob@example.com, carol@example.com");
  });

  it("quotes each line and includes wrote:", () => {
    const draft = replyDraft({ ...base, direction: "in" });
    expect(draft.body).toBe("");
    expect(draft.quote).toContain("wrote:");
    expect(draft.quote).toContain("> Hi there");
    expect(draft.quote).toContain(">");
    expect(draft.quote).toContain("> Second line");
    expect(draft.quote.startsWith("On ")).toBe(true);
  });

  it("uses 'you' as sender for outbound mail", () => {
    const draft = replyDraft({ ...base, direction: "out" });
    expect(draft.quote).toContain(", you wrote:");
  });
});

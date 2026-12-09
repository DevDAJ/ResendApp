import { describe, expect, it } from "vite-plus/test";

import { declaresColours, emailDocument } from "./emailDocument";

describe("emailDocument", () => {
  it("wraps html and keeps hard-coded colours on a light sheet", () => {
    const out = emailDocument('<p style="color:#333">Hello</p>', "ignored");
    expect(out).toContain('<p style="color:#333">Hello</p>');
    expect(out).toContain("font:15px/1.6 ui-sans-serif");
    expect(out).not.toContain("prefers-color-scheme");
  });

  it("lets html without colours follow light/dark", () => {
    const out = emailDocument("<p>Hi</p>", "ignored");
    expect(out).toContain("<p>Hi</p>");
    expect(out).toContain("prefers-color-scheme: dark");
  });

  it("escapes plain text and follows light/dark", () => {
    const out = emailDocument("", "hi <b>there</b>");
    expect(out).toContain("<pre>hi &lt;b&gt;there&lt;/b&gt;</pre>");
    expect(out).toContain("font:15px/1.6 ui-sans-serif");
    expect(out).toContain("prefers-color-scheme: dark");
  });

  it("treats whitespace-only html as plain text", () => {
    const out = emailDocument("   \n  ", "fallback");
    expect(out).toContain("<pre>fallback</pre>");
    expect(out).toContain("prefers-color-scheme: dark");
  });
});

describe("declaresColours", () => {
  it("detects inline colours", () => {
    expect(declaresColours('bgcolor="#fff"')).toBe(true);
    expect(declaresColours("background-color: red")).toBe(true);
  });

  it("returns false for plain html", () => {
    expect(declaresColours("<p>Hi</p>")).toBe(false);
  });
});

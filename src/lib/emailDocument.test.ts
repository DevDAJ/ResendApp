import { describe, expect, it } from "vite-plus/test";

import { darkMode, declaresColours, emailDocument, isWhiteish } from "./emailDocument";

describe("emailDocument", () => {
  it("wraps html and keeps hard-coded colours on a light sheet", () => {
    const out = emailDocument('<p style="color:#333">Hello</p>', "ignored");
    expect(out).toContain('<p style="color:#333">Hello</p>');
    expect(out).toContain("font:15px/1.6 ui-sans-serif");
    expect(out).toContain("invert(1)");
    expect(out).toContain("prefers-color-scheme");
  });

  it("lets html without colours follow light/dark", () => {
    const out = emailDocument("<p>Hi</p>", "ignored");
    expect(out).toContain("<p>Hi</p>");
    expect(out).toContain("prefers-color-scheme: dark");
    expect(out).not.toContain("invert(1)");
  });

  it("escapes plain text and follows light/dark", () => {
    const out = emailDocument("", "hi <b>there</b>");
    expect(out).toContain('<div class="plain">hi &lt;b&gt;there&lt;/b&gt;</div>');
    expect(out).toContain("font:15px/1.6 ui-sans-serif");
    expect(out).toContain("prefers-color-scheme: dark");
  });

  it("treats whitespace-only html as plain text", () => {
    const out = emailDocument("   \n  ", "fallback");
    expect(out).toContain('<div class="plain">fallback</div>');
    expect(out).toContain("prefers-color-scheme: dark");
  });

  it("applies invert for invert emails", () => {
    const out = emailDocument('<body style="background-color:#ffffff;color:#333">Hi</body>', "");
    expect(out).toContain("invert(1)");
    expect(out).toContain("prefers-color-scheme");
  });

  it("keeps none emails on a white sheet with no dark-mode override", () => {
    const out = emailDocument('<div style="background:#0b5fff;color:#fff">Hi</div>', "");
    expect(out).not.toContain("invert(1)");
    expect(out).not.toContain("prefers-color-scheme");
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

describe("isWhiteish", () => {
  it("returns true for white-ish values", () => {
    for (const v of [
      "#fff",
      "#FFFFFF",
      "#fafafa",
      "white",
      "rgb(255, 255, 255)",
      "rgba(250 250 250 / 0.5)",
      "#ffffff !important",
    ]) {
      expect(isWhiteish(v), v).toBe(true);
    }
  });

  it("returns false for non-white values", () => {
    for (const v of ["#000", "#f0e0d0", "red", "rgb(200,200,200)"]) {
      expect(isWhiteish(v), v).toBe(false);
    }
  });
});

describe("darkMode", () => {
  it("returns theme for plain html with no colours", () => {
    expect(darkMode("<p>Hi</p>")).toBe("theme");
  });

  it("returns invert for white backgrounds", () => {
    expect(darkMode('<body style="background-color:#ffffff;color:#333">')).toBe("invert");
    expect(darkMode('<table bgcolor="#FFFFFF"><td style="color:#111">')).toBe("invert");
    expect(darkMode('<p style="color:#333">')).toBe("invert");
  });

  it("returns none for coloured backgrounds or images", () => {
    expect(darkMode('<div style="background:#0b5fff;color:#fff">')).toBe("none");
    expect(darkMode('<div style="background-image:url(x.png);color:#000">')).toBe("none");
  });
});

it("HTML mail opens links in a new tab", () => {
  expect(emailDocument('<a href="https://example.com">x</a>', "")).toContain(
    '<base target="_blank">',
  );
});

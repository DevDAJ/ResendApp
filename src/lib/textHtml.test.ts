import { describe, expect, it } from "vite-plus/test";

import { QUOTE_STYLE, emailHtml, textToHtml } from "../../supabase/functions/_shared/textHtml";

describe("textToHtml", () => {
  it("escapes HTML-sensitive characters", () => {
    expect(textToHtml(`<b>&"`)).toBe("&lt;b&gt;&amp;&quot;");
    expect(textToHtml("it's")).toBe("it&#39;s");
  });

  it("linkifies URLs without trailing punctuation", () => {
    const out = textToHtml("see https://a.com/x?y=1&z=2.");
    expect(out).toBe(
      'see <a href="https://a.com/x?y=1&amp;z=2" target="_blank" rel="noopener noreferrer">https://a.com/x?y=1&amp;z=2</a>.',
    );
  });

  it("renders quoted lines as a blockquote", () => {
    expect(textToHtml("On x wrote:\n> hi\n> there")).toBe(
      "On x wrote:<blockquote>hi<br>there</blockquote>",
    );
  });

  it("nests blockquotes for >>", () => {
    expect(textToHtml("> a\n>> b")).toBe("<blockquote>a<blockquote>b</blockquote></blockquote>");
  });
});

describe("emailHtml", () => {
  it("wraps in a pre-wrap div and puts quote style on blockquotes", () => {
    const out = emailHtml("> hi");
    expect(out).toBe(
      `<div style="white-space:pre-wrap"><blockquote style="${QUOTE_STYLE}">hi</blockquote></div>`,
    );
  });
});

describe("textToHtml quoted links", () => {
  it("does not swallow escaped quotes into a link", () => {
    expect(textToHtml('"https://a.com"')).toBe(
      '&quot;<a href="https://a.com" target="_blank" rel="noopener noreferrer">https://a.com</a>&quot;',
    );
  });
});

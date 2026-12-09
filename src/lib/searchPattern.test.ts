import { describe, expect, it } from "vite-plus/test";

import { searchFilter } from "./searchPattern";

describe("searchFilter", () => {
  it("returns null for empty or whitespace input", () => {
    expect(searchFilter("")).toBe(null);
    expect(searchFilter("   ")).toBe(null);
  });

  it("matches a normal word across subject, sender and body", () => {
    expect(searchFilter("invoice")).toBe(
      "subject.ilike.%invoice%,from_addr.ilike.%invoice%,text_body.ilike.%invoice%",
    );
  });

  it("replaces characters that break the filter or act as wildcards", () => {
    expect(searchFilter(`,()%_*"\\:`)).toBe(null);
    expect(searchFilter(`a,b(c)%d_e*f"g\\h:i`)).toBe(
      "subject.ilike.%a b c d e f g h i%,from_addr.ilike.%a b c d e f g h i%,text_body.ilike.%a b c d e f g h i%",
    );
  });

  it("collapses runs of whitespace", () => {
    expect(searchFilter("  hello \t\n  world  ")).toBe(
      "subject.ilike.%hello world%,from_addr.ilike.%hello world%,text_body.ilike.%hello world%",
    );
  });
});

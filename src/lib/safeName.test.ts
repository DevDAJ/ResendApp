import { describe, expect, it } from "vite-plus/test";

import { safeName } from "./safeName";

describe("safeName", () => {
  it("keeps a normal filename", () => {
    expect(safeName("report.pdf")).toBe("report.pdf");
  });

  it("replaces slashes and control chars", () => {
    expect(safeName("a/b\\c\u0000d\u001fe")).toBe("a_b_c_d_e");
  });

  it("trims and falls back for empty or dots", () => {
    expect(safeName("   ")).toBe("attachment");
    expect(safeName(".")).toBe("attachment");
    expect(safeName("..")).toBe("attachment");
    expect(safeName(undefined)).toBe("attachment");
  });

  it("cuts long names to 200 chars", () => {
    expect(safeName("x".repeat(250))).toHaveLength(200);
  });
});

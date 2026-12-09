import { describe, expect, it } from "vite-plus/test";

import { avatarHue, initials, senderName } from "./avatar";

describe("senderName", () => {
  it("extracts name from angle brackets", () => {
    expect(senderName("Aisha Rahman <aisha@example.com>")).toBe("Aisha Rahman");
  });

  it("strips surrounding quotes", () => {
    expect(senderName('"Aisha Rahman" <aisha@example.com>')).toBe("Aisha Rahman");
  });

  it("returns bare address", () => {
    expect(senderName("aisha@example.com")).toBe("aisha@example.com");
  });

  it("returns empty for empty input", () => {
    expect(senderName("")).toBe("");
  });
});

describe("initials", () => {
  it("uses first letters of first two words", () => {
    expect(initials("Aisha Rahman <a@x.com>")).toBe("AR");
  });

  it("uses one word name", () => {
    expect(initials("Aisha <a@x.com>")).toBe("A");
  });

  it("uses first letter of bare address local part", () => {
    expect(initials("aisha@example.com")).toBe("A");
  });

  it("returns ? for empty", () => {
    expect(initials("")).toBe("?");
  });
});

describe("avatarHue", () => {
  it("is stable for same input", () => {
    expect(avatarHue("a@x.com")).toBe(avatarHue("a@x.com"));
  });

  it("is case-insensitive", () => {
    expect(avatarHue("A@X.COM")).toBe(avatarHue("a@x.com"));
  });

  it("is always 0..7", () => {
    for (const addr of ["a@x.com", "B <b@y.com>", "", "long.name+tag@example.co.uk"]) {
      const hue = avatarHue(addr);
      expect(hue).toBeGreaterThanOrEqual(0);
      expect(hue).toBeLessThanOrEqual(7);
    }
  });
});

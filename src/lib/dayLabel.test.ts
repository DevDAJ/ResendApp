import { describe, expect, it } from "vite-plus/test";

import { dayLabel } from "./dayLabel";

describe("dayLabel", () => {
  const now = new Date("2026-12-09T12:00:00");

  it("returns Today", () => {
    expect(dayLabel(new Date("2026-12-09T08:00:00"), now)).toBe("Today");
  });

  it("returns Yesterday", () => {
    expect(dayLabel(new Date("2026-12-08T23:59:00"), now)).toBe("Yesterday");
  });

  it("returns weekday name within last 6 days", () => {
    // 2026-12-07 is a Monday
    expect(dayLabel(new Date("2026-12-07T10:00:00"), now)).toBe("Monday");
  });

  it("returns day month for older same year", () => {
    expect(dayLabel(new Date("2026-11-20T10:00:00"), now)).toBe("20 Nov");
  });

  it("returns day month year for previous year", () => {
    expect(dayLabel(new Date("2025-12-07T10:00:00"), now)).toBe("7 Dec 2025");
  });
});

import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { formatDay, formatMonth, formatTime, parseDate, todayIso } from "./dates";

describe("dates west of UTC", () => {
  beforeAll(() => {
    vi.stubEnv("TZ", "America/New_York");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("keeps a date without a time on its own day", () => {
    // The trap this module exists for. If this ever fails, the time zone above did not take effect.
    expect(new Date("2026-12-01").getDate()).toBe(30);

    expect(parseDate("2026-12-01").getDate()).toBe(1);
    expect(formatDay("2026-12-01", new Date("2026-12-22T12:00:00"))).toBe("Dec 1");
    expect(formatMonth("2026-12-01")).toBe("December 2026");
  });

  it("uses the local day for today, even when UTC is already on the next one", () => {
    const lateEvening = new Date("2026-12-22T22:30:00-05:00");
    expect(lateEvening.toISOString()).toContain("2026-12-23");
    expect(todayIso(lateEvening)).toBe("2026-12-22");
  });
});

describe("formatDay", () => {
  it("adds the year only when it is not the current one", () => {
    const now = new Date("2026-12-22T12:00:00");
    expect(formatDay("2026-03-05", now)).toBe("Mar 5");
    expect(formatDay("2025-03-05", now)).toBe("Mar 5, 2025");
  });
});

describe("formatTime", () => {
  it("shows the clock time of a timestamp", () => {
    expect(formatTime("2026-12-22T22:43:10")).toBe("10:43 PM");
  });
});

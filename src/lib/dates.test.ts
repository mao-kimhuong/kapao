import { describe, expect, it } from "vitest";
import {
  addDays,
  daysInMonth,
  formatLongDate,
  isValidDate,
  isValidTimeZone,
  periodRange,
  shiftPeriod,
  todayIn,
} from "./dates";

describe("todayIn", () => {
  it("switches day at 17:00 UTC in Phnom Penh", () => {
    expect(todayIn("Asia/Phnom_Penh", new Date("2026-12-31T16:59:59Z"))).toBe("2026-12-31");
    expect(todayIn("Asia/Phnom_Penh", new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
    // The UTC day is still 31 December at that moment
    expect(new Date("2026-12-31T17:00:00Z").toISOString().slice(0, 10)).toBe("2026-12-31");
  });

  it("follows other time zones", () => {
    expect(todayIn("America/New_York", new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-31");
    expect(isValidTimeZone("Asia/Phnom_Penh")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
  });
});

describe("calendar", () => {
  it("knows leap years", () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(isValidDate("2027-13-01")).toBe(false);
  });

  it("adds days across months and years", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("gives period ranges", () => {
    expect(periodRange("month", "2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodRange("month", "2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(periodRange("year", "2026")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(periodRange("day", "2026-12-31")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
  });

  it("moves to previous and next periods", () => {
    expect(shiftPeriod("month", "2026-12", 1)).toBe("2027-01");
    expect(shiftPeriod("month", "2027-01", -1)).toBe("2026-12");
    expect(shiftPeriod("year", "2026", -1)).toBe("2025");
    expect(shiftPeriod("day", "2028-03-01", -1)).toBe("2028-02-29");
  });
});

describe("formatLongDate", () => {
  it("uses Latin digits in both languages", () => {
    expect(formatLongDate("en", "2026-12-31")).toBe("Thursday, 31 December 2026");
    expect(formatLongDate("km", "2026-12-31")).toBe("ថ្ងៃព្រហស្បតិ៍ 31 ធ្នូ 2026");
  });
});

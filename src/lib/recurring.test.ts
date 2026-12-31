import { describe, expect, it } from "vitest";
import { occurrence } from "./recurring";

describe("occurrence", () => {
  it("weekly", () => {
    expect([0, 1, 2].map((n) => occurrence("2026-12-28", "weekly", n))).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  });

  it("monthly on the 31st uses the last day of short months, then goes back to the 31st", () => {
    expect([0, 1, 2, 3].map((n) => occurrence("2027-01-31", "monthly", n))).toEqual([
      "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30",
    ]);
    expect(occurrence("2028-01-31", "monthly", 1)).toBe("2028-02-29");
    expect(occurrence("2026-11-30", "monthly", 2)).toBe("2027-01-30");
  });

  it("yearly on 29 February", () => {
    expect([0, 1, 4].map((n) => occurrence("2028-02-29", "yearly", n))).toEqual(["2028-02-29", "2029-02-28", "2032-02-29"]);
  });
});

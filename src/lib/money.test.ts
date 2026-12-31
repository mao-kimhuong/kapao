import { describe, expect, it } from "vitest";
import {
  convert,
  formatMoney,
  fromScaled,
  parseAmount,
  parseRate,
  roundForDisplay,
  toLatinDigits,
  toScaled,
} from "./money";

describe("parseAmount", () => {
  it("reads riel as whole numbers", () => {
    expect(parseAmount("12,300", "KHR")).toBe("12300");
    expect(parseAmount("៛12300", "KHR")).toBe("12300");
    expect(parseAmount("12300.5", "KHR")).toBeNull();
  });

  it("reads dollars with up to 2 decimals", () => {
    expect(parseAmount("8", "USD")).toBe("8.00");
    expect(parseAmount("5.5", "USD")).toBe("5.50");
    expect(parseAmount("$1,250.00", "USD")).toBe("1250.00");
    expect(parseAmount("1.234", "USD")).toBeNull();
  });

  it("refuses zero, negative, empty and too large amounts", () => {
    expect(parseAmount("0", "KHR")).toBeNull();
    expect(parseAmount("0.00", "USD")).toBeNull();
    expect(parseAmount("-5", "USD")).toBeNull();
    expect(parseAmount("", "USD")).toBeNull();
    expect(parseAmount("abc", "USD")).toBeNull();
    expect(parseAmount("999999999999", "KHR")).toBe("999999999999");
    expect(parseAmount("1000000000000", "KHR")).toBeNull();
  });

  it("accepts Khmer digits", () => {
    expect(toLatinDigits("១២៣០០")).toBe("12300");
    expect(parseAmount("១២,៣០០", "KHR")).toBe("12300");
  });
});

describe("parseRate", () => {
  it("reads a positive rate with 2 decimals", () => {
    expect(parseRate("4100")).toBe("4100.00");
    expect(parseRate("4,050.5")).toBe("4050.50");
    expect(parseRate("0")).toBeNull();
    expect(parseRate("-1")).toBeNull();
  });
});

describe("scaled decimals", () => {
  it("rounds half away from zero", () => {
    expect(toScaled("3.005", 2)).toBe(301n);
    expect(toScaled("3.0049999", 2)).toBe(300n);
    expect(toScaled("-3.005", 2)).toBe(-301n);
    expect(toScaled("2.99999999999999999999", 2)).toBe(300n);
  });

  it("writes back to strings", () => {
    expect(fromScaled(4400n, 2)).toBe("44.00");
    expect(fromScaled(-5n, 2)).toBe("-0.05");
    expect(fromScaled(180400n, 0)).toBe("180400");
  });

  it("rounds converted riel to the nearest 100", () => {
    expect(roundForDisplay("180449.9", "KHR", true)).toBe(180400n);
    expect(roundForDisplay("180450", "KHR", true)).toBe(180500n);
    expect(roundForDisplay("12345", "KHR")).toBe(12345n);
  });
});

describe("formatMoney", () => {
  it("formats like the design", () => {
    expect(formatMoney("1250", "USD")).toBe("$1,250.00");
    expect(formatMoney("12300", "KHR")).toBe("៛12,300");
    expect(formatMoney("16", "USD", { sign: "minus" })).toBe("−$16.00");
    expect(formatMoney("60", "USD", { sign: "plus" })).toBe("+$60.00");
    expect(formatMoney("-44", "USD")).toBe("−$44.00");
    expect(formatMoney("246000.0000", "KHR", { converted: true })).toBe("៛246,000");
  });
});

describe("convert", () => {
  it("uses the record's rate", () => {
    expect(convert("12300", "KHR", "USD", "4100")).toBe("3.000000");
    expect(convert("8.00", "USD", "KHR", "4100.00")).toBe("32800.000000");
    expect(convert("10000", "KHR", "USD", "4100")).toBe("2.439024");
    expect(convert("5.00", "USD", "USD", "4100")).toBe("5.00");
  });
});

describe("report helpers", () => {
  it("formats totals in the main currency", async () => {
    const { formatTotal } = await import("./money");
    expect(formatTotal({ usd: "44.0000", khr: "180400.00" }, "USD")).toBe("$44.00");
    expect(formatTotal({ usd: "44.0000", khr: "180449.00" }, "KHR")).toBe("៛180,400");
    expect(formatTotal({ usd: "16", khr: "65600" }, "USD", "minus")).toBe("−$16.00");
  });

  it("gives percent change", async () => {
    const { percentChange } = await import("./money");
    expect(percentChange("612", "680", "USD")).toBe(-10);
    expect(percentChange("110", "100", "USD")).toBe(10);
    expect(percentChange("5", "0", "USD")).toBeNull();
    expect(percentChange("100", "100", "USD")).toBe(0);
  });
});

describe("toInputAmount", () => {
  it("turns stored amounts back into typed ones", async () => {
    const { toInputAmount } = await import("./money");
    expect(toInputAmount("12300.00", "KHR")).toBe("12300");
    expect(toInputAmount("5.50", "USD")).toBe("5.5");
    expect(toInputAmount("10.00", "USD")).toBe("10");
    expect(toInputAmount("100.00", "USD")).toBe("100");
  });
});

describe("percentOf and subtract", () => {
  it("are exact", async () => {
    const { percentOf, subtract } = await import("./money");
    expect(percentOf("8", "10")).toBe(80);
    expect(percentOf("7.999999", "10")).toBe(79);
    expect(percentOf("15", "10")).toBe(150);
    expect(percentOf("1", "0")).toBe(0);
    expect(subtract("10.00", "12.5")).toBe("-2.500000");
  });
});

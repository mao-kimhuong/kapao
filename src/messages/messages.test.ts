import { describe, expect, it } from "vitest";
import en from "./en.json";
import km from "./km.json";

function keys(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe("messages", () => {
  it("have the same keys in English and Khmer", () => {
    expect(keys(km).sort()).toEqual(keys(en).sort());
  });

  it("use Latin digits in Khmer", () => {
    expect(JSON.stringify(km)).not.toMatch(/[០-៩]/);
  });
});

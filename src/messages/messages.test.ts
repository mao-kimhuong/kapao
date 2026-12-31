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

describe("offline page", () => {
  it("matches the messages (run node scripts/build-offline.mjs)", async () => {
    const { readFileSync } = await import("node:fs");
    const html = readFileSync(new URL("../../public/offline.html", import.meta.url), "utf8");
    for (const text of [km.offline.title, km.offline.body, en.offline.title, en.offline.body]) {
      expect(html).toContain(text);
    }
  });
});

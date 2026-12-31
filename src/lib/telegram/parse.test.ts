import { describe, expect, it } from "vitest";
import { matchCategory, parseMessage, type MatchCategory } from "./parse";

describe("parseMessage: forms from the plan", () => {
  it("food 12300", () => {
    expect(parseMessage("food 12300")).toEqual({ kind: "record", type: "expense", amount: "12300", currency: "KHR", words: "food" });
  });

  it("អាហារ 12300៛", () => {
    expect(parseMessage("អាហារ 12300៛")).toEqual({ kind: "record", type: "expense", amount: "12300", currency: "KHR", words: "អាហារ" });
  });

  it("fuel $5", () => {
    expect(parseMessage("fuel $5")).toEqual({ kind: "record", type: "expense", amount: "5.00", currency: "USD", words: "fuel" });
  });

  it("+60$ logo is income", () => {
    expect(parseMessage("+60$ logo")).toEqual({ kind: "record", type: "income", amount: "60.00", currency: "USD", words: "logo" });
  });

  it("accepts Khmer digits", () => {
    expect(parseMessage("អាហារ ១២៣០០៛")).toMatchObject({ amount: "12300", currency: "KHR" });
    expect(parseMessage("+៥០$ ប្រាក់ខែ")).toMatchObject({ type: "income", amount: "50.00", currency: "USD", words: "ប្រាក់ខែ" });
  });
});

describe("parseMessage: no currency sign", () => {
  it("1,000 or more is riel", () => {
    expect(parseMessage("food 1000")).toMatchObject({ amount: "1000", currency: "KHR" });
    expect(parseMessage("food 1,000")).toMatchObject({ amount: "1000", currency: "KHR" });
    expect(parseMessage("rent 400,000")).toMatchObject({ amount: "400000", currency: "KHR" });
  });

  it("under 1,000 asks", () => {
    expect(parseMessage("coffee 5")).toEqual({ kind: "record", type: "expense", amount: "5", currency: null, words: "coffee" });
    expect(parseMessage("999 lunch")).toMatchObject({ amount: "999", currency: null, words: "lunch" });
  });

  it("decimals can only be dollars", () => {
    expect(parseMessage("coffee 2.5")).toMatchObject({ amount: "2.50", currency: "USD" });
  });
});

describe("parseMessage: other ways to write it", () => {
  it("amount first, currency as a word, sign after", () => {
    expect(parseMessage("12300 food")).toMatchObject({ amount: "12300", currency: "KHR", words: "food" });
    expect(parseMessage("lunch 5 usd")).toMatchObject({ amount: "5.00", currency: "USD", words: "lunch" });
    expect(parseMessage("lunch 5usd")).toMatchObject({ amount: "5.00", currency: "USD" });
    expect(parseMessage("lunch 500 riel")).toMatchObject({ amount: "500", currency: "KHR", words: "lunch" });
    expect(parseMessage("lunch 500r")).toMatchObject({ amount: "500", currency: "KHR" });
    expect(parseMessage("ទឹក 2000 រៀល")).toMatchObject({ amount: "2000", currency: "KHR", words: "ទឹក" });
    expect(parseMessage("+ 60$ logo")).toMatchObject({ type: "income", amount: "60.00" });
    expect(parseMessage("12300")).toMatchObject({ amount: "12300", words: "" });
  });

  it("keeps extra words for the note", () => {
    expect(parseMessage("food 12300 noodles with Dara")).toMatchObject({ words: "food noodles with Dara" });
  });

  it("refuses what cannot be an amount", () => {
    expect(parseMessage("hello")).toEqual({ kind: "none" });
    expect(parseMessage("")).toEqual({ kind: "none" });
    expect(parseMessage("food 12300.5៛")).toEqual({ kind: "invalid" });
    expect(parseMessage("food $1.234")).toEqual({ kind: "invalid" });
    expect(parseMessage("food 0")).toEqual({ kind: "invalid" });
    expect(parseMessage("food 9999999999999")).toEqual({ kind: "invalid" });
  });
});

const CATEGORIES: MatchCategory[] = [
  { id: "food", code: "food", nameEn: "Food", nameKm: "អាហារ", type: "expense" },
  { id: "transport", code: "transport", nameEn: "Transport", nameKm: "ធ្វើដំណើរ", type: "expense" },
  { id: "other_expense", code: "other_expense", nameEn: "Other", nameKm: "ផ្សេងៗ", type: "expense" },
  { id: "work", code: "work", nameEn: "Work", nameKm: "ការងារ", type: "income" },
  { id: "other_income", code: "other_income", nameEn: "Other", nameKm: "ផ្សេងៗ", type: "income" },
  { id: "mine", code: null, nameEn: "Coffee club", nameKm: "Coffee club", type: "expense" },
];

describe("matchCategory", () => {
  it("matches names in both languages without a note", () => {
    expect(matchCategory("food", "expense", CATEGORIES)).toEqual({ categoryId: "food", note: null });
    expect(matchCategory("FOOD", "expense", CATEGORIES)).toEqual({ categoryId: "food", note: null });
    expect(matchCategory("អាហារ", "expense", CATEGORIES)).toEqual({ categoryId: "food", note: null });
    expect(matchCategory("coffee club", "expense", CATEGORIES)).toEqual({ categoryId: "mine", note: null });
  });

  it("keeps the rest as a note", () => {
    expect(matchCategory("food noodles with Dara", "expense", CATEGORIES)).toEqual({
      categoryId: "food",
      note: "noodles with Dara",
    });
  });

  it("uses keywords and keeps the word", () => {
    expect(matchCategory("fuel", "expense", CATEGORIES)).toEqual({ categoryId: "transport", note: "fuel" });
    expect(matchCategory("សាំង", "expense", CATEGORIES)).toEqual({ categoryId: "transport", note: "សាំង" });
  });

  it("saves unknown words as Other with the word as the note", () => {
    expect(matchCategory("logo", "income", CATEGORIES)).toEqual({ categoryId: "other_income", note: "logo" });
    expect(matchCategory("gym", "expense", CATEGORIES)).toEqual({ categoryId: "other_expense", note: "gym" });
    expect(matchCategory("", "expense", CATEGORIES)).toEqual({ categoryId: "other_expense", note: null });
  });

  it("never picks a category of the other type", () => {
    expect(matchCategory("food", "income", CATEGORIES)).toEqual({ categoryId: "other_income", note: "food" });
  });
});

// Reads a Telegram message like "food 12300", "អាហារ 12300៛", "fuel $5" or
// "+60$ logo" into a draft record. Pure functions, no database.

import { parseAmount, toLatinDigits, type Currency } from "@/lib/money";

export type ParsedMessage =
  | {
      kind: "record";
      type: "income" | "expense";
      amount: string;
      /** null: no sign and under 1,000, so the bot asks riel or dollars */
      currency: Currency | null;
      /** The rest of the message, without the amount */
      words: string;
    }
  | { kind: "invalid" }
  | { kind: "none" };

const USD_WORDS = ["$", "usd", "dollar", "dollars", "ដុល្លារ"];
const KHR_WORDS = ["៛", "khr", "riel", "riels", "r", "រៀល"];

const AMOUNT = /^(\+)?([$៛])?(\d[\d,]*(?:\.\d+)?)([$៛]|usd|khr|riels?|dollars?|r|រៀល|ដុល្លារ)?$/i;

function currencyOf(word: string | undefined): Currency | null {
  if (!word) return null;
  const w = word.toLowerCase();
  if (USD_WORDS.includes(w)) return "USD";
  if (KHR_WORDS.includes(w)) return "KHR";
  return null;
}

export function parseMessage(text: string): ParsedMessage {
  const tokens = toLatinDigits(text).trim().split(/\s+/).filter(Boolean);
  // "+ 60" is the same as "+60"
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i] === "+" && /^[$៛]?\d/.test(tokens[i + 1])) tokens.splice(i, 2, `+${tokens[i + 1]}`);
  }

  const index = tokens.findIndex((t) => AMOUNT.test(t));
  if (index === -1) return { kind: "none" };
  const m = AMOUNT.exec(tokens[index])!;
  const income = m[1] === "+";
  const number = m[3];

  // The currency can be on the number ("$5", "5$", "12300៛") or the next word ("5 usd")
  let currency = currencyOf(m[2]) ?? currencyOf(m[4]);
  const rest = [...tokens];
  if (!currency && currencyOf(tokens[index + 1])) {
    currency = currencyOf(tokens[index + 1]);
    rest.splice(index + 1, 1);
  }
  rest.splice(index, 1);
  const words = rest.join(" ").trim();
  const type = income ? "income" : "expense";

  if (!currency) {
    const plain = number.replace(/,/g, "");
    if (plain.includes(".")) {
      // Riel has no decimals, so 2.50 can only be dollars
      currency = "USD";
    } else if (Number(plain) >= 1000) {
      currency = "KHR";
    } else {
      const amount = parseAmount(plain, "USD") ? plain : null;
      if (!amount || !parseAmount(plain, "KHR")) return { kind: "invalid" };
      return { kind: "record", type, amount: plain, currency: null, words };
    }
  }

  const amount = parseAmount(number, currency);
  if (!amount) return { kind: "invalid" };
  return { kind: "record", type, amount, currency, words };
}

// Category matching. Extra words people type for each system category.
const KEYWORDS: Record<string, string[]> = {
  food: ["eat", "lunch", "dinner", "breakfast", "coffee", "rice", "drink", "ញ៉ាំ", "បាយ", "កាហ្វេ", "ម្ហូប"],
  transport: ["fuel", "gas", "petrol", "taxi", "tuktuk", "grab", "bus", "parking", "សាំង", "តុកតុក", "ឡាន", "ម៉ូតូ"],
  home: ["rent", "electricity", "water", "bill", "bills", "ភ្លើង", "ទឹក", "ជួលផ្ទះ"],
  shopping: ["shop", "clothes", "market", "ទិញ", "ផ្សារ", "ខោអាវ"],
  phone: ["topup", "internet", "card", "ទូរស័ព្ទ", "កាត", "អ៊ីនធឺណិត"],
  health: ["doctor", "medicine", "pharmacy", "hospital", "ពេទ្យ", "ថ្នាំ"],
  study: ["school", "book", "books", "class", "course", "រៀន", "សៀវភៅ", "សាលា"],
  salary: ["pay", "wage", "wages", "ខែ"],
  work: ["job", "freelance", "project", "ការងារ"],
  sales: ["sale", "sold", "sell", "លក់"],
  gift: ["gifts", "present", "អំណោយ"],
};

export type MatchCategory = {
  id: string;
  code: string | null;
  nameEn: string;
  nameKm: string;
  type: "income" | "expense";
};

/**
 * Picks the category for the words. An exact name or code needs no note;
 * a keyword ("fuel" for Transport) keeps the word as the note. Unknown
 * words go to Other, with the words as the note.
 */
export function matchCategory(
  words: string,
  type: "income" | "expense",
  categories: MatchCategory[],
): { categoryId: string; note: string | null } {
  const ofType = categories.filter((c) => c.type === type);
  const other = ofType.find((c) => c.code === (type === "income" ? "other_income" : "other_expense"));
  const key = (s: string) => s.trim().toLocaleLowerCase();
  const byName = (w: string) =>
    ofType.find((c) => [c.nameEn, c.nameKm, c.code ?? ""].some((n) => n && key(n) === key(w)));
  const byKeyword = (w: string) =>
    ofType.find((c) => c.code && KEYWORDS[c.code]?.includes(key(w)));

  const text = words.trim();
  if (!text) return { categoryId: other?.id ?? ofType[0].id, note: null };

  const exact = byName(text);
  if (exact) return { categoryId: exact.id, note: null };

  const [first, ...more] = text.split(/\s+/);
  const restText = more.join(" ") || null;
  const firstExact = byName(first);
  if (firstExact) return { categoryId: firstExact.id, note: restText };

  const keyword = byKeyword(text) ?? byKeyword(first);
  if (keyword) return { categoryId: keyword.id, note: text };

  return { categoryId: other?.id ?? ofType[0].id, note: text };
}

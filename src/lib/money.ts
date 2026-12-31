// All money parsing, rounding and formatting. Amounts are decimal strings;
// arithmetic uses BigInt so no floating point ever touches money.

export const CURRENCIES = ["USD", "KHR"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const DECIMALS: Record<Currency, number> = { USD: 2, KHR: 0 };
export const SYMBOL: Record<Currency, string> = { USD: "$", KHR: "៛" };

/** Largest amount numeric(14,2) can hold: 12 digits before the point. */
const MAX_INT_DIGITS = 12;
const MINUS = "−";

const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";

/** Turns Khmer digits into Latin digits. Other characters are kept. */
export function toLatinDigits(input: string): string {
  return input.replace(/[០-៩]/g, (d) => String(KHMER_DIGITS.indexOf(d)));
}

/**
 * Reads what the user typed ("12,300", "5.5", "៥០០") into a canonical
 * decimal string: "12300" for KHR, "5.50" for USD. Returns null when the
 * text is not a valid positive amount for that currency.
 */
export function parseAmount(raw: string, currency: Currency): string | null {
  const text = toLatinDigits(raw).trim().replace(/[,\s]/g, "").replace(/^[$៛]|[$៛]$/g, "");
  const places = DECIMALS[currency];
  const pattern = places === 0 ? /^(\d+)$/ : /^(\d+)(?:\.(\d{1,2}))?$/;
  const m = pattern.exec(text);
  if (!m) return null;
  const intPart = m[1].replace(/^0+(?=\d)/, "");
  if (intPart.length > MAX_INT_DIGITS) return null;
  const frac = (m[2] ?? "").padEnd(places, "0");
  const value = places === 0 ? intPart : `${intPart}.${frac}`;
  return toScaled(value, places) > 0n ? value : null;
}

/** Reads an exchange rate (riel per dollar), numeric(10,2), must be > 0. */
export function parseRate(raw: string): string | null {
  const text = toLatinDigits(raw).trim().replace(/[,\s]/g, "");
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  const value = `${m[1].replace(/^0+(?=\d)/, "")}.${(m[2] ?? "").padEnd(2, "0")}`;
  return toScaled(value, 2) > 0n ? value : null;
}

/**
 * Converts any decimal string (also SQL results with many decimals, or
 * negative ones) to a BigInt scaled by 10^places, rounding half away from zero.
 */
export function toScaled(value: string, places: number): bigint {
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(value.trim());
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) {
    throw new Error("Not a decimal");
  }
  const negative = m[1] === "-";
  const intPart = m[2] || "0";
  const frac = m[3] ?? "";
  const kept = frac.slice(0, places).padEnd(places, "0");
  let scaled = BigInt(intPart + kept);
  const next = frac.charAt(places);
  if (next !== "" && Number(next) >= 5) scaled += 1n;
  return negative ? -scaled : scaled;
}

/** Writes a scaled BigInt back to a plain decimal string. */
export function fromScaled(scaled: bigint, places: number): string {
  const negative = scaled < 0n;
  const digits = (negative ? -scaled : scaled).toString().padStart(places + 1, "0");
  const intPart = places === 0 ? digits : digits.slice(0, -places);
  const frac = places === 0 ? "" : `.${digits.slice(-places)}`;
  return `${negative && scaled !== 0n ? "-" : ""}${intPart}${frac}`;
}

/**
 * Rounds a value for display. USD goes to cents. KHR goes to whole riel,
 * or to the nearest 100 riel when it was converted from dollars.
 */
export function roundForDisplay(value: string, currency: Currency, converted = false): bigint {
  if (currency === "USD") return toScaled(value, 2);
  if (!converted) return toScaled(value, 0);
  // Round once, from the exact value, so 180,449.9 does not become 180,500
  const places = 20;
  const exact = toScaled(value, places);
  const step = 100n * 10n ** BigInt(places);
  const sign = exact < 0n ? -1n : 1n;
  const abs = exact * sign;
  return sign * ((abs + step / 2n) / step) * 100n;
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export type SignMode = "auto" | "plus" | "minus" | "none";

/**
 * Formats money as "$1,250.00" or "៛12,300". Digits are always Latin.
 * sign "plus" adds "+", "minus" adds "−" (for spending), "auto" shows "−"
 * only for negative values.
 */
export function formatMoney(
  value: string,
  currency: Currency,
  opts: { sign?: SignMode; converted?: boolean } = {},
): string {
  const { sign = "auto", converted = false } = opts;
  const scaled = roundForDisplay(value, currency, converted);
  const negative = scaled < 0n;
  const text = fromScaled(negative ? -scaled : scaled, DECIMALS[currency]);
  const [intPart, frac] = text.split(".");
  const body = `${SYMBOL[currency]}${groupThousands(intPart)}${frac ? `.${frac}` : ""}`;
  if (sign === "plus") return `+${body}`;
  if (sign === "minus") return scaled === 0n ? body : `${MINUS}${body}`;
  if (sign === "auto" && negative) return `${MINUS}${body}`;
  return body;
}

/**
 * Converts an amount with a record's rate. Used for display only (live
 * preview, one record's "≈" line). Reports convert and sum in SQL.
 * Returns an unrounded-enough decimal string (6 decimals).
 */
export function convert(amount: string, from: Currency, to: Currency, khrPerUsd: string): string {
  if (from === to) return amount;
  const places = 6;
  const a = toScaled(amount, places);
  const rate = toScaled(khrPerUsd, places);
  const unit = 10n ** BigInt(places);
  if (from === "USD") return fromScaled((a * rate) / unit, places);
  // KHR to USD: a / rate, rounded half up at the 6th decimal
  const numerator = a * unit * 2n;
  const q = (numerator / rate + 1n) / 2n;
  return fromScaled(q, places);
}

/** Formats a plain amount for the Add keypad, e.g. "12,300" or "5.5". */
export function formatTyped(raw: string): string {
  const [intPart, frac] = raw.split(".");
  return groupThousands(intPart || "0") + (frac !== undefined ? `.${frac}` : "");
}

export function otherCurrency(c: Currency): Currency {
  return c === "USD" ? "KHR" : "USD";
}

/**
 * Shows a report total (calculated in SQL in both currencies) in one
 * currency. Riel totals mix converted dollars, so they round to 100.
 */
export function formatTotal(
  totals: { usd: string; khr: string },
  currency: Currency,
  sign: SignMode = "auto",
): string {
  return formatMoney(currency === "USD" ? totals.usd : totals.khr, currency, { sign, converted: true });
}

/**
 * Whole-number percent change from `previous` to `current`, using display
 * values. Null when there is nothing to compare with.
 */
export function percentChange(current: string, previous: string, currency: Currency): number | null {
  const cur = roundForDisplay(current, currency, true);
  const prev = roundForDisplay(previous, currency, true);
  if (prev <= 0n) return null;
  const diff = cur - prev;
  const abs = diff < 0n ? -diff : diff;
  const pct = (abs * 200n + prev) / (prev * 2n);
  return Number(diff < 0n ? -pct : pct);
}

/** A stored amount ("12300.00") as the user would type it ("12300", "5.5"). */
export function toInputAmount(amount: string, currency: Currency): string {
  if (currency === "KHR") return amount.replace(/\.0+$/, "");
  return amount.includes(".") ? amount.replace(/0+$/, "").replace(/\.$/, "") : amount;
}

/** Whole percent of `part` in `whole` (rounded down), for budget and goal bars. */
export function percentOf(part: string, whole: string): number {
  const p = toScaled(part, 6);
  const w = toScaled(whole, 6);
  if (w <= 0n) return 0;
  return Number((p * 100n) / w);
}

/** a - b as a decimal string, exact (for "over by" and "still owed" lines). */
export function subtract(a: string, b: string): string {
  return fromScaled(toScaled(a, 6) - toScaled(b, 6), 6);
}

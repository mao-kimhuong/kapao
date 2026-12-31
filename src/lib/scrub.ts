/**
 * Removes anything personal from an error text before it is logged:
 * emails, numbers (amounts, ids, phone numbers), quoted values, values in
 * brackets (Postgres puts row data there), tokens, URLs' query strings and
 * Khmer text (notes). What is left says where and what kind of error it was.
 */
export function scrub(text: string, max = 300): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/g, "$1?[query]")
    .replace(/bot\d+:[\w-]+/g, "bot[token]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[token]")
    .replace(/"[^"]*"|'[^']*'|“[^”]*”/g, "[text]")
    .replace(/\([^()]*\)/g, "(…)")
    .replace(/[$៛]?\d[\d,.:/-]*/g, "[n]")
    .replace(/[ក-៿᧠-᧿]+/g, "[km]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** The first few stack frames, file and line only. */
export function scrubStack(stack: string | undefined): string[] {
  if (!stack) return [];
  return stack
    .split("\n")
    .slice(1, 6)
    .map((line) => line.trim().replace(/\(?(?:file:\/\/)?\/[^\s)]*\/(src|node_modules)\//, "$1/").replace(/[()]/g, ""))
    .map((line) => line.slice(0, 160));
}

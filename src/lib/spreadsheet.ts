/**
 * Guards spreadsheet apps against formula injection: text starting with
 * = + - @ tab or carriage return gets a leading apostrophe, so Excel,
 * Sheets and LibreOffice show it as text instead of running it.
 */
export function guardFormula(value: string | null | undefined): string {
  const text = value ?? "";
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

// Fill these in before launch. They appear on the privacy policy and terms.
export const LEGAL = {
  operator: "[OPERATOR NAME]",
  email: "[CONTACT EMAIL]",
  country: { en: "Cambodia", km: "កម្ពុជា" },
  updated: "2026-12-31",
  // Set to false only after a qualified person has reviewed both texts
  draft: true,
};

/** Puts the operator details into a legal text. */
export function fillLegal(text: string, locale: string): string {
  return text
    .replaceAll("{operator}", LEGAL.operator)
    .replaceAll("{email}", LEGAL.email)
    .replaceAll("{country}", locale === "km" ? LEGAL.country.km : LEGAL.country.en)
    .replaceAll("{updated}", LEGAL.updated);
}

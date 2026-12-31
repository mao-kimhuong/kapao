import type { Currency } from "@/lib/money";
import type { Locale } from "../services/settings";

/** What the model may answer for a record. Checked again by `validateDraft`. */
export type RawDraft = {
  found: boolean;
  type: "expense" | "income";
  amount: string;
  currency: Currency;
  category: string;
  note: string;
  date: string | null;
};

export type ExtractInput = {
  text?: string;
  image?: { mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; base64: string };
};

export type ExtractContext = {
  today: string;
  /** Short keys ("c1", "c2"...) so the model never has to copy a uuid */
  categories: { key: string; name: string; type: "expense" | "income" }[];
};

/** Numbers and words from SQL that the summary may use, already formatted. */
export type SummaryFacts = Record<string, string | string[]>;

export type Usage = { inputTokens: number; outputTokens: number };

/** The AI calls Kapao makes. Production uses Claude + OpenAI; tests pass a fake. */
export interface AiProvider {
  extractRecord(input: ExtractInput, context: ExtractContext): Promise<{ draft: RawDraft } & Usage>;
  transcribe(audio: { data: Uint8Array; filename: string; mediaType: string }): Promise<string>;
  writeSummary(facts: SummaryFacts, locale: Locale): Promise<{ text: string } & Usage>;
}

let current: AiProvider | undefined;

export async function aiProvider(): Promise<AiProvider> {
  if (!current) {
    const { createProvider } = await import("./anthropic");
    current = createProvider();
  }
  return current;
}

export function setAiProviderForTests(provider: AiProvider | undefined): void {
  current = provider;
}

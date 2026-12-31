import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { CURRENCIES, parseRate } from "@/lib/money";
import { isValidTimeZone } from "@/lib/dates";
import { db, schema } from "../db";
import { checkUserId, parse } from "./errors";

const { userSettings, wallets } = schema;

export const LOCALES = ["km", "en"] as const;
export const THEMES = ["system", "light", "dark"] as const;
export type Locale = (typeof LOCALES)[number];
export type Theme = (typeof THEMES)[number];

export type Settings = {
  mainCurrency: (typeof CURRENCIES)[number];
  khrPerUsd: string;
  locale: Locale;
  timezone: string;
  theme: Theme;
  aiConsent: boolean;
};

const DEFAULT_WALLET_NAME: Record<Locale, string> = { en: "Cash", km: "សាច់ប្រាក់" };

/**
 * First login: creates settings and a "Cash" wallet. Safe to call on every
 * request; it only writes when something is missing.
 */
export async function ensureUserSetup(userId: string, locale: Locale = "km"): Promise<Settings> {
  checkUserId(userId);
  const inserted = await db()
    .insert(userSettings)
    .values({ userId, locale })
    .onConflictDoNothing()
    .returning({ userId: userSettings.userId });

  if (inserted.length > 0 || !(await hasAnyWallet(userId))) {
    await db().execute(
      sql`insert into wallets (user_id, name, kind)
          select ${userId}::uuid, ${DEFAULT_WALLET_NAME[locale]}, 'cash'
          where not exists (select 1 from wallets where user_id = ${userId}::uuid)`,
    );
  }
  return getSettings(userId);
}

async function hasAnyWallet(userId: string): Promise<boolean> {
  const rows = await db().select({ id: wallets.id }).from(wallets).where(eq(wallets.userId, userId)).limit(1);
  return rows.length > 0;
}

export async function getSettings(userId: string): Promise<Settings> {
  checkUserId(userId);
  const [row] = await db().select().from(userSettings).where(eq(userSettings.userId, userId));
  if (!row) return ensureUserSetup(userId);
  return {
    mainCurrency: row.mainCurrency as Settings["mainCurrency"],
    khrPerUsd: row.khrPerUsd,
    locale: row.locale as Locale,
    timezone: row.timezone,
    theme: row.theme as Theme,
    aiConsent: row.aiConsentAt !== null,
  };
}

const updateSchema = z
  .object({
    mainCurrency: z.enum(CURRENCIES),
    khrPerUsd: z.string().transform((v, ctx) => {
      const rate = parseRate(v);
      if (!rate) ctx.addIssue({ code: "custom", message: "rate" });
      return rate ?? "";
    }),
    locale: z.enum(LOCALES),
    timezone: z.string().max(64).refine(isValidTimeZone),
    theme: z.enum(THEMES),
  })
  .partial();

/** Changes settings. Changing the rate never touches saved records. */
export async function updateSettings(userId: string, input: unknown): Promise<Settings> {
  checkUserId(userId);
  const values = parse(updateSchema, input);
  await getSettings(userId);
  if (Object.keys(values).length > 0) {
    await db()
      .update(userSettings)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(userSettings.userId, userId)));
  }
  return getSettings(userId);
}

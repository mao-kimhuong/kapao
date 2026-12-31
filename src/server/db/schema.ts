import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgSchema,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Neon Auth owns this table. It is declared (not exported) only so foreign
// keys can point at it; migrations never create or change it.
const neonAuth = pgSchema("neon_auth");
const authUser = neonAuth.table("user", { id: uuid("id").primaryKey() });

const userId = () =>
  uuid("user_id")
    .notNull()
    .references(() => authUser.id, { onDelete: "cascade" });

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
const rate = (name: string) => numeric(name, { precision: 10, scale: 2 });

export const userSettings = pgTable(
  "user_settings",
  {
    userId: userId().primaryKey(),
    mainCurrency: text("main_currency").notNull().default("USD"),
    khrPerUsd: rate("khr_per_usd").notNull().default("4100"),
    locale: text("locale").notNull().default("km"),
    timezone: text("timezone").notNull().default("Asia/Phnom_Penh"),
    theme: text("theme").notNull().default("system"),
    // When the user accepted that AI content goes to an AI provider (stage 4)
    aiConsentAt: timestamp("ai_consent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check("user_settings_currency", sql`${t.mainCurrency} in ('USD', 'KHR')`),
    check("user_settings_rate", sql`${t.khrPerUsd} > 0`),
    check("user_settings_locale", sql`${t.locale} in ('en', 'km')`),
    check("user_settings_theme", sql`${t.theme} in ('system', 'light', 'dark')`),
  ],
);

export const wallets = pgTable(
  "wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("cash"),
    openingUsd: money("opening_usd").notNull().default("0"),
    openingKhr: money("opening_khr").notNull().default("0"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("wallets_user_idx").on(t.userId),
    // Lets records point at (user_id, wallet_id), so a record can never use
    // another user's wallet, even if a service check were missed.
    unique("wallets_user_id_id").on(t.userId, t.id),
    check("wallets_kind", sql`${t.kind} in ('cash', 'bank', 'ewallet')`),
    check("wallets_opening", sql`${t.openingUsd} >= 0 and ${t.openingKhr} >= 0`),
    check("wallets_whole_khr", sql`${t.openingKhr} = trunc(${t.openingKhr})`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // null = system default, shared by everyone and read only
    userId: uuid("user_id").references(() => authUser.id, { onDelete: "cascade" }),
    code: text("code"),
    nameEn: text("name_en").notNull(),
    nameKm: text("name_km").notNull(),
    type: text("type").notNull(),
    icon: text("icon").notNull().default("circle"),
    sortOrder: integer("sort_order").notNull().default(100),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("categories_user_idx").on(t.userId),
    uniqueIndex("categories_system_code").on(t.code).where(sql`${t.userId} is null`),
    check("categories_type", sql`${t.type} in ('income', 'expense')`),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    type: text("type").notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    khrPerUsd: rate("khr_per_usd").notNull(),
    walletId: uuid("wallet_id").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    note: text("note"),
    date: date("date", { mode: "string" }).notNull(),
    source: text("source").notNull().default("web"),
    clientId: text("client_id"),
    // Who wrote the record, when it is not the owner (a member of a shared wallet)
    createdBy: uuid("created_by").references(() => authUser.id, { onDelete: "set null" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("transactions_user_date_idx").on(t.userId, t.date.desc(), t.createdAt.desc()),
    index("transactions_user_wallet_idx").on(t.userId, t.walletId),
    index("transactions_user_category_idx").on(t.userId, t.categoryId),
    unique("transactions_user_client").on(t.userId, t.clientId),
    foreignKey({
      name: "transactions_wallet_fk",
      columns: [t.userId, t.walletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    check("transactions_type", sql`${t.type} in ('income', 'expense')`),
    check("transactions_currency", sql`${t.currency} in ('USD', 'KHR')`),
    check("transactions_amount", sql`${t.amount} > 0`),
    check("transactions_rate", sql`${t.khrPerUsd} > 0`),
    check("transactions_whole_khr", sql`${t.currency} <> 'KHR' or ${t.amount} = trunc(${t.amount})`),
    check("transactions_source", sql`${t.source} in ('web', 'telegram', 'recurring', 'ai')`),
  ],
);

export const transfers = pgTable(
  "transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    fromWalletId: uuid("from_wallet_id").notNull(),
    fromCurrency: text("from_currency").notNull(),
    fromAmount: money("from_amount").notNull(),
    toWalletId: uuid("to_wallet_id").notNull(),
    toCurrency: text("to_currency").notNull(),
    toAmount: money("to_amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note"),
    clientId: text("client_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("transfers_user_date_idx").on(t.userId, t.date.desc()),
    unique("transfers_user_client").on(t.userId, t.clientId),
    foreignKey({
      name: "transfers_from_wallet_fk",
      columns: [t.userId, t.fromWalletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    foreignKey({
      name: "transfers_to_wallet_fk",
      columns: [t.userId, t.toWalletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    check("transfers_currency", sql`${t.fromCurrency} in ('USD', 'KHR') and ${t.toCurrency} in ('USD', 'KHR')`),
    check("transfers_amount", sql`${t.fromAmount} > 0 and ${t.toAmount} > 0`),
    check(
      "transfers_whole_khr",
      sql`(${t.fromCurrency} <> 'KHR' or ${t.fromAmount} = trunc(${t.fromAmount})) and (${t.toCurrency} <> 'KHR' or ${t.toAmount} = trunc(${t.toAmount}))`,
    ),
    check(
      "transfers_not_same",
      sql`${t.fromWalletId} <> ${t.toWalletId} or ${t.fromCurrency} <> ${t.toCurrency}`,
    ),
  ],
);

// Telegram (stage 2). One Telegram account per Kapao account.
export const telegramLinks = pgTable(
  "telegram_links",
  {
    userId: userId().primaryKey(),
    telegramUserId: bigint("telegram_user_id", { mode: "number" }).notNull().unique(),
    chatId: bigint("chat_id", { mode: "number" }).notNull(),
    summaryOn: boolean("summary_on").notNull().default(false),
    locale: text("locale").notNull().default("km"),
    lastSummaryDate: date("last_summary_date", { mode: "string" }),
    ...timestamps,
  },
  (t) => [check("telegram_links_locale", sql`${t.locale} in ('en', 'km')`)],
);

/** One-time codes for Settings > Connect Telegram. Only the hash is stored. */
export const telegramLinkCodes = pgTable(
  "telegram_link_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    codeHash: text("code_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("telegram_link_codes_user_idx").on(t.userId)],
);

/** Update ids already handled, so a repeated delivery saves once. No user_id: Telegram's own id. */
export const telegramUpdates = pgTable("telegram_updates", {
  updateId: bigint("update_id", { mode: "number" }).primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A record waiting for "riel or dollars?" (no sign and under 1,000). */
export const telegramDrafts = pgTable(
  "telegram_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    type: text("type").notNull(),
    amount: text("amount").notNull(),
    words: text("words").notNull().default(""),
    date: date("date", { mode: "string" }).notNull(),
    // Set for AI drafts (photo, voice, free text), which arrive complete
    currency: text("currency"),
    categoryId: uuid("category_id"),
    note: text("note"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("telegram_drafts_user_idx").on(t.userId),
    check("telegram_drafts_type", sql`${t.type} in ('income', 'expense')`),
  ],
);

// Stage 3: money tools

/** A spending limit for one category in one month (month = first day). */
export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    month: date("month", { mode: "string" }).notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    ...timestamps,
  },
  (t) => [
    unique("budgets_user_category_month").on(t.userId, t.categoryId, t.month),
    index("budgets_user_month_idx").on(t.userId, t.month),
    check("budgets_amount", sql`${t.amount} > 0`),
    check("budgets_currency", sql`${t.currency} in ('USD', 'KHR')`),
    check("budgets_whole_khr", sql`${t.currency} <> 'KHR' or ${t.amount} = trunc(${t.amount})`),
    check("budgets_first_day", sql`extract(day from ${t.month}) = 1`),
  ],
);

/** A record that repeats. next_index counts occurrences from start_date. */
export const recurringRules = pgTable(
  "recurring_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    type: text("type").notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    walletId: uuid("wallet_id").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    note: text("note"),
    frequency: text("frequency").notNull(),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    nextIndex: integer("next_index").notNull().default(0),
    nextDate: date("next_date", { mode: "string" }).notNull(),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("recurring_user_next_idx").on(t.userId, t.nextDate),
    foreignKey({
      name: "recurring_wallet_fk",
      columns: [t.userId, t.walletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    check("recurring_type", sql`${t.type} in ('income', 'expense')`),
    check("recurring_currency", sql`${t.currency} in ('USD', 'KHR')`),
    check("recurring_amount", sql`${t.amount} > 0`),
    check("recurring_whole_khr", sql`${t.currency} <> 'KHR' or ${t.amount} = trunc(${t.amount})`),
    check("recurring_frequency", sql`${t.frequency} in ('weekly', 'monthly', 'yearly')`),
    check("recurring_end", sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
  ],
);

/** A saving goal. Progress is the sum of its deposits minus withdrawals, in SQL. */
export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    name: text("name").notNull(),
    target: money("target").notNull(),
    currency: text("currency").notNull(),
    deadline: date("deadline", { mode: "string" }),
    ...timestamps,
  },
  (t) => [
    index("goals_user_idx").on(t.userId),
    unique("goals_user_id_id").on(t.userId, t.id),
    check("goals_target", sql`${t.target} > 0`),
    check("goals_currency", sql`${t.currency} in ('USD', 'KHR')`),
    check("goals_whole_khr", sql`${t.currency} <> 'KHR' or ${t.target} = trunc(${t.target})`),
  ],
);

export const goalDeposits = pgTable(
  "goal_deposits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    goalId: uuid("goal_id").notNull(),
    kind: text("kind").notNull().default("deposit"),
    amount: money("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("goal_deposits_user_goal_idx").on(t.userId, t.goalId),
    foreignKey({
      name: "goal_deposits_goal_fk",
      columns: [t.userId, t.goalId],
      foreignColumns: [goals.userId, goals.id],
    }).onDelete("cascade"),
    check("goal_deposits_kind", sql`${t.kind} in ('deposit', 'withdraw')`),
    check("goal_deposits_amount", sql`${t.amount} > 0`),
  ],
);

/**
 * Money lent or borrowed. It moves wallet balances but is never income or
 * spending. "owed_to_me": I lent it (money left my wallet).
 * "i_owe": I borrowed it (money came into my wallet).
 */
export const debts = pgTable(
  "debts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    direction: text("direction").notNull(),
    person: text("person").notNull(),
    amount: money("amount").notNull(),
    currency: text("currency").notNull(),
    walletId: uuid("wallet_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    dueDate: date("due_date", { mode: "string" }),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    index("debts_user_idx").on(t.userId),
    unique("debts_user_id_id").on(t.userId, t.id),
    foreignKey({
      name: "debts_wallet_fk",
      columns: [t.userId, t.walletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    check("debts_direction", sql`${t.direction} in ('i_owe', 'owed_to_me')`),
    check("debts_currency", sql`${t.currency} in ('USD', 'KHR')`),
    check("debts_amount", sql`${t.amount} > 0`),
    check("debts_whole_khr", sql`${t.currency} <> 'KHR' or ${t.amount} = trunc(${t.amount})`),
  ],
);

/** A part payment of a debt, in the debt's currency, through a wallet. */
export const debtPayments = pgTable(
  "debt_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    debtId: uuid("debt_id").notNull(),
    walletId: uuid("wallet_id").notNull(),
    amount: money("amount").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("debt_payments_user_debt_idx").on(t.userId, t.debtId),
    foreignKey({
      name: "debt_payments_debt_fk",
      columns: [t.userId, t.debtId],
      foreignColumns: [debts.userId, debts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "debt_payments_wallet_fk",
      columns: [t.userId, t.walletId],
      foreignColumns: [wallets.userId, wallets.id],
    }),
    check("debt_payments_amount", sql`${t.amount} > 0`),
  ],
);

// Stage 4: AI

/**
 * One row per AI use, for the monthly limit. Stores no content: no text,
 * photos, audio or answers. month = the first day of the user's local month.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: userId(),
    kind: text("kind").notNull(),
    month: date("month", { mode: "string" }).notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_usage_user_month_idx").on(t.userId, t.month),
    check("ai_usage_kind", sql`${t.kind} in ('text', 'receipt', 'voice', 'summary')`),
  ],
);

/**
 * The last AI month summary per user, month and language, with a hash of
 * the SQL facts it was written from. A new summary is only written (and
 * counted) when the facts change.
 */
export const aiSummaries = pgTable(
  "ai_summaries",
  {
    userId: userId(),
    month: text("month").notNull(),
    locale: text("locale").notNull(),
    factsHash: text("facts_hash").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.month, t.locale] })],
);

// Stage 5: shared wallets. A shared wallet stays in its owner's books.

export const WALLET_ROLES = ["editor", "viewer"] as const;

/** People the owner shared a wallet with. editor = "can add", viewer = "view only". */
export const walletMembers = pgTable(
  "wallet_members",
  {
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "cascade" }),
    userId: userId(),
    role: text("role").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.walletId, t.userId] }),
    index("wallet_members_user_idx").on(t.userId),
    check("wallet_members_role", sql`${t.role} in ('editor', 'viewer')`),
  ],
);

/** Invitation links. Only a hash of the token is stored. Single use, they expire, the owner can cancel. */
export const walletInvites = pgTable(
  "wallet_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    walletId: uuid("wallet_id")
      .notNull()
      .references(() => wallets.id, { onDelete: "cascade" }),
    // The owner who made it
    userId: userId(),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedBy: uuid("used_by").references(() => authUser.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("wallet_invites_wallet_idx").on(t.walletId),
    check("wallet_invites_role", sql`${t.role} in ('editor', 'viewer')`),
  ],
);

// Before launch: rate limits. Keys are hashed (no plain IPs or emails).
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] }), index("rate_limits_window_idx").on(t.windowStart)],
);

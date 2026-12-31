# Kapao plan

## Goal
Adding a record takes about 5 seconds. Reports always match the records.

## Data model
Users and sessions belong to Neon Auth (`neon_auth` schema). Check the real type of its user id before writing the first migration. Everything below has `user_id`, `created_at` and `updated_at` unless noted, and an index that starts with `user_id`.

| Table | Main columns |
|---|---|
| `user_settings` | main_currency (USD/KHR), khr_per_usd (default 4100), locale, timezone, theme |
| `wallets` | name, kind (cash/bank/ewallet), opening_usd, opening_khr, archived_at |
| `categories` | user_id null = system default, name_en, name_km, type, icon, archived_at |
| `transactions` | type (income/expense), amount numeric(14,2), currency, khr_per_usd numeric(10,2), wallet_id, category_id, note, date, source (web/telegram/recurring/ai), client_id |
| `transfers` | from_wallet_id, from_currency, from_amount, to_wallet_id, to_currency, to_amount, date, note |

- One wallet can hold both dollars and riel, as a real wallet does. Show both balances.
- Balance per currency = opening + income - expense + transfers in - transfers out (+ debt movements from stage 3).
- A transfer can also change dollars to riel inside one wallet. Transfers are never income or expense.
- Amounts are always positive; `type` gives the direction. Add CHECK constraints for amount > 0, rate > 0 and whole KHR.
- `client_id` is unique per user, so a double tap or retry cannot save twice.
- Archive a wallet or category that has records. Never delete it.

### Conversion
KHR to USD = amount / record rate. USD to KHR = amount x record rate. Sum unrounded values in SQL, then round for display (USD to cents, KHR to 100).

## Stage 1: Core
- Register, login, logout, password reset, email verification: email + password and Google
- Protected pages, and a check in every service, not only in `proxy.ts`
- First login creates settings and a "Cash" wallet
- Home, Add record, History (search, filter by date, type, category, wallet; edit; delete with undo; load more)
- Wallets and transfers
- Reports: Day, Month, Year, with previous and next period
- Settings: language, main currency, rate, theme, categories, time zone, CSV export, delete account
- Light and dark mode, installable PWA. Offline shows a clear page; do not cache private data.
- Empty, loading and error states

Done when:
- A new user can register, add records in both currencies and see correct totals in all three reports
- Tests prove user A cannot read, change or delete user B's data in any service
- Tests cover mixed-currency totals, a changed rate, the day boundary in Phnom Penh (17:00 UTC), leap years and empty months
- Every page works at 390px and 1280px, in Khmer and English
- Sample check, rate 4,100: expenses 12,300 KHR + 20,500 KHR + 8.00 USD and income 60.00 USD give spent $16.00, left $44.00, 180,400 KHR

## Stage 2: Telegram
- Webhook route in this app with grammY. Settings > Connect Telegram opens the bot with a one-time code: random, stored as a hash, expires in 10 minutes. A Kapao account is needed first.
- Tables: `telegram_links` (telegram_user_id unique, chat_id, summary_on), `telegram_link_codes`, `telegram_updates` (update_id, for ignoring repeats)
- Messages: `food 12300`, `អាហារ 12300៛`, `fuel $5`, `+60$ logo`. A plus means income. Accept Khmer digits as input.
- With no currency sign: 1,000 or more is riel; for less, ask with two buttons. Unknown word: save as Other with the word as the note.
- Reply shows what was saved, with Undo and Change category buttons
- /today /month /year /undo /language /help
- Daily summary, off by default. Vercel's free plan runs a scheduled job once a day, some time within the set hour: use 13:00 UTC, which is 20:00 in Phnom Penh.
- Private chats only

Done when: wrong secret header is refused, a repeated update saves once, an expired or used code fails, a disconnected user is refused, and every message form above has a parser test.

## Stage 3: Money tools
- Budgets by category and month, with alerts at 80% and 100%
- Recurring records: weekly, monthly, yearly. A month without that day uses its last day. Running the job twice creates nothing twice.
- Saving goals
- Debts: I owe / owed to me, part payments, due date. Lending and repayment move wallet balances but are not income or expense.
- Excel and PDF export. PDF must embed the Khmer font; check Khmer shaping by looking at the file. Protect Excel and CSV cells from formula injection.

## Stage 4: AI
- Receipt photo, voice note and free text become a draft record. The user confirms before saving.
- Monthly summary: numbers come from SQL, the model only writes the sentences. No investment advice.
- Monthly limit per user (`ai_usage`), a global off switch, and a clear notice that the content goes to an AI provider. Do not keep photos or audio after reading them.
- Ask the user which provider and budget before starting.

## Stage 5: Sharing
- Shared wallets: owner, can add, view only. Invitation links expire and can be cancelled.
- This changes the isolation rule. Design the permission check and its tests before any screen.

## Before public launch
Email verification on, rate limits on login and writes, security headers, privacy policy and terms (including that Telegram messages pass through Telegram), account deletion that removes everything, a tested backup restore, error tracking without personal data, own Google keys with the consent screen published. The legal pages are drafts until a qualified person reviews them.

## Cost
Vercel's free plan is for non-commercial use. Move to Pro before charging money or showing ads.

## Not included
Direct bank connections, investment advice.

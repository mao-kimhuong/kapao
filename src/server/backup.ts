// Logical backup: export every Kapao table, restore into a database built
// from the migrations, and compare. Used by scripts/backup-restore-test.mjs
// (against the real database) and by backup.test.ts (with every table filled).

/** Runs SQL and returns rows. Both Neon and PGlite fit this shape. */
export type Query = (text: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

/** Parents before children, so foreign keys hold while restoring. Short-lived tables are left out. */
export const BACKUP_TABLES = [
  "user_settings",
  "wallets",
  "categories",
  "transactions",
  "transfers",
  "budgets",
  "recurring_rules",
  "goals",
  "goal_deposits",
  "debts",
  "debt_payments",
  "telegram_links",
  "telegram_link_codes",
  "telegram_drafts",
  "wallet_members",
  "wallet_invites",
  "ai_usage",
  "ai_summaries",
] as const;

// System categories come from the migrations, not from the backup
const filter = (table: string) => (table === "categories" ? "where user_id is not null" : "");

export type Backup = {
  createdAt: string;
  users: Record<string, unknown>[];
  tables: Record<string, Record<string, unknown>[]>;
};

export async function exportBackup(query: Query): Promise<Backup> {
  const backup: Backup = { createdAt: new Date().toISOString(), users: [], tables: {} };
  backup.users = await query(`select id, name, email from neon_auth."user"`);
  for (const table of BACKUP_TABLES) {
    backup.tables[table] = (await query(`select row_to_json(t) as r from ${table} t ${filter(table)}`)).map(
      (x) => x.r as Record<string, unknown>,
    );
  }
  return backup;
}

/** Restores into an empty database that already has the migrations and a neon_auth.user table. */
export async function restoreBackup(query: Query, backup: Backup): Promise<void> {
  await query(
    `insert into neon_auth."user" (id, name, email) select id, name, email from json_populate_recordset(null::neon_auth."user", $1)`,
    [JSON.stringify(backup.users)],
  );
  for (const table of BACKUP_TABLES) {
    await query(`insert into ${table} select * from json_populate_recordset(null::${table}, $1)`, [
      JSON.stringify(backup.tables[table]),
    ]);
  }
}

export type TableCheck = { table: string; rows: number; restoredRows: number; ok: boolean };

/** Row count and an md5 of every row in a fixed order, compared table by table. */
export async function compareDatabases(a: Query, b: Query): Promise<TableCheck[]> {
  const results: TableCheck[] = [];
  for (const table of BACKUP_TABLES) {
    const sql = `select count(*)::int as n, md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as sum from ${table} t ${filter(table)}`;
    const [x] = await a(sql);
    const [y] = await b(sql);
    results.push({ table, rows: Number(x.n), restoredRows: Number(y.n), ok: x.n === y.n && x.sum === y.sum });
  }
  return results;
}

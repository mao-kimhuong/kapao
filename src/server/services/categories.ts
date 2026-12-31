import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, rows, schema } from "../db";
import { checkUserId, idSchema, parse, ServiceError } from "./errors";

const { categories } = schema;

export const RECORD_TYPES = ["expense", "income"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

/** Lucide icon names a category may use. */
export const CATEGORY_ICONS = [
  "utensils", "car", "house", "shopping-bag", "smartphone", "heart", "book-open", "ellipsis",
  "banknote", "briefcase", "store", "gift", "coffee", "shirt", "fuel", "plane",
  "baby", "dog", "gamepad", "music", "wifi", "zap", "droplet", "wrench",
  "graduation-cap", "hand-heart", "piggy-bank", "receipt", "circle",
] as const;

export type Category = {
  id: string;
  system: boolean;
  code: string | null;
  nameEn: string;
  nameKm: string;
  type: RecordType;
  icon: string;
  archived: boolean;
};

const columns = {
  id: categories.id,
  userId: categories.userId,
  code: categories.code,
  nameEn: categories.nameEn,
  nameKm: categories.nameKm,
  type: categories.type,
  icon: categories.icon,
  archivedAt: categories.archivedAt,
};

function toCategory(row: {
  id: string;
  userId: string | null;
  code: string | null;
  nameEn: string;
  nameKm: string;
  type: string;
  icon: string;
  archivedAt: Date | null;
}): Category {
  return {
    id: row.id,
    system: row.userId === null,
    code: row.code,
    nameEn: row.nameEn,
    nameKm: row.nameKm,
    type: row.type as RecordType,
    icon: row.icon,
    archived: row.archivedAt !== null,
  };
}

/** System categories plus the user's own. */
const visibleTo = (userId: string) => or(isNull(categories.userId), eq(categories.userId, userId));

export async function listCategories(
  userId: string,
  opts: { type?: RecordType; includeArchived?: boolean } = {},
): Promise<Category[]> {
  checkUserId(userId);
  const found = await db()
    .select(columns)
    .from(categories)
    .where(
      and(
        visibleTo(userId),
        opts.type ? eq(categories.type, opts.type) : undefined,
        opts.includeArchived ? undefined : isNull(categories.archivedAt),
      ),
    )
    .orderBy(asc(categories.type), asc(categories.sortOrder), asc(categories.createdAt), asc(categories.nameEn));
  return found.map(toCategory);
}

export async function getCategory(userId: string, categoryId: string): Promise<Category> {
  checkUserId(userId);
  if (!idSchema.safeParse(categoryId).success) throw new ServiceError("not_found");
  const [row] = await db()
    .select(columns)
    .from(categories)
    .where(and(visibleTo(userId), eq(categories.id, categoryId)));
  if (!row) throw new ServiceError("not_found");
  return toCategory(row);
}

/**
 * Throws unless the category is a system default or the user's own, has the
 * right type and (for new records) is not archived.
 */
export async function assertUsableCategory(
  userId: string,
  categoryId: string,
  type: RecordType,
  mustBeActive: boolean,
): Promise<void> {
  let category: Category;
  try {
    category = await getCategory(userId, categoryId);
  } catch {
    throw new ServiceError("category_not_found");
  }
  if (mustBeActive && category.archived) throw new ServiceError("category_not_found");
  if (category.type !== type) throw new ServiceError("category_type");
}

/** The "Other" category for a type, used when nothing else fits. */
export async function otherCategoryId(type: RecordType): Promise<string> {
  const code = type === "income" ? "other_income" : "other_expense";
  const [row] = await db()
    .select({ id: categories.id })
    .from(categories)
    .where(and(isNull(categories.userId), eq(categories.code, code)));
  return row.id;
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(40),
  type: z.enum(RECORD_TYPES),
  icon: z.enum(CATEGORY_ICONS).default("circle"),
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  icon: z.enum(CATEGORY_ICONS),
});

/** The user's own categories have one name, used in both languages. */
export async function createCategory(userId: string, input: unknown): Promise<Category> {
  checkUserId(userId);
  const values = parse(createSchema, input);
  const [row] = await db()
    .insert(categories)
    .values({ userId, nameEn: values.name, nameKm: values.name, type: values.type, icon: values.icon })
    .returning({ id: categories.id });
  return getCategory(userId, row.id);
}

/** Only the user's own categories can change. System ones are read only. */
async function getOwnCategory(userId: string, categoryId: string): Promise<Category> {
  const category = await getCategory(userId, categoryId);
  if (category.system) throw new ServiceError("not_found");
  return category;
}

export async function updateCategory(userId: string, categoryId: string, input: unknown): Promise<Category> {
  checkUserId(userId);
  const values = parse(updateSchema, input);
  await getOwnCategory(userId, categoryId);
  await db()
    .update(categories)
    .set({ nameEn: values.name, nameKm: values.name, icon: values.icon, updatedAt: new Date() })
    .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  return getCategory(userId, categoryId);
}

export async function setCategoryArchived(userId: string, categoryId: string, archived: boolean): Promise<Category> {
  checkUserId(userId);
  await getOwnCategory(userId, categoryId);
  await db()
    .update(categories)
    .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  return getCategory(userId, categoryId);
}

/** Deletes an unused category; one with records is archived instead. */
export async function removeCategory(userId: string, categoryId: string): Promise<"deleted" | "archived"> {
  checkUserId(userId);
  await getOwnCategory(userId, categoryId);
  const [used] = await rows<{ used: boolean }>(
    sql`select exists (select 1 from transactions where user_id = ${userId}::uuid and category_id = ${categoryId}::uuid)
         or exists (select 1 from recurring_rules where user_id = ${userId}::uuid and category_id = ${categoryId}::uuid) as used`,
  );
  if (used?.used) {
    await setCategoryArchived(userId, categoryId, true);
    return "archived";
  }
  await db().delete(categories).where(and(eq(categories.userId, userId), eq(categories.id, categoryId)));
  return "deleted";
}

import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { getContext } from "@/server/context";
import { listCategories } from "@/server/services/categories";
import { CategoryManager } from "./category-manager";

export async function generateMetadata() {
  const t = await getTranslations("categories");
  return { title: t("title") };
}

export default async function CategoriesPage() {
  const { userId } = await getContext();
  const t = await getTranslations();
  const categories = await listCategories(userId, { includeArchived: true });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("categories.title")} closeHref="/settings" closeLabel={t("common.close")} />
      <CategoryManager categories={categories} />
    </div>
  );
}

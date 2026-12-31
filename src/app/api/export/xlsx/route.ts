import { todayIn } from "@/lib/dates";
import { getSessionUser } from "@/server/auth";
import { buildXlsx } from "@/server/export/xlsx";
import { getSettings, type Locale } from "@/server/services/settings";

/** Records, monthly totals, wallets and debts of the signed-in user as .xlsx. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getSettings(user.id);
  const lang = new URL(request.url).searchParams.get("lang");
  const locale: Locale = lang === "en" || lang === "km" ? lang : settings.locale;
  const file = await buildXlsx(user.id, locale);
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="kapao-${todayIn(settings.timezone)}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}

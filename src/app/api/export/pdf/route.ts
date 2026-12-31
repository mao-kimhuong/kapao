import { isValidPeriod, todayIn } from "@/lib/dates";
import { getSessionUser } from "@/server/auth";
import { buildMonthPdf } from "@/server/export/pdf";
import { getSettings, type Locale } from "@/server/services/settings";

/** A month report PDF of the signed-in user, with the Khmer font embedded. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const settings = await getSettings(user.id);
  const params = new URL(request.url).searchParams;
  const lang = params.get("lang");
  const locale: Locale = lang === "en" || lang === "km" ? lang : settings.locale;
  const m = params.get("m") ?? "";
  const month = isValidPeriod("month", m) ? m : todayIn(settings.timezone).slice(0, 7);
  const file = await buildMonthPdf(user.id, month, locale);
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="kapao-${month}.pdf"`,
      "cache-control": "no-store",
    },
  });
}

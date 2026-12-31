import { todayIn } from "@/lib/dates";
import { getSessionUser } from "@/server/auth";
import { exportCsv } from "@/server/services/account";
import { getSettings } from "@/server/services/settings";

/** All the signed-in user's records as CSV. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const [csv, settings] = await Promise.all([exportCsv(user.id), getSettings(user.id)]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="kapao-${todayIn(settings.timezone)}.csv"`,
      "cache-control": "no-store",
    },
  });
}

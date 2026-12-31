import { cache } from "react";
import { getLocale } from "next-intl/server";
import { requireUser } from "./auth";
import { runRecurringForUser } from "./services/recurring";
import { ensureUserSetup, type Locale } from "./services/settings";
import { reportError } from "./report-error";

/**
 * The signed-in user and their settings for this request. Creates settings
 * and the Cash wallet on first login. Cached per request.
 */
export const getContext = cache(async () => {
  const user = await requireUser();
  const locale = (await getLocale()) as Locale;
  const settings = await ensureUserSetup(user.id, locale);
  // Catch up recurring records due today, in case the daily job has not run yet
  await runRecurringForUser(user.id).catch((error) =>
    reportError(error, { where: "recurring-catch-up" }),
  );
  return { user, userId: user.id, settings, locale };
});

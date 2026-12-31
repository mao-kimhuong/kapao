import { cache } from "react";
import { getLocale } from "next-intl/server";
import { requireUser } from "./auth";
import { ensureUserSetup, type Locale } from "./services/settings";

/**
 * The signed-in user and their settings for this request. Creates settings
 * and the Cash wallet on first login. Cached per request.
 */
export const getContext = cache(async () => {
  const user = await requireUser();
  const locale = (await getLocale()) as Locale;
  const settings = await ensureUserSetup(user.id, locale);
  return { user, userId: user.id, settings, locale };
});

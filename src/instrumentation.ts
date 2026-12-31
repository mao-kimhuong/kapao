import type { Instrumentation } from "next";
import { reportError } from "./server/report-error";

/** Every server error Next.js catches goes to the log, scrubbed. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  reportError(err, { where: `${context.routerKind}:${context.routeType}`, path: request.path, method: request.method });
};

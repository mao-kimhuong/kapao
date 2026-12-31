import { authConfigured, getAuth } from "@/server/auth";
import { authRateLimit } from "@/server/auth-limits";

type Context = { params: Promise<{ path: string[] }> };

function notConfigured() {
  return Response.json({ error: "auth_not_configured" }, { status: 503 });
}

function handle(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE") {
  return async (request: Request, context: Context) => {
    if (!authConfigured()) return notConfigured();
    const limited = await authRateLimit(request, (await context.params).path);
    return limited ?? getAuth().handler()[method](request, context);
  };
}

export const GET = handle("GET");
export const POST = handle("POST");
export const PUT = handle("PUT");
export const PATCH = handle("PATCH");
export const DELETE = handle("DELETE");

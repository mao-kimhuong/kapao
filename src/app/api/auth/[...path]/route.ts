import { authConfigured, getAuth } from "@/server/auth";

type Context = { params: Promise<{ path: string[] }> };

function notConfigured() {
  return Response.json({ error: "auth_not_configured" }, { status: 503 });
}

function handle(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE") {
  return (request: Request, context: Context) =>
    authConfigured() ? getAuth().handler()[method](request, context) : notConfigured();
}

export const GET = handle("GET");
export const POST = handle("POST");
export const PUT = handle("PUT");
export const PATCH = handle("PATCH");
export const DELETE = handle("DELETE");

import { merchantGateway } from "@/lib/merchant-server";

export async function GET(request: Request, context: RouteContext<"/api/merchant/[action]">) {
  const { action } = await context.params;
  return action === "session" || action === "catalog" ? merchantGateway.handle(request, action) : new Response(null, { status: 404 });
}
export async function POST(request: Request, context: RouteContext<"/api/merchant/[action]">) {
  const { action } = await context.params;
  return action === "login" || action === "logout" ? merchantGateway.handle(request, action) : new Response(null, { status: 405 });
}

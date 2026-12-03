import { NextRequest } from "next/server";
import { gatewayAuthorization, gatewayUrl } from "@/lib/gateway";

export const runtime = "nodejs";
export const maxDuration = 300;

// Only plain path segments reach the gateway, so this route cannot be pointed at anything else.
// A filename may carry a dot, but ".." never reaches the gateway.
const SAFE_SEGMENT = /^[A-Za-z0-9_.-]{1,64}$/;
const isSafe = (segment: string) => SAFE_SEGMENT.test(segment) && !segment.includes("..");

async function forward(request: NextRequest, path: string[]) {
  if (path.length === 0 || !path.every(isSafe)) {
    return Response.json({ detail: "Not found." }, { status: 404 });
  }
  const authorization = gatewayAuthorization(request);
  const hasBody = request.method !== "GET";
  try {
    const upstream = await fetch(`${gatewayUrl()}/v1/studio/${path.join("/")}`, {
      method: request.method,
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? await request.text() : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(290000),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json(
      { detail: "The website studio is temporarily unavailable. Please try again shortly." },
      { status: 503 },
    );
  }
}

type Params = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path);
}

export async function POST(request: NextRequest, { params }: Params) {
  return forward(request, (await params).path);
}

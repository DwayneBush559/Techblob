import { NextResponse } from "next/server";
import { buildAdsTxtContent } from "@/lib/ad-network";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const body = buildAdsTxtContent();
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}

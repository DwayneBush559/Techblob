import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Explicitly permits Google AdSense / Google Ad Manager verification crawlers
// while keeping admin and API routes out of search indexes.
const ROBOTS_TXT = [
  "User-agent: Mediapartners-Google",
  "Allow: /",
  "",
  "User-agent: AdsBot-Google",
  "Allow: /",
  "",
  "User-agent: *",
  "Allow: /",
  "Disallow: /admin/",
  "Disallow: /api/",
  "",
].join("\n");

export async function GET() {
  return new NextResponse(ROBOTS_TXT, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}

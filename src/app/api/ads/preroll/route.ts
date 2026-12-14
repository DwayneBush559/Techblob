import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolvePrerollAd } from "@/lib/ads";

export const runtime = "nodejs";

const querySchema = z.object({ videoId: z.string().cuid() });

/**
 * GET /api/ads/preroll?videoId=... — server-side VAST 4.0 / VMAP ad decision.
 * Returns only sanitized media/click/tracking URLs; raw VAST XML is never
 * reflected to the client, and timeouts or empty fills cleanly return { ad: null }.
 */
export async function GET(req: NextRequest) {
  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: "videoId required" }, { status: 400 });
  }

  try {
    const ad = await resolvePrerollAd(parsed.data.videoId);
    const dynamicProgrammatic = ad?.source === "vast" || Boolean(process.env.VAST_TAG_URL?.trim());
    return NextResponse.json(
      { ad },
      { headers: { "Cache-Control": dynamicProgrammatic ? "no-store" : "public, s-maxage=300" } },
    );
  } catch (err) {
    console.error("[api/ads/preroll] failed", err);
    // No ad is never a fatal condition for playback (PRD-023 Gate 3).
    return NextResponse.json({ ad: null }, { headers: { "Cache-Control": "no-store" } });
  }
}

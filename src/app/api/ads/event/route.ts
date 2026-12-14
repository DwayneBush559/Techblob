import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { viewerHashFromRequest } from "@/lib/auth";
import { redis } from "@/lib/redis";

export const runtime = "nodejs";

const RATE_LIMIT_MAX = 120; // ad beacons/min per viewer hash
const RATE_LIMIT_WINDOW_SEC = 60;

async function isRateLimited(viewerHash: string): Promise<boolean> {
  const key = `ratelimit:ad:${viewerHash}`;
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, RATE_LIMIT_WINDOW_SEC);
  return count > RATE_LIMIT_MAX;
}

const bodySchema = z.object({
  event: z.enum([
    "impression",
    "quartile_25",
    "quartile_50",
    "quartile_75",
    "complete",
    "skip",
    "click",
    "house_fallback",
    "error",
  ]),
  slot: z.enum([
    "preroll",
    "leaderboard",
    "mobileBanner",
    "mediumRectangle",
    "halfPage",
    "inFeed",
  ]).default("preroll"),
});

/**
 * POST /api/ads/event — lockless O(1) Redis ad-revenue telemetry beacon.
 * Aggregates daily counts per slot/event without touching Postgres or storing PII.
 * Always returns 202 Accepted cleanly even if Redis is unavailable.
 */
export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 1024) {
      return NextResponse.json({ error: "Payload too large" }, { status: 413 });
    }
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid ad event" }, { status: 400 });
  }

  const day = new Date().toISOString().slice(0, 10);
  const key = `ads:stats:${day}`;
  const field = `${parsed.data.slot}:${parsed.data.event}`;
  const viewerHash = viewerHashFromRequest();

  try {
    if (await isRateLimited(viewerHash)) {
      return NextResponse.json({ accepted: false }, { status: 202 });
    }
    await redis.multi().hincrby(key, field, 1).expire(key, 35 * 86_400).exec();
  } catch {
    // Graceful degradation: telemetry failure never blocks playback.
  }

  return NextResponse.json({ accepted: true }, { status: 202 });
}

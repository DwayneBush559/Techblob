import { notFound } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getAdRevenueStackStatus } from "@/lib/ad-network";
import { redis } from "@/lib/redis";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ad revenue console" };

async function readDailyAdStats(day: string): Promise<Record<string, number>> {
  try {
    const raw = await redis.hgetall(`ads:stats:${day}`);
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw ?? {})) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    }
    return out;
  } catch {
    return {};
  }
}

export default async function AdminRevenuePage() {
  const user = await getCurrentUser().catch(() => null);
  if (!user || (user.role !== "ADMIN" && user.role !== "MODERATOR")) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const [todayStats, yesterdayStats] = await Promise.all([
    readDailyAdStats(today),
    readDailyAdStats(yesterday),
  ]);
  const status = getAdRevenueStackStatus();

  const prerollImpressions = todayStats["preroll:impression"] ?? 0;
  const prerollCompletes = todayStats["preroll:complete"] ?? 0;
  const prerollSkips = todayStats["preroll:skip"] ?? 0;
  const prerollClicks = todayStats["preroll:click"] ?? 0;
  const completionPct =
    prerollImpressions > 0 ? Math.round((prerollCompletes / prerollImpressions) * 100) : 0;

  return (
    <main className="mx-auto max-w-5xl px-3 py-8 sm:px-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold text-white">Ad Revenue &amp; Fill Console</h1>
          <p className="mt-1 text-sm text-neutral-400">
            Staff-only view of programmatic ad readiness, /ads.txt authorization, and lockless Redis
            ad telemetry ({today} UTC).
          </p>
        </div>
        <div className="flex gap-3 text-xs">
          <Link href="/admin/reports" className="text-neutral-300 underline hover:text-white">
            Report queue
          </Link>
          <Link href="/advertise" className="text-neutral-300 underline hover:text-white">
            Public /advertise page
          </Link>
        </div>
      </div>

      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-surface-border bg-surface-raised p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-400">Pre-Roll Impressions</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{prerollImpressions}</p>
        </div>
        <div className="rounded-lg border border-surface-border bg-surface-raised p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-400">Completions</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {prerollCompletes} <span className="text-xs font-normal text-neutral-400">({completionPct}%)</span>
          </p>
        </div>
        <div className="rounded-lg border border-surface-border bg-surface-raised p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-400">Skips / Clicks</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">
            {prerollSkips} / {prerollClicks}
          </p>
        </div>
        <div className="rounded-lg border border-surface-border bg-surface-raised p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-400">/ads.txt Records</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{status.adsTxtRecordsCount}</p>
        </div>
      </section>

      <section className="mt-6 rounded-lg border border-surface-border bg-surface-raised p-5">
        <h2 className="text-xs font-medium uppercase tracking-widest text-neutral-300">
          Monetization Activation Checklist
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-neutral-300">
          <li>
            <strong>Display Ads (AdSense/GAM):</strong>{" "}
            {status.adsenseConfigured
              ? `Configured (${status.configuredDisplaySlots.length}/5 slots active)`
              : "Set NEXT_PUBLIC_ADSENSE_CLIENT + NEXT_PUBLIC_AD_SLOT_* env vars"}
          </li>
          <li>
            <strong>Video Pre-Roll (VAST 4.0 / VMAP):</strong>{" "}
            {status.vastPrerollConfigured ? "VAST_TAG_URL configured" : "Set VAST_TAG_URL env var"}
          </li>
          <li>
            <strong>Direct-Sold Pre-Roll IOs:</strong>{" "}
            {status.directCampaignsConfigured
              ? "PREROLL_CAMPAIGNS_JSON active"
              : "Optional — set PREROLL_CAMPAIGNS_JSON for direct sponsor MP4 spots"}
          </li>
          <li>
            <strong>Authorized Sellers (/ads.txt):</strong>{" "}
            {status.adsTxtRecordsCount > 0
              ? `${status.adsTxtRecordsCount} active record(s)`
              : "Auto-populates once NEXT_PUBLIC_ADSENSE_CLIENT or ADS_TXT_LINES is set"}
          </li>
          <li>
            <strong>Yesterday ({yesterday}) Total Events:</strong>{" "}
            {Object.values(yesterdayStats).reduce((a, b) => a + b, 0)}
          </li>
        </ul>
      </section>
    </main>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { getFeedPage, EMPTY_FEED } from "@/lib/feed";
import { planPremiereSlots } from "@/lib/techblob";
import { resolveDisplaySlotConfig } from "@/lib/ad-network";
import InfiniteFeed from "@/components/InfiniteFeed";
import AdBanner from "@/components/AdBanner";

export const metadata: Metadata = {
  title: "TechBlob Premieres",
  description: "Pinned tool launches and weekly Sponsored premiere schedule on TechBlob (Kavaro LLC).",
};

export const revalidate = 60;

/** Returns the next Monday at 18:00 UTC so the weekly premiere calendar stays fresh. */
function nextMondayIso(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 18, 0, 0, 0));
  const day = d.getUTCDay();
  const daysUntilMonday = (8 - day) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + daysUntilMonday);
  return d.toISOString();
}

export default async function PremieresPage() {
  const firstPage = await getFeedPage({ category: "tool-premieres" }).catch(() => EMPTY_FEED);
  const upcomingSlots = planPremiereSlots(nextMondayIso(), 8);

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4">
      <AdBanner slot="leaderboard" className="mb-4 hidden md:flex" />
      <AdBanner slot="mobileBanner" className="mb-4 md:hidden" />

      <section className="mb-6 rounded-xl border border-surface-border bg-surface-raised p-5 sm:p-6">
        <p className="text-[11px] font-medium uppercase tracking-widest text-brand">
          Tool Launches &amp; Sponsored Premieres
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold text-white">TechBlob Premieres</h1>
        <p className="mt-2 max-w-2xl text-sm font-normal text-neutral-300">
          Every weekly premiere slot pins a developer tool, AI release, or hardware drop to the top of
          TechBlob with a clear FTC-compliant &ldquo;Sponsored premiere&rdquo; label. Direct insertion
          orders are coordinated with Kavaro LLC.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a
            href="mailto:info@kavarollc.com?subject=TechBlob%20Premiere%20Inquiry"
            className="inline-flex items-center rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition hover:bg-brand-dark"
          >
            Request a Premiere Slot (info@kavarollc.com)
          </a>
          <Link
            href="/upload"
            className="inline-flex items-center rounded-md border border-surface-border px-3.5 py-2 text-xs font-medium text-neutral-300 transition hover:border-neutral-500 hover:text-white"
          >
            Submit an organic tool video →
          </Link>
        </div>
      </section>

      <section className="mb-8">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-base font-medium uppercase tracking-wider text-neutral-200">
            Upcoming Weekly Schedule (8 Weeks)
          </h2>
          <span className="text-xs font-normal text-neutral-400">
            All sponsored placements carry clear disclosure
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {upcomingSlots.map((slot) => {
            const labelDate = new Date(slot.startsAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC",
            });
            return (
              <article
                key={slot.startsAt}
                className="flex flex-col justify-between rounded-lg border border-surface-border bg-surface-raised p-4"
              >
                <div>
                  <span className="inline-block rounded bg-black/70 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-neutral-300">
                    {slot.label}
                  </span>
                  <p className="mt-2 text-sm font-medium text-white">{labelDate}</p>
                  <p className="mt-0.5 text-xs font-normal text-neutral-400">18:00 UTC · 24h top pin</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-surface-border/70 pt-3 text-xs">
                  <span className={slot.booked ? "text-neutral-500" : "text-emerald-400"}>
                    {slot.booked ? "Reserved" : "Open for IO"}
                  </span>
                  <span className="text-neutral-400">Direct quote</span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-base font-medium uppercase tracking-wider text-neutral-200">
          Latest Tool Premieres
        </h2>
        {firstPage.items.length === 0 ? (
          <p className="rounded-lg bg-surface-raised px-4 py-8 text-center text-sm text-neutral-400">
            No tool premiere clips yet — submit a link or run the automated channel ingest.
          </p>
        ) : (
          <InfiniteFeed
            initialItems={firstPage.items}
            initialCursor={firstPage.nextCursor}
            category="tool-premieres"
            inFeedAdSlot={resolveDisplaySlotConfig("inFeed")}
          />
        )}
      </section>
    </main>
  );
}

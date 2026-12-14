import Link from "next/link";
import type { Metadata } from "next";
import { getAdRevenueStackStatus } from "@/lib/ad-network";

export const metadata: Metadata = {
  title: "Advertise on TechBlob",
  description:
    "Reach developers, AI engineers, robotics builders, and startup founders via VAST 4.0 pre-roll video, IAB display units, and pinned TechBlob Premieres.",
};

export const revalidate = 60;

const FORMATS = [
  {
    name: "Programmatic & Direct Pre-Roll (VAST 4.0 / VMAP)",
    spec: "5s skippable or 15s unskippable MP4/WebM · Full IAB quartile beacons (25/50/75/100%)",
    detail:
      "Served before native uploads and Premiere clips via allowlisted VAST 4.0/VMAP tags (Google Ad Manager, SpringServe, SpotX/Magnite) or direct-sold insertion orders.",
  },
  {
    name: "TechBlob Premieres (24-Hour Pinned Slot 0)",
    spec: "Guaranteed homepage spotlight + /premieres calendar + FTC 'Sponsored premiere' badge",
    detail:
      "Pin a product launch, AI model release, developer CLI, or hardware demo directly at the top of TechBlob's daily drop stream.",
  },
  {
    name: "IAB Display & In-Feed Native Units",
    spec: "728×90 Leaderboard · 300×250 Medium Rectangle · 300×600 Half-Page · 320×100 Mobile · In-Feed",
    detail:
      "Standard IAB slots supporting Google AdSense / Google Ad Manager with automatic Kavaro house-ad fallback on unfilled impressions.",
  },
];

export default function AdvertisePage() {
  const status = getAdRevenueStackStatus();

  return (
    <main className="mx-auto max-w-5xl px-3 py-6 sm:px-4">
      <section className="rounded-xl border border-surface-border bg-surface-raised p-6 sm:p-8">
        <p className="text-[11px] font-medium uppercase tracking-widest text-brand">
          Kavaro LLC · Media &amp; Sponsorships
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
          Advertise to AI Builders, Developers &amp; Tech Founders
        </h1>
        <p className="mt-3 max-w-2xl text-sm font-normal leading-relaxed text-neutral-300">
          TechBlob aggregates breaking daily drops across AI, robotics, startups, hardware, space,
          coding, and consumer tech. Partner with Kavaro LLC for programmatic VAST 4.0 video,
          standard IAB display, or pinned TechBlob Premieres.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a
            href="mailto:info@kavarollc.com?subject=TechBlob%20Advertising%20%26%20Premiere%20IO"
            className="inline-flex items-center rounded-md bg-brand px-4 py-2.5 text-xs font-medium text-white transition hover:bg-brand-dark"
          >
            Book a Campaign (info@kavarollc.com)
          </a>
          <Link
            href="/premieres"
            className="inline-flex items-center rounded-md border border-surface-border px-4 py-2.5 text-xs font-medium text-neutral-200 transition hover:border-neutral-500 hover:text-white"
          >
            View Premiere Schedule →
          </Link>
          <a
            href="/ads.txt"
            className="inline-flex items-center rounded-md border border-surface-border px-3.5 py-2.5 text-xs font-normal text-neutral-400 transition hover:border-neutral-500 hover:text-white"
          >
            Inspect /ads.txt
          </a>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-neutral-300">
          Supported Ad Formats &amp; Technical Standards
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {FORMATS.map((f) => (
            <article
              key={f.name}
              className="flex flex-col justify-between rounded-lg border border-surface-border bg-surface-raised p-5"
            >
              <div>
                <h3 className="text-sm font-medium text-white">{f.name}</h3>
                <p className="mt-1.5 text-[11px] font-normal text-brand">{f.spec}</p>
                <p className="mt-3 text-xs font-normal leading-relaxed text-neutral-400">
                  {f.detail}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 rounded-lg border border-surface-border bg-surface-raised p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-surface-border pb-3">
          <h2 className="text-xs font-medium uppercase tracking-widest text-neutral-200">
            Compliance &amp; Technical Standards
          </h2>
          <span className="text-xs font-normal text-neutral-400">
            DMCA Designated Agent: DMCA-1087058 · Kavaro LLC
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border border-surface-border/70 bg-surface p-3">
            <dt className="text-neutral-400">Video Ad Protocol</dt>
            <dd className="mt-1 font-medium text-white">
              IAB VAST 4.0 / VMAP 1.0 (GET quartiles)
            </dd>
          </div>
          <div className="rounded border border-surface-border/70 bg-surface p-3">
            <dt className="text-neutral-400">Display Standards</dt>
            <dd className="mt-1 font-medium text-white">
              {status.adsenseConfigured
                ? `IAB Programmatic (${status.configuredDisplaySlots.length} active slots)`
                : "IAB Standard Sizes (5 responsive slots)"}
            </dd>
          </div>
          <div className="rounded border border-surface-border/70 bg-surface p-3">
            <dt className="text-neutral-400">Direct Sponsorships</dt>
            <dd className="mt-1 font-medium text-white">
              Direct Pre-Roll IOs &amp; Weekly Premieres
            </dd>
          </div>
          <div className="rounded border border-surface-border/70 bg-surface p-3">
            <dt className="text-neutral-400">Seller Verification</dt>
            <dd className="mt-1 font-medium text-white">
              {status.adsTxtRecordsCount > 0
                ? `${status.adsTxtRecordsCount} verified /ads.txt record(s)`
                : "Public /ads.txt & FTC disclosures"}
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

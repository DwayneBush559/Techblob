import Link from "next/link";
import Image from "next/image";
import { getFeedPage, EMPTY_FEED } from "@/lib/feed";
import { getTrendingFeed } from "@/lib/trending";
import { TECH_CATEGORIES } from "@/lib/techblob";
import { resolveDisplaySlotConfig } from "@/lib/ad-network";
import { platformBadgeLabel } from "@/lib/multiplatform-sources";
import { CHANNELS } from "@/lib/youtube";
import InfiniteFeed from "@/components/InfiniteFeed";
import TrendingSidebar from "@/components/TrendingSidebar";
import AdBanner from "@/components/AdBanner";

export const revalidate = 30; // ISR: the shell regenerates at most every 30s

const CULTURE_AVENUES = [
  "Culture & Artists",
  "AI Labs",
  "Robotics",
  "Startups",
  "Hardware & Space",
  "Coding & Security",
  "Gaming & Film VFX",
];

const SOURCE_PLATFORMS = [
  "Direct MP4",
  "Vimeo",
  "Dailymotion",
  "PeerTube",
  "YouTube",
  "Hacker News",
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: { category?: string };
}) {
  const category = searchParams.category;

  // First feed page, pinned premiere candidate, and trending load in parallel.
  // Neither may take down the page: on failure render the clean shell.
  const [firstPage, trending] = await Promise.all([
    getFeedPage({ category }).catch((err) => {
      console.error("[home] feed query failed", err);
      return EMPTY_FEED;
    }),
    getTrendingFeed().catch(() => []),
  ]);

  const referenceNowIso = new Date().toISOString();
  const activeCategoryObj = category
    ? TECH_CATEGORIES.find((c) => c.slug === category) ?? null
    : null;

  // Pin slot 0 on the main stream: prefer the newest Tool Premieres clip, else newest drop.
  const featured =
    !category && firstPage.items.length > 0
      ? (firstPage.items.find((v) => v.categoryName === "Tool Premieres") ?? firstPage.items[0]!)
      : null;

  const featuredPlatform = featured ? platformBadgeLabel(featured.sourceType) : "Direct";

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4">
      {/* Top leaderboard — desktop; compact banner on mobile */}
      <AdBanner slot="leaderboard" className="mb-4 hidden md:flex" />
      <AdBanner slot="mobileBanner" className="mb-4 md:hidden" />

      {/* Liquid Glass category & premiere rail (Mobbin HBO Max / Stitch craft) */}
      <nav
        aria-label="Content pillars"
        className="mb-5 flex items-center gap-2 overflow-x-auto pb-1"
      >
        <Link
          href="/"
          className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition ${
            !category
              ? "bg-white text-black shadow-sm"
              : "border border-white/10 bg-white/[0.04] text-neutral-300 backdrop-blur-md hover:border-white/25 hover:text-white"
          }`}
        >
          All Drops
        </Link>
        {TECH_CATEGORIES.map((pill) => {
          const active = category === pill.slug;
          return (
            <Link
              key={pill.slug}
              href={`/category/${pill.slug}`}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-brand text-white shadow-sm shadow-brand/30"
                  : "border border-white/10 bg-white/[0.04] text-neutral-300 backdrop-blur-md hover:border-white/25 hover:text-white"
              }`}
            >
              {pill.name}
            </Link>
          );
        })}
        <Link
          href="/channels"
          className="ml-auto shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-normal text-neutral-200 backdrop-blur-md transition hover:border-white/25 hover:text-white"
        >
          Culture &amp; {CHANNELS.length} Channels
        </Link>
        <Link
          href="/premieres"
          className="shrink-0 rounded-full border border-brand/50 bg-brand/15 px-3.5 py-1.5 text-xs font-medium text-neutral-100 backdrop-blur-md transition hover:bg-brand/25"
        >
          Premieres →
        </Link>
      </nav>

      {/* Full-bleed Netflix / Stitch Liquid Glass Cinema Hero Billboard */}
      {featured && (
        <section
          aria-label="Featured drop"
          className="relative mb-6 overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl shadow-black/70"
        >
          <div className="relative aspect-[16/10] w-full sm:aspect-auto sm:h-[340px] lg:h-[365px]">
            {featured.thumbnailUrl ? (
              <Image
                src={featured.thumbnailUrl}
                alt=""
                fill
                priority
                unoptimized={featured.thumbnailUrl.startsWith("/api/")}
                sizes="(max-width: 1280px) 100vw, 1280px"
                className="object-cover"
              />
            ) : (
              <div className="h-full w-full bg-surface-raised" />
            )}

            {/* Layered editorial gradient scrim + subtle brand ambient glow */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/65 to-black/15" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
            <div
              className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
              style={{ background: "radial-gradient(circle, #e50914 0%, transparent 70%)" }}
            />

            {/* Top floating glass status pills */}
            <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2 sm:left-6 sm:top-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/60 bg-black/75 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-white backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                {featured.categoryName === "Tool Premieres" ? "Featured Premiere" : "Top Drop"}
              </span>
              <span className="rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-normal text-neutral-200 backdrop-blur-md">
                {featuredPlatform}
              </span>
            </div>

            {/* Bottom-left editorial copy & Netflix-grade CTA cluster */}
            <div className="absolute inset-x-0 bottom-0 flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-end sm:p-7">
              <div className="max-w-2xl">
                <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-300">
                  {featured.categoryName ?? "Latest Drop"} · {featured.uploaderName}
                </p>
                <h1 className="mt-1.5 line-clamp-2 text-2xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
                  {featured.title}
                </h1>
                <p className="mt-2 text-xs font-normal text-neutral-300 sm:text-sm">
                  {Number(featured.viewCount).toLocaleString()} views · Daily tech, AI, artists &amp; culture across {SOURCE_PLATFORMS.length} live video sources
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/watch/${featured.slug}`}
                    prefetch={false}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-medium text-black shadow-lg transition hover:bg-neutral-200 sm:text-sm"
                  >
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                    Play Now
                  </Link>
                  <Link
                    href="/premieres"
                    className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-medium text-white backdrop-blur-md transition hover:bg-white/20 sm:text-sm"
                  >
                    Book a Premiere
                  </Link>
                  <Link
                    href="/about"
                    className="inline-flex items-center rounded-full border border-white/10 bg-black/45 px-3.5 py-2 text-xs font-normal text-neutral-200 backdrop-blur-md transition hover:border-white/25 hover:text-white"
                  >
                    What is TechBlob?
                  </Link>
                </div>
              </div>

              {/* Bottom-right glass metadata pills (Netflix corner motif) */}
              <div className="hidden shrink-0 flex-col items-end gap-2 md:flex">
                <span className="rounded-full border border-white/15 bg-black/60 px-3 py-1 text-[11px] font-normal text-neutral-200 backdrop-blur-md">
                  Multi-Platform Stream · {SOURCE_PLATFORMS.length} Sources
                </span>
                <span className="rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[11px] font-normal text-neutral-400 backdrop-blur-md">
                  Zero-Freeze VAST 4.0 Playback
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Culture x Tech Multi-Platform Discovery Strip */}
      <section
        aria-label="Coverage lanes and platforms"
        className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-2.5 text-[11px]"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-medium uppercase tracking-wider text-neutral-400">
            Covering:
          </span>
          {CULTURE_AVENUES.map((lane) => (
            <Link
              key={lane}
              href="/channels"
              className="rounded-full border border-white/[0.08] bg-surface-raised px-2.5 py-0.5 font-normal text-neutral-300 transition hover:border-white/25 hover:text-white"
            >
              {lane}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-neutral-400">
          <span className="font-normal">Sources:</span>
          <span className="font-normal text-neutral-300">{SOURCE_PLATFORMS.join(" · ")}</span>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-base font-medium uppercase tracking-wider text-neutral-200">
              {activeCategoryObj ? `${activeCategoryObj.name} Videos` : category ? `${category} Videos` : "Latest Videos"}
            </h2>
            <Link href="/channels" className="text-xs font-normal text-neutral-400 hover:text-white">
              {CHANNELS.length} culture &amp; tech channels + 5 platforms →
            </Link>
          </div>
          <InfiniteFeed
            initialItems={firstPage.items}
            initialCursor={firstPage.nextCursor}
            category={category}
            excludeId={featured?.id}
            groupByDate={!category}
            referenceNowIso={referenceNowIso}
            inFeedAdSlot={resolveDisplaySlotConfig("inFeed")}
          />
        </section>

        <TrendingSidebar items={trending} />
      </div>
    </main>
  );
}

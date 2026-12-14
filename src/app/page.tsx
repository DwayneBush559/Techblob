import Link from "next/link";
import Image from "next/image";
import { getFeedPage, EMPTY_FEED } from "@/lib/feed";
import { getTrendingFeed } from "@/lib/trending";
import { TECH_CATEGORIES } from "@/lib/techblob";
import { resolveDisplaySlotConfig } from "@/lib/ad-network";
import InfiniteFeed from "@/components/InfiniteFeed";
import TrendingSidebar from "@/components/TrendingSidebar";
import AdBanner from "@/components/AdBanner";

export const revalidate = 30; // ISR: the shell regenerates at most every 30s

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

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4">
      {/* Top leaderboard — desktop; compact banner on mobile */}
      <AdBanner slot="leaderboard" className="mb-4 hidden md:flex" />
      <AdBanner slot="mobileBanner" className="mb-4 md:hidden" />

      {/* Pillar filter bar (zero-bold-slop pill switcher) */}
      <nav
        aria-label="Content pillars"
        className="mb-4 flex items-center gap-2 overflow-x-auto pb-1"
      >
        <Link
          href="/"
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
            !category
              ? "bg-white text-black"
              : "border border-surface-border bg-surface-raised text-neutral-300 hover:border-neutral-500 hover:text-white"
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
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-brand text-white"
                  : "border border-surface-border bg-surface-raised text-neutral-300 hover:border-neutral-500 hover:text-white"
              }`}
            >
              {pill.name}
            </Link>
          );
        })}
        <Link
          href="/premieres"
          className="ml-auto shrink-0 rounded-full border border-brand/50 bg-brand/10 px-3.5 py-1.5 text-xs font-medium text-neutral-100 transition hover:bg-brand/20"
        >
          Premieres Schedule →
        </Link>
      </nav>

      {/* Pinned spotlight hero on the unfiltered home stream (excluded from grid via excludeId) */}
      {featured && (
        <section
          aria-label="Featured drop"
          className="mb-6 overflow-hidden rounded-xl border border-surface-border bg-surface-raised"
        >
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <Link
              href={`/watch/${featured.slug}`}
              className="group relative block aspect-video bg-black"
              prefetch={false}
            >
              {featured.thumbnailUrl ? (
                <Image
                  src={featured.thumbnailUrl}
                  alt=""
                  fill
                  priority
                  unoptimized={featured.thumbnailUrl.startsWith("/api/")}
                  sizes="(max-width: 768px) 100vw, 60vw"
                  className="object-cover transition duration-300 group-hover:scale-[1.02]"
                />
              ) : (
                <div className="h-full w-full bg-surface" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded bg-black/85 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-white ring-1 ring-brand/70">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                {featured.categoryName === "Tool Premieres" ? "Featured Premiere" : "Top Drop"}
              </span>
              <span className="absolute bottom-3 right-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white shadow-lg transition group-hover:scale-105">
                <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 h-5 w-5">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </Link>

            <div className="flex flex-col justify-between p-5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
                  {featured.categoryName ?? "Latest Drop"} · {featured.uploaderName}
                </p>
                <h1 className="mt-2 text-xl font-semibold leading-snug text-white sm:text-2xl">
                  {featured.title}
                </h1>
                <p className="mt-2 text-xs font-normal text-neutral-400">
                  {Number(featured.viewCount).toLocaleString()} views · Direct playback with zero-freeze ad fallback
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  href={`/watch/${featured.slug}`}
                  className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition hover:bg-brand-dark"
                >
                  Watch now →
                </Link>
                <Link
                  href="/premieres"
                  className="inline-flex items-center rounded-md border border-surface-border px-3.5 py-2 text-xs font-medium text-neutral-300 transition hover:border-neutral-500 hover:text-white"
                >
                  Book a Premiere
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-base font-medium uppercase tracking-wider text-neutral-200">
              {activeCategoryObj ? `${activeCategoryObj.name} Videos` : category ? `${category} Videos` : "Latest Videos"}
            </h2>
            <Link href="/channels" className="text-xs font-normal text-neutral-400 hover:text-white">
              23 all-tech channels + HN drops →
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

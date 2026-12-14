import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { CHANNELS, type TechAvenue } from "@/lib/youtube";
import { MULTIPLATFORM_SOURCES } from "@/lib/multiplatform-sources";
import { TECH_CATEGORIES } from "@/lib/techblob";
import AdBanner from "@/components/AdBanner";

export const metadata: Metadata = {
  title: "Channels & Multi-Platform Sources",
  description:
    "Culture, artists, entertainment, AI, robotics, startups, hardware, space, coding, and multi-platform video sources auto-ingested on TechBlob.",
};

export const revalidate = 300;

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  TECH_CATEGORIES.map((c) => [c.slug, c.name]),
);

const AVENUE_ORDER: TechAvenue[] = [
  "Culture, Artists & Entertainment",
  "AI & Frontier Labs",
  "Robotics & Engineering",
  "Startups & Founders",
  "Hardware & Space",
  "Coding & Security",
  "Gadgets & Drops",
];

export default async function ChannelsPage() {
  const counts = await prisma.video
    .groupBy({
      by: ["authorName"],
      where: { status: "APPROVED", authorName: { in: CHANNELS.map((c) => c.name) } },
      _count: { _all: true },
    })
    .catch(() => []);
  const countByName = new Map(counts.map((c) => [c.authorName, c._count._all]));

  return (
    <main className="mx-auto max-w-6xl px-3 py-5 sm:px-4">
      <div className="mb-6">
        <p className="text-[11px] font-medium uppercase tracking-widest text-brand">
          TechBlob Network · Multi-Platform Discovery
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
          Culture &amp; Tech Channels ({CHANNELS.length}) + Multi-Platform Feeds
        </h1>
        <p className="mt-2 max-w-3xl text-sm font-normal leading-relaxed text-neutral-400">
          TechBlob aggregates breaking daily video drops across mainstream culture, artists, actors,
          filmmakers, AI labs, robotics, startups, hardware, space, coding, and gaming—pulling from
          Vimeo, Dailymotion, PeerTube, NASA direct MP4s, Hacker News, and YouTube with full
          creator credit.
        </p>
      </div>

      {/* Non-YouTube Multi-Platform Sources Grid */}
      <section aria-label="Multi-platform video sources" className="mb-8">
        <div className="mb-3 flex items-baseline justify-between border-b border-white/10 pb-2">
          <h2 className="text-xs font-medium uppercase tracking-widest text-neutral-200">
            Beyond YouTube · Live Multi-Platform Video Feeds
          </h2>
          <span className="text-[11px] font-normal text-neutral-500">
            {MULTIPLATFORM_SOURCES.length} feeds
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MULTIPLATFORM_SOURCES.map((src) => (
            <div
              key={src.id}
              className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 backdrop-blur-md"
            >
              <h3 className="text-sm font-medium text-white">{src.name}</h3>
              <p className="mt-1.5 text-xs font-normal leading-relaxed text-neutral-400">
                {src.focus}
              </p>
              <p className="mt-2.5 text-[11px] font-normal text-brand">{src.playback}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="space-y-7">
        {AVENUE_ORDER.map((avenue) => {
          const group = CHANNELS.filter((c) => c.avenue === avenue);
          if (group.length === 0) return null;
          return (
            <section key={avenue} aria-label={avenue}>
              <div className="mb-3 flex items-baseline justify-between border-b border-white/10 pb-2">
                <h2 className="text-xs font-medium uppercase tracking-widest text-neutral-200">
                  {avenue}
                </h2>
                <span className="text-[11px] font-normal text-neutral-500">
                  {group.length} {group.length === 1 ? "channel" : "channels"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.map((channel) => (
                  <Link
                    key={channel.slug}
                    href={`/channel/${channel.slug}`}
                    className="group rounded-xl border border-white/[0.08] bg-surface-raised p-4 transition hover:-translate-y-0.5 hover:border-white/25 hover:shadow-lg hover:shadow-black/40"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-base font-semibold text-white">
                        {channel.name.slice(0, 1)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-medium text-white group-hover:text-brand">
                          {channel.name}
                        </h3>
                        <p className="text-xs font-normal text-neutral-400">
                          {CATEGORY_LABEL[channel.categorySlug]} · {countByName.get(channel.name) ?? 0} videos
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-xs font-normal leading-relaxed text-neutral-400">
                      {channel.tagline}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <AdBanner slot="leaderboard" className="mt-8 hidden md:flex" />
      <AdBanner slot="mobileBanner" className="mt-8 md:hidden" />
    </main>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { CHANNELS, type TechAvenue } from "@/lib/youtube";
import { TECH_CATEGORIES } from "@/lib/techblob";
import AdBanner from "@/components/AdBanner";

export const metadata: Metadata = {
  title: "Channels",
  description: "AI, robotics, startups, hardware, space, coding, and gadget creators auto-ingested on TechBlob.",
};

export const revalidate = 300;

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  TECH_CATEGORIES.map((c) => [c.slug, c.name]),
);

const AVENUE_ORDER: TechAvenue[] = [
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
    <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
      <div className="mb-6">
        <h1 className="text-xl font-semibold uppercase tracking-wide text-white">
          All-Tech <span className="text-brand">Channels ({CHANNELS.length})</span>
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm font-normal text-neutral-400">
          TechBlob automatically pulls the newest drops across AI, robotics, startups, hardware,
          space, coding, and consumer tech—plus live Hacker News &amp; Show HN video launches. All
          YouTube videos stream through YouTube&apos;s official embed with full creator credit.
        </p>
      </div>

      <div className="space-y-7">
        {AVENUE_ORDER.map((avenue) => {
          const group = CHANNELS.filter((c) => c.avenue === avenue);
          if (group.length === 0) return null;
          return (
            <section key={avenue} aria-label={avenue}>
              <div className="mb-3 flex items-baseline justify-between border-b border-surface-border pb-2">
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
                    className="group rounded-lg border border-surface-border/70 bg-surface-raised p-4 transition hover:-translate-y-0.5 hover:border-neutral-600 hover:shadow-lg hover:shadow-black/40"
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

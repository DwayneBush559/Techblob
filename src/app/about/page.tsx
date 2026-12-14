import Link from "next/link";
import type { Metadata } from "next";
import { CHANNELS } from "@/lib/youtube";
import { MULTIPLATFORM_SOURCES } from "@/lib/multiplatform-sources";
import { TECH_CATEGORIES } from "@/lib/techblob";

export const metadata: Metadata = {
  title: "What is TechBlob?",
  description:
    "TechBlob (Kavaro LLC) is the daily video hub where breaking technology, AI, robotics, startups, and mainstream culture (artists, actors, filmmakers, gaming) collide across 5 platforms.",
};

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-4xl px-3 py-8 sm:px-4">
      <section className="rounded-2xl border border-white/10 bg-surface-raised p-6 sm:p-8">
        <p className="text-[11px] font-medium uppercase tracking-widest text-brand">
          Kavaro LLC · Daily Tech × Culture Video Hub
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          What is TechBlob?
        </h1>
        <p className="mt-3 text-sm font-normal leading-relaxed text-neutral-300">
          TechBlob is a daily video drop stream built for the collision of{" "}
          <span className="text-white">technology and mainstream culture</span>. Every day, the
          biggest drops across AI, robotics, startups, hardware, space, gaming, music artists,
          actors, and cinema VFX land in one chronological feed—so you never miss the moment tech
          goes viral.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center rounded-full bg-white px-4 py-2 text-xs font-medium text-black transition hover:bg-neutral-200"
          >
            Watch Today&apos;s Drops
          </Link>
          <Link
            href="/channels"
            className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-medium text-white transition hover:bg-white/15"
          >
            Explore {CHANNELS.length} Channels &amp; 5 Platforms
          </Link>
          <Link
            href="/advertise"
            className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-normal text-neutral-200 transition hover:bg-white/15"
          >
            Sponsor or Book a Premiere
          </Link>
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised p-5">
          <h2 className="text-sm font-medium text-white">Not Just One Platform</h2>
          <p className="mt-2 text-xs font-normal leading-relaxed text-neutral-400">
            TechBlob curates across{" "}
            <span className="text-neutral-200">
              Vimeo, Dailymotion, PeerTube, NASA direct MP4s, Hacker News, YouTube, and direct
              creator uploads
            </span>{" "}
            ({MULTIPLATFORM_SOURCES.length} live multi-platform feeds + {CHANNELS.length} curated
            channels). External clips stream via official click-to-load embeds with full creator
            attribution.
          </p>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised p-5">
          <h2 className="text-sm font-medium text-white">Four Canonical Video Pillars</h2>
          <ul className="mt-2 space-y-1.5 text-xs font-normal text-neutral-400">
            {TECH_CATEGORIES.map((c) => (
              <li key={c.slug}>
                <Link href={`/category/${c.slug}`} className="text-brand underline hover:text-white">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-surface-raised p-5">
          <h2 className="text-sm font-medium text-white">Premieres, Press &amp; Rights</h2>
          <p className="mt-2 text-xs font-normal leading-relaxed text-neutral-400">
            Artists, founders, filmmakers, and tech brands can{" "}
            <Link href="/upload" className="text-brand underline">
              submit a drop
            </Link>{" "}
            or reserve a 24-hour pinned spotlight on{" "}
            <Link href="/premieres" className="text-brand underline">
              Premieres
            </Link>
            . Operated by Kavaro LLC (DMCA Agent{" "}
            <Link href="/legal/dmca" className="underline hover:text-white">
              DMCA-1087058
            </Link>
            ). Inquiries:{" "}
            <a href="mailto:info@kavarollc.com" className="text-white underline">
              info@kavarollc.com
            </a>
            .
          </p>
        </div>
      </section>
    </main>
  );
}

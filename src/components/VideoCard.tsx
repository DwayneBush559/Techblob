import Link from "next/link";
import Image from "next/image";
import { platformBadgeLabel } from "@/lib/multiplatform-sources";
import type { VideoCardDto } from "@/lib/types";

const ON_AIR_WINDOW_MS = 6 * 3_600_000;

function formatViews(count: string): string {
  const n = Number(count);
  if (!Number.isFinite(n)) return count;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatDuration(sec: number | null): string | null {
  if (sec == null) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isFreshDrop(publishedAt: string | null, referenceNowMs?: number): boolean {
  if (!publishedAt) return false;
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return false;
  const now = referenceNowMs ?? Date.now();
  const ageMs = now - ts;
  return ageMs >= 0 && ageMs <= ON_AIR_WINDOW_MS;
}

export default function VideoCard({
  video,
  referenceNowMs,
}: {
  video: VideoCardDto;
  referenceNowMs?: number;
}) {
  const duration = formatDuration(video.durationSec);
  const fresh = isFreshDrop(video.publishedAt, referenceNowMs);
  const platform = platformBadgeLabel(video.sourceType);

  return (
    <Link
      href={`/watch/${video.slug}`}
      className="group block overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised transition duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:shadow-xl hover:shadow-black/50"
      prefetch={false}
    >
      <div className="relative aspect-video overflow-hidden bg-black">
        {video.thumbnailUrl ? (
          <Image
            src={video.thumbnailUrl}
            alt=""
            fill
            loading="eager"
            unoptimized={video.thumbnailUrl.startsWith("/api/")}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-neutral-600">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-10 w-10">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />

        {fresh ? (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white ring-1 ring-brand/70 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
            ON AIR
          </span>
        ) : video.categoryName ? (
          <span className="absolute left-2 top-2 rounded-full border border-white/10 bg-black/70 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-100 backdrop-blur-md">
            {video.categoryName}
          </span>
        ) : null}

        <span className="absolute right-2 top-2 rounded-full border border-white/10 bg-black/65 px-2 py-0.5 text-[10px] font-normal text-neutral-200 backdrop-blur-md">
          {platform}
        </span>

        {duration && (
          <span className="absolute bottom-2 right-2 rounded bg-black/85 px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-neutral-100">
            {duration}
          </span>
        )}
      </div>

      <div className="p-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug text-neutral-100 transition group-hover:text-white">
          {video.title}
        </h3>
        <p className="mt-1.5 text-xs font-normal text-neutral-400">
          {formatViews(video.viewCount)} views · {video.uploaderName}
          {fresh && video.categoryName ? ` · ${video.categoryName}` : ""}
        </p>
      </div>
    </Link>
  );
}

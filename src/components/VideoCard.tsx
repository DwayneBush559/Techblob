import Link from "next/link";
import Image from "next/image";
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

function isFreshDrop(publishedAt: string | null): boolean {
  if (!publishedAt) return false;
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return false;
  const ageMs = Date.now() - ts;
  return ageMs >= 0 && ageMs <= ON_AIR_WINDOW_MS;
}

export default function VideoCard({ video }: { video: VideoCardDto }) {
  const duration = formatDuration(video.durationSec);
  const fresh = isFreshDrop(video.publishedAt);

  return (
    <Link
      href={`/watch/${video.slug}`}
      className="group block overflow-hidden rounded-lg border border-surface-border/70 bg-surface-raised transition hover:-translate-y-0.5 hover:border-neutral-600 hover:shadow-lg hover:shadow-black/40"
      prefetch={false}
    >
      <div className="relative aspect-video bg-black">
        {video.thumbnailUrl ? (
          <Image
            src={video.thumbnailUrl}
            alt=""
            fill
            loading="eager"
            unoptimized={video.thumbnailUrl.startsWith("/api/")}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-neutral-600">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-10 w-10">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        )}
        {fresh ? (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/85 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white ring-1 ring-brand/70">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
            ON AIR
          </span>
        ) : video.categoryName ? (
          <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-200">
            {video.categoryName}
          </span>
        ) : null}
        {duration && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-neutral-100">
            {duration}
          </span>
        )}
      </div>
      <div className="p-2.5">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug text-neutral-100 group-hover:text-brand">
          {video.title}
        </h3>
        <p className="mt-1 text-xs font-normal text-neutral-400">
          {formatViews(video.viewCount)} views · {video.uploaderName}
          {fresh && video.categoryName ? ` · ${video.categoryName}` : ""}
        </p>
      </div>
    </Link>
  );
}

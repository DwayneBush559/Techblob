"use client";

import { useState } from "react";
import Image from "next/image";

interface ExternalVideoEmbedProps {
  videoId: string;
  embedUrl: string;
  providerLabel: string;
  title: string;
  thumbnailUrl?: string | null;
}

/**
 * Click-to-load external player for YouTube, Vimeo, Dailymotion, and PeerTube:
 *  * zero third-party iframe JS loaded until the viewer explicitly clicks Play
 *  * fires TechBlob's Redis view beacon at play intent so all multi-platform
 *    videos participate equally in Trending Now velocity rankings
 */
export default function ExternalVideoEmbed({
  videoId,
  embedUrl,
  providerLabel,
  title,
  thumbnailUrl,
}: ExternalVideoEmbedProps) {
  const [activated, setActivated] = useState(false);

  const activate = () => {
    setActivated(true);
    try {
      const payload = JSON.stringify({ event: "start" });
      if ("sendBeacon" in navigator) {
        navigator.sendBeacon(
          `/api/videos/${videoId}/view`,
          new Blob([payload], { type: "text/plain" }),
        );
      } else {
        void fetch(`/api/videos/${videoId}/view`, {
          method: "POST",
          body: payload,
          headers: { "Content-Type": "application/json" },
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Analytics must never break playback.
    }
  };

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
      {activated ? (
        <iframe
          src={embedUrl}
          title={title}
          sandbox="allow-scripts allow-same-origin allow-forms allow-presentation allow-popups allow-popups-to-escape-sandbox"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={activate}
          aria-label={`Play ${title} (${providerLabel})`}
          className="group absolute inset-0 h-full w-full"
        >
          {thumbnailUrl ? (
            <Image
              src={thumbnailUrl}
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 66vw"
              className="object-cover transition duration-500 group-hover:scale-[1.02]"
              priority
            />
          ) : (
            <div className="absolute inset-0 bg-surface-raised" />
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/10 transition group-hover:from-black/55" />
          <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/70 px-2.5 py-1 text-[11px] font-medium text-neutral-100 backdrop-blur-md">
            {providerLabel}
          </span>
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand text-white shadow-xl shadow-brand/30 transition group-hover:scale-105 sm:h-20 sm:w-20">
              <svg viewBox="0 0 24 24" fill="currentColor" className="ml-1 h-8 w-8">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

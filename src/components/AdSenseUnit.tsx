"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

interface AdSenseUnitProps {
  client: string;
  slotId: string;
  slotName: string;
  width: number;
  height: number;
  className?: string;
}

export default function AdSenseUnit({
  client,
  slotId,
  slotName,
  width,
  height,
  className = "",
}: AdSenseUnitProps) {
  const pushedRef = useRef(false);

  useEffect(() => {
    if (pushedRef.current) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ad blockers or network failures must never break page rendering.
    }
  }, [client, slotId]);

  const isResponsive = slotName === "inFeed" || width === 0;

  return (
    <div
      data-ad-slot={slotName}
      data-ad-network="adsense"
      aria-label="Advertisement"
      className={`overflow-hidden rounded border border-surface-border bg-surface-raised ${className}`}
      style={
        isResponsive
          ? { minHeight: "8rem", width: "100%" }
          : { maxWidth: width, minHeight: Math.min(height, 250), margin: "0 auto", width: "100%" }
      }
    >
      <ins
        className="adsbygoogle block"
        style={isResponsive ? { display: "block", width: "100%" } : { display: "block", width: "100%", height }}
        data-ad-client={client}
        data-ad-slot={slotId}
        data-ad-format={isResponsive ? "fluid" : "auto"}
        data-full-width-responsive="true"
      />
    </div>
  );
}

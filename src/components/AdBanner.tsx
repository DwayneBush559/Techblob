// Display & in-feed ad slots (PRD-023 §4.3 & §4.4).
// When NEXT_PUBLIC_ADSENSE_CLIENT and the slot's NEXT_PUBLIC_AD_SLOT_* env var
// are configured (outside local preview mode), renders a live programmatic
// AdSense unit. Otherwise automatically rotates labeled Kavaro house-ad cards.
import { HOUSE_AD_LABEL, pickHouseAd } from "@/lib/techblob";
import {
  resolveDisplaySlotConfig,
  type DisplaySlotName,
  type ResolvedDisplaySlot,
} from "@/lib/ad-network";
import AdSenseUnit from "@/components/AdSenseUnit";

const SLOT_SIZES: Record<DisplaySlotName, { w: number; h: number }> = {
  leaderboard: { w: 728, h: 90 },
  mobileBanner: { w: 320, h: 100 },
  mediumRectangle: { w: 300, h: 250 },
  halfPage: { w: 300, h: 600 },
  inFeed: { w: 0, h: 0 },
};

interface AdBannerProps {
  slot: DisplaySlotName;
  resolvedSlot?: ResolvedDisplaySlot;
  className?: string;
}

export default function AdBanner({ slot, resolvedSlot, className = "" }: AdBannerProps) {
  const size = SLOT_SIZES[slot] ?? SLOT_SIZES.mediumRectangle;
  const resolved = resolvedSlot ?? resolveDisplaySlotConfig(slot);

  if (resolved.provider === "adsense") {
    return (
      <AdSenseUnit
        key={`${resolved.client}:${resolved.slotId}`}
        client={resolved.client}
        slotId={resolved.slotId}
        slotName={slot}
        width={size.w}
        height={size.h}
        className={className}
      />
    );
  }

  const ad = pickHouseAd(`${slot}:${new Date().toISOString().slice(0, 10)}`);
  return (
    <a
      href={ad.url}
      target="_blank"
      rel="noopener noreferrer"
      data-ad-slot={slot}
      data-house-ad={ad.app}
      aria-label={`${ad.app}: ${ad.pitch} (${HOUSE_AD_LABEL})`}
      className={`flex items-center justify-center overflow-hidden rounded border border-surface-border bg-surface-raised hover:border-brand ${className}`}
      style={
        slot === "inFeed"
          ? { minHeight: "8rem" }
          : { maxWidth: size.w, minHeight: Math.min(size.h, 250), margin: "0 auto", width: "100%" }
      }
    >
      <div className="p-4 text-center">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-neutral-500">
          {HOUSE_AD_LABEL}
        </p>
        <p className="mt-1 text-sm font-black text-white">{ad.app}</p>
        <p className="mt-0.5 text-xs text-neutral-300">{ad.pitch}</p>
      </div>
    </a>
  );
}

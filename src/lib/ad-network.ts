// Programmatic ad-network configuration, IAB ads.txt builder, and live readiness
// status for TechBlob (PRD-023 §4). Pure TypeScript so server routes, components,
// and Node tests share one exact source of truth.

export type DisplaySlotName =
  | "leaderboard"
  | "mobileBanner"
  | "mediumRectangle"
  | "halfPage"
  | "inFeed";

export interface AdSenseSlotConfig {
  provider: "adsense";
  client: string;
  slotId: string;
}

export interface HouseSlotConfig {
  provider: "house";
}

export type ResolvedDisplaySlot = AdSenseSlotConfig | HouseSlotConfig;

const ADSENSE_CLIENT_RE = /^ca-pub-(\d{10,20})$/;
const AD_SLOT_ID_RE = /^\d{5,20}$/;
// Strict IAB ads.txt data record: <domain>, <publisher_id>, DIRECT|RESELLER[, <cert_authority_id>]
const ADS_TXT_RECORD_RE =
  /^[a-z0-9.-]+\.[a-z]{2,}\s*,\s*[a-zA-Z0-9_-]{3,80}\s*,\s*(?:DIRECT|RESELLER)(?:\s*,\s*[a-zA-Z0-9_-]{3,40})?$/;

export function parseAdSenseClient(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return ADSENSE_CLIENT_RE.test(trimmed) ? trimmed : null;
}

export function parseAdSlotId(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return AD_SLOT_ID_RE.test(trimmed) ? trimmed : null;
}

const SLOT_ENV_MAP: Record<DisplaySlotName, string> = {
  leaderboard: "NEXT_PUBLIC_AD_SLOT_LEADERBOARD",
  mobileBanner: "NEXT_PUBLIC_AD_SLOT_MOBILE",
  mediumRectangle: "NEXT_PUBLIC_AD_SLOT_RECTANGLE",
  halfPage: "NEXT_PUBLIC_AD_SLOT_HALFPAGE",
  inFeed: "NEXT_PUBLIC_AD_SLOT_INFEED",
};

/**
 * Explicit literal reads of `process.env.NEXT_PUBLIC_*` so Next.js/Webpack
 * statically inlines public AdSense env vars into client bundles as well as SSR.
 */
function readRuntimeAdEnv(): Record<string, string | undefined> {
  return {
    TECHBLOB_PREVIEW: process.env.TECHBLOB_PREVIEW,
    NEXT_PUBLIC_ADSENSE_CLIENT: process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
    NEXT_PUBLIC_AD_SLOT_LEADERBOARD: process.env.NEXT_PUBLIC_AD_SLOT_LEADERBOARD,
    NEXT_PUBLIC_AD_SLOT_MOBILE: process.env.NEXT_PUBLIC_AD_SLOT_MOBILE,
    NEXT_PUBLIC_AD_SLOT_RECTANGLE: process.env.NEXT_PUBLIC_AD_SLOT_RECTANGLE,
    NEXT_PUBLIC_AD_SLOT_HALFPAGE: process.env.NEXT_PUBLIC_AD_SLOT_HALFPAGE,
    NEXT_PUBLIC_AD_SLOT_INFEED: process.env.NEXT_PUBLIC_AD_SLOT_INFEED,
  };
}

/**
 * Resolves whether a display slot should render Google AdSense or fall back to
 * Kavaro house-ad cards. Never emits external ad network scripts in local preview
 * mode (`TECHBLOB_PREVIEW=1`) or when env credentials are unset/malformed.
 */
export function resolveDisplaySlotConfig(
  slot: DisplaySlotName,
  env?: Record<string, string | undefined>,
): ResolvedDisplaySlot {
  const source = env ?? readRuntimeAdEnv();
  if (source.TECHBLOB_PREVIEW === "1") return { provider: "house" };
  const client = parseAdSenseClient(source.NEXT_PUBLIC_ADSENSE_CLIENT);
  if (!client) return { provider: "house" };
  const slotId = parseAdSlotId(source[SLOT_ENV_MAP[slot]]);
  if (!slotId) return { provider: "house" };
  return { provider: "adsense", client, slotId };
}

/**
 * Builds IAB-compliant `ads.txt` content from configured env variables.
 * Automatically emits the authorized `google.com` DIRECT line when a valid
 * `NEXT_PUBLIC_ADSENSE_CLIENT` is present, plus any validated custom lines
 * from `ADS_TXT_LINES` (newline or semicolon separated) for GAM / SpringServe / Magnite.
 */
export function buildAdsTxtContent(
  env: Record<string, string | undefined> = process.env,
): string {
  const lines: string[] = [
    "# TechBlob (Kavaro LLC) Authorized Digital Sellers — IAB ads.txt",
    "# Contact: info@kavarollc.com",
  ];

  const seen = new Set<string>();
  const addLine = (record: string) => {
    const clean = record.trim();
    if (!clean || !ADS_TXT_RECORD_RE.test(clean)) return;
    const key = clean.toLowerCase().replace(/\s+/g, "");
    if (seen.has(key)) return;
    seen.add(key);
    lines.push(clean);
  };

  const client = parseAdSenseClient(env.NEXT_PUBLIC_ADSENSE_CLIENT);
  if (client) {
    const pubId = client.replace(/^ca-/, "");
    addLine(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0`);
  }

  const rawCustom = env.ADS_TXT_LINES ?? "";
  for (const part of rawCustom.split(/[\r\n;]+/)) {
    addLine(part);
  }

  if (seen.size === 0) {
    lines.push("# No external programmatic publisher IDs configured yet (serving Kavaro house ads).");
  }

  return `${lines.join("\n")}\n`;
}

export interface AdRevenueStackStatus {
  adsenseConfigured: boolean;
  configuredDisplaySlots: DisplaySlotName[];
  vastPrerollConfigured: boolean;
  directCampaignsConfigured: boolean;
  adsTxtRecordsCount: number;
}

export function getAdRevenueStackStatus(
  env: Record<string, string | undefined> = process.env,
): AdRevenueStackStatus {
  const client = parseAdSenseClient(env.NEXT_PUBLIC_ADSENSE_CLIENT);
  const allSlots: DisplaySlotName[] = [
    "leaderboard",
    "mobileBanner",
    "mediumRectangle",
    "halfPage",
    "inFeed",
  ];
  const configuredDisplaySlots = allSlots.filter(
    (s) => resolveDisplaySlotConfig(s, env).provider === "adsense",
  );
  const adsTxt = buildAdsTxtContent(env);
  const adsTxtRecordsCount = adsTxt
    .split("\n")
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith("#")).length;

  return {
    adsenseConfigured: Boolean(client),
    configuredDisplaySlots,
    vastPrerollConfigured: Boolean(env.VAST_TAG_URL?.trim()),
    directCampaignsConfigured: Boolean(env.PREROLL_CAMPAIGNS_JSON?.trim()),
    adsTxtRecordsCount,
  };
}

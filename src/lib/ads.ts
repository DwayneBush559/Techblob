/**
 * Pre-roll ad decision engine (PRD-023 §4.1 & Release Gate 3).
 *
 * Invariants:
 *  1. No made-up advertisers: when no campaign is booked (via explicit argument or
 *     PREROLL_CAMPAIGNS_JSON env) and no VAST_TAG_URL is configured, returns `null`
 *     so playback starts immediately.
 *  2. VAST 4.0 / VMAP XML parsing rejects DTD/ENTITY (XXE), enforces HTTPS-only
 *     allowlisted ad servers (SSRF guard), blocks private/metadata IP ranges,
 *     caps wrapper chains at initial tag + 3 wrapper hops, extracts full IAB
 *     quartile tracking beacons (start/firstQuartile/midpoint/thirdQuartile/
 *     complete/skip), and enforces a strict 2.5s total deadline.
 *  3. Graceful degradation: any timeout, malformed XML, or empty fill resolves
 *     to `null` without throwing so broken ads never block content playback.
 */

export type VastTrackingEventName =
  | "start"
  | "firstQuartile"
  | "midpoint"
  | "thirdQuartile"
  | "complete"
  | "skip";

export type VastTrackingEvents = Partial<Record<VastTrackingEventName, string[]>>;

export interface PrerollAd {
  id: string;
  advertiser: string;
  /** MP4 or WebM creative played before content */
  mediaUrl: string;
  /** Safe HTTPS landing page URL */
  clickThroughUrl: string;
  /** Seconds before the Skip button appears */
  skippableAfterSec: number;
  durationSec: number;
  /** Optional sanitized VAST impression tracking URLs (capped at 5) */
  impressionUrls?: string[];
  /** Optional sanitized VAST error beacon URLs (capped at 3) */
  errorUrls?: string[];
  /** Optional sanitized IAB VAST quartile/skip tracking beacons (capped at 3 per event) */
  trackingEvents?: VastTrackingEvents;
  source?: "booked" | "vast";
}

export const DEFAULT_VAST_ALLOWED_HOSTS: readonly string[] = [
  "pubads.g.doubleclick.net",
  "securepubads.g.doubleclick.net",
  "vid.springserve.com",
  "search.spotxchange.com",
];

const TRACKING_EVENT_NAMES: readonly VastTrackingEventName[] = [
  "start",
  "firstQuartile",
  "midpoint",
  "thirdQuartile",
  "complete",
  "skip",
];

const MAX_WRAPPER_DEPTH = 3;
const MAX_XML_BYTES = 512_000;
const DEFAULT_DEADLINE_MS = 2_500;
const BOOKED: PrerollAd[] = [];

/** Rejects loopback, RFC1918 private networks, link-local / cloud metadata, and local hostnames. */
function isPrivateOrMetadataHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  // Gate IPv6 checks strictly on ':' so valid fc*/fd* hostnames (e.g. fcdn.example.com)
  // are never falsely blocked, while unspecified (::), loopback (::1), IPv4-mapped
  // (::ffff:*), ULA (fc00::/7), and link-local (fe80::/10) IPv6 literals are rejected.
  if (host.includes(":")) {
    if (
      host === "::" ||
      host === "::1" ||
      host.startsWith("0:") ||
      host.startsWith("::ffff:") ||
      host.includes(":ffff:") ||
      /^f[cd][0-9a-f]{2}:/.test(host) ||
      /^fe[89ab][0-9a-f]:/.test(host)
    ) {
      return true;
    }
    return false;
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/** Validates HTTPS media, click-through, and tracking URLs (blocks XSS/SSRF/userinfo). */
export function isSafeAdUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (isPrivateOrMetadataHost(parsed.hostname)) return null;
  return parsed.toString();
}

/** Validates an outbound VAST/VMAP tag URL against the configured host allowlist. */
export function isAllowedAdTagUrl(
  raw: string,
  allowedHosts: readonly string[] = DEFAULT_VAST_ALLOWED_HOSTS,
): string | null {
  const safe = isSafeAdUrl(raw);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase();
  const normalizedAllowlist = allowedHosts.map((h) => h.trim().toLowerCase()).filter(Boolean);
  return normalizedAllowlist.includes(host) ? safe : null;
}

/**
 * Parses and strictly validates direct-sold pre-roll campaigns from
 * `PREROLL_CAMPAIGNS_JSON` so direct IO sponsors can be activated via env config
 * without modifying source code. Invalid or unsafe entries are silently skipped.
 */
export function parseBookedCampaignsJson(raw: string | undefined | null): PrerollAd[] {
  if (!raw || !raw.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const valid: PrerollAd[] = [];
  for (const item of parsed.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim().slice(0, 64) : "";
    const advertiser = typeof rec.advertiser === "string" ? rec.advertiser.trim().slice(0, 80) : "";
    const mediaUrl = typeof rec.mediaUrl === "string" ? isSafeAdUrl(rec.mediaUrl) : null;
    const clickThroughUrl =
      typeof rec.clickThroughUrl === "string" ? isSafeAdUrl(rec.clickThroughUrl) : null;
    const durationSec =
      typeof rec.durationSec === "number" && Number.isFinite(rec.durationSec)
        ? Math.min(Math.max(Math.round(rec.durationSec), 3), 60)
        : 15;
    const skippableAfterSec =
      typeof rec.skippableAfterSec === "number" && Number.isFinite(rec.skippableAfterSec)
        ? Math.min(Math.max(Math.round(rec.skippableAfterSec), 0), durationSec)
        : Math.min(5, durationSec);

    if (!id || !advertiser || !mediaUrl || !clickThroughUrl) continue;
    valid.push({
      id,
      advertiser,
      mediaUrl,
      clickThroughUrl,
      skippableAfterSec,
      durationSec,
      source: "booked",
    });
  }
  return valid;
}

function unwrapCdata(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

function parseHmsDuration(raw: string | null): number {
  if (!raw) return 15;
  const trimmed = raw.trim();
  const hms = trimmed.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:\.\d+)?$/);
  if (hms) {
    const secs = Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]);
    return Math.min(Math.max(secs, 1), 120);
  }
  const plain = Number(trimmed);
  if (Number.isFinite(plain) && plain >= 1) return Math.min(Math.round(plain), 120);
  return 15;
}

function parseSkipOffset(raw: string | null, durationSec: number): number {
  if (!raw) return Math.min(5, durationSec);
  const trimmed = raw.trim();
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1));
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
      return Math.min(Math.round((durationSec * pct) / 100), durationSec);
    }
  }
  return Math.min(parseHmsDuration(trimmed), durationSec);
}

function extractAllTagValues(xml: string, tagName: string, limit: number): string[] {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null && out.length < limit) {
    const safe = isSafeAdUrl(unwrapCdata(match[1] ?? ""));
    if (safe) out.push(safe);
  }
  return out;
}

function extractTrackingEvents(xml: string): VastTrackingEvents {
  const events: VastTrackingEvents = {};
  const allowed = new Set<string>(TRACKING_EVENT_NAMES);
  const re = /<Tracking\b([^>]*)>([\s\S]*?)<\/Tracking>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const attrs = match[1] ?? "";
    const evName = attrs.match(/\bevent\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ?? "";
    if (!allowed.has(evName)) continue;
    const safe = isSafeAdUrl(unwrapCdata(match[2] ?? ""));
    if (!safe) continue;
    const key = evName as VastTrackingEventName;
    const list = events[key] ?? [];
    if (list.length < 3) {
      list.push(safe);
      events[key] = list;
    }
  }
  return events;
}

function mergeTrackingEvents(a: VastTrackingEvents, b: VastTrackingEvents): VastTrackingEvents {
  const merged: VastTrackingEvents = {};
  for (const name of TRACKING_EVENT_NAMES) {
    const combined = [...(a[name] ?? []), ...(b[name] ?? [])].slice(0, 3);
    if (combined.length > 0) merged[name] = combined;
  }
  return merged;
}

export type VastParseOutcome =
  | { kind: "inline"; ad: PrerollAd }
  | {
      kind: "wrapper";
      nextTagUrl: string;
      impressionUrls: string[];
      errorUrls: string[];
      trackingEvents: VastTrackingEvents;
    }
  | { kind: "empty" };

/**
 * Extracts a pre-roll VAST tag URL from a VMAP document (`timeOffset="start"`).
 * Rejects XXE / DTD payloads.
 */
export function parseVmapPrerollTag(xml: string): string | null {
  if (!xml || xml.length > MAX_XML_BYTES || /<!DOCTYPE|<!ENTITY/i.test(xml)) return null;
  const breakRe = /<(?:vmap:)?AdBreak\b([^>]*)>([\s\S]*?)<\/(?:vmap:)?AdBreak>/gi;
  let match: RegExpExecArray | null;
  while ((match = breakRe.exec(xml)) !== null) {
    const attrs = match[1] ?? "";
    const body = match[2] ?? "";
    if (!/timeOffset\s*=\s*["'](?:start|00:00:00(?:\.000)?)["']/i.test(attrs)) continue;
    const uriMatch = body.match(/<(?:vmap:)?AdTagURI\b[^>]*>([\s\S]*?)<\/(?:vmap:)?AdTagURI>/i);
    if (uriMatch?.[1]) {
      return isSafeAdUrl(unwrapCdata(uriMatch[1]));
    }
  }
  return null;
}

/**
 * Zero-dependency safe VAST 4.0 XML parser.
 * Rejects DTD/ENTITY declarations (XXE), restricts MediaFile to video/mp4 or
 * video/webm over HTTPS, and sanitizes all click-through and tracking URLs.
 */
export function parseVastXml(xml: string, fallbackId = "vast-preroll"): VastParseOutcome {
  if (!xml || xml.length > MAX_XML_BYTES) return { kind: "empty" };
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { kind: "empty" };

  if (/<(?:vmap:)?VMAP\b/i.test(xml)) {
    const vmapTag = parseVmapPrerollTag(xml);
    return vmapTag
      ? { kind: "wrapper", nextTagUrl: vmapTag, impressionUrls: [], errorUrls: [], trackingEvents: {} }
      : { kind: "empty" };
  }

  const impressionUrls = extractAllTagValues(xml, "Impression", 5);
  const errorUrls = extractAllTagValues(xml, "Error", 3);
  const trackingEvents = extractTrackingEvents(xml);

  const wrapperTag = xml.match(/<Wrapper\b[^>]*>[\s\S]*?<VASTAdTagURI\b[^>]*>([\s\S]*?)<\/VASTAdTagURI>/i);
  if (wrapperTag?.[1]) {
    const nextTagUrl = isSafeAdUrl(unwrapCdata(wrapperTag[1]));
    return nextTagUrl
      ? { kind: "wrapper", nextTagUrl, impressionUrls, errorUrls, trackingEvents }
      : { kind: "empty" };
  }

  if (!/<InLine\b/i.test(xml)) return { kind: "empty" };

  const adIdMatch = xml.match(/<Ad\b[^>]*\bid\s*=\s*["']([^"']+)["']/i);
  const adSystemMatch = xml.match(/<AdSystem\b[^>]*>([\s\S]*?)<\/AdSystem>/i);
  const adTitleMatch = xml.match(/<AdTitle\b[^>]*>([\s\S]*?)<\/AdTitle>/i);
  const linearTagMatch = xml.match(/<Linear\b([^>]*)>/i);
  const durationMatch = xml.match(/<Duration\b[^>]*>([\s\S]*?)<\/Duration>/i);
  const clickMatch = xml.match(/<ClickThrough\b[^>]*>([\s\S]*?)<\/ClickThrough>/i);

  const mediaRe = /<MediaFile\b([^>]*)>([\s\S]*?)<\/MediaFile>/gi;
  let chosenMedia: string | null = null;
  let mediaMatch: RegExpExecArray | null;
  while ((mediaMatch = mediaRe.exec(xml)) !== null) {
    const attrs = mediaMatch[1] ?? "";
    const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
    const mime = (typeMatch?.[1] ?? "").toLowerCase();
    if (mime !== "video/mp4" && mime !== "video/webm") continue;
    const candidate = isSafeAdUrl(unwrapCdata(mediaMatch[2] ?? ""));
    if (candidate) {
      chosenMedia = candidate;
      if (mime === "video/mp4") break;
    }
  }

  if (!chosenMedia) return { kind: "empty" };

  const clickThroughUrl = clickMatch?.[1] ? isSafeAdUrl(unwrapCdata(clickMatch[1])) : null;
  const durationSec = parseHmsDuration(durationMatch?.[1] ? unwrapCdata(durationMatch[1]) : null);
  const skipAttr = linearTagMatch?.[1]?.match(/\bskipoffset\s*=\s*["']([^"']+)["']/i)?.[1] ?? null;
  const skippableAfterSec = parseSkipOffset(skipAttr, durationSec);
  const advertiser = (
    (adTitleMatch?.[1] ? unwrapCdata(adTitleMatch[1]) : "") ||
    (adSystemMatch?.[1] ? unwrapCdata(adSystemMatch[1]) : "") ||
    "Sponsored"
  ).slice(0, 80);

  return {
    kind: "inline",
    ad: {
      id: (adIdMatch?.[1] ?? fallbackId).slice(0, 64),
      advertiser,
      mediaUrl: chosenMedia,
      clickThroughUrl: clickThroughUrl ?? "https://www.kavarollc.com/",
      skippableAfterSec,
      durationSec,
      impressionUrls,
      errorUrls,
      trackingEvents,
      source: "vast",
    },
  };
}

/** Rotates directly booked campaigns by video and hour; null when nothing is booked. */
export function selectPrerollAd(videoId: string, booked: PrerollAd[] = BOOKED): PrerollAd | null {
  if (booked.length === 0) return null;
  const seed = `${videoId}:${Math.floor(Date.now() / 3_600_000)}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return booked[Math.abs(hash) % booked.length] ?? null;
}

export interface ResolvePrerollOptions {
  booked?: PrerollAd[];
  vastTagUrl?: string | null;
  allowedHosts?: readonly string[];
  deadlineMs?: number;
  fetchImpl?: typeof fetch;
}

function configuredAllowedHosts(): string[] {
  const extra = (process.env.VAST_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return [...DEFAULT_VAST_ALLOWED_HOSTS, ...extra];
}

/**
 * Resolves a pre-roll ad from booked campaigns (explicit or PREROLL_CAMPAIGNS_JSON)
 * or a configured VAST 4.0 / VMAP tag. Enforces allowlisted HTTPS hosts, initial tag
 * + max 3 wrapper hops, 512KB cap, and a 2.5s total deadline. Never throws.
 */
export async function resolvePrerollAd(
  videoId: string,
  opts: ResolvePrerollOptions = {},
): Promise<PrerollAd | null> {
  const bookedPool =
    opts.booked ??
    (BOOKED.length > 0 ? BOOKED : parseBookedCampaignsJson(process.env.PREROLL_CAMPAIGNS_JSON));
  const direct = selectPrerollAd(videoId, bookedPool);
  if (direct) return direct;

  const rawTag = opts.vastTagUrl !== undefined ? opts.vastTagUrl : process.env.VAST_TAG_URL;
  if (!rawTag) return null;

  const allowedHosts = opts.allowedHosts ?? configuredAllowedHosts();
  const fetchFn = opts.fetchImpl ?? fetch;
  const deadline = Date.now() + Math.min(Math.max(opts.deadlineMs ?? DEFAULT_DEADLINE_MS, 50), 5_000);

  let currentUrl = isAllowedAdTagUrl(rawTag, allowedHosts);
  const collectedImpressions: string[] = [];
  const collectedErrors: string[] = [];
  let collectedTracking: VastTrackingEvents = {};

  for (let depth = 0; depth <= MAX_WRAPPER_DEPTH && currentUrl; depth++) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 10) return null;

    let xml: string;
    try {
      const res = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(remainingMs),
        headers: { Accept: "application/xml, text/xml;q=0.9" },
      });
      if (!res.ok) return null;
      xml = await res.text();
      if (xml.length > MAX_XML_BYTES) return null;
    } catch {
      return null;
    }

    const parsed = parseVastXml(xml, `vast-${videoId.slice(0, 12)}`);
    if (parsed.kind === "empty") return null;
    if (parsed.kind === "wrapper") {
      collectedImpressions.push(...parsed.impressionUrls);
      collectedErrors.push(...parsed.errorUrls);
      collectedTracking = mergeTrackingEvents(collectedTracking, parsed.trackingEvents);
      currentUrl = isAllowedAdTagUrl(parsed.nextTagUrl, allowedHosts);
      continue;
    }

    return {
      ...parsed.ad,
      impressionUrls: [...collectedImpressions, ...(parsed.ad.impressionUrls ?? [])].slice(0, 5),
      errorUrls: [...collectedErrors, ...(parsed.ad.errorUrls ?? [])].slice(0, 3),
      trackingEvents: mergeTrackingEvents(collectedTracking, parsed.ad.trackingEvents ?? {}),
    };
  }

  return null;
}

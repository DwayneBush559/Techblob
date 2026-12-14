// Pure multi-platform non-YouTube video source fetchers & safe embed spec builder
// for TechBlob (PRD-023). Zero DB imports so Node unit tests and server cron share
// one exact security-hardened implementation.
//
// Live-verified public sources beyond YouTube:
//  1. Vimeo (Staff Picks + Music Video Land RSS) -> click-to-load Vimeo embed
//  2. Dailymotion (Tech + AI/Music/Culture API) -> click-to-load Dailymotion embed
//  3. PeerTube / TILvids (Independent Tech Creators API) -> click-to-load PeerTube embed
//  4. NASA Video Media API (Space & Robotics Direct MP4) -> native <VideoPlayer> + VAST pre-roll!

export type VideoSourceKind = "UPLOAD" | "YOUTUBE" | "VIMEO" | "DAILYMOTION" | "PEERTUBE";

export type MultiPlatformCategorySlug =
  | "ai-fails"
  | "terminal-speedruns"
  | "tool-premieres"
  | "builder-breakdowns";

export interface MultiPlatformDrop {
  sourceType: VideoSourceKind;
  externalId: string;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  authorName: string;
  publishedAt: Date;
  durationSec: number | null;
  categorySlug: MultiPlatformCategorySlug;
  /** Only populated for direct MP4 streams (e.g. NASA public-domain videos) */
  directMp4Url?: string;
}

export interface ExternalEmbedSpec {
  providerLabel: string;
  embedUrl: string;
  watchUrl: string;
  badgeText: string;
}

export interface MultiPlatformSourceInfo {
  id: string;
  name: string;
  focus: string;
  playback: string;
}

export const MULTIPLATFORM_SOURCES: readonly MultiPlatformSourceInfo[] = [
  {
    id: "vimeo",
    name: "Vimeo Staff Picks & Music Video Land",
    focus: "Filmmakers, music artists, visual effects, and creative AI cinema",
    playback: "Official click-to-load Vimeo embed",
  },
  {
    id: "dailymotion",
    name: "Dailymotion Tech & Culture",
    focus: "Breaking tech news, AI music/media headlines, and global drops",
    playback: "Official click-to-load Dailymotion embed",
  },
  {
    id: "peertube",
    name: "PeerTube (TILvids)",
    focus: "Independent open-web tech, Linux, hardware, and retro engineering",
    playback: "Official click-to-load PeerTube embed",
  },
  {
    id: "nasa-mp4",
    name: "NASA Space & Robotics Direct MP4",
    focus: "Public-domain rocket tests, rover robotics, and aerospace footage",
    playback: "Native TechBlob player (VAST pre-roll eligible)",
  },
  {
    id: "hacker-news",
    name: "Hacker News Top & Show HN",
    focus: "Viral developer demos and indie tool launches ranked live",
    playback: "Official click-to-load embed",
  },
];

const VIMEO_ID_RE = /^\d{5,15}$/;
const DAILYMOTION_ID_RE = /^[a-z0-9]{5,12}$/i;
const PEERTUBE_UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const ALLOWED_VIMEO_RSS_URLS = new Set([
  "https://vimeo.com/channels/staffpicks/videos/rss",
  "https://vimeo.com/channels/musicvideoland/videos/rss",
]);

const MAX_RESPONSE_BYTES = 2_000_000;

async function readTextWithLimit(res: Response, maxBytes = MAX_RESPONSE_BYTES): Promise<string | null> {
  if (!res.body) {
    const txt = await res.text();
    return txt.length <= maxBytes ? txt : null;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      out += decoder.decode(value, { stream: true });
    }
    out += decoder.decode();
    return out;
  } catch {
    return null;
  }
}

export function platformBadgeLabel(sourceType: VideoSourceKind | undefined): string {
  switch (sourceType) {
    case "VIMEO":
      return "Vimeo";
    case "DAILYMOTION":
      return "Dailymotion";
    case "PEERTUBE":
      return "PeerTube";
    case "YOUTUBE":
      return "YouTube";
    case "UPLOAD":
    default:
      return "Direct";
  }
}

/**
 * Builds strict allowlisted iframe embed & attribution URLs for every supported
 * external video platform. Rejects malformed IDs to prevent iframe URL injection.
 */
export function buildExternalEmbedSpec(
  sourceType: VideoSourceKind,
  externalId: string | null | undefined,
): ExternalEmbedSpec | null {
  if (!externalId) return null;
  const id = externalId.trim();
  if (sourceType === "YOUTUBE" && YOUTUBE_ID_RE.test(id)) {
    return {
      providerLabel: "YouTube",
      badgeText: "YouTube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
    };
  }
  if (sourceType === "VIMEO" && VIMEO_ID_RE.test(id)) {
    return {
      providerLabel: "Vimeo",
      badgeText: "Vimeo",
      embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1`,
      watchUrl: `https://vimeo.com/${id}`,
    };
  }
  if (sourceType === "DAILYMOTION" && DAILYMOTION_ID_RE.test(id)) {
    return {
      providerLabel: "Dailymotion",
      badgeText: "Dailymotion",
      embedUrl: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(id)}`,
      watchUrl: `https://www.dailymotion.com/video/${encodeURIComponent(id)}`,
    };
  }
  if (sourceType === "PEERTUBE" && PEERTUBE_UUID_RE.test(id)) {
    return {
      providerLabel: "PeerTube (TILvids)",
      badgeText: "PeerTube",
      embedUrl: `https://tilvids.com/videos/embed/${id}?autoplay=1`,
      watchUrl: `https://tilvids.com/w/${id}`,
    };
  }
  return null;
}

function sanitizeAllowedHttpsUrl(raw: unknown, allowedHosts: readonly string[]): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    const ok = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function routeCategory(title: string, fallback: MultiPlatformCategorySlug): MultiPlatformCategorySlug {
  const hay = title.toLowerCase();
  if (/\b(ai|llm|gpt|robot|humanoid|neural|agent|deepfake|autonomous|drone)\b/.test(hay)) {
    return "ai-fails";
  }
  if (/\b(linux|terminal|vim|rust|kernel|cli|hack|security|code|cpu|open source)\b/.test(hay)) {
    return "terminal-speedruns";
  }
  if (/\b(music|film|premiere|launch|trailer|drop|rocket|space|nasa|artist|director|album)\b/.test(hay)) {
    return "tool-premieres";
  }
  return fallback;
}

/**
 * Pure parser for Vimeo public channel RSS 2.0 XML (XXE-safe, 2 MB cap).
 */
export function parseVimeoRssXml(
  xml: string,
  channelAuthor: string,
  fallbackCategory: MultiPlatformCategorySlug = "tool-premieres",
): MultiPlatformDrop[] {
  if (!xml || xml.length > MAX_RESPONSE_BYTES) return [];
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return [];

  const out: MultiPlatformDrop[] = [];
  const items = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const m of items) {
    const block = m[1] ?? "";
    const linkRaw = block.match(/<link>([\s\S]*?)<\/link>/i)?.[1]?.trim() ?? "";
    const idMatch = linkRaw.match(/vimeo\.com\/(?:channels\/[^/]+\/)?(\d{5,15})(?:[/?#]|$)/i);
    const id = idMatch?.[1];
    if (!id || !VIMEO_ID_RE.test(id)) continue;

    const title = decodeXmlEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "").slice(0, 200);
    if (!title) continue;

    const creator =
      decodeXmlEntities(block.match(/<dc:creator>([\s\S]*?)<\/dc:creator>/i)?.[1] ?? "").slice(0, 120) ||
      channelAuthor;
    const desc = decodeXmlEntities(
      block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? "",
    ).slice(0, 600);
    const pubRaw = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]?.trim();
    const pubDate = pubRaw && Number.isFinite(Date.parse(pubRaw)) ? new Date(pubRaw) : new Date();
    const thumbRaw =
      block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ??
      block.match(/<media:content[^>]+url=["']([^"']+)["'][^>]*medium=["']image["']/i)?.[1] ??
      null;
    const thumbnailUrl = sanitizeAllowedHttpsUrl(thumbRaw, ["i.vimeocdn.com"]);

    out.push({
      sourceType: "VIMEO",
      externalId: id,
      title,
      description: desc || null,
      thumbnailUrl,
      authorName: creator,
      publishedAt: pubDate,
      durationSec: null,
      categorySlug: routeCategory(title, fallbackCategory),
    });
    if (out.length >= 6) break;
  }
  return out;
}

export async function fetchVimeoDrops(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 7_000,
): Promise<MultiPlatformDrop[]> {
  const feeds: Array<{ url: string; label: string }> = [
    { url: "https://vimeo.com/channels/staffpicks/videos/rss", label: "Vimeo Staff Picks" },
    { url: "https://vimeo.com/channels/musicvideoland/videos/rss", label: "Vimeo Music Video Land" },
  ];

  const settled = await Promise.allSettled(
    feeds.map(async (f) => {
      if (!ALLOWED_VIMEO_RSS_URLS.has(f.url)) return [];
      const res = await fetchImpl(f.url, {
        headers: { "User-Agent": "TechBlob/1.0 (+https://kavarollc.com)" },
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return [];
      const xml = await readTextWithLimit(res);
      if (!xml) return [];
      return parseVimeoRssXml(xml, f.label, "tool-premieres");
    }),
  );

  const out: MultiPlatformDrop[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") out.push(...s.value);
  }
  return out;
}

export async function fetchDailymotionDrops(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 7_000,
): Promise<MultiPlatformDrop[]> {
  const urls = [
    "https://api.dailymotion.com/videos?channel=tech&fields=id,title,thumbnail_720_url,owner.screenname,created_time,duration&limit=6",
    "https://api.dailymotion.com/videos?search=AI+music+film+tech&fields=id,title,thumbnail_720_url,owner.screenname,created_time,duration&limit=4",
  ];

  const seen = new Set<string>();
  const out: MultiPlatformDrop[] = [];

  for (const url of urls) {
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": "TechBlob/1.0 (+https://kavarollc.com)" },
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) continue;
      const body = await readTextWithLimit(res);
      if (!body) continue;
      const json = JSON.parse(body) as { list?: unknown[] };
      if (!Array.isArray(json.list)) continue;

      for (const raw of json.list) {
        if (!raw || typeof raw !== "object") continue;
        const item = raw as Record<string, unknown>;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const title = typeof item.title === "string" ? item.title.trim().slice(0, 200) : "";
        if (!DAILYMOTION_ID_RE.test(id) || !title || seen.has(id)) continue;
        seen.add(id);

        const thumb = sanitizeAllowedHttpsUrl(item.thumbnail_720_url, ["dmcdn.net"]);
        const author =
          typeof item["owner.screenname"] === "string" && item["owner.screenname"].trim()
            ? item["owner.screenname"].trim().slice(0, 120)
            : "Dailymotion Tech";
        const created =
          typeof item.created_time === "number" && Number.isFinite(item.created_time)
            ? new Date(item.created_time * 1000)
            : new Date();
        const duration =
          typeof item.duration === "number" && Number.isFinite(item.duration) && item.duration > 0
            ? Math.min(Math.round(item.duration), 86_400)
            : null;

        out.push({
          sourceType: "DAILYMOTION",
          externalId: id,
          title,
          description: null,
          thumbnailUrl: thumb,
          authorName: author,
          publishedAt: created,
          durationSec: duration,
          categorySlug: routeCategory(title, "builder-breakdowns"),
        });
      }
    } catch {
      // Graceful degradation per source
    }
  }
  return out;
}

export async function fetchPeerTubeDrops(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 7_000,
): Promise<MultiPlatformDrop[]> {
  try {
    const res = await fetchImpl("https://tilvids.com/api/v1/videos?count=6&sort=-publishedAt", {
      headers: { "User-Agent": "TechBlob/1.0 (+https://kavarollc.com)" },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const body = await readTextWithLimit(res);
    if (!body) return [];
    const json = JSON.parse(body) as { data?: unknown[] };
    if (!Array.isArray(json.data)) return [];

    const out: MultiPlatformDrop[] = [];
    for (const raw of json.data) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      const uuid = typeof item.uuid === "string" ? item.uuid.trim().toLowerCase() : "";
      const title = typeof item.name === "string" ? item.name.trim().slice(0, 200) : "";
      if (!PEERTUBE_UUID_RE.test(uuid) || !title) continue;

      const thumbPath = typeof item.previewPath === "string" ? item.previewPath : item.thumbnailPath;
      const thumbUrl =
        typeof thumbPath === "string" && thumbPath.startsWith("/")
          ? sanitizeAllowedHttpsUrl(`https://tilvids.com${thumbPath}`, ["tilvids.com"])
          : null;
      const ch = item.channel as Record<string, unknown> | undefined;
      const author =
        typeof ch?.displayName === "string" && ch.displayName.trim()
          ? ch.displayName.trim().slice(0, 120)
          : "TILvids";
      const pubRaw = typeof item.publishedAt === "string" ? item.publishedAt : "";
      const publishedAt = pubRaw && Number.isFinite(Date.parse(pubRaw)) ? new Date(pubRaw) : new Date();
      const durationSec =
        typeof item.duration === "number" && Number.isFinite(item.duration) && item.duration > 0
          ? Math.min(Math.round(item.duration), 86_400)
          : null;
      const desc =
        typeof item.truncatedDescription === "string"
          ? item.truncatedDescription.trim().slice(0, 600)
          : null;

      out.push({
        sourceType: "PEERTUBE",
        externalId: uuid,
        title,
        description: desc,
        thumbnailUrl: thumbUrl,
        authorName: author,
        publishedAt,
        durationSec,
        categorySlug: routeCategory(title, "terminal-speedruns"),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Fetches public-domain NASA space & robotics direct MP4 drops so TechBlob has
 * native HTML5 `<VideoPlayer>` inventory eligible for VAST 4.0 pre-roll ads.
 */
export async function fetchNasaDirectMp4Drops(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 7_000,
): Promise<MultiPlatformDrop[]> {
  try {
    const res = await fetchImpl(
      "https://images-api.nasa.gov/search?q=space+robotics&media_type=video&page_size=4",
      {
        headers: { "User-Agent": "TechBlob/1.0 (+https://kavarollc.com)" },
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    if (!res.ok) return [];
    const body = await readTextWithLimit(res);
    if (!body) return [];
    const json = JSON.parse(body) as { collection?: { items?: unknown[] } };
    const items = json.collection?.items;
    if (!Array.isArray(items)) return [];

    const out: MultiPlatformDrop[] = [];
    for (const raw of items.slice(0, 3)) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as {
        href?: unknown;
        data?: Array<Record<string, unknown>>;
        links?: Array<Record<string, unknown>>;
      };
      const meta = Array.isArray(item.data) ? item.data[0] : undefined;
      const nasaId = typeof meta?.nasa_id === "string" ? meta.nasa_id.trim().slice(0, 80) : "";
      const title = typeof meta?.title === "string" ? meta.title.trim().slice(0, 200) : "";
      if (!nasaId || !title) continue;

      const rawHref = typeof item.href === "string" ? item.href.replace(/^http:\/\//i, "https://") : null;
      const manifestUrl = sanitizeAllowedHttpsUrl(rawHref, ["images-assets.nasa.gov"]);
      if (!manifestUrl) continue;

      let directMp4Url: string | null = null;
      try {
        const mRes = await fetchImpl(manifestUrl, {
          headers: { "User-Agent": "TechBlob/1.0 (+https://kavarollc.com)" },
          redirect: "error",
          signal: AbortSignal.timeout(4_000),
        });
        if (mRes.ok) {
          const mBody = await readTextWithLimit(mRes, 512_000);
          const assets = mBody ? (JSON.parse(mBody) as unknown[]) : null;
          if (Array.isArray(assets)) {
            const mp4Candidates = assets
              .filter((u): u is string => typeof u === "string" && /\.mp4$/i.test(u))
              .map((u) => sanitizeAllowedHttpsUrl(u.replace(/^http:\/\//i, "https://"), ["images-assets.nasa.gov"]))
              .filter((u): u is string => Boolean(u));
            directMp4Url =
              mp4Candidates.find((u) => /~medium\.mp4$/i.test(u)) ??
              mp4Candidates.find((u) => /~mobile\.mp4$/i.test(u)) ??
              mp4Candidates[0] ??
              null;
          }
        }
      } catch {
        continue;
      }
      if (!directMp4Url) continue;

      const previewLink = Array.isArray(item.links)
        ? item.links.find((l) => l.rel === "preview" && typeof l.href === "string")?.href
        : null;
      const thumbnailUrl = sanitizeAllowedHttpsUrl(
        typeof previewLink === "string" ? previewLink.replace(/^http:\/\//i, "https://") : null,
        ["images-assets.nasa.gov"],
      );
      const dateRaw = typeof meta?.date_created === "string" ? meta.date_created : "";
      const publishedAt = dateRaw && Number.isFinite(Date.parse(dateRaw)) ? new Date(dateRaw) : new Date();
      const desc = typeof meta?.description === "string" ? meta.description.trim().slice(0, 600) : null;

      out.push({
        sourceType: "UPLOAD",
        externalId: `nasa:${nasaId}`,
        title,
        description: desc,
        thumbnailUrl,
        authorName: "NASA",
        publishedAt,
        durationSec: null,
        categorySlug: routeCategory(title, "tool-premieres"),
        directMp4Url,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchAllMultiPlatformDrops(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 7_000,
): Promise<MultiPlatformDrop[]> {
  const [vimeo, dailymotion, peertube, nasa] = await Promise.allSettled([
    fetchVimeoDrops(fetchImpl, timeoutMs),
    fetchDailymotionDrops(fetchImpl, timeoutMs),
    fetchPeerTubeDrops(fetchImpl, timeoutMs),
    fetchNasaDirectMp4Drops(fetchImpl, timeoutMs),
  ]);
  return [
    ...(vimeo.status === "fulfilled" ? vimeo.value : []),
    ...(dailymotion.status === "fulfilled" ? dailymotion.value : []),
    ...(peertube.status === "fulfilled" ? peertube.value : []),
    ...(nasa.status === "fulfilled" ? nasa.value : []),
  ];
}

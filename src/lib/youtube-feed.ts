// Pure YouTube public Atom RSS channel registry, deterministic PRD-023 pillar
// classifier, SSRF-safe URL builder, and XXE-safe XML feed parser.
// Kept DB-free so Node tests and server ingest share one exact implementation.

export type TechCategorySlug =
  | "ai-fails"
  | "terminal-speedruns"
  | "tool-premieres"
  | "builder-breakdowns";

export interface ChannelConfig {
  channelId: string;
  name: string;
  slug: string; // used for /channel/<slug> pages
  categorySlug: TechCategorySlug;
  tagline: string;
}

const VALID_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VALID_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const MAX_FEED_BYTES = 2_000_000;

// All 11 channel IDs live-verified against YouTube's public Atom feeds (HTTP 200)
// and mapped 1:1 to TechBlob's four canonical PRD-023 categories.
export const CHANNELS: ChannelConfig[] = [
  { channelId: "UCsBjURrPoezykLs9EqgamOA", name: "Fireship", slug: "fireship", categorySlug: "tool-premieres", tagline: "High-intensity code reports and developer tool drops in 100 seconds" },
  { channelId: "UCbfYPyITQ-7l4upoX8nvctg", name: "Two Minute Papers", slug: "two-minute-papers", categorySlug: "ai-fails", tagline: "Breaking AI research demos, frontier model breakthroughs, and wild edge cases" },
  { channelId: "UCNJ1Ymd5yFuUPtn21xtRbbw", name: "AI Explained", slug: "ai-explained", categorySlug: "ai-fails", tagline: "Fast-moving AI benchmarks, agent chaos, and frontier model stress tests" },
  { channelId: "UCUyeluBRhGPCW4rPe_UvBZQ", name: "ThePrimeTime", slug: "theprimetime", categorySlug: "terminal-speedruns", tagline: "Unfiltered terminal workflows, Vim velocity, and engineering reality checks" },
  { channelId: "UCbRP3c757lWg9M-U7TyEkXA", name: "Theo - t3.gg", slug: "theo-t3gg", categorySlug: "builder-breakdowns", tagline: "Builder breakdowns, framework wars, and startup architecture post-mortems" },
  { channelId: "UC9x0AN7BWHpCDHSm9NiJFJQ", name: "NetworkChuck", slug: "networkchuck", categorySlug: "terminal-speedruns", tagline: "CLI stunts, homelab security builds, and rapid-fire infrastructure hacks" },
  { channelId: "UCBJycsmduvYEL83R_U4JriQ", name: "Marques Brownlee", slug: "mkbhd", categorySlug: "tool-premieres", tagline: "Flagship hardware premieres and first-look tech drops" },
  { channelId: "UCXuqSBlHAE6Xw-yeJA0Tunw", name: "Linus Tech Tips", slug: "linus-tech-tips", categorySlug: "builder-breakdowns", tagline: "Apartment server racks, extreme GPU rigs, and hardware chaos" },
  { channelId: "UCR-DXc1voovS8nhAvccRZhg", name: "Jeff Geerling", slug: "jeff-geerling", categorySlug: "builder-breakdowns", tagline: "DIY GPU clusters, Raspberry Pi racks, and hardware underground builds" },
  { channelId: "UC9-y-6csu5WGm29I7JiwpnA", name: "Computerphile", slug: "computerphile", categorySlug: "terminal-speedruns", tagline: "Deep systems internals, security exploits, and low-level engineering" },
  { channelId: "UCYO_jab_esuFRV4b17AJtAw", name: "3Blue1Brown", slug: "3blue1brown", categorySlug: "ai-fails", tagline: "Visual breakdowns of neural networks, transformers, and math internals" },
];

const PILLAR_RULES: ReadonlyArray<{ slug: TechCategorySlug; pattern: RegExp }> = [
  {
    slug: "ai-fails",
    pattern: /\b(ai|llm|gpt|claude|gemini|grok|agent|robot|bot|hallucinat|prompt injection|deepfake|openai|anthropic|benchmark|neural|model)\b/i,
  },
  {
    slug: "terminal-speedruns",
    pattern: /\b(vim|neovim|tmux|terminal|bash|zsh|cli|speedrun|linux|kernel|assembly|rust|exploit|hack|ctf|reverse engineer|git|docker|kubernetes|ssh)\b/i,
  },
  {
    slug: "tool-premieres",
    pattern: /\b(release|launch|premiere|new tool|first look|hands[- ]on|review|unbox|announce|v\d+\.\d+|framework|sdk|ide|cursor|copilot|hardware drop)\b/i,
  },
  {
    slug: "builder-breakdowns",
    pattern: /\b(post[- ]mortem|drama|startup|founder|outage|incident|server rack|homelab|cluster|gpu|built|architecture|breakdown|why .+ failed|roast)\b/i,
  },
];

/**
 * Deterministically routes any tech video title/description into one of the four
 * canonical PRD-023 category slugs so no ingested or submitted clip is orphaned.
 */
export function classifyTechVideoPillar(
  title: string,
  description = "",
  fallbackSlug: TechCategorySlug = "builder-breakdowns",
): TechCategorySlug {
  const haystack = `${title} ${description.slice(0, 400)}`;
  let bestSlug: TechCategorySlug = fallbackSlug;
  let bestScore = 0;

  for (const rule of PILLAR_RULES) {
    const matches = haystack.match(new RegExp(rule.pattern.source, "gi"));
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      bestSlug = rule.slug;
    }
  }

  return bestSlug;
}

/** Strict SSRF-safe YouTube Atom RSS URL builder. */
export function buildChannelFeedUrl(channelId: string): string {
  if (!VALID_CHANNEL_ID.test(channelId)) {
    throw new Error(`Invalid YouTube channel id: ${channelId}`);
  }
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

export interface FeedEntry {
  videoId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: Date;
  youtubeViews: number;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function extract(block: string, regex: RegExp): string | null {
  const m = block.match(regex);
  return m?.[1] ?? null;
}

function sanitizeYouTubeThumbnail(url: string | null, videoId: string): string {
  const fallback = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  if (!url) return fallback;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && (parsed.hostname === "i.ytimg.com" || /^i\d\.ytimg\.com$/.test(parsed.hostname))) {
      return parsed.toString();
    }
  } catch {
    // Fall back to canonical YouTube thumbnail host.
  }
  return fallback;
}

export function parseFeed(xml: string): FeedEntry[] {
  if (!xml || xml.length > MAX_FEED_BYTES) return [];
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return [];

  const entries: FeedEntry[] = [];
  const blocks = xml.split("<entry>").slice(1);

  for (const raw of blocks) {
    const block = raw.split("</entry>")[0] ?? raw;

    const videoId = extract(block, /<yt:videoId>([^<]+)<\/yt:videoId>/)?.trim() ?? null;
    const title = extract(block, /<title>([^<]*)<\/title>/);
    const published = extract(block, /<published>([^<]+)<\/published>/);
    if (!videoId || !VALID_VIDEO_ID.test(videoId) || !title || !published) continue;

    const publishedAt = new Date(published);
    if (Number.isNaN(publishedAt.getTime())) continue;

    const rawThumb = extract(block, /<media:thumbnail url="([^"]+)"/);
    const thumbnailUrl = sanitizeYouTubeThumbnail(rawThumb, videoId);
    const description = extract(block, /<media:description>([\s\S]*?)<\/media:description>/) ?? "";
    const views = Number(extract(block, /<media:statistics views="(\d+)"/) ?? 0);

    entries.push({
      videoId,
      title: decodeEntities(title).trim().slice(0, 200),
      description: decodeEntities(description).trim().slice(0, 5000),
      thumbnailUrl,
      publishedAt,
      youtubeViews: Number.isFinite(views) && views >= 0 ? views : 0,
    });
  }

  return entries;
}

export function slugify(title: string, videoId: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);
  return `${base || "video"}-${videoId.toLowerCase()}`;
}

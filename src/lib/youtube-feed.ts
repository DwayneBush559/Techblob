// Pure YouTube public Atom RSS channel registry across all avenues of tech
// (AI, robotics, startups, hardware, space, coding, security, gadgets),
// deterministic PRD-023 pillar classifier, SSRF-safe URL builder, and XXE-safe parser.
// Kept DB-free so Node tests and server ingest share one exact implementation.

export type TechCategorySlug =
  | "ai-fails"
  | "terminal-speedruns"
  | "tool-premieres"
  | "builder-breakdowns";

export type TechAvenue =
  | "Culture, Artists & Entertainment"
  | "AI & Frontier Labs"
  | "Robotics & Engineering"
  | "Startups & Founders"
  | "Hardware & Space"
  | "Coding & Security"
  | "Gadgets & Drops";

export interface ChannelConfig {
  channelId: string;
  name: string;
  slug: string; // used for /channel/<slug> pages
  categorySlug: TechCategorySlug;
  avenue: TechAvenue;
  tagline: string;
}

const VALID_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VALID_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export const MAX_FEED_BYTES = 2_000_000;

// All 31 channel IDs live-verified against YouTube's public Atom feeds (HTTP 200)
// spanning Culture & Entertainment x Tech (artists, actors, filmmaking, gaming),
// AI, robotics, startups, hardware, space, coding, security, and gadgets.
export const CHANNELS: ChannelConfig[] = [
  // Culture, Artists & Entertainment x Tech
  { channelId: "UCftwRNsjfRo08xYE31tkiyw", name: "WIRED", slug: "wired", categorySlug: "builder-breakdowns", avenue: "Culture, Artists & Entertainment", tagline: "Actors, musicians, viral celebrity Tech Support, and culture-defining tech interviews" },
  { channelId: "UCsEukrAd64fqA7FjwkmZ_Dw", name: "GQ", slug: "gq", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Artists, actors, athletes, and iconic everyday tech & luxury gear essentials" },
  { channelId: "UCIsbLox_y9dCIMLd8tdC6qg", name: "Vanity Fair", slug: "vanity-fair", categorySlug: "builder-breakdowns", avenue: "Culture, Artists & Entertainment", tagline: "Hollywood actors, directors, cinema VFX craft, and entertainment scene breakdowns" },
  { channelId: "UCE_--R1P5-kfBzHTca0dsnw", name: "Complex", slug: "complex", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Hip-hop artists, streetwear, sneakers, gaming, and youth digital culture drops" },
  { channelId: "UC4eYXhJI4-7wSWc8UNRwD4A", name: "NPR Music", slug: "npr-music", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Tiny Desk sessions, live studio audio craft, and breakout artist performances" },
  { channelId: "UCMiJRAwDNSNzuYeN2uWa0pA", name: "Mrwhosetheboss", slug: "mrwhosetheboss", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Viral mainstream tech stunts, futuristic gadgets, and luxury hardware drops" },
  { channelId: "UCddiUEpeqJcYeBxX1IVBKvQ", name: "The Verge", slug: "the-verge", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Breaking consumer tech, EVs, streaming culture, and mainstream hardware shifts" },
  { channelId: "UCKy1dAqELo0zrOtPkf0eTMw", name: "IGN", slug: "ign", categorySlug: "tool-premieres", avenue: "Culture, Artists & Entertainment", tagline: "Gaming premieres, movie trailers, VR headsets, and entertainment tech" },

  // AI & Frontier Labs
  { channelId: "UCXZCJLdBC09xxGZ6gcdrc6A", name: "OpenAI", slug: "openai", categorySlug: "tool-premieres", avenue: "AI & Frontier Labs", tagline: "Frontier model drops, agent demos, and live AI announcements" },
  { channelId: "UCHuiy8bXnmK5nisYHUd1J5g", name: "NVIDIA", slug: "nvidia", categorySlug: "tool-premieres", avenue: "AI & Frontier Labs", tagline: "GPU breakthroughs, robotics simulation, and physical AI keynotes" },
  { channelId: "UCbfYPyITQ-7l4upoX8nvctg", name: "Two Minute Papers", slug: "two-minute-papers", categorySlug: "ai-fails", avenue: "AI & Frontier Labs", tagline: "Breaking AI research demos, frontier model breakthroughs, and wild edge cases" },
  { channelId: "UCNJ1Ymd5yFuUPtn21xtRbbw", name: "AI Explained", slug: "ai-explained", categorySlug: "ai-fails", avenue: "AI & Frontier Labs", tagline: "Fast-moving AI benchmarks, agent chaos, and frontier model stress tests" },
  { channelId: "UCYO_jab_esuFRV4b17AJtAw", name: "3Blue1Brown", slug: "3blue1brown", categorySlug: "ai-fails", avenue: "AI & Frontier Labs", tagline: "Visual breakdowns of neural networks, transformers, and math internals" },

  // Robotics & Engineering
  { channelId: "UC7vVhkEfw4nOGp8TyDk7RcQ", name: "Boston Dynamics", slug: "boston-dynamics", categorySlug: "ai-fails", avenue: "Robotics & Engineering", tagline: "Humanoid Atlas stunts, Spot deployments, and real-world robotics demos" },
  { channelId: "UCj1VqrHhDte54oLgPG4xpuQ", name: "Stuff Made Here", slug: "stuff-made-here", categorySlug: "builder-breakdowns", avenue: "Robotics & Engineering", tagline: "Over-engineered robotic inventions, CNC builds, and wild prototypes" },
  { channelId: "UCHnyfMqiRRG1u-2MsSQLbXA", name: "Veritasium", slug: "veritasium", categorySlug: "builder-breakdowns", avenue: "Robotics & Engineering", tagline: "Deep science, breakthrough physics, and engineering deep dives" },
  { channelId: "UCsXVk37bltHxD1rDPwtNM8Q", name: "Kurzgesagt", slug: "kurzgesagt", categorySlug: "builder-breakdowns", avenue: "Robotics & Engineering", tagline: "Future tech, space systems, and high-stakes civilization science" },
  { channelId: "UCSpFnDQr88xCZ80N-X7t0nQ", name: "Corridor Crew", slug: "corridor-crew", categorySlug: "ai-fails", avenue: "Robotics & Engineering", tagline: "VFX, generative AI video experiments, and creative tech stunts" },

  // Startups & Founders
  { channelId: "UCcefcZRL2oaA_uBNeo5UOWg", name: "Y Combinator", slug: "y-combinator", categorySlug: "builder-breakdowns", avenue: "Startups & Founders", tagline: "Startup launches, founder stories, AI company breakdowns, and pitch teardowns" },
  { channelId: "UC4QZ_LsYcvcq7qOsOhpAX4A", name: "ColdFusion", slug: "coldfusion", categorySlug: "builder-breakdowns", avenue: "Startups & Founders", tagline: "Big tech rivalries, startup meltdowns, and silicon industry documentaries" },
  { channelId: "UCbRP3c757lWg9M-U7TyEkXA", name: "Theo - t3.gg", slug: "theo-t3gg", categorySlug: "builder-breakdowns", avenue: "Startups & Founders", tagline: "Builder breakdowns, framework wars, and startup architecture post-mortems" },

  // Hardware & Space
  { channelId: "UC6uKrU_WqJ1R2HMTY3LIx5Q", name: "Everyday Astronaut", slug: "everyday-astronaut", categorySlug: "tool-premieres", avenue: "Hardware & Space", tagline: "Orbital rocket launches, aerospace hardware tours, and engine tests" },
  { channelId: "UCXuqSBlHAE6Xw-yeJA0Tunw", name: "Linus Tech Tips", slug: "linus-tech-tips", categorySlug: "builder-breakdowns", avenue: "Hardware & Space", tagline: "Apartment server racks, extreme GPU rigs, and hardware chaos" },
  { channelId: "UCR-DXc1voovS8nhAvccRZhg", name: "Jeff Geerling", slug: "jeff-geerling", categorySlug: "builder-breakdowns", avenue: "Hardware & Space", tagline: "DIY GPU clusters, Raspberry Pi racks, and hardware underground builds" },
  { channelId: "UCS0N5baNlQWJCUrhCEo8WlA", name: "Ben Eater", slug: "ben-eater", categorySlug: "terminal-speedruns", avenue: "Hardware & Space", tagline: "Breadboard CPUs, bare-metal electronics, and networking from scratch" },

  // Coding & Security
  { channelId: "UCsBjURrPoezykLs9EqgamOA", name: "Fireship", slug: "fireship", categorySlug: "tool-premieres", avenue: "Coding & Security", tagline: "High-intensity code reports and developer tool drops in 100 seconds" },
  { channelId: "UCUyeluBRhGPCW4rPe_UvBZQ", name: "ThePrimeTime", slug: "theprimetime", categorySlug: "terminal-speedruns", avenue: "Coding & Security", tagline: "Unfiltered terminal workflows, Vim velocity, and engineering reality checks" },
  { channelId: "UC9x0AN7BWHpCDHSm9NiJFJQ", name: "NetworkChuck", slug: "networkchuck", categorySlug: "terminal-speedruns", avenue: "Coding & Security", tagline: "CLI stunts, homelab security builds, and rapid-fire infrastructure hacks" },
  { channelId: "UC9-y-6csu5WGm29I7JiwpnA", name: "Computerphile", slug: "computerphile", categorySlug: "terminal-speedruns", avenue: "Coding & Security", tagline: "Deep systems internals, security exploits, and low-level engineering" },

  // Gadgets & Drops
  { channelId: "UCBJycsmduvYEL83R_U4JriQ", name: "Marques Brownlee", slug: "mkbhd", categorySlug: "tool-premieres", avenue: "Gadgets & Drops", tagline: "Flagship hardware premieres and first-look tech drops" },
  { channelId: "UCVYamHliCI9rw1tHR1xbkfw", name: "Dave2D", slug: "dave2d", categorySlug: "tool-premieres", avenue: "Gadgets & Drops", tagline: "Clean laptop, mobile silicon, and flagship device teardowns" },
];

const PILLAR_RULES: ReadonlyArray<{ slug: TechCategorySlug; pattern: RegExp }> = [
  {
    slug: "ai-fails",
    pattern: /\b(ai|llm|gpt|claude|gemini|grok|agent|robot|robotics|humanoid|atlas|drone|autonomous|bot|hallucinat|prompt injection|deepfake|openai|anthropic|benchmark|neural|model)\b/i,
  },
  {
    slug: "terminal-speedruns",
    pattern: /\b(vim|neovim|tmux|terminal|bash|zsh|cli|speedrun|linux|kernel|assembly|rust|exploit|hack|ctf|reverse engineer|git|docker|kubernetes|ssh|breadboard|cpu|zero[- ]day|cybersecurity)\b/i,
  },
  {
    slug: "tool-premieres",
    pattern: /\b(release|launch|premiere|new tool|first look|hands[- ]on|review|unbox|announce|v\d+\.\d+|framework|sdk|ide|cursor|copilot|hardware drop|keynote|starship|blackwell|iphone|macbook|chip|trailer|tiny desk|music video|album|sneaker|essentials|concert|vr|console|game)\b/i,
  },
  {
    slug: "builder-breakdowns",
    pattern: /\b(post[- ]mortem|drama|startup|founder|yc|y combinator|fundrais|pitch|valuation|outage|incident|server rack|homelab|cluster|gpu|built|architecture|breakdown|why .+ failed|roast|engineering|scene|director|actor|artist|interview|vfx|behind the scenes|tech support|career)\b/i,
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

/** Strict SSRF-safe YouTube video ID extractor from youtube.com / youtu.be URLs. */
export function extractYouTubeIdFromUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (VALID_VIDEO_ID.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  if (host === "youtu.be") {
    const id = parsed.pathname.slice(1).split("/")[0] ?? "";
    return VALID_VIDEO_ID.test(id) ? id : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = parsed.searchParams.get("v");
    if (v && VALID_VIDEO_ID.test(v)) return v;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && ["shorts", "embed", "live"].includes(parts[0]!)) {
      const id = parts[1]!;
      return VALID_VIDEO_ID.test(id) ? id : null;
    }
  }
  return null;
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

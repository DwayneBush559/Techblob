// Pure multi-source viral tech video discovery (zero API key required).
// Pulls trending YouTube video drops from Hacker News Top Stories + Show HN
// via the official Firebase HN API and verifies embeddability via YouTube oEmbed.
// Strictly SSRF-locked to hacker-news.firebaseio.com and www.youtube.com/oembed.

import type { TechCategorySlug } from "./youtube-feed";

export interface ViralVideoCandidate {
  videoId: string;
  title: string;
  authorName: string;
  thumbnailUrl: string;
  publishedAt: Date;
  categorySlug: TechCategorySlug;
  sourceLabel: "Hacker News" | "Show HN";
  score: number;
}

interface HnItem {
  id?: number;
  type?: string;
  title?: string;
  url?: string;
  time?: number;
  score?: number;
  dead?: boolean;
  deleted?: boolean;
}

interface OEmbedResponse {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

const HN_API_BASE = "https://hacker-news.firebaseio.com/v0";
const VALID_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_STORIES_PER_FEED = 25;
const MAX_VIDEOS_PER_RUN = 12;

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 500) return null;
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

function classifyTitle(title: string, fallback: TechCategorySlug): TechCategorySlug {
  if (/\b(ai|llm|gpt|claude|gemini|grok|agent|robot|robotics|humanoid|drone|autonomous|openai|anthropic|neural|model)\b/i.test(title)) {
    return "ai-fails";
  }
  if (/\b(vim|neovim|tmux|terminal|bash|cli|speedrun|linux|kernel|assembly|rust|exploit|hack|reverse engineer|breadboard|cpu)\b/i.test(title)) {
    return "terminal-speedruns";
  }
  if (/\b(show hn|release|launch|premiere|new tool|first look|v\d+\.\d+|framework|sdk|ide|starship|chip|keynote)\b/i.test(title)) {
    return "tool-premieres";
  }
  return fallback;
}

function sanitizeThumbnail(raw: string | undefined, videoId: string): string {
  const fallback = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" &&
      (parsed.hostname === "i.ytimg.com" || /^i\d\.ytimg\.com$/.test(parsed.hostname))
    ) {
      return parsed.toString();
    }
  } catch {
    // Use canonical YouTube thumbnail host.
  }
  return fallback;
}

export interface FetchHnOptions {
  fetchImpl?: typeof fetch;
  maxStoriesPerFeed?: number;
  maxVideos?: number;
  timeoutMs?: number;
  deadlineMs?: number;
}

const CONCURRENCY = 8;

/**
 * Fetches Top Stories and Show HN from Hacker News in bounded concurrent batches
 * under a strict overall wall-clock deadline, extracts verified YouTube tech/AI/
 * robotics/startup video launches, and classifies each into one of TechBlob's
 * four canonical PRD-023 pillars. Never throws — degrades cleanly.
 */
export async function fetchHackerNewsYouTubeDrops(
  opts: FetchHnOptions = {},
): Promise<ViralVideoCandidate[]> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const maxPerFeed = Math.min(Math.max(opts.maxStoriesPerFeed ?? MAX_STORIES_PER_FEED, 1), 60);
  const maxVideos = Math.min(Math.max(opts.maxVideos ?? MAX_VIDEOS_PER_RUN, 1), 25);
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 3_500, 100), 10_000);
  const deadline = Date.now() + Math.min(Math.max(opts.deadlineMs ?? 15_000, 200), 30_000);

  const budgetFor = () => Math.min(timeoutMs, Math.max(deadline - Date.now(), 0));

  async function fetchIds(endpoint: "topstories" | "showstories"): Promise<number[]> {
    const remaining = budgetFor();
    if (remaining <= 50) return [];
    try {
      const res = await fetchFn(`${HN_API_BASE}/${endpoint}.json`, {
        redirect: "error",
        signal: AbortSignal.timeout(remaining),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as unknown;
      if (!Array.isArray(data)) return [];
      return data
        .filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0)
        .slice(0, maxPerFeed);
    } catch {
      return [];
    }
  }

  const [topIds, showIds] = await Promise.all([fetchIds("topstories"), fetchIds("showstories")]);
  const showSet = new Set(showIds);
  const uniqueIds = [...new Set([...showIds, ...topIds])];

  const seenVideoIds = new Set<string>();
  const results: ViralVideoCandidate[] = [];

  for (let start = 0; start < uniqueIds.length && results.length < maxVideos; start += CONCURRENCY) {
    if (budgetFor() <= 50) break;
    const batch = uniqueIds.slice(start, start + CONCURRENCY);

    const settled = await Promise.allSettled(
      batch.map(async (id): Promise<ViralVideoCandidate | null> => {
        const remItem = budgetFor();
        if (remItem <= 50) return null;
        let item: HnItem | null = null;
        try {
          const res = await fetchFn(`${HN_API_BASE}/item/${id}.json`, {
            redirect: "error",
            signal: AbortSignal.timeout(remItem),
          });
          if (!res.ok) return null;
          item = (await res.json()) as HnItem;
        } catch {
          return null;
        }

        if (
          !item ||
          item.dead ||
          item.deleted ||
          item.type !== "story" ||
          typeof item.url !== "string" ||
          typeof item.title !== "string"
        ) {
          return null;
        }

        const videoId = extractYouTubeId(item.url);
        if (!videoId) return null;

        const remOembed = budgetFor();
        if (remOembed <= 50) return null;
        let oembed: OEmbedResponse | null = null;
        try {
          const res = await fetchFn(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(
              `https://www.youtube.com/watch?v=${videoId}`,
            )}&format=json`,
            {
              redirect: "error",
              signal: AbortSignal.timeout(remOembed),
            },
          );
          if (!res.ok) return null;
          oembed = (await res.json()) as OEmbedResponse;
        } catch {
          return null;
        }

        if (typeof oembed?.title !== "string" || !oembed.title.trim()) return null;

        const isShowHn = showSet.has(id) || /^show hn:/i.test(item.title);
        const title = oembed.title.trim().slice(0, 200);
        const author =
          typeof oembed.author_name === "string" && oembed.author_name.trim()
            ? oembed.author_name.trim().slice(0, 120)
            : isShowHn
              ? "Show HN Builder"
              : "Hacker News";
        const publishedAt =
          typeof item.time === "number" && Number.isFinite(item.time)
            ? new Date(item.time * 1000)
            : new Date();

        return {
          videoId,
          title,
          authorName: author,
          thumbnailUrl: sanitizeThumbnail(
            typeof oembed.thumbnail_url === "string" ? oembed.thumbnail_url : undefined,
            videoId,
          ),
          publishedAt,
          categorySlug: classifyTitle(
            `${item.title} ${title}`,
            isShowHn ? "tool-premieres" : "builder-breakdowns",
          ),
          sourceLabel: isShowHn ? "Show HN" : "Hacker News",
          score: typeof item.score === "number" && Number.isFinite(item.score) ? item.score : 0,
        };
      }),
    );

    for (const outcome of settled) {
      if (results.length >= maxVideos) break;
      if (outcome.status !== "fulfilled" || !outcome.value) continue;
      if (seenVideoIds.has(outcome.value.videoId)) continue;
      seenVideoIds.add(outcome.value.videoId);
      results.push(outcome.value);
    }
  }

  return results;
}

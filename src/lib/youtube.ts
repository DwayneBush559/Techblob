import { prisma } from "@/lib/prisma";
import { createHash } from "node:crypto";
import { TECH_CATEGORIES } from "@/lib/techblob";
import {
  buildChannelFeedUrl,
  CHANNELS,
  classifyTechVideoPillar,
  MAX_FEED_BYTES,
  parseFeed,
  slugify,
  type FeedEntry,
  type TechCategorySlug,
} from "./youtube-feed";
import { fetchHackerNewsYouTubeDrops } from "./viral-sources";
import { fetchAllMultiPlatformDrops, type MultiPlatformDrop } from "./multiplatform-sources";

export {
  buildChannelFeedUrl,
  CHANNELS,
  classifyTechVideoPillar,
  extractYouTubeIdFromUrl,
  parseFeed,
  slugify,
  type ChannelConfig,
  type FeedEntry,
  type TechAvenue,
  type TechCategorySlug,
} from "./youtube-feed";

export interface IngestResult {
  channelsFetched: number;
  channelsFailed: number;
  hnCandidatesFound: number;
  multiPlatformFound: number;
  created: number;
  updated: number;
  seen: number;
  byCategory: Record<TechCategorySlug, number>;
}

/**
 * Pull all 31 all-tech + culture/entertainment YouTube channel Atom feeds,
 * non-YouTube multi-platform feeds (Vimeo, Dailymotion, PeerTube/TILvids, NASA
 * direct MP4s), and live Hacker News Top/Show HN drops into TechBlob's four
 * canonical PRD-023 categories. Safe to run on hourly/daily cron schedules.
 */
export async function ingestYouTubeVideos(): Promise<IngestResult> {
  const categories = new Map<TechCategorySlug, string>();
  for (const [sortOrder, c] of TECH_CATEGORIES.entries()) {
    const cat = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, sortOrder },
      create: { slug: c.slug, name: c.name, sortOrder },
    });
    categories.set(c.slug, cat.id);
  }

  const system = await prisma.user.upsert({
    where: { email: "ingest@techblob.system" },
    update: {},
    create: {
      email: "ingest@techblob.system",
      username: "techblob",
      passwordHash: createHash("sha256").update("system-account-no-login").digest("hex"),
      role: "ADMIN",
    },
  });

  const result: IngestResult = {
    channelsFetched: 0,
    channelsFailed: 0,
    hnCandidatesFound: 0,
    multiPlatformFound: 0,
    created: 0,
    updated: 0,
    seen: 0,
    byCategory: {
      "ai-fails": 0,
      "terminal-speedruns": 0,
      "tool-premieres": 0,
      "builder-breakdowns": 0,
    },
  };

  async function upsertYouTubeDrop(drop: {
    videoId: string;
    title: string;
    description: string | null;
    thumbnailUrl: string;
    authorName: string;
    publishedAt: Date;
    categorySlug: TechCategorySlug;
  }) {
    result.seen++;
    const categoryId = categories.get(drop.categorySlug) ?? null;

    try {
      const existing = await prisma.video.findUnique({
        where: {
          sourceType_externalId: { sourceType: "YOUTUBE", externalId: drop.videoId },
        },
        select: { id: true },
      });

      if (existing) {
        await prisma.video.update({
          where: { id: existing.id },
          data: {
            title: drop.title,
            thumbnailUrl: drop.thumbnailUrl,
            categoryId,
          },
        });
        result.updated++;
        result.byCategory[drop.categorySlug]++;
        return;
      }

      await prisma.video.create({
        data: {
          sourceType: "YOUTUBE",
          externalId: drop.videoId,
          sourceKey: `youtube/${drop.videoId}`,
          slug: slugify(drop.title, drop.videoId),
          title: drop.title,
          description: drop.description,
          thumbnailUrl: drop.thumbnailUrl,
          authorName: drop.authorName,
          status: "APPROVED",
          publishedAt: drop.publishedAt,
          viewCount: BigInt(0),
          uploaderId: system.id,
          categoryId,
        },
      });
      result.created++;
      result.byCategory[drop.categorySlug]++;
    } catch (err) {
      console.error(`[ingest] upsert failed for ${drop.videoId}`, err);
    }
  }

  const OVERALL_BUDGET_MS = 45_000;
  const CHANNEL_BATCH_SIZE = 6;
  const runDeadline = Date.now() + OVERALL_BUDGET_MS;

  // 1. All 23 verified all-tech YouTube Atom RSS channels fetched in bounded concurrent batches.
  for (let start = 0; start < CHANNELS.length; start += CHANNEL_BATCH_SIZE) {
    const remainingMs = runDeadline - Date.now();
    if (remainingMs <= 12_000) break; // reserve time for DB upserts + Hacker News discovery
    const batch = CHANNELS.slice(start, start + CHANNEL_BATCH_SIZE);

    const fetched = await Promise.allSettled(
      batch.map(async (channel) => {
        const feedUrl = buildChannelFeedUrl(channel.channelId);
        const res = await fetch(feedUrl, {
          signal: AbortSignal.timeout(Math.min(5_000, Math.max(remainingMs - 1_000, 500))),
          redirect: "error",
          headers: { "user-agent": "techblob-ingest/2.0 (+info@kavarollc.com)" },
        });
        if (!res.ok) throw new Error(`feed returned ${res.status}`);
        const xml = await res.text();
        if (xml.length > MAX_FEED_BYTES) throw new Error("feed exceeded size limit");
        return { channel, entries: parseFeed(xml) };
      }),
    );

    for (const outcome of fetched) {
      if (outcome.status !== "fulfilled") {
        console.error("[ingest] channel fetch failed", outcome.reason);
        result.channelsFailed++;
        continue;
      }
      result.channelsFetched++;
      const { channel, entries } = outcome.value;
      for (const entry of entries) {
        if (Date.now() >= runDeadline - 8_000) break;
        const categorySlug = classifyTechVideoPillar(entry.title, entry.description, channel.categorySlug);
        await upsertYouTubeDrop({
          videoId: entry.videoId,
          title: entry.title,
          description: entry.description || null,
          thumbnailUrl: entry.thumbnailUrl,
          authorName: channel.name,
          publishedAt: entry.publishedAt,
          categorySlug,
        });
      }
    }
  }

  async function upsertMultiPlatformDrop(drop: MultiPlatformDrop) {
    result.seen++;
    const categoryId = categories.get(drop.categorySlug) ?? null;
    const sourceKey = `${drop.sourceType.toLowerCase()}/${drop.externalId}`;

    try {
      const existing = await prisma.video.findUnique({
        where: {
          sourceType_externalId: { sourceType: drop.sourceType, externalId: drop.externalId },
        },
        select: { id: true },
      });

      if (existing) {
        await prisma.video.update({
          where: { id: existing.id },
          data: {
            title: drop.title,
            thumbnailUrl: drop.thumbnailUrl,
            categoryId,
          },
        });
        result.updated++;
        result.byCategory[drop.categorySlug]++;
        return;
      }

      const slugHash = createHash("sha256").update(sourceKey).digest("hex").slice(0, 8);
      const created = await prisma.video.create({
        data: {
          sourceType: drop.sourceType,
          externalId: drop.externalId,
          sourceKey,
          slug: slugify(drop.title, slugHash),
          title: drop.title,
          description: drop.description,
          thumbnailUrl: drop.thumbnailUrl,
          durationSec: drop.durationSec,
          authorName: drop.authorName,
          status: "APPROVED",
          publishedAt: drop.publishedAt,
          viewCount: BigInt(0),
          uploaderId: system.id,
          categoryId,
        },
      });

      if (drop.sourceType === "UPLOAD" && drop.directMp4Url) {
        await prisma.videoRendition.create({
          data: {
            videoId: created.id,
            resolution: "P720",
            url: drop.directMp4Url,
            mimeType: "video/mp4",
            bitrateKbps: 2_500,
            fileSizeB: BigInt(0),
          },
        });
      }

      result.created++;
      result.byCategory[drop.categorySlug]++;
    } catch (err) {
      console.error(`[ingest] multi-platform upsert failed for ${sourceKey}`, err);
    }
  }

  // 2. Non-YouTube multi-platform sources (Vimeo, Dailymotion, PeerTube/TILvids, NASA direct MP4s).
  const mpBudgetMs = Math.max(runDeadline - Date.now() - 4_000, 0);
  const mpDrops =
    mpBudgetMs >= 1_500
      ? await fetchAllMultiPlatformDrops(fetch, Math.min(mpBudgetMs, 7_000)).catch(() => [])
      : [];
  result.multiPlatformFound = mpDrops.length;
  for (const drop of mpDrops) {
    if (Date.now() >= runDeadline - 2_000) break;
    await upsertMultiPlatformDrop(drop);
  }

  // 3. Live Hacker News Top Stories + Show HN viral video drops within remaining cron budget.
  const hnBudgetMs = Math.max(runDeadline - Date.now() - 1_500, 0);
  const hnDrops =
    hnBudgetMs >= 500
      ? await fetchHackerNewsYouTubeDrops({ deadlineMs: Math.min(hnBudgetMs, 8_000) }).catch(() => [])
      : [];
  result.hnCandidatesFound = hnDrops.length;
  for (const drop of hnDrops) {
    if (Date.now() >= runDeadline) break;
    await upsertYouTubeDrop({
      videoId: drop.videoId,
      title: drop.title,
      description: `Discovered via ${drop.sourceLabel} (${drop.score} pts).`,
      thumbnailUrl: drop.thumbnailUrl,
      authorName: drop.authorName,
      publishedAt: drop.publishedAt,
      categorySlug: drop.categorySlug,
    });
  }

  return result;
}

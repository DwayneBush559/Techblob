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

export {
  buildChannelFeedUrl,
  CHANNELS,
  classifyTechVideoPillar,
  parseFeed,
  slugify,
  type ChannelConfig,
  type FeedEntry,
  type TechCategorySlug,
} from "./youtube-feed";

export interface IngestResult {
  channelsFetched: number;
  channelsFailed: number;
  created: number;
  updated: number;
  seen: number;
  byCategory: Record<TechCategorySlug, number>;
}

/**
 * Pull all configured channel Atom feeds and upsert new videos as APPROVED
 * directly into TechBlob's four canonical PRD-023 categories.
 * Idempotent: (sourceType, externalId) is unique; existing rows refresh
 * metadata and category routing without touching our own view counters.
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

  for (const channel of CHANNELS) {
    let entries: FeedEntry[];
    try {
      const feedUrl = buildChannelFeedUrl(channel.channelId);
      const res = await fetch(feedUrl, {
        signal: AbortSignal.timeout(5_000),
        redirect: "error",
        headers: { "user-agent": "techblob-ingest/2.0 (+info@kavarollc.com)" },
      });
      if (!res.ok) throw new Error(`feed returned ${res.status}`);
      const xml = await res.text();
      if (xml.length > MAX_FEED_BYTES) throw new Error("feed exceeded size limit");
      entries = parseFeed(xml);
      result.channelsFetched++;
    } catch (err) {
      console.error(`[ingest] channel ${channel.name} failed`, err);
      result.channelsFailed++;
      continue;
    }

    for (const entry of entries) {
      result.seen++;
      const categorySlug = classifyTechVideoPillar(entry.title, entry.description, channel.categorySlug);
      const categoryId = categories.get(categorySlug) ?? null;

      try {
        const existing = await prisma.video.findUnique({
          where: {
            sourceType_externalId: { sourceType: "YOUTUBE", externalId: entry.videoId },
          },
          select: { id: true },
        });

        if (existing) {
          await prisma.video.update({
            where: { id: existing.id },
            data: {
              title: entry.title,
              thumbnailUrl: entry.thumbnailUrl,
              categoryId,
            },
          });
          result.updated++;
          result.byCategory[categorySlug]++;
          continue;
        }

        await prisma.video.create({
          data: {
            sourceType: "YOUTUBE",
            externalId: entry.videoId,
            sourceKey: `youtube/${entry.videoId}`,
            slug: slugify(entry.title, entry.videoId),
            title: entry.title,
            description: entry.description || null,
            thumbnailUrl: entry.thumbnailUrl,
            authorName: channel.name,
            status: "APPROVED",
            publishedAt: entry.publishedAt,
            viewCount: BigInt(0),
            uploaderId: system.id,
            categoryId,
          },
        });
        result.created++;
        result.byCategory[categorySlug]++;
      } catch (err) {
        console.error(`[ingest] upsert failed for ${entry.videoId}`, err);
      }
    }
  }

  return result;
}

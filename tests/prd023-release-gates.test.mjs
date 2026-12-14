import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VAST_ALLOWED_HOSTS,
  isAllowedAdTagUrl,
  isSafeAdUrl,
  parseBookedCampaignsJson,
  parseVastXml,
  resolvePrerollAd,
} from "../src/lib/ads.ts";
import {
  buildAdsTxtContent,
  getAdRevenueStackStatus,
  parseAdSenseClient,
  resolveDisplaySlotConfig,
} from "../src/lib/ad-network.ts";
import { PreviewRedis } from "../src/lib/preview-redis.ts";
import { TECH_CATEGORIES } from "../src/lib/techblob.ts";
import { TechblobVideoEngine } from "../src/lib/video-engine.ts";
import {
  buildChannelFeedUrl,
  CHANNELS,
  classifyTechVideoPillar,
  extractYouTubeIdFromUrl,
  parseFeed,
} from "../src/lib/youtube-feed.ts";
import { fetchHackerNewsYouTubeDrops } from "../src/lib/viral-sources.ts";
import {
  buildExternalEmbedSpec,
  fetchDailymotionDrops,
  fetchNasaDirectMp4Drops,
  fetchPeerTubeDrops,
  MULTIPLATFORM_SOURCES,
  parseVimeoRssXml,
} from "../src/lib/multiplatform-sources.ts";
import { groupVideosByDropDay } from "../src/lib/daily-groups.ts";

test("PRD-023 GATE 1: 10,000 view beacons buffer in Redis and flush atomically with zero lost deltas", async () => {
  const redis = new PreviewRedis();
  const totalBeacons = 10_000;
  const videoIds = ["vid_ai_01", "vid_term_02", "vid_prem_03", "vid_build_04"];

  for (let i = 0; i < totalBeacons; i++) {
    const vid = videoIds[i % videoIds.length];
    await redis.hincrby("views:pending", vid, 1);
  }

  // Atomic RENAME snapshot before SQL batch update
  await redis.rename("views:pending", "views:flushing");
  const snapshot = await redis.hgetall("views:flushing");

  let summed = 0;
  for (const vid of videoIds) {
    const count = Number(snapshot[vid] ?? "0");
    assert.equal(count, 2500, `Expected 2,500 buffered views for ${vid}`);
    summed += count;
  }
  assert.equal(summed, totalBeacons);

  // Verify SQL batch flusher contract produces exact atomic UPDATE ... FROM (VALUES ...)
  const engine = new TechblobVideoEngine();
  for (let i = 0; i < 200; i++) {
    await engine.recordViewBeacon(videoIds[i % videoIds.length]);
  }
  const flush = await engine.flushViewsToPostgresQuery();
  assert.ok(flush);
  assert.equal(flush.totalDeltas, 200);
  assert.match(flush.sql, /UPDATE videos AS target SET view_count = target\.view_count \+ v\.delta/);
});

test("PRD-023 GATE 2: S3/R2 presigned upload contract enforces size bounds and direct-to-bucket bypass", () => {
  const engine = new TechblobVideoEngine();
  const contract = engine.generatePresignedUpload({
    uploaderId: "usr_builder_01",
    filename: "gpu_rack_build.mp4",
    mimeType: "video/mp4",
    byteSize: 48_000_000,
  });
  assert.ok(contract.uploadUrl.startsWith("https://"));
  assert.ok(contract.storageKey.includes("gpu_rack_build.mp4"));
  assert.equal(contract.expiresInSeconds, 900);
  assert.equal(contract.headers["Content-Type"], "video/mp4");
  assert.equal(contract.headers["Content-Length"], "48000000");

  assert.throws(() =>
    engine.generatePresignedUpload({
      uploaderId: "usr_builder_01",
      filename: "huge.mp4",
      mimeType: "video/mp4",
      byteSize: 2_000_000_000,
    }),
  );
  assert.throws(() =>
    engine.generatePresignedUpload({
      uploaderId: "usr_builder_01",
      filename: "script.html",
      mimeType: "text/html",
      byteSize: 1024,
    }),
  );
});

test("PRD-023 GATE 3: VAST 4.0 / VMAP parser blocks XXE & SSRF and degrades cleanly to null on timeout", async () => {
  // 1. SSRF / XSS URL hardening
  assert.equal(isSafeAdUrl("http://cdn.example.com/ad.mp4"), null);
  assert.equal(isSafeAdUrl("javascript:alert(1)"), null);
  assert.equal(isSafeAdUrl("https://169.254.169.254/latest/meta-data/"), null);
  assert.equal(isSafeAdUrl("https://127.0.0.1/internal"), null);
  assert.equal(isSafeAdUrl("https://10.0.0.5/ad.mp4"), null);
  assert.equal(isSafeAdUrl("https://user:pass@cdn.example.com/ad.mp4"), null);
  assert.equal(
    isSafeAdUrl("https://cdn.example.com/preroll.mp4"),
    "https://cdn.example.com/preroll.mp4",
  );
  assert.equal(
    isAllowedAdTagUrl("https://evil.example.com/vast.xml", DEFAULT_VAST_ALLOWED_HOSTS),
    null,
  );
  assert.ok(
    isAllowedAdTagUrl("https://pubads.g.doubleclick.net/gampad/ads?iu=/123", DEFAULT_VAST_ALLOWED_HOSTS),
  );

  // 2. XXE payload rejection
  const xxeXml = `<?xml version="1.0"?>
    <!DOCTYPE VAST [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
    <VAST version="4.0"><Ad id="1"><InLine><AdTitle>&xxe;</AdTitle></InLine></Ad></VAST>`;
  assert.deepEqual(parseVastXml(xxeXml), { kind: "empty" });

  // 3. Valid VAST 4.0 inline creative + wrapper resolution
  const vastWrapper = `<VAST version="4.0">
    <Ad id="wrap1"><Wrapper>
      <Impression><![CDATA[https://pubads.g.doubleclick.net/imp1]]></Impression>
      <VASTAdTagURI><![CDATA[https://vid.springserve.com/vast/inline]]></VASTAdTagURI>
    </Wrapper></Ad>
  </VAST>`;
  const vastInline = `<VAST version="4.0">
    <Ad id="dev-sponsor-1"><InLine>
      <AdSystem>SpringServe</AdSystem>
      <AdTitle>DevCloud GPU</AdTitle>
      <Impression><![CDATA[https://vid.springserve.com/imp2]]></Impression>
      <Creatives><Creative><Linear skipoffset="00:00:05">
        <Duration>00:00:15</Duration>
        <VideoClicks><ClickThrough><![CDATA[https://devcloud.example.com/start]]></ClickThrough></VideoClicks>
        <MediaFiles>
          <MediaFile delivery="progressive" type="video/mp4"><![CDATA[https://cdn.devcloud.example.com/spot.mp4]]></MediaFile>
        </MediaFiles>
      </Linear></Creative></Creatives>
    </InLine></Ad>
  </VAST>`;

  const mockFetch = async (url) => {
    const target = String(url);
    if (target.includes("doubleclick.net")) {
      return new Response(vastWrapper, { status: 200 });
    }
    if (target.includes("springserve.com")) {
      return new Response(vastInline, { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };

  const resolved = await resolvePrerollAd("cvideo123", {
    vastTagUrl: "https://pubads.g.doubleclick.net/gampad/ads?iu=/techblob",
    fetchImpl: mockFetch,
  });
  assert.ok(resolved);
  assert.equal(resolved.advertiser, "DevCloud GPU");
  assert.equal(resolved.mediaUrl, "https://cdn.devcloud.example.com/spot.mp4");
  assert.equal(resolved.clickThroughUrl, "https://devcloud.example.com/start");
  assert.equal(resolved.durationSec, 15);
  assert.equal(resolved.skippableAfterSec, 5);
  assert.equal(resolved.impressionUrls?.length, 2);

  // 4. VMAP pre-roll wrapper extraction
  const vmap = `<vmap:VMAP version="1.0">
    <vmap:AdBreak timeOffset="start" breakType="linear">
      <vmap:AdSource><vmap:AdTagURI><![CDATA[https://vid.springserve.com/vast/inline]]></vmap:AdTagURI></vmap:AdSource>
    </vmap:AdBreak>
  </vmap:VMAP>`;
  const vmapParsed = parseVastXml(vmap);
  assert.equal(vmapParsed.kind, "wrapper");

  // 5. Timeout / broken ad server degrades cleanly to null without throwing
  const slowFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      const keepAlive = setTimeout(() => reject(new Error("fallback-timeout")), 500);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(keepAlive);
        reject(new Error("aborted"));
      });
    });
  const timedOut = await resolvePrerollAd("cvideo123", {
    vastTagUrl: "https://pubads.g.doubleclick.net/gampad/slow",
    deadlineMs: 60,
    fetchImpl: slowFetch,
  });
  assert.equal(timedOut, null);
});

test("Automated YouTube RSS seeding maps all 31 culture & all-tech channels strictly to PRD-023 categories & classifies viral clips", () => {
  const validSlugs = new Set(TECH_CATEGORIES.map((c) => c.slug));
  assert.equal(CHANNELS.length, 31, "Expected 31 verified culture + all-tech YouTube RSS channels");
  const avenues = new Set(CHANNELS.map((c) => c.avenue));
  assert.equal(avenues.size, 7, "Expected all 7 avenues (Culture/Artists/Entertainment, AI, Robotics, Startups, Hardware/Space, Coding, Gadgets)");
  assert.ok(avenues.has("Culture, Artists & Entertainment"));
  for (const ch of CHANNELS) {
    assert.ok(validSlugs.has(ch.categorySlug), `${ch.name} mapped to invalid category ${ch.categorySlug}`);
    assert.match(buildChannelFeedUrl(ch.channelId), /^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=UC[A-Za-z0-9_-]{22}$/);
  }
  assert.throws(() => buildChannelFeedUrl("https://169.254.169.254/latest"));

  assert.equal(classifyTechVideoPillar("Humanoid Robot Atlas Backflips After AI Model Update"), "ai-fails");
  assert.equal(classifyTechVideoPillar("Neovim + tmux Terminal Speedrun in Rust Under 60 Seconds"), "terminal-speedruns");
  assert.equal(classifyTechVideoPillar("First Look: New Developer CLI Framework v2.0 Launch"), "tool-premieres");
  assert.equal(classifyTechVideoPillar("Y Combinator Startup Post-Mortem: DIY Apartment GPU Server Rack"), "builder-breakdowns");

  assert.equal(extractYouTubeIdFromUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(extractYouTubeIdFromUrl("https://youtu.be/dQw4w9WgXcQ?t=12"), "dQw4w9WgXcQ");
  assert.equal(extractYouTubeIdFromUrl("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(extractYouTubeIdFromUrl("https://evil-youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(extractYouTubeIdFromUrl("javascript:alert(1)"), null);

  const sampleAtom = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
      <entry>
        <yt:videoId>dQw4w9WgXcQ</yt:videoId>
        <title>Fireship &amp; AI Benchmark Chaos</title>
        <published>2026-12-12T18:00:00+00:00</published>
        <media:thumbnail url="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" />
        <media:description>Live breakdown of agent failures.</media:description>
        <media:statistics views="42000" />
      </entry>
      <entry>
        <yt:videoId>bad id!</yt:videoId>
        <title>Should be skipped</title>
        <published>2026-12-12T18:00:00+00:00</published>
      </entry>
    </feed>`;
  const entries = parseFeed(sampleAtom);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.title, "Fireship & AI Benchmark Chaos");
  assert.equal(entries[0]?.youtubeViews, 42000);

  // XXE blocked in RSS XML too
  assert.deepEqual(parseFeed("<!DOCTYPE feed [ <!ENTITY xxe SYSTEM 'file:///etc/passwd'> ]><feed/>"), []);
});

test("Hacker News multi-source viral video seeder extracts verified YouTube drops and degrades safely", async () => {
  const mockFetch = async (url) => {
    const target = String(url);
    if (target.endsWith("/showstories.json")) return new Response(JSON.stringify([101, 102]), { status: 200 });
    if (target.endsWith("/topstories.json")) return new Response(JSON.stringify([103]), { status: 200 });
    if (target.endsWith("/item/101.json")) {
      return new Response(
        JSON.stringify({ id: 101, type: "story", title: "Show HN: Open-source humanoid robot arm", url: "https://youtu.be/abc123XYZ89", time: 1797120000, score: 340 }),
        { status: 200 },
      );
    }
    if (target.endsWith("/item/102.json")) {
      return new Response(
        JSON.stringify({ id: 102, type: "story", title: "Regular blog article", url: "https://example.com/post", time: 1797120000, score: 50 }),
        { status: 200 },
      );
    }
    if (target.endsWith("/item/103.json")) {
      return new Response(
        JSON.stringify({ id: 103, type: "story", title: "Startup GPU cluster demo", url: "https://www.youtube.com/watch?v=def456UVW12", time: 1797110000, score: 210 }),
        { status: 200 },
      );
    }
    if (target.includes("youtube.com/oembed")) {
      return new Response(
        JSON.stringify({ title: "Verified Tech Demo Video", author_name: "OpenRoboticsLab", thumbnail_url: "https://i.ytimg.com/vi/abc123XYZ89/hqdefault.jpg" }),
        { status: 200 },
      );
    }
    return new Response("not found", { status: 404 });
  };

  const drops = await fetchHackerNewsYouTubeDrops({ fetchImpl: mockFetch, maxStoriesPerFeed: 5 });
  assert.equal(drops.length, 2);
  assert.equal(drops[0]?.videoId, "abc123XYZ89");
  assert.equal(drops[0]?.sourceLabel, "Show HN");
  assert.equal(drops[0]?.categorySlug, "ai-fails");
  assert.equal(drops[1]?.videoId, "def456UVW12");

  // Graceful empty array on complete upstream failure
  const empty = await fetchHackerNewsYouTubeDrops({
    fetchImpl: async () => {
      throw new Error("network down");
    },
  });
  assert.deepEqual(empty, []);
});

test("Daily drop wall groups videos into Today's Drops, Yesterday's Drops, and date-stamped sections", () => {
  const now = new Date("2026-12-13T18:00:00Z");
  const mk = (id, publishedAt) => ({
    id,
    slug: id,
    title: id,
    thumbnailUrl: null,
    durationSec: 30,
    viewCount: "10",
    publishedAt,
    categoryName: "AI Fails",
    uploaderName: "OpenAI",
  });
  const groups = groupVideosByDropDay(
    [
      mk("v1", "2026-12-13T15:00:00Z"),
      mk("v2", "2026-12-13T08:00:00Z"),
      mk("v3", "2026-12-12T20:00:00Z"),
      mk("v4", "2026-12-10T12:00:00Z"),
    ],
    now,
  );
  assert.equal(groups.length, 3);
  assert.equal(groups[0]?.label, "Today's Drops");
  assert.equal(groups[0]?.isToday, true);
  assert.equal(groups[0]?.items.length, 2);
  assert.equal(groups[1]?.label, "Yesterday's Drops");
  assert.equal(groups[2]?.dayKey, "2026-12-10");
});

test("Ad-revenue stack: IAB ads.txt builder, AdSense slot gating, direct-sold JSON, and VAST 4.0 quartile tracking", async () => {
  // 1. ads.txt auto-emits Google DIRECT record + custom GAM/SpringServe lines, rejects injection
  assert.equal(parseAdSenseClient("ca-pub-1234567890123456"), "ca-pub-1234567890123456");
  assert.equal(parseAdSenseClient("javascript:alert(1)"), null);
  const adsTxt = buildAdsTxtContent({
    NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
    ADS_TXT_LINES: "springserve.com, 98765, DIRECT; <script>evil</script>; magnite.com, 54321, RESELLER, 1234abcd",
  });
  assert.match(adsTxt, /google\.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0/);
  assert.match(adsTxt, /springserve\.com, 98765, DIRECT/);
  assert.match(adsTxt, /magnite\.com, 54321, RESELLER, 1234abcd/);
  assert.ok(!adsTxt.includes("<script>"));

  // 2. Display slots activate AdSense only when valid & not in preview mode; else house fallback
  assert.deepEqual(
    resolveDisplaySlotConfig("leaderboard", {
      NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
      NEXT_PUBLIC_AD_SLOT_LEADERBOARD: "1234567890",
    }),
    { provider: "adsense", client: "ca-pub-1234567890123456", slotId: "1234567890" },
  );
  assert.deepEqual(
    resolveDisplaySlotConfig("leaderboard", {
      TECHBLOB_PREVIEW: "1",
      NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
      NEXT_PUBLIC_AD_SLOT_LEADERBOARD: "1234567890",
    }),
    { provider: "house" },
  );
  const stackStatus = getAdRevenueStackStatus({
    NEXT_PUBLIC_ADSENSE_CLIENT: "ca-pub-1234567890123456",
    NEXT_PUBLIC_AD_SLOT_LEADERBOARD: "1234567890",
    VAST_TAG_URL: "https://pubads.g.doubleclick.net/gampad/ads",
  });
  assert.equal(stackStatus.adsenseConfigured, true);
  assert.equal(stackStatus.vastPrerollConfigured, true);
  assert.equal(stackStatus.adsTxtRecordsCount, 1);

  // 3. Direct-sold PREROLL_CAMPAIGNS_JSON parser rejects http/metadata URLs and accepts valid HTTPS
  const booked = parseBookedCampaignsJson(
    JSON.stringify([
      { id: "bad", advertiser: "Bad", mediaUrl: "http://127.0.0.1/x.mp4", clickThroughUrl: "https://example.com", durationSec: 10 },
      { id: "gpu-q4", advertiser: "CloudGPU", mediaUrl: "https://cdn.example.com/spot.mp4", clickThroughUrl: "https://cloudgpu.example.com", durationSec: 15, skippableAfterSec: 5 },
    ]),
  );
  assert.equal(booked.length, 1);
  assert.equal(booked[0]?.advertiser, "CloudGPU");

  // 4. VAST 4.0 quartile & skip tracking events parsed cleanly
  const vastWithQuartiles = `<VAST version="4.0"><Ad id="q1"><InLine>
    <AdTitle>DevInfra</AdTitle>
    <Creatives><Creative><Linear skipoffset="00:00:05">
      <Duration>00:00:15</Duration>
      <TrackingEvents>
        <Tracking event="start"><![CDATA[https://vid.springserve.com/t/start]]></Tracking>
        <Tracking event="firstQuartile"><![CDATA[https://vid.springserve.com/t/q1]]></Tracking>
        <Tracking event="midpoint"><![CDATA[https://vid.springserve.com/t/q2]]></Tracking>
        <Tracking event="thirdQuartile"><![CDATA[https://vid.springserve.com/t/q3]]></Tracking>
        <Tracking event="complete"><![CDATA[https://vid.springserve.com/t/done]]></Tracking>
        <Tracking event="skip"><![CDATA[https://vid.springserve.com/t/skip]]></Tracking>
        <Tracking event="complete"><![CDATA[http://169.254.169.254/ssrf]]></Tracking>
      </TrackingEvents>
      <MediaFiles><MediaFile type="video/mp4"><![CDATA[https://cdn.example.com/ad.mp4]]></MediaFile></MediaFiles>
    </Linear></Creative></Creatives>
  </InLine></Ad></VAST>`;
  const parsed = parseVastXml(vastWithQuartiles);
  assert.equal(parsed.kind, "inline");
  if (parsed.kind === "inline") {
    assert.deepEqual(parsed.ad.trackingEvents?.start, ["https://vid.springserve.com/t/start"]);
    assert.deepEqual(parsed.ad.trackingEvents?.firstQuartile, ["https://vid.springserve.com/t/q1"]);
    assert.deepEqual(parsed.ad.trackingEvents?.midpoint, ["https://vid.springserve.com/t/q2"]);
    assert.deepEqual(parsed.ad.trackingEvents?.thirdQuartile, ["https://vid.springserve.com/t/q3"]);
    assert.deepEqual(parsed.ad.trackingEvents?.complete, ["https://vid.springserve.com/t/done"]);
    assert.deepEqual(parsed.ad.trackingEvents?.skip, ["https://vid.springserve.com/t/skip"]);
  }

  // 5. IPv6 SSRF guard blocks hex-normalized IPv4-mapped metadata/loopback & [::],
  //    while allowing legitimate fc*/fd* domain names (regression test for DEFECT-03)
  assert.equal(isSafeAdUrl("https://[::ffff:169.254.169.254]/latest/meta-data/"), null);
  assert.equal(isSafeAdUrl("https://[::ffff:127.0.0.1]/secret"), null);
  assert.equal(isSafeAdUrl("https://[::]/"), null);
  assert.equal(isSafeAdUrl("https://[::1]/"), null);
  assert.equal(isSafeAdUrl("https://[fc00::1]/ad.mp4"), null);
  assert.equal(isSafeAdUrl("https://[fe80::1]/ad.mp4"), null);
  assert.equal(isSafeAdUrl("https://fcdn.example.com/ad.mp4"), "https://fcdn.example.com/ad.mp4");
  assert.equal(isSafeAdUrl("https://fd.example.com/spot.mp4"), "https://fd.example.com/spot.mp4");
});

test("Multi-platform non-YouTube video sources: Vimeo, Dailymotion, PeerTube, NASA direct MP4s & strict embed guards", async () => {
  assert.ok(MULTIPLATFORM_SOURCES.length >= 5);

  // 1. Strict embed builder allows valid IDs and blocks XSS / injection attempts
  assert.equal(
    buildExternalEmbedSpec("VIMEO", "123456789")?.embedUrl,
    "https://player.vimeo.com/video/123456789?autoplay=1&dnt=1",
  );
  assert.equal(buildExternalEmbedSpec("VIMEO", "123?evil=1"), null);
  assert.equal(
    buildExternalEmbedSpec("DAILYMOTION", "xc56d9u")?.embedUrl,
    "https://geo.dailymotion.com/player.html?video=xc56d9u",
  );
  assert.equal(buildExternalEmbedSpec("DAILYMOTION", "../bad"), null);
  assert.equal(
    buildExternalEmbedSpec("PEERTUBE", "8e74eea4-1c09-439c-b23d-e8e0c075ee67")?.embedUrl,
    "https://tilvids.com/videos/embed/8e74eea4-1c09-439c-b23d-e8e0c075ee67?autoplay=1",
  );
  assert.equal(buildExternalEmbedSpec("PEERTUBE", "not-a-uuid"), null);

  // 2. Vimeo RSS parser blocks XXE and validates i.vimeocdn.com thumbnails
  assert.deepEqual(
    parseVimeoRssXml("<!DOCTYPE rss [<!ENTITY xxe SYSTEM 'file:///etc/passwd'>]><rss/>", "Vimeo"),
    [],
  );
  const vimeoItems = parseVimeoRssXml(
    `<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel><item>
        <title>AI Cinema Music Video Premiere</title>
        <link>https://vimeo.com/987654321</link>
        <dc:creator>Studio Artist</dc:creator>
        <pubDate>Sun, 13 Dec 2026 12:00:00 +0000</pubDate>
        <media:thumbnail url="https://i.vimeocdn.com/video/12345_640x360.jpg" />
      </item></channel>
    </rss>`,
    "Vimeo Staff Picks",
  );
  assert.equal(vimeoItems.length, 1);
  assert.equal(vimeoItems[0]?.sourceType, "VIMEO");
  assert.equal(vimeoItems[0]?.externalId, "987654321");
  assert.equal(vimeoItems[0]?.thumbnailUrl, "https://i.vimeocdn.com/video/12345_640x360.jpg");

  // 3. Dailymotion, PeerTube & NASA direct MP4 fetchers validate hosts and return playable assets
  const dm = await fetchDailymotionDrops(async () =>
    new Response(
      JSON.stringify({
        list: [
          {
            id: "xc56d9u",
            title: "Artists react to AI music studios",
            thumbnail_720_url: "https://s1.dmcdn.net/v/test/x720",
            "owner.screenname": "TechCulture",
            created_time: 1797120000,
            duration: 185,
          },
          { id: "bad/id", title: "Injected" },
        ],
      }),
      { status: 200 },
    ),
  );
  assert.equal(dm.length, 1);
  assert.equal(dm[0]?.sourceType, "DAILYMOTION");

  const pt = await fetchPeerTubeDrops(async () =>
    new Response(
      JSON.stringify({
        data: [
          {
            uuid: "8e74eea4-1c09-439c-b23d-e8e0c075ee67",
            name: "Linux Kernel Speedrun Breakdown",
            previewPath: "/lazy-static/previews/test.jpg",
            channel: { displayName: "OpenTech" },
            publishedAt: "2026-12-13T10:00:00Z",
            duration: 420,
          },
        ],
      }),
      { status: 200 },
    ),
  );
  assert.equal(pt.length, 1);
  assert.equal(pt[0]?.sourceType, "PEERTUBE");
  assert.equal(pt[0]?.thumbnailUrl, "https://tilvids.com/lazy-static/previews/test.jpg");

  const nasa = await fetchNasaDirectMp4Drops(async (url) => {
    const s = String(url);
    if (s.includes("images-api.nasa.gov")) {
      return new Response(
        JSON.stringify({
          collection: {
            items: [
              {
                href: "http://images-assets.nasa.gov/video/NASA-ROBO-1/collection.json",
                data: [{ nasa_id: "NASA-ROBO-1", title: "Lunar Robotics Rover Test", date_created: "2026-12-12T10:00:00Z" }],
                links: [{ rel: "preview", href: "http://images-assets.nasa.gov/video/NASA-ROBO-1/thumb.jpg" }],
              },
            ],
          },
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify([
        "https://images-assets.nasa.gov/video/NASA-ROBO-1/NASA-ROBO-1~medium.mp4",
        "https://evil.example.com/spoof.mp4",
      ]),
      { status: 200 },
    );
  });
  assert.equal(nasa.length, 1);
  assert.equal(nasa[0]?.sourceType, "UPLOAD");
  assert.equal(
    nasa[0]?.directMp4Url,
    "https://images-assets.nasa.gov/video/NASA-ROBO-1/NASA-ROBO-1~medium.mp4",
  );
});

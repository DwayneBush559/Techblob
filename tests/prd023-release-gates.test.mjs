import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VAST_ALLOWED_HOSTS,
  isAllowedAdTagUrl,
  isSafeAdUrl,
  parseVastXml,
  resolvePrerollAd,
} from "../src/lib/ads.ts";
import { PreviewRedis } from "../src/lib/preview-redis.ts";
import { TECH_CATEGORIES } from "../src/lib/techblob.ts";
import { TechblobVideoEngine } from "../src/lib/video-engine.ts";
import {
  buildChannelFeedUrl,
  CHANNELS,
  classifyTechVideoPillar,
  parseFeed,
} from "../src/lib/youtube-feed.ts";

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

test("Automated YouTube RSS seeding maps all 11 channels strictly to PRD-023 categories & classifies viral clips", () => {
  const validSlugs = new Set(TECH_CATEGORIES.map((c) => c.slug));
  assert.ok(CHANNELS.length >= 11, "Expected expanded roster of verified public YouTube RSS tech channels");
  for (const ch of CHANNELS) {
    assert.ok(validSlugs.has(ch.categorySlug), `${ch.name} mapped to invalid category ${ch.categorySlug}`);
    assert.match(buildChannelFeedUrl(ch.channelId), /^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=UC[A-Za-z0-9_-]{22}$/);
  }
  assert.throws(() => buildChannelFeedUrl("https://169.254.169.254/latest"));

  assert.equal(classifyTechVideoPillar("AI Agent Deleted Production Database During Live Demo"), "ai-fails");
  assert.equal(classifyTechVideoPillar("Neovim + tmux Terminal Speedrun in Rust Under 60 Seconds"), "terminal-speedruns");
  assert.equal(classifyTechVideoPillar("First Look: New Developer CLI Framework v2.0 Launch"), "tool-premieres");
  assert.equal(classifyTechVideoPillar("Startup Outage Post-Mortem: DIY Apartment GPU Server Rack"), "builder-breakdowns");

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

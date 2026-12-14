// Pure chronological daily-drop grouping for TechBlob's homepage feed.
// Groups clips into "Today's Drops", "Yesterday's Drops", and date-stamped
// sections while preserving exact descending cursor order.

import type { VideoCardDto } from "./types";

export interface DailyDropGroup {
  dayKey: string; // YYYY-MM-DD (UTC) or "archive"
  label: string;
  isToday: boolean;
  items: VideoCardDto[];
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDayLabel(dayKey: string, todayKey: string, yesterdayKey: string): string {
  if (dayKey === todayKey) return "Today's Drops";
  if (dayKey === yesterdayKey) return "Yesterday's Drops";
  if (dayKey === "archive") return "Earlier Drops";
  const parsed = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  return parsed.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function groupVideosByDropDay(
  items: VideoCardDto[],
  now: Date = new Date(),
): DailyDropGroup[] {
  const todayKey = utcDayKey(now);
  const yesterdayKey = utcDayKey(new Date(now.getTime() - 86_400_000));

  const groups: DailyDropGroup[] = [];
  const byKey = new Map<string, DailyDropGroup>();

  for (const item of items) {
    let dayKey = "archive";
    if (item.publishedAt) {
      const ts = Date.parse(item.publishedAt);
      if (Number.isFinite(ts)) {
        dayKey = utcDayKey(new Date(ts));
      }
    }

    let group = byKey.get(dayKey);
    if (!group) {
      group = {
        dayKey,
        label: formatDayLabel(dayKey, todayKey, yesterdayKey),
        isToday: dayKey === todayKey,
        items: [],
      };
      byKey.set(dayKey, group);
      groups.push(group);
    }
    group.items.push(item);
  }

  return groups;
}

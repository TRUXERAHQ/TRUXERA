import {
  addDaysToDateString,
  collectDayActivity,
  operationalDayBounds,
  operationalDayStart,
  prepareDailyDeliveries,
  summarizeScopedDeliveries,
  type DailyDeliveryInput,
} from "./daily-summary.ts";
import {
  previousPeriodAnchor,
  resolvePeriodBounds,
} from "./executive-report.ts";
import type { RecoveryOutcome } from "./recovery-result.ts";

export type DeliveryTrendPoint = {
  date: string;
  label: string;
  delivered: number;
  late: number;
  failed: number;
};

export type RecoveryWeekPoint = {
  label: string;
  startDate: string;
  actions: number;
  outcomes: Record<RecoveryOutcome, number>;
};

export type OperationalAnalytics = {
  trendDays: number;
  deliveryTrend: DeliveryTrendPoint[];
  recoveryWeeks: number;
  recoveryTrend: RecoveryWeekPoint[];
};

function inDay(value: Date | null, start: Date, end: Date) {
  return (
    value !== null &&
    value.getTime() >= start.getTime() &&
    value.getTime() < end.getTime()
  );
}

function zonedDateString(now: Date, timezone: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function shortDayLabel(date: string, timezone: string) {
  const start = operationalDayStart(date, timezone);
  if (!start) return date;
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: timezone,
    }).format(start);
  } catch {
    return date;
  }
}

function weekLabel(startDate: string, timezone: string) {
  const start = operationalDayStart(startDate, timezone);
  if (!start) return startDate;
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: timezone,
    }).format(start);
  } catch {
    return startDate;
  }
}

function periodDayStrings(startDate: string, endDateExclusive: string) {
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor < endDateExclusive) {
    dates.push(cursor);
    const next = addDaysToDateString(cursor, 1);
    if (!next) break;
    cursor = next;
  }
  return dates;
}

export function buildOperationalAnalytics(input: {
  deliveries: DailyDeliveryInput[];
  timezone: string;
  now?: Date;
  trendDays?: number;
  recoveryWeekCount?: number;
}): OperationalAnalytics {
  const timezone = input.timezone;
  const now = input.now ?? new Date();
  const trendDays = input.trendDays ?? 30;
  const recoveryWeekCount = input.recoveryWeekCount ?? 8;
  const today = zonedDateString(now, timezone);

  const prepared = prepareDailyDeliveries(input.deliveries, timezone);

  const deliveryTrend: DeliveryTrendPoint[] = [];
  for (let offset = trendDays - 1; offset >= 0; offset -= 1) {
    const date = addDaysToDateString(today, -offset);
    if (!date) continue;
    const bounds = operationalDayBounds(date, timezone);
    const point: DeliveryTrendPoint = {
      date,
      label: shortDayLabel(date, timezone),
      delivered: 0,
      late: 0,
      failed: 0,
    };
    if (bounds) {
      for (const item of input.deliveries) {
        const deliveredAt = item.delivery.deliveredAt;
        if (inDay(deliveredAt, bounds.start, bounds.end)) {
          point.delivered += 1;
          if (
            item.delivery.deliveryWindowEnd !== null &&
            deliveredAt !== null &&
            deliveredAt.getTime() >
              item.delivery.deliveryWindowEnd.getTime()
          ) {
            point.late += 1;
          }
        }
        if (
          item.events.some(
            (event) =>
              event.toStatus === "FAILED" &&
              inDay(event.occurredAt, bounds.start, bounds.end),
          )
        ) {
          point.failed += 1;
        }
      }
    }
    deliveryTrend.push(point);
  }

  const weekAnchors: string[] = [];
  let anchor = today;
  for (let index = 0; index < recoveryWeekCount; index += 1) {
    const bounds = resolvePeriodBounds("week", anchor, timezone);
    if (!bounds) break;
    weekAnchors.push(bounds.startDate);
    const previous = previousPeriodAnchor("week", anchor);
    if (!previous) break;
    anchor = previous;
  }
  weekAnchors.reverse();

  const recoveryTrend: RecoveryWeekPoint[] = weekAnchors.map((startDate) => {
    const bounds = resolvePeriodBounds("week", startDate, timezone);
    const scopedById = new Map<string, (typeof prepared)[number]>();
    let actions = 0;
    if (bounds) {
      for (const date of periodDayStrings(
        bounds.startDate,
        bounds.endDateExclusive,
      )) {
        const dayBounds = operationalDayBounds(date, timezone);
        if (!dayBounds) continue;
        const activity = collectDayActivity(
          prepared,
          dayBounds.start,
          dayBounds.end,
          timezone,
        );
        actions += activity.reassignmentsInDay;
        for (const item of activity.scoped) {
          if (!scopedById.has(item.input.delivery.id)) {
            scopedById.set(item.input.delivery.id, item);
          }
        }
      }
    }
    const scoped = [...scopedById.values()];
    const summary = summarizeScopedDeliveries(scoped, prepared);
    return {
      label: weekLabel(startDate, timezone),
      startDate,
      actions,
      outcomes: summary.outcomeCounts,
    };
  });

  return {
    trendDays,
    deliveryTrend,
    recoveryWeeks: recoveryWeekCount,
    recoveryTrend,
  };
}

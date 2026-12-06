"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DeliveryTrendPoint,
  RecoveryWeekPoint,
} from "@/src/dashboard/analytics";
import type { RecoveryOutcome } from "@/src/dashboard/recovery-result";

const STATUS_COLORS: Record<string, string> = {
  PLANNED: "#cbd5e1",
  ASSIGNED: "#60a5fa",
  PICKED_UP: "#22d3ee",
  IN_TRANSIT: "#38bdf8",
  DELIVERED: "#10b981",
  FAILED: "#ef4444",
  CANCELLED: "#94a3b8",
};

const STATUS_ORDER = [
  "PLANNED",
  "ASSIGNED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
  "FAILED",
  "CANCELLED",
];

const RISK_ORDER = [
  { key: "HIGH", label: "High" },
  { key: "MEDIUM", label: "Medium" },
  { key: "LOW", label: "Low" },
  { key: "INSUFFICIENT", label: "Insufficient data" },
] as const;

const OUTCOME_ORDER: { key: RecoveryOutcome; label: string }[] = [
  { key: "successful", label: "Successful" },
  { key: "monitoring", label: "Monitoring" },
  { key: "unresolved", label: "Unresolved" },
  { key: "insufficientData", label: "Insufficient data" },
];

const AXIS_TICK = { fontSize: 11 } as const;

function formatStatus(status: string) {
  return status.toLowerCase().replaceAll("_", " ");
}

function useCssColor(token: string, fallback: string) {
  const [color, setColor] = useState(fallback);
  useEffect(() => {
    const read = () => {
      const value = getComputedStyle(document.documentElement)
        .getPropertyValue(token)
        .trim();
      if (value) setColor(value);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [token, fallback]);
  return color;
}

function useChartColors() {
  return {
    primary: useCssColor("--primary", "#4f46e5"),
    primarySoft: useCssColor("--primary-soft", "rgb(79 70 229 / 0.14)"),
    success: useCssColor("--tone-success-text", "#22c55e"),
    warning: useCssColor("--tone-warning-text", "#f59e0b"),
    danger: useCssColor("--tone-danger-text", "#ef4444"),
    neutral: useCssColor("--tone-neutral-text", "#94a3b8"),
    muted: useCssColor("--text-muted", "#64748b"),
    border: useCssColor("--border", "#e2e8f0"),
    surface: useCssColor("--surface", "#ffffff"),
    surfaceBorder: useCssColor("--border-strong", "#cbd5e1"),
    text: useCssColor("--text", "#0f172a"),
  };
}

type ChartColors = ReturnType<typeof useChartColors>;

type TooltipRow = {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
};

function ChartTooltip({
  active,
  payload,
  label,
  colors,
}: {
  active?: boolean;
  payload?: TooltipRow[];
  label?: string;
  colors: ChartColors;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = payload.filter(
    (entry) => entry.value !== undefined && entry.value !== null,
  );
  if (rows.length === 0) return null;
  return (
    <div
      className="min-w-[140px] rounded-lg border px-3 py-2.5 text-xs shadow-xl"
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.surfaceBorder,
        color: colors.text,
      }}
    >
      {label && (
        <p className="mb-1.5 border-b pb-1.5 text-[11px] font-semibold tracking-wide">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {rows.map((entry, index) => (
          <p
            key={String(entry.dataKey ?? entry.name ?? index)}
            className="flex items-center justify-between gap-4"
          >
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? colors.muted }}
              />
              <span style={{ color: colors.muted }}>{entry.name}</span>
            </span>
            <span className="font-semibold tabular-nums">{entry.value}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md ${className ?? ""}`}
    >
      <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/80 to-white px-5 py-3.5">
        <h2 className="text-sm font-bold text-slate-800">
          <span
            aria-hidden="true"
            className="mr-2 inline-block h-2 w-2 rounded-[3px] bg-indigo-500 align-middle"
          />
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[11px] leading-4 text-slate-500">
            {subtitle}
          </p>
        )}
      </div>
      <div className="px-5 pb-5 pt-4">{children}</div>
    </section>
  );
}

function ChartLegend({
  items,
}: {
  items: { label: string; color: string }[];
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5">
      {items.map((item) => (
        <span
          key={item.label}
          className="flex items-center gap-1.5 text-xs font-medium text-slate-600"
        >
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

function DonutLegend({
  items,
}: {
  items: { label: string; count: number; color: string }[];
}) {
  return (
    <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
      {items.map((item) => (
        <li
          key={item.label}
          className="flex items-center gap-1.5 text-xs text-slate-600"
        >
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
          <span className="font-semibold tabular-nums text-slate-800">
            {item.count}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DonutCenter({
  total,
  label,
  colors,
}: {
  total: number;
  label: string;
  colors: ChartColors;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <span
        className="text-2xl font-bold tabular-nums"
        style={{ color: colors.text }}
      >
        {total}
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-wide">
        {label}
      </span>
    </div>
  );
}

function EmptyChart({ message, height = 260 }: { message: string; height?: number }) {
  return (
    <div
      className="flex items-center justify-center text-sm text-slate-500"
      style={{ height }}
    >
      {message}
    </div>
  );
}

const AXIS_PROPS = {
  tickLine: false,
} as const;

export default function OperationalAnalytics({
  deliveryTrend,
  recoveryTrend,
  statusCounts,
  riskCounts,
}: {
  deliveryTrend: DeliveryTrendPoint[];
  recoveryTrend: RecoveryWeekPoint[];
  statusCounts: Record<string, number>;
  riskCounts: Record<"HIGH" | "MEDIUM" | "LOW" | "INSUFFICIENT", number>;
}) {
  const colors = useChartColors();

  const trendTotal = deliveryTrend.reduce(
    (sum, point) => sum + point.delivered + point.failed,
    0,
  );
  const statusTotal = Object.values(statusCounts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const riskTotal = RISK_ORDER.reduce(
    (sum, entry) => sum + riskCounts[entry.key],
    0,
  );
  const recoveryActions = recoveryTrend.reduce(
    (sum, week) => sum + week.actions,
    0,
  );

  const axisTick = { ...AXIS_TICK, fill: colors.muted };
  const axisLine = { stroke: colors.border };

  const statusSlices = STATUS_ORDER.map((status) => ({
    name: formatStatus(status),
    value: statusCounts[status] ?? 0,
    color: STATUS_COLORS[status] ?? colors.neutral,
  })).filter((slice) => slice.value > 0);

  const riskColor = (key: string) =>
    key === "HIGH"
      ? colors.danger
      : key === "MEDIUM"
        ? colors.warning
        : key === "LOW"
          ? colors.success
          : colors.neutral;

  const riskSlices = RISK_ORDER.map((entry) => ({
    name: entry.label,
    value: riskCounts[entry.key],
    color: riskColor(entry.key),
  })).filter((slice) => slice.value > 0);

  const recoveryRows = recoveryTrend.map((week) => ({
    label: week.label,
    successful: week.outcomes.successful,
    monitoring: week.outcomes.monitoring,
    unresolved: week.outcomes.unresolved,
    insufficientData: week.outcomes.insufficientData,
  }));

  const outcomeColor = (key: RecoveryOutcome) =>
    key === "successful"
      ? colors.success
      : key === "monitoring"
        ? colors.warning
        : key === "unresolved"
          ? colors.danger
          : colors.neutral;

  return (
    <div className="grid gap-5">
      <ChartCard
        title="Delivery performance"
        subtitle="Delivered, late, and failed deliveries per operational day — last 30 days"
      >
        {trendTotal === 0 ? (
          <EmptyChart message="No delivered or failed deliveries recorded in this period." />
        ) : (
          <>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart
                data={deliveryTrend}
                margin={{ top: 12, right: 20, left: -14, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="truxera-delivered-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colors.primary} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={colors.primary} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke={colors.border}
                  strokeDasharray="3 6"
                  strokeOpacity={0.7}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={axisTick}
                  axisLine={axisLine}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={32}
                  padding={{ left: 8, right: 8 }}
                />
                <YAxis
                  tick={axisTick}
                  axisLine={axisLine}
                  tickLine={false}
                  allowDecimals={false}
                  width={40}
                  tickMargin={8}
                />
                <Tooltip
                  content={<ChartTooltip colors={colors} />}
                  cursor={{
                    stroke: colors.border,
                    strokeDasharray: "4 4",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="delivered"
                  name="Delivered"
                  stroke={colors.primary}
                  strokeWidth={2.5}
                  fill="url(#truxera-delivered-fill)"
                  dot={false}
                  activeDot={{
                    r: 4,
                    strokeWidth: 2,
                    stroke: colors.surface,
                  }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="late"
                  name="Late"
                  stroke={colors.warning}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{
                    r: 4,
                    strokeWidth: 2,
                    stroke: colors.surface,
                  }}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke={colors.danger}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{
                    r: 4,
                    strokeWidth: 2,
                    stroke: colors.surface,
                  }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
            <ChartLegend
              items={[
                { label: "Delivered", color: colors.primary },
                { label: "Late", color: colors.warning },
                { label: "Failed", color: colors.danger },
              ]}
            />
          </>
        )}
      </ChartCard>

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard
          title="Delivery status"
          subtitle="Current status distribution across all recorded deliveries"
        >
          {statusTotal === 0 ? (
            <EmptyChart
              message="No deliveries recorded yet."
              height={230}
            />
          ) : (
            <>
              <div className="relative mx-auto w-full max-w-[240px]">
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={statusSlices}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={2}
                      cornerRadius={3}
                      strokeWidth={0}
                      isAnimationActive={false}
                    >
                      {statusSlices.map((slice) => (
                        <Cell key={slice.name} fill={slice.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<ChartTooltip colors={colors} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <DonutCenter
                  total={statusTotal}
                  label="deliveries"
                  colors={colors}
                />
              </div>
              <DonutLegend
                items={STATUS_ORDER.map((status) => ({
                  label: formatStatus(status),
                  count: statusCounts[status] ?? 0,
                  color: STATUS_COLORS[status] ?? colors.neutral,
                }))}
              />
            </>
          )}
        </ChartCard>

        <ChartCard
          title="Current risk distribution"
          subtitle="Snapshot of assessed risk across active deliveries — not a historical trend"
        >
          {riskTotal === 0 ? (
            <EmptyChart
              message="No active deliveries to assess."
              height={230}
            />
          ) : (
            <>
              <div className="relative mx-auto w-full max-w-[240px]">
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={riskSlices}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={2}
                      cornerRadius={3}
                      strokeWidth={0}
                      isAnimationActive={false}
                    >
                      {riskSlices.map((slice) => (
                        <Cell key={slice.name} fill={slice.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<ChartTooltip colors={colors} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <DonutCenter
                  total={riskTotal}
                  label="active"
                  colors={colors}
                />
              </div>
              <DonutLegend
                items={RISK_ORDER.map((entry) => ({
                  label: entry.label,
                  count: riskCounts[entry.key],
                  color: riskColor(entry.key),
                }))}
              />
            </>
          )}
        </ChartCard>

        <ChartCard
          title="Recovery actions"
          subtitle="Reassignment actions per week with recorded outcomes — last 8 weeks"
        >
          {recoveryActions === 0 ? (
            <EmptyChart
              message="No recovery actions recorded in this period."
              height={260}
            />
          ) : (
            <>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={recoveryRows}
                  margin={{ top: 12, right: 12, left: -18, bottom: 4 }}
                  barCategoryGap="28%"
                >
                  <CartesianGrid
                    stroke={colors.border}
                    strokeDasharray="3 6"
                    strokeOpacity={0.7}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    tickMargin={8}
                  />
                  <YAxis
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    allowDecimals={false}
                    width={36}
                    tickMargin={8}
                  />
                  <Tooltip
                    content={<ChartTooltip colors={colors} />}
                    cursor={{
                      fill: colors.primarySoft,
                    }}
                  />
                  {OUTCOME_ORDER.map((outcome, index) => (
                    <Bar
                      key={outcome.key}
                      dataKey={outcome.key}
                      name={outcome.label}
                      stackId="outcomes"
                      fill={outcomeColor(outcome.key)}
                      maxBarSize={44}
                      radius={
                        index === OUTCOME_ORDER.length - 1
                          ? [5, 5, 0, 0]
                          : [0, 0, 0, 0]
                      }
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
              <ChartLegend
                items={OUTCOME_ORDER.map((outcome) => ({
                  label: outcome.label,
                  color: outcomeColor(outcome.key),
                }))}
              />
            </>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

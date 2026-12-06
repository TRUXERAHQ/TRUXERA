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
    success: useCssColor("--tone-success-text", "#22c55e"),
    warning: useCssColor("--tone-warning-text", "#f59e0b"),
    danger: useCssColor("--tone-danger-text", "#ef4444"),
    neutral: useCssColor("--tone-neutral-text", "#94a3b8"),
    muted: useCssColor("--text-muted", "#64748b"),
    border: useCssColor("--border", "#e2e8f0"),
    surface: useCssColor("--surface", "#ffffff"),
    surfaceBorder: useCssColor("--border-strong", "#cbd5e1"),
    text: useCssColor("--text", "#0f172a"),
    textSecondary: useCssColor("--text-muted", "#64748b"),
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
      className="min-w-[150px] rounded-lg border px-3.5 py-3 text-xs shadow-2xl"
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.surfaceBorder,
        color: colors.text,
      }}
    >
      {label && (
        <p className="mb-2 border-b pb-2 text-[11px] font-semibold uppercase tracking-wide">
          {label}
        </p>
      )}
      <div className="space-y-1.5">
        {rows.map((entry, index) => (
          <p
            key={String(entry.dataKey ?? entry.name ?? index)}
            className="flex items-center justify-between gap-6"
          >
            <span className="flex items-center gap-2">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? colors.muted }}
              />
              <span style={{ color: colors.textSecondary }}>{entry.name}</span>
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
  meta,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md ${className ?? ""}`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
        <div>
          <h2 className="text-sm font-bold text-slate-800">
            <span
              aria-hidden="true"
              className="mr-2 inline-block h-2 w-2 rounded-[3px] bg-indigo-500 align-middle"
            />
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-[11px] leading-4 text-slate-500">
              {subtitle}
            </p>
          )}
        </div>
        {meta && (
          <span className="mt-0.5 shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {meta}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-6 pb-6 pt-5">{children}</div>
    </section>
  );
}

function ChartLegend({
  items,
}: {
  items: { label: string; color: string }[];
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
      {items.map((item) => (
        <span
          key={item.label}
          className="flex items-center gap-2 text-xs font-medium text-slate-600"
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

type DonutSlice = {
  name: string;
  value: number;
  color: string;
};

function DonutPanel({
  items,
  total,
  centerLabel,
  colors,
}: {
  items: DonutSlice[];
  total: number;
  centerLabel: string;
  colors: ChartColors;
}) {
  const slices = items.filter((item) => item.value > 0);
  return (
    <div className="flex flex-1 items-center gap-6">
      <div className="relative mx-auto w-[210px] shrink-0">
        <ResponsiveContainer width="100%" height={210}>
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius={62}
              outerRadius={92}
              paddingAngle={2}
              cornerRadius={3}
              strokeWidth={0}
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell key={slice.name} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip colors={colors} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-3xl font-bold tabular-nums leading-none"
            style={{ color: colors.text }}
          >
            {total}
          </span>
          <span
            className="mt-1 text-[10px] font-semibold uppercase tracking-widest"
            style={{ color: colors.textSecondary }}
          >
            {centerLabel}
          </span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2.5">
        {items.map((slice) => {
          const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
          return (
            <li
              key={slice.name}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate font-medium capitalize text-slate-700">
                  {slice.name}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold text-slate-800">
                  {slice.value}
                </span>
                <span className="ml-1.5 text-xs text-slate-400">
                  {pct}%
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EmptyChart({
  message,
  height = 180,
}: {
  message: string;
  height?: number;
}) {
  return (
    <div
      className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500"
      style={{ minHeight: height }}
    >
      {message}
    </div>
  );
}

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

  const axisTick = { fontSize: 12, fill: colors.muted };
  const axisLine = { stroke: colors.border };

  const statusSlices: DonutSlice[] = STATUS_ORDER.map((status) => ({
    name: formatStatus(status),
    value: statusCounts[status] ?? 0,
    color: STATUS_COLORS[status] ?? colors.neutral,
  }));

  const riskColor = (key: string) =>
    key === "HIGH"
      ? colors.danger
      : key === "MEDIUM"
        ? colors.warning
        : key === "LOW"
          ? colors.success
          : colors.neutral;

  const riskSlices: DonutSlice[] = RISK_ORDER.map((entry) => ({
    name: entry.label.toLowerCase(),
    value: riskCounts[entry.key],
    color: riskColor(entry.key),
  }));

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
        subtitle="Delivered, late, and failed deliveries per operational day"
        meta="Last 30 days"
        className="min-h-[420px]"
      >
        {trendTotal === 0 ? (
          <EmptyChart message="No delivered or failed deliveries recorded in this period." />
        ) : (
          <>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={deliveryTrend}
                  margin={{ top: 16, right: 24, left: -8, bottom: 8 }}
                >
                  <defs>
                    <linearGradient
                      id="truxera-delivered-fill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={colors.primary}
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="100%"
                        stopColor={colors.primary}
                        stopOpacity={0.03}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke={colors.border}
                    strokeDasharray="4 6"
                    strokeOpacity={0.8}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={36}
                    padding={{ left: 12, right: 12 }}
                    height={30}
                  />
                  <YAxis
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    allowDecimals={false}
                    width={44}
                    tickMargin={10}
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
                    strokeWidth={3}
                    fill="url(#truxera-delivered-fill)"
                    dot={false}
                    activeDot={{
                      r: 5,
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
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={false}
                    activeDot={{
                      r: 5,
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
                    strokeWidth={2.5}
                    dot={false}
                    activeDot={{
                      r: 5,
                      strokeWidth: 2,
                      stroke: colors.surface,
                    }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <ChartLegend
              items={[
                { label: "Delivered", color: colors.primary },
                { label: "Late (subset of delivered)", color: colors.warning },
                { label: "Failed", color: colors.danger },
              ]}
            />
          </>
        )}
      </ChartCard>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Delivery status"
          subtitle="Current status distribution across all recorded deliveries"
          meta="Snapshot"
          className="min-h-[300px]"
        >
          {statusTotal === 0 ? (
            <EmptyChart message="No deliveries recorded yet." />
          ) : (
            <DonutPanel
              items={statusSlices}
              total={statusTotal}
              centerLabel="deliveries"
              colors={colors}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Current risk distribution"
          subtitle="Assessed risk across active deliveries — not a historical trend"
          meta="Active · snapshot"
          className="min-h-[300px]"
        >
          {riskTotal === 0 ? (
            <EmptyChart message="No active deliveries to assess." />
          ) : (
            <DonutPanel
              items={riskSlices}
              total={riskTotal}
              centerLabel="active"
              colors={colors}
            />
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Recovery actions"
        subtitle="Reassignment actions per week with recorded outcomes"
        meta="Last 8 weeks"
        className="min-h-[400px]"
      >
        {recoveryActions === 0 ? (
          <EmptyChart message="No recovery actions recorded in this period." />
        ) : (
          <>
            <div className="min-h-0 flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={recoveryRows}
                  margin={{ top: 16, right: 24, left: -8, bottom: 8 }}
                  barCategoryGap="32%"
                >
                  <CartesianGrid
                    stroke={colors.border}
                    strokeDasharray="4 6"
                    strokeOpacity={0.8}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    tickMargin={10}
                    height={30}
                  />
                  <YAxis
                    tick={axisTick}
                    axisLine={axisLine}
                    tickLine={false}
                    allowDecimals={false}
                    width={40}
                    tickMargin={10}
                  />
                  <Tooltip
                    content={<ChartTooltip colors={colors} />}
                    cursor={{ fill: colors.primary, fillOpacity: 0.06 }}
                  />
                  {OUTCOME_ORDER.map((outcome, index) => (
                    <Bar
                      key={outcome.key}
                      dataKey={outcome.key}
                      name={outcome.label}
                      stackId="outcomes"
                      fill={outcomeColor(outcome.key)}
                      maxBarSize={56}
                      radius={
                        index === OUTCOME_ORDER.length - 1
                          ? [6, 6, 0, 0]
                          : [0, 0, 0, 0]
                      }
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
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
  );
}

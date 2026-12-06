"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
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
    info: useCssColor("--tone-info-text", "#06b6d4"),
    neutral: useCssColor("--tone-neutral-text", "#94a3b8"),
    muted: useCssColor("--text-muted", "#64748b"),
    border: useCssColor("--border", "#e2e8f0"),
  };
}

type ChartColors = ReturnType<typeof useChartColors>;

function ChartTooltip({
  active,
  payload,
  label,
  colors,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
  colors: ChartColors;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      {label && (
        <p className="mb-1 font-semibold text-slate-800">{label}</p>
      )}
      {payload.map((entry) => (
        <p key={entry.name} className="flex items-center gap-2 text-slate-600">
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: entry.color ?? colors.muted }}
          />
          {entry.name}: <span className="font-semibold">{entry.value}</span>
        </p>
      ))}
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
      <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/80 to-white px-5 py-4">
        <h2 className="font-semibold text-slate-800">
          <span
            aria-hidden="true"
            className="mr-2 inline-block h-2 w-2 rounded-[3px] bg-indigo-500 align-middle"
          />
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-xs text-slate-600">{subtitle}</p>}
      </div>
      <div className="px-4 py-4">{children}</div>
    </section>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-[240px] items-center justify-center text-sm text-slate-500">
      {message}
    </div>
  );
}

function DonutLegend({
  items,
}: {
  items: { label: string; count: number; color: string }[];
}) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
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

  const statusSlices = STATUS_ORDER.map((status) => ({
    name: formatStatus(status),
    value: statusCounts[status] ?? 0,
    color: STATUS_COLORS[status] ?? colors.neutral,
  })).filter((slice) => slice.value > 0);

  const riskSlices = RISK_ORDER.map((entry) => ({
    name: entry.label,
    value: riskCounts[entry.key],
    color:
      entry.key === "HIGH"
        ? colors.danger
        : entry.key === "MEDIUM"
          ? colors.warning
          : entry.key === "LOW"
            ? colors.success
            : colors.neutral,
  })).filter((slice) => slice.value > 0);

  const recoveryRows = recoveryTrend.map((week) => ({
    label: week.label,
    successful: week.outcomes.successful,
    monitoring: week.outcomes.monitoring,
    unresolved: week.outcomes.unresolved,
    insufficientData: week.outcomes.insufficientData,
  }));

  return (
    <div className="grid gap-5">
      <ChartCard
        title="Delivery performance"
        subtitle="Delivered, late, and failed deliveries per operational day — last 30 days"
      >
        {trendTotal === 0 ? (
          <EmptyChart message="No delivered or failed deliveries recorded in this period." />
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart
              data={deliveryTrend}
              margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
            >
              <CartesianGrid
                stroke={colors.border}
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: colors.muted }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: colors.muted }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                width={32}
              />
              <Tooltip
                content={
                  <ChartTooltip
                    colors={colors}
                  />
                }
                cursor={{ stroke: colors.border }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="delivered"
                name="Delivered"
                stroke={colors.primary}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="late"
                name="Late"
                stroke={colors.warning}
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="failed"
                name="Failed"
                stroke={colors.danger}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <div className="grid gap-5 lg:grid-cols-3">
        <ChartCard
          title="Delivery status"
          subtitle="Current status distribution across all recorded deliveries"
        >
          {statusTotal === 0 ? (
            <EmptyChart message="No deliveries recorded yet." />
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={statusSlices}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={2}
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
            <EmptyChart message="No active deliveries to assess." />
          ) : (
            <>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={riskSlices}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={2}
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
              <DonutLegend
                items={RISK_ORDER.map((entry) => ({
                  label: entry.label,
                  count: riskCounts[entry.key],
                  color:
                    entry.key === "HIGH"
                      ? colors.danger
                      : entry.key === "MEDIUM"
                        ? colors.warning
                        : entry.key === "LOW"
                          ? colors.success
                          : colors.neutral,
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
            <EmptyChart message="No recovery actions recorded in this period." />
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart
                data={recoveryRows}
                margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={colors.border}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: colors.muted }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: colors.muted }}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  width={32}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      colors={colors}
                    />
                  }
                  cursor={{ fill: colors.border, fillOpacity: 0.3 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {OUTCOME_ORDER.map((outcome) => (
                  <Bar
                    key={outcome.key}
                    dataKey={outcome.key}
                    name={outcome.label}
                    stackId="outcomes"
                    fill={
                      outcome.key === "successful"
                        ? colors.success
                        : outcome.key === "monitoring"
                          ? colors.warning
                          : outcome.key === "unresolved"
                            ? colors.danger
                            : colors.neutral
                    }
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

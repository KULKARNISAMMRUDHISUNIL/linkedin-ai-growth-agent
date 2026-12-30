import React, { useEffect, useId, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Info } from "lucide-react";
import { Button, EmptyState, Notice, PageHeader, Popover } from "../components/ui";
import { api } from "../lib/api";

interface AnalyticsData {
  engagement_rate_formula: string;
  summary: {
    total_posts: number;
    total_impressions: number;
    total_reactions: number;
    total_comments: number;
    total_reposts: number;
    engagement_rate: number;
    followers_count: number;
    follower_growth: number;
    profile_views: number;
    posting_streak_weeks: number;
    days_since_last_post: number;
    impressions_delta_pct: number;
    engagement_rate_delta: number;
  };
  series: Array<{
    date: string;
    impressions: number;
    engagement_rate: number;
    followers: number;
    profile_views: number;
    data_source: string;
  }>;
  by_topic: Array<{
    topic: string;
    posts: number;
    avg_impressions: number;
    engagement_rate: number;
  }>;
  by_format: Array<{
    format: string;
    posts: number;
    avg_impressions: number;
    engagement_rate: number;
  }>;
  best_posting_times: Array<{
    time_slot: string;
    posts: number;
    avg_impressions: number;
    engagement_rate: number;
  }>;
  best_posts: Array<{
    id: string;
    topic: string;
    excerpt: string;
    impressions: number;
    engagement_rate: number;
    data_source: string;
  }>;
  ai_insights: string[];
  has_estimated_data: boolean;
}

type SeriesPoint = AnalyticsData["series"][number];

const AXIS_TICK = { fontSize: 12, fill: "var(--text-secondary)" };

function formatDay(value: string): string {
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

interface TrendChartProps {
  title: string;
  data: SeriesPoint[];
  dataKey: "impressions" | "engagement_rate";
  format: (value: number) => string;
}

function TrendChart({ title, data, dataKey, format }: TrendChartProps) {
  const gradientId = useId();
  return (
    <section className="surface-card min-w-0 p-6">
      <h2 className="mb-5 text-[17px] font-semibold tracking-tight">{title}</h2>
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis
              dataKey="date"
              tick={AXIS_TICK}
              tickFormatter={formatDay}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              minTickGap={32}
            />
            <YAxis tick={AXIS_TICK} tickFormatter={format} axisLine={false} tickLine={false} width={48} />
            <Tooltip
              cursor={{ stroke: "var(--text-secondary)", strokeOpacity: 0.4 }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as SeriesPoint | undefined;
                if (!active || !point) return null;
                return (
                  <div className="glass rounded-xl px-3 py-2 text-xs shadow-lg ring-1 ring-[var(--border-subtle)]">
                    <div className="text-[var(--text-secondary)]">
                      {formatDay(point.date)} · <span className="capitalize">{point.data_source}</span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold tabular-nums">{format(point[dataKey])}</div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              name={title}
              stroke="var(--accent)"
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              activeDot={{ r: 4, stroke: "var(--bg-surface)", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function StatTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="surface-card p-5">
      <div className="text-xs text-[var(--text-secondary)]">{label}</div>
      <div className="mt-1 text-[32px] font-semibold tabular-nums leading-tight tracking-[-0.03em]">{value}</div>
      <div className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">{detail}</div>
    </div>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [alertStatus, setAlertStatus] = useState("");

  async function load() {
    setData(await api.get<AnalyticsData>("/analytics"));
  }

  useEffect(() => {
    load();
  }, []);

  async function runInactivityCheck() {
    const res = await api.post<{ created_count: number }>("/analytics/check-reminders");
    setAlertStatus(
      res.created_count > 0
        ? `Generated ${res.created_count} new inactivity/growth notification(s). Check Overview.`
        : "No new alerts needed right now (cooldown or healthy cadence active)."
    );
  }

  if (!data) {
    return <EmptyState>Loading analytics...</EmptyState>;
  }

  const { summary } = data;
  const [headline, ...otherInsights] = data.ai_insights;
  const topRate = Math.max(...data.by_topic.map((t) => t.engagement_rate));
  const topTopicIndex = data.by_topic.findIndex((t) => t.engagement_rate === topRate);
  const signedDelta = `${summary.impressions_delta_pct >= 0 ? "+" : ""}${summary.impressions_delta_pct}%`;

  return (
    <div className="space-y-8">
      <PageHeader title="Analytics">
        <Button onClick={runInactivityCheck}>Check for alerts</Button>
      </PageHeader>

      {headline && (
        <p className="max-w-3xl text-[24px] font-semibold leading-snug tracking-[-0.02em] sm:text-[28px]">{headline}</p>
      )}

      {data.has_estimated_data && (
        <p className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Some figures are <strong>Estimated</strong> demo data, because LinkedIn limits personal analytics. Metrics you
            enter in Calendar are marked <strong>Actual</strong>.
          </span>
        </p>
      )}

      {alertStatus && <Notice kind="ok">{alertStatus}</Notice>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          label="Impressions"
          value={summary.total_impressions.toLocaleString()}
          detail={`${signedDelta} in 30 days`}
        />
        <div className="relative">
          <StatTile
            label="Engagement rate"
            value={`${summary.engagement_rate}%`}
            detail={`${summary.total_reactions} reactions · ${summary.total_comments} comments`}
          />
          <div className="absolute right-3 top-3">
            <Popover
              trigger={<Info className="h-4 w-4" />}
              triggerLabel="How engagement rate is calculated"
              triggerClassName="cursor-pointer rounded-full p-1.5 text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/10"
              panelClassName="right-0 top-full mt-1 w-60 p-3 leading-relaxed"
            >
              {data.engagement_rate_formula}
            </Popover>
          </div>
        </div>
        <StatTile
          label="Followers"
          value={summary.followers_count.toLocaleString()}
          detail={`${summary.profile_views} profile views`}
        />
        <StatTile
          label="Weekly streak"
          value={`${summary.posting_streak_weeks}w`}
          detail={
            summary.days_since_last_post >= 999 ? "No posts yet" : `Last post ${summary.days_since_last_post}d ago`
          }
        />
      </div>

      {data.series.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <TrendChart
            title="Impressions"
            data={data.series}
            dataKey="impressions"
            format={(v) => v.toLocaleString()}
          />
          <TrendChart
            title="Engagement rate"
            data={data.series}
            dataKey="engagement_rate"
            format={(v) => `${v}%`}
          />
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {data.by_topic.length > 0 && (
          <section className="surface-card min-w-0 p-6">
            <h2 className="mb-4 text-[17px] font-semibold tracking-tight">Engagement by topic</h2>
            <div style={{ height: data.by_topic.length * 44 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.by_topic} layout="vertical" margin={{ top: 0, right: 52, bottom: 0, left: 0 }}>
                  <XAxis type="number" hide domain={[0, "dataMax"]} />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    tick={{ ...AXIS_TICK, fill: "var(--text-primary)" }}
                    axisLine={false}
                    tickLine={false}
                    width={130}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--border-subtle)" }}
                    content={({ active, payload }) => {
                      const topic = payload?.[0]?.payload as AnalyticsData["by_topic"][number] | undefined;
                      if (!active || !topic) return null;
                      return (
                        <div className="glass rounded-xl px-3 py-2 text-xs shadow-lg ring-1 ring-[var(--border-subtle)]">
                          <div className="font-semibold">{topic.topic}</div>
                          <div className="mt-0.5 text-[var(--text-secondary)]">
                            {topic.engagement_rate}% · {topic.posts} post{topic.posts === 1 ? "" : "s"} ·{" "}
                            {topic.avg_impressions.toLocaleString()} avg impressions
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="engagement_rate" name="Engagement rate" radius={[0, 4, 4, 0]} barSize={16}>
                    {data.by_topic.map((t, i) => (
                      <Cell key={t.topic} fill={i === topTopicIndex ? "var(--accent)" : "var(--chart-muted)"} />
                    ))}
                    <LabelList
                      dataKey="engagement_rate"
                      position="right"
                      formatter={(v: number) => `${v}%`}
                      style={{ fontSize: 12, fill: "var(--text-secondary)" }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {data.best_posting_times.length > 0 && (
          <section className="surface-card min-w-0 p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">Best times to post</h2>
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {data.best_posting_times.map((t) => (
                <li key={t.time_slot} className="flex items-baseline justify-between gap-4 py-3 last:pb-0">
                  <span className="text-sm">{t.time_slot}</span>
                  <span className="text-right text-xs tabular-nums text-[var(--text-secondary)]">
                    {t.engagement_rate}% · {t.avg_impressions.toLocaleString()} avg impressions
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {otherInsights.length > 0 && (
          <section className="surface-card min-w-0 p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">More insights</h2>
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {otherInsights.map((ins, i) => (
                <li key={i} className="py-3 text-sm leading-relaxed last:pb-0">
                  {ins}
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.best_posts.length > 0 && (
          <section className="surface-card min-w-0 p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">Top posts</h2>
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {data.best_posts.map((bp) => (
                <li key={bp.id} className="py-3.5 last:pb-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-sm font-medium">{bp.topic}</span>
                    <span className="shrink-0 text-xs capitalize text-[var(--text-secondary)]">{bp.data_source}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">{bp.excerpt}...</p>
                  <div className="mt-1 text-xs tabular-nums">
                    {bp.impressions.toLocaleString()} impressions · {bp.engagement_rate}% engagement
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, BellRing, Info, Sparkles } from "lucide-react";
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
    return (
      <div className="surface-card p-8 text-center text-sm text-[var(--text-secondary)]">
        Loading analytics...
      </div>
    );
  }

  const { summary } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Growth & Analytics Monitor</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Formula: <code className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs">{data.engagement_rate_formula}</code>
          </p>
        </div>
        <button
          type="button"
          onClick={runInactivityCheck}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-subtle)]"
        >
          <BellRing className="h-4 w-4 text-amber-500" /> Run Inactivity & Decline Check
        </button>
      </div>

      {data.has_estimated_data && (
        <div className="subtle-panel flex items-start gap-2.5 p-3.5 text-xs text-[var(--text-secondary)]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <span>
            <strong>Data Transparency:</strong> Self-serve LinkedIn APIs restrict member-level analytics. Sample or simulated entries are clearly tagged as <strong>Estimated/Demo</strong>, while any metrics you enter in Content Calendar are tagged <strong>Actual</strong>.
          </span>
        </div>
      )}

      {alertStatus && (
        <div role="status" aria-live="polite" className="rounded-xl bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-400">
          {alertStatus}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Total Impressions</div>
          <div className="mt-1 text-2xl font-bold">{summary.total_impressions.toLocaleString()}</div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            30d delta: {summary.impressions_delta_pct >= 0 ? `+${summary.impressions_delta_pct}%` : `${summary.impressions_delta_pct}%`}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Avg Engagement Rate</div>
          <div className="mt-1 text-2xl font-bold">{summary.engagement_rate}%</div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {summary.total_reactions} reactions · {summary.total_comments} comments
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Followers & Views</div>
          <div className="mt-1 text-2xl font-bold">{summary.followers_count.toLocaleString()}</div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {summary.profile_views} recent profile views
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-secondary)]">Posting Consistency</div>
          <div className="mt-1 text-2xl font-bold">{summary.posting_streak_weeks}w streak</div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {summary.days_since_last_post} days since last post
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <Activity className="h-4 w-4 text-[#0a66c2]" /> Impressions & Engagement Trend
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.series}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line yAxisId="left" type="monotone" dataKey="impressions" stroke="#0a66c2" strokeWidth={2.5} name="Impressions" />
                <Line yAxisId="right" type="monotone" dataKey="engagement_rate" stroke="#10b981" strokeWidth={2} name="ER %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="surface-card p-5">
          <h2 className="mb-4 text-sm font-semibold">Engagement Rate by Topic (%)</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.by_topic}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="topic" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="engagement_rate" fill="#0a66c2" radius={[6, 6, 0, 0]} name="ER %" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-[#0a66c2]" /> AI Growth Diagnosis
          </h2>
          <ul className="space-y-2 text-xs leading-relaxed">
            {data.ai_insights.map((ins, i) => (
              <li key={i} className="subtle-panel p-3">{ins}</li>
            ))}
          </ul>

          <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Best Posting Times (Observed Data)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {data.best_posting_times.map((t) => (
              <div key={t.time_slot} className="rounded-xl border border-[var(--border-subtle)] p-2.5 text-xs">
                <div className="font-semibold">{t.time_slot}</div>
                <div className="text-[var(--text-secondary)]">
                  {t.engagement_rate}% ER · {t.avg_impressions.toLocaleString()} avg imp
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="surface-card p-5">
          <h2 className="mb-3 text-sm font-semibold">Best Performing Posts</h2>
          <div className="space-y-2.5">
            {data.best_posts.map((bp) => (
              <div key={bp.id} className="rounded-xl border border-[var(--border-subtle)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{bp.topic}</span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] capitalize">
                    {bp.data_source} · {bp.engagement_rate}% ER
                  </span>
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{bp.excerpt}...</p>
                <div className="mt-1 font-medium">{bp.impressions.toLocaleString()} impressions</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

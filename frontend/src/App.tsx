import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  BarChart3,
  BookMarked,
  Brain,
  CalendarDays,
  Inbox,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  PenSquare,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import { AuthScreen } from "./components/AuthScreen";
import { api, getAuthToken, setAuthToken } from "./lib/api";
import {
  applyThemePreference,
  getEffectiveTheme,
  getStoredThemePreference,
  ThemePreference,
  toggleTwoStateTheme,
} from "./lib/theme";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { CalendarPage } from "./pages/CalendarPage";
import { CreatePostPage } from "./pages/CreatePostPage";
import { EngagementInboxPage } from "./pages/EngagementInboxPage";
import { IdeasPage } from "./pages/IdeasPage";
import { KnowledgeBasePage } from "./pages/KnowledgeBasePage";
import { NetworkPage } from "./pages/NetworkPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PersonalityPage } from "./pages/PersonalityPage";
import { SettingsPage } from "./pages/SettingsPage";
import { NavPage, OverviewData } from "./types";

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "create", label: "Create Post", icon: PenSquare },
  { id: "calendar", label: "Content Calendar", icon: CalendarDays },
  { id: "engagement", label: "Engagement Inbox", icon: Inbox },
  { id: "network", label: "My Network", icon: Users },
  { id: "ideas", label: "Content Ideas", icon: Lightbulb },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "personality", label: "Writing Personality", icon: Brain },
  { id: "kb", label: "Knowledge Base", icon: BookMarked },
  { id: "settings", label: "Automation Settings", icon: Settings },
];

export function App() {
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [activePage, setActivePage] = useState<NavPage>("overview");
  const [prefillTopic, setPrefillTopic] = useState<string | undefined>(undefined);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>(() => getStoredThemePreference());
  const [oauthBanner, setOauthBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("linkedin_connected") === "1") {
      return { kind: "ok", text: "LinkedIn account connected via OAuth 2.0!" };
    }
    const err = params.get("linkedin_error");
    if (err) {
      const desc = params.get("linkedin_error_desc");
      return { kind: "err", text: `LinkedIn OAuth failed (${err})${desc ? `: ${desc}` : ""}` };
    }
    return null;
  });

  useEffect(() => {
    if (oauthBanner) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [oauthBanner]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        const next = getStoredThemePreference();
        setThemePref(next);
        applyThemePreference(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!getAuthToken()) return;
    setLoading(true);
    try {
      const data = await api.get<OverviewData>("/overview");
      setOverview(data);
    } catch {
      setToken(getAuthToken());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadOverview();
    }
  }, [token, loadOverview]);

  function handleNavigate(page: NavPage, topic?: string) {
    setPrefillTopic(topic);
    setActivePage(page);
    setMobileMenuOpen(false);
  }

  function handleLogout() {
    setAuthToken(null);
    setToken(null);
    setOverview(null);
  }

  function handleChangeTheme(next: ThemePreference) {
    setThemePref(next);
    applyThemePreference(next);
  }

  if (!token) {
    return (
      <AuthScreen
        onAuthenticated={() => {
          setToken(getAuthToken());
        }}
      />
    );
  }

  const effectiveDark = getEffectiveTheme(themePref) === "dark";

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0a66c2] text-sm font-bold text-white">
            in
          </div>
          <div>
            <div className="text-sm font-bold leading-tight">LinkedIn AI Agent</div>
            <div className="text-[11px] text-[var(--text-secondary)]">Personal Growth Copilot</div>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activePage === id;
            const badge =
              id === "engagement" && overview
                ? overview.kpis.pending_comments + overview.kpis.pending_replies
                : 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                  active
                    ? "bg-[#0a66c2] text-white shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {label}
                </span>
                {badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-[#0a66c2]/15 text-[#0a66c2] dark:text-sky-400"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--border-subtle)] p-3">
          <div className="flex items-center justify-between px-2 py-1 text-xs">
            <span className="truncate font-medium">{overview?.user.full_name || "Account"}</span>
            <button
              type="button"
              onClick={() => setThemePref(toggleTwoStateTheme(themePref))}
              aria-label={effectiveDark ? "Switch to light theme" : "Switch to dark theme"}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              {effectiveDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 hover:bg-[var(--bg-subtle)]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold">LinkedIn AI Agent</span>
          </div>
          <button
            type="button"
            onClick={() => setThemePref(toggleTwoStateTheme(themePref))}
            aria-label={effectiveDark ? "Switch to light theme" : "Switch to dark theme"}
            className="rounded-lg p-2 hover:bg-[var(--bg-subtle)]"
          >
            {effectiveDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="w-72 bg-[var(--bg-surface)] p-4 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-bold">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavigate(id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium ${
                      activePage === id ? "bg-[#0a66c2] text-white" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </nav>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-6 flex w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium"
              >
                <LogOut className="h-4 w-4" /> Sign Out
              </button>
            </div>
            <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {overview?.global_emergency_stop && (
          <div className="flex items-center justify-between bg-rose-600 px-4 py-2 text-xs font-semibold text-white">
            <span className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4" />
              GLOBAL EMERGENCY STOP ACTIVE — Scheduled publishing & automated engagement are paused.
            </span>
            <button
              type="button"
              onClick={() => handleNavigate("settings")}
              className="rounded-lg bg-white/20 px-2.5 py-1 hover:bg-white/30"
            >
              Manage
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {oauthBanner && (
            <div
              role="status"
              className={`mb-4 flex items-center justify-between rounded-xl px-4 py-2.5 text-xs font-medium ${
                oauthBanner.kind === "ok"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
              }`}
            >
              <span>{oauthBanner.text}</span>
              <button type="button" onClick={() => setOauthBanner(null)} className="ml-3 underline">
                Dismiss
              </button>
            </div>
          )}
          {!overview && loading ? (
            <div className="surface-card p-10 text-center text-sm text-[var(--text-secondary)]">
              Loading your LinkedIn AI Growth workspace...
            </div>
          ) : !overview ? null : activePage === "overview" ? (
            <OverviewPage data={overview} onNavigate={handleNavigate} onRefresh={loadOverview} />
          ) : activePage === "create" ? (
            <CreatePostPage
              authorName={overview.linkedin.display_name || overview.user.full_name}
              authorHeadline={overview.linkedin.headline || overview.user.headline}
              defaultTimezone={overview.user.timezone}
              isConnected={overview.linkedin.connection_mode === "oauth"}
              prefillTopic={prefillTopic}
              onPostScheduledOrPublished={loadOverview}
            />
          ) : activePage === "calendar" ? (
            <CalendarPage defaultTimezone={overview.user.timezone} />
          ) : activePage === "engagement" ? (
            <EngagementInboxPage defaultTimezone={overview.user.timezone} />
          ) : activePage === "network" ? (
            <NetworkPage />
          ) : activePage === "ideas" ? (
            <IdeasPage onConvertToPost={(topic) => handleNavigate("create", topic)} />
          ) : activePage === "analytics" ? (
            <AnalyticsPage />
          ) : activePage === "personality" ? (
            <PersonalityPage />
          ) : activePage === "kb" ? (
            <KnowledgeBasePage />
          ) : (
            <SettingsPage
              themePref={themePref}
              onChangeTheme={handleChangeTheme}
              onRefreshGlobal={loadOverview}
              onDeletedAccount={handleLogout}
            />
          )}
        </main>
      </div>
    </div>
  );
}
export default App;

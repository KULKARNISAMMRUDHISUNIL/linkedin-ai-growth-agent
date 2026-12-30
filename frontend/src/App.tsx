import React, { useCallback, useEffect, useState } from "react";
import {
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
import { Button, EmptyState, Notice } from "./components/ui";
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

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ heading: string; items: NavItem[] }> = [
  {
    heading: "Workspace",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "create", label: "Create Post", icon: PenSquare },
      { id: "calendar", label: "Calendar", icon: CalendarDays },
      { id: "engagement", label: "Engagement", icon: Inbox },
    ],
  },
  {
    heading: "Growth",
    items: [
      { id: "ideas", label: "Ideas", icon: Lightbulb },
      { id: "analytics", label: "Analytics", icon: BarChart3 },
      { id: "network", label: "Network", icon: Users },
    ],
  },
  {
    heading: "Memory",
    items: [
      { id: "personality", label: "Personality", icon: Brain },
      { id: "kb", label: "Knowledge Base", icon: BookMarked },
    ],
  },
];

const SETTINGS_ITEM: NavItem = { id: "settings", label: "Settings", icon: Settings };

const ROW_CLASS =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-sm transition-colors";
const ROW_IDLE_CLASS =
  "text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-primary)] dark:hover:bg-white/[0.06]";
const ICON_BUTTON_CLASS =
  "cursor-pointer rounded-full p-2 text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] dark:hover:bg-white/10";

interface NavigationProps {
  activePage: NavPage;
  engagementBadge: number;
  accountName: string;
  isDark: boolean;
  onNavigate: (page: NavPage) => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

/** Sidebar contents, shared by the desktop sidebar and the mobile drawer. */
function Navigation({
  activePage,
  engagementBadge,
  accountName,
  isDark,
  onNavigate,
  onToggleTheme,
  onLogout,
}: NavigationProps) {
  const renderItem = ({ id, label, icon: Icon }: NavItem) => {
    const active = activePage === id;
    const badge = id === "engagement" ? engagementBadge : 0;
    return (
      <button
        key={id}
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => onNavigate(id)}
        className={`${ROW_CLASS} ${
          active ? "bg-black/[0.06] font-medium text-[var(--text-primary)] dark:bg-white/10" : ROW_IDLE_CLASS
        }`}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" />
        <span className="flex-1 truncate">{label}</span>
        {badge > 0 && <span className="text-xs tabular-nums text-[var(--text-secondary)]">{badge}</span>}
      </button>
    );
  };

  return (
    <>
      <nav aria-label="Primary navigation" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-2">
        {NAV_GROUPS.map(({ heading, items }) => (
          <div key={heading}>
            <div className="mb-1 px-2.5 text-[12px] font-medium text-[var(--text-secondary)]">{heading}</div>
            <div className="space-y-0.5">{items.map(renderItem)}</div>
          </div>
        ))}
      </nav>

      <div className="space-y-0.5 border-t border-[var(--border-subtle)] p-3">
        {renderItem(SETTINGS_ITEM)}
        <button type="button" onClick={onLogout} className={`${ROW_CLASS} ${ROW_IDLE_CLASS}`}>
          <LogOut className="h-[18px] w-[18px]" /> Sign Out
        </button>
        <div className="flex items-center justify-between gap-2 pl-2.5 pt-1">
          <span className="truncate text-xs font-medium">{accountName}</span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
            className={ICON_BUTTON_CLASS}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </>
  );
}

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

  const navigation = (
    <Navigation
      activePage={activePage}
      engagementBadge={overview ? overview.kpis.pending_comments + overview.kpis.pending_replies : 0}
      accountName={overview?.user.full_name || "Account"}
      isDark={getEffectiveTheme(themePref) === "dark"}
      onNavigate={(page) => handleNavigate(page)}
      onToggleTheme={() => setThemePref(toggleTwoStateTheme(themePref))}
      onLogout={handleLogout}
    />
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop Sidebar */}
      <aside className="glass sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] lg:flex">
        <div className="px-5.5 pb-4 pt-6 text-[17px] font-semibold tracking-tight">Growth Agent</div>
        {navigation}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header + Drawer */}
        <header className="glass sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-[var(--border-subtle)] px-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className={ICON_BUTTON_CLASS}
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-[17px] font-semibold tracking-tight">Growth Agent</span>
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="flex h-full w-72 flex-col bg-[var(--bg-surface)] shadow-xl">
              <div className="flex items-center justify-between py-3 pl-5.5 pr-3">
                <span className="text-[17px] font-semibold tracking-tight">Growth Agent</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className={ICON_BUTTON_CLASS}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {navigation}
            </div>
            <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          </div>
        )}

        {overview?.global_emergency_stop && (
          <div className="pointer-events-none sticky top-16 z-20 flex justify-center px-4 pt-3 lg:top-0">
            <div
              role="status"
              className="glass pointer-events-auto flex items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-xs shadow-lg ring-1 ring-[var(--border-subtle)]"
            >
              <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-500" />
              <span>Emergency stop is on. Publishing and engagement are paused.</span>
              <Button size="sm" onClick={() => handleNavigate("settings")}>
                Manage
              </Button>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-10">
          {oauthBanner && (
            <div className="mb-6">
              <Notice kind={oauthBanner.kind === "ok" ? "ok" : "error"}>
                <span className="flex items-center justify-between gap-3">
                  {oauthBanner.text}
                  <button type="button" onClick={() => setOauthBanner(null)} className="cursor-pointer underline">
                    Dismiss
                  </button>
                </span>
              </Notice>
            </div>
          )}
          {!overview && loading ? (
            <EmptyState>
              Loading your workspace...
            </EmptyState>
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

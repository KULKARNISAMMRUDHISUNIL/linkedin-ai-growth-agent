import React, { useEffect, useState } from "react";
import { AlertOctagon, Trash2, Unplug } from "lucide-react";
import { Button, Notice, PageHeader, SegmentedControl } from "../components/ui";
import { api, setAuthToken } from "../lib/api";
import { ThemePreference } from "../lib/theme";
import { CapabilityEntry } from "../types";

interface SettingsPageProps {
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onRefreshGlobal: () => void;
  onDeletedAccount: () => void;
}

export function SettingsPage({
  themePref,
  onChangeTheme,
  onRefreshGlobal,
  onDeletedAccount,
}: SettingsPageProps) {
  const [settings, setSettings] = useState({
    engagement_mode: "approval",
    global_emergency_stop: false,
    default_timezone: "Asia/Kolkata",
    inactivity_threshold_days: 7,
    reminder_cooldown_hours: 48,
    max_daily_comments: 10,
    comment_cooldown_minutes: 15,
    auto_publish_scheduled: true,
    auto_approve_low_risk_mentions: false,
    monitored_topics: [] as string[],
  });
  const [liStatus, setLiStatus] = useState<{
    account: { connection_mode: string; display_name: string; scopes: string[] };
    oauth_configured: boolean;
    capabilities: Record<string, CapabilityEntry>;
  } | null>(null);
  const [integrations, setIntegrations] = useState({
    linkedin_configured: false,
    linkedin_client_id_masked: "",
    linkedin_redirect_uri: "http://localhost:8001/api/v1/linkedin/callback",
    linkedin_scopes: "openid profile email w_member_social",
    gemini_configured: false,
  });
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [redirectUri, setRedirectUri] = useState("http://localhost:8001/api/v1/linkedin/callback");
  const [scopes, setScopes] = useState("openid profile email w_member_social");
  const [geminiKey, setGeminiKey] = useState("");
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; action: string; resource_type: string; created_at: string }>>([]);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function load() {
    const [s, li, integ, logs] = await Promise.all([
      api.get<typeof settings>("/settings"),
      api.get<NonNullable<typeof liStatus>>("/linkedin/status"),
      api.get<typeof integrations>("/settings/integrations"),
      api.get<typeof auditLogs>("/audit-logs"),
    ]);
    setSettings(s);
    setLiStatus(li);
    setIntegrations(integ);
    setRedirectUri(integ.linkedin_redirect_uri || "http://localhost:8001/api/v1/linkedin/callback");
    setScopes(integ.linkedin_scopes || "openid profile email w_member_social");
    setAuditLogs(logs);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSaveIntegrations(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErrMsg("");
    try {
      await api.put("/settings/integrations", {
        linkedin_client_id: clientId || undefined,
        linkedin_client_secret: clientSecret || undefined,
        linkedin_redirect_uri: redirectUri || undefined,
        linkedin_scopes: scopes || undefined,
        gemini_api_key: geminiKey || undefined,
      });
      setClientId("");
      setClientSecret("");
      setGeminiKey("");
      setMsg("Integration credentials saved to local .env. You can now click Connect with LinkedIn.");
      await load();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not save credentials.");
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await api.patch("/settings", settings);
    setMsg("Automation settings saved.");
    onRefreshGlobal();
  }

  async function handleEmergencyStop() {
    const next = !settings.global_emergency_stop;
    await api.post("/settings/emergency-stop", { paused: next });
    setSettings((prev) => ({ ...prev, global_emergency_stop: next }));
    setMsg(next ? "GLOBAL EMERGENCY STOP ACTIVATED. All automated posting & engagement paused." : "Automation resumed.");
    onRefreshGlobal();
    load();
  }

  async function handleConnectOAuth() {
    setErrMsg("");
    const res = await api.get<{ configured: boolean; authorization_url: string | null; message?: string }>("/linkedin/connect-url");
    if (res.configured && res.authorization_url) {
      window.location.href = res.authorization_url;
    } else {
      setErrMsg(res.message || "Enter your LinkedIn Client ID & Client Secret below first.");
    }
  }

  async function handleDisconnect() {
    await api.post("/linkedin/disconnect");
    setMsg("LinkedIn account disconnected and encrypted tokens cleared.");
    load();
    onRefreshGlobal();
  }

  async function handleDeleteAccount() {
    await api.del("/auth/account");
    setAuthToken(null);
    onDeletedAccount();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Connections, automation rules, and safety controls." />

      {msg && (
        <Notice kind="ok">
          {msg}
        </Notice>
      )}
      {errMsg && (
        <Notice kind="error">
          {errMsg}
        </Notice>
      )}

      {/* Global Emergency Stop */}
      <section className="surface-card flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertOctagon className={`mt-0.5 h-6 w-6 shrink-0 ${settings.global_emergency_stop ? "text-rose-500" : "text-[var(--text-secondary)]"}`} />
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">Global Emergency Stop</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Immediately halts all scheduled post publishing and engagement approvals/executions across the backend worker.
            </p>
          </div>
        </div>
        <Button
          variant={settings.global_emergency_stop ? "primary" : "danger"}
          onClick={handleEmergencyStop}
        >
          {settings.global_emergency_stop ? "Resume Automation" : "Pause All Automation"}
        </Button>
      </section>

      {/* LinkedIn App & Gemini Credentials Setup */}
      <form onSubmit={handleSaveIntegrations} className="surface-card space-y-5 p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">
              API credentials
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              LinkedIn OAuth: <strong>{integrations.linkedin_configured ? `Configured (${integrations.linkedin_client_id_masked})` : "Not configured"}</strong> ·
              Gemini AI: <strong>{integrations.gemini_configured ? "Configured" : "Not configured (using local style engine)"}</strong>
            </p>
          </div>
        </div>

        <div className="subtle-panel space-y-2 p-3.5 text-xs text-[var(--text-secondary)]">
          <div>
            In the{" "}
            <a href="https://www.linkedin.com/developers/apps" target="_blank" rel="noreferrer" className="font-semibold text-link underline">
              LinkedIn Developer Portal
            </a>
            , add products <strong>Sign In with LinkedIn using OpenID Connect</strong> and <strong>Share on LinkedIn</strong>, then under <strong>Auth &rarr; Authorized redirect URLs for your app</strong>, register this exact URL (no trailing slash):
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[12px] break-all text-[var(--text-primary)]">
              {redirectUri}
            </code>
            <Button
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(redirectUri);
                setMsg(`Copied redirect URL: ${redirectUri}`);
              }}
            >
              Copy URL
            </Button>
          </div>
        </div>

        <div className="grid items-end gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="li-cid" className="mb-1 block text-xs font-medium">LinkedIn Client ID</label>
            <input
              id="li-cid"
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder={integrations.linkedin_configured ? "Leave blank to keep existing" : "Enter LinkedIn Client ID"}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="li-csec" className="mb-1 block text-xs font-medium">LinkedIn Client Secret</label>
            <input
              id="li-csec"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={integrations.linkedin_configured ? "Leave blank to keep existing" : "Enter LinkedIn Client Secret"}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="li-redir" className="mb-1 block text-xs font-medium">OAuth Redirect URI</label>
            <input
              id="li-redir"
              type="url"
              value={redirectUri}
              onChange={(e) => setRedirectUri(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="li-scopes" className="mb-1 block text-xs font-medium">OAuth Scopes (must match Auth &rarr; OAuth 2.0 scopes in LinkedIn Portal)</label>
            <input
              id="li-scopes"
              type="text"
              value={scopes}
              onChange={(e) => setScopes(e.target.value)}
              placeholder="openid profile email w_member_social"
              className="field"
            />
          </div>
          <div>
            <label htmlFor="gem-key" className="mb-1 block text-xs font-medium">Gemini API Key (optional for Gemini AI &amp; Vision)</label>
            <input
              id="gem-key"
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={integrations.gemini_configured ? "Leave blank to keep existing" : "AIza..."}
              className="field"
            />
          </div>
        </div>

        <Button variant="primary" type="submit">
          Save Integration Credentials
        </Button>
      </form>

      {/* LinkedIn Integration & Capability Layer */}
      {liStatus && (
        <section className="surface-card space-y-5 p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[17px] font-semibold tracking-tight">
                LinkedIn connection
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Status: <strong className="capitalize">{liStatus.account.connection_mode}</strong>
                {liStatus.account.display_name && ` · ${liStatus.account.display_name}`}
                {liStatus.account.scopes?.length > 0 && ` · Scopes: ${liStatus.account.scopes.join(", ")}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={handleConnectOAuth}
              >
                {liStatus.account.connection_mode === "oauth" ? "Reconnect LinkedIn OAuth" : "Connect with LinkedIn (OAuth 2.0)"}
              </Button>
              {liStatus.account.connection_mode !== "disconnected" && (
                <Button
                  variant="danger"
                  onClick={handleDisconnect}
                >
                  <Unplug className="h-3.5 w-3.5" /> Disconnect
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-2.5 md:grid-cols-2">
            {Object.entries(liStatus.capabilities || {}).map(([key, cap]) => (
              <div key={key} className="subtle-panel p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold capitalize">{key.replace(/_/g, " ")}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[12px] font-medium capitalize ${
                      cap.status === "available"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-slate-500/15 text-[var(--text-secondary)]"
                    }`}
                  >
                    {cap.status.replace("_", " ")}
                  </span>
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{cap.reason}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Engagement Mode & Rules */}
      <form onSubmit={handleSave} className="surface-card space-y-5 p-6">
        <h2 className="text-[17px] font-semibold tracking-tight">
          Engagement and reminders
        </h2>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold">Engagement Automation Mode</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ["suggest", "Suggest Mode", "Drafts comments for review only."],
              ["approval", "Approval Mode (Default)", "Queues comments until you explicitly approve."],
              ["limited_auto", "Limited Auto Mode", "Auto-handles strictly low-risk cases within rate caps."],
            ].map(([val, title, desc]) => (
              <label key={val} className={`cursor-pointer rounded-xl border p-3 text-xs ${settings.engagement_mode === val ? "border-accent bg-accent/8" : "border-[var(--border-subtle)]"}`}>
                <div className="flex items-center gap-2 font-semibold">
                  <input
                    type="radio"
                    name="engagement_mode"
                    value={val}
                    checked={settings.engagement_mode === val}
                    onChange={(e) => setSettings({ ...settings, engagement_mode: e.target.value })}
                  />
                  {title}
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{desc}</p>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="set-tz" className="mb-1 block text-xs font-medium">Default Timezone</label>
            <select id="set-tz" value={settings.default_timezone} onChange={(e) => setSettings({ ...settings, default_timezone: e.target.value })} className="field">
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="Europe/London">Europe/London</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-inact" className="mb-1 block text-xs font-medium">Inactivity Alert (Days)</label>
            <input id="set-inact" type="number" min={1} max={90} value={settings.inactivity_threshold_days} onChange={(e) => setSettings({ ...settings, inactivity_threshold_days: Number(e.target.value) })} className="field" />
          </div>
          <div>
            <label htmlFor="set-maxc" className="mb-1 block text-xs font-medium">Max Daily Comments</label>
            <input id="set-maxc" type="number" min={1} max={50} value={settings.max_daily_comments} onChange={(e) => setSettings({ ...settings, max_daily_comments: Number(e.target.value) })} className="field" />
          </div>
          <div>
            <label htmlFor="set-cool" className="mb-1 block text-xs font-medium">Comment Cooldown (Min)</label>
            <input id="set-cool" type="number" min={1} max={240} value={settings.comment_cooldown_minutes} onChange={(e) => setSettings({ ...settings, comment_cooldown_minutes: Number(e.target.value) })} className="field" />
          </div>
        </div>

        <Button variant="primary" type="submit">
          Save Settings
        </Button>
      </form>

      {/* Theme Appearance */}
      <section className="surface-card space-y-4 p-6">
        <h2 className="text-[17px] font-semibold tracking-tight">Appearance</h2>
        <SegmentedControl
          label="Color scheme"
          className="max-w-sm"
          value={themePref}
          onChange={onChangeTheme}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
      </section>

      {/* Audit Logs + Account Deletion */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-6">
          <h2 className="mb-3 text-[17px] font-semibold tracking-tight">Recent activity</h2>
          <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="flex items-center justify-between border-b border-[var(--border-subtle)] py-1.5">
                <span className="font-medium">{l.action}</span>
                <span className="text-[var(--text-secondary)]">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="surface-card flex flex-col justify-between p-6">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">Delete account</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Permanently erase your account, encrypted LinkedIn tokens, Knowledge Base, personality model, and drafts.
            </p>
          </div>
          <div className="mt-4">
            {!confirmDelete ? (
              <Button
                variant="danger"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete My Data &amp; Account
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={handleDeleteAccount}
                  className="bg-rose-600 text-white hover:bg-rose-700 dark:text-white"
                >
                  Confirm Permanent Deletion
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

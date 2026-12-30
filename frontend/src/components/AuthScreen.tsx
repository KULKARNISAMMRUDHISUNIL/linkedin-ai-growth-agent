import React, { useState } from "react";
import { Sparkles, ShieldCheck } from "lucide-react";
import { api, setAuthToken } from "../lib/api";

interface AuthScreenProps {
  onAuthenticated: () => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { email, full_name: fullName, password };
      const res = await api.post<{ access_token: string }>(endpoint, body);
      setAuthToken(res.access_token);
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="grid w-full max-w-4xl gap-6 md:grid-cols-2">
        <div className="surface-card flex flex-col justify-between p-7">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0a66c2]/12 px-3 py-1 text-xs font-semibold text-[#0a66c2] dark:text-sky-400">
              <Sparkles className="h-3.5 w-3.5" />
              Personal LinkedIn AI Growth Agent
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight">
              Your authentic voice, connected directly to your LinkedIn account.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              Create your workspace, connect your real LinkedIn account via OAuth 2.0,
              import your real LinkedIn archive, and publish scheduled posts directly to your feed.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Official LinkedIn OAuth 2.0 with encrypted token storage</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Zero fake or fabricated data — grounded strictly in your real activity</span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>Global Emergency Stop & Asia/Kolkata smart scheduling</span>
              </li>
            </ul>
          </div>
          <p className="mt-8 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-secondary)]">
            After signing in, connect your LinkedIn Developer App credentials and authorize your LinkedIn profile in one click.
          </p>
        </div>

        <div className="surface-card p-7">
          <div className="flex gap-2 rounded-xl bg-[var(--bg-subtle)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                mode === "register"
                  ? "bg-[var(--bg-surface)] shadow-sm"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition ${
                mode === "login"
                  ? "bg-[var(--bg-surface)] shadow-sm"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  name="full_name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                  placeholder="Your full name"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium">
                Email
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                placeholder="you@domain.com"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium">
                Password
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                placeholder="Minimum 6 characters"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-400"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#0a66c2] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#004182] disabled:opacity-60"
            >
              {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Workspace"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { Button, Notice, SegmentedControl } from "./ui";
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
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <h1 className="text-center text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[56px]">
        Your voice. Amplified.
      </h1>
      <p className="mt-4 max-w-md text-balance text-center text-[17px] text-[var(--text-secondary)] sm:text-[19px]">
        Plan, write, and schedule LinkedIn posts that sound like you.
      </p>

      <div className="surface-card mt-10 w-full max-w-[400px] p-6">
        <SegmentedControl
          label="Account access"
          value={mode}
          onChange={(next) => {
            setMode(next);
            setError("");
          }}
          options={[
            { value: "register", label: "Create Account" },
            { value: "login", label: "Sign In" },
          ]}
        />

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
                className="field"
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
              className="field"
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
              className="field"
              placeholder="Minimum 6 characters"
            />
          </div>

          {error && (
            <Notice kind="error">{error}</Notice>
          )}

          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={loading}
            className="w-full"
          >
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Workspace"}
          </Button>
        </form>
      </div>

      <p className="mt-6 max-w-[400px] text-balance text-center text-xs text-[var(--text-secondary)]">
        Official LinkedIn sign-in, encrypted tokens, and no made-up data.
      </p>
    </main>
  );
}

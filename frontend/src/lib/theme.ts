export type ThemePreference = "system" | "light" | "dark";

export function getStoredThemePreference(): ThemePreference {
  try {
    const val = localStorage.getItem("color-scheme");
    if (val === "light" || val === "dark") return val;
  } catch {
    // ignore storage restriction
  }
  return "system";
}

export function getEffectiveTheme(pref: ThemePreference): "light" | "dark" {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function applyThemePreference(pref: ThemePreference): void {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (pref === "system") {
    try {
      localStorage.removeItem("color-scheme");
    } catch {
      // ignore
    }
    if (meta) meta.setAttribute("content", "light dark");
    return;
  }
  try {
    localStorage.setItem("color-scheme", pref);
  } catch {
    // ignore
  }
  if (meta) meta.setAttribute("content", pref);
}

export function toggleTwoStateTheme(currentPref: ThemePreference): ThemePreference {
  const systemIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const renderedIsDark = currentPref === "dark" || (currentPref === "system" && systemIsDark);
  const target: "light" | "dark" = renderedIsDark ? "light" : "dark";
  const matchesSystem = (target === "dark") === systemIsDark;
  const nextPref: ThemePreference = matchesSystem ? "system" : target;
  applyThemePreference(nextPref);
  return nextPref;
}

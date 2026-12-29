"use client";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";

type Theme = "light" | "dark" | "system";

function readTheme(): Theme {
  const saved = localStorage.getItem("theme");
  return saved === "light" || saved === "dark" ? saved : "system";
}

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("theme-change", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("theme-change", update);
  };
}

export default function ThemeSwitcher() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system");

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    function applyTheme() {
      const isDark =
        theme === "dark" || (theme === "system" && media.matches);

      document.documentElement.classList.toggle("dark", isDark);
    }

    applyTheme();

    media.addEventListener("change", applyTheme);

    return () => media.removeEventListener("change", applyTheme);
  }, [theme]);

  function changeTheme(value: Theme) {
    localStorage.setItem("theme", value);
    window.dispatchEvent(new Event("theme-change"));
  }
const t = useTranslations("Navbar");
  return (
    <select

  aria-label={t("theme")}

  value={theme}

  onChange={(e) => changeTheme(e.target.value as Theme)}

  className="cursor-pointer bg-transparent text-sm outline-none"

>

  <option value="system">💻 {t("system")}</option>

  <option value="light">☀️ {t("light")}</option>

  <option value="dark">🌙 {t("dark")}</option>

</select>
  );
}
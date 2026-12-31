"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";

type Theme = "light" | "dark";
const ThemeContext = createContext<{ dark: boolean; toggle: () => void } | null>(null);
const darkMode = "(prefers-color-scheme: dark)";

function subscribe(notify: () => void) {
  const media = window.matchMedia(darkMode);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function ThemeDocument({
  initial,
  cookie,
  children,
}: {
  initial: Theme | undefined;
  cookie: string;
  children: ReactNode;
}) {
  const [theme, setTheme] = useState(initial);
  const prefersDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(darkMode).matches,
    () => false,
  );
  const dark = theme ? theme === "dark" : prefersDark;

  function toggle() {
    const next = dark ? "light" : "dark";
    setTheme(next);
    document.cookie = `${cookie}=${next}; Max-Age=31536000; Path=/; Secure; SameSite=Lax`;
  }

  return (
    <html lang="ru" data-theme={theme}>
      <body>
        <ThemeContext.Provider value={{ dark, toggle }}>{children}</ThemeContext.Provider>
      </body>
    </html>
  );
}

export function ThemeToggle({ className }: { className: string }) {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("Missing theme provider");
  const { dark, toggle } = context;
  const label = dark ? "Включить светлую тему" : "Включить тёмную тему";
  return (
    <button className={className} type="button" onClick={toggle} aria-label={label} title={label}>
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {dark ? (
          <>
            <circle cx="12" cy="12" r="5.5" />
            <path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" />
          </>
        ) : (
          <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />
        )}
      </svg>
    </button>
  );
}

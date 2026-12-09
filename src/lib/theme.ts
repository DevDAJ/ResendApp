export type Theme = "system" | "light" | "dark";

const KEY = "theme";

export function nextTheme(t: Theme): Theme {
  if (t === "system") return "light";
  if (t === "light") return "dark";
  return "system";
}

export function getTheme(): Theme {
  if (typeof window === "undefined") return "system";
  const stored = localStorage.getItem(KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function applyTheme(t: Theme): void {
  if (t === "system") {
    localStorage.removeItem(KEY);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(KEY, t);
    document.documentElement.dataset.theme = t;
  }
}

// Inline script for <head> so the saved theme applies before first paint.
export const themeScript = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

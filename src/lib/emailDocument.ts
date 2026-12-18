import { textToHtml } from "../../supabase/functions/_shared/textHtml";

// Wraps an email body in a document styled like the app. Plain-text mail follows light/dark;
// HTML mail that declares its own colours keeps a light sheet, while HTML mail without colours
// follows light/dark too.
export function declaresColours(html: string): boolean {
  return /(?:^|[\s;"'{])(?:background(?:-color)?|color)\s*:|bgcolor\s*=|<font[^>]+color\s*=/i.test(
    html,
  );
}

export type DarkMode = "theme" | "invert" | "none";
// How an HTML email can follow dark mode:
// "theme"  – declares no colours: restyle with the app's dark palette.
// "invert" – declares colours but its backgrounds are white (or unset) and it has no background images: invert lightness, keep hues, re-invert media.
// "none"   – anything else (coloured backgrounds, background images): keep the white sheet.

export function isWhiteish(value: string): boolean {
  let v = value.trim().toLowerCase();
  v = v.replace(/!important\s*$/, "").trim();
  if (["white", "transparent", "none", "inherit", "initial", "unset"].includes(v)) {
    return true;
  }
  const hex = v.match(/^#([0-9a-f]+)$/i);
  if (hex) {
    const h = hex[1];
    let r: number;
    let g: number;
    let b: number;
    if (h.length === 3 || h.length === 4) {
      r = parseInt(h[0] + h[0], 16);
      g = parseInt(h[1] + h[1], 16);
      b = parseInt(h[2] + h[2], 16);
    } else if (h.length === 6 || h.length === 8) {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
    } else {
      return false;
    }
    return r >= 0xf0 && g >= 0xf0 && b >= 0xf0;
  }
  const rgb = v.match(/^rgba?\((.+)\)$/);
  if (rgb) {
    const inner = rgb[1].trim();
    // comma or space separated, ignore alpha (alpha may follow / or space or comma)
    let parts: string[];
    if (inner.includes(",")) {
      parts = inner.split(",").map((p) => p.trim());
    } else {
      // space separated, possibly with / for alpha
      const noSlash = inner.split("/")[0].trim();
      parts = noSlash.split(/\s+/).filter(Boolean);
    }
    if (parts.length >= 3) {
      const r = Number(parts[0]);
      const g = Number(parts[1]);
      const b = Number(parts[2]);
      if ([r, g, b].every((n) => Number.isFinite(n))) {
        return r >= 240 && g >= 240 && b >= 240;
      }
    }
  }
  return false;
}

export function darkMode(html: string): DarkMode {
  if (!declaresColours(html)) return "theme";
  if (/url\s*\(|\bbackground\s*=/i.test(html)) return "none";

  const values: string[] = [];
  for (const m of html.matchAll(/background-color\s*:\s*([^;"'}]+)/gi)) {
    values.push(m[1]);
  }
  for (const m of html.matchAll(/background\s*:\s*([^;"'}]+)/gi)) {
    const raw = m[1].trim();
    const rgb = raw.match(/rgba?\([^)]+\)/i);
    if (rgb) {
      values.push(rgb[0]);
    } else {
      values.push(raw.split(/\s+/)[0]);
    }
  }
  for (const m of html.matchAll(/bgcolor\s*=\s*["']?([^"'\s>]+)/gi)) {
    values.push(m[1]);
  }

  return values.every((v) => isWhiteish(v)) ? "invert" : "none";
}

export function emailDocument(html: string, text: string): string {
  if (html.trim()) {
    const mode = darkMode(html);
    const extra = mode === "theme" ? DARK : mode === "invert" ? INVERT : "";
    return `<!doctype html><meta charset="utf-8"><base target="_blank"><style>${BASE}${extra}</style>${html}`;
  }
  return `<!doctype html><meta charset="utf-8"><base target="_blank"><style>${BASE}${DARK}</style><div class="plain">${textToHtml(text)}</div>`;
}

const FONT =
  'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const BASE = `:root{color-scheme:light}html,body{margin:0}body{padding:20px 24px;font:15px/1.6 ${FONT};color:#1c1b19;background:#ffffff;overflow-wrap:anywhere}a{color:#5b5bd6;text-underline-offset:2px}img{max-width:100%;height:auto}pre{margin:0;white-space:pre-wrap;font:inherit}.plain{white-space:pre-wrap}blockquote{margin:4px 0;padding-left:12px;border-left:2px solid #e7e4df;color:#57534e}::selection{background:#5b5bd6;color:#ffffff}`;
const DARK = `:root{color-scheme:light dark}@media (prefers-color-scheme: dark){body{color:#ececef;background:#1c1c21}a{color:#8b8cf5}blockquote{border-color:#26262c;color:#b4b4bc}::selection{background:#8b8cf5;color:#0f0f11}}`;
// Lightness flip that keeps hues; contrast 0.78 maps white to the app's dark sheet (~#1c1c1c) and black to ~#e3e3e3.
const INVERT = `:root{color-scheme:light dark}@media (prefers-color-scheme: dark){html{filter:invert(1) hue-rotate(180deg) contrast(0.78);background:#ffffff}img,video,svg,canvas,iframe{filter:contrast(1.282) hue-rotate(180deg) invert(1)}}`;

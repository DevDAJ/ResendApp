import { escapeHtml } from "./escapeHtml";

// Wraps an email body in a document styled like the app. Plain-text mail follows light/dark;
// HTML mail that declares its own colours keeps a light sheet, while HTML mail without colours
// follows light/dark too.
export function declaresColours(html: string): boolean {
  return /(?:^|[\s;"'{])(?:background(?:-color)?|color)\s*:|bgcolor\s*=|<font[^>]+color\s*=/i.test(
    html,
  );
}

export function emailDocument(html: string, text: string): string {
  if (html.trim()) {
    return `<!doctype html><meta charset="utf-8"><style>${BASE}${declaresColours(html) ? "" : DARK}</style>${html}`;
  }
  return `<!doctype html><meta charset="utf-8"><style>${BASE}${DARK}</style><pre>${escapeHtml(text)}</pre>`;
}

const FONT =
  'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const BASE = `:root{color-scheme:light}html,body{margin:0}body{padding:20px 24px;font:15px/1.6 ${FONT};color:#1c1b19;background:#ffffff;overflow-wrap:anywhere}a{color:#5b5bd6;text-underline-offset:2px}img{max-width:100%;height:auto}pre{margin:0;white-space:pre-wrap;font:inherit}blockquote{margin:0;padding-left:12px;border-left:2px solid #e7e4df;color:#57534e}::selection{background:#5b5bd6;color:#ffffff}`;
const DARK = `:root{color-scheme:light dark}@media (prefers-color-scheme: dark){body{color:#ececef;background:#1c1c21}a{color:#8b8cf5}blockquote{border-color:#26262c;color:#b4b4bc}::selection{background:#8b8cf5;color:#0f0f11}}`;

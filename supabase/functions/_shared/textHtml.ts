/** HTML for a plain-text email: escaped, links clickable, "> " lines as nested <blockquote>s. Wrap the result in an element with white-space:pre-wrap. */
export function textToHtml(text: string, quoteStyle = ""): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let out = "";
  let i = 0;

  const flushQuote = (group: string[]) => {
    const style = quoteStyle ? ` style="${quoteStyle}"` : "";
    out += `<blockquote${style}>${textToHtml(group.join("\n"), quoteStyle)}</blockquote>`;
  };

  while (i < lines.length) {
    const m = lines[i].match(/^>\s?(.*)$/);
    if (m) {
      const group: string[] = [];
      while (i < lines.length) {
        const qm = lines[i].match(/^>\s?(.*)$/);
        if (!qm) break;
        group.push(qm[1]);
        i++;
      }
      flushQuote(group);
      continue;
    }

    out += linkify(escapeHtml(lines[i])) + "<br>";
    i++;
  }

  // Drop <br> immediately before a blockquote (blockquote is already a block break).
  out = out.replace(/<br>(?=<blockquote\b)/g, "");
  // Drop trailing <br>.
  if (out.endsWith("<br>")) {
    out = out.slice(0, -4);
  }
  return out;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function linkify(escaped: string): string {
  // Stop at escaped quotes/brackets so "https://a.com" doesn't swallow &quot;.
  return escaped.replace(/https?:\/\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<])+/g, (match) => {
    let url = match;
    let trailing = "";
    while (url.length > 0 && /[.,;:!?)\]]/.test(url[url.length - 1])) {
      trailing = url[url.length - 1] + trailing;
      url = url.slice(0, -1);
    }
    if (!url) {
      return match;
    }
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>${trailing}`;
  });
}

export const QUOTE_STYLE =
  "margin:0 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex;color:#666";

/** Full HTML body sent to recipients. */
export function emailHtml(text: string): string {
  return `<div style="white-space:pre-wrap">${textToHtml(text, QUOTE_STYLE)}</div>`;
}

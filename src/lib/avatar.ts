function emailPart(addr: string): string {
  const match = addr.match(/<([^>]+)>/);
  return (match ? match[1] : addr).trim().toLowerCase();
}

export function senderName(addr: string): string {
  const trimmed = addr.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/^"?([^"<]+?)"?\s*<[^>]+>$/);
  if (match) {
    const name = match[1].trim();
    if (name) return name;
  }
  return trimmed.replace(/^<|>$/g, "");
}

export function initials(addr: string): string {
  const name = senderName(addr).trim();
  if (!name) return "?";
  if (name.includes("@")) {
    const local = name.split("@")[0] || name;
    const letter = local.match(/[A-Za-z0-9]/);
    return (letter ? letter[0] : "?").toUpperCase();
  }
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => {
    const m = part.match(/[A-Za-z0-9]/);
    return (m ? m[0] : "").toUpperCase();
  });
  const result = letters.join("");
  return result || "?";
}

export function avatarHue(addr: string): number {
  const value = emailPart(addr);
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 8;
}

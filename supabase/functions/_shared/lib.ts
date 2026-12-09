export const MAX_BODY = 900_000; // keep under 1 MiB
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // total per email; Resend caps a whole email at 40 MB after base64
export const MAX_ATTACHMENTS = 10;

export type Upload = { path: string; name: string };

export type EmailAttachment = {
  name: string;
  size: number;
  contentType: string;
  path: string;
};

export type Category = "primary" | "promotions";

export type EmailRow = {
  direction: "in" | "out";
  from_addr: string;
  to_addrs: string[];
  subject: string;
  text_body: string;
  html_body: string;
  attachments: EmailAttachment[];
  created_at: string;
};

export function truncate(s: string | null | undefined): string {
  if (s === null || s === undefined) {
    return "";
  }
  return s.length > MAX_BODY ? s.slice(0, MAX_BODY) : s;
}

export function parseRecipients(to: unknown): string[] | null {
  if (typeof to !== "string") {
    return null;
  }

  const recipients = to
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean);

  if (recipients.length === 0 || recipients.some((address) => !address.includes("@"))) {
    return null;
  }

  return recipients;
}

export function safeName(filename: unknown): string {
  const value = String(filename ?? "")
    .replace(/[\/\\\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 200);
  if (value === "" || value === "." || value === "..") {
    return "attachment";
  }
  return value;
}

export function parseUploads(list: unknown, uid: string): Upload[] | null {
  if (!Array.isArray(list) || list.length > MAX_ATTACHMENTS) {
    return null;
  }

  const prefix = `uploads/${uid}/`;
  const parsed: Upload[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const { path, name } = item as { path?: unknown; name?: unknown };
    if (typeof path !== "string" || typeof name !== "string") {
      return null;
    }
    if (!path.startsWith(prefix) || path.includes("..")) {
      return null;
    }
    parsed.push({ path, name: safeName(name) });
  }

  return parsed;
}

export function categorize(from: unknown, headers: unknown): Category {
  const raw = typeof from === "string" ? from : "";
  const match = raw.match(/<([^<>]+)>\s*$/);
  const address = (match ? match[1] : raw).trim().toLowerCase();
  const at = address.lastIndexOf("@");
  const domain = at === -1 ? "" : address.slice(at + 1);
  if (domain === "linkedin.com" || domain.endsWith(".linkedin.com")) {
    return "promotions";
  }

  if (headers && typeof headers === "object") {
    const record = headers as Record<string, unknown>;
    const lower: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      lower[key.toLowerCase()] = value;
    }
    if ("list-unsubscribe" in lower || "list-id" in lower) {
      return "promotions";
    }
    const precedence = lower["precedence"];
    if (typeof precedence === "string") {
      const value = precedence.trim().toLowerCase();
      if (value === "bulk" || value === "list") {
        return "promotions";
      }
    }
  }

  return "primary";
}

export function pushPayload(
  email: { from?: unknown; subject?: unknown },
  id: string,
): { title: string; body: string; emailId: string } {
  return {
    title: String(email.from || "New email").slice(0, 100),
    body: String(email.subject || "(no subject)").slice(0, 200),
    emailId: id,
  };
}

export function toRow(
  email: {
    from?: unknown;
    to?: unknown;
    subject?: unknown;
    text?: string | null;
    html?: string | null;
    created_at?: string;
  },
  direction: "in" | "out",
  attachments: EmailAttachment[] = [],
): EmailRow {
  const to = email.to;
  return {
    direction,
    from_addr: typeof email.from === "string" ? email.from : "",
    to_addrs: Array.isArray(to)
      ? (to.filter((v) => typeof v === "string") as string[])
      : typeof to === "string"
        ? [to]
        : [],
    subject: typeof email.subject === "string" ? email.subject : "",
    text_body: truncate(email.text),
    html_body: truncate(email.html),
    attachments,
    created_at: email.created_at ? new Date(email.created_at).toISOString() : new Date().toISOString(),
  };
}

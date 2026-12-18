/** Plain text from an HTML email body (drops style/script, tags and common entities). */
export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Bare address from "Name <a@b.c>" or "a@b.c" (trimmed). */
export function bareAddress(addr: string): string {
  const matches = [...addr.matchAll(/<([^<>]*)>/g)];
  const last = matches[matches.length - 1];
  return (last ? last[1] : addr).trim();
}

export type Draft = { to: string; subject: string; body: string; quote: string };

/** Prefilled reply for an email. */
export function replyDraft(email: {
  direction: "in" | "out";
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  createdAt: Date;
}): Draft {
  const to =
    email.direction === "in" ? bareAddress(email.from) : email.to.map(bareAddress).join(", ");

  const subjectTrimmed = email.subject.trim();
  const subject = /^re:/i.test(subjectTrimmed) ? subjectTrimmed : ("Re: " + subjectTrimmed).trim();

  const date = email.createdAt.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const sender = email.direction === "out" ? "you" : email.from.trim();
  const quoted = (email.text || htmlToText(email.html))
    .trim()
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
  const quote = `On ${date}, ${sender} wrote:\n${quoted}`;

  return { to, subject, body: "", quote };
}

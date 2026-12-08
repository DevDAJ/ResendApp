export const MAX_BODY = 900_000; // Firestore doc limit is 1 MiB
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // total per email; Resend caps a whole email at 40 MB after base64
export const MAX_ATTACHMENTS = 10;

export function truncate(s) {
  if (s === null || s === undefined) {
    return "";
  }
  return s.length > MAX_BODY ? s.slice(0, MAX_BODY) : s;
}

export function parseRecipients(to) {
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

export function safeName(filename) {
  const value = String(filename ?? "")
    .replace(/[\/\\\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 200);
  if (value === "" || value === "." || value === "..") {
    return "attachment";
  }
  return value;
}

export function parseUploads(list, uid) {
  if (!Array.isArray(list) || list.length > MAX_ATTACHMENTS) {
    return null;
  }

  const prefix = `uploads/${uid}/`;
  const parsed = [];
  for (const item of list) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const { path, name } = item;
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

export function pushData(email, id) {
  return {
    title: String(email.from || "New email").slice(0, 100),
    body: String(email.subject || "(no subject)").slice(0, 200),
    emailId: id,
  };
}

const DEAD_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

export function deadTokens(tokens, responses) {
  const dead = [];
  responses.forEach((response, index) => {
    if (response.success === false && DEAD_TOKEN_CODES.has(response.error?.code)) {
      dead.push(tokens[index]);
    }
  });
  return dead;
}

export function toDoc(email, direction, attachments = []) {
  return {
    direction,
    from: email.from ?? "",
    to: Array.isArray(email.to) ? email.to : [email.to].filter(Boolean),
    subject: email.subject ?? "",
    text: truncate(email.text),
    html: truncate(email.html),
    attachments,
    createdAt: email.created_at ? new Date(email.created_at) : new Date(),
  };
}

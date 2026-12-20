import { createClient } from "npm:@supabase/supabase-js@2";
import { Resend } from "npm:resend@6";

import { admin } from "../_shared/admin.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { MAX_ATTACHMENT_BYTES, parseRecipients, parseUploads, toRow } from "../_shared/lib.ts";
import { emailHtml } from "../_shared/textHtml.ts";

const MAX_TEXT = 100_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method Not Allowed" }, 405);
  }

  // The owner email lives only in the SQL is_owner() function.
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    {
      db: { schema: "mail" },
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    },
  );
  const {
    data: { user },
  } = await userClient.auth.getUser();
  const { data: isOwner } = await userClient.rpc("is_owner");
  if (!user || isOwner !== true) {
    return json({ error: "You are not allowed to send email." }, 403);
  }

  let input: { to?: unknown; subject?: unknown; text?: unknown; attachments?: unknown };
  try {
    input = await req.json();
  } catch {
    return json({ error: "Invalid email." }, 400);
  }

  const to = parseRecipients(input.to);
  const { subject, text } = input;
  const uploads = parseUploads(input.attachments ?? [], user.id);
  if (
    !to ||
    typeof subject !== "string" ||
    typeof text !== "string" ||
    text.length > MAX_TEXT ||
    !uploads
  ) {
    return json({ error: "Invalid email." }, 400);
  }

  const bucket = admin.storage.from("mail");

  // Check sizes before downloading anything.
  const files: { name: string; path: string; size: number; contentType: string }[] = [];
  let total = 0;
  for (const u of uploads) {
    const slash = u.path.lastIndexOf("/");
    const dir = u.path.slice(0, slash);
    const fileName = u.path.slice(slash + 1);
    const { data: listed } = await bucket.list(dir, { search: fileName });
    const object = listed?.find((o) => o.name === fileName);
    if (!object) {
      return json({ error: "Attachment not found." }, 400);
    }
    const size = Number(object.metadata?.size ?? 0);
    total += size;
    if (total > MAX_ATTACHMENT_BYTES) {
      return json({ error: "Attachments are larger than 25 MB." }, 400);
    }
    files.push({
      name: u.name,
      path: u.path,
      size,
      contentType: object.metadata?.mimetype ?? "application/octet-stream",
    });
  }

  const attachments = [];
  for (const f of files) {
    const { data: blob, error } = await bucket.download(f.path);
    if (error || !blob) {
      return json({ error: "Attachment not found." }, 400);
    }
    attachments.push({
      filename: f.name,
      content: new Uint8Array(await blob.arrayBuffer()),
      contentType: f.contentType,
    });
  }

  const from = Deno.env.get("FROM_ADDRESS")!;
  const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);
  const { data, error } = await resend.emails.send({
    from,
    to,
    subject,
    text,
    html: emailHtml(text),
    ...(attachments.length > 0 ? { attachments } : {}),
  });
  if (error || !data) {
    return json({ error: error?.message ?? "Could not send email." }, 502);
  }

  const { error: insertError } = await admin.from("emails").insert({
    id: data.id,
    ...toRow(
      { from, to, subject, text, created_at: new Date().toISOString() },
      "out",
      files.map(({ name, size, contentType, path }) => ({ name, size, contentType, path })),
    ),
    delivery_status: "sent",
  });
  if (insertError) {
    // The email already went out; don't make the client retry and send it twice.
    console.error("Sent but could not save to Sent", insertError);
  }

  return json({ id: data.id });
});

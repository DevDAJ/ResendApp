import { Resend } from "npm:resend@6";
import { Webhook } from "npm:svix@1";

import { admin } from "../_shared/admin.ts";
import { categorize, type EmailAttachment, pushPayload, safeName, toRow } from "../_shared/lib.ts";
import { notifyAll } from "../_shared/push.ts";

// Resend delivery events for mail we sent.
const DELIVERY_EVENTS: Record<string, string> = {
  "email.sent": "sent",
  "email.delivery_delayed": "delayed",
  "email.delivered": "delivered",
  "email.complained": "complained",
  "email.bounced": "bounced",
  "email.failed": "failed",
};

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const body = await req.text();
  let event: { type: string; data: { email_id: string } };
  try {
    event = new Webhook(Deno.env.get("RESEND_WEBHOOK_SECRET")!).verify(body, {
      "svix-id": req.headers.get("svix-id") ?? "",
      "svix-timestamp": req.headers.get("svix-timestamp") ?? "",
      "svix-signature": req.headers.get("svix-signature") ?? "",
    }) as typeof event;
  } catch (error) {
    console.error("Invalid webhook signature", error);
    return new Response("Unauthorized", { status: 401 });
  }

  const status = DELIVERY_EVENTS[event.type];
  if (status) {
    // shortcut: an event for mail not in the table (sent outside this app) updates nothing and is dropped.
    const { error } = await admin.rpc("record_delivery_status", { email_id: event.data.email_id, status });
    if (error) {
      console.error("Could not record delivery status", error);
      return new Response("Could not record status", { status: 500 });
    }
    return new Response("OK");
  }

  if (event.type !== "email.received") {
    return new Response("Ignored");
  }

  const id = event.data.email_id;
  const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);
  const { data, error } = await resend.emails.receiving.get(id);
  if (error || !data) {
    console.error("Could not fetch received email", error);
    return new Response("Could not fetch email", { status: 500 });
  }

  // Any failure below returns 500 so Resend retries; paths are deterministic, so retries overwrite.
  const attachments: EmailAttachment[] = [];
  if (data.attachments?.length) {
    try {
      const { data: list, error: listError } = await resend.emails.receiving.attachments.list({
        emailId: id,
        limit: 100,
      });
      if (listError || !list) throw listError ?? new Error("No attachment list");

      for (const a of list.data) {
        // Inline images are already embedded in the HTML as data: URIs.
        if (a.content_disposition === "inline" && a.content_id) continue;

        const response = await fetch(a.download_url);
        if (!response.ok) throw new Error(`Attachment download failed: ${response.status}`);

        const name = safeName(a.filename);
        const path = `attachments/${id}/${a.id}/${name}`;
        const { error: uploadError } = await admin.storage
          .from("mail")
          .upload(path, new Uint8Array(await response.arrayBuffer()), {
            contentType: a.content_type,
            upsert: true,
          });
        if (uploadError) throw uploadError;

        attachments.push({ name, size: a.size, contentType: a.content_type, path });
      }
    } catch (err) {
      console.error("Could not store attachments", err);
      return new Response("Could not store attachments", { status: 500 });
    }
  }

  const category = categorize(data.from, (data as { headers?: unknown }).headers);

  // Insert only if new, so a retried webhook never notifies twice.
  const { data: inserted, error: insertError } = await admin
    .from("emails")
    .upsert({ id, ...toRow(data, "in", attachments), category }, { onConflict: "id", ignoreDuplicates: true })
    .select("id, category");
  if (insertError) {
    console.error("Could not save email", insertError);
    return new Response("Could not save email", { status: 500 });
  }

  if (inserted.length > 0 && inserted[0].category === "primary") {
    await notifyAll(pushPayload(data, id));
  }
  return new Response("OK");
});

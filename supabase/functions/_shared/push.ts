import webpush from "npm:web-push@3.6.7";
import { admin } from "./admin.ts";

type PushPayload = { title: string; body: string; emailId: string };

let vapidReady = false;

function ensureVapid() {
  if (vapidReady) return true;
  const subject = Deno.env.get("VAPID_SUBJECT");
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!subject || !publicKey || !privateKey) {
    console.warn("VAPID env vars are missing; skipping push notifications.");
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidReady = true;
  return true;
}

export async function notifyAll(payload: PushPayload): Promise<void> {
  if (!ensureVapid()) return;

  const { data, error } = await admin
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth");
  if (error) {
    console.error("Could not load push subscriptions", error);
    return;
  }
  const subs = data ?? [];
  if (subs.length === 0) return;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload),
          { TTL: 86400, urgency: "high" },
        );
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          const { error: delError } = await admin
            .from("push_subscriptions")
            .delete()
            .eq("endpoint", sub.endpoint);
          if (delError) {
            console.error("Could not delete stale push subscription", delError);
          }
        } else {
          console.error("Push notification failed", err);
        }
      }
    }),
  );
}

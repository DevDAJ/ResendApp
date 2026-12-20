import {
  createClient,
  FunctionsHttpError,
  type SupabaseClient as BaseClient,
} from "@supabase/supabase-js";

// The app's tables live in the mail schema (see the mail_schema migration).
type SupabaseClient = BaseClient<any, "mail">;

import { demoClient, isDemo } from "./demo";
import { urlBase64ToUint8Array } from "./urlBase64ToUint8Array";

let instance: SupabaseClient | null = null;

/**
 * Lazily create the client so the prerendered SPA shell can import this
 * module in Node without touching browser-only APIs.
 */
export function getSupabase(): SupabaseClient {
  if (typeof window === "undefined") {
    throw new Error("Supabase can only be used in the browser.");
  }
  if (isDemo()) return demoClient as unknown as SupabaseClient;
  instance ??= createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_ANON_KEY,
    { db: { schema: "mail" } },
  );
  return instance;
}

export async function signIn() {
  const { error } = await getSupabase().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOut() {
  await getSupabase().auth.signOut();
}

export async function isOwner(): Promise<boolean> {
  const { data, error } = await getSupabase().rpc("is_owner");
  if (error) throw error;
  return data === true;
}

export type SendEmailData = {
  to: string;
  subject: string;
  text: string;
  attachments: { path: string; name: string }[];
};

export async function sendEmail(data: SendEmailData): Promise<{ id: string }> {
  const { data: result, error } = await getSupabase().functions.invoke<{ id: string }>(
    "send-email",
    { body: data },
  );
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null);
      if (body?.error) throw new Error(body.error);
    }
    throw error;
  }
  return result!;
}

export async function fileUrl(path: string): Promise<string> {
  const { data, error } = await getSupabase().storage.from("mail").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function uploadFile(path: string, file: File) {
  const { error } = await getSupabase()
    .storage.from("mail")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw error;
}

function pushSupported() {
  return (
    !isDemo() && "Notification" in window && "PushManager" in window && "serviceWorker" in navigator
  );
}

async function saveSubscription() {
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(import.meta.env.VITE_VAPID_PUBLIC_KEY),
    }));
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await getSupabase()
    .from("push_subscriptions")
    .upsert({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth }, { onConflict: "endpoint" });
  if (error) throw error;
}

export async function enablePush(): Promise<"enabled" | "denied" | "unsupported"> {
  if (!pushSupported()) {
    return "unsupported";
  }
  // Ask before any other await: Safari only allows the prompt directly inside the click.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return "denied";
  }
  await saveSubscription();
  return "enabled";
}

export async function refreshPushToken(): Promise<void> {
  try {
    if (pushSupported() && Notification.permission === "granted") {
      await saveSubscription();
    }
  } catch (cause) {
    console.warn("Could not refresh push subscription.", cause);
  }
}

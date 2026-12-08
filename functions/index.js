import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { Resend } from "resend";
import { Webhook } from "svix";

import {
  deadTokens,
  MAX_ATTACHMENT_BYTES,
  parseRecipients,
  parseUploads,
  pushData,
  safeName,
  toDoc,
} from "./lib.js";

initializeApp();
const db = getFirestore();
// Lazy: the default bucket is only known at runtime (FIREBASE_CONFIG), not at import.
const bucket = () => getStorage().bucket();

const RESEND_API_KEY = defineSecret("RESEND_API_KEY");
const RESEND_WEBHOOK_SECRET = defineSecret("RESEND_WEBHOOK_SECRET");
const ALLOWED_EMAIL = defineString("ALLOWED_EMAIL");
const FROM_ADDRESS = defineString("FROM_ADDRESS");

const MAX_TEXT = 100_000;

export const resendWebhook = onRequest(
  { secrets: [RESEND_API_KEY, RESEND_WEBHOOK_SECRET], timeoutSeconds: 300, memory: "1GiB" },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).send("Method Not Allowed");
      return;
    }

    let event;
    try {
      event = new Webhook(RESEND_WEBHOOK_SECRET.value()).verify(req.rawBody.toString("utf8"), {
        "svix-id": req.get("svix-id"),
        "svix-timestamp": req.get("svix-timestamp"),
        "svix-signature": req.get("svix-signature"),
      });
    } catch (error) {
      logger.error("Invalid webhook signature", error);
      res.status(401).send("Unauthorized");
      return;
    }

    if (event.type !== "email.received") {
      res.status(200).send("Ignored");
      return;
    }

    const resend = new Resend(RESEND_API_KEY.value());
    const id = event.data.email_id;
    const { data, error } = await resend.emails.receiving.get(id);

    if (error) {
      logger.error("Could not fetch received email", error);
      res.status(500).send("Could not fetch email");
      return;
    }

    const attachments = [];
    if (data.attachments?.length) {
      try {
        const { data: list, error: listError } = await resend.emails.receiving.attachments.list({
          emailId: id,
          limit: 100,
        });
        if (listError) {
          logger.error("Could not list attachments", listError);
          res.status(500).send("Could not list attachments");
          return;
        }

        for (const a of list.data) {
          if (a.content_disposition === "inline" && a.content_id) {
            continue;
          }

          const response = await fetch(a.download_url);
          if (!response.ok) {
            throw new Error(`Could not download attachment: ${response.status}`);
          }

          const name = safeName(a.filename);
          const path = `attachments/${id}/${a.id}/${name}`;
          await bucket().file(path).save(Buffer.from(await response.arrayBuffer()), {
            contentType: a.content_type,
            resumable: false,
          });

          attachments.push({ name, size: a.size, contentType: a.content_type, path });
        }
      } catch (error) {
        logger.error("Could not store attachments", error);
        res.status(500).send("Could not store attachments");
        return;
      }
    }

    await db.collection("emails").doc(id).set(toDoc(data, "in", attachments));
    res.status(200).send("OK");
  },
);

export const sendEmail = onCall(
  { secrets: [RESEND_API_KEY], timeoutSeconds: 120, memory: "1GiB" },
  async (req) => {
    if (
      req.auth?.token.email !== ALLOWED_EMAIL.value() ||
      req.auth.token.email_verified !== true
    ) {
      throw new HttpsError("permission-denied", "You are not allowed to send email.");
    }

    const to = parseRecipients(req.data?.to);
    const subject = req.data?.subject;
    const text = req.data?.text;
    const uploads = parseUploads(req.data?.attachments ?? [], req.auth.uid);

    if (
      !to ||
      typeof subject !== "string" ||
      typeof text !== "string" ||
      text.length > MAX_TEXT ||
      !uploads
    ) {
      throw new HttpsError("invalid-argument", "Invalid email.");
    }

    const files = [];
    let total = 0;
    for (const u of uploads) {
      const file = bucket().file(u.path);
      let meta;
      try {
        [meta] = await file.getMetadata();
      } catch {
        throw new HttpsError("invalid-argument", "Attachment not found.");
      }

      const size = Number(meta.size);
      total += size;
      if (total > MAX_ATTACHMENT_BYTES) {
        throw new HttpsError("invalid-argument", "Attachments are larger than 25 MB.");
      }

      const [content] = await file.download();
      files.push({
        upload: u,
        size,
        contentType: meta.contentType ?? "application/octet-stream",
        content,
      });
    }

    const resend = new Resend(RESEND_API_KEY.value());
    const payload = {
      from: FROM_ADDRESS.value(),
      to,
      subject,
      text,
    };
    if (files.length > 0) {
      payload.attachments = files.map((f) => ({
        filename: f.upload.name,
        content: f.content,
        contentType: f.contentType,
      }));
    }

    const { data, error } = await resend.emails.send(payload);

    if (error) {
      throw new HttpsError("internal", error.message);
    }

    await db
      .collection("emails")
      .doc(data.id)
      .set(
        toDoc(
          { from: FROM_ADDRESS.value(), to, subject, text, created_at: new Date().toISOString() },
          "out",
          files.map((f) => ({
            name: f.upload.name,
            size: f.size,
            contentType: f.contentType,
            path: f.upload.path,
          })),
        ),
      );

    return { id: data.id };
  },
);

export const notifyNewEmail = onDocumentCreated("emails/{id}", async (event) => {
  const email = event.data?.data();
  if (!email || email.direction !== "in") {
    return;
  }

  const snap = await db.collection("pushTokens").get();
  const tokens = snap.docs.map((d) => d.id);
  if (tokens.length === 0) {
    return;
  }

  // shortcut: sendEachForMulticast accepts at most 500 tokens; this app has a single user.
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    data: pushData(email, event.params.id),
    webpush: { headers: { Urgency: "high", TTL: "86400" } },
  });

  const dead = deadTokens(tokens, res.responses);
  await Promise.all(dead.map((t) => db.collection("pushTokens").doc(t).delete()));
});

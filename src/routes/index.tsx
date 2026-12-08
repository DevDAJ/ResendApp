import { createFileRoute } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from "react";

import { escapeHtml } from "../lib/escapeHtml";
import { formatBytes } from "../lib/formatBytes";
import { safeName } from "../lib/safeName";
import {
  enablePush,
  fileUrl,
  getSupabase,
  isOwner,
  refreshPushToken,
  sendEmail,
  signIn,
  signOut,
  uploadFile,
} from "../lib/supabase";
import { useUser } from "../lib/useUser";

export const Route = createFileRoute("/")({ component: App });

type Direction = "in" | "out";

type Attachment = {
  name: string;
  size: number;
  contentType: string;
  path: string;
};

type Email = {
  id: string;
  direction: Direction;
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  attachments: Attachment[];
  createdAt: Date;
};

type EmailRow = {
  id: string;
  direction: Direction;
  from_addr: string;
  to_addrs: string[];
  subject: string;
  text_body: string;
  html_body: string;
  attachments: Attachment[];
  created_at: string;
};

function fromRow(row: EmailRow): Email {
  return {
    id: row.id,
    direction: row.direction,
    from: row.from_addr,
    to: row.to_addrs,
    subject: row.subject,
    text: row.text_body,
    html: row.html_body,
    attachments: row.attachments ?? [],
    createdAt: new Date(row.created_at),
  };
}

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;

const buttonBase =
  "inline-flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50";
const buttonPrimary = `${buttonBase} bg-gray-900 text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300`;
const buttonSecondary = `${buttonBase} border border-gray-300 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800`;
const inputClass =
  "rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

function App() {
  const { user, loading } = useUser();

  if (loading) {
    return <p className="p-6 text-sm text-gray-500 dark:text-gray-400">Loading…</p>;
  }

  if (!user) {
    return <SignIn />;
  }

  return <Mailbox />;
}

function SignIn() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");

  async function handleSignIn() {
    setSigningIn(true);
    setError("");
    try {
      // Redirects to Google; the page reloads signed in.
      await signIn();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed.");
      setSigningIn(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Mail</h1>
      <button type="button" onClick={handleSignIn} disabled={signingIn} className={buttonPrimary}>
        {signingIn ? "Signing in…" : "Sign in with Google"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}
    </main>
  );
}

function Mailbox() {
  const [tab, setTab] = useState<Direction>("in");
  const [emails, setEmails] = useState<Email[]>([]);
  const [selected, setSelected] = useState<Email | null>(null);
  const [denied, setDenied] = useState(false);
  const [listError, setListError] = useState("");
  const [showNotify, setShowNotify] = useState(false);
  const [notifyMessage, setNotifyMessage] = useState("");
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const composeRef = useRef<HTMLDialogElement>(null);

  // RLS returns an empty list (not an error) to other accounts, so ask explicitly.
  useEffect(() => {
    isOwner()
      .then((ok) => setDenied(!ok))
      .catch(() => setListError("Could not load mail."));
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    let cancelled = false;

    supabase
      .from("emails")
      .select("*")
      .eq("direction", tab)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setListError("Could not load mail.");
          return;
        }
        setListError("");
        setEmails((current) => {
          // Keep rows that arrived over realtime while the query was in flight.
          const loaded = (data as EmailRow[]).map(fromRow);
          const ids = new Set(loaded.map((e) => e.id));
          return [...current.filter((e) => !ids.has(e.id)), ...loaded];
        });
      });

    const channel = supabase
      .channel(`emails-${tab}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "emails", filter: `direction=eq.${tab}` },
        (payload) => {
          const email = fromRow(payload.new as EmailRow);
          setEmails((current) =>
            current.some((e) => e.id === email.id) ? current : [email, ...current],
          );
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [tab]);

  useEffect(() => {
    if ("Notification" in window && Notification.permission !== "granted") {
      setShowNotify(true);
    }
    void refreshPushToken();
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("email");
    if (id) {
      setDeepLink(id);
      setTab("in");
    }
  }, []);

  useEffect(() => {
    if (!deepLink) {
      return;
    }

    const email = emails.find((item) => item.id === deepLink);
    if (!email) {
      return;
    }

    setSelected(email);
    setDeepLink(null);
    history.replaceState(null, "", "/");
  }, [deepLink, emails]);

  function changeTab(next: Direction) {
    setTab(next);
    setSelected(null);
    setEmails([]);
  }

  async function handleSignOut() {
    await signOut();
  }

  async function handleEnablePush() {
    let result;
    try {
      result = await enablePush();
    } catch (cause) {
      console.error(cause);
      setNotifyMessage("Could not turn on notifications. Try again.");
      return;
    }
    if (result === "enabled") {
      setShowNotify(false);
      setNotifyMessage("");
    } else if (result === "denied") {
      setNotifyMessage("Notifications are blocked in your browser settings.");
    } else {
      setNotifyMessage("On iPhone, add this app to your Home Screen first to get notifications.");
    }
  }

  if (denied) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm text-gray-700 dark:text-gray-300">This account is not allowed.</p>
        <button type="button" onClick={handleSignOut} className={buttonSecondary}>
          Sign out
        </button>
      </main>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
        <h1 className="text-lg font-semibold">Mail</h1>
        <div className="ml-auto flex items-center gap-2">
          {showNotify ? (
            <button type="button" onClick={handleEnablePush} className={buttonSecondary}>
              Notify me
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => composeRef.current?.showModal()}
            className={buttonPrimary}
          >
            Compose
          </button>
          <button type="button" onClick={handleSignOut} className={buttonSecondary}>
            Sign out
          </button>
        </div>
      </header>

      {notifyMessage ? (
        <p
          role="status"
          className="border-b border-gray-200 px-4 py-2 text-sm text-gray-600 dark:border-gray-800 dark:text-gray-400"
        >
          {notifyMessage}
        </p>
      ) : null}

      <div className="flex gap-1 border-b border-gray-200 px-4 py-2 dark:border-gray-800">
        <button
          type="button"
          aria-pressed={tab === "in"}
          onClick={() => changeTab("in")}
          className={
            tab === "in"
              ? `${buttonBase} bg-gray-200 text-gray-900 dark:bg-gray-800 dark:text-gray-100`
              : `${buttonBase} text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800`
          }
        >
          Inbox
        </button>
        <button
          type="button"
          aria-pressed={tab === "out"}
          onClick={() => changeTab("out")}
          className={
            tab === "out"
              ? `${buttonBase} bg-gray-200 text-gray-900 dark:bg-gray-800 dark:text-gray-100`
              : `${buttonBase} text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800`
          }
        >
          Sent
        </button>
      </div>

      <main className="grid flex-1 md:grid-cols-[22rem_minmax(0,1fr)]">
        <section
          className={`border-gray-200 dark:border-gray-800 md:border-r ${
            selected ? "hidden md:block" : "block"
          }`}
        >
          {listError ? (
            <p role="alert" className="p-4 text-sm text-red-600 dark:text-red-400">
              {listError}
            </p>
          ) : emails.length === 0 ? (
            <p className="p-4 text-sm text-gray-500 dark:text-gray-400">No mail.</p>
          ) : (
            <ul>
              {emails.map((email) => (
                <li key={email.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(email)}
                    className="w-full border-b border-gray-200 px-4 py-3 text-left hover:bg-gray-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-800 dark:hover:bg-gray-900"
                  >
                    <span className="block truncate text-sm font-medium">
                      {tab === "in" ? email.from : email.to.join(", ")}
                    </span>
                    <span className="block truncate text-sm text-gray-700 dark:text-gray-300">
                      {email.subject || "(no subject)"}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                      <span>{formatDate(email)}</span>
                      {email.attachments?.length ? (
                        <span aria-label={`${email.attachments.length} attachments`}>
                          📎 {email.attachments.length}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={selected ? "block" : "hidden md:block"}>
          {selected ? (
            <Reader email={selected} onBack={() => setSelected(null)} />
          ) : (
            <p className="p-4 text-sm text-gray-500 dark:text-gray-400">Select an email.</p>
          )}
        </section>
      </main>

      <ComposeDialog dialogRef={composeRef} />
    </div>
  );
}

function Reader({ email, onBack }: { email: Email; onBack: () => void }) {
  const [attachmentError, setAttachmentError] = useState("");
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const attachments = email.attachments ?? [];

  useEffect(() => {
    let cancelled = false;
    const currentAttachments = email.attachments ?? [];
    setAttachmentError("");
    setAttachmentUrls({});

    if (currentAttachments.length === 0) {
      return () => {
        cancelled = true;
      };
    }

    void Promise.all(
      currentAttachments.map(async (attachment) => {
        try {
          const url = await fileUrl(attachment.path);
          if (!cancelled) {
            setAttachmentUrls((current) => ({ ...current, [attachment.path]: url }));
          }
        } catch {
          if (!cancelled) {
            setAttachmentError("Could not open attachment.");
          }
        }
      }),
    );

    return () => {
      cancelled = true;
    };
  }, [email.id, email.attachments]);

  const body =
    email.html ||
    `<pre style="white-space:pre-wrap;font-family:system-ui">${escapeHtml(email.text)}</pre>`;

  return (
    <article className="p-4">
      <button type="button" onClick={onBack} className={`${buttonSecondary} mb-3 md:hidden`}>
        Back
      </button>
      <h2 className="text-xl font-semibold">{email.subject || "(no subject)"}</h2>
      <dl className="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-400">
        <div>
          <dt className="inline font-medium">From: </dt>
          <dd className="inline">{email.from}</dd>
        </div>
        <div>
          <dt className="inline font-medium">To: </dt>
          <dd className="inline">{email.to.join(", ")}</dd>
        </div>
        <div>
          <dt className="inline font-medium">Date: </dt>
          <dd className="inline">{formatDate(email)}</dd>
        </div>
      </dl>

      {attachments.length > 0 ? (
        <div className="mt-4">
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Attachments</p>
          <ul className="mt-2 space-y-2">
            {attachments.map((attachment) => {
              const url = attachmentUrls[attachment.path];
              const label = `${attachment.name} (${formatBytes(attachment.size)})`;

              return (
                <li key={attachment.path}>
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={attachment.name}
                      className="text-sm text-blue-700 underline hover:text-blue-900 dark:text-blue-400 dark:hover:text-blue-200"
                    >
                      {label}
                    </a>
                  ) : (
                    <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {attachmentError ? (
            <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
              {attachmentError}
            </p>
          ) : null}
        </div>
      ) : null}

      <iframe
        sandbox=""
        referrerPolicy="no-referrer"
        srcDoc={body}
        title="Email body"
        className="mt-4 h-[70vh] w-full rounded-md border border-gray-200 bg-white dark:border-gray-800"
      />
    </article>
  );
}

function ComposeDialog({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const tooLarge = totalBytes > MAX_ATTACHMENT_BYTES;
  const tooMany = files.length > MAX_ATTACHMENTS;

  function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const next = Array.from(event.target.files ?? []);
    if (next.length > 0) {
      setFiles((current) => [...current, ...next]);
    }
    event.target.value = "";
  }

  function removeFile(index: number) {
    setFiles((current) => current.filter((_, i) => i !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || tooLarge || tooMany) {
      return;
    }

    setSending(true);
    setError("");
    setStatus("");
    try {
      const { data } = await getSupabase().auth.getSession();
      const uid = data.session?.user.id;
      if (!uid) {
        throw new Error("You must be signed in to send email.");
      }

      const attachments: { path: string; name: string }[] = [];
      if (files.length > 0) {
        setStatus("Uploading…");
      }
      for (const file of files) {
        const path = `uploads/${uid}/${crypto.randomUUID()}/${safeName(file.name)}`;
        await uploadFile(path, file);
        attachments.push({ path, name: file.name });
      }

      setStatus("Sending…");
      await sendEmail({ to, subject, text: body, attachments });
      setTo("");
      setSubject("");
      setBody("");
      setFiles([]);
      dialogRef.current?.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send email.");
    } finally {
      setSending(false);
      setStatus("");
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="compose-title"
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-gray-200 bg-white p-0 text-gray-900 backdrop:bg-black/40 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
        <h2 id="compose-title" className="text-lg font-semibold">
          Compose
        </h2>

        <div className="flex flex-col gap-1">
          <label htmlFor="compose-to" className="text-sm font-medium">
            To
          </label>
          <input
            id="compose-to"
            type="text"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            placeholder="you@example.com, them@example.com"
            className={inputClass}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="compose-subject" className="text-sm font-medium">
            Subject
          </label>
          <input
            id="compose-subject"
            type="text"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className={inputClass}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="compose-body" className="text-sm font-medium">
            Body
          </label>
          <textarea
            id="compose-body"
            rows={8}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className={`${inputClass} resize-y`}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="compose-files" className="text-sm font-medium">
            Attachments
          </label>
          <input
            id="compose-files"
            type="file"
            multiple
            onChange={handleFilesChange}
            className="text-sm"
          />
          {files.length > 0 ? (
            <ul className="space-y-2">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span className="truncate text-gray-700 dark:text-gray-300">
                    {file.name} ({formatBytes(file.size)})
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    aria-label={`Remove ${file.name}`}
                    className={buttonSecondary}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Total: {formatBytes(totalBytes)}. Up to {MAX_ATTACHMENTS} files, 25 MB total.
          </p>
          {tooMany ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              You can attach up to {MAX_ATTACHMENTS} files.
            </p>
          ) : null}
          {tooLarge ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              Attachments are larger than 25 MB total.
            </p>
          ) : null}
        </div>

        {status ? <p className="text-sm text-gray-600 dark:text-gray-400">{status}</p> : null}
        {error ? (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className={buttonSecondary}
          >
            Cancel
          </button>
          <button type="submit" disabled={sending || tooLarge || tooMany} className={buttonPrimary}>
            {sending ? status || "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function formatDate(email: Email): string {
  return email.createdAt.toLocaleString();
}

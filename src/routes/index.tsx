import { createFileRoute } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type RefObject,
} from "react";

import {
  IconArrowLeft,
  IconBell,
  IconFile,
  IconGoogle,
  IconInbox,
  IconLogOut,
  IconMail,
  IconMonitor,
  IconMoon,
  IconPaperclip,
  IconPencil,
  IconReply,
  IconSearch,
  IconSun,
  IconX,
} from "../components/icons";
import { avatarHue, initials, senderName } from "../lib/avatar";
import { dayLabel } from "../lib/dayLabel";
import { darkMode, emailDocument } from "../lib/emailDocument";
import { formatBytes } from "../lib/formatBytes";
import { htmlToText, replyDraft, type Draft } from "../lib/reply";
import { safeName } from "../lib/safeName";
import { searchFilter } from "../lib/searchPattern";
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
import { applyTheme, getTheme, nextTheme, type Theme } from "../lib/theme";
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
const PAGE_SIZE = 50;

const button =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50";
const buttonPrimary = `${button} bg-accent text-accent-ink shadow-[0_1px_2px_rgb(0_0_0/0.12)] hover:brightness-110`;
const buttonGhost = `${button} text-ink-2 hover:bg-panel hover:text-ink`;
const iconButton =
  "inline-flex size-9 items-center justify-center rounded-lg text-ink-2 transition-colors duration-150 hover:bg-panel hover:text-ink";
const fieldClass =
  "w-full bg-transparent text-sm text-ink placeholder:text-ink-3 focus:outline-none";

const avatarColors = [
  "bg-[#fde2d4] text-[#8a3b12] dark:bg-[#3a2219] dark:text-[#f6b892]",
  "bg-[#dbeafe] text-[#1e4f8a] dark:bg-[#172a45] dark:text-[#9cc3f5]",
  "bg-[#dcf2e3] text-[#1d6b3a] dark:bg-[#16301f] dark:text-[#8fd9a8]",
  "bg-[#f3e1f7] text-[#7a2f8a] dark:bg-[#33203a] dark:text-[#dba5ea]",
  "bg-[#fdf0c4] text-[#7a5a0c] dark:bg-[#352c12] dark:text-[#ecd07a]",
  "bg-[#d9f1f3] text-[#155f68] dark:bg-[#132f33] dark:text-[#86d3dc]",
  "bg-[#fde0e4] text-[#8f2639] dark:bg-[#3a1b22] dark:text-[#f2a3b1]",
  "bg-[#e5e4fb] text-[#3b3aa0] dark:bg-[#232347] dark:text-[#b3b3f7]",
];

function Avatar({ addr, size = "size-8" }: { addr: string; size?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex ${size} shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarColors[avatarHue(addr)]}`}
    >
      {initials(addr)}
    </span>
  );
}

function rowTime(date: Date): string {
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function pageQuery(tab: Direction, query: string, offset: number) {
  let q = getSupabase().from("emails").select("*").eq("direction", tab);
  const filter = searchFilter(query);
  if (filter) q = q.or(filter);
  return q
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
}

function App() {
  const { user, loading } = useUser();

  if (loading) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper p-6">
        <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-ink">
          <IconMail className="size-6" />
        </div>
        <p className="sr-only">Loading…</p>
      </main>
    );
  }

  if (!user) {
    return <SignIn />;
  }

  return <Mailbox />;
}

const themeLabels: Record<Theme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

function ThemeButton({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    setTheme(getTheme());
  }, []);

  const label = themeLabels[theme];
  const nextLabel = themeLabels[nextTheme(theme)];
  const Icon = theme === "light" ? IconSun : theme === "dark" ? IconMoon : IconMonitor;

  function handleClick() {
    const t = nextTheme(theme);
    applyTheme(t);
    setTheme(t);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={className ? `${iconButton} ${className}` : iconButton}
      aria-label={`Theme: ${label}. Switch to ${nextLabel}`}
      title={`Theme: ${label}`}
    >
      <Icon className="size-4" />
    </button>
  );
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
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-paper p-6">
      <ThemeButton className="absolute right-3 top-3" />
      <div className="flex flex-col items-center text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-ink">
          <IconMail className="size-6" />
        </div>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-ink">Mail</h1>
        <p className="mt-1 text-sm text-ink-2">Private mail for your domain.</p>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="mt-8 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line bg-raised px-4 text-sm font-medium text-ink shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-colors duration-150 hover:bg-panel disabled:cursor-not-allowed disabled:opacity-50"
        >
          <IconGoogle className="size-[18px]" />
          {signingIn ? "Signing in…" : "Continue with Google"}
        </button>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}

function Mailbox() {
  const [tab, setTab] = useState<Direction>("in");
  const [emails, setEmails] = useState<Email[]>([]);
  const [selected, setSelected] = useState<Email | null>(null);
  const [denied, setDenied] = useState(false);
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showNotify, setShowNotify] = useState(false);
  const [notifyMessage, setNotifyMessage] = useState("");
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<(Draft & { key: number }) | null>(null);
  const composeRef = useRef<HTMLDialogElement>(null);
  const desktopSearchRef = useRef<HTMLInputElement>(null);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    const timeout = setTimeout(() => {
      setQuery(search);
    }, 300);

    return () => clearTimeout(timeout);
  }, [search]);

  // RLS returns an empty list (not an error) to other accounts, so ask explicitly.
  useEffect(() => {
    isOwner()
      .then((ok) => setDenied(!ok))
      .catch(() => setListError("Could not load mail."));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setEmails([]);
    setHasMore(false);

    pageQuery(tab, query, 0).then(({ data, error }) => {
      if (cancelled) return;
      if (error) {
        setListError("Could not load mail.");
        setLoading(false);
        return;
      }
      setListError("");
      setHasMore((data?.length ?? 0) === PAGE_SIZE);
      setEmails((current) => {
        // Keep rows that arrived over realtime while the query was in flight.
        const loaded = (data as EmailRow[]).map(fromRow);
        const ids = new Set(loaded.map((e) => e.id));
        return [...current.filter((e) => !ids.has(e.id)), ...loaded];
      });
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [tab, query]);

  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase
      .channel(`emails-${tab}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "emails", filter: `direction=eq.${tab}` },
        (payload) => {
          if (searchFilter(queryRef.current) !== null) return;
          const email = fromRow(payload.new as EmailRow);
          setEmails((current) =>
            current.some((e) => e.id === email.id) ? current : [email, ...current],
          );
        },
      )
      .subscribe();

    return () => {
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
    setHasMore(false);
  }

  function openCompose() {
    composeRef.current?.showModal();
  }

  function reply(email: Email) {
    setDraft({ ...replyDraft(email), key: Date.now() });
    composeRef.current?.showModal();
  }

  async function handleSignOut() {
    await signOut();
  }

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    const offset = emails.length;
    const requestedTab = tabRef.current;
    const requestedQuery = queryRef.current;
    try {
      const { data, error } = await pageQuery(requestedTab, requestedQuery, offset);

      if (tabRef.current !== requestedTab || queryRef.current !== requestedQuery) return;

      if (error) {
        setListError("Could not load mail.");
        return;
      }
      const loaded = (data as EmailRow[]).map(fromRow);
      setEmails((current) => {
        const ids = new Set(current.map((e) => e.id));
        const toAppend = loaded.filter((e) => !ids.has(e.id));
        return [...current, ...toAppend];
      });
      setHasMore((data?.length ?? 0) === PAGE_SIZE);
    } catch {
      if (tabRef.current !== requestedTab || queryRef.current !== requestedQuery) return;
      setListError("Could not load mail.");
    } finally {
      setLoadingMore(false);
    }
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.defaultPrevented) return;
      if (composeRef.current?.open) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
          return;
        }
      }

      if (event.key === "j" || event.key === "k") {
        if (emails.length === 0) return;
        const index = selected ? emails.findIndex((e) => e.id === selected.id) : -1;
        const next =
          event.key === "j"
            ? index === -1
              ? emails[0]
              : emails[Math.min(index + 1, emails.length - 1)]
            : index === -1
              ? emails[0]
              : emails[Math.max(index - 1, 0)];
        if (next) {
          setSelected(next);
          requestAnimationFrame(() => {
            document
              .querySelector<HTMLElement>(`[data-email-id="${CSS.escape(next.id)}"]`)
              ?.scrollIntoView({ block: "nearest" });
          });
        }
        return;
      }

      if (event.key === "r") {
        if (selected) {
          event.preventDefault();
          setDraft({ ...replyDraft(selected), key: Date.now() });
          composeRef.current?.showModal();
        }
        return;
      }

      if (event.key === "c") {
        event.preventDefault();
        composeRef.current?.showModal();
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        const input =
          desktopSearchRef.current?.offsetParent !== null
            ? desktopSearchRef.current
            : mobileSearchRef.current;
        input?.focus();
        return;
      }

      if (event.key === "Escape") {
        if (selected) {
          setSelected(null);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [emails, selected]);

  const searchInput = (
    <div className="relative hidden flex-1 md:block md:max-w-md">
      <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
      <input
        ref={desktopSearchRef}
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search mail (/)"
        aria-label="Search mail"
        aria-keyshortcuts="/"
        className="h-9 w-full rounded-lg border border-line bg-raised pr-3 pl-9 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
      />
    </div>
  );

  const mobileSearch = (
    <div
      className={`border-b border-line bg-panel px-3 pb-2 md:hidden ${selected ? "hidden" : ""}`}
    >
      <div className="relative">
        <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
        <input
          ref={mobileSearchRef}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search mail"
          aria-label="Search mail"
          aria-keyshortcuts="/"
          className="h-9 w-full rounded-lg border border-line bg-raised pr-3 pl-9 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
        />
      </div>
    </div>
  );

  if (denied) {
    return (
      <main className="relative flex min-h-dvh flex-col items-center justify-center bg-paper p-6">
        <ThemeButton className="absolute right-3 top-3" />
        <div className="flex flex-col items-center text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-ink">
            <IconMail className="size-6" />
          </div>
          <h1 className="mt-5 text-lg font-semibold text-ink">This account can&apos;t use Mail</h1>
          <p className="mt-1 text-sm text-ink-2">
            Sign in with the account set up for this mailbox.
          </p>
          <button type="button" onClick={handleSignOut} className={`${buttonGhost} mt-6`}>
            <IconLogOut className="size-4" />
            Sign out
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="flex h-dvh flex-col bg-paper">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 sm:px-4">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-ink">
            <IconMail className="size-4" />
          </div>
          <span className="hidden text-[15px] font-semibold tracking-tight text-ink sm:inline">
            Mail
          </span>
        </div>

        <div className="flex rounded-lg bg-paper p-0.5 ring-1 ring-line">
          <button
            type="button"
            aria-pressed={tab === "in"}
            onClick={() => changeTab("in")}
            className={`h-8 rounded-md px-3 text-sm font-medium transition-colors duration-150 ${
              tab === "in"
                ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                : "text-ink-2 hover:text-ink"
            }`}
          >
            Inbox
          </button>
          <button
            type="button"
            aria-pressed={tab === "out"}
            onClick={() => changeTab("out")}
            className={`h-8 rounded-md px-3 text-sm font-medium transition-colors duration-150 ${
              tab === "out"
                ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                : "text-ink-2 hover:text-ink"
            }`}
          >
            Sent
          </button>
        </div>

        {searchInput}

        <div className="ml-auto flex items-center gap-1">
          {showNotify ? (
            <button
              type="button"
              onClick={handleEnablePush}
              className={buttonGhost}
              aria-label="Turn on notifications"
            >
              <IconBell className="size-4" />
              <span className="hidden sm:inline">Notify me</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={openCompose}
            className={buttonPrimary}
            aria-label="Compose"
            title="Compose (c)"
            aria-keyshortcuts="c"
          >
            <IconPencil className="size-4" />
            <span className="hidden sm:inline">Compose</span>
          </button>
          <ThemeButton />
          <button
            type="button"
            onClick={handleSignOut}
            className={iconButton}
            aria-label="Sign out"
            title="Sign out"
          >
            <IconLogOut className="size-4" />
          </button>
        </div>
      </header>

      {mobileSearch}

      {notifyMessage ? (
        <p role="status" className="border-b border-line bg-accent-soft px-4 py-2 text-sm text-ink">
          {notifyMessage}
        </p>
      ) : null}

      <main className="grid min-h-0 flex-1 md:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
        <section
          className={`min-h-0 overflow-y-auto border-line md:border-r ${selected ? "hidden md:block" : "block"}`}
        >
          {listError ? (
            <p role="alert" className="p-4 text-sm text-danger">
              {listError}
            </p>
          ) : loading && emails.length === 0 ? (
            <ul aria-hidden="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <li
                  key={i}
                  className="flex gap-3 border-b border-line px-4 py-3 motion-reduce:animate-none animate-pulse"
                >
                  <div className="size-8 rounded-full bg-panel" />
                  <div className="min-w-0 flex-1">
                    <div className="h-3 w-2/5 rounded bg-panel" />
                    <div className="mt-2 h-3 w-4/5 rounded bg-panel" />
                    <div className="mt-2 h-3 w-3/5 rounded bg-panel" />
                  </div>
                </li>
              ))}
            </ul>
          ) : emails.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <IconInbox className="size-8 text-ink-3" />
              <p className="mt-3 text-sm font-medium text-ink">
                {searchFilter(query)
                  ? `No results for "${search}"`
                  : tab === "in"
                    ? "No mail yet"
                    : "Nothing sent yet"}
              </p>
              <p className="mt-1 text-sm text-ink-2">
                {searchFilter(query)
                  ? "Try a sender, a subject or a word from the message."
                  : tab === "in"
                    ? "Mail sent to your domain appears here as it arrives."
                    : "Mail you send from Compose appears here."}
              </p>
            </div>
          ) : (
            <>
              {groupByDay(emails).map((group) => (
                <div key={group.label}>
                  <div className="sticky top-0 z-10 border-b border-line bg-paper/95 px-4 py-1.5 text-xs font-medium text-ink-3 backdrop-blur">
                    {group.label}
                  </div>
                  <ul>
                    {group.items.map((email) => {
                      const counterpart = tab === "in" ? email.from : (email.to[0] ?? "");
                      const displayName =
                        tab === "in"
                          ? senderName(email.from)
                          : email.to.map((addr) => senderName(addr)).join(", ");
                      const snippet = (email.text || htmlToText(email.html))
                        .replace(/\s+/g, " ")
                        .trim()
                        .slice(0, 160);
                      const isSelected = selected?.id === email.id;
                      return (
                        <li key={email.id}>
                          <button
                            type="button"
                            data-email-id={email.id}
                            onClick={() => setSelected(email)}
                            aria-current={isSelected ? "true" : undefined}
                            className={`group flex w-full gap-3 border-b border-line px-4 py-2.5 text-left transition-colors duration-150 ${
                              isSelected ? "bg-accent-soft" : "hover:bg-panel"
                            }`}
                          >
                            <Avatar addr={counterpart} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-2">
                                <span className="truncate text-sm leading-5 font-semibold text-ink">
                                  {tab === "out" ? (
                                    <span className="font-normal text-ink-3">To: </span>
                                  ) : null}
                                  {displayName || (tab === "in" ? email.from : email.to.join(", "))}
                                </span>
                                <span className="ml-auto shrink-0 text-xs text-ink-3 tabular-nums">
                                  {rowTime(email.createdAt)}
                                </span>
                              </div>
                              <p
                                className={`truncate text-sm leading-5 ${email.subject ? "text-ink" : "text-ink-3"}`}
                              >
                                {email.subject || "(no subject)"}
                              </p>
                              <div className="flex items-center gap-2">
                                <p className="truncate text-[13px] leading-5 text-ink-3">
                                  {snippet}
                                </p>
                                {email.attachments?.length ? (
                                  <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-ink-3">
                                    <IconPaperclip className="size-3.5" />
                                    <span>{email.attachments.length}</span>
                                    <span className="sr-only">attachments</span>
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {hasMore ? (
                <div className="p-2">
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="w-full rounded-lg py-3 text-sm font-medium text-accent transition-colors duration-150 hover:bg-panel disabled:opacity-50"
                  >
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section
          className={`min-h-0 overflow-y-auto bg-panel ${selected ? "block" : "hidden md:block"}`}
        >
          {selected ? (
            <Reader
              email={selected}
              onBack={() => setSelected(null)}
              onReply={() => reply(selected)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <IconMail className="size-8 text-ink-3" />
              <p className="mt-3 text-sm text-ink-2">Select an email to read it.</p>
            </div>
          )}
        </section>
      </main>

      <ComposeDialog dialogRef={composeRef} draft={draft} />
    </div>
  );
}

function groupByDay(emails: Email[]): { label: string; items: Email[] }[] {
  const groups: { label: string; items: Email[] }[] = [];
  for (const email of emails) {
    const label = dayLabel(email.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(email);
    } else {
      groups.push({ label, items: [email] });
    }
  }
  return groups;
}

function Reader({
  email,
  onBack,
  onReply,
}: {
  email: Email;
  onBack: () => void;
  onReply: () => void;
}) {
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

  const body = emailDocument(email.html, email.text);
  const plain = !email.html.trim();
  const themed = darkMode(email.html) !== "none";

  const fromName = senderName(email.from);
  const fromAddress = email.from.trim();
  const showAddress = fromName !== "" && fromName !== fromAddress;

  return (
    <article className="flex min-h-full flex-col gap-4 p-4 sm:p-6">
      <button
        type="button"
        onClick={onBack}
        className={`${buttonGhost} -ml-2 self-start md:hidden`}
      >
        <IconArrowLeft className="size-4" />
        {email.direction === "in" ? "Inbox" : "Sent"}
      </button>

      <h2 className="text-xl font-semibold tracking-tight text-ink text-balance">
        {email.subject || "(no subject)"}
      </h2>

      <div className="flex items-start gap-3">
        <Avatar addr={email.from} size="size-10" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            {fromName || fromAddress}
            {showAddress ? (
              <span className="font-normal text-ink-3">
                {" "}
                &lt;{fromAddress.replace(/^.*<|>$/g, "")}&gt;
              </span>
            ) : null}
          </p>
          <p className="truncate text-sm text-ink-2">To {email.to.join(", ")}</p>
          <p className="text-xs text-ink-3 tabular-nums sm:hidden">{formatDate(email)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <p className="hidden text-xs text-ink-3 tabular-nums sm:block">{formatDate(email)}</p>
          <button
            type="button"
            onClick={onReply}
            className={`${iconButton} sm:h-9 sm:w-auto sm:gap-2 sm:px-3.5 sm:text-sm sm:font-medium`}
            title="Reply (r)"
            aria-keyshortcuts="r"
            aria-label="Reply"
          >
            <IconReply className="size-4" />
            <span className="hidden sm:inline">Reply</span>
          </button>
        </div>
      </div>

      {attachments.length > 0 ? (
        <div>
          <ul className="flex flex-wrap gap-2">
            {attachments.map((attachment) => {
              const url = attachmentUrls[attachment.path];
              const content = (
                <>
                  <IconFile className="size-4 text-ink-3" />
                  <span className="max-w-[14rem] truncate">{attachment.name}</span>
                  <span className="text-xs text-ink-3 tabular-nums">
                    {formatBytes(attachment.size)}
                  </span>
                </>
              );
              return (
                <li key={attachment.path}>
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={attachment.name}
                      className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink transition-colors duration-150 hover:border-ink-3"
                    >
                      {content}
                    </a>
                  ) : (
                    <span className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink opacity-60">
                      {content}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {attachmentError ? (
            <p role="alert" className="mt-2 text-sm text-danger">
              {attachmentError}
            </p>
          ) : null}
        </div>
      ) : null}

      {plain ? (
        <div className="whitespace-pre-wrap break-words rounded-xl border border-line bg-raised px-6 py-5 text-[15px]/[1.6] text-ink shadow-[0_1px_3px_rgb(0_0_0/0.06)]">
          {email.text}
        </div>
      ) : (
        <iframe
          // Links open in a new tab; scripts, forms and same-origin access stay blocked.
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          srcDoc={body}
          title="Email body"
          style={{ colorScheme: themed ? undefined : "light" }}
          className={`mt-4 min-h-[60vh] w-full flex-1 rounded-xl border border-line ${themed ? "bg-raised" : "bg-white"} shadow-[0_1px_3px_rgb(0_0_0/0.06)]`}
        />
      )}
    </article>
  );
}

function ComposeDialog({
  dialogRef,
  draft,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  draft: (Draft & { key: number }) | null;
}) {
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!draft) return;
    setTo(draft.to);
    setSubject(draft.subject);
    setBody(draft.body);
    setFiles([]);
    setError("");
    requestAnimationFrame(() => {
      bodyRef.current?.focus();
      bodyRef.current?.setSelectionRange(0, 0);
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
    });
  }, [draft?.key]);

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
      className="m-0 mt-auto h-[100dvh] max-h-none w-full max-w-none bg-raised p-0 text-ink sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-line sm:shadow-[0_24px_64px_rgb(0_0_0/0.25)]"
    >
      <form onSubmit={handleSubmit} className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id="compose-title" className="text-[15px] font-semibold">
            New message
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className={iconButton}
            aria-label="Close"
          >
            <IconX className="size-4" />
          </button>
        </div>

        <div className="flex items-center gap-3 border-b border-line px-4">
          <label htmlFor="compose-to" className="w-16 shrink-0 text-sm text-ink-3">
            To
          </label>
          <input
            id="compose-to"
            type="text"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            placeholder="you@example.com, them@example.com"
            className={`h-11 ${fieldClass}`}
          />
        </div>

        <div className="flex items-center gap-3 border-b border-line px-4">
          <label htmlFor="compose-subject" className="w-16 shrink-0 text-sm text-ink-3">
            Subject
          </label>
          <input
            id="compose-subject"
            type="text"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className={`h-11 ${fieldClass}`}
          />
        </div>

        <label htmlFor="compose-body" className="sr-only">
          Message
        </label>
        <textarea
          ref={bodyRef}
          id="compose-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write your message…"
          className={`min-h-[12rem] flex-1 resize-none px-4 py-3 leading-relaxed ${fieldClass}`}
        />

        {files.length > 0 ? (
          <ul className="flex flex-wrap gap-2 px-4 pb-3">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${file.size}-${index}`}
                className="inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink"
              >
                <IconFile className="size-4 text-ink-3" />
                <span className="max-w-[14rem] truncate">{file.name}</span>
                <span className="text-xs text-ink-3 tabular-nums">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  aria-label={`Remove ${file.name}`}
                  className="rounded p-0.5 text-ink-3 transition-colors duration-150 hover:bg-raised hover:text-ink"
                >
                  <IconX className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {files.length > 0 ? (
          <p className="px-4 text-xs text-ink-3">
            {formatBytes(totalBytes)} of 25 MB · up to 10 files
          </p>
        ) : null}
        {tooMany ? (
          <p role="alert" className="px-4 text-sm text-danger">
            You can attach up to {MAX_ATTACHMENTS} files.
          </p>
        ) : null}
        {tooLarge ? (
          <p role="alert" className="px-4 text-sm text-danger">
            Attachments are larger than 25 MB total.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="px-4 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <div className="mt-auto flex items-center gap-2 border-t border-line px-4 py-3">
          <input
            id="compose-files"
            type="file"
            multiple
            onChange={handleFilesChange}
            className="sr-only"
          />
          <label htmlFor="compose-files" className={`${iconButton} cursor-pointer`}>
            <IconPaperclip className="size-[18px]" />
            <span className="sr-only">Attach files</span>
          </label>
          <span className="text-sm text-ink-3">{status}</span>
          <button
            type="submit"
            disabled={sending || tooLarge || tooMany}
            className={`${buttonPrimary} ml-auto`}
          >
            {sending ? status || "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function formatDate(email: Email): string {
  return email.createdAt.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

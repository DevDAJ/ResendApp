import { createFileRoute } from "@tanstack/react-router";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";

import {
  IconArrowLeft,
  IconBell,
  IconCheck,
  IconFile,
  IconGoogle,
  IconInbox,
  IconLogOut,
  IconMail,
  IconMailOpen,
  IconMinus,
  IconMonitor,
  IconMoon,
  IconPaperclip,
  IconPencil,
  IconReply,
  IconRestore,
  IconSearch,
  IconSun,
  IconTag,
  IconTrash,
  IconX,
} from "../components/icons";
import { avatarHue, initials, senderName } from "../lib/avatar";
import { dayLabel } from "../lib/dayLabel";
import { darkMode, emailDocument } from "../lib/emailDocument";
import { formatBytes } from "../lib/formatBytes";
import { enterDemo, isDemo } from "../lib/demo";
import { inView, VIEWS, type View } from "../lib/mailbox";
import { htmlToText, replyDraft, type Draft } from "../lib/reply";
import { textToHtml } from "../../supabase/functions/_shared/textHtml";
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
type DeliveryStatus = "sent" | "delayed" | "delivered" | "complained" | "bounced" | "failed";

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
  read: boolean;
  category: "primary" | "promotions";
  trashedAt: Date | null;
  deliveryStatus: DeliveryStatus | null;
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
  read: boolean;
  category: "primary" | "promotions";
  trashed_at: string | null;
  delivery_status: DeliveryStatus | null;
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
    read: row.read,
    category: row.category,
    trashedAt: row.trashed_at ? new Date(row.trashed_at) : null,
    deliveryStatus: row.delivery_status ?? null,
  };
}

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;
const PAGE_SIZE = 50;
const MONTHLY_LIMIT = 3000; // Resend free plan, sent and received combined

const DELIVERY: Record<DeliveryStatus, { label: string; problem: boolean }> = {
  sent: { label: "Sent", problem: false },
  delayed: { label: "Delivery delayed", problem: true },
  delivered: { label: "Delivered", problem: false },
  complained: { label: "Marked as spam", problem: true },
  bounced: { label: "Bounced", problem: true },
  failed: { label: "Failed", problem: true },
};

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

const cacheKey = (view: View, query: string) => `${view}\u0000${query}`;

function pageQuery(view: View, query: string, offset: number) {
  let q = getSupabase().from("emails").select("*");
  if (view === "inbox") {
    q = q.eq("direction", "in").eq("category", "primary").is("trashed_at", null);
  } else if (view === "promotions") {
    q = q.eq("direction", "in").eq("category", "promotions").is("trashed_at", null);
  } else if (view === "sent") {
    q = q.eq("direction", "out").is("trashed_at", null);
  } else {
    q = q.not("trashed_at", "is", null);
  }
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
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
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
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-paper p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <ThemeButton className="absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))]" />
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
        <button
          type="button"
          onClick={enterDemo}
          className="mt-3 text-sm font-medium text-accent hover:underline"
        >
          Try the demo as a guest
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
  const [view, setView] = useState<View>("inbox");
  const [emails, setEmails] = useState<Email[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [unread, setUnread] = useState({ inbox: 0, promotions: 0 });
  const [usage, setUsage] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const lastToggled = useRef<number | null>(null);
  const [selected, setSelected] = useState<Email | null>(null);
  const [denied, setDenied] = useState(false);
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
  const mainRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const pullRef = useRef<HTMLDivElement>(null);
  const pullIconRef = useRef<HTMLSpanElement>(null);
  const pullStart = useRef<number | null>(null);
  const pullDistance = useRef(0);
  const lastWheel = useRef(0);
  const wheelPulling = useRef(false);
  const wheelEnd = useRef<number | undefined>(undefined);
  const loadedFor = useRef<{ view: View; query: string } | null>(null);
  const refreshRef = useRef<() => void>(() => {});
  const dragRef = useRef<{
    onMove: (e: PointerEvent) => void;
    onEnd: () => void;
  } | null>(null);
  const cache = useRef(new Map<string, { emails: Email[]; hasMore: boolean }>());
  const arrived = useRef(new Set<string>());
  const viewRef = useRef(view);
  viewRef.current = view;
  const queryRef = useRef(query);
  queryRef.current = query;
  const emailsRef = useRef(emails);
  emailsRef.current = emails;

  function markArrived(ids: string[]) {
    for (const id of ids) arrived.current.add(id);
    setTimeout(() => {
      for (const id of ids) arrived.current.delete(id);
    }, 1000);
  }

  function setListWidth(px: number, save = false) {
    const main = mainRef.current;
    if (!main) return;
    const width = Math.round(Math.min(Math.max(px, 280), main.clientWidth - 360));
    main.style.setProperty("--list-w", `${width}px`);
    if (save) localStorage.setItem("listWidth", String(width));
  }

  function startResize(event: ReactPointerEvent<HTMLDivElement>) {
    const main = mainRef.current;
    if (!main) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    document.body.style.userSelect = "none";
    const onMove = (e: PointerEvent) => {
      setListWidth(e.clientX - main.getBoundingClientRect().left);
    };
    const onEnd = () => {
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      const value = main.style.getPropertyValue("--list-w");
      const n = Number.parseInt(value, 10);
      if (Number.isFinite(n)) localStorage.setItem("listWidth", String(n));
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    dragRef.current = { onMove, onEnd };
  }

  function resizeByKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const main = mainRef.current;
    if (!main) return;
    const current = Number.parseInt(main.style.getPropertyValue("--list-w"), 10);
    const base = Number.isFinite(current) ? current : 384; // 24rem default
    setListWidth(base + (event.key === "ArrowRight" ? 16 : -16), true);
  }

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const saved = Number.parseInt(localStorage.getItem("listWidth") ?? "", 10);
    if (Number.isFinite(saved) && saved > 0) {
      main.style.setProperty("--list-w", `${Math.round(saved)}px`);
    }
    return () => {
      if (dragRef.current) {
        document.body.style.userSelect = "";
        window.removeEventListener("pointermove", dragRef.current.onMove);
        window.removeEventListener("pointerup", dragRef.current.onEnd);
        window.removeEventListener("pointercancel", dragRef.current.onEnd);
      }
    };
  }, []);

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
    const sameContext = loadedFor.current?.view === view && loadedFor.current?.query === query;
    const keep = sameContext || cache.current.has(cacheKey(view, query));
    loadedFor.current = { view, query };
    if (!keep) {
      setLoading(true);
      setEmails([]);
      setHasMore(false);
      setChecked(new Set());
    } else {
      setLoading(false);
    }

    pageQuery(view, query, 0).then(({ data, error }) => {
      if (cancelled) return;
      if (error) {
        setListError("Could not load mail.");
        setLoading(false);
        setRefreshing(false);
        return;
      }
      setListError("");
      const nextHasMore = (data?.length ?? 0) === PAGE_SIZE;
      setHasMore(nextHasMore);
      const loaded = (data as EmailRow[]).map(fromRow);
      cache.current.set(cacheKey(view, query), { emails: loaded, hasMore: nextHasMore });
      if (keep) {
        setEmails((current) => {
          if (current.length > 0) {
            const old = new Set(current.map((e) => e.id));
            markArrived(loaded.filter((e) => !old.has(e.id)).map((e) => e.id));
          }
          return loaded;
        });
      } else {
        setEmails((current) => {
          // Keep rows that arrived over realtime while the query was in flight.
          const ids = new Set(loaded.map((e) => e.id));
          return [...current.filter((e) => !ids.has(e.id)), ...loaded];
        });
      }
      setLoading(false);
      setRefreshing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [view, query, reloadKey]);

  async function refreshUnread() {
    const supabase = getSupabase();
    const count = (category: "primary" | "promotions") =>
      supabase
        .from("emails")
        .select("id", { count: "exact", head: true })
        .eq("direction", "in")
        .eq("category", category)
        .eq("read", false)
        .is("trashed_at", null);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const [inbox, promotions, month] = await Promise.all([
      count("primary"),
      count("promotions"),
      // shortcut: counts stored rows, so mail deleted forever this month is missed.
      supabase
        .from("emails")
        .select("id", { count: "exact", head: true })
        .gte("created_at", monthStart),
    ]);
    setUnread({ inbox: inbox.count ?? 0, promotions: promotions.count ?? 0 });
    setUsage(month.count ?? null);
  }

  function refresh() {
    setRefreshing(true);
    setReloadKey((k) => k + 1);
    void refreshUnread();
  }
  // Catch-up when the tab wakes: no spinner, the list just updates.
  refreshRef.current = () => {
    setReloadKey((k) => k + 1);
    void refreshUnread();
  };

  function onListTouchStart(e: ReactTouchEvent<HTMLElement>) {
    if ((listRef.current?.scrollTop ?? 0) <= 0 && !refreshing) {
      pullStart.current = e.touches[0].clientY;
    } else {
      pullStart.current = null;
    }
  }

  function onListTouchMove(e: ReactTouchEvent<HTMLElement>) {
    if (pullStart.current === null) return;
    const dy = e.touches[0].clientY - pullStart.current;
    if (dy <= 0) {
      pullDistance.current = 0;
      if (pullRef.current) pullRef.current.style.height = "0px";
      if (pullIconRef.current) pullIconRef.current.style.transform = "";
      return;
    }
    const h = Math.min(dy * 0.5, 80);
    pullDistance.current = h;
    if (pullRef.current) pullRef.current.style.height = `${h}px`;
    if (pullIconRef.current) pullIconRef.current.style.transform = `rotate(${h * 4}deg)`;
  }

  function onListTouchEnd() {
    if (pullStart.current === null) return;
    pullStart.current = null;
    releasePull();
  }

  function releasePull() {
    const shouldRefresh = pullDistance.current >= 56;
    pullDistance.current = 0;
    if (shouldRefresh) {
      if (pullIconRef.current) pullIconRef.current.style.transform = "";
      refresh();
    } else {
      if (pullRef.current) pullRef.current.style.height = "";
      if (pullIconRef.current) pullIconRef.current.style.transform = "";
    }
  }

  // Desktop: scrolling up (wheel or trackpad) while already at the top pulls the same indicator.
  function onListWheel(e: ReactWheelEvent<HTMLElement>) {
    const gap = e.timeStamp - lastWheel.current;
    lastWheel.current = e.timeStamp;
    if (refreshing || e.deltaY >= 0 || (listRef.current?.scrollTop ?? 0) > 0) {
      wheelPulling.current = false;
      return;
    }
    // Momentum from a scroll that just reached the top keeps firing; only a fresh gesture pulls.
    if (!wheelPulling.current && gap < 150) return;
    wheelPulling.current = true;
    const dy = -e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    const h = Math.min(pullDistance.current + dy * 0.25, 80);
    pullDistance.current = h;
    if (pullRef.current) pullRef.current.style.height = `${h}px`;
    if (pullIconRef.current) pullIconRef.current.style.transform = `rotate(${h * 4}deg)`;
    window.clearTimeout(wheelEnd.current);
    wheelEnd.current = window.setTimeout(() => {
      wheelPulling.current = false;
      releasePull();
    }, 250);
  }

  function onListTouchCancel() {
    if (pullStart.current === null) return;
    pullStart.current = null;
    pullDistance.current = 0;
    if (pullRef.current) pullRef.current.style.height = "";
    if (pullIconRef.current) pullIconRef.current.style.transform = "";
  }

  useEffect(() => {
    void refreshUnread();
    const supabase = getSupabase();
    const channel = supabase
      .channel("emails-changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "emails" }, (payload) => {
        void refreshUnread();
        const row = payload.new as EmailRow;
        if (!inView(row, viewRef.current) || searchFilter(queryRef.current) !== null) return;
        const email = fromRow(row);
        if (emailsRef.current.some((e) => e.id === email.id)) return;
        markArrived([email.id]);
        setEmails((current) =>
          current.some((e) => e.id === email.id) ? current : [email, ...current],
        );
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "emails" }, (payload) => {
        const row = payload.new as EmailRow;
        void refreshUnread();
        // Realtime leaves out large unchanged columns (the bodies), so keep what we already have.
        const partial = row.text_body === undefined || row.html_body === undefined;
        const merge = (prev: Email) => {
          const next = fromRow(row);
          next.text ??= prev.text;
          next.html ??= prev.html;
          if (row.attachments === undefined) next.attachments = prev.attachments;
          return next;
        };
        const email = fromRow(row);
        setEmails((current) => {
          const exists = current.some((e) => e.id === email.id);
          if (exists) {
            if (inView(row, viewRef.current)) {
              return current.map((e) => (e.id === email.id ? merge(e) : e));
            }
            return current.filter((e) => e.id !== email.id);
          }
          if (partial) {
            // Not in the list and its body is missing: reload instead of showing a half email.
            if (inView(row, viewRef.current)) refreshRef.current();
            return current;
          }
          if (inView(row, viewRef.current) && searchFilter(queryRef.current) === null) {
            markArrived([email.id]);
            return [...current, email].sort(
              (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
            );
          }
          return current;
        });
        setSelected((current) =>
          current?.id !== email.id ? current : inView(row, viewRef.current) ? merge(current) : null,
        );
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "emails" }, (payload) => {
        const id = (payload.old as { id?: string }).id;
        if (!id) return;
        void refreshUnread();
        setEmails((current) => current.filter((e) => e.id !== id));
        setSelected((current) => (current?.id === id ? null : current));
        setChecked((c) => {
          if (!c.has(id)) return c;
          const n = new Set(c);
          n.delete(id);
          return n;
        });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!isDemo() && "Notification" in window && Notification.permission !== "granted") {
      setShowNotify(true);
    }
    void refreshPushToken();
  }, []);

  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "visible") {
        refreshRef.current();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (refreshing) {
      if (pullRef.current) pullRef.current.style.height = "44px";
    } else {
      if (pullRef.current) pullRef.current.style.height = "";
      if (pullIconRef.current) pullIconRef.current.style.transform = "";
    }
  }, [refreshing]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("email");
    if (id) {
      setDeepLink(id);
      setView("inbox");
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

    open(email);
    setDeepLink(null);
    history.replaceState(null, "", "/");
  }, [deepLink, emails]);

  function changeView(next: View) {
    if (!loading) cache.current.set(cacheKey(view, query), { emails, hasMore });
    const cached = cache.current.get(cacheKey(next, query));
    setView(next);
    setSelected(null);
    setChecked(new Set());
    setEmails(cached?.emails ?? []);
    setHasMore(cached?.hasMore ?? false);
  }

  // Opening a received email marks it read.
  function open(email: Email) {
    setSelected(email);
    if (email.direction === "in" && !email.read) void setRead([email.id], true);
  }

  // Applies a change to some emails: updates the list right away, then the database.
  // Rows that leave the current view are dropped and the list reloads so paging stays correct.
  async function update(
    ids: string[],
    patch: { read?: boolean; category?: "primary" | "promotions"; trashed_at?: string | null },
  ) {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const apply = (email: Email): Email => ({
      ...email,
      ...(patch.read !== undefined ? { read: patch.read } : {}),
      ...(patch.category ? { category: patch.category } : {}),
      ...(patch.trashed_at !== undefined
        ? { trashedAt: patch.trashed_at ? new Date(patch.trashed_at) : null }
        : {}),
    });
    const stays = (email: Email) =>
      inView(
        {
          direction: email.direction,
          category: email.category,
          trashed_at: email.trashedAt?.toISOString() ?? null,
        },
        viewRef.current,
      );
    const leaving = emails.some((e) => idSet.has(e.id) && !stays(apply(e)));

    setEmails((current) => current.map((e) => (idSet.has(e.id) ? apply(e) : e)).filter(stays));
    setSelected((current) => {
      if (!current || !idSet.has(current.id)) return current;
      const next = apply(current);
      return stays(next) ? next : null;
    });
    setChecked(new Set());

    const { error } = await getSupabase().from("emails").update(patch).in("id", ids);
    if (error) {
      setListError("Could not update mail.");
      setReloadKey((k) => k + 1);
    } else if (leaving) {
      setReloadKey((k) => k + 1);
    }
    void refreshUnread();
  }

  const setRead = (ids: string[], read: boolean) => update(ids, { read });
  const move = (ids: string[], category: "primary" | "promotions") => update(ids, { category });
  const trash = (ids: string[]) => update(ids, { trashed_at: new Date().toISOString() });
  const restore = (ids: string[]) => update(ids, { trashed_at: null });

  async function deleteForever(ids: string[]) {
    if (ids.length === 0) return;
    const count = ids.length === 1 ? "this email" : `${ids.length} emails`;
    if (!window.confirm(`Delete ${count} forever? This can't be undone.`)) return;

    const supabase = getSupabase();
    const idSet = new Set(ids);
    const paths = emails
      .filter((e) => idSet.has(e.id))
      .flatMap((e) => (e.attachments ?? []).map((a) => a.path));
    if (paths.length > 0) {
      const { error } = await supabase.storage.from("mail").remove(paths);
      if (error) {
        setListError("Could not delete attachments.");
        return;
      }
    }
    const { error } = await supabase.from("emails").delete().in("id", ids);
    if (error) {
      setListError("Could not delete mail.");
      return;
    }
    setChecked(new Set());
    setSelected((current) => (current && idSet.has(current.id) ? null : current));
    setReloadKey((k) => k + 1);
  }

  function toggleChecked(index: number, shift: boolean) {
    const id = emails[index]?.id;
    if (!id) return;
    setChecked((current) => {
      const next = new Set(current);
      const on = !current.has(id);
      const from = shift && lastToggled.current !== null ? lastToggled.current : index;
      const [a, b] = from < index ? [from, index] : [index, from];
      for (let i = a; i <= b; i++) {
        const rowId = emails[i]?.id;
        if (rowId) {
          if (on) next.add(rowId);
          else next.delete(rowId);
        }
      }
      return next;
    });
    lastToggled.current = index;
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
    const requestedView = viewRef.current;
    const requestedQuery = queryRef.current;
    try {
      const { data, error } = await pageQuery(requestedView, requestedQuery, offset);

      if (viewRef.current !== requestedView || queryRef.current !== requestedQuery) return;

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
      if (viewRef.current !== requestedView || queryRef.current !== requestedQuery) return;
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
          open(next);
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

      if (event.key === "x" && selected) {
        const index = emails.findIndex((e) => e.id === selected.id);
        if (index !== -1) toggleChecked(index, false);
        return;
      }

      if (event.key === "u" && selected && selected.direction === "in") {
        void setRead([selected.id], !selected.read);
        return;
      }

      if ((event.key === "#" || event.key === "Delete") && selected && view !== "trash") {
        event.preventDefault();
        void trash([selected.id]);
        return;
      }

      if (event.key === "Escape") {
        if (checked.size > 0) {
          setChecked(new Set());
        } else if (selected) {
          setSelected(null);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [emails, selected, checked, view]);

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
      <main className="relative flex min-h-dvh flex-col items-center justify-center bg-paper p-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <ThemeButton className="absolute right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))]" />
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
    <div className="flex h-dvh flex-col bg-paper pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <header className="box-content flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 pt-[env(safe-area-inset-top)] sm:px-4">
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-lg bg-accent text-accent-ink">
            <IconMail className="size-4" />
          </div>
          <span className="hidden text-[15px] font-semibold tracking-tight text-ink sm:inline">
            Mail
          </span>
          {isDemo() ? (
            <span
              className="rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-ink-2"
              title="Sample mail. Changes reset when you leave the demo."
            >
              Demo
            </span>
          ) : null}
        </div>

        <div className="hidden min-w-0 overflow-x-auto rounded-lg bg-paper p-0.5 ring-1 ring-line [scrollbar-width:none] md:flex">
          {VIEWS.map((item) => {
            const count =
              item.id === "inbox" ? unread.inbox : item.id === "promotions" ? unread.promotions : 0;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={view === item.id}
                onClick={() => changeView(item.id)}
                className={`flex h-8 shrink-0 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors duration-150 sm:px-3 sm:text-sm ${
                  view === item.id
                    ? "bg-raised text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)]"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {item.label}
                {count > 0 ? (
                  <span className="ml-1.5 rounded-full bg-accent px-1.5 text-[11px] leading-4 font-semibold text-accent-ink tabular-nums">
                    {count}
                    <span className="sr-only"> unread</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <select
          aria-label="Mailbox"
          value={view}
          onChange={(e) => changeView(e.target.value as View)}
          className="h-8 min-w-0 rounded-lg border border-line bg-raised px-2 text-sm font-medium text-ink focus:border-accent focus:outline-none md:hidden"
        >
          {VIEWS.map((item) => {
            const count =
              item.id === "inbox" ? unread.inbox : item.id === "promotions" ? unread.promotions : 0;
            return (
              <option key={item.id} value={item.id}>
                {item.label}
                {count > 0 ? ` (${count})` : ""}
              </option>
            );
          })}
        </select>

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
            aria-label={isDemo() ? "Exit demo" : "Sign out"}
            title={isDemo() ? "Exit demo" : "Sign out"}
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

      <main
        ref={mainRef}
        className="relative grid min-h-0 flex-1 md:grid-cols-[var(--list-w,24rem)_minmax(0,1fr)]"
      >
        <section
          ref={listRef}
          onTouchStart={onListTouchStart}
          onTouchMove={onListTouchMove}
          onTouchEnd={onListTouchEnd}
          onTouchCancel={onListTouchCancel}
          onWheel={onListWheel}
          className={`min-h-0 overflow-y-auto border-line md:border-r ${selected ? "hidden md:block" : "block"}`}
        >
          <div
            ref={pullRef}
            aria-hidden="true"
            className="flex h-0 items-end justify-center overflow-hidden"
          >
            <span
              ref={pullIconRef}
              className={`mb-2 size-5 rounded-full border-2 border-line border-t-accent ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
          </div>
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
                {searchFilter(query) ? `No results for "${search}"` : EMPTY[view][0]}
              </p>
              <p className="mt-1 text-sm text-ink-2">
                {searchFilter(query)
                  ? "Try a sender, a subject or a word from the message."
                  : EMPTY[view][1]}
              </p>
            </div>
          ) : (
            <>
              {checked.size > 0 ? (
                <SelectionBar
                  view={view}
                  count={checked.size}
                  total={emails.length}
                  onToggleAll={() =>
                    setChecked(
                      checked.size === emails.length ? new Set() : new Set(emails.map((e) => e.id)),
                    )
                  }
                  onClear={() => setChecked(new Set())}
                  onRead={(read) => void setRead([...checked], read)}
                  onMove={(category) => void move([...checked], category)}
                  onTrash={() => void trash([...checked])}
                  onRestore={() => void restore([...checked])}
                  onDelete={() => void deleteForever([...checked])}
                />
              ) : null}
              {groupByDay(emails).map((group) => (
                <div key={group.label}>
                  <div
                    className={`sticky z-10 border-b border-line bg-paper/95 px-4 py-1.5 text-xs font-medium text-ink-3 backdrop-blur ${checked.size > 0 ? "top-12" : "top-0"}`}
                  >
                    {group.label}
                  </div>
                  <ul>
                    {group.items.map((email) => {
                      const incoming = email.direction === "in";
                      const counterpart = incoming ? email.from : (email.to[0] ?? "");
                      const displayName = incoming
                        ? senderName(email.from)
                        : email.to.map((addr) => senderName(addr)).join(", ");
                      const snippet = (email.text || htmlToText(email.html))
                        .replace(/\s+/g, " ")
                        .trim()
                        .slice(0, 160);
                      const isSelected = selected?.id === email.id;
                      const isChecked = checked.has(email.id);
                      const isUnread = incoming && !email.read;
                      const deliveryProblem =
                        !incoming &&
                        !!email.deliveryStatus &&
                        DELIVERY[email.deliveryStatus].problem;
                      const index = emails.indexOf(email);
                      return (
                        <li
                          key={email.id}
                          className={`group relative flex border-b border-line transition-colors duration-150 ${
                            isSelected || isChecked ? "bg-accent-soft" : "hover:bg-panel"
                          }${arrived.current.has(email.id) ? " mail-in" : ""}`}
                        >
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={`Select email from ${displayName || counterpart}`}
                            onClick={(event) => toggleChecked(index, event.shiftKey)}
                            className="flex shrink-0 items-start py-2.5 pr-0 pl-4"
                          >
                            <span className="flex size-8 items-center justify-center">
                              {isChecked || checked.size > 0 ? (
                                <CheckBox on={isChecked} />
                              ) : (
                                <>
                                  <span className="group-hover:hidden">
                                    <Avatar addr={counterpart} />
                                  </span>
                                  <span className="hidden group-hover:block">
                                    <CheckBox on={false} />
                                  </span>
                                </>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            data-email-id={email.id}
                            onClick={() => open(email)}
                            aria-current={isSelected ? "true" : undefined}
                            className="min-w-0 flex-1 py-2.5 pr-4 pl-3 text-left"
                          >
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-2">
                                <span
                                  className={`truncate text-sm leading-5 text-ink ${isUnread ? "font-semibold" : "font-medium"}`}
                                >
                                  {incoming ? null : (
                                    <span className="font-normal text-ink-3">To: </span>
                                  )}
                                  {displayName || (incoming ? email.from : email.to.join(", "))}
                                </span>
                                {isUnread ? (
                                  <span className="ml-auto size-2 shrink-0 self-center rounded-full bg-accent">
                                    <span className="sr-only">Unread</span>
                                  </span>
                                ) : null}
                                {deliveryProblem ? (
                                  <span className="ml-auto shrink-0 text-xs font-medium text-danger">
                                    {DELIVERY[email.deliveryStatus!].label}
                                  </span>
                                ) : null}
                                <span
                                  className={`${isUnread || deliveryProblem ? "" : "ml-auto"} shrink-0 text-xs text-ink-3 tabular-nums`}
                                >
                                  {rowTime(email.createdAt)}
                                </span>
                              </div>
                              <p
                                className={`truncate text-sm leading-5 ${
                                  !email.subject
                                    ? "text-ink-3"
                                    : isUnread
                                      ? "font-semibold text-ink"
                                      : "text-ink-2"
                                }`}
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
          {usage !== null ? (
            <div
              className="px-4 py-3"
              title="Resend free plan: 3,000 emails a month, sent and received"
            >
              <div className="h-1 overflow-hidden rounded-full bg-line">
                <div
                  className={`h-full rounded-full ${usage >= MONTHLY_LIMIT * 0.9 ? "bg-danger" : "bg-accent"}`}
                  style={{ width: `${Math.min(100, (usage / MONTHLY_LIMIT) * 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-ink-3 tabular-nums">
                {usage.toLocaleString()} of {MONTHLY_LIMIT.toLocaleString()} emails this month
              </p>
            </div>
          ) : null}
        </section>

        <section
          className={`min-h-0 overflow-y-auto bg-panel ${selected ? "block" : "hidden md:block"}`}
        >
          {selected ? (
            <Reader
              email={selected}
              view={view}
              onBack={() => setSelected(null)}
              onReply={() => reply(selected)}
              onUnread={() => {
                void setRead([selected.id], false);
                setSelected(null);
              }}
              onMove={(category) => void move([selected.id], category)}
              onTrash={() => void trash([selected.id])}
              onRestore={() => void restore([selected.id])}
              onDelete={() => void deleteForever([selected.id])}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <IconMail className="size-8 text-ink-3" />
              <p className="mt-3 text-sm text-ink-2">Select an email to read it.</p>
            </div>
          )}
        </section>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize email list"
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={resizeByKey}
          className="absolute inset-y-0 z-20 hidden w-2 -translate-x-1/2 cursor-col-resize touch-none pointer-coarse:w-6 hover:bg-accent/30 focus-visible:bg-accent/30 focus-visible:outline-none md:block"
          style={{ left: "var(--list-w,24rem)" }}
        />
      </main>

      <ComposeDialog dialogRef={composeRef} draft={draft} />
    </div>
  );
}

const EMPTY: Record<View, [string, string]> = {
  inbox: ["No mail yet", "Mail sent to your domain appears here as it arrives."],
  promotions: ["No promotions", "LinkedIn and newsletter mail lands here."],
  sent: ["Nothing sent yet", "Mail you send from Compose appears here."],
  trash: ["Trash is empty", "Deleted mail stays here until you delete it forever."],
};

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

function CheckBox({ on, partial = false }: { on: boolean; partial?: boolean }) {
  return (
    <span
      className={`flex size-[18px] items-center justify-center rounded-[5px] border ${
        on || partial ? "border-accent bg-accent text-accent-ink" : "border-ink-3"
      }`}
    >
      {on ? <IconCheck className="size-3" /> : partial ? <IconMinus className="size-3" /> : null}
    </span>
  );
}

function SelectionBar({
  view,
  count,
  total,
  onToggleAll,
  onClear,
  onRead,
  onMove,
  onTrash,
  onRestore,
  onDelete,
}: {
  view: View;
  count: number;
  total: number;
  onToggleAll: () => void;
  onClear: () => void;
  onRead: (read: boolean) => void;
  onMove: (category: "primary" | "promotions") => void;
  onTrash: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const all = count === total;
  return (
    <div className="sticky top-0 z-20 flex h-12 items-center gap-1 border-b border-line bg-panel px-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={all ? true : "mixed"}
        aria-label="Select all"
        onClick={onToggleAll}
        className="flex size-9 items-center justify-center"
      >
        <CheckBox on={all} partial={!all} />
      </button>
      <span className="mr-auto text-sm text-ink-2 tabular-nums">{count} selected</span>
      {view === "trash" ? (
        <>
          <button
            type="button"
            onClick={onRestore}
            className={iconButton}
            aria-label="Restore"
            title="Restore"
          >
            <IconRestore className="size-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className={`${iconButton} text-danger`}
            aria-label="Delete forever"
            title="Delete forever"
          >
            <IconTrash className="size-4" />
          </button>
        </>
      ) : (
        <>
          {view !== "sent" ? (
            <>
              <button
                type="button"
                onClick={() => onRead(true)}
                className={iconButton}
                aria-label="Mark as read"
                title="Mark as read"
              >
                <IconMailOpen className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => onRead(false)}
                className={iconButton}
                aria-label="Mark as unread"
                title="Mark as unread"
              >
                <IconMail className="size-4" />
              </button>
            </>
          ) : null}
          {view === "inbox" ? (
            <button
              type="button"
              onClick={() => onMove("promotions")}
              className={iconButton}
              aria-label="Move to Promotions"
              title="Move to Promotions"
            >
              <IconTag className="size-4" />
            </button>
          ) : view === "promotions" ? (
            <button
              type="button"
              onClick={() => onMove("primary")}
              className={iconButton}
              aria-label="Move to Inbox"
              title="Move to Inbox"
            >
              <IconInbox className="size-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={onTrash}
            className={iconButton}
            aria-label="Move to Trash"
            title="Move to Trash"
          >
            <IconTrash className="size-4" />
          </button>
        </>
      )}
      <button
        type="button"
        onClick={onClear}
        className={iconButton}
        aria-label="Clear selection"
        title="Clear selection (Esc)"
      >
        <IconX className="size-4" />
      </button>
    </div>
  );
}

function Reader({
  email,
  view,
  onBack,
  onReply,
  onUnread,
  onMove,
  onTrash,
  onRestore,
  onDelete,
}: {
  email: Email;
  view: View;
  onBack: () => void;
  onReply: () => void;
  onUnread: () => void;
  onMove: (category: "primary" | "promotions") => void;
  onTrash: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const inTrash = view === "trash";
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
        {VIEWS.find((v) => v.id === view)?.label}
      </button>

      <h2 className="text-xl font-semibold tracking-tight text-ink text-balance">
        {email.subject || "(no subject)"}
      </h2>

      <div className="flex items-start gap-3">
        <Avatar addr={email.from} size="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {fromName || fromAddress}
            {showAddress ? (
              <span className="block truncate font-normal text-ink-3">
                &lt;{fromAddress.replace(/^.*<|>$/g, "")}&gt;
              </span>
            ) : null}
          </p>
          <p className="truncate text-sm text-ink-2">To {email.to.join(", ")}</p>
          {email.direction === "out" && email.deliveryStatus ? (
            <p
              className={`text-xs font-medium ${DELIVERY[email.deliveryStatus].problem ? "text-danger" : "text-ink-3"}`}
            >
              {DELIVERY[email.deliveryStatus].label}
            </p>
          ) : null}
          <p className="text-xs text-ink-3 tabular-nums lg:hidden">{formatDate(email)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <p className="mr-1 hidden text-xs text-ink-3 tabular-nums lg:block">
            {formatDate(email)}
          </p>
          {inTrash ? (
            <>
              <button
                type="button"
                onClick={onRestore}
                className={iconButton}
                aria-label="Restore"
                title="Restore"
              >
                <IconRestore className="size-4" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className={`${iconButton} text-danger`}
                aria-label="Delete forever"
                title="Delete forever"
              >
                <IconTrash className="size-4" />
              </button>
            </>
          ) : (
            <>
              {email.direction === "in" ? (
                <>
                  <button
                    type="button"
                    onClick={onUnread}
                    className={iconButton}
                    aria-label="Mark as unread"
                    title="Mark as unread (u)"
                    aria-keyshortcuts="u"
                  >
                    <IconMail className="size-4" />
                  </button>
                  {email.category === "primary" ? (
                    <button
                      type="button"
                      onClick={() => onMove("promotions")}
                      className={iconButton}
                      aria-label="Move to Promotions"
                      title="Move to Promotions"
                    >
                      <IconTag className="size-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onMove("primary")}
                      className={iconButton}
                      aria-label="Move to Inbox"
                      title="Move to Inbox"
                    >
                      <IconInbox className="size-4" />
                    </button>
                  )}
                </>
              ) : null}
              <button
                type="button"
                onClick={onTrash}
                className={iconButton}
                aria-label="Move to Trash"
                title="Move to Trash (#)"
                aria-keyshortcuts="#"
              >
                <IconTrash className="size-4" />
              </button>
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
            </>
          )}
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
        <div
          className="whitespace-pre-wrap break-words rounded-xl border border-line bg-raised px-6 py-5 text-[15px]/[1.6] text-ink shadow-[0_1px_3px_rgb(0_0_0/0.06)] [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 [&_blockquote]:text-ink-2"
          // textToHtml escapes the text; it only adds <br>, <blockquote> and <a>.
          dangerouslySetInnerHTML={{ __html: textToHtml(email.text) }}
        />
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
  const [quote, setQuote] = useState("");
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
    setQuote(draft.quote);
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
      await sendEmail({
        to,
        subject,
        text: quote ? `${body.trimEnd()}\n\n${quote}` : body,
        attachments,
      });
      setTo("");
      setSubject("");
      setBody("");
      setQuote("");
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
      className="m-0 mt-auto h-[100dvh] max-h-none w-full max-w-none bg-raised p-0 text-ink max-sm:pt-[env(safe-area-inset-top)] max-sm:pb-[env(safe-area-inset-bottom)] sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-line sm:shadow-[0_24px_64px_rgb(0_0_0/0.25)]"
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
        {quote ? (
          <div className="relative mx-4 mb-3 max-h-48 overflow-y-auto rounded-lg border border-line bg-paper px-3 py-2 pr-9 text-sm text-ink-2">
            <div
              className="whitespace-pre-wrap [&_a]:text-accent [&_blockquote]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 [&_blockquote]:text-ink-3"
              dangerouslySetInnerHTML={{ __html: textToHtml(quote) }}
            />
            <button
              type="button"
              onClick={() => setQuote("")}
              className={`${iconButton} absolute top-1 right-1`}
              aria-label="Remove quoted text"
              title="Remove quoted text"
            >
              <IconX className="size-4" />
            </button>
          </div>
        ) : null}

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

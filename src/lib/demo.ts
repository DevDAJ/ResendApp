// Guest demo: an in-memory stand-in for the Supabase client, so demo visitors never touch Supabase.
// It implements only the calls the app makes. Changes live in memory and reset on reload.

type Row = {
  id: string;
  direction: "in" | "out";
  from_addr: string;
  to_addrs: string[];
  subject: string;
  text_body: string;
  html_body: string;
  attachments: { name: string; size: number; contentType: string; path: string }[];
  created_at: string;
  read: boolean;
  category: "primary" | "promotions";
  trashed_at: string | null;
  delivery_status: string | null;
};

const KEY = "demo";
const ME = "you@demo.mail";

export function isDemo(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(KEY) === "1";
}

export function enterDemo() {
  sessionStorage.setItem(KEY, "1");
  window.location.assign("/");
}

function exitDemo() {
  sessionStorage.removeItem(KEY);
  window.location.assign("/");
}

function ago(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

function mail(
  id: string,
  hours: number,
  from: string,
  subject: string,
  text: string,
  extra: Partial<Row> = {},
): Row {
  return {
    id,
    direction: "in",
    from_addr: from,
    to_addrs: [ME],
    subject,
    text_body: text,
    html_body: "",
    attachments: [],
    created_at: ago(hours),
    read: true,
    category: "primary",
    trashed_at: null,
    delivery_status: null,
    ...extra,
  };
}

const newsletterHtml = `<div style="background:#ffffff;padding:24px;font-family:Arial,sans-serif;color:#222">
<h1 style="color:#0a66c2;margin:0 0 12px">This week in design</h1>
<p>Three reads worth your time, picked by the editors.</p>
<ol><li><a href="https://example.com/1">Why dense interfaces feel calm</a></li>
<li><a href="https://example.com/2">Colour tokens that survive dark mode</a></li>
<li><a href="https://example.com/3">Keyboard shortcuts people actually learn</a></li></ol>
<p style="color:#888;font-size:12px">You are receiving this because you subscribed. <a href="https://example.com/u">Unsubscribe</a></p></div>`;

const summaryHtml = `<h2>Your weekly summary</h2>
<p>You had <strong>12 new signups</strong> this week, up 20%.</p>
<p><a href="https://example.com/dashboard">View dashboard</a></p>`;

function seed(): Row[] {
  return [
    mail(
      "d01",
      0.3,
      "Maya Chen <maya@studio.example>",
      "Re: Homepage copy, final pass",
      "Thanks for the notes. I tightened the intro and moved pricing below the fold. Let me know if the new headline works for you.",
      { read: false },
    ),
    mail(
      "d02",
      1.2,
      "LinkedIn <jobs-noreply@linkedin.com>",
      "5 new jobs for Frontend Engineer",
      "New jobs matching your profile: Frontend Engineer at Northwind, UI Engineer at Contoso and 3 more.",
      { read: false, category: "promotions" },
    ),
    mail(
      "d03",
      2,
      "Farid Ismail <farid@ledger.example>",
      "Invoice #2041 for November",
      "Hi, please find the November invoice attached. Payment terms are 14 days as usual.\n\nFarid",
      {
        read: false,
        attachments: [
          {
            name: "invoice-2041.txt",
            size: 412,
            contentType: "text/plain",
            path: "demo/invoice-2041.txt",
          },
        ],
      },
    ),
    mail(
      "d04",
      3,
      "Acme <news@acme.example>",
      "Your weekly summary",
      "You had 12 new signups this week, up 20%. View dashboard: https://example.com/dashboard",
      { html_body: summaryHtml },
    ),
    mail(
      "d05",
      5,
      "Resend <no-reply@resend.example>",
      "Your domain is verified",
      "Great news: your domain is verified and ready to send and receive email.",
    ),
    mail(
      "d06",
      7,
      "Design Weekly <hello@designweekly.example>",
      "This week in design",
      "Three reads worth your time, picked by the editors.",
      { html_body: newsletterHtml, category: "promotions", read: false },
    ),
    mail(
      "d07",
      26,
      "Aisha Rahman <aisha@agency.example>",
      "Proposal for Q1 campaign",
      "Hi there, attached is the outline for the Q1 campaign. Happy to walk through it on a call this week.",
      {
        attachments: [
          {
            name: "q1-outline.txt",
            size: 980,
            contentType: "text/plain",
            path: "demo/q1-outline.txt",
          },
        ],
      },
    ),
    mail(
      "d08",
      28,
      "GitHub <noreply@github.example>",
      "[ResendApp] New sign-in from Chrome on macOS",
      "A new sign-in was detected on your account. If this was you, no action is needed.",
    ),
    mail(
      "d09",
      30,
      "LinkedIn <messages-noreply@linkedin.com>",
      "You appeared in 14 searches this week",
      "See who's looking at your profile and how you compare.",
      { category: "promotions" },
    ),
    {
      ...mail(
        "d10",
        31,
        ME,
        "Re: Proposal for Q1 campaign",
        "Thanks Aisha, this looks great. Tuesday 3pm works for me.",
      ),
      direction: "out",
      to_addrs: ["aisha@agency.example"],
      delivery_status: "delivered",
    },
    mail(
      "d11",
      50,
      "Tom Becker <tom@friends.example>",
      "Dinner on Saturday?",
      "We're thinking of trying the new place on Jalan Telawi. 7.30? Bring the board game.",
    ),
    mail(
      "d12",
      54,
      "Cloudflare <noreply@cloudflare.example>",
      "Your deployment is live",
      "The latest deployment of mail is live on your custom domain.",
    ),
    mail(
      "d13",
      74,
      "LinkedIn <updates-noreply@linkedin.com>",
      "Maya Chen shared a post",
      "Maya Chen shared: Ten lessons from shipping a mail client in a weekend.",
      { category: "promotions" },
    ),
    {
      ...mail(
        "d14",
        76,
        ME,
        "Invoice question",
        "Hi Farid, could you split the November invoice into two line items? Thanks!",
      ),
      direction: "out",
      to_addrs: ["farid@ledger.example"],
      delivery_status: "bounced",
    },
    mail(
      "d15",
      100,
      "Spam Prize Desk <winner@prizes.example>",
      "You have won!!!",
      "Claim your prize now.",
      { trashed_at: ago(90) },
    ),
  ];
}

let rows: Row[] | null = null;
const files = new Map<string, Blob>();
const listeners = new Set<(payload: { new: Row }) => void>();

function data(): Row[] {
  rows ??= seed();
  return rows;
}

type Filter = (row: Row) => boolean;

// Minimal PostgREST-style builder over the in-memory rows.
class Query implements PromiseLike<{ data: unknown; error: null; count: number | null }> {
  private filters: Filter[] = [];
  private from = 0;
  private to = Infinity;
  private action: "select" | "update" | "delete" = "select";
  private patch: Partial<Row> = {};
  private head = false;

  constructor(private table: string) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    this.head = options?.head ?? false;
    return this;
  }
  update(patch: Partial<Row>) {
    this.action = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }
  upsert() {
    return this;
  }
  eq(column: keyof Row, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  gte(column: keyof Row, value: string) {
    this.filters.push((row) => String(row[column]) >= value);
    return this;
  }
  is(column: keyof Row, value: null) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  not(column: keyof Row, _op: "is", value: null) {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: keyof Row, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  // Only the `col.ilike.%term%` form that searchFilter produces.
  or(filter: string) {
    const parts = filter.split(",").map((part) => {
      const [column, , pattern = ""] = part.split(".");
      return { column: column as keyof Row, term: pattern.replaceAll("%", "").toLowerCase() };
    });
    this.filters.push((row) =>
      parts.some(({ column, term }) => {
        const value = row[column];
        return typeof value === "string" && value.toLowerCase().includes(term);
      }),
    );
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }

  private run() {
    if (this.table !== "emails") return { data: [], error: null, count: 0 };
    const all = data();
    const match = (row: Row) => this.filters.every((f) => f(row));
    if (this.action === "update") {
      for (const row of all) if (match(row)) Object.assign(row, this.patch);
      return { data: null, error: null, count: null };
    }
    if (this.action === "delete") {
      rows = all.filter((row) => !match(row));
      return { data: null, error: null, count: null };
    }
    const found = all
      .filter(match)
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    return {
      data: this.head ? null : found.slice(this.from, this.to + 1).map((row) => ({ ...row })),
      error: null,
      count: found.length,
    };
  }

  // Awaitable like the real Supabase query builder.
  // eslint-disable-next-line unicorn/no-thenable
  then<A = { data: unknown; error: null; count: number | null }, B = never>(
    resolve?:
      | ((value: { data: unknown; error: null; count: number | null }) => A | PromiseLike<A>)
      | null,
    reject?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(resolve, reject);
  }
}

const user = { id: "demo-user", email: ME, user_metadata: { full_name: "Guest" } };
const session = { user, access_token: "demo" };

function sampleFile(path: string): Blob {
  const name = path.split("/").pop() ?? "file.txt";
  return new Blob([`Sample attachment "${name}" from the Mail demo.\n`], { type: "text/plain" });
}

export const demoClient = {
  from: (table: string) => new Query(table),
  rpc: async () => ({ data: true, error: null }),
  channel: () => {
    const channel = {
      on: (_type: string, _filter: unknown, callback: (payload: { new: Row }) => void) => {
        listeners.add(callback);
        return channel;
      },
      subscribe: () => channel,
    };
    return channel;
  },
  removeChannel: async () => {
    listeners.clear();
  },
  auth: {
    onAuthStateChange: (callback: (event: string, s: typeof session) => void) => {
      queueMicrotask(() => callback("INITIAL_SESSION", session));
      return { data: { subscription: { unsubscribe() {} } } };
    },
    getSession: async () => ({ data: { session }, error: null }),
    signOut: async () => exitDemo(),
    signInWithOAuth: async () => ({ error: null }),
  },
  storage: {
    from: () => ({
      upload: async (path: string, file: Blob) => {
        files.set(path, file);
        return { error: null };
      },
      createSignedUrl: async (path: string) => ({
        data: { signedUrl: URL.createObjectURL(files.get(path) ?? sampleFile(path)) },
        error: null,
      }),
      remove: async (paths: string[]) => {
        for (const path of paths) files.delete(path);
        return { error: null };
      },
    }),
  },
  functions: {
    // Only send-email: the sent message lands in Sent, nothing leaves the browser.
    invoke: async (
      _name: string,
      {
        body,
      }: {
        body: {
          to: string;
          subject: string;
          text: string;
          attachments: { path: string; name: string }[];
        };
      },
    ) => {
      const row: Row = {
        ...mail(`sent-${Date.now()}`, 0, ME, body.subject, body.text),
        direction: "out",
        to_addrs: [body.to],
        delivery_status: "delivered",
        attachments: body.attachments.map((a) => ({
          name: a.name,
          size: files.get(a.path)?.size ?? 0,
          contentType: files.get(a.path)?.type || "application/octet-stream",
          path: a.path,
        })),
      };
      data().push(row);
      for (const listener of listeners) listener({ new: { ...row } });
      return { data: { id: row.id }, error: null };
    },
  },
};

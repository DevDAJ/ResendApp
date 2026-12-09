# Mail

Single-user email PWA. Resend receives mail for your domain and posts an `email.received`
webhook to a Supabase Edge Function, which stores the message (and its attachments) in
Supabase. The app reads Postgres directly under Row Level Security, gets new mail live over
Supabase Realtime, sends mail through a second Edge Function, and gets Web Push
notifications for new mail.

- Frontend: TanStack Start SPA (Vite+, Tailwind v4), hosted on Cloudflare Pages
- Backend: Supabase (Postgres + RLS, Auth with Google, Storage, Realtime, Edge Functions)
- Email: Resend

Only one account can use the app: the email in `public.is_owner()` in
`supabase/migrations/*_init.sql`. That function is the single place the owner is set; the
database policies, storage policies and the `send-email` function all ask it.

## Setup

### 1. Supabase project

Create a project at supabase.com. Use the **Pro plan**: free projects pause after about a
week without activity, and a paused project can't receive Resend's webhooks.

```bash
supabase login
```

```bash
supabase link --project-ref <your-project-ref>
```

Put your Google account email in `is_owner()` in `supabase/migrations/*_init.sql`
(replace `you@example.com`), then create the tables, policies and storage bucket:

```bash
supabase db push
```

### 2. Google sign-in

1. In Google Cloud Console, create an OAuth client (Web application) with the redirect URI
   `https://<your-project-ref>.supabase.co/auth/v1/callback`.
2. In Supabase: Authentication → Sign In / Providers → Google, paste the client ID and secret.
3. Authentication → URL Configuration: set Site URL to your Cloudflare Pages URL, and add it
   (plus `http://localhost:3000` for local dev) to Redirect URLs.

### 3. Push notification keys

```bash
deno run -A npm:web-push generate-vapid-keys
```

Keep the public key for the frontend (step 6) and both keys for the functions (step 4).

### 4. Edge Function secrets and deploy

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

Fill in `RESEND_API_KEY`, `FROM_ADDRESS` (e.g. `You <hello@yourdomain.com>`) and the VAPID
keys. Leave `RESEND_WEBHOOK_SECRET` for step 5.

```bash
supabase secrets set --env-file supabase/functions/.env
```

```bash
supabase functions deploy resend-webhook --no-verify-jwt
```

```bash
supabase functions deploy send-email
```

### 5. Resend

1. Add and verify your domain for sending.
2. Enable receiving and add the MX record Resend shows. If the domain already receives
   mail elsewhere (e.g. Google Workspace), use a subdomain such as `mail.yourdomain.com`.
3. Webhooks → Add: URL `https://<your-project-ref>.supabase.co/functions/v1/resend-webhook`,
   event `email.received`. Copy the signing secret into `RESEND_WEBHOOK_SECRET` in
   `supabase/functions/.env`, then:

```bash
supabase secrets set --env-file supabase/functions/.env
```

### 6. Cloudflare Pages

Connect the repository in Cloudflare Pages:

- Build command: `pnpm build`
- Build output directory: `dist/client`
- Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Supabase →
  Project Settings → API), `VITE_VAPID_PUBLIC_KEY`

Pages serves `index.html` for every path (no `404.html` = SPA mode), and `public/_headers` keeps the service
worker fresh and caches built assets.

### 7. First sign-in

Open the Pages URL, sign in with Google, and tap **Notify me** on each device you want
notifications on. On iPhone/iPad (iOS 16.4+), add the app to the Home Screen first and open
it from there.

Then block other sign-ups: Supabase → Authentication → Sign In / Providers → turn off
**Allow new users to sign up**.

## Local development

Needs Docker, the Supabase CLI and Deno.

```bash
supabase start
```

```bash
supabase functions serve --env-file supabase/functions/.env
```

Create `.env.local` from `.env.example` with the local API URL and anon key that
`supabase start` prints, then:

```bash
vp dev
```

## Checks

```bash
vp check && vp test && vp build
```

```bash
deno test supabase/functions/_shared/
```

## Limits

- Resend free plan: 3,000 emails/month **including received mail**, 100/day.
- Supabase free plan: 500 MB database, 1 GB storage (Pro: 8 GB / 100 GB).
- Sent mail: up to 10 attachments, 25 MB total. Received bodies over ~900 KB are truncated.
- Uploads for emails you never sent stay in storage; nothing cleans them up yet.

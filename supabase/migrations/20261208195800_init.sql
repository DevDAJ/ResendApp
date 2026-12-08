-- The single account allowed to use the app. Change before `supabase db push`.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'you@example.com'
$$;
grant execute on function public.is_owner() to authenticated;

create table public.emails (
  id text primary key,                 -- Resend email id
  direction text not null check (direction in ('in','out')),
  from_addr text not null default '',
  to_addrs text[] not null default '{}',
  subject text not null default '',
  text_body text not null default '',
  html_body text not null default '',
  attachments jsonb not null default '[]',  -- [{name,size,contentType,path}]
  created_at timestamptz not null default now()
);
create index emails_direction_created_at on public.emails (direction, created_at desc);
alter table public.emails enable row level security;
create policy "owner reads emails" on public.emails for select to authenticated using (public.is_owner());
-- no insert/update/delete policies: only Edge Functions (service role) write

create table public.push_subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "owner manages own subscriptions" on public.push_subscriptions for all to authenticated
  using (public.is_owner() and user_id = auth.uid())
  with check (public.is_owner() and user_id = auth.uid());

alter publication supabase_realtime add table public.emails;

insert into storage.buckets (id, name, public, file_size_limit)
values ('mail', 'mail', false, 26214400);

create policy "owner reads mail files" on storage.objects for select to authenticated using (
  bucket_id = 'mail' and public.is_owner() and (
    (storage.foldername(name))[1] = 'attachments'
    or ((storage.foldername(name))[1] = 'uploads' and (storage.foldername(name))[2] = auth.uid()::text)
  )
);
create policy "owner uploads own files" on storage.objects for insert to authenticated with check (
  bucket_id = 'mail' and public.is_owner()
  and (storage.foldername(name))[1] = 'uploads'
  and (storage.foldername(name))[2] = auth.uid()::text
);

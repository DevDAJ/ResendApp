-- Read state, Trash and Inbox/Promotions split for the mail app.
alter table public.emails
  add column read boolean not null default false,
  add column category text not null default 'primary' check (category in ('primary', 'promotions')),
  add column trashed_at timestamptz;

-- Mail that already exists counts as read.
update public.emails set read = true;

-- Existing LinkedIn mail goes to Promotions (headers were not stored, so newsletters can't be backfilled).
update public.emails set category = 'promotions'
where direction = 'in' and from_addr ~* '@([a-z0-9-]+\.)*linkedin\.com>?\s*$';

create index emails_view on public.emails (direction, category, created_at desc) where trashed_at is null;
create index emails_trash on public.emails (trashed_at) where trashed_at is not null;

-- The owner may change only these three columns, and may delete rows.
revoke update on public.emails from anon, authenticated;
grant update (read, category, trashed_at) on public.emails to authenticated;
create policy "owner updates emails" on public.emails for update to authenticated
  using (public.is_owner()) with check (public.is_owner());
create policy "owner deletes emails" on public.emails for delete to authenticated
  using (public.is_owner());

-- Deleting forever also removes stored attachments.
create policy "owner deletes attachments" on storage.objects for delete to authenticated using (
  bucket_id = 'mail' and public.is_owner() and (storage.foldername(name))[1] = 'attachments'
);

-- Move the app's tables and functions out of public into their own schema.
-- SET SCHEMA only renames: rows, indexes, constraints, RLS policies, grants, triggers and the
-- realtime publication all stay attached, and policies (storage ones too) follow the functions.
create schema mail;
grant usage on schema mail to anon, authenticated, service_role;

alter table public.emails set schema mail;
alter table public.push_subscriptions set schema mail;
alter table public.promotion_senders set schema mail;

alter function public.is_owner() set schema mail;
alter function public.sender_address(text) set schema mail;
alter function public.remember_promotion_sender() set schema mail;
alter function public.apply_promotion_sender() set schema mail;
alter function public.record_delivery_status(text, text) set schema mail;

-- Bodies are stored as text, so the ones naming public.* are rewritten (create or replace keeps their grants).
create or replace function mail.remember_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = 'in' and new.category is distinct from old.category then
    insert into mail.promotion_senders (address, category)
    values (mail.sender_address(new.from_addr), new.category)
    on conflict (address) do update set category = excluded.category;
  end if;
  return new;
end $$;

create or replace function mail.apply_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  remembered text;
begin
  if new.direction = 'in' then
    select category into remembered from mail.promotion_senders
      where address = mail.sender_address(new.from_addr);
    if remembered is not null then
      new.category := remembered;
    end if;
  end if;
  return new;
end $$;

create or replace function mail.record_delivery_status(email_id text, status text) returns void
language sql security definer set search_path = '' as $$
  update mail.emails set delivery_status = status
  where id = email_id and direction = 'out'
    and coalesce(array_position(array['sent','delayed','delivered','complained','bounced','failed'], delivery_status), 0)
      < coalesce(array_position(array['sent','delayed','delivered','complained','bounced','failed'], status), 0)
$$;

-- Moved tables keep their grants; these state what the app needs in case public's defaults
-- were never applied. RLS still decides which rows.
grant select, delete on mail.emails to authenticated;
grant select, insert, update, delete on mail.push_subscriptions to authenticated;
grant all on all tables in schema mail to service_role;

-- Tables and functions added to mail later are usable by the edge functions.
alter default privileges in schema mail grant all on tables to service_role;
alter default privileges in schema mail grant all on functions to service_role;

notify pgrst, 'reload schema';

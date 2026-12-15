-- Senders the owner moved to Promotions; their future mail lands there too.
create table public.promotion_senders (
  address text primary key,
  created_at timestamptz not null default now()
);
alter table public.promotion_senders enable row level security;

-- Bare lowercase address from 'Name <a@b.c>' or 'a@b.c'.
create or replace function public.sender_address(from_addr text) returns text
language sql immutable set search_path = '' as $$
  select lower(trim(coalesce(substring(from_addr from '<([^<>]+)>\s*$'), from_addr)))
$$;

-- Moving received mail to Promotions adds the sender; moving it back to Inbox removes it.
create or replace function public.remember_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = 'in' and new.category is distinct from old.category then
    if new.category = 'promotions' then
      insert into public.promotion_senders (address)
      values (public.sender_address(new.from_addr)) on conflict do nothing;
    else
      delete from public.promotion_senders where address = public.sender_address(new.from_addr);
    end if;
  end if;
  return new;
end $$;
create trigger emails_remember_promotion_sender after update of category on public.emails
  for each row execute function public.remember_promotion_sender();

-- New mail from a remembered sender goes to Promotions.
create or replace function public.apply_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = 'in' and exists (
    select 1 from public.promotion_senders where address = public.sender_address(new.from_addr)
  ) then
    new.category := 'promotions';
  end if;
  return new;
end $$;
create trigger emails_apply_promotion_sender before insert on public.emails
  for each row execute function public.apply_promotion_sender();

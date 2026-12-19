-- Remember the folder the owner last moved a sender's mail to, Inbox as well as Promotions,
-- so mail auto-sorted into Promotions by mistake stays in Inbox once moved back.
alter table public.promotion_senders
  add column category text not null default 'promotions' check (category in ('primary', 'promotions'));

create or replace function public.remember_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = 'in' and new.category is distinct from old.category then
    insert into public.promotion_senders (address, category)
    values (public.sender_address(new.from_addr), new.category)
    on conflict (address) do update set category = excluded.category;
  end if;
  return new;
end $$;

create or replace function public.apply_promotion_sender() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  remembered text;
begin
  if new.direction = 'in' then
    select category into remembered from public.promotion_senders
      where address = public.sender_address(new.from_addr);
    if remembered is not null then
      new.category := remembered;
    end if;
  end if;
  return new;
end $$;

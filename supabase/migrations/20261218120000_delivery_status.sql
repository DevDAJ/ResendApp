-- Delivery status of sent mail, from Resend's email.* webhook events.
alter table public.emails add column delivery_status text
  check (delivery_status in ('sent', 'delayed', 'delivered', 'complained', 'bounced', 'failed'));

-- Events can arrive out of order: only move a status forward, never back.
create or replace function public.record_delivery_status(email_id text, status text) returns void
language sql security definer set search_path = '' as $$
  update public.emails set delivery_status = status
  where id = email_id and direction = 'out'
    and coalesce(array_position(array['sent','delayed','delivered','complained','bounced','failed'], delivery_status), 0)
      < coalesce(array_position(array['sent','delayed','delivered','complained','bounced','failed'], status), 0)
$$;
revoke execute on function public.record_delivery_status(text, text) from public, anon, authenticated;

-- For the monthly usage count.
create index emails_created_at on public.emails (created_at);

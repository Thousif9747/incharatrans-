
alter table public.deliveries add column status text not null default 'delivered'
  check (status in ('pending', 'delivered'));
alter table public.deliveries alter column status set default 'pending';

create function public.set_delivery_status(delivery uuid, next_status text)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 if next_status is null or next_status not in ('pending','delivered') then
  raise exception 'Invalid delivery status';
 end if;
 update deliveries set status=next_status,updated_at=now(),updated_by=auth.uid()
 where id=delivery and deleted_at is null;
 if not found then raise exception 'Order unavailable'; end if;
end $$;
revoke all on function public.set_delivery_status(uuid,text) from public;
grant execute on function public.set_delivery_status(uuid,text) to authenticated;

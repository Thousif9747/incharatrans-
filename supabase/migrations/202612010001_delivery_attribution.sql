alter table public.deliveries drop constraint delivery_assignment_matches;
alter table public.deliveries add column entered_by_name text;

update public.deliveries d set entered_by_name=p.full_name
from public.profiles p where p.id=d.created_by;

create function public.snapshot_delivery_entry_user() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 new.entered_by_name := (select full_name from profiles where id=new.created_by);
 return new;
end $$;
revoke all on function public.snapshot_delivery_entry_user() from public;
create trigger snapshot_delivery_entry_user before insert on public.deliveries
for each row execute function public.snapshot_delivery_entry_user();
create table public.vehicles (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 80),
 active boolean not null default true
);
create unique index vehicles_registration_unique on public.vehicles (upper(trim(name)));

insert into public.vehicles (name)
select upper(trim(vehicle_number)) from public.deliveries
where length(trim(vehicle_number)) between 1 and 80
union
select upper(trim(vehicle_number)) from public.drivers
where length(trim(vehicle_number)) between 1 and 80
on conflict do nothing;

alter table public.vehicles enable row level security;
grant select, insert, update on public.vehicles to authenticated;
create policy member_read on public.vehicles for select to authenticated
 using (public.current_role() is not null);
create policy owner_insert on public.vehicles for insert to authenticated
 with check (public.current_role() = 'owner');
create policy owner_update on public.vehicles for update to authenticated
 using (public.current_role() = 'owner') with check (public.current_role() = 'owner');
create trigger audit_change after insert or update on public.vehicles
 for each row execute function public.track_changes();

alter table public.deliveries add column last_edited_by_name text;
alter table public.deliveries add column last_edited_at timestamptz;

update public.deliveries d
set last_edited_by_name = p.full_name, last_edited_at = d.updated_at
from public.profiles p
where p.id = d.updated_by and d.updated_at > d.created_at;

create function public.snapshot_delivery_edit_user() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is not null and
   row(new.date, new.company_id, new.delivery_address_id, new.product_id, new.driver_id,
       new.vehicle_number, new.liters, new.rate_per_liter, new.notes, new.status, new.deleted_at)
   is distinct from
   row(old.date, old.company_id, old.delivery_address_id, old.product_id, old.driver_id,
       old.vehicle_number, old.liters, old.rate_per_liter, old.notes, old.status, old.deleted_at)
 then
   new.last_edited_by_name := (select full_name from profiles where id=auth.uid());
   new.last_edited_at := now();
 end if;
 return new;
end $$;
revoke all on function public.snapshot_delivery_edit_user() from public;
create trigger snapshot_delivery_edit_user before update on public.deliveries
 for each row execute function public.snapshot_delivery_edit_user();

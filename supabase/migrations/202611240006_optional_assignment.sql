alter table public.deliveries alter column driver_id drop not null;
alter table public.deliveries drop constraint vehicle_present;
alter table public.deliveries add constraint delivery_assignment_matches
 check ((driver_id is null and trim(vehicle_number)='') or
        (driver_id is not null and length(trim(vehicle_number))>0));

create or replace function public.validate_delivery_master() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and (new.company_id,new.product_id,new.driver_id) is not distinct from (old.company_id,old.product_id,old.driver_id)
    and not (old.deleted_at is not null and new.deleted_at is null) then
  return new;
 end if;
 if not exists(select 1 from companies where id=new.company_id and active and deleted_at is null)
 or (new.driver_id is not null and not exists(select 1 from drivers where id=new.driver_id and active and deleted_at is null))
 or not exists(select 1 from products where id=new.product_id and active) then
  raise exception 'Select active company, product and driver records';
 end if;
 return new;
end $$;
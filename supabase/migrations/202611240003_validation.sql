
alter table public.deliveries add constraint vehicle_present check (length(trim(vehicle_number))>0);
alter table public.deliveries add constraint delivery_positive_capacity check (liters<=2147483647);
create function public.validate_delivery_master() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and (new.company_id,new.product_id,new.driver_id) is not distinct from (old.company_id,old.product_id,old.driver_id)
    and not (old.deleted_at is not null and new.deleted_at is null) then
  return new;
 end if;
 if not exists(select 1 from companies where id=new.company_id and active and deleted_at is null)
 or not exists(select 1 from drivers where id=new.driver_id and active and deleted_at is null)
 or not exists(select 1 from products where id=new.product_id and active) then
  raise exception 'Select active company, product and driver records';
 end if;
 return new;
end $$;
create trigger validate_master before insert or update of company_id,driver_id,product_id,deleted_at on deliveries for each row execute function public.validate_delivery_master();
create function public.validate_import_link() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.import_batch_id is not null and not exists(
  select 1 from import_batches b where b.id=new.import_batch_id and b.created_by=auth.uid()
   and b.reversed_at is null and b.created_at=transaction_timestamp()
 ) then raise exception 'Deliveries can only be added to a new private import batch'; end if;
 return new;
end $$;
create trigger validate_import before insert on deliveries for each row execute function public.validate_import_link();

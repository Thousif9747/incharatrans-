
create type public.app_role as enum ('owner','staff_admin');
create table public.profiles(id uuid primary key references auth.users, full_name text not null, email text not null, role app_role not null default 'staff_admin', active boolean not null default true);
create table public.companies(id uuid primary key default gen_random_uuid(), name text not null, short_name text not null default '', state text not null check(state in ('Karnataka','Tamil Nadu','Andhra Pradesh')), city text not null default '', address text not null default '', gstin text not null default '', phone text not null default '', email text not null default '', contact_person text not null default '', default_rate_per_liter numeric(12,4) not null default 0 check(default_rate_per_liter>=0), payment_terms_days int not null default 30 check(payment_terms_days>=0), active boolean not null default true, deleted_at timestamptz);
create table public.products(id uuid primary key default gen_random_uuid(), name text not null unique, hsn text not null default '', gst_rate numeric(5,2) not null default 0 check(gst_rate between 0 and 100), active boolean not null default true);
insert into public.products(name) values ('DM Water'),('Distilled Water'),('Industrial RO Water');
create table public.company_aliases(id uuid primary key default gen_random_uuid(), company_id uuid not null references companies, alias text not null, normalized_alias text generated always as (lower(trim(alias))) stored, unique(company_id,normalized_alias));
create table public.company_product_rates(id uuid primary key default gen_random_uuid(), company_id uuid not null references companies, product_id uuid not null references products, rate_per_liter numeric(12,4) not null check(rate_per_liter>=0), effective_from date not null, effective_to date check(effective_to>=effective_from), active boolean not null default true, unique(company_id,product_id,effective_from));
create table public.company_addresses(id uuid primary key default gen_random_uuid(), company_id uuid not null references companies, label text not null, address text not null, city text not null, state text not null, postal_code text not null, active boolean not null default true, unique(id,company_id));
create table public.drivers(id uuid primary key default gen_random_uuid(), name text not null, phone text not null default '', vehicle_number text not null, active boolean not null default true, deleted_at timestamptz);
create table public.business_settings(id boolean primary key default true check(id), legal_name text not null default 'Inchara Minerals', state text not null default 'Karnataka', gstin text not null default '', address text not null default '', invoice_prefix text not null default 'IM' check(invoice_prefix ~ '^[A-Z0-9]{1,5}$'), tax_verified boolean not null default false);
insert into public.business_settings default values;
create table public.invoice_sequences(financial_year text primary key, last_sequence int not null);
create table public.invoices(id uuid primary key default gen_random_uuid(), invoice_number text not null unique, financial_year text not null, sequence_number int not null, company_id uuid not null references companies, invoice_date date not null, due_date date not null, seller_snapshot jsonb not null, buyer_snapshot jsonb not null, place_of_supply text not null, taxable_amount numeric(16,2) not null, cgst numeric(16,2) not null, sgst numeric(16,2) not null, igst numeric(16,2) not null, total numeric(16,2) not null, paid_amount numeric(16,2) not null default 0 check(paid_amount between 0 and total), outstanding_amount numeric(16,2) generated always as (case when voided_at is null then total-paid_amount else 0 end) stored, status text generated always as (case when voided_at is not null then 'Void' when paid_amount=total then 'Paid' when paid_amount>0 then 'Partial' else 'Unpaid' end) stored, created_by uuid references profiles, created_at timestamptz not null default now(), voided_at timestamptz, voided_by uuid references profiles, cancellation_reason text);
create table public.import_batches(id uuid primary key default gen_random_uuid(), source_type text not null, file_name text not null, total_rows int not null, imported_rows int not null, rejected_rows int not null, created_by uuid references profiles default auth.uid(), created_at timestamptz not null default now(), reversed_at timestamptz, reversed_by uuid references profiles);
create table public.deliveries(id uuid primary key default gen_random_uuid(), client_submission_id uuid not null unique default gen_random_uuid(), date date not null, company_id uuid not null references companies, delivery_address_id uuid, product_id uuid not null references products, driver_id uuid not null references drivers, vehicle_number text not null, liters integer not null check(liters>0), rate_per_liter numeric(12,4) not null check(rate_per_liter>=0), amount numeric(16,2) generated always as (round(liters*rate_per_liter,2)) stored, invoice_id uuid references invoices, notes text not null default '', import_batch_id uuid references import_batches, created_by uuid references profiles, updated_by uuid references profiles, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz, deleted_by uuid references profiles, foreign key(delivery_address_id,company_id) references company_addresses(id,company_id));
create table public.invoice_items(id uuid primary key default gen_random_uuid(), invoice_id uuid not null references invoices, product_id uuid not null references products, description text not null, hsn text not null, liters int not null, rate_per_liter numeric(12,4) not null, taxable_value numeric(16,2) not null, gst_rate numeric(5,2) not null, cgst numeric(16,2) not null, sgst numeric(16,2) not null, igst numeric(16,2) not null, total numeric(16,2) not null);
create table public.invoice_deliveries(id uuid primary key default gen_random_uuid(), invoice_id uuid not null references invoices, delivery_id uuid not null references deliveries, unique(invoice_id,delivery_id));
create table public.payments(id uuid primary key default gen_random_uuid(), company_id uuid not null references companies, invoice_id uuid references invoices, date date not null, amount numeric(16,2) not null check(amount>0), mode text not null check(mode in ('Cash','UPI','Bank Transfer','Cheque')), reference_no text not null default '', notes text not null default '', created_by uuid references profiles, created_at timestamptz not null default now(), deleted_at timestamptz);
create table public.payment_allocations(id uuid primary key default gen_random_uuid(), payment_id uuid not null references payments, invoice_id uuid not null references invoices, allocated_amount numeric(16,2) not null check(allocated_amount>0), created_at timestamptz not null default now());
create table public.audit_log(id uuid primary key default gen_random_uuid(), user_id uuid references profiles, action text not null, table_name text not null, record_id text not null, old_value jsonb, new_value jsonb, timestamp timestamptz not null default now());
create table public.notifications(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles, title text not null, message text not null, read_at timestamptz, created_at timestamptz not null default now());
create index on deliveries(date desc) where deleted_at is null;
create index on deliveries(company_id);
create index on deliveries(driver_id);
create index on deliveries(product_id);
create index on deliveries(import_batch_id);
create index on deliveries(invoice_id);
create index on deliveries(deleted_at);
create index on invoices(status,due_date);
create index on invoice_items(invoice_id);
create index on payments(company_id);
create index on payment_allocations(payment_id);
create function public.current_role() returns app_role language sql stable security definer set search_path=public,pg_temp as $$ select role from profiles where id=auth.uid() and active $$;
revoke all on function public.current_role() from public;
grant execute on function public.current_role() to authenticated;
do $$ declare t text; begin
 foreach t in array array['profiles','companies','products','company_aliases','company_product_rates','company_addresses','drivers','business_settings','invoice_sequences','invoices','invoice_items','invoice_deliveries','deliveries','payments','payment_allocations','import_batches','audit_log','notifications'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 end loop;
 foreach t in array array['products','company_aliases','company_product_rates','company_addresses','invoices','invoice_items','invoice_deliveries','payments','payment_allocations','import_batches'] loop
 execute format('create policy member_read on public.%I for select to authenticated using (public.current_role() is not null)',t);
 end loop;
 foreach t in array array['companies','drivers','deliveries'] loop
 execute format('create policy visible_records on public.%I for select to authenticated using (public.current_role() is not null and (deleted_at is null or public.current_role() = ''owner''))',t);
 end loop;
 foreach t in array array['business_settings','audit_log'] loop
 execute format('create policy owner_read on public.%I for select to authenticated using (public.current_role() = ''owner'')',t);
 end loop;
 foreach t in array array['companies','drivers','products','company_aliases','company_product_rates','company_addresses','business_settings'] loop
 execute format('grant insert, update on public.%I to authenticated',t);
 execute format('create policy owner_insert on public.%I for insert to authenticated with check (public.current_role() = ''owner'')',t);
 execute format('create policy owner_update on public.%I for update to authenticated using (public.current_role() = ''owner'') with check (public.current_role() = ''owner'')',t);
 end loop;
end $$;
create policy profile_read on profiles for select to authenticated using (id=auth.uid() or public.current_role()='owner');
create policy personal_notifications on notifications for select to authenticated using (user_id=auth.uid() and public.current_role() is not null);
create function public.track_changes() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into audit_log(user_id,action,table_name,record_id,old_value,new_value)
 values(auth.uid(),tg_op,tg_table_name,new.id::text,case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new));
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['profiles','companies','drivers','products','company_aliases','company_product_rates','company_addresses','deliveries','invoices','payments','payment_allocations','business_settings','import_batches'] loop
 execute format('create trigger audit_change after insert or update on public.%I for each row execute function public.track_changes()',t);
 end loop;
end $$;
insert into storage.buckets(id,name,public) values ('invoice-pdfs','invoice-pdfs',false);
create policy invoice_pdf_read on storage.objects for select to authenticated using (bucket_id='invoice-pdfs' and public.current_role() is not null);


create function public.save_delivery(payload jsonb) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare d deliveries; reference uuid := (payload->>'client_submission_id')::uuid; record_id uuid := (payload->>'id')::uuid; begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 d := jsonb_populate_record(null::deliveries,payload);
 if record_id is null then
 insert into deliveries(client_submission_id,date,company_id,delivery_address_id,product_id,driver_id,vehicle_number,liters,rate_per_liter,notes,import_batch_id,created_by,updated_by)
 values(reference,d.date,d.company_id,d.delivery_address_id,d.product_id,d.driver_id,d.vehicle_number,d.liters,d.rate_per_liter,coalesce(d.notes,''),d.import_batch_id,auth.uid(),auth.uid())
 on conflict(client_submission_id) do nothing returning id into record_id;
 if record_id is null then select id into record_id from deliveries where client_submission_id=reference and created_by=auth.uid(); end if;
 else
 update deliveries set date=d.date,company_id=d.company_id,delivery_address_id=d.delivery_address_id,product_id=d.product_id,driver_id=d.driver_id,vehicle_number=d.vehicle_number,liters=d.liters,rate_per_liter=d.rate_per_liter,notes=coalesce(d.notes,''),updated_at=now(),updated_by=auth.uid()
 where id=record_id and invoice_id is null and deleted_at is null returning id into record_id;
 end if;
 if record_id is null then raise exception 'Delivery unavailable'; end if;
 return record_id;
end $$;
create function public.set_delivery_deleted(delivery uuid, remove boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 update deliveries set deleted_at=case when remove then now() end,deleted_by=case when remove then auth.uid() end,updated_by=auth.uid(),updated_at=now()
 where id=delivery and invoice_id is null and ((remove and deleted_at is null) or
 (not remove and deleted_at is not null and (public.current_role()='owner' or (deleted_by=auth.uid() and deleted_at>now()-interval '30 seconds'))));
 if not found then raise exception 'Delivery unavailable'; end if;
end $$;
create function public.issue_invoice(customer uuid, ids uuid[], bill_date date) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare c companies; s business_settings; yr int; fy text; seq int; bill uuid; locked int; intra boolean;
begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 select * into strict c from companies where id=customer and deleted_at is null;
 select * into strict s from business_settings;
 if not s.tax_verified or s.gstin='' or c.gstin='' then raise exception 'Verified tax settings and both GSTINs are required'; end if;
 perform id from deliveries where id=any(ids) order by id for update;
 select count(*) into locked from deliveries where id=any(ids) and company_id=customer and invoice_id is null and deleted_at is null and date<=bill_date;
 if locked=0 or locked<>cardinality(ids) then raise exception 'Select eligible, unbilled deliveries for one company'; end if;
 if exists(select 1 from deliveries d join products p on p.id=d.product_id where d.id=any(ids) and p.hsn='') then raise exception 'Product HSN configuration is required'; end if;
 intra:=s.state=c.state;
 yr:=extract(year from bill_date)::int-case when extract(month from bill_date)<4 then 1 else 0 end;
 fy:=yr::text||'-'||right((yr+1)::text,2);
 insert into invoice_sequences values(fy,1) on conflict(financial_year) do update set last_sequence=invoice_sequences.last_sequence+1 returning last_sequence into seq;
 insert into invoices(invoice_number,financial_year,sequence_number,company_id,invoice_date,due_date,seller_snapshot,buyer_snapshot,place_of_supply,taxable_amount,cgst,sgst,igst,total,created_by)
 values(s.invoice_prefix||'/'||fy||'/'||lpad(seq::text,greatest(4,length(seq::text)),'0'),fy,seq,customer,bill_date,bill_date+c.payment_terms_days,to_jsonb(s),to_jsonb(c),c.state,0,0,0,0,0,auth.uid()) returning id into bill;
 insert into invoice_items(invoice_id,product_id,description,hsn,liters,rate_per_liter,taxable_value,gst_rate,cgst,sgst,igst,total)
 select bill,product_id,name,hsn,liters,rate_per_liter,amount,gst_rate,cgst,cgst,igst,amount+2*cgst+igst from (
 select d.product_id,p.name,p.hsn,sum(d.liters)::int liters,d.rate_per_liter,sum(d.amount) amount,p.gst_rate,
 case when intra then round(sum(d.amount)*p.gst_rate/200,2) else 0 end cgst,
 case when intra then 0 else round(sum(d.amount)*p.gst_rate/100,2) end igst
 from deliveries d join products p on p.id=d.product_id where d.id=any(ids) group by d.product_id,p.name,p.hsn,d.rate_per_liter,p.gst_rate) lines;
 update invoices set taxable_amount=x.taxable,cgst=x.central,sgst=x.state,igst=x.inter,total=x.total from
 (select sum(taxable_value) taxable,sum(cgst) central,sum(sgst) state,sum(igst) inter,sum(total) total from invoice_items where invoice_id=bill) x where id=bill;
 insert into invoice_deliveries(invoice_id,delivery_id) select bill,unnest(ids);
 update deliveries set invoice_id=bill where id=any(ids);
 return bill;
end $$;
create function public.cancel_invoice(invoice uuid, reason text) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 if public.current_role() is distinct from 'owner' or nullif(trim(reason),'') is null then raise exception 'Owner and reason required'; end if;
 update invoices set voided_at=now(),voided_by=auth.uid(),cancellation_reason=trim(reason) where id=invoice and voided_at is null and paid_amount=0;
 if not found then raise exception 'Only unpaid, active invoices can be cancelled'; end if;
 update deliveries set invoice_id=null where invoice_id=invoice;
end $$;
create function public.allocate_payment(payment uuid, invoice uuid, amount_to_allocate numeric) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare p payments; i invoices; remaining numeric; value numeric:=round(amount_to_allocate,2); begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 select * into strict p from payments where id=payment and deleted_at is null for update;
 select * into strict i from invoices where id=invoice and voided_at is null and company_id=p.company_id for update;
 select p.amount-coalesce(sum(allocated_amount),0) into remaining from payment_allocations where payment_id=p.id;
 if value is null or value<=0 or value>remaining or value>i.outstanding_amount then raise exception 'Amount exceeds available credit or invoice balance'; end if;
 insert into payment_allocations(payment_id,invoice_id,allocated_amount) values(p.id,i.id,value);
 update invoices set paid_amount=paid_amount+value where id=i.id;
end $$;
create function public.record_payment(customer uuid, invoice uuid, date_paid date, value numeric, method text, reference text) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare payment uuid; begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 insert into payments(company_id,invoice_id,date,amount,mode,reference_no,created_by) values(customer,invoice,date_paid,value,method,coalesce(reference,''),auth.uid()) returning id into payment;
 if invoice is not null then perform allocate_payment(payment,invoice,value); end if;
 return payment;
end $$;
create function public.confirm_import(source text, filename text, records jsonb, rejected int) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare batch uuid; entry jsonb; count_rows int:=jsonb_array_length(records); begin
 if public.current_role() is null then raise exception 'Access denied'; end if;
 if count_rows not between 1 and 2000 or rejected<0 then raise exception 'Invalid batch size'; end if;
 insert into import_batches(source_type,file_name,total_rows,imported_rows,rejected_rows) values(source,filename,count_rows+rejected,count_rows,rejected) returning id into batch;
 for entry in select value from jsonb_array_elements(records) loop
 perform save_delivery((entry-'id')||jsonb_build_object('import_batch_id',batch,'client_submission_id',gen_random_uuid()));
 end loop;
 return batch;
end $$;
create function public.reverse_import(batch uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 if public.current_role() is distinct from 'owner' then raise exception 'Access denied'; end if;
 update import_batches set reversed_at=now(),reversed_by=auth.uid() where id=batch and reversed_at is null;
 if not found then raise exception 'Batch unavailable'; end if;
 perform id from deliveries where import_batch_id=batch order by id for update;
 if exists(select 1 from deliveries where import_batch_id=batch and invoice_id is not null) then raise exception 'Batch contains billed deliveries'; end if;
 update deliveries set deleted_at=now(),deleted_by=auth.uid() where import_batch_id=batch and deleted_at is null;
end $$;
do $$ declare f text; begin
 foreach f in array array['save_delivery(jsonb)','set_delivery_deleted(uuid,boolean)','issue_invoice(uuid,uuid[],date)','cancel_invoice(uuid,text)','allocate_payment(uuid,uuid,numeric)','record_payment(uuid,uuid,date,numeric,text,text)','confirm_import(text,text,jsonb,integer)','reverse_import(uuid)'] loop
 execute 'revoke all on function public.'||f||' from public';
 execute 'grant execute on function public.'||f||' to authenticated';
 end loop;
end $$;

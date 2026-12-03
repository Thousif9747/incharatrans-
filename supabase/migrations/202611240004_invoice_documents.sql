
drop policy invoice_pdf_read on storage.objects;
create policy invoice_pdf_read on storage.objects for select to authenticated
using(bucket_id='invoice-pdfs' and public.current_role() is not null and exists(
 select 1 from public.invoices i where objects.name=i.id::text||'.pdf'
));
update storage.buckets set allowed_mime_types=array['application/pdf'],file_size_limit=2097152 where id='invoice-pdfs';

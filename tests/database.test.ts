
import {PGlite} from '@electric-sql/pglite'
import {readFile,readdir} from 'node:fs/promises'
import {afterAll,beforeAll,expect,it} from 'vitest'
const db=new PGlite()
const owner='10000000-0000-4000-8000-000000000001'
const staff='10000000-0000-4000-8000-000000000002'
const customer='20000000-0000-4000-8000-000000000001'
const driver='30000000-0000-4000-8000-000000000001'
const submission='40000000-0000-4000-8000-000000000001'
const bucket='invoice-pdfs'
let product:string
async function identity(role:'authenticated'|'anon',id=''){
 await db.exec('reset role')
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
 await db.exec('set role '+role)
}
async function delivery(){
 const {rows}=await db.query<{id:string}>('select public.save_delivery($1::jsonb) id',[JSON.stringify({client_submission_id:submission,date:'2026-04-01',company_id:customer,driver_id:driver,product_id:product,vehicle_number:'KA 05 XX 1234',liters:7500,rate_per_liter:.6})])
 return rows[0].id
}
beforeAll(async()=>{
 await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema auth,storage to anon,authenticated;
  create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $fn$
   select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $fn$;
  create table storage.buckets(id text primary key,name text,public boolean,allowed_mime_types text[],file_size_limit bigint);
  create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text);
  alter table storage.objects enable row level security;
  grant select on storage.objects to anon,authenticated;`)
 const dir=new URL('../supabase/migrations/',import.meta.url)
 for(const file of (await readdir(dir)).sort())await db.exec(await readFile(new URL(file,dir),'utf8'))
 await db.exec(`
  insert into auth.users values ('${owner}'),('${staff}');
  insert into profiles (id,full_name,email,role) values ('${owner}','Owner','owner@example.com','owner'),('${staff}','Staff','staff@example.com','staff_admin');
  insert into companies(id,name,state,gstin) values ('${customer}','Fixture Customer','Karnataka','FIXTURE-CUSTOMER');
  insert into drivers(id,name,vehicle_number) values ('${driver}','Fixture Driver','KA 05 XX 1234');
  update business_settings set tax_verified=true,gstin='FIXTURE-SELLER';
  update products set hsn='2853',gst_rate=18;`)
 product=(await db.query<{id:string}>("select id from products where name='DM Water'")).rows[0].id
},30000)
afterAll(async()=>{await db.close()})
it('enforces authentication, staff privileges and private invoice storage',async()=>{
 await identity('anon')
 await expect(db.query('select * from companies')).rejects.toThrow(/permission denied/)
 expect((await db.query('select * from storage.objects')).rows).toHaveLength(0)
 await identity('authenticated',staff)
 expect((await db.query('select * from business_settings')).rows).toHaveLength(0)
 await expect(db.query("update profiles set role='owner' where id=$1",[staff])).rejects.toThrow(/permission denied/)
 await expect(db.query('select public.reverse_import($1)',[owner])).rejects.toThrow(/Access denied/)
 await db.exec('reset role')
 await db.query('update profiles set active=false where id=$1',[staff])
 await identity('authenticated',staff)
 expect((await db.query('select * from companies')).rows).toHaveLength(0)
 await expect(delivery()).rejects.toThrow(/Access denied/)
 await db.exec('reset role')
 await db.query('update profiles set active=true where id=$1',[staff])
})
it('allows owners to manage vehicles and staff to read them',async()=>{
 await identity('authenticated',owner)
 await db.query("insert into vehicles(name) values ('KA 05 AB 1234')")
 await expect(db.query("insert into vehicles(name) values ('ka 05 ab 1234')")).rejects.toThrow(/unique/)
 await identity('authenticated',staff)
 expect((await db.query('select name from vehicles')).rows).toEqual([{name:'KA 05 AB 1234'}])
 await expect(db.query("insert into vehicles(name) values ('KA 05 AB 5678')")).rejects.toThrow(/row-level security/)
})
it('deduplicates queued deliveries, locks invoiced rows and settles balances transactionally',async()=>{
 await identity('authenticated',staff)
 const id=await delivery()
 expect((await db.query('select entered_by_name from deliveries where id=$1',[id])).rows).toEqual([{entered_by_name:'Staff'}])
 const fields={id,date:'2026-04-01',company_id:customer,product_id:product,driver_id:driver,vehicle_number:'',liters:7500,rate_per_liter:.6}
 await identity('authenticated',owner)
 await db.query('select public.save_delivery($1::jsonb)',[JSON.stringify(fields)])
 expect((await db.query('select driver_id,vehicle_number,entered_by_name from deliveries where id=$1',[id])).rows).toEqual([{driver_id:driver,vehicle_number:'',entered_by_name:'Staff'}])
 expect((await db.query('select last_edited_by_name from deliveries where id=$1',[id])).rows).toEqual([{last_edited_by_name:'Owner'}])
 await identity('authenticated',staff)
 expect(await delivery()).toBe(id)
 expect((await db.query('select status from deliveries where id=$1',[id])).rows[0]).toEqual({status:'pending'})
 await expect(db.query("select public.set_delivery_status($1,'unknown')",[id])).rejects.toThrow(/Invalid delivery status/)
 await db.query("select public.set_delivery_status($1,'delivered')",[id])
 expect((await db.query('select entered_by_name,last_edited_by_name from deliveries where id=$1',[id])).rows).toEqual([{entered_by_name:'Staff',last_edited_by_name:'Staff'}])
 expect((await db.query('select status from deliveries where id=$1',[id])).rows[0]).toEqual({status:'delivered'})
 const {rows}=await db.query<{id:string}>("select public.issue_invoice($1,array[$2::uuid],'2026-04-01') id",[customer,id])
 const invoice=rows[0].id
 const {rows:details}=await db.query<{invoice_number:string;cgst:string;sgst:string;igst:string;total:string}>('select invoice_number,cgst,sgst,igst,total from invoices where id=$1',[invoice])
 expect(details[0]).toMatchObject({invoice_number:'IM/2026-27/0001',cgst:'405.00',sgst:'405.00',igst:'0.00',total:'5310.00'})
 await expect(db.query('select public.set_delivery_deleted($1,true)',[id])).rejects.toThrow(/Delivery unavailable/)
 await expect(db.query("select public.cancel_invoice($1,'staff')",[invoice])).rejects.toThrow(/Owner/)
 await db.query("select public.record_payment($1,$2,'2026-04-01',1000,'UPI','fixture')",[customer,invoice])
 await expect(db.query("select public.record_payment($1,$2,'2026-04-01',5000,'UPI','rejected')",[customer,invoice])).rejects.toThrow(/exceeds/)
 expect((await db.query('select status,outstanding_amount from invoices where id=$1',[invoice])).rows[0]).toMatchObject({status:'Partial',outstanding_amount:'4310.00'})
 expect((await db.query('select * from payments')).rows).toHaveLength(1)
 await db.exec('reset role')
 await db.query('insert into storage.objects (bucket_id,name) values ($1,$2),($1,$3)',[bucket,invoice+'.pdf','other.pdf'])
 await identity('authenticated',staff)
 expect((await db.query('select name from storage.objects')).rows).toEqual([{name:invoice+'.pdf'}])
 await identity('authenticated',owner)
 expect((await db.query("select * from audit_log where table_name='payments'")).rows).toHaveLength(1)
})

it('lets the owner add companies and drivers for staff to use',async()=>{
 await identity('authenticated',owner)
 await db.query("insert into companies(name,state) values ('Shared customer','Karnataka')")
 await db.query("insert into drivers(name,vehicle_number) values ('Shared driver','KA 01 AA 2345')")
 await identity('authenticated',staff)
 expect((await db.query("select name from companies where name='Shared customer'")).rows).toEqual([{name:'Shared customer'}])
 expect((await db.query("select name from drivers where name='Shared driver'")).rows).toEqual([{name:'Shared driver'}])
 await expect(db.query("insert into companies(name,state) values ('Staff attempt','Karnataka')")).rejects.toThrow(/row-level security/)
 await expect(db.query("insert into drivers(name,vehicle_number) values ('Staff attempt','KA 01 BB 2222')")).rejects.toThrow(/row-level security/)
})


export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export const shift = (date:string, days:number) => {const d = new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10)}
export const dateLabel = (date:string) => date.split('-').reverse().join('-')
export const num = (n:number) => new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(n)
export const money = (n:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n)
export const cash = (n:number) => Math.round((n+Number.EPSILON)*100)/100
export const sum = <T,>(rows:T[], field:(row:T)=>number) => rows.reduce((total,row)=>total+Number(field(row)),0)
export type Product = {id:string;name:string;hsn:string;gst_rate:number;active:boolean}
export type Company = {id:string;name:string;short_name:string;state:string;city:string;address:string;gstin:string;phone:string;email:string;contact_person?:string;default_rate_per_liter:number;payment_terms_days:number;active:boolean;deleted_at?:string|null}
export type Vehicle = {id:string;name:string;active:boolean}
export type Driver = {id:string;name:string;phone:string;vehicle_number:string;active:boolean;deleted_at?:string|null}
export type DeliveryStatus = 'pending' | 'delivered'
export const deliveryStatus = (order: {status?:DeliveryStatus}) => order.status ?? 'delivered'
export type DeliveryInput = {id?:string;status?:DeliveryStatus;client_submission_id:string;date:string;company_id:string;product_id:string;delivery_address_id?:string|null;driver_id:string|null;vehicle_number:string;liters:number;rate_per_liter:number;notes:string}
export type Delivery = DeliveryInput & {id:string;created_at?:string;entered_by_name?:string|null;last_edited_by_name?:string|null;last_edited_at?:string|null;amount:number;invoice_id:string|null;deleted_at?:string|null;import_batch_id?:string;pending?:boolean}
export type Invoice = {id:string;invoice_number:string;invoice_date:string;due_date:string;company_id:string;taxable_amount:number;cgst:number;sgst:number;igst:number;total:number;paid_amount:number;outstanding_amount:number;status:string;buyer_snapshot:Company;seller_snapshot:Settings}
export type Item = {invoice_id:string;description:string;hsn:string;liters:number;rate_per_liter:number;taxable_value:number;gst_rate:number;cgst:number;sgst:number;igst:number;total:number}
export type Payment = {id:string;company_id:string;invoice_id:string|null;date:string;amount:number;mode:string;reference_no:string}
export type Settings = {legal_name:string;state:string;gstin:string;address:string;invoice_prefix:string;tax_verified:boolean}
export type Profile = {id:string;full_name:string;email:string;username?:string;role:'owner'|'staff_admin';active:boolean}
export type Batch = {id:string;source_type:string;file_name:string;imported_rows:number;rejected_rows:number;created_at:string;reversed_at?:string}
export type Data = {companies:Company[];products:Product[];drivers:Driver[];vehicles:Vehicle[];deliveries:Delivery[];invoices:Invoice[];invoice_items:Item[];payments:Payment[];company_aliases:{company_id:string;alias:string}[];company_product_rates:{company_id:string;product_id:string;rate_per_liter:number;effective_from:string;effective_to?:string;active:boolean}[];business_settings:Settings[];import_batches:Batch[];profiles:Profile[];audit_log:{id:string;action:string;table_name:string;timestamp:string;old_value:unknown;new_value:unknown}[];notifications:{id:string;title:string;message:string}[];payment_allocations:{payment_id:string;invoice_id:string;allocated_amount:number}[];company_addresses:{id:string;company_id:string;label:string;address:string}[]}
export const states=['Karnataka','Tamil Nadu','Andhra Pradesh']
export const presets=[2000,5000,7500,10000,12500,15000]
export const defaultSettings:Settings={legal_name:'Inchara Minerals',state:states[0],gstin:'',address:'',invoice_prefix:'IM',tax_verified:false}
export const blankData:Data={companies:[],products:[],drivers:[],vehicles:[],deliveries:[],invoices:[],invoice_items:[],payments:[],company_aliases:[],company_product_rates:[],business_settings:[],import_batches:[],profiles:[],audit_log:[],notifications:[],payment_allocations:[],company_addresses:[]}
export function getRate(data:Data,company:string,product:string,date:string) {
 const matches=data.company_product_rates.filter(r=>r.active&&r.company_id===company&&r.product_id===product&&r.effective_from<=date&&(!r.effective_to||r.effective_to>=date))
 return Number(matches.sort((a,b)=>b.effective_from.localeCompare(a.effective_from))[0]?.rate_per_liter ?? data.companies.find(c=>c.id===company)?.default_rate_per_liter ?? 0)
}
export function invoiceMath(rows:Delivery[],products:Product[],intra:boolean):Omit<Item,'invoice_id'>[] {
 const groups = new Map<string,Delivery[]>()
 rows.forEach(row=>{const key=row.product_id+'/'+row.rate_per_liter;groups.set(key,[...(groups.get(key)??[]),row])})
 return [...groups.values()].map(group=>{
  const first=group[0], product=products.find(p=>p.id===first.product_id)
  const taxable_value=cash(sum(group,d=>d.amount)), gst_rate=Number(product?.gst_rate??0)
  const split=intra?cash(taxable_value*gst_rate/200):0, igst=intra?0:cash(taxable_value*gst_rate/100)
  return {description:product?.name??'',hsn:product?.hsn??'',liters:sum(group,d=>d.liters),rate_per_liter:first.rate_per_liter,taxable_value,gst_rate,cgst:split,sgst:split,igst,total:cash(taxable_value+2*split+igst)}
 })
}
export function fiscalYear(date:string) {
 const year=Number(date.slice(0,4))-(Number(date.slice(5,7))<4?1:0)
 return year+'-'+String(year+1).slice(-2)
}

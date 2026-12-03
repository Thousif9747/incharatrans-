
import {blankData,cash,defaultSettings,fiscalYear,invoiceMath,shift,sum,today,type Data,type Delivery,type Invoice} from './domain'
export const accounts=['owner','staff1','staff2','staff3'].map((name,i)=>({id:'demo-'+name,email:name+'@demo',full_name:i?'Staff Admin '+i:'Inchara Owner',role:i?'staff_admin' as const:'owner' as const,active:true}))
export function seed():Data {
 const data=structuredClone(blankData)
 const names=['APL Apollo','Neelmetal','Writz','KEMS Auto Components','MSTPL Bommasandra','Shushruth','Vinayaka','Wingway Robotics','Naveen Enterprises','Tata Electronics','Schneider Electric','Hindustan Aeronautics','Spark Minda','Atotech','Hebron Automotive','Demo Precision Engineering','Demo Industrial Components','Demo Auto Technologies','Demo Surface Solutions','Demo Manufacturing Systems','Demo Engineering Works','Demo Electronics Industries']
 data.companies=names.map((name,i)=>({id:'company-'+i,name,short_name:name.split(' ')[0],state:i%5===4?'Andhra Pradesh':i%5===3?'Tamil Nadu':'Karnataka',city:i%5===4?'Hindupur':i%5===3?'Hosur':'Bangalore',address:'Sample industrial estate',gstin:'DEMO-GSTIN-'+(i+1),phone:'',email:'',default_rate_per_liter:cash(.55+(i%6)*.05),payment_terms_days:[7,15,30][i%3],active:true}))
 data.company_aliases=[{company_id:'company-0',alias:'APL'},{company_id:'company-3',alias:'KEMS Auto'}]
 data.products=['DM Water','Distilled Water','Industrial RO Water'].map((name,i)=>({id:'product-'+i,name,hsn:'2853',gst_rate:18,active:true}))
 data.drivers=Array.from({length:4},(_,i)=>({id:'driver-'+i,name:'Driver 0'+(i+1),phone:'',vehicle_number:'KA 05 AB '+(1234+i),active:true}))
 data.vehicles=data.drivers.map((driver,i)=>({id:'vehicle-'+i,name:driver.vehicle_number,active:true}))
 data.business_settings=[{...defaultSettings,address:'Sample address, Bangalore, Karnataka',gstin:'DEMO-SELLER',tax_verified:false}]
 data.profiles=accounts
 data.company_product_rates=data.companies.flatMap((c,i)=>data.products.map((p,j)=>({company_id:c.id,product_id:p.id,rate_per_liter:cash((i===0?.60:c.default_rate_per_liter)+[0,.23,-.07][j]),effective_from:shift(today(),-120),active:true})))
 for(let offset=0;offset<90;offset++){
  const date=shift(today(),-offset)
  const quantity=offset===0?7:offset%7===6?4:5+(offset*7%5)
  for(let index=0;index<quantity;index++){
   const company=data.companies[offset===0?index:(offset*7+index*3)%(offset<18?17:22)]
   const product=data.products[(index+offset)%5<3?0:(index+offset)%2?2:1]
   const driver=data.drivers[(index+offset)%4]
   const liters=offset===0?[7500,12500,2000,10000,5000,12000,7500][index]:[5000,7500,10000,12500,15000,2000,7500][(offset*3+index*2)%7]
   const rate=data.company_product_rates.find(r=>r.company_id===company.id&&r.product_id===product.id)!.rate_per_liter
   const id='delivery-'+offset+'-'+index
   data.deliveries.push({id,client_submission_id:id,date,company_id:company.id,product_id:product.id,driver_id:driver.id,vehicle_number:driver.vehicle_number,entered_by_name:accounts[index%accounts.length].full_name,liters,rate_per_liter:rate,amount:cash(liters*rate),notes:'',invoice_id:null})
  }
 }
 for(let i=0;i<12;i++){
  const date=shift(today(),-36+i*3)
  const company=data.companies[i]
  const rows=data.deliveries.filter(d=>d.company_id===company.id&&d.date<=date&&d.date>=shift(date,-18))
  if(rows.length===0) continue
  const bill=makeInvoice(data,company.id,rows,date)
  const amount=i%3===0?bill.total:i%3===1?cash(bill.total*.4):0
  if(amount) demoPayment(data,company.id,bill.id,date,amount,'Bank Transfer','DEMO-'+i)
 }
 demoPayment(data,'company-0',null,today(),2500,'UPI','DEMO-CREDIT')
 return data
}
export function makeInvoice(data:Data,customer:string,rows:Delivery[],date:string):Invoice {
 const buyer=data.companies.find(c=>c.id===customer)
 const seller=data.business_settings[0]
 if(!buyer||!rows.length||rows.some(d=>d.company_id!==customer||d.deleted_at||d.invoice_id||d.date>date)) throw Error('Select eligible, unbilled deliveries.')
 const year=fiscalYear(date), id=crypto.randomUUID()
 const sequence=Math.max(0,...data.invoices.filter(i=>i.invoice_number.split('/')[1]===year).map(i=>Number(i.invoice_number.split('/')[2])))+1
 const lines=invoiceMath(rows,data.products,buyer.state===seller.state).map(line=>({...line,invoice_id:id}))
 const total=cash(sum(lines,l=>l.total))
 const bill={id,invoice_number:seller.invoice_prefix+'/'+year+'/'+String(sequence).padStart(4,'0'),invoice_date:date,due_date:shift(date,buyer.payment_terms_days),company_id:customer,taxable_amount:cash(sum(lines,l=>l.taxable_value)),cgst:cash(sum(lines,l=>l.cgst)),sgst:cash(sum(lines,l=>l.sgst)),igst:cash(sum(lines,l=>l.igst)),total,paid_amount:0,outstanding_amount:total,status:total?'Unpaid':'Paid',buyer_snapshot:{...buyer},seller_snapshot:{...seller}}
 data.invoices.unshift(bill)
 data.invoice_items.push(...lines)
 rows.forEach(d=>{d.invoice_id=id})
 return bill
}
export function demoAllocate(data:Data,payment:string,invoice:string,value:number) {
 const p=data.payments.find(row=>row.id===payment),bill=data.invoices.find(row=>row.id===invoice)
 const remaining=cash((p?.amount??0)-sum(data.payment_allocations.filter(row=>row.payment_id===payment),row=>row.allocated_amount))
 if(!p||!bill||bill.status==='Void'||p.company_id!==bill.company_id||value<=0||value>remaining||value>bill.outstanding_amount) throw Error('Amount exceeds available credit or invoice balance.')
 bill.paid_amount=cash(bill.paid_amount+value)
 bill.outstanding_amount=cash(bill.total-bill.paid_amount)
 bill.status=bill.outstanding_amount?'Partial':'Paid'
 data.payment_allocations.push({payment_id:payment,invoice_id:invoice,allocated_amount:value})
}
export function demoPayment(data:Data,customer:string,invoice:string|null,date:string,value:number,mode:string,reference:string) {
 if(!data.companies.some(c=>c.id===customer)||!Number.isFinite(value)||value<=0) throw Error('Enter a company and a positive payment amount.')
 const payment=crypto.randomUUID()
 data.payments.unshift({id:payment,company_id:customer,invoice_id:invoice,date,amount:value,mode,reference_no:reference})
 if(invoice) demoAllocate(data,payment,invoice,value)
}

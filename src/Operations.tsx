
import {useState,type FormEvent,type ReactNode} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {Building2,Check,Download,FileSpreadsheet,Plus,Receipt,Search,Truck,Wallet,Users} from 'lucide-react'
import Fuse from 'fuse.js'
import {api,isDemo,rpc} from './backend'
import {demoAllocate,demoPayment,makeInvoice} from './demo'
import {cash,dateLabel,getRate,invoiceMath,money,num,shift,states,sum,today,type Company,type Data,type DeliveryInput,type Driver,type Invoice} from './domain'
import {pdf,spreadsheet} from './exports'
import {VehicleInput} from './Orders'
import type {Store} from './store'
const emptyCompany:Omit<Company,'id'>={name:'',short_name:'',state:states[0],city:'',address:'',gstin:'',phone:'',email:'',default_rate_per_liter:0,payment_terms_days:30,active:true}
const emptyDriver:Omit<Driver,'id'>={name:'',phone:'',vehicle_number:'',active:true}
function Empty({children}:{children:ReactNode}){return <p className="empty card">{children}</p>}
function Head({title,subtitle,children}:{title:string;subtitle:string;children?:ReactNode}){return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{children}</div>}
function Totals({rows}:{rows:[string,string][]}){return <div className="totals">{rows.map(([label,value],i)=><div className={'card metric '+(i===0?'teal':i===1?'amber':'blue')} key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}
function companyName(d:Data,id:string){return d.companies.find(c=>c.id===id)?.name??'Company'}
function useActions(store:Store){
 async function run(fn:()=>Promise<unknown>|unknown,message?:string){try{await fn();if(message)store.setNotice(message);return true}catch(e){store.setNotice((e as Error).message);return false}}
 async function change(fn:(d:Data)=>void,method:string,args:Record<string,unknown>){
  if(isDemo)store.mutate(fn)
  else{await rpc(method,args);await store.refresh()}
 }
 async function saveRow(table:'companies'|'drivers'|'vehicles'|'business_settings'|'products'|'company_aliases'|'company_product_rates'|'company_addresses',values:Record<string,unknown>,id?:string){
  if(isDemo){
   store.mutate(d=>{const rows=d[table] as unknown as Record<string,unknown>[]
    if(table==='business_settings')Object.assign(rows[0],values)
    else if(id)Object.assign(rows.find(r=>r.id===id)!,values)
    else rows.push({id:crypto.randomUUID(),...values})
   })
   return
  }
  await api('/data/'+table,{id:table==='business_settings'?true:id,values})
  await store.refresh()
 }
 return {run,change,saveRow}
}
function CompanySelect({data,value,onChange,optional=false}:{data:Data;value:string;onChange:(id:string)=>void;optional?:boolean}){
 return <select aria-label="Company" required={!optional} value={value} onChange={e=>onChange(e.target.value)}><option value="">{optional?'All companies':'Choose a company'}</option>{data.companies.filter(c=>!c.deleted_at).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
}
function Directory({store,drivers}:{store:Store;drivers:boolean}){
 const location=useLocation(),[search,setSearch]=useState(new URLSearchParams(location.search).get('q')??''),[selected,setSelected]=useState(''),[editor,setEditor]=useState<Record<string,unknown>|null>(null)
 const d=store.data,owner=store.profile?.role==='owner',actions=useActions(store)
 const rows=(drivers?d.drivers:d.companies).filter(r=>!r.deleted_at&&JSON.stringify(r).toLowerCase().includes(search.toLowerCase()))
 const company=d.companies.find(c=>c.id===selected),driver=d.drivers.find(r=>r.id===selected)
 const scope=d.deliveries.filter(r=>!r.deleted_at&&(drivers?r.driver_id:r.company_id)===selected)
 const fields=drivers?[['name','Driver name'],['phone','Phone']]:[['name','Company name'],['short_name','Short name'],['city','City'],['address','Address'],['gstin','GSTIN'],['phone','Phone'],['email','Email'],['default_rate_per_liter','Default rate (₹)'],['payment_terms_days','Payment terms (days)']]
 const table=drivers?'drivers':'companies'
 async function save(event:FormEvent){
  event.preventDefault()
  if(!editor)return
  const {id,deleted_at,...values}=editor
  if(await actions.run(()=>actions.saveRow(table,values,typeof id==='string'?id:undefined),'Record saved.'))setEditor(null)
 }
 return <><Head title={drivers?'Drivers':'Companies'} subtitle={drivers?'Manage your delivery team.':'Manage customer profiles, rates and delivery locations.'}>{owner&&<button className="primary" onClick={()=>setEditor(drivers?{...emptyDriver}:{...emptyCompany})}><Plus size={18}/>Add {drivers?'driver':'company'}</button>}</Head>
 <div className="search-box"><Search size={18}/><input aria-label={drivers?'Search drivers':'Search companies'} placeholder={drivers?'Search drivers…':'Search companies…'} value={search} onChange={e=>setSearch(e.target.value)}/></div>
 {editor&&<form className="card form-stack section" onSubmit={save}><h2>{editor.id?'Edit record':'New record'}</h2><div className="form-grid">{fields.map(([key,label])=><label key={key}>{label}<input required={key==='name'} type={typeof editor[key]==='number'?'number':key==='email'?'email':'text'} min="0" step={key==='payment_terms_days'?'1':'.0001'} value={String(editor[key]??'')} onChange={e=>setEditor({...editor,[key]:typeof editor[key]==='number'?Number(e.target.value):e.target.value})}/></label>)}
 {!drivers&&<label>State<select value={String(editor.state)} onChange={e=>setEditor({...editor,state:e.target.value})}>{states.map(s=><option key={s}>{s}</option>)}</select></label>}
 <label className="inline"><input type="checkbox" checked={Boolean(editor.active)} onChange={e=>setEditor({...editor,active:e.target.checked})}/>Active</label></div><div className="wrap"><button className="primary">Save</button><button type="button" onClick={()=>setEditor(null)}>Cancel</button></div></form>}
 {selected&&<section className="card section"><div className="between"><h2>{company?.name??driver?.name}</h2><button onClick={()=>setSelected('')}>Close</button></div><p>{company?.address??driver?.phone} {company?.city}</p><p>{scope.length} deliveries · {num(sum(scope,r=>r.liters))} L</p>{company&&<><p>GSTIN {company.gstin||'Unavailable'} · Default rate {money(company.default_rate_per_liter)}/L</p><p>Aliases {d.company_aliases.filter(a=>a.company_id===company.id).map(a=>a.alias).join(', ')||'None'}</p>{d.company_product_rates.filter(r=>r.company_id===company.id).map(r=><p key={r.product_id+r.effective_from}>{d.products.find(p=>p.id===r.product_id)?.name} · {money(r.rate_per_liter)}/L · From {dateLabel(r.effective_from)}</p>)}{owner&&<CompanyExtras store={store} company={company}/>}</>}
 <h3>Recent deliveries</h3>{scope.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map(r=><p key={r.id}>{dateLabel(r.date)} · {companyName(d,r.company_id)} · {num(r.liters)} L</p>)}</section>}
 <div className="records">{rows.map(row=><article className="card record" key={row.id}><span className="tile blue">{drivers?<Truck size={20}/>:<Building2 size={20}/>}</span><div><button className="link name-link" onClick={()=>setSelected(row.id)}>{row.name}</button><small>{'state'in row?row.city+', '+row.state:row.phone}</small></div><span className={'badge '+(row.active?'teal':'amber')}>{row.active?'Active':'Inactive'}</span>{owner&&<><button onClick={()=>setEditor({...row})}>Edit</button><details className="row-menu"><summary aria-label="More actions">⋮</summary><button onClick={()=>{if(confirm('Move this record to Trash?'))void actions.run(()=>actions.saveRow(table,{active:false,deleted_at:new Date().toISOString()},row.id),'Moved to Trash.')}}>Move to Trash</button></details></>}</article>)}</div>{!rows.length&&<Empty>No matching {table}.</Empty>}</>
}
function Vehicles({store}:{store:Store}){
 const [editor,setEditor]=useState<{id?:string;name:string;active:boolean}|null>(null)
 const [saving,setSaving]=useState(false)
 const owner=store.profile?.role==='owner',actions=useActions(store)
 const rows=store.data.vehicles
 async function save(event:FormEvent){
  event.preventDefault()
  if(!editor||saving)return
  const name=editor.name.trim().toUpperCase()
  if(!name){store.setNotice('Enter a vehicle registration.');return}
  if(rows.some(row=>row.id!==editor.id&&row.name.trim().toUpperCase()===name)){
   store.setNotice('This vehicle registration already exists.');return
  }
  setSaving(true)
  const saved=await actions.run(()=>actions.saveRow('vehicles',{name,active:editor.active},editor.id),'Vehicle saved.')
  setSaving(false)
  if(saved)setEditor(null)
 }
 return <>
  <Head title="Vehicles" subtitle="Manage the vehicle registrations available for deliveries.">
   {owner&&<button className="primary" onClick={()=>setEditor({name:'',active:true})}><Plus size={18}/>Add vehicle</button>}
  </Head>
  {editor&&<form className="card form-stack section" onSubmit={save}>
   <h2>{editor.id?'Edit vehicle':'New vehicle'}</h2>
   <label>Vehicle registration<input required maxLength={80} value={editor.name} onChange={event=>setEditor({...editor,name:event.target.value})}/></label>
   <label className="inline"><input type="checkbox" checked={editor.active} onChange={event=>setEditor({...editor,active:event.target.checked})}/>Active</label>
   <div className="wrap"><button className="primary" disabled={saving}>Save vehicle</button><button type="button" disabled={saving} onClick={()=>setEditor(null)}>Cancel</button></div>
  </form>}
  <div className="records">{rows.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(row=>
   <article className="card record" key={row.id}>
    <span className="tile blue"><Truck size={20}/></span><strong>{row.name}</strong>
    <span className={'badge '+(row.active?'teal':'amber')}>{row.active?'Active':'Inactive'}</span>
    {owner&&<button type="button" onClick={()=>setEditor(row)}>Edit</button>}
   </article>
  )}</div>
  {!rows.length&&<Empty>No vehicles have been added.</Empty>}
 </>
}
function CompanyExtras({store,company}:{store:Store;company:Company}){
 const [kind,setKind]=useState('alias'),[text,setText]=useState(''),[product,setProduct]=useState(''),[amount,setAmount]=useState(''),[date,setDate]=useState(today)
 const {run,saveRow}=useActions(store)
 async function submit(e:FormEvent){
  e.preventDefault()
  const values=kind==='alias'?{alias:text}:kind==='rate'?{product_id:product,rate_per_liter:Number(amount),effective_from:date,active:true}:{label:text,address:amount,city:company.city,state:company.state,postal_code:'',active:true}
  if(await run(()=>saveRow(kind==='alias'?'company_aliases':kind==='rate'?'company_product_rates':'company_addresses',{company_id:company.id,...values}),'Company updated.')){setText('');setAmount('')}
 }
 return <details><summary>Manage aliases, product rates and addresses</summary><form className="form-grid" onSubmit={submit}><label>Record type<select value={kind} onChange={e=>{setKind(e.target.value);setText('');setAmount('')}}><option value="alias">Alias</option><option value="rate">Product rate</option><option value="address">Delivery address</option></select></label>{kind==='rate'?<><label>Product<select required value={product} onChange={e=>setProduct(e.target.value)}><option value="">Choose product</option>{store.data.products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Rate<input required type="number" min="0" step=".0001" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Effective from<input required type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></>:<><label>{kind==='alias'?'Alias':'Location label'}<input required value={text} onChange={e=>setText(e.target.value)}/></label>{kind==='address'&&<label>Address<input required value={amount} onChange={e=>setAmount(e.target.value)}/></label>}</>}<button>Add record</button></form></details>
}
function invoicePdf(data:Data,bill:Invoice){
 const rows=data.invoice_items.filter(l=>l.invoice_id===bill.id)
 return pdf(bill.invoice_number,'GST Tax Invoice',[bill.invoice_number+' · '+dateLabel(bill.invoice_date),'Seller: '+bill.seller_snapshot.legal_name+' · '+bill.seller_snapshot.gstin,bill.seller_snapshot.address,'Buyer: '+bill.buyer_snapshot.name+' · '+bill.buyer_snapshot.gstin,bill.buyer_snapshot.address,'Place of supply: '+bill.buyer_snapshot.state+' · Due: '+dateLabel(bill.due_date),'Taxable '+money(bill.taxable_amount)+' · CGST '+money(bill.cgst)+' · SGST '+money(bill.sgst)+' · IGST '+money(bill.igst),'Total '+money(bill.total)+' · '+bill.status],['Product','HSN','Liters','Rate','Taxable','GST','Total'],rows.map(l=>[l.description,l.hsn,num(l.liters),money(l.rate_per_liter),money(l.taxable_value),l.gst_rate+'%',money(l.total)]))
}
function Invoices({store}:{store:Store}){
 const d=store.data,[search,setSearch]=useState(''),[filter,setFilter]=useState(''),[create,setCreate]=useState(false),[company,setCompany]=useState(''),[date,setDate]=useState(today),[start,setStart]=useState(()=>shift(today(),-30)),[ids,setIds]=useState<string[]>([]),[detail,setDetail]=useState(''),[saving,setSaving]=useState(false)
 const {run,change}=useActions(store)
 const rows=d.invoices.slice().sort((a,b)=>b.invoice_date.localeCompare(a.invoice_date)||b.invoice_number.localeCompare(a.invoice_number))
 const valid=rows.filter(i=>i.status!=='Void')
 const eligible=d.deliveries.filter(r=>!r.deleted_at&&!r.invoice_id&&r.company_id===company&&r.date<=date&&r.date>=start).sort((a,b)=>b.date.localeCompare(a.date)),chosen=eligible.filter(r=>ids.includes(r.id))
 const settings=d.business_settings[0],customer=d.companies.find(c=>c.id===company)
 const preview=settings&&customer?invoiceMath(chosen,d.products,settings.state===customer.state):[]
 const bill=rows.find(i=>i.id===detail)
 async function issue(e:FormEvent){
  e.preventDefault();setSaving(true)
  if(await run(()=>change(copy=>{makeInvoice(copy,company,copy.deliveries.filter(r=>chosen.some(c=>c.id===r.id)),date)},'issue_invoice',{customer:company,ids:chosen.map(r=>r.id),bill_date:date}),'Invoice issued.')){setCreate(false);setIds([])}
  setSaving(false)
 }
 async function cancel(bill:Invoice){
  const reason=prompt('Enter the reason for cancelling this invoice.')
  if(!reason?.trim())return
  await run(()=>change(copy=>{const i=copy.invoices.find(i=>i.id===bill.id)!;if(i.paid_amount)throw Error('Only unpaid invoices can be cancelled.');i.status='Void';i.outstanding_amount=0;copy.deliveries.filter(r=>r.invoice_id===i.id).forEach(r=>{r.invoice_id=null})},'cancel_invoice',{invoice:bill.id,reason}),'Invoice cancelled.')
 }
 return <><Head title="GST Invoices" subtitle="Manage company billing and invoice history."><button className="primary" onClick={()=>setCreate(!create)}><Plus size={19}/>{create?'Close invoice form':'Create invoice'}</button></Head><Totals rows={[[ 'Total billed',money(sum(valid,i=>i.total))],['Outstanding',money(sum(valid,i=>i.outstanding_amount))],['Total paid',money(sum(valid,i=>i.paid_amount))]]}/>
 {create&&<form className="card form-stack section" onSubmit={issue}><h2>Create invoice</h2>{isDemo&&<p className="badge amber">Unverified demo GST settings</p>}<div className="form-grid"><label>Company<CompanySelect data={d} value={company} onChange={v=>{setCompany(v);setIds([])}}/></label><label>Deliveries from<input type="date" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>Invoice date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label></div><div className="between"><b>Unbilled deliveries</b><button type="button" onClick={()=>setIds(eligible.map(r=>r.id))}>Select all</button></div><div className="selection-list">{eligible.map(r=><label className="inline" key={r.id}><input type="checkbox" checked={ids.includes(r.id)} onChange={e=>setIds(e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id))}/>{dateLabel(r.date)} · {d.products.find(p=>p.id===r.product_id)?.name} · {num(r.liters)} L · {money(r.amount)}</label>)}{!eligible.length&&<p className="muted">No eligible deliveries in this date range.</p>}</div><p>Taxable {money(sum(chosen,r=>r.amount))}{preview.length>0&&' · Invoice total '+money(sum(preview,r=>r.total))}</p><button className="primary" disabled={!chosen.length||saving}>{saving?'Issuing…':'Issue invoice'}</button></form>}
 {bill&&<section className="card section"><div className="between"><h2>{bill.invoice_number}</h2><button onClick={()=>setDetail('')}>Close</button></div><p>{bill.buyer_snapshot.name} · Due {dateLabel(bill.due_date)}</p><p>Subtotal {money(bill.taxable_amount)} · CGST {money(bill.cgst)} · SGST {money(bill.sgst)} · IGST {money(bill.igst)}</p><p><strong>{money(bill.total)}</strong> · Outstanding {money(bill.outstanding_amount)}</p>{d.invoice_items.filter(l=>l.invoice_id===bill.id).map((l,i)=><p key={i}>{l.description} · {num(l.liters)} L · {money(l.total)}</p>)}<div className="wrap"><button onClick={()=>void run(()=>invoicePdf(d,bill),'Invoice PDF exported.')}><Download size={17}/>Export PDF</button>{store.profile?.role==='owner'&&bill.status==='Unpaid'&&<button className="danger" onClick={()=>void cancel(bill)}>Cancel invoice</button>}</div></section>}
 <div className="toolbar wrap"><div className="search-box"><Search size={18}/><input aria-label="Search invoices" placeholder="Search company or invoice no." value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="Invoice status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All statuses</option>{['Unpaid','Partial','Paid','Void','Overdue'].map(s=><option key={s}>{s}</option>)}</select></div>
 <div className="invoice-list">{rows.filter(i=>(i.invoice_number+' '+i.buyer_snapshot.name).toLowerCase().includes(search.toLowerCase())&&(!filter||(filter==='Overdue'?i.due_date<today()&&i.outstanding_amount>0:i.status===filter))).map(i=><button key={i.id} className="card invoice-row" onClick={()=>setDetail(i.id)}><div className="between"><small>{i.invoice_number}</small><span className={'badge '+(i.status==='Paid'?'teal':i.status==='Partial'?'amber':'red')}>{i.status}</span></div><b>{i.buyer_snapshot.name}</b><strong>{money(i.total)}</strong><small>GST Tax Invoice {i.outstanding_amount>0&&i.due_date<today()&&'· Overdue'}</small></button>)}</div>{!rows.length&&<Empty>No invoices issued yet.</Empty>}</>
}
function Payments({store}:{store:Store}){
 const d=store.data,[company,setCompany]=useState(''),[invoice,setInvoice]=useState(''),[amount,setAmount]=useState(''),[date,setDate]=useState(today),[mode,setMode]=useState('Bank Transfer'),[reference,setReference]=useState(''),[form,setForm]=useState(false),[credit,setCredit]=useState(''),[target,setTarget]=useState(''),[allocation,setAllocation]=useState('')
 const {run,change}=useActions(store),open=d.invoices.filter(i=>i.outstanding_amount>0),overdue=open.filter(i=>i.due_date<today())
 const remaining=(id:string)=>cash((d.payments.find(p=>p.id===id)?.amount??0)-sum(d.payment_allocations.filter(a=>a.payment_id===id),a=>a.allocated_amount))
 async function record(e:FormEvent){e.preventDefault();if(await run(()=>change(copy=>demoPayment(copy,company,invoice||null,date,Number(amount),mode,reference),'record_payment',{customer:company,invoice:invoice||null,date_paid:date,value:Number(amount),method:mode,reference}),'Payment recorded.')){setForm(false);setAmount('');setReference('')}}
 async function allocate(e:FormEvent){e.preventDefault();if(await run(()=>change(copy=>demoAllocate(copy,credit,target,Number(allocation)),'allocate_payment',{payment:credit,invoice:target,amount_to_allocate:Number(allocation)}),'Credit allocated.')){setCredit('');setTarget('');setAllocation('')}}
 return <><Head title="Payments & Dues" subtitle="Track collections, credit balances and amounts due."><button className="primary" onClick={()=>setForm(!form)}><Plus size={18}/>{form?'Close form':'Record payment'}</button></Head><Totals rows={[[ 'Payments received',money(sum(d.payments,p=>p.amount))],['Outstanding',money(sum(open,i=>i.outstanding_amount))],['Overdue',money(sum(overdue,i=>i.outstanding_amount))]]}/>
 {form&&<form className="card section form-stack" onSubmit={record}><h2>Record payment</h2><div className="form-grid"><label>Company<CompanySelect data={d} value={company} onChange={v=>{setCompany(v);setInvoice('')}}/></label><label>Invoice<select aria-label="Invoice" value={invoice} onChange={e=>setInvoice(e.target.value)}><option value="">On-account payment</option>{open.filter(i=>i.company_id===company).map(i=><option value={i.id} key={i.id}>{i.invoice_number} · {money(i.outstanding_amount)}</option>)}</select></label><label>Amount (₹)<input type="number" required min=".01" step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Payment date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label>Mode<select value={mode} onChange={e=>setMode(e.target.value)}>{['Cash','UPI','Bank Transfer','Cheque'].map(v=><option key={v}>{v}</option>)}</select></label><label>Reference<input value={reference} onChange={e=>setReference(e.target.value)}/></label></div><button className="primary">Save payment</button></form>}
 {credit&&<form className="card form-stack section" onSubmit={allocate}><h2>Allocate on-account credit</h2><p>{money(remaining(credit))} available</p><label>Invoice<select required value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose invoice</option>{open.filter(i=>i.company_id===d.payments.find(p=>p.id===credit)?.company_id).map(i=><option key={i.id} value={i.id}>{i.invoice_number} · {money(i.outstanding_amount)}</option>)}</select></label><label>Amount<input type="number" required min=".01" step=".01" value={allocation} onChange={e=>setAllocation(e.target.value)}/></label><div className="wrap"><button className="primary">Allocate</button><button type="button" onClick={()=>setCredit('')}>Cancel</button></div></form>}
 <h2>Outstanding invoices</h2><div className="records">{open.slice().sort((a,b)=>a.due_date.localeCompare(b.due_date)).map(i=><article className="card record" key={i.id}><span className="tile amber"><Receipt size={20}/></span><div><b>{i.buyer_snapshot.name}</b><small>{i.invoice_number} · Due {dateLabel(i.due_date)}</small></div><strong>{money(i.outstanding_amount)}</strong><a className="btn" href={'https://wa.me/?text='+encodeURIComponent('Payment reminder: '+i.invoice_number+' has '+money(i.outstanding_amount)+' outstanding, due '+dateLabel(i.due_date)+'.')} target="_blank" rel="noreferrer">Remind</a></article>)}</div>{!open.length&&<Empty>No outstanding invoices.</Empty>}
 <h2 className="section-title">Payment history</h2><div className="records">{d.payments.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(p=><article className="card record" key={p.id}><span className="tile teal"><Wallet size={20}/></span><div><b>{companyName(d,p.company_id)}</b><small>{dateLabel(p.date)} · {p.mode}{p.reference_no?' · '+p.reference_no:''}</small></div><strong>{money(p.amount)}</strong>{remaining(p.id)>0&&<button onClick={()=>{setCredit(p.id);setTarget('');setAllocation('')}}>Allocate</button>}</article>)}</div>{!d.payments.length&&<Empty>No payments recorded.</Empty>}</>
}


function Reports({store}:{store:Store}){
 const d=store.data,[kind,setKind]=useState('Daily Delivery Report'),[company,setCompany]=useState(''),[product,setProduct]=useState(''),[driver,setDriver]=useState(''),[from,setFrom]=useState(()=>today().slice(0,7)+'-01'),[to,setTo]=useState(today)
 const {run}=useActions(store)
 const deliveries=d.deliveries.filter(r=>!r.deleted_at&&r.date>=from&&r.date<=to&&(!company||r.company_id===company)&&(!product||r.product_id===product)&&(!driver||r.driver_id===driver))
 const grouped=(key:(r:typeof deliveries[number])=>string)=>[...new Set(deliveries.map(key))].map(group=>{const rows=deliveries.filter(r=>key(r)===group);return {Group:group,Deliveries:rows.length,Liters:sum(rows,r=>r.liters)}})
 const report:Record<string,string|number>[]=
  kind==='Company-wise Monthly Summary'?grouped(r=>r.date.slice(0,7)+' · '+companyName(d,r.company_id)):
  kind==='Driver Performance'?grouped(r=>d.drivers.find(x=>x.id===r.driver_id)?.name??'Driver'):
  kind==='Product Summary'?grouped(r=>d.products.find(p=>p.id===r.product_id)?.name??'Product'):
  deliveries.map(r=>({Date:dateLabel(r.date),Company:companyName(d,r.company_id),Product:d.products.find(p=>p.id===r.product_id)?.name??'',Vehicle:r.vehicle_number,Liters:r.liters}))
 const headers=Object.keys(report[0]??{})
 return <><Head title="Reports & Analytics" subtitle="Filter and export delivery records."/><section className="card form-stack"><div className="form-grid"><label>Report<select value={kind} onChange={e=>setKind(e.target.value)}>{['Daily Delivery Report','Company-wise Monthly Summary','Driver Performance','Product Summary'].map(k=><option key={k}>{k}</option>)}</select></label><label>Company<CompanySelect data={d} value={company} onChange={setCompany} optional/></label><label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label>Product<select value={product} onChange={e=>setProduct(e.target.value)}><option value="">All products</option>{d.products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Driver<select value={driver} onChange={e=>setDriver(e.target.value)}><option value="">All drivers</option>{d.drivers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div><div className="wrap"><button disabled={!report.length} onClick={()=>void run(()=>spreadsheet(kind,{Report:report}),'Excel exported.')}><FileSpreadsheet size={17}/>Export Excel</button><button disabled={!report.length} onClick={()=>void run(()=>pdf(kind,kind,[dateLabel(from)+' to '+dateLabel(to)],headers,report.map(r=>Object.values(r))),'PDF exported.')}><Download size={17}/>Export PDF</button></div></section><h2 className="section-title">{kind} · {report.length} rows</h2>{report.length?<div className="report-list">{report.slice(0,100).map((row,i)=><article className="card report-row" key={i}>{Object.entries(row).map(([key,value])=><div key={key}><small>{key}</small><b>{typeof value==='number'?num(value):value}</b></div>)}</article>)}</div>:<Empty>No records match the selected filters.</Empty>}</>
}
type ImportEntry={label:string;liters:number;date:string;company:string;reason:string}
const normalized=(value:string)=>value.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu,' ')
function ImportData({store}:{store:Store}){
 const d=store.data,[text,setText]=useState(''),[date,setDate]=useState(today),[product,setProduct]=useState(''),[driver,setDriver]=useState(''),[vehicle,setVehicle]=useState(''),[entries,setEntries]=useState<ImportEntry[]>([]),[file,setFile]=useState(''),[source,setSource]=useState('WhatsApp'),[busy,setBusy]=useState(false)
 const {run,change}=useActions(store)
 const companies=d.companies.filter(c=>c.active&&!c.deleted_at)
 const aliases=companies.flatMap(c=>[c.name,c.short_name,...d.company_aliases.filter(a=>a.company_id===c.id).map(a=>a.alias)].filter(Boolean).map(a=>({name:normalized(a),id:c.id})))
 const fuse=new Fuse(aliases,{keys:['name'],threshold:.35})
 function match(label:string,liters:number,day:string):ImportEntry{
  const exact=[...new Set(aliases.filter(a=>a.name===normalized(label)).map(a=>a.id))]
  const fuzzy=fuse.search(normalized(label),{limit:1})[0]?.item
  return {label,liters,date:/^\d{4}-\d{2}-\d{2}$/.test(day)?day:date,company:exact.length===1?exact[0]:'',reason:!liters?'Missing or invalid quantity':exact.length>1?'Ambiguous alias':exact.length===1?'Exact match':fuzzy?'Suggested: '+companyName(d,fuzzy.id):'No company match'}
 }
 function parse(content:string){
  return content.split(/\r?\n/).filter(l=>l.trim()).map(line=>{
   const clean=line.replace(/^\[?\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}[^\n]*?\s[-–]\s[^:]+:\s*/,'')
   const found=clean.match(/^(.+?)\s+([\d,]+)\s*(?:l|liters|litres)?\s*$/i)
   return found?match(found[1],Number(found[2].replaceAll(',','')),date):match(clean,0,date)
  })
 }
 async function load(file:File){
  setFile(file.name)
  if(file.name.toLowerCase().endsWith('.txt')){setSource('WhatsApp');const content=await file.text();setText(content);setEntries(parse(content));return}
  setSource(file.name.toLowerCase().endsWith('.csv')?'CSV':'XLSX')
  const xlsx=await import('xlsx'),book=xlsx.read(await file.arrayBuffer(),{type:'array',cellDates:true})
  const rows=xlsx.utils.sheet_to_json<Record<string,unknown>>(book.Sheets[book.SheetNames[0]])
  setEntries(rows.map(raw=>{
   const r=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k.toLowerCase().trim(),v]))
   const day=r.date instanceof Date?r.date.toISOString().slice(0,10):String(r.date??date).replace(/^(\d{2})-(\d{2})-(\d{4})$/,'$3-$2-$1')
   return match(String(r.company??r.customer??''),Number(String(r.liters??r.quantity??'').replaceAll(',','')),day)
  }))
 }
 const duplicate=(e:ImportEntry)=>d.deliveries.some(r=>!r.deleted_at&&r.date===e.date&&r.company_id===e.company&&r.product_id===product&&r.liters===e.liters)
 const accepted=entries.filter(e=>e.company&&Number.isInteger(e.liters)&&e.liters>0&&!duplicate(e))
 async function confirmImport(e:FormEvent){
  e.preventDefault();setBusy(true)
  const unique=[...new Map(accepted.map(row=>[row.date+'/'+row.company+'/'+row.liters,row])).values()]
  const records:DeliveryInput[]=unique.map(row=>({client_submission_id:crypto.randomUUID(),date:row.date,company_id:row.company,product_id:product,driver_id:driver||null,vehicle_number:vehicle.trim(),liters:row.liters,rate_per_liter:getRate(d,row.company,product,row.date),notes:''}))
  if(await run(()=>change(copy=>{const id=crypto.randomUUID();copy.import_batches.unshift({id,file_name:file||'Pasted messages',source_type:source,imported_rows:records.length,rejected_rows:entries.length-records.length,created_at:new Date().toISOString()});copy.deliveries.unshift(...records.map(r=>({...r,id:crypto.randomUUID(),amount:cash(r.liters*r.rate_per_liter),invoice_id:null,entered_by_name:store.profile?.full_name,import_batch_id:id})))},'confirm_import',{source,filename:file||'Pasted messages',records,rejected:entries.length-records.length}),'Imported '+records.length+' deliveries.')){setEntries([]);setText('');setFile('')}
  setBusy(false)
 }
 async function reverse(id:string){
  if(!confirm('Reverse this batch and move its deliveries to Trash?'))return
  await run(()=>change(copy=>{if(copy.deliveries.some(r=>r.import_batch_id===id&&r.invoice_id))throw Error('Batch contains billed deliveries.');const at=new Date().toISOString();copy.import_batches.find(b=>b.id===id)!.reversed_at=at;copy.deliveries.filter(r=>r.import_batch_id===id&&!r.deleted_at).forEach(r=>{r.deleted_at=at})},'reverse_import',{batch:id}),'Batch reversed.')
 }
 return <><Head title="Import Data" subtitle="Review Excel, CSV or WhatsApp delivery records before saving."/><form className="card form-stack" onSubmit={confirmImport}><div className="form-grid"><label>Delivery date fallback<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><label>Product<select required value={product} onChange={e=>setProduct(e.target.value)}><option value="">Choose product</option>{d.products.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Driver (optional)<select value={driver} onChange={e=>setDriver(e.target.value)}><option value="">Choose driver</option>{d.drivers.filter(r=>r.active&&!r.deleted_at).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>Vehicle registration (optional)<VehicleInput vehicles={d.vehicles} value={vehicle} onChange={setVehicle}/></label></div><label>Upload CSV, Excel or WhatsApp text<input type="file" accept=".csv,.xlsx,.txt" onChange={e=>{const f=e.target.files?.[0];if(f)void run(()=>load(f))}}/></label><label>Paste WhatsApp messages<textarea placeholder="APL 7500" value={text} onChange={e=>setText(e.target.value)}/></label><div className="wrap"><button type="button" onClick={()=>{setSource('WhatsApp');setFile('');setEntries(parse(text))}}>Review pasted records</button><button type="button" onClick={()=>void run(()=>spreadsheet('delivery-import-template',{Deliveries:[{Date:today(),Company:'APL',Liters:7500}]}))}>Download template</button></div>
 {entries.length>0&&<><h2>Review {entries.length} entries</h2>{entries.map((r,i)=><div className="import-row" key={i}><div><b>{r.label||'Missing company'}</b><small>{dateLabel(r.date)} · {num(r.liters||0)} L · {duplicate(r)?'Already recorded':r.reason}</small></div><select aria-label={'Company for row '+(i+1)} value={r.company} onChange={e=>setEntries(entries.map((row,j)=>j===i?{...row,company:e.target.value,reason:e.target.value?'Manually selected':row.reason}:row))}><option value="">Skip this row</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>)}<button className="primary" disabled={!accepted.length||busy}>Confirm import</button></>}</form><h2 className="section-title">Import history</h2>{d.import_batches.map(b=><article className="card record" key={b.id}><span className="tile blue"><FileSpreadsheet size={19}/></span><div><b>{b.file_name}</b><small>{b.source_type} · {b.imported_rows} imported · {b.rejected_rows} rejected</small></div>{b.reversed_at?<span className="badge amber">Reversed</span>:store.profile?.role==='owner'&&<button onClick={()=>void reverse(b.id)}>Reverse</button>}</article>)}{!d.import_batches.length&&<Empty>No previous imports.</Empty>}</>
}

function Admin({store,page,title}:{store:Store;page:string;title:string}){
 const d=store.data,{run,saveRow,change}=useActions(store)
 const [query,setQuery]=useState(''),[password,setPassword]=useState(''),[currentPassword,setCurrentPassword]=useState(''),[email,setEmail]=useState(''),[name,setName]=useState('')
 async function userAction(action:string,id?:string){
  if(isDemo){
   if(action==='create')throw Error('The demo provides four predefined sample accounts.')
   store.mutate(copy=>{const user=copy.profiles.find(p=>p.id===id);if(user&&user.role!=='owner')user.active=!user.active})
  }else{
   await api('/users',{action,id,username:email,name,password})
   await store.refresh()
  }
 }
 if(page==='profile')return <><Head title={title} subtitle="Manage your account."/><div className="card section"><h2>{store.profile?.full_name}</h2><p>{store.profile?.username||store.profile?.email} · {store.profile?.role==='owner'?'Owner':'Staff admin'}</p>{!isDemo&&<form className="form-stack" onSubmit={e=>{e.preventDefault();void run(async()=>{await api('/password',{password,currentPassword});setPassword('');setCurrentPassword('')},'Password updated.')}}><label>Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/></label><label>New password<input required minLength={10} type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="primary">Change password</button></form>}<button onClick={()=>void run(store.logout)}>Sign out</button></div></>
 if(page==='backup')return <><Head title={title} subtitle="Download a workbook of business records."/><section className="card form-stack"><p>The Excel export contains business records. Server backups are managed separately.</p><button className="primary" onClick={()=>void run(()=>spreadsheet('aquatrack-backup-'+today(),d),'Backup workbook exported.')}><Download size={18}/>Download Excel export</button></section></>
 if(page==='audit')return <><Head title={title} subtitle="Review changes to business records."/><input placeholder="Filter by action or table" aria-label="Filter audit history" value={query} onChange={e=>setQuery(e.target.value)}/><div className="records">{d.audit_log.slice().sort((a,b)=>b.timestamp.localeCompare(a.timestamp)).filter(r=>(r.action+' '+r.table_name).toLowerCase().includes(query.toLowerCase())).slice(0,150).map(r=><details className="card section" key={r.id}><summary>{r.action} · {r.table_name} · {new Date(r.timestamp).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})}</summary><pre>{JSON.stringify({Before:r.old_value,After:r.new_value},null,2)}</pre></details>)}</div>{!d.audit_log.length&&<Empty>No changes recorded yet.</Empty>}</>
 if(page==='trash'){
  const rows=[...d.deliveries.filter(r=>r.deleted_at).map(r=>({id:r.id,table:'deliveries' as const,name:companyName(d,r.company_id)+' · '+num(r.liters)+' L',date:r.deleted_at})),...d.companies.filter(r=>r.deleted_at).map(r=>({id:r.id,table:'companies' as const,name:r.name,date:r.deleted_at})),...d.drivers.filter(r=>r.deleted_at).map(r=>({id:r.id,table:'drivers' as const,name:r.name,date:r.deleted_at}))]
  return <><Head title={title} subtitle="Restore eligible records."/>{rows.map(r=><article className="card record" key={r.id}><span className="tile amber"><Truck size={18}/></span><div><b>{r.name}</b><small>{r.table} · {dateLabel(r.date!.slice(0,10))}</small></div><button onClick={()=>{if(!confirm('Restore this record?'))return;void run(()=>r.table==='deliveries'?change(copy=>{const row=copy.deliveries.find(d=>d.id===r.id)!;if(row.invoice_id)throw Error('Delivery is invoiced.');row.deleted_at=null},'set_delivery_deleted',{delivery:r.id,remove:false}):saveRow(r.table,{deleted_at:null,active:true},r.id),'Record restored.')}}>Restore</button></article>)}{!rows.length&&<Empty>Trash is empty.</Empty>}</>
 }
 if(page==='users')return <><Head title={title} subtitle="Manage access to the workspace."/>{!isDemo&&<form className="card form-stack" onSubmit={e=>{e.preventDefault();void run(async()=>{await userAction('create');setEmail('');setName('');setPassword('')},'Staff account created.')}}><div className="form-grid"><label>Full name<input required value={name} onChange={e=>setName(e.target.value)}/></label><label>Username<input type="text" autoComplete="off" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Initial password<input type="password" required minLength={10} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label></div><button className="primary">Create staff account</button></form>}<div className="records">{d.profiles.map(p=><article className="card record" key={p.id}><span className="tile blue"><Check size={18}/></span><div><b>{p.full_name}</b><small>{p.username||p.email} · {p.role} · {p.active?'Active':'Inactive'}</small></div>{p.role!=='owner'&&<button onClick={()=>void run(()=>userAction('toggle',p.id),'Account status updated.')}>{p.active?'Deactivate':'Activate'}</button>}</article>)}</div></>
 return <><Head title={title} subtitle="Manage business details, invoice preferences and product tax settings."/>{d.business_settings[0]&&<form key={JSON.stringify(d.business_settings[0])} className="card form-stack" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(()=>saveRow('business_settings',{...Object.fromEntries(form),tax_verified:form.get('tax_verified')==='on'}),'Settings saved.')}}><div className="form-grid">{(['legal_name','gstin','address','invoice_prefix'] as const).map((key,i)=><label key={key}>{['Legal name','GSTIN','Address','Invoice prefix'][i]}<input name={key} defaultValue={d.business_settings[0][key]} required={key==='legal_name'||key==='invoice_prefix'}/></label>)}<label>State<select name="state" defaultValue={d.business_settings[0].state}>{states.map(s=><option key={s}>{s}</option>)}</select></label></div><p className="badge amber">Confirm product classification and GST rates with your accountant before production invoicing.</p><label className="inline"><input name="tax_verified" type="checkbox" defaultChecked={d.business_settings[0].tax_verified}/>Business tax settings verified</label><button className="primary">Save settings</button></form>}<h2 className="section-title">Water products</h2>{d.products.map(p=><form className="card form-grid section" key={p.id+JSON.stringify(p)} onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void run(()=>saveRow('products',{hsn:form.get('hsn'),gst_rate:Number(form.get('gst_rate')),active:form.has('active')},p.id),'Product updated.')}}><h3>{p.name}</h3><label>HSN<input name="hsn" defaultValue={p.hsn}/></label><label>GST (%)<input name="gst_rate" type="number" min="0" max="100" step=".01" defaultValue={p.gst_rate}/></label><label className="inline"><input name="active" type="checkbox" defaultChecked={p.active}/>Active</label><button>Save product</button></form>)}{isDemo&&<section className="card section"><h2>Demo data</h2><p>Replace this browser’s fictional sample records.</p><button className="danger" onClick={()=>{if(confirm('Reset this browser’s demo data?'))void run(store.reset,'Demo data reset.')}}>Reset Demo Data</button></section>}</>
}
function AdminPanel(){
 const links=[
  {title:'Companies',description:'Add or update customers and delivery locations.',to:'/companies',icon:Building2},
  {title:'Drivers',description:'Manage your delivery team.',to:'/drivers',icon:Truck},
  {title:'Vehicles',description:'Add or update vehicle registrations.',to:'/vehicles',icon:Truck},
  {title:'Staff accounts',description:'Manage who can access the workspace.',to:'/users',icon:Users},
 ]
 return <><Head title="Admin panel" subtitle="Manage your AquaTrack workspace."/><div className="form-grid">{links.map(link=><Link className="card admin-link" to={link.to} key={link.to}><span className="tile blue"><link.icon size={20} aria-hidden="true"/></span><div><h2>{link.title}</h2><p>{link.description}</p></div></Link>)}</div>{isDemo&&<p className="muted section">Demo changes are stored in this browser.</p>}</>
}

export default function Operations({store,page,title}:{store:Store;page:string;title:string}){
 if(page==='admin')return store.profile?.role==='owner'?<AdminPanel/>:null
 if(page==='vehicles')return <Vehicles store={store}/>
 if(page==='companies'||page==='drivers')return <Directory store={store} drivers={page==='drivers'}/>
 if(page==='invoices')return <Invoices store={store}/>
 if(page==='payments')return <Payments store={store}/>
 if(page==='reports')return <Reports store={store}/>
 if(page==='import')return <ImportData store={store}/>
 return <Admin store={store} page={page} title={title}/>
}

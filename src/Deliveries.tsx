
import {useEffect,useState,type FormEvent} from 'react'
import {Link,useNavigate,useSearchParams} from 'react-router-dom'
import {ArrowLeft,Building2,CalendarDays,Check,ClipboardCheck,Droplet,FileDown,MessageCircle,Plus,Truck} from 'lucide-react'
import {z} from 'zod'
import {isDemo,rpc} from './backend'
import {dateLabel,deliveryStatus,getRate,num,presets,shift,sum,today,type DeliveryInput} from './domain'
import {pdf,spreadsheet} from './exports'
import {OrderCalendar} from './OrderCalendar'
import {OrderBadge,VehicleInput,visibleOrders} from './Orders'
import type {Store} from './store'
const valid=z.object({company_id:z.string().min(1,'Choose a company.'),product_id:z.string().min(1,'Choose a water type.'),date:z.string().date(),liters:z.number().int().positive('Enter a quantity greater than zero.')})
export function DeliveryForm({store}:{store:Store}){
 const [params]=useSearchParams(), navigate=useNavigate(), d=store.data
 const existing=d.deliveries.find(r=>r.id===params.get('edit'))
 const [date,setDate]=useState(today),[company,setCompany]=useState(''),[search,setSearch]=useState(''),[selected,setSelected]=useState<string[]|null>(null),[quantities,setQuantities]=useState<Record<string,string>>({}),[driverId,setDriverId]=useState(''),[vehicle,setVehicle]=useState(''),[notes,setNotes]=useState(''),[saving,setSaving]=useState(false)
 const companies=d.companies.filter(c=>c.active&&!c.deleted_at), products=d.products.filter(p=>p.active||p.id===existing?.product_id).sort((a,b)=>Number(b.name.trim().toLowerCase()==='dm water')-Number(a.name.trim().toLowerCase()==='dm water')||a.name.localeCompare(b.name))
 const selection=selected??(products[0]?[products[0].id]:[])
 const chosen=products.filter(p=>selection.includes(p.id))
 const setQuantity=(id:string,value:string)=>setQuantities(current=>({...current,[id]:value}))
 useEffect(()=>{
  if(existing){setDate(existing.date);setCompany(existing.company_id);setSelected([existing.product_id]);setQuantities({[existing.product_id]:String(existing.liters)});setDriverId(existing.driver_id??'');setVehicle(existing.vehicle_number);setNotes(existing.notes)}
 },[existing?.id])
 function choose(id:string){
  setSelected(existing?[id]:selection.includes(id)?selection.filter(value=>value!==id):[...selection,id])
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(saving||params.has('edit')&&!existing)return
  if(!chosen.length){store.setNotice('Choose at least one water type.');return}
  const payloads:DeliveryInput[]=[]
  const duplicateProducts:string[]=[]
  for(const product of chosen){
   const result=valid.safeParse({company_id:company,product_id:product.id,date,liters:Number(quantities[product.id])})
   if(!result.success){store.setNotice(product.name+': '+result.error.issues[0].message);return}
   const value=result.data
   if(d.deliveries.some(r=>!r.deleted_at&&r.id!==existing?.id&&r.date===date&&r.company_id===company&&r.product_id===product.id&&r.liters===value.liters))duplicateProducts.push(product.name)
   const samePricing=existing?.company_id===company&&existing.product_id===product.id&&existing.date===date
   payloads.push({...value,rate_per_liter:samePricing?existing.rate_per_liter:getRate(d,company,product.id,date),delivery_address_id:existing?.company_id===company?existing.delivery_address_id:undefined,driver_id:existing?driverId||null:null,vehicle_number:existing?vehicle.trim():'',status:existing?undefined:'pending',id:existing?.id,notes,client_submission_id:existing?.client_submission_id??crypto.randomUUID()})
  }
  if(duplicateProducts.length&&!confirm('Similar deliveries exist for '+duplicateProducts.join(', ')+'. Save anyway?'))return
  const keep=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='another'
  setSaving(true)
  try{
   store.setNotice(existing?await store.save(payloads[0]):await store.saveNewDeliveries(payloads))
   if(keep){setSelected(null);setQuantities({});setNotes('')}
   else navigate(existing?'/orders/'+existing.id:'/log?date='+date)
  }catch(e){store.setNotice((e as Error).message)}finally{setSaving(false)}
 }
 if(params.has('edit')&&!existing)return <p className="card empty">Delivery unavailable.</p>
 return <><div className="page-head"><div><Link className="back" to="/log"><ArrowLeft size={16}/> Daily log</Link><h1>{existing?'Edit Delivery':'New Delivery'}</h1><p>Record water supplied to a company.</p></div><span className={'badge '+(store.online?'teal':'amber')}>{store.online?'Online':'Offline'}</span></div><form className="delivery-layout" onSubmit={submit}><section className="card form-stack">
  <label><span><CalendarDays size={17}/> Delivery date</span><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
  <label><span><Building2 size={17}/> Select company</span><input placeholder="Search by name or alias" aria-label="Find company by name or alias" value={search} onChange={e=>setSearch(e.target.value)}/><select required value={company} onChange={e=>setCompany(e.target.value)}><option value="">Choose a company</option>{companies.filter(c=>c.id===company||[c.name,c.short_name,...d.company_aliases.filter(a=>a.company_id===c.id).map(a=>a.alias)].some(n=>n.toLowerCase().includes(search.trim().toLowerCase()))).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
  <fieldset><legend><Droplet size={17}/> {existing?'Water type':'Water types'}</legend>{!existing&&<p className="muted">Select one or more water types.</p>}<div className="product-options">{products.map(p=><button type="button" key={p.id} className={selection.includes(p.id)?'chosen':''} aria-pressed={selection.includes(p.id)} onClick={()=>choose(p.id)}><Droplet size={19}/><b>{p.name}</b>{selection.includes(p.id)?<Check size={18}/>:<i/>}</button>)}</div></fieldset>
  {chosen.map(p=><div className="form-stack" key={p.id}>
   <label><span><ClipboardCheck size={17}/> {chosen.length>1?p.name+' quantity in liters':'Quantity in liters'}</span><div className="unit"><input type="number" inputMode="numeric" min="1" step="1" placeholder="0" required value={quantities[p.id]??''} onChange={e=>setQuantity(p.id,e.target.value)}/><b>L</b></div></label>
   <div className="presets">{presets.map(n=><button type="button" key={n} className={Number(quantities[p.id])===n?'selected':''} onClick={()=>setQuantity(p.id,String(n))}>{num(n)}</button>)}</div>
  </div>)}
  {existing&&<><label>Driver (optional)<select aria-label="Driver" value={driverId} onChange={e=>setDriverId(e.target.value)}><option value="">Choose driver</option>{d.drivers.filter(driver=>(driver.active&&!driver.deleted_at)||driver.id===existing?.driver_id).map(driver=><option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label>
  <VehicleInput vehicles={d.vehicles} value={vehicle} onChange={setVehicle}/></>}
 </section><section className="card form-stack delivery-summary">
  <details><summary>Add notes</summary><textarea aria-label="Delivery notes" value={notes} onChange={e=>setNotes(e.target.value)}/></details>
  <button className="primary full" disabled={saving||!chosen.length||Boolean(existing?.invoice_id)}><Check size={20}/>{saving?'Saving…':'Save delivery'}</button>
  {!existing&&<button className="outline full" value="another" disabled={saving}><Plus size={19}/>Save &amp; add another</button>}
 </section></form></>
}
export function DailyLog({store}:{store:Store}){
 const [params,setParams]=useSearchParams(),date=params.get('date')??today()
 const [filter,setFilter]=useState(''),[undo,setUndo]=useState('')
 const d=store.data
 const list=visibleOrders(store)
 const calendarOpen=params.get('view')==='calendar'
 function selectDate(day:string){setParams(current=>{const next=new URLSearchParams(current);next.set('date',day);return next})}
 function toggleCalendar(){setParams(current=>{const next=new URLSearchParams(current);if(calendarOpen)next.delete('view');else next.set('view','calendar');return next})}
 const name=(id:string)=>d.companies.find(c=>c.id===id)?.name??'Company'
 const product=(id:string)=>d.products.find(p=>p.id===id)?.name??'Water'
 const matching=list.filter(r=>!filter||r.company_id===filter)
 const rows=matching.filter(r=>r.date===date)
 const delivered=rows.filter(r=>deliveryStatus(r)==='delivered').length
 const liters=sum(rows,r=>r.liters)
 const summary='Inchara AquaTrack · '+dateLabel(date)+'\n'+rows.map(r=>name(r.company_id)+' · '+product(r.product_id)+' · '+num(r.liters)+' L').join('\n')+'\nTotal: '+num(liters)+' L'
 const report=rows.map(r=>({Date:dateLabel(r.date),Company:name(r.company_id),Product:product(r.product_id),Driver:d.drivers.find(driver=>driver.id===r.driver_id)?.name??'',Vehicle:r.vehicle_number,EnteredBy:r.entered_by_name??'',Liters:r.liters,Status:deliveryStatus(r)}))
 async function action(fn:()=>Promise<unknown>,message:string){try{await fn();store.setNotice(message)}catch(e){store.setNotice((e as Error).message)}}
 async function remove(id:string,deleted:boolean){
  if(deleted&&!confirm('Move this delivery to Trash?'))return
  await action(async()=>{
   if(isDemo)store.mutate(copy=>{const row=copy.deliveries.find(r=>r.id===id);if(row&&!row.invoice_id)row.deleted_at=deleted?new Date().toISOString():null})
   else{await rpc('set_delivery_deleted',{delivery:id,remove:deleted});await store.refresh()}
   setUndo(deleted?id:'');if(deleted)window.setTimeout(()=>setUndo(current=>current===id?'':current),30000)
  },deleted?'Delivery removed.':'Delivery restored.')
 }
 return <><div className="page-head"><div><h1>Daily Delivery Log</h1><p>Review and share water deliveries by date.</p></div><Link className="btn primary desktop-actions" to="/add"><Plus size={18}/>Add delivery</Link></div><div className="toolbar wrap"><label>Date<input value={date} type="date" onChange={e=>e.target.value&&selectDate(e.target.value)}/></label><label>Company<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All companies</option>{d.companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className="outline calendar-toggle" type="button" aria-expanded={calendarOpen} onClick={toggleCalendar}><CalendarDays size={17}/> {calendarOpen?'Hide calendar':'Order calendar'}</button></div>{calendarOpen&&<OrderCalendar key={date.slice(0,7)} date={date} orders={matching} onSelect={selectDate}/>}<div className="days">{[-2,-1,0,1,2].map(i=>{const day=shift(date,i);return <button className={day===date?'selected':''} key={day} onClick={()=>selectDate(day)}><small>{new Date(day+'T12:00:00').toLocaleDateString('en-IN',{weekday:'short'})}</small><b>{day.slice(8)}</b></button>})}</div><section className="delivery-total"><div><span>Delivery total</span><strong>{num(liters)} L</strong><small>{rows.length} orders · {rows.length-delivered} pending · {delivered} delivered</small></div><Truck size={40}/></section>
 <div className="records">{rows.map(r=><article key={r.id} className="card record"><span className="tile teal"><Check size={21}/></span><div><Link to={'/orders/'+r.id}>{name(r.company_id)}</Link><small>{product(r.product_id)} · {r.vehicle_number||'Vehicle unassigned'}</small><small>Entered by {r.entered_by_name||(r.pending?store.profile?.full_name:'Not recorded')}</small>{r.last_edited_by_name&&<small>Last edited by {r.last_edited_by_name}</small>}</div><strong>{num(r.liters)} L</strong><OrderBadge status={deliveryStatus(r)}/>{r.pending?<span className="badge amber">Queued</span>:r.invoice_id?null:<details className="row-menu"><summary aria-label="Delivery actions">⋮</summary><Link to={'/add?edit='+r.id}>Edit delivery</Link><button onClick={()=>void remove(r.id,true)}>Remove delivery</button></details>}</article>)}{!rows.length&&<p className="card empty">No deliveries for {dateLabel(date)}.</p>}</div>
 {undo&&<button className="outline" onClick={()=>void remove(undo,false)}>Undo removal</button>}
 <div className="log-actions wrap"><button className="outline" onClick={()=>void action(()=>navigator.clipboard.writeText(summary),'WhatsApp summary copied.')}><MessageCircle size={19}/>Copy WhatsApp summary</button><button onClick={()=>void action(()=>pdf('deliveries-'+date,'Daily Delivery Log',[dateLabel(date),'Total '+num(liters)+' L'],['Date','Company','Product','Driver','Vehicle','Entered by','Liters','Status'],report.map(row=>Object.values(row))),'PDF exported.')}><FileDown size={17}/>Export PDF</button><button onClick={()=>void action(()=>spreadsheet('deliveries-'+date,{Deliveries:report}),'Excel exported.')}><FileDown size={17}/>Export Excel</button><a className="btn" href={'https://wa.me/?text='+encodeURIComponent(summary)} target="_blank" rel="noreferrer">Share</a></div></>
}

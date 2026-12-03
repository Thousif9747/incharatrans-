
import {useEffect,useId,useRef,useState,type FormEvent,type ReactNode} from 'react'
import {Link,useParams} from 'react-router-dom'
import {ArrowLeft,Building2,CalendarDays,CheckCircle2,Clock3,Pencil,X} from 'lucide-react'
import {dateLabel,deliveryStatus,num,type Delivery,type DeliveryStatus,type Vehicle} from './domain'
import type {Store} from './store'

export function VehicleInput({vehicles,value,onChange,label='Vehicle registration (optional)'}:{vehicles:Vehicle[];value:string;onChange:(value:string)=>void;label?:string}){
 const active=vehicles.filter(vehicle=>vehicle.active).sort((a,b)=>a.name.localeCompare(b.name))
 const selected=active.some(vehicle=>vehicle.name===value)?value:''
 return <div className="form-stack">
  {active.length>0&&<label>Saved vehicles<select value={selected} onChange={event=>onChange(event.target.value)}>
   <option value="">Choose a saved vehicle</option>
   {active.map(vehicle=><option key={vehicle.id} value={vehicle.name}>{vehicle.name}</option>)}
  </select></label>}
  <label>{label}<input value={value} onChange={event=>onChange(event.target.value)}/></label>
 </div>
}

export function OrderBadge({status}:{status:DeliveryStatus}){
 const delivered=status==='delivered'
 const Icon=delivered?CheckCircle2:Clock3
 return <span className={'badge '+(delivered?'teal':'amber')}><Icon size={13} aria-hidden="true"/>{delivered?'Delivered':'Pending'}</span>
}

export function visibleOrders(store:Store):Delivery[]{
 const saved=store.data.deliveries.filter(row=>!row.deleted_at)
 const queued=store.queued.filter(row=>!saved.some(order=>order.client_submission_id===row.client_submission_id))
 return [...saved,...queued.map(row=>({...row,id:row.client_submission_id,amount:row.liters*row.rate_per_liter,invoice_id:null,pending:true,entered_by_name:store.profile?.full_name}))]
}



export function RecentOrders({store}:{store:Store}){
 const [activeOrder,setActiveOrder]=useState<string|null>(null)
 const rows=visibleOrders(store).sort((a,b)=>b.date.localeCompare(a.date)||(b.created_at??'').localeCompare(a.created_at??'')).slice(0,5)
 const {companies,products}=store.data
 return <section className="recent"><div className="between"><h2>Recent Orders</h2><Link to="/log?view=calendar"><CalendarDays size={16} aria-hidden="true"/> Calendar</Link></div>
  <div className="order-list">{rows.map(row=><button type="button" className="card order-link" key={row.id} aria-haspopup="dialog" onClick={()=>setActiveOrder(row.id)}>
   <span className="tile blue"><Building2 size={18} aria-hidden="true"/></span>
   <div className="order-name"><b>{companies.find(c=>c.id===row.company_id)?.name??'Company'}</b><small>{products.find(p=>p.id===row.product_id)?.name??'Water'} · {dateLabel(row.date)}</small><small>Vehicle {row.vehicle_number||'unassigned'}</small><small>Entered by {row.entered_by_name||'Not recorded'}</small></div>
   <div className="order-tail"><strong>{num(row.liters)} L</strong><OrderBadge status={deliveryStatus(row)}/></div>
  </button>)}</div>{!rows.length&&<p className="card empty">No orders recorded yet.</p>}
  {activeOrder&&<OrderDialog store={store} id={activeOrder} onClose={()=>setActiveOrder(null)}/>}
 </section>
}

function OrderDialog({store,id,onClose}:{store:Store;id:string;onClose:()=>void}){
 return <OrderSheet title="Order details" onClose={onClose}><OrderContent store={store} id={id} popup/></OrderSheet>
}

export function TodayOrdersDialog({store,title,rows,onClose}:{store:Store;title:string;rows:Delivery[];onClose:()=>void}){
 const [id,setId]=useState<string>()
 const {companies,drivers,products}=store.data
 return <OrderSheet title={id?'Order details':title} onClose={onClose}>
  {id?<><button className="link" onClick={()=>setId(undefined)}><ArrowLeft size={16}/>Back to {title.toLowerCase()}</button><OrderContent key={id} store={store} id={id} popup/></>:
   rows.length?<div className="order-list">{rows.map(row=><button type="button" className="card order-link" key={row.id} onClick={()=>setId(row.id)}>
    <span className="tile blue"><Building2 size={18} aria-hidden="true"/></span>
    <div className="order-name"><b>{companies.find(company=>company.id===row.company_id)?.name??'Company'}</b><small>{products.find(product=>product.id===row.product_id)?.name??'Water'}</small><small>{drivers.find(driver=>driver.id===row.driver_id)?.name??'Driver unassigned'} · {row.vehicle_number||'Vehicle unassigned'}</small><small>Entered by {row.entered_by_name||'Not recorded'}</small></div>
    <div className="order-tail"><strong>{num(row.liters)} L</strong><OrderBadge status={deliveryStatus(row)}/></div>
   </button>)}</div>:<p className="card empty section">No {title.toLowerCase()}.</p>}
 </OrderSheet>
}

function OrderSheet({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null)
 const titleId=useId()
 useEffect(()=>{
  const dialog=ref.current
  if(dialog&&!dialog.open)dialog.showModal()
 },[])
 return <dialog ref={ref} className="order-dialog" aria-labelledby={titleId} onClose={onClose} onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close()}}>
  <div className="order-sheet">
   <div className="between order-sheet-heading"><h2 id={titleId}>{title}</h2><button type="button" className="icon-btn" aria-label={'Close '+title.toLowerCase()} onClick={()=>ref.current?.close()}><X size={21}/></button></div>
   <div className="order-sheet-content">{children}</div>
  </div>
 </dialog>
}

export function OrderDetails({store}:{store:Store}){
 const {id}=useParams()
 return <OrderContent key={id} store={store} id={id}/>
}

function OrderContent({store,id,popup=false}:{store:Store;id?:string;popup?:boolean}){
 const row=visibleOrders(store).find(order=>order.id===id)
 const [selection,setSelection]=useState<DeliveryStatus>()
 const [saving,setSaving]=useState(false)
 const [feedback,setFeedback]=useState('')
 if(!row)return <>{!popup&&<><Link className="back" to="/"><ArrowLeft size={16}/> Home</Link><h1>Order details</h1></>}<p className="card empty">Order details are unavailable.</p></>
 const {companies,drivers,products}=store.data
 const company=companies.find(c=>c.id===row.company_id),driver=drivers.find(d=>d.id===row.driver_id)
 const status=deliveryStatus(row), selected=selection??status
 async function save(event:FormEvent){
  event.preventDefault()
  if(!row||saving||selected===status)return
  setSaving(true)
  try{await store.setOrderStatus(row.id,selected);setSelection(undefined);if(popup)setFeedback('Order status updated.');else store.setNotice('Order status updated.')}
  catch(error){if(popup)setFeedback((error as Error).message);else store.setNotice((error as Error).message)}
  finally{setSaving(false)}
 }
 return <>
  {!popup&&<Link className="back" to="/"><ArrowLeft size={16}/> Home</Link>}
  <div className="page-head"><div>{!popup&&<h1>Order details</h1>}<p>{company?.name??'Company'} · {dateLabel(row.date)}</p></div><OrderBadge status={status}/></div>
  <section className="card section"><h2>Delivery</h2><Details values={[
   ['Water type',products.find(p=>p.id===row.product_id)?.name],
   ['Quantity',num(row.liters)+' L'],['Delivery date',dateLabel(row.date)],['Entered by',row.entered_by_name??(row.pending?store.profile?.full_name:'Not recorded')],['Last edited by',row.last_edited_by_name??undefined],['Last edited',row.last_edited_at?new Date(row.last_edited_at).toLocaleString('en-IN'):undefined],['Notes',row.notes]
  ]}/></section>
  <section className="card section"><h2>Company</h2><Details values={[
   ['Company name',company?.name],['Address',company?.address],['Location',[company?.city,company?.state].filter(Boolean).join(', ')],
   ['Contact person',company?.contact_person],['Phone',company?.phone],['Email',company?.email],['GSTIN',company?.gstin]
  ]}/></section>
  <section className="card section"><h2>Driver &amp; Vehicle</h2><Details values={[
   ['Driver',driver?.name??'Unassigned'],['Driver phone',driver?.phone],['Vehicle registration',row.vehicle_number||'Unassigned']
  ]}/></section>
  {!row.pending&&!row.invoice_id&&<OrderAssignment key={row.id} store={store} row={row}/>}
  {row.pending?<p className="card empty">This order is queued for synchronization.</p>:<section className="card form-stack"><form className="order-status-form" onSubmit={save}><label>Status<select aria-label="Status" value={selected} onChange={e=>{setSelection(e.target.value as DeliveryStatus);setFeedback('')}}><option value="pending">Pending</option><option value="delivered">Delivered</option></select></label><button className="primary" disabled={saving||selected===status}>{saving?'Saving…':'Save status'}</button></form>{feedback&&<p role="status">{feedback}</p>}{!row.invoice_id&&<Link className="btn outline" to={'/add?edit='+row.id}><Pencil size={16}/>Edit delivery</Link>}</section>}
 </>
}

function Details({values}:{values:[string,string|undefined][]}){
 return <dl className="order-details-grid">{values.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'—'}</dd></div>)}</dl>
}


function OrderAssignment({store,row}:{store:Store;row:Delivery}){
 const [editing,setEditing]=useState(false)
 const [liters,setLiters]=useState('')
 const [driverId,setDriverId]=useState('')
 const [vehicle,setVehicle]=useState('')
 const [saving,setSaving]=useState(false)
 const [feedback,setFeedback]=useState('')
 const drivers=store.data.drivers.filter(driver=>(driver.active&&!driver.deleted_at)||driver.id===row.driver_id)
 function start(){
  setLiters(String(row.liters))
  setDriverId(row.driver_id??'')
  setVehicle(row.vehicle_number)
  setFeedback('')
  setEditing(true)
 }
 async function save(event:FormEvent){
  event.preventDefault()
  if(saving)return
  const quantity=Number(liters)
  if(!Number.isInteger(quantity)||quantity<1||quantity>2147483647){setFeedback('Enter a valid quantity in liters.');return}
  setSaving(true)
  try{
   await store.save({...row,liters:quantity,driver_id:driverId||null,vehicle_number:vehicle.trim()})
   setEditing(false)
   setFeedback('Order details saved.')
  }catch(error){setFeedback((error as Error).message)}
  finally{setSaving(false)}
 }
 return <section className="card form-stack section">
  {!editing?<button type="button" className="outline" onClick={start}><Pencil size={16}/>Edit liters, driver &amp; vehicle</button>:
   <form className="form-grid" onSubmit={save}>
    <label>Quantity in liters<input type="number" inputMode="numeric" min="1" max="2147483647" step="1" required value={liters} onChange={event=>setLiters(event.target.value)}/></label>
    <label>Driver<select aria-label="Driver" value={driverId} onChange={event=>setDriverId(event.target.value)}><option value="">Unassigned</option>{drivers.map(driver=><option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label>
    <VehicleInput label="Vehicle registration" vehicles={store.data.vehicles} value={vehicle} onChange={setVehicle}/>
    <div className="wrap"><button className="primary" disabled={saving}>{saving?'Saving…':'Save order details'}</button><button type="button" disabled={saving} onClick={()=>{setEditing(false);setFeedback('')}}>Cancel</button></div>
   </form>}
  {feedback&&<p role="status">{feedback}</p>}
 </section>
}

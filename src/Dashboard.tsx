
import {useState} from 'react'
import {Link} from 'react-router-dom'
import {Area,AreaChart,CartesianGrid,Cell,Pie,PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {CheckCircle2,ClipboardList,Clock3,Droplet,Plus,Truck} from 'lucide-react'
import {deliveryStatus,num,shift,sum,today} from './domain'
import {RecentOrders,TodayOrdersDialog,visibleOrders} from './Orders'
import type {Store} from './store'
const colors=['#0873b2','#43c5ea','#0d9488','#6578bc']
const shortDate=(date:string)=>new Date(date+'T12:00:00').toLocaleDateString('en-IN',{month:'short',day:'numeric'})
export function Dashboard({store}:{store:Store}){
 const [range,setRange]=useState(7),[period,setPeriod]=useState('month')
 const [activeCard,setActiveCard]=useState<string|null>(null)
 const d=store.data, now=today(), rows=visibleOrders(store)
 const last=period==='last'?shift(now.slice(0,7)+'-01',-1):now
 const start=period==='90'?shift(now,-89):last.slice(0,7)+'-01'
 const scope=rows.filter(r=>r.date>=start&&r.date<=last)
 const daily=rows.filter(r=>r.date===now), yesterday=rows.filter(r=>r.date===shift(now,-1))
 const pending=daily.filter(r=>deliveryStatus(r)==='pending')
 const delivered=daily.filter(r=>deliveryStatus(r)==='delivered')
 const volume=sum(scope,r=>r.liters), dailyTotal=sum(daily,r=>r.liters), previous=sum(yesterday,r=>r.liters)
 const ends=period==='last'?last:now
 const trend=Array.from({length:range},(_,i)=>{const date=shift(ends,i-range+1);return {day:shortDate(date),volume:sum(rows.filter(r=>r.date===date),r=>r.liters)}})
 const product=d.products.map(p=>({name:p.name,volume:sum(scope.filter(r=>r.product_id===p.id),r=>r.liters)})).filter(p=>p.volume>0)
 const companies=d.companies.map(c=>({...c,volume:sum(scope.filter(r=>r.company_id===c.id),r=>r.liters)})).filter(c=>c.volume>0).sort((a,b)=>b.volume-a.volume).slice(0,5)
 const kpis=[
  {label:"Today's volume",value:num(dailyTotal)+' L',detail:previous?Math.round((dailyTotal-previous)/previous*100)+'% vs yesterday':daily.length+' deliveries',icon:Droplet,tone:'blue'},
  {label:'Orders today',value:num(daily.length),orders:daily,icon:ClipboardList,tone:'blue'},
  {label:'Pending today',value:num(pending.length),orders:pending,icon:Clock3,tone:'amber'},
  {label:'Delivered today',value:num(delivered.length),orders:delivered,icon:CheckCircle2,tone:'teal'}
 ]
 const active=kpis.find(card=>card.label===activeCard)
 return <>
  <section className="page-head"><div><h1>Business Overview</h1><p>Monitor your water distribution business.</p></div><div className="wrap desktop-actions"><select aria-label="Dashboard period" value={period} onChange={e=>setPeriod(e.target.value)}><option value="month">This month</option><option value="last">Last month</option><option value="90">Last 90 days</option></select><Link to="/add" className="primary btn"><Plus size={18}/> Add delivery</Link></div></section>
  <section className="mobile-hero"><div><p>Today's total delivery</p><strong>{num(dailyTotal)} L</strong></div><Truck size={40}/></section>
  <div className="kpi-grid">{kpis.map(k=>{
   const content=<><span className={'tile '+k.tone}><k.icon size={22} aria-hidden="true"/></span><span><span className="kpi-label">{k.label}</span><strong>{k.value}</strong>{k.detail&&<small>{k.detail}</small>}</span></>
   return k.orders?<button type="button" key={k.label} className="card kpi kpi-action" aria-haspopup="dialog" onClick={()=>setActiveCard(k.label)}>{content}</button>:<article key={k.label} className="card kpi">{content}</article>
  })}</div>
  {active?.orders&&<TodayOrdersDialog store={store} title={active.label} rows={active.orders} onClose={()=>setActiveCard(null)}/>}
  <Link to="/add" className="btn primary full mobile-add"><Plus size={21}/> Add new delivery</Link>
  <div className="analytics first">
   <section className="card chart-card"><div className="between"><div><h2>Delivery performance</h2><p className="muted">Water supplied in liters</p></div><div className="segments">{[7,30,90].map(n=><button className={range===n?'selected':''} key={n} onClick={()=>setRange(n)}>{n}D</button>)}</div></div><div className="chart"><ResponsiveContainer><AreaChart data={trend} margin={{top:14,right:12,left:0,bottom:0}}><defs><linearGradient id="aqua" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#38bdf8" stopOpacity={.5}/><stop offset="100%" stopColor="#38bdf8" stopOpacity={.06}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#e9f0f7"/><XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={18}/><YAxis width={57} tickFormatter={num} tickLine={false} axisLine={false}/><Tooltip formatter={(v:number)=>[num(v)+' L','Volume']}/><Area name="Volume" type="monotone" dataKey="volume" stroke="#0087da" strokeWidth={2.5} fill="url(#aqua)" dot={range===7}/></AreaChart></ResponsiveContainer></div></section>
   <section className="card chart-card"><h2>Product distribution</h2><p className="muted">Share of delivered volume</p>{product.length?<div className="distribution"><div className="donut"><ResponsiveContainer><PieChart><Pie data={product} dataKey="volume" innerRadius="70%" outerRadius="94%" paddingAngle={2} stroke="none">{product.map((p,i)=><Cell key={p.name} fill={colors[i%colors.length]}/>)}</Pie><Tooltip formatter={(v:number)=>num(v)+' L'}/></PieChart></ResponsiveContainer><div><strong>100%</strong><small>Volume</small></div></div><div className="legend">{product.map((p,i)=><div key={p.name}><span style={{background:colors[i%colors.length]}}/><small>{p.name}</small><b>{Math.round(p.volume/volume*100)}%</b></div>)}</div></div>:<p className="empty">No deliveries for this period.</p>}</section>
  </div>
  <div className="analytics">
   <section className="card chart-card"><h2>Top companies</h2><p className="muted">Ranked by delivered volume</p><div className="ranking">{companies.map(c=><div key={c.id}><b>{c.name}</b><span>{num(c.volume)} L</span><span>{Math.round(c.volume/volume*100)}%</span><div className="track"><i style={{width:c.volume/companies[0].volume*100+'%'}}/></div></div>)}{!companies.length&&<p className="empty">No companies to rank.</p>}</div></section>
  </div>
  <RecentOrders store={store}/>
 </>
}

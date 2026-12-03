
import {useState} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import {dateLabel,shift,today,type Delivery} from './domain'

const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const monthKey=(date:Date)=>date.toISOString().slice(0,7)
const monthDate=(month:string,offset=0)=>{
 const date=new Date(month+'-01T12:00:00Z')
 date.setUTCMonth(date.getUTCMonth()+offset)
 return date
}

export function OrderCalendar({date,orders,onSelect}:{date:string;orders:Delivery[];onSelect:(date:string)=>void}){
 const [month,setMonth]=useState(date.slice(0,7))
 const first=monthDate(month)
 const title=first.toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'})
 const monthStart=month+'-01', monthEnd=monthKey(monthDate(month,1))+'-01'
 const countByDate=new Map<string,number>()
 for(const order of orders){
  if(order.date>=monthStart&&order.date<monthEnd)countByDate.set(order.date,(countByDate.get(order.date)??0)+1)
 }
 const offset=(first.getUTCDay()+6)%7
 const days=Number(shift(monthEnd,-1).slice(8))
 const now=today()
 return <section className="card order-calendar" aria-label="Order calendar">
  <div className="between"><h2>{title}</h2><div className="wrap">
   <button type="button" className="icon-btn" aria-label="Previous month" onClick={()=>setMonth(monthKey(monthDate(month,-1)))}><ChevronLeft size={20}/></button>
   <button type="button" className="icon-btn" aria-label="Next month" onClick={()=>setMonth(monthKey(monthDate(month,1)))}><ChevronRight size={20}/></button>
  </div></div>
  <div className="calendar-grid">
   {weekdays.map(day=><span className="calendar-weekday" key={day}>{day}</span>)}
   {Array.from({length:offset},(_,i)=><span key={'blank-'+i} aria-hidden="true"/>)}
   {Array.from({length:days},(_,i)=>{
    const day=shift(monthStart,i), count=countByDate.get(day)??0
    return <button type="button" key={day} aria-current={day===now?'date':undefined} aria-pressed={day===date} aria-label={dateLabel(day)+', '+count+(count===1?' order':' orders')} className={day===date?'selected':''} onClick={()=>onSelect(day)}><span>{i+1}</span><small className={count?'calendar-count':''}>{count}</small></button>
   })}
  </div>
 </section>
}

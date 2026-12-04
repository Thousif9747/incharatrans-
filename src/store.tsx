
import {useCallback,useEffect,useRef,useState} from 'react'
import {api,ApiError,clearSession,currentProfile,hasBackend,isDemo,offline,offlineProfile,readData,readToken,rpc,signIn} from './backend'
import {accounts,seed} from './demo'
import {blankData,cash,type Data,type DeliveryInput,type DeliveryStatus,type Profile} from './domain'
const demoData='aquatrack-demo-v1', demoUser='aquatrack-demo-user'
export function useStore(){
 const [profile,setProfile]=useState<Profile|null>(()=>isDemo?accounts.find(a=>a.id===(sessionStorage.getItem(demoUser)||localStorage.getItem(demoUser)))??null:null)
 const [data,setData]=useState<Data>(blankData), dataRef=useRef(data)
 const [busy,setBusy]=useState(hasBackend&&Boolean(readToken()))
 const [notice,setNotice]=useState('')
 const [online,setOnline]=useState(navigator.onLine)
 const [queued,setQueued]=useState<DeliveryInput[]>([])
 const syncLock=useRef(false)
 const update=useCallback((next:Data)=>{dataRef.current=next;setData(next)},[])
 const refresh=useCallback(async()=>{
  if(!profile)return
  if(isDemo){
   const saved=localStorage.getItem(demoData)
   const next=saved?JSON.parse(saved) as Data:seed()
   if(!saved)localStorage.setItem(demoData,JSON.stringify(next))
   update({...blankData,...next})
   return
  }
  const list=await offline.queue.where('user').equals(profile.id).toArray()
  setQueued(list.map(row=>row.payload))
  if(!navigator.onLine){
   const cached=await offline.cache.get(profile.id)
   if(cached)update({...blankData,...cached.master})
   return
  }
  const next=await readData(profile.role==='owner')
  await offline.cache.put({user:profile.id,master:{companies:next.companies.filter(c=>!c.deleted_at),products:next.products,vehicles:next.vehicles,drivers:next.drivers.filter(d=>!d.deleted_at),company_aliases:next.company_aliases,company_product_rates:next.company_product_rates}})
  update(next)
 },[profile,update])
 const synchronize=useCallback(async()=>{
  if(!profile||isDemo||!navigator.onLine||syncLock.current)return
  syncLock.current=true
  try{
   const pending=await offline.queue.where('user').equals(profile.id).toArray()
   for(const row of pending){
    await rpc('save_delivery',{payload:row.payload})
    await offline.queue.delete(row.key)
   }
  } finally {syncLock.current=false; await refresh()}
 },[profile,refresh])
 useEffect(()=>{
  if(!hasBackend||!readToken())return
  let active=true
  void currentProfile().then(user=>{if(active)setProfile(user)}).catch(error=>{
   if(!active)return
   if(!navigator.onLine){setProfile(offlineProfile());return}
   if(error instanceof ApiError&&error.status===401)clearSession()
   setNotice(error.message)
  }).finally(()=>{if(active)setBusy(false)})
  return ()=>{active=false}
 },[])
 useEffect(()=>{
  if(profile)void refresh().then(synchronize).catch(e=>setNotice(e.message))
  else{update(blankData);setQueued([])}
 },[profile,refresh,synchronize,update])
 useEffect(()=>{
  function connected(){setOnline(true);void synchronize().then(()=>setNotice('Back online.')).catch(e=>setNotice('Sync failed. '+e.message))}
  function disconnected(){setOnline(false)}
  window.addEventListener('online',connected);window.addEventListener('offline',disconnected)
  return ()=>{window.removeEventListener('online',connected);window.removeEventListener('offline',disconnected)}
 },[synchronize])
 function mutate(fn:(copy:Data)=>void){
  const current=structuredClone(dataRef.current)
  fn(current)
  localStorage.setItem(demoData,JSON.stringify(current))
  update(current)
 }
 async function login(email:string,password:string,remember:boolean){
  if(isDemo){
   const account=accounts.find(a=>a.email===email.toLowerCase().trim()&&password==='AquaTrack@2026')
   if(!account)throw Error('Check your email and password.')
   if(!dataRef.current.profiles.find(p=>p.id===account.id)?.active && dataRef.current.profiles.length)throw Error('This account is disabled.')
   const saved=localStorage.getItem(demoData)
   if(saved&&!(JSON.parse(saved) as Data).profiles.find(p=>p.id===account.id)?.active)throw Error('This account is disabled.')
   ;(remember?localStorage:sessionStorage).setItem(demoUser,account.id)
   setProfile(account)
  }else{
   setProfile(await signIn(email,password,remember))
  }
 }
 async function logout(){
  localStorage.removeItem(demoUser);sessionStorage.removeItem(demoUser);sessionStorage.removeItem('aquatrack-offline-profile')
  if(profile&&!isDemo)await offline.cache.delete(profile.id)
  try{if(hasBackend&&readToken()&&navigator.onLine)await api('/logout',{})}finally{clearSession();setProfile(null);update(blankData);setQueued([])}
 }
 function saveDemo(payloads:DeliveryInput[]){
  if(!profile)throw Error('Sign in first.')
  mutate(copy=>{
   for(const payload of payloads){
    const existing=copy.deliveries.find(d=>d.id===payload.id||d.client_submission_id===payload.client_submission_id)
    if(existing?.invoice_id||existing?.deleted_at)throw Error('Delivery unavailable.')
    const next={...payload,status:payload.status??existing?.status,id:existing?.id??crypto.randomUUID(),created_at:existing?.created_at??new Date().toISOString(),entered_by_name:existing?existing.entered_by_name:profile.full_name,last_edited_by_name:existing?profile.full_name:null,last_edited_at:existing?new Date().toISOString():null,amount:cash(payload.liters*payload.rate_per_liter),invoice_id:null}
    if(existing)Object.assign(existing,next)
    else copy.deliveries.unshift(next)
    copy.audit_log.unshift({id:crypto.randomUUID(),action:existing?'UPDATE':'INSERT',table_name:'deliveries',timestamp:new Date().toISOString(),old_value:null,new_value:next})
   }
  })
 }
 async function saveNewDeliveries(payloads:DeliveryInput[]){
  if(!profile)throw Error('Sign in first.')
  if(!payloads.length)throw Error('Choose at least one water type.')
  const message=payloads.length===1?'Delivery saved.':payloads.length+' deliveries saved.'
  if(isDemo){saveDemo(payloads);return message}
  const entries=payloads.map(payload=>({key:payload.client_submission_id,user:profile.id,payload}))
  await offline.transaction('rw',offline.queue,()=>offline.queue.bulkPut(entries))
  const keys=new Set(payloads.map(payload=>payload.client_submission_id))
  setQueued(current=>[...current.filter(d=>!keys.has(d.client_submission_id)),...payloads])
  if(online){
   try{
    await synchronize()
    const remaining=await offline.queue.bulkGet([...keys])
    return remaining.some(Boolean)?'Deliveries queued for synchronization.':message
   }catch(e){return 'Unsynced deliveries remain queued: '+(e as Error).message}
  }
  return 'Saved to the offline queue.'
 }
 async function save(payload:DeliveryInput){
  if(!payload.id)return saveNewDeliveries([payload])
  if(!profile)throw Error('Sign in first.')
  if(isDemo){saveDemo([payload]);return 'Delivery updated.'}
  if(!online)throw Error('Editing requires a connection.')
  await rpc('save_delivery',{payload});await refresh();return 'Delivery updated.'
 }
 async function setOrderStatus(id:string,status:DeliveryStatus){
  if(isDemo){
   mutate(copy=>{
    const row=copy.deliveries.find(d=>d.id===id&&!d.deleted_at)
    if(!row)throw Error('Order unavailable.')
    const previous={...row}
    if(row.status===status)return
    row.status=status
    row.last_edited_by_name=profile?.full_name
    row.last_edited_at=new Date().toISOString()
    copy.audit_log.unshift({id:crypto.randomUUID(),action:'UPDATE',table_name:'deliveries',timestamp:new Date().toISOString(),old_value:previous,new_value:{...row}})
   })
  }else{
   await rpc('set_delivery_status',{delivery:id,next_status:status})
   await refresh()
  }
 }
 return {setOrderStatus,data,profile,busy,notice,setNotice,online,queued,login,logout,save,saveNewDeliveries,refresh,synchronize,mutate,reset:()=>mutate(copy=>Object.assign(copy,seed()))}
}
export type Store=ReturnType<typeof useStore>

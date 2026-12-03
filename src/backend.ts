
import Dexie,{type Table} from 'dexie'
import {blankData,type Data,type DeliveryInput,type Profile} from './domain'

const env=import.meta.env
const apiUrl=env.VITE_API_URL?.replace(/\/$/,'')
export const isDemo=env.MODE==='demo'||env.VITE_DEMO_MODE==='true'||(!apiUrl&&env.VITE_DEMO_MODE!=='false')
export const hasBackend=!isDemo&&Boolean(apiUrl)
const sessionKey='aquatrack-session'
const cachedProfileKey='aquatrack-offline-profile'
export const readToken=()=>sessionStorage.getItem(sessionKey)??localStorage.getItem(sessionKey)
export const offlineProfile=()=>JSON.parse(sessionStorage.getItem(cachedProfileKey)??'null') as Profile|null
export function clearSession(){
 sessionStorage.removeItem(sessionKey)
 sessionStorage.removeItem(cachedProfileKey)
 localStorage.removeItem(sessionKey)
}

type QueueEntry={key:string;user:string;payload:DeliveryInput}
type CacheEntry={user:string;master:Partial<Data>}
class OfflineDatabase extends Dexie {
 queue!:Table<QueueEntry,string>
 cache!:Table<CacheEntry,string>
 constructor(){super('aquatrack-offline');this.version(1).stores({queue:'key,user',cache:'user'})}
}
export const offline=new OfflineDatabase()

export class ApiError extends Error{
 constructor(message:string,readonly status:number){super(message)}
}
export async function api<T=unknown>(path:string,body?:Record<string,unknown>):Promise<T>{
 if(!hasBackend)throw Error('AquaTrack API is not configured.')
 const token=readToken()
 const headers=new Headers()
 if(token)headers.set('Authorization','Bearer '+token)
 if(body)headers.set('Content-Type','application/json')
 const response=await fetch(apiUrl+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined})
 if(!response.ok){
  const error=await response.json().catch(()=>null)
  throw new ApiError(error?.error??'AquaTrack server is unavailable.',response.status)
 }
 return response.json()
}
export async function signIn(email:string,password:string,remember:boolean){
 const {token,profile}=await api<{token:string;profile:Profile}>('/login',{email,password})
 clearSession()
 ;(remember?localStorage:sessionStorage).setItem(sessionKey,token)
 sessionStorage.setItem(cachedProfileKey,JSON.stringify(profile))
 return profile
}
export async function currentProfile(){
 const profile=await api<Profile>('/profile')
 sessionStorage.setItem(cachedProfileKey,JSON.stringify(profile))
 return profile
}
export async function readData(owner:boolean):Promise<Data> {
 const ownerTables=['profiles','audit_log','business_settings']
 const tables=(Object.keys(blankData) as (keyof Data)[]).filter(table=>owner||!ownerTables.includes(table))
 const rows=await Promise.all(tables.map(async table=>{
  const result:unknown[]=[]
  for(let offset=0;;offset+=500){
   const data=await api<unknown[]>('/data/'+table+'?offset='+offset)
   result.push(...data)
   if(data.length<500)return [table,result]
  }
 }))
 return {...blankData,...Object.fromEntries(rows)}
}
export const rpc=(name:string,args:Record<string,unknown>)=>api('/rpc/'+name,args)

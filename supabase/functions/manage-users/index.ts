
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4'
const url = Deno.env.get('SUPABASE_URL')!
const anon = Deno.env.get('SUPABASE_ANON_KEY')!
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const appOrigin = Deno.env.get('APP_ORIGIN')!
Deno.serve(async (req)=>{
 const origin=req.headers.get('origin')
 const headers={'Access-Control-Allow-Origin':appOrigin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Content-Type':'application/json'}
 const response=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers})
 if(!appOrigin || (origin&&origin!==appOrigin))return response(403,{error:'Invalid application origin'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST')return response(405,{error:'POST required'})
 const authorization=req.headers.get('Authorization')
 if(!authorization?.startsWith('Bearer '))return response(401,{error:'Sign in required'})
 const scoped=createClient(url,anon,{global:{headers:{Authorization:authorization}}})
 const {data:role,error:authError}=await scoped.rpc('current_role')
 if(authError||role!=='owner')return response(403,{error:'Owner access required'})
 const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
 try{
  const {action,id,email,name}=await req.json()
  if(action==='create'){
   if(typeof email!=='string'||!email.includes('@')||typeof name!=='string'||!name.trim())return response(400,{error:'Name and email required'})
   const {data,error}=await admin.auth.admin.inviteUserByEmail(email.trim(),{redirectTo:appOrigin+'/profile',data:{full_name:name.trim()}})
   if(error)throw error
   const insert=await admin.from('profiles').insert({id:data.user.id,full_name:name.trim(),email:email.trim(),role:'staff_admin'})
   if(insert.error){
    await admin.auth.admin.deleteUser(data.user.id)
    throw insert.error
   }
  }else{
   const {data:target,error}=await admin.from('profiles').select('*').eq('id',id).single()
   if(error)throw error
   if(action==='toggle'&&target.role==='staff_admin'){
    const changed=await admin.from('profiles').update({active:!target.active}).eq('id',id).eq('role','staff_admin')
    if(changed.error)throw changed.error
   }else if(action==='reset'){
    const reset=await admin.auth.resetPasswordForEmail(target.email,{redirectTo:appOrigin+'/profile'})
    if(reset.error)throw reset.error
   }else return response(400,{error:'Unsupported operation'})
  }
  return response(200,{ok:true})
 }catch(error){
  console.error(error)
  return response(400,{error:'The account operation failed. Check the details or Supabase function logs.'})
 }
})


const {createServer}=require('node:http')
const {isIP}=require('node:net')
const {randomBytes,randomUUID,createHash}=require('node:crypto')
const {Pool,types}=require('pg')
types.setTypeParser(1082,value=>value)
types.setTypeParser(1700,Number)
const {hashPassword,verifyPassword}=require('./password.cjs')
const pool=new Pool({connectionString:process.env.DATABASE_URL,max:6})
const origins=new Set((process.env.APP_ORIGIN??'').split(',').map(value=>value.trim()).filter(Boolean))
const tables=new Set('companies products drivers vehicles deliveries invoices invoice_items payments company_aliases company_product_rates business_settings import_batches profiles audit_log notifications payment_allocations company_addresses'.split(' '))
const writable={
 companies:'name short_name city state address gstin phone email contact_person default_rate_per_liter payment_terms_days active deleted_at',
 drivers:'name phone vehicle_number active deleted_at',
 vehicles:'name active',
 products:'name hsn gst_rate active',
 business_settings:'legal_name gstin address invoice_prefix state tax_verified',
 company_aliases:'company_id alias',
 company_product_rates:'company_id product_id rate_per_liter effective_from active',
 company_addresses:'company_id label address city state postal_code active'
}
const functions={
 save_delivery:['payload'],set_delivery_deleted:['delivery','remove'],set_delivery_status:['delivery','next_status'],
 confirm_import:['source','filename','records','rejected'],reverse_import:['batch'],
 issue_invoice:['customer','ids','bill_date'],cancel_invoice:['invoice','reason'],
 record_payment:['customer','invoice','date_paid','value','method','reference'],allocate_payment:['payment','invoice','amount_to_allocate']
}
const err=(status,message)=>Object.assign(new Error(message),{status})
const digest=token=>createHash('sha256').update(token).digest('hex')
const emailOk=email=>typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const usernameOk=username=>typeof username==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{1,31}$/.test(username)
const passwordOk=password=>typeof password==='string'&&password.length>=10&&password.length<=128
const attempts=new Map()
const placeholder=hashPassword(randomBytes(32).toString('hex'))
async function transaction(work,user){
 const db=await pool.connect()
 try{
  await db.query('begin')
  if(user){
   await db.query('set local role authenticated')
   await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user.id])
  }
  const result=await work(db)
  await db.query('commit')
  return result
 }catch(error){await db.query('rollback');throw error}finally{db.release()}
}
async function input(request){
 let size=0,chunks=[]
 for await(const chunk of request){
  size+=chunk.length
  if(size>8*1024*1024)throw err(413,'Request is too large.')
  chunks.push(chunk)
 }
 try{const data=JSON.parse(Buffer.concat(chunks).toString());if(!data||Array.isArray(data)||typeof data!=='object')throw Error();return data}
 catch{throw err(400,'Invalid request.')}
}
async function login(request,body){
 const cutoff=Date.now()-15*60*1000
 for(const [ip,entry] of attempts)if(entry.time<cutoff)attempts.delete(ip)
 const forwarded=request.headers['x-real-ip']
 const ip=request.socket.remoteAddress==='127.0.0.1'&&typeof forwarded==='string'&&isIP(forwarded)?forwarded:request.socket.remoteAddress
 const entry=attempts.get(ip)??{time:Date.now(),count:0}
 if(++entry.count>15)throw err(429,'Too many sign-in attempts. Try again in 15 minutes.')
 attempts.set(ip,entry)
 const loginName=String(body.username??body.email??'').trim().toLowerCase()
 if(!(usernameOk(loginName)||emailOk(loginName))||typeof body.password!=='string'||body.password.length>128)throw err(401,'Invalid username or password.')
 const {rows:[user]}=await pool.query('select p.id,p.email,p.username,p.full_name,p.role,p.active,u.password_hash from auth.users u join profiles p on p.id=u.id where lower(u.username)=$1 or lower(u.email)=$1',[loginName])
 const ok=await verifyPassword(body.password,user?.password_hash??await placeholder)
 if(!ok||!user?.active)throw err(401,'Invalid username or password.')
 const token=randomBytes(32).toString('base64url')
 await pool.query('delete from auth.sessions where expires_at<=now()')
 await pool.query("insert into auth.sessions values ($1,$2,now()+interval '24 hours')",[digest(token),user.id])
 const {password_hash,...profile}=user
 return {token,profile}
}
async function account(db,user,body){
 if(user.role!=='owner')throw err(403,'Owner access required.')
 if(body.action==='create'){
  const username=String(body.username??'').trim().toLowerCase(),name=String(body.name??'').trim()
  if(!usernameOk(username)||!name||name.length>120||!passwordOk(body.password))throw err(400,'Enter a name, valid username and a password of 10 to 128 characters.')
  const id=randomUUID()
  await db.query('insert into auth.users(id,username,password_hash) values($1,$2,$3)',[id,username,await hashPassword(body.password)])
  await db.query("insert into profiles(id,username,email,full_name,role) values($1,$2,'',$3,'staff_admin')",[id,username,name])
 }else if(body.action==='toggle'){
  const {rows:[match]}=await db.query("update profiles set active=not active where id=$1 and role='staff_admin' returning id,active",[body.id])
  if(!match)throw err(404,'Staff account unavailable.')
  if(!match.active)await db.query('delete from auth.sessions where user_id=$1',[match.id])
 }else throw err(400,'Unknown account action.')
 return {ok:true}
}
async function route(request,path,url){
 if(path==='/health'&&request.method==='GET'){await pool.query('select 1');return {ok:true}}
 if(path==='/login'&&request.method==='POST')return login(request,await input(request))
 const token=(request.headers.authorization??'').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]
 if(!token)throw err(401,'Sign in first.')
 const hashed=digest(token)
 const {rows:[user]}=await pool.query('select p.* from auth.sessions s join profiles p on p.id=s.user_id where token_hash=$1 and expires_at>now() and p.active',[hashed])
 if(!user)throw err(401,'Session expired. Sign in again.')
 if(path==='/profile'&&request.method==='GET')return user
 if(path==='/logout'&&request.method==='POST'){
  await pool.query('delete from auth.sessions where token_hash=$1',[hashed])
  return {ok:true}
 }
 if(path==='/password'&&request.method==='POST'){
  const body=await input(request)
  if(!passwordOk(body.password)||typeof body.currentPassword!=='string'||body.currentPassword.length>128)throw err(400,'Enter the current password and a new password of 10 to 128 characters.')
  return transaction(async db=>{
   const {rows:[record]}=await db.query('select password_hash from auth.users where id=$1 for update',[user.id])
   if(!await verifyPassword(body.currentPassword,record.password_hash))throw err(400,'Current password is incorrect.')
   await db.query('update auth.users set password_hash=$2 where id=$1',[user.id,await hashPassword(body.password)])
   await db.query('delete from auth.sessions where user_id=$1 and token_hash<>$2',[user.id,hashed])
   return {ok:true}
  })
 }
 if(path==='/users'&&request.method==='POST'){
  const body=await input(request)
  return transaction(async db=>{
   await db.query("select set_config('request.jwt.claim.sub',$1,true)",[user.id])
   return account(db,user,body)
  })
 }
 const [,group,key]=path.split('/')
 if(group==='data'&&tables.has(key)&&request.method==='GET'){
  const offset=Number(url.searchParams.get('offset')??0)
  if(!Number.isSafeInteger(offset)||offset<0)throw err(400,'Invalid page.')
  return transaction(async db=>(await db.query('select * from public.'+key+' order by id limit 500 offset $1',[offset])).rows,user)
 }
 if(group==='data'&&Object.hasOwn(writable,key)&&request.method==='POST'){
  if(user.role!=='owner')throw err(403,'Owner access required.')
  const {id,values}=await input(request)
  if(!values||Array.isArray(values)||typeof values!=='object')throw err(400,'Invalid record.')
  const allowed=writable[key].split(' ')
  const fields=Object.keys(values)
  if(!fields.length||!fields.every(field=>allowed.includes(field)))throw err(400,'Invalid record fields.')
  const params=fields.map(field=>values[field])
  const bindings=fields.map((_,index)=>'$'+(index+1))
  return transaction(async db=>{
   const result=id==null?
    await db.query('insert into public.'+key+' ('+fields.join(',')+') values ('+bindings.join(',')+') returning id',params):
    await db.query('update public.'+key+' set '+fields.map((field,index)=>field+'='+bindings[index]).join(',')+' where id=$'+(params.length+1)+' returning id',[...params,id])
   if(!result.rowCount)throw err(404,'Record unavailable.')
   return result.rows[0]
  },user)
 }
 if(group==='rpc'&&Object.hasOwn(functions,key)&&request.method==='POST'){
  const body=await input(request)
  const params=functions[key].map(field=>field==='records'?JSON.stringify(body[field]):body[field])
  return transaction(async db=>(await db.query('select public.'+key+'('+params.map((_,index)=>'$'+(index+1)).join(',')+') as result',params)).rows[0].result,user)
 }
 throw err(404,'Not found.')
}
createServer(async(request,response)=>{
 try{
  const url=new URL(request.url,'http://localhost')
  const path=url.pathname.replace(/^\/api(?=\/)/,'')
  response.setHeader('Content-Type','application/json')
  response.setHeader('Cache-Control','no-store')
  if(request.headers.origin){
   if(!origins.has(request.headers.origin))throw err(403,'Origin not allowed.')
   response.setHeader('Access-Control-Allow-Origin',request.headers.origin)
   response.setHeader('Vary','Origin')
   response.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
   response.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
  }
  if(request.method==='OPTIONS'){response.writeHead(204).end();return}
  response.end(JSON.stringify(await route(request,path,url)))
 }catch(error){
  const status=error.status??(error.code==='23505'?409:error.code==='42501'?403:error.code==='P0001'||/^2[23]/.test(error.code??'')?400:500)
  if(status===500)console.error(error.code??'internal error')
  response.writeHead(status).end(JSON.stringify({error:error.status||error.code==='P0001'?error.message:status===409?'This record already exists.':status===403?'Access denied.':status===400?'Check the record values.':'Server error.'}))
 }
}).listen(Number(process.env.PORT??8080),process.env.BIND_ADDRESS??'127.0.0.1')

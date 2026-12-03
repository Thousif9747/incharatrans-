
const {randomBytes,randomUUID}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {Pool}=require('pg')
const {hashPassword}=require('./password.cjs')

async function main(){
 const [action,role,inputUsername,inputName]=process.argv.slice(2)
 const username=inputUsername?.trim().toLowerCase()??''
 const name=inputName?.trim()??''
 if(!['reserve','activate'].includes(action)||!['owner','staff_admin'].includes(role)||!/^\w[\w.-]{1,31}$/.test(username)||!name||name.length>120){
  throw Error('Usage: create-account.cjs reserve|activate owner|staff_admin username "Display Name"')
 }
 const password=action==='reserve'?randomBytes(32).toString('base64url'):readFileSync(0,'utf8').replace(/\r?\n$/,'')
 if(password.length<10||password.length>128)throw Error('Choose a password of 10 to 128 characters.')
 const hash=await hashPassword(password)
 const pool=new Pool({max:1})
 try{
  const db=await pool.connect()
  try{
   await db.query('begin')
   if(action==='reserve'){
    const id=randomUUID()
    await db.query('insert into auth.users(id,username,password_hash) values($1,$2,$3)',[id,username,hash])
    await db.query("insert into public.profiles(id,email,username,full_name,role,active) values($1,'',$2,$3,$4,false)",[id,username,name,role])
   }else{
    const {rows:[account]}=await db.query('select id from profiles where username=$1 and role=$2 and not active for update',[username,role])
    if(!account)throw Error('No matching disabled account.')
    await db.query('update auth.users set password_hash=$1 where id=$2',[hash,account.id])
    await db.query('delete from auth.sessions where user_id=$1',[account.id])
    await db.query('update profiles set active=true where id=$1',[account.id])
   }
   await db.query('commit')
   console.log((action==='reserve'?'Reserved disabled ':'Activated ')+role+' account for '+username+'.')
  }catch(error){await db.query('rollback');throw error}finally{db.release()}
 }finally{await pool.end()}
}
main().catch(error=>{
 console.error(error.code==='23505'?'This username is already reserved.':error.message)
 process.exitCode=1
})

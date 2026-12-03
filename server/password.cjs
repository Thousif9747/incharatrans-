
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto')
const {promisify}=require('node:util')
const derive=promisify(scrypt)
async function hashPassword(password){
 const salt=randomBytes(16).toString('hex')
 return salt+':'+(await derive(password,salt,64)).toString('hex')
}
async function verifyPassword(password,hash){
 const [salt,key]=hash.split(':')
 const actual=await derive(password,salt,64)
 return timingSafeEqual(Buffer.from(key,'hex'),actual)
}
module.exports={hashPassword,verifyPassword}

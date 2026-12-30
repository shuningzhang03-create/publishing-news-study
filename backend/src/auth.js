import { randomBytes,createHash,scrypt as scryptCallback,timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
const scrypt=promisify(scryptCallback);
const digest=value=>createHash('sha256').update(value).digest('hex');
const cookieName='publishing_session';
const ttl=12*60*60*1000;
export async function passwordHash(password){const salt=randomBytes(16).toString('hex');const key=await scrypt(password,salt,64);return `scrypt:${salt}:${key.toString('hex')}`;}
export function installAuth(app,db){
 const configured=process.env.AUTH_PASSWORD_HASH||'';
 if(!/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(configured))throw new Error('请先配置 AUTH_PASSWORD_HASH，网站不会在缺少访问密码时启动。');
 const [,salt,expected]=configured.split(':');
 const version=digest(configured);
 const secure=process.env.COOKIE_SECURE==='true';
 if(process.env.NODE_ENV==='production'&&!secure)throw new Error('公开部署需配置 COOKIE_SECURE=true 并使用 HTTPS。');
 if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);
 db.exec('CREATE TABLE IF NOT EXISTS access_sessions(token_hash TEXT PRIMARY KEY,version TEXT NOT NULL,expires INTEGER NOT NULL)');
 db.prepare('DELETE FROM access_sessions WHERE expires<? OR version!=?').run(Date.now(),version);
 const attempts=new Map();let globalWindow=Date.now(),globalAttempts=0;
 const cookieOptions={httpOnly:true,secure,sameSite:'strict',path:'/'};
 function token(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';}
 function authorized(req){const value=token(req);if(!/^[a-f0-9]{64}$/.test(value))return false;return !!db.prepare('SELECT 1 FROM access_sessions WHERE token_hash=? AND version=? AND expires>?').get(digest(value),version,Date.now());}
 app.get('/api/health',(_req,res)=>res.json({ok:true}));
 app.get('/login',(req,res)=>{res.setHeader('Cache-Control','no-store');if(authorized(req))return res.redirect('/');res.type('html').send(readFileSync(new URL('./login.html',import.meta.url),'utf8'));});
 app.post('/api/auth/login',async(req,res,next)=>{
  try{
   res.setHeader('Cache-Control','no-store');
   const now=Date.now(),ip=req.ip;
   for(const [key,value] of attempts)if(now-value.start>15*60*1000)attempts.delete(key);
   if(now-globalWindow>15*60*1000){globalWindow=now;globalAttempts=0;}
   const record=attempts.get(ip)||{start:now,count:0};
   if(record.count>=5||globalAttempts>=100){res.setHeader('Retry-After','900');return res.status(429).json({error:'登录尝试过多，请 15 分钟后再试'});}
   record.count++;attempts.set(ip,record);globalAttempts++;
   const password=req.body?.password;
   if(typeof password!=='string'||password.length>256)return res.status(400).json({error:'请输入有效的访问密码'});
   const actual=await scrypt(password,salt,64);
   if(!timingSafeEqual(actual,Buffer.from(expected,'hex')))return res.status(401).json({error:'密码不正确，请重新输入'});
   attempts.delete(ip);
   const old=token(req);if(old)db.prepare('DELETE FROM access_sessions WHERE token_hash=?').run(digest(old));
   db.prepare('DELETE FROM access_sessions WHERE expires<?').run(now);
   const value=randomBytes(32).toString('hex');
   db.prepare('INSERT INTO access_sessions VALUES(?,?,?)').run(digest(value),version,now+ttl);
   res.cookie(cookieName,value,{...cookieOptions,maxAge:ttl});res.json({ok:true});
  }catch(e){next(e);}
 });
 app.post('/api/auth/logout',(req,res)=>{const value=token(req);if(value)db.prepare('DELETE FROM access_sessions WHERE token_hash=?').run(digest(value));res.clearCookie(cookieName,cookieOptions);res.setHeader('Cache-Control','no-store');res.json({ok:true});});
 app.use((req,res,next)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','DENY');
  if(authorized(req))return next();
  if(req.path.startsWith('/api/'))return res.status(401).json({error:'请先输入访问密码登录'});
  res.redirect('/login');
 });
}

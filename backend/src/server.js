import dotenv from 'dotenv';
dotenv.config({path:process.env.AI_ENV_FILE||'.env',quiet:true});
const { db,getMeta,setMeta,upsertNews,getNews,getMaterial,publicMaterial }=await import('./db.js');
const { generate,aiConfigured,modelName }=await import('./ai.js');
import express from 'express';
import { installAuth } from './auth.js';
import { collectHistory } from './history.js';
import { readPdf } from './pdfReader.js';
import { readSource } from './sourceReader.js';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { CHANNELS,SOURCE,download,parseList,parseArticle } from './nppa.js';
import { CATEGORIES,preview,gradeQuiz,classify } from './domain.js';
const app=express();
app.disable('x-powered-by');
app.use(express.json({limit:'100kb'}));
app.use((req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
   if(req.method==='POST'&&req.headers.origin){try{
    const origin=new URL(req.headers.origin);
    if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password)
      return res.status(403).json({error:'无效来源'});
    const publicOrigin=process.env.TRUST_PROXY==='1'?(process.env.PUBLIC_ORIGIN||'').trim():'';
    // Use an operator-configured origin, never a client-supplied forwarded header.
    const allowed=publicOrigin?origin.origin===new URL(publicOrigin).origin:origin.host===req.headers.host;
    if(!allowed)return res.status(403).json({error:'不支持跨站写入请求'});
  }catch{return res.status(403).json({error:'无效来源'});}}
  next();
});
installAuth(app,db);
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const count=()=>db.prepare('SELECT COUNT(*) n FROM news').get().n;
let syncFlight=null, lastSyncAttempt=0;
async function syncNews(force=false){
 if(syncFlight)return syncFlight;
 const previous=getMeta('sync',{});
 if(!force&&Date.now()-Date.parse(previous.last_attempt||0)<30*60*1000)return previous;
 if(force&&Date.now()-lastSyncAttempt<60000)return previous;
 lastSyncAttempt=Date.now();
 syncFlight=(async()=>{
   const errors=[];let fetched=0; const successful_channels=[];
   for(const channel of CHANNELS){
     try{const items=parseList(await download(`https://www.nppa.gov.cn/xxfb/${channel.id}/`),channel);if(!items.length)throw new Error('页面结构变化，未找到新闻');items.forEach(upsertNews);fetched+=items.length;successful_channels.push(channel.name);}
     catch(e){errors.push({channel:channel.name,message:e.message});}
   }
   const state={last_attempt:new Date().toISOString(),last_success:successful_channels.length?new Date().toISOString():previous.last_success||null,status:errors.length?(successful_channels.length?'partial':'failed'):'success',fetched,successful_channels,errors};
   setMeta('sync',state);return state;
 })().finally(()=>{syncFlight=null;});return syncFlight;
}
let historyFlight=null;
function syncHistory(){if(historyFlight)return historyFlight;historyFlight=collectHistory({getMeta,setMeta,upsertNews}).finally(()=>{historyFlight=null;});return historyFlight;}
const jobs=new Map(), activeGeneration=new Map();
let activeCount=0;
const ensureNews=id=>{const n=getNews(id);if(!n)throw Object.assign(new Error('未找到该新闻'),{status:404});return n;};
async function readContent(id){
 let n=ensureNews(id);if(n.content&&(n.article_blocks!==null||n.content_origin==='用户粘贴'))return n;
 const parsed=parseArticle(await download(n.url),n.url);
 db.prepare('UPDATE news SET content=?,content_origin=?,article_blocks=? WHERE id=?').run(parsed.content,parsed.content_origin,JSON.stringify(parsed.article_blocks),id);
 return getNews(id);
}
function cleanJobs(){const now=Date.now();for(const [id,j] of jobs)if(j.status!=='running'&&now-j.updated>30*60*1000)jobs.delete(id);}
function learner(req){const id=req.get('X-Learner-ID');if(!id||!/^[-a-zA-Z0-9]{16,80}$/.test(id))throw Object.assign(new Error('缺少学习会话，请刷新页面'),{status:400});return id;}
app.get('/api/status',(_req,res)=>res.json({source:SOURCE,ai_configured:aiConfigured(),model:modelName(),sync:getMeta('sync',{}),syncing:!!syncFlight,history:getMeta('history',{}),history_syncing:!!historyFlight,oldest:db.prepare("SELECT MIN(date) date FROM news WHERE channel!='自选新闻'").get().date,total:count(),materials:db.prepare('SELECT COUNT(*) n FROM materials').get().n,categories:CATEGORIES,channels:CHANNELS}));
app.post('/api/history',route(async(_req,res)=>res.json(await syncHistory())));
app.post('/api/sync',route(async(_req,res)=>res.json(await syncNews(true))));
app.get('/api/news',route(async(req,res)=>{
 if(!count())await syncNews();else void syncNews();
 const where=[],params=[];
 for(const field of ['category','channel']){if(req.query[field]&&req.query[field]!=='全部'){where.push(`n.${field}=?`);params.push(String(req.query[field]));}}
 if(req.query.keyword){where.push('(n.title LIKE ? OR n.payload LIKE ? OR n.content LIKE ?)');params.push(...Array(3).fill(`%${String(req.query.keyword).slice(0,100)}%`));}
 if(req.query.ready==='true')where.push('m.news_id IS NOT NULL');
 const clause=where.length?'WHERE '+where.join(' AND '):'';
 const page=Math.max(1,Math.floor(Number(req.query.page)||1));const size=9;
 const total=db.prepare(`SELECT COUNT(*) n FROM news n LEFT JOIN materials m ON m.news_id=n.id ${clause}`).get(...params).n;
 const rows=db.prepare(`SELECT n.payload,m.news_id ready FROM news n LEFT JOIN materials m ON m.news_id=n.id ${clause} ORDER BY n.date DESC,n.id LIMIT ? OFFSET ?`).all(...params,size,(page-1)*size);
 res.json({items:rows.map(r=>({...JSON.parse(r.payload),material_ready:!!r.ready})),total,page,pages:Math.ceil(total/size),sync:getMeta('sync',{})});
}));
app.get('/api/news/:id',route(async(req,res)=>{const news=ensureNews(req.params.id);res.json({...news,pre_analysis:preview(news),material:publicMaterial(getMaterial(news.id))});}));
app.post('/api/news/:id/content',route(async(req,res)=>res.json(await readContent(req.params.id))));
const imports=new Map();let activeImports=0;
app.post('/api/custom/pdf',express.raw({type:'application/pdf',limit:'10mb'}),route(async(req,res)=>{
 const owner=learner(req);
 for(const [id,item] of imports)if(item.expires<Date.now())imports.delete(id);
 if(activeImports>=3||imports.size>=100)throw Object.assign(new Error('读取任务较多，请稍后再试'),{status:429});
 activeImports++;
 try{
  const article=await readPdf(req.body,String(req.query.filename||'上传文档.pdf'));
  const import_id=randomUUID();imports.set(import_id,{article,owner,expires:Date.now()+15*60*1000});res.json({...article,import_id});
 }finally{activeImports--;}
}));
app.post('/api/custom/preview',route(async(req,res)=>{
 const owner=learner(req);
 for(const [id,item] of imports)if(item.expires<Date.now())imports.delete(id);
 if(activeImports>=3||imports.size>=100)throw Object.assign(new Error('读取任务较多，请稍后再试'),{status:429});
 activeImports++;
 try{const article=await readSource(String(req.body.url||'').trim());const import_id=randomUUID();imports.set(import_id,{article,owner,expires:Date.now()+15*60*1000});res.json({...article,import_id});}finally{activeImports--;}
}));
app.post('/api/custom',route(async(req,res)=>{
 if(req.body.import_id){
  const item=imports.get(req.body.import_id);
  if(!item||item.owner!==learner(req)||item.expires<Date.now())throw Object.assign(new Error('正文预览已过期，请重新读取链接'),{status:400});
  const a=item.article,n={id:randomUUID(),title:a.title,date:a.date||'',url:a.url,channel:'自选新闻',source:a.source,...classify(a.title)};
  upsertNews(n);db.prepare('UPDATE news SET content=?,content_origin=?,article_blocks=? WHERE id=?').run(a.content,a.content_origin,JSON.stringify(a.article_blocks),n.id);
  imports.delete(req.body.import_id);return res.status(201).json(getNews(n.id));
 }

 const title=String(req.body.title||'').trim(), content=String(req.body.content||'').trim();
 if(title.length<4||title.length>200||content.length<80||content.length>30000)throw Object.assign(new Error('标题需 4–200 字，正文需 80–30000 字'),{status:400});
 const n={id:randomUUID(),title,date:new Date().toISOString().slice(0,10),url:'',channel:'自选新闻',source:'用户提供 · 未经官方来源核验',...classify(title)};
 upsertNews(n);db.prepare('UPDATE news SET content=?,content_origin=?,article_blocks=NULL WHERE id=?').run(content,'用户粘贴',n.id);res.status(201).json(getNews(n.id));
}));
app.post('/api/news/:id/learn',route(async(req,res)=>{
 const id=req.params.id;let n=ensureNews(id); const cached=getMaterial(id);if(cached)return res.json({status:'done',material:publicMaterial(cached),cached:true});
 if(activeGeneration.has(id))return res.status(202).json({job_id:activeGeneration.get(id),status:'running'});
 if(!aiConfigured())throw Object.assign(new Error('尚未配置 AI 接口密钥。请在 backend/.env 配置后重启服务。'),{status:503});
 if(activeCount>=2)throw Object.assign(new Error('当前学习材料生成任务较多，请稍后重试'),{status:429});
 if(req.body.content!==undefined){const text=String(req.body.content).trim();if(text.length<80||text.length>30000)throw Object.assign(new Error('正文需 80–30000 字'),{status:400});db.prepare('UPDATE news SET content=?,content_origin=?,article_blocks=NULL WHERE id=?').run(text,'用户粘贴',id);}
 cleanJobs();const job_id=randomUUID();jobs.set(job_id,{status:'running',news_id:id,updated:Date.now()});activeGeneration.set(id,job_id);activeCount++;
 void(async()=>{try{n=await readContent(id);const material=await generate(n);db.prepare('INSERT OR REPLACE INTO materials VALUES(?,?,?)').run(id,JSON.stringify(material),material.generated_at);jobs.set(job_id,{status:'done',news_id:id,updated:Date.now()});}catch(e){jobs.set(job_id,{status:'failed',news_id:id,error:e.message,updated:Date.now()});}finally{activeGeneration.delete(id);activeCount--;}})();
 res.status(202).json({job_id,status:'running'});
}));
app.get('/api/jobs/:id',route(async(req,res)=>{const job=jobs.get(req.params.id);if(!job)throw Object.assign(new Error('任务已过期，请重新打开学习材料'),{status:404});res.json({...job,material:job.status==='done'?publicMaterial(getMaterial(job.news_id)):undefined});}));
app.post('/api/quiz/:id',route(async(req,res)=>{
 const learner_id=learner(req);const material=getMaterial(req.params.id);if(!material)throw Object.assign(new Error('请先生成学习材料'),{status:404});
 const result=gradeQuiz(material.quiz,req.body.answers);const id=randomUUID(),created_at=new Date().toISOString();
 const report={...result,id,news_id:req.params.id,title:ensureNews(req.params.id).title,created_at};db.prepare('INSERT INTO reports VALUES(?,?,?,?,?)').run(id,req.params.id,learner_id,JSON.stringify(report),created_at);res.json(report);
}));
app.get('/api/reports',route(async(req,res)=>{const learner_id=learner(req);res.json(db.prepare('SELECT payload FROM reports WHERE learner_id=? ORDER BY created_at DESC LIMIT 100').all(learner_id).map(r=>JSON.parse(r.payload)));}));
app.use('/api',(_req,res)=>res.status(404).json({error:'接口不存在'}));
app.use(express.static(resolve('../frontend/dist')));
app.get('*',(_req,res)=>res.sendFile(resolve('../frontend/dist/index.html')));
app.use((error,_req,res,_next)=>{res.status(error.status||500).json({error:error.type==='entity.too.large'?'上传内容过大，PDF 文件不能超过 10 MB':error.status?error.message:'服务处理失败，请稍后重试'});});
const port=Number(process.env.PORT||process.env.PUBLISHING_PORT||8011);
app.listen(port,process.env.HOST||'127.0.0.1',()=>{console.log(`出版动态智学 API: http://localhost:${port}`);void syncNews().catch(()=>{});});
const timer=setInterval(()=>void syncNews().catch(()=>{}),30*60*1000);timer.unref();

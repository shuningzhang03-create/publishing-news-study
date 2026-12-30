import test from 'node:test';
import { passwordHash } from '../src/auth.js';
import { makePdf } from './fixtures/pdf.js';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as pause } from 'node:timers/promises';
const cwd=fileURLToPath(new URL('../',import.meta.url));

test('隔离集成：生成、缓存、答案隐藏、服务端评分、学习记录隔离与错误反馈',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'publishing-test-'));
 const db=new DatabaseSync(join(dir,'publishing.sqlite'));
 db.exec('CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
 db.prepare('INSERT INTO meta VALUES(?,?)').run('sync',JSON.stringify({last_attempt:new Date().toISOString(),status:'success'}));db.close();
 let calls=0;
 const mockMaterial={event_summary:'集成测试数据，非真实新闻分析',key_facts:['测试事实'],concepts:[{name:'融合出版',simple_explanation:'测试解释',news_context:'测试关联',common_misunderstanding:'测试误区'}],logic_chain:['测试逻辑'],course_mapping:[{course:'数字出版',chapter:'测试主题',knowledge_points:['融合出版']}],impact_analysis:[{subject:'测试主体',impact:'测试影响'}],fact_analysis:[{type:'事实',content:'测试内容',evidence:'Publishing'}],discussion_questions:['测试讨论问题'],quiz:Array.from({length:5},(_,i)=>({question:`测试知识点${i+1}`,options:['第一选项','第二选项','第三选项','第四选项'],answer:i===4?'B':'A',explanation:'测试解析',knowledge_point:i===4?'版权保护':'数字出版'}))};
 const mock=createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;calls++;if(req.url.startsWith('/v1/chat/completions')){const body=JSON.parse(raw);assert.ok(body.messages[0].content.includes('出版'));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(mockMaterial)}}],usage:{total_tokens:12}}));}else{res.statusCode=404;res.end();}});
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 const port=18000+Math.floor(Math.random()*10000);
 const child=spawn(process.execPath,['src/server.js'],{cwd,env:{...process.env,AI_ENV_FILE:join(dir,'absent.env'),DATA_DIR:dir,PUBLISHING_PORT:String(port),HOST:'127.0.0.1',AUTH_PASSWORD_HASH:await passwordHash('test-access-password'),COOKIE_SECURE:'false',NODE_ENV:'test',AIHUBMIX_API_KEY:'test-only-placeholder',AIHUBMIX_BASE_URL:`http://127.0.0.1:${mock.address().port}/v1`},stdio:'pipe'});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 const base=`http://127.0.0.1:${port}/api`;
 let cookie='';
 const request=async(path,body,learner='test-learner-00001')=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-Learner-ID':learner,Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 try{
  let online=false;for(let i=0;i<60;i++){try{const r=await request('/health');if(r.status===200){online=true;break;}}catch{}await pause(100);}assert.ok(online,output);
  const page=await fetch(`http://127.0.0.1:${port}/`,{redirect:'manual'});assert.equal(page.status,302);assert.equal(page.headers.get('location'),'/login');
  for(const path of ['/news','/status','/reports','/jobs/test'])assert.equal((await request(path)).status,401);
  for(const path of ['/custom','/custom/pdf','/custom/preview','/sync','/history','/news/test/learn'])assert.equal((await request(path,{})).status,401);
  assert.equal((await request('/auth/login',{password:'wrong'})).status,401);
  const login=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'test-access-password'})});
  assert.equal(login.status,200);const setCookie=login.headers.get('set-cookie');assert.match(setCookie,/HttpOnly/);assert.match(setCookie,/SameSite=Strict/);cookie=setCookie.split(';')[0];
  assert.equal((await request('/custom/preview',{url:'http://127.0.0.1/'})).status,422);
  assert.equal((await request('/custom',{import_id:'expired'})).status,400);
  const invalid=await request('/custom',{title:'短',content:'短'});assert.equal(invalid.status,400);
  const uploaded=await fetch(base+'/custom/pdf?filename='+encodeURIComponent('出版课程测试.pdf'),{method:'POST',headers:{'Content-Type':'application/pdf','X-Learner-ID':'test-learner-00001',Cookie:cookie},body:makePdf()});
  assert.equal(uploaded.status,200);const pdf=await uploaded.json();assert.equal(pdf.page_count,1);
  assert.equal((await request('/custom',{import_id:pdf.import_id},'test-other-learner-00002')).status,400);
  const created=await request('/custom',{import_id:pdf.import_id});
  assert.equal(created.data.content_origin,'用户上传 PDF');assert.match(created.data.content,/Publishing/);
  assert.equal((await request('/custom',{import_id:pdf.import_id})).status,400);
  const invalidPdf=await fetch(base+'/custom/pdf',{method:'POST',headers:{'Content-Type':'application/pdf','X-Learner-ID':'test-learner-00001',Cookie:cookie},body:'not a pdf'});assert.equal(invalidPdf.status,422);
  assert.equal(created.status,201);const id=created.data.id;
  const job=await request(`/news/${id}/learn`,{});assert.equal(job.status,202);
  let done;for(let i=0;i<50;i++){done=await request('/jobs/'+job.data.job_id);if(done.data.status!=='running')break;await pause(100);}
  assert.equal(done.data.status,'done');assert.equal(done.data.material.quiz.length,5);assert.equal(done.data.material.quiz[0].answer,undefined);assert.equal(done.data.material.quiz[0].explanation,undefined);assert.equal(done.data.material.fact_analysis[0].evidence_verified,true);
  const cache=await request(`/news/${id}/learn`,{});assert.equal(cache.data.cached,true);assert.equal(calls,1);
  const failedAnswers=await request('/quiz/'+id,{answers:['A']});assert.equal(failedAnswers.status,400);
  const score=await request('/quiz/'+id,{answers:['A','A','A','A','A'],quiz:[{answer:'A'}]});assert.equal(score.data.score,80);assert.deepEqual(score.data.weak_points,['版权保护']);
  assert.equal((await request('/reports')).data.length,1);assert.equal((await request('/reports',undefined,'test-other-learner-00002')).data.length,0);
  assert.equal((await request('/news?ready=true')).data.total,1);
  const denied=await fetch(base+'/sync',{method:'POST',headers:{Origin:'https://untrusted.example','Content-Type':'application/json'},body:'{}'});assert.equal(denied.status,403);
  assert.equal((await request('/news/nonexistent')).status,404);
  mock.closeAllConnections();await new Promise(r=>mock.close(r));
  const second=await request('/custom',{title:'验证模型失败时的正确反馈',content:'课程学习测试材料不属于真实模型生成，必须展示接口失败。'.repeat(8)});
  const failJob=await request(`/news/${second.data.id}/learn`,{});
  let failure;for(let i=0;i<50;i++){failure=await request('/jobs/'+failJob.data.job_id);if(failure.data.status!=='running')break;await pause(100);}assert.equal(failure.data.status,'failed');assert.match(failure.data.error,/暂不可用/);
  assert.equal((await request('/news/'+second.data.id)).data.material,null);
  assert.equal((await request('/auth/logout',{})).status,200);assert.equal((await request('/status')).status,401);
  for(let i=0;i<5;i++)assert.equal((await request('/auth/login',{password:'wrong'})).status,401);
  assert.equal((await request('/auth/login',{password:'test-access-password'})).status,429);

 }finally{child.kill('SIGTERM');await new Promise(r=>child.once('exit',r));mock.closeAllConnections();mock.close();await rm(dir,{recursive:true,force:true});}
});

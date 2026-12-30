import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import * as cheerio from 'cheerio';
import { parseArticle } from './nppa.js';
const fail=message=>Object.assign(new Error(message),{status:422});
export function publicAddress(address){
 if(isIP(address)===4){const [a,b,c]=address.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||(b===88&&c===99)))||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));}
 if(isIP(address)===6){const first=parseInt(address.split(':')[0],16);return first>=0x2000&&first<=0x3fff&&!/^200[12]:/i.test(address)&&!/^2001:0?db8:/i.test(address);}
 return false;
}
export function sourceUrl(value){
 let u;try{u=new URL(value);}catch{throw fail('请粘贴完整的 http:// 或 https:// 新闻链接');}
 const host=u.hostname.replace(/^\[|\]$/g,'');
 if(value.length>2048||!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port||host==='localhost'||/\.(localhost|local|internal)$/.test(host)||(isIP(host)&&!publicAddress(host)))throw fail('仅支持公开网站的标准 HTTP/HTTPS 新闻链接');
 u.hash='';return u;
}
export async function resolveSource(value,resolver=lookup){
 const url=sourceUrl(value),host=url.hostname.replace(/^\[|\]$/g,'');
 const addresses=isIP(host)?[{address:host,family:isIP(host)}]:await resolver(host,{all:true,verbatim:true});
 if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw fail('此链接不是可读取的公开网站地址');
 return {url,address:addresses[0]};
}
async function fetchPage(value,signal){
 const {url,address}=await resolveSource(value);
 return new Promise((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).get(url,{agent:false,signal,lookup:(_host,opts,cb)=>opts.all?cb(null,[address]):cb(null,address.address,address.family),headers:{'User-Agent':'Mozilla/5.0 (compatible; PublishingStudy/1.0)','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'identity'}},res=>{
   if([301,302,303,307,308].includes(res.statusCode)){res.resume();resolve({redirect:res.headers.location,base:url.href});return;}
   if(res.statusCode!==200){res.resume();reject(fail(`来源网站暂时无法读取（${res.statusCode}），可改用粘贴正文`));return;}
   if(!/text\/html|application\/xhtml\+xml/i.test(res.headers['content-type']||'')||(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')){res.resume();reject(fail('该链接不是可读取的新闻网页，请粘贴文章页面链接或正文'));return;}
   const chunks=[];let size=0;
   res.on('data',chunk=>{size+=chunk.length;if(size>3_000_000){res.destroy(fail('网页内容过大，请改用粘贴正文'));return;}chunks.push(chunk);});
   res.on('error',reject);res.on('end',()=>{const bytes=Buffer.concat(chunks);const charset=(res.headers['content-type']||'').match(/charset=["']?([\w-]+)/i)?.[1]||bytes.subarray(0,4096).toString().match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]||'utf-8';try{resolve({html:new TextDecoder(charset).decode(bytes),url:url.href});}catch{reject(fail('网页编码无法识别，请改用粘贴正文'));}});
  });req.on('error',reject);
 });
}
export function extractSource(html,url){
 const $=cheerio.load(html);
 if(new URL(url).hostname==='www.nppa.gov.cn'){
  try{return {...parseArticle(html,url),url,source:'国家新闻出版署'};}catch{}
 }
 const title=($('meta[property="og:title"]').attr('content')||$('meta[name="ArticleTitle"]').attr('content')||$('h1').first().text()||$('title').text()).trim().slice(0,200);
 $('script,style,iframe,nav,footer,header,form,aside,noscript,.comments,.related,[hidden]').remove();
 const selectors=['#js_content','[itemprop="articleBody"]','.trs_editor_view','.TRS_Editor','.TRS_UEDITOR','.article-content','.article_content','#articleContent','.article-body','.news-content','article','main'];
 let content='';
 for(const selector of selectors){const root=$(selector).first().clone();root.find('br').replaceWith('\n');root.find('p,div,section,h2,h3,li').append('\n');const text=root.text().replace(/[\t \u00a0]+/g,' ').replace(/\n\s*\n+/g,'\n\n').trim();if(text.length>=80){content=text;break;}}
 if(title.length<4||content.length<80)throw fail('未能提取完整新闻正文。该页面可能需要登录、动态加载或限制读取，请改用“粘贴正文”');
 if(content.length>30000)throw fail('正文超过 30000 字，请改用粘贴正文并选取所需内容');
 const rawDate=$('meta[property="article:published_time"],meta[name="PubDate"]').first().attr('content')||$('time').first().attr('datetime')||'';
 return {title,content,url,date:rawDate.match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',source:new URL(url).hostname,content_origin:'来源网页',article_blocks:content.split(/\n+/).map(text=>[{text}])};
}
export async function readSource(value){
 const signal=AbortSignal.timeout(25000);let url=value;
 try{for(let i=0;i<4;i++){const page=await fetchPage(url,signal);if(page.redirect){url=new URL(page.redirect,page.base).href;continue;}if(!page.html)throw fail('来源网页跳转无效');return extractSource(page.html,page.url);}throw fail('来源网页跳转过多，请使用最终文章链接');}
 catch(e){if(e.status)throw e;throw fail('来源网站连接失败或超时，请稍后重试，或改用粘贴正文');}
}

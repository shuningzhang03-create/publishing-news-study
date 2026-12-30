import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import { classify } from './domain.js';
export const CHANNELS=[{id:'tt',name:'头条'},{id:'ywxx',name:'要闻信息'},{id:'tzgs',name:'通知公示'},{id:'ywdt',name:'业务动态'},{id:'dfgz',name:'地方工作'}];
export const SOURCE='https://www.nppa.gov.cn/xxfb/tt/';
export function officialUrl(value, base=SOURCE) {
  const url=new URL(value,base);
  if(url.protocol!=='https:' || url.hostname!=='www.nppa.gov.cn' || url.port || url.username || url.password || !url.pathname.startsWith('/xxfb/')) throw new Error('仅支持国家新闻出版署信息发布栏目原文');
  url.hash=''; return url.href;
}
export async function download(url) {
  const response=await fetch(officialUrl(url), {signal:AbortSignal.timeout(20000),redirect:'error',headers:{'User-Agent':'PublishingStudy/1.0 (educational news reader)','Accept':'text/html'}});
  if(!response.ok) throw new Error(`官方来源暂时无法访问（${response.status}）`);
  const html=await response.text();
  if(html.length>3_000_000) throw new Error('页面内容过大');
  return html;
}
export function parseList(html,channel) {
  const $=cheerio.load(html), items=[];
  $('.m2nrul li').each((_,li)=>{
    const node=$(li); let anchor=node.find('a').first();
    const script=node.find('script').text();
    const embedded=script.match(/var\s+_docTitle\s*=\s*(['"])([\s\S]*?)\1\s*;/);
    let title=anchor.clone().find('script').remove().end().text().trim();
    let href=anchor.attr('href');
    if(embedded) { const fragment=cheerio.load(embedded[2]); const a=fragment('a').first(); title=a.text().trim()||fragment.text().trim(); href=a.attr('href')||href; }
    const date=node.find('span').text().match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if(!title||!href||!date) return;
    try {
      const url=officialUrl(href,`https://www.nppa.gov.cn/xxfb/${channel.id}/`);
      items.push({id:createHash('sha256').update(url).digest('hex').slice(0,20),title,date,url,channel:channel.name,source:'国家新闻出版署',...classify(title)});
    } catch { /* Unsupported external link is not fetched. */ }
  });
  return [...new Map(items.map(i=>[i.id,i])).values()];
}
export function parseArticle(html, articleUrl) {
  const $=cheerio.load(html);
  const title=$('meta[name="ArticleTitle"]').attr('content')||$('h1').first().text();
  const date=$('meta[name="PubDate"]').attr('content')||'';
  const root=$('.trs_editor_view, .TRS_Editor, .TRS_UEDITOR').first().clone();
  root.find('script,style,iframe').remove();
  // Keep structured text/link segments instead of rendering untrusted source HTML.
  const blocks=[];
  const paragraphNodes=root.find('p').toArray();
  for(const paragraph of paragraphNodes.length?paragraphNodes:root.toArray()) {
    const segments=[];
    function visit(node) {
      if(node.type==='text') { segments.push({text:(node.data||'').replace(/\s+/g,' ')}); return; }
      if(node.name==='a' && articleUrl) {
        const text=$(node).text().replace(/\s+/g,' ');
        let href;
        try {
          const raw=$(node).attr('href');
          if(raw && raw.trim()) {
            const url=new URL(raw,articleUrl);
            if(url.protocol==='https:' && url.hostname==='www.nppa.gov.cn' && !url.port && !url.username && !url.password) href=url.href;
          }
        } catch { /* Invalid URLs stay ordinary text. */ }
        segments.push(href?{text,href}:{text}); return;
      }
      if(node.name==='br') segments.push({text:'\n'});
      for(const child of node.children||[]) visit(child);
    }
    visit(paragraph);
    if(segments.map(s=>s.text).join('').trim()) blocks.push(segments);
  }
  const paragraphs=root.find('p').map((_,p)=>$(p).text().replace(/\s+/g,' ').trim()).get().filter(Boolean);
  const content=paragraphs.length?paragraphs.join('\n\n'):root.text().trim();
  if(content.length<80) throw new Error('未能读取足够的正文。请打开官方原文，或手动粘贴正文。');
  return {title:title.trim(),date,content,article_blocks:blocks,content_origin:'官方原文'};
}

export function listPageUrl(channel,index=0){
 if(!CHANNELS.some(c=>c.id===channel.id)||!Number.isInteger(index)||index<0)throw new Error('无效栏目页码');
 return `https://www.nppa.gov.cn/xxfb/${channel.id}/${index?`index_${index}.html`:''}`;
}
export function listPageCount(html){
 const count=Number(html.match(/var\s+_pageCount\s*=\s*(\d+)/)?.[1]);
 if(!Number.isInteger(count)||count<1||count>10000)throw new Error('无法识别官网分页，历史同步已暂停');
 return count;
}

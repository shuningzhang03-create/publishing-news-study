import { CHANNELS,download,parseList,listPageUrl,listPageCount } from './nppa.js';
// Persist each completed page. Failed pages keep their cursor for the next retry.
export async function collectHistory({getMeta,setMeta,upsertNews,fetchPage=download,batch=3}){
 const state=getMeta('history',{channels:{}});state.channels||={};state.errors=[];let fetched=0;
 const deadline=Date.now()+45000;
 for(const channel of CHANNELS){
  const progress=state.channels[channel.id]||{next:0,total:null};
  try{
   for(let i=0;i<batch&&Date.now()<deadline;i++){
    if(progress.total!==null&&progress.next>=progress.total)break;
    const html=await fetchPage(listPageUrl(channel,progress.next));
    const total=listPageCount(html),items=parseList(html,channel);
    if(!items.length)throw new Error('页面未找到新闻，未推进历史页码');
    items.forEach(upsertNews);fetched+=items.length;
    progress.next++;progress.total=total;state.channels[channel.id]=progress;
    setMeta('history',state);
   }
  }catch(e){state.errors.push({channel:channel.name,message:e.message});}
 }
 state.complete=CHANNELS.every(c=>state.channels[c.id]?.total&&state.channels[c.id].next>=state.channels[c.id].total);
 state.updated_at=new Date().toISOString();state.fetched=fetched;setMeta('history',state);return state;
}

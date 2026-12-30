import { Worker } from 'node:worker_threads';
const invalid=message=>Object.assign(new Error(message),{status:422});
export async function readPdf(bytes,filename='上传文档.pdf'){
 if(!Buffer.isBuffer(bytes)||bytes.length<8||!bytes.subarray(0,1024).includes(Buffer.from('%PDF-')))throw invalid('请选择有效的 PDF 文件，不能仅修改文件扩展名');
 if(bytes.length>10*1024*1024)throw invalid('PDF 不能超过 10 MB');
 const parsed=await new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./pdfWorker.js',import.meta.url),{workerData:new Uint8Array(bytes),resourceLimits:{maxOldGenerationSizeMb:192},stdout:true,stderr:true});
  worker.stdout.resume();worker.stderr.resume();
  let finished=false;
  const finish=(error,value)=>{if(finished)return;finished=true;clearTimeout(timer);void worker.terminate();error?reject(error):resolve(value);};
  const timer=setTimeout(()=>finish(invalid('PDF 读取超时，请拆分文件后再上传')),25000);
  worker.once('message',result=>result.error?finish(invalid(result.error)):finish(null,result));
  worker.once('error',()=>finish(invalid('PDF 无法读取，请确认文件未损坏或尝试较小的文件')));
  worker.once('exit',()=>{if(!finished)finish(invalid('PDF 读取中断，请尝试较小的文件'));});
 });
 const cleanName=String(filename).split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f]/g,'').slice(0,180)||'上传文档.pdf';
 const title=cleanName.replace(/\.pdf$/i,'').trim()||'上传的 PDF 文档';
 return {...parsed,title,url:'',date:'',source:'用户上传 PDF · '+cleanName,content_origin:'用户上传 PDF'};
}

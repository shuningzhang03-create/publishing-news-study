import { parentPort,workerData } from 'node:worker_threads';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fileURLToPath } from 'node:url';
let document;
try{
 const base=new URL('../',import.meta.resolve('pdfjs-dist/package.json'));
 // PDF text extraction only: no scripts, form actions, embedded files or remote resources.
 document=await getDocument({data:workerData,isEvalSupported:false,useSystemFonts:true,cMapUrl:fileURLToPath(new URL('pdfjs-dist/cmaps/',base))+'/',cMapPacked:true,standardFontDataUrl:fileURLToPath(new URL('pdfjs-dist/standard_fonts/',base))+'/',verbosity:0}).promise;
 if(document.numPages>100)throw new Error('PDF 超过 100 页，请拆分后上传');
 const article_blocks=[];let length=0;const empty_pages=[];
 for(let i=1;i<=document.numPages;i++){
  const page=await document.getPage(i),text=await page.getTextContent();
  const content=text.items.map(item=>('str' in item?item.str+(item.hasEOL?'\n':' '):'')).join('').replace(/[ \t]+/g,' ').trim();
  if(content.replace(/\s/g,'').length<10){empty_pages.push(i);continue;}
  length+=content.length;
  if(length>30000)throw new Error('提取正文超过 30000 字，请拆分 PDF 后上传');
  article_blocks.push([{text:`第 ${i} 页\n${content}`}]);page.cleanup();
 }
 const content=article_blocks.map(block=>block[0].text).join('\n\n');
 if(length<80)throw new Error('未提取到足够文字。此 PDF 可能是扫描件或图片，请先进行 OCR 文字识别，或切换“粘贴正文”（至少 80 字）');
 parentPort.postMessage({content,article_blocks,page_count:document.numPages,empty_pages});
}catch(error){parentPort.postMessage({error:error.name==='PasswordException'?'此 PDF 受密码保护，请上传无需密码的版本':error.name==='InvalidPDFException'?'PDF 已损坏或格式无效，请重新导出后上传':error.message?.startsWith('PDF ')||error.message?.startsWith('提取正文')||error.message?.startsWith('未提取到')?error.message:'PDF 无法读取，请重新导出为文字型 PDF 后上传'});}
finally{if(document){if(typeof document.destroy==='function')await document.destroy();else await document.cleanup?.();}}

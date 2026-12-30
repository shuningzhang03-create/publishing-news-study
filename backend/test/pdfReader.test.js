import test from 'node:test';
import assert from 'node:assert/strict';
import { readPdf } from '../src/pdfReader.js';
import { makePdf } from './fixtures/pdf.js';
test('PDF 提取多页正文、标注空白页、清理文件名',async()=>{
 const r=await readPdf(makePdf(['Publication news and editorial education. '.repeat(4),'','Digital publishing and copyright studies. '.repeat(4)]),'../出版学习.pdf');
 assert.equal(r.title,'出版学习');assert.equal(r.page_count,3);assert.deepEqual(r.empty_pages,[2]);assert.equal(r.article_blocks.length,2);assert.match(r.content,/第 3 页/);assert.match(r.content,/copyright/);assert.equal(r.url,'');assert.equal(r.content_origin,'用户上传 PDF');
});
test('PDF 拒绝伪装文件、损坏文件、无文字页面、页数和正文超限',async()=>{
 await assert.rejects(readPdf(Buffer.from('not a pdf')),/有效的 PDF/);
 await assert.rejects(readPdf(Buffer.from('%PDF-1.4 broken')),/损坏|无法读取/);
 await assert.rejects(readPdf(makePdf([''])),/OCR/);
 await assert.rejects(readPdf(makePdf(Array(101).fill('test'))),/100 页/);
 await assert.rejects(readPdf(makePdf(Array(20).fill('A'.repeat(2000)))),/30000/);
});

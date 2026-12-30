import test from 'node:test';
import assert from 'node:assert/strict';
import {parseList,parseArticle,officialUrl} from '../src/nppa.js';
import {classify,gradeQuiz,validateMaterial} from '../src/domain.js';

test('官方列表：解析脚本写入的标题、相对链接、日期并去重',()=>{
 const row=`<li><a href="./202612/t20261228_123.html"><script>var _docTitle = '<a href="./202612/t20261228_123.html">出版 &amp; 数字融合发展</a>';document.write(_docTitle);</script></a><span>[2026-12-28]</span></li>`;
 const result=parseList(`<ul class="m2nrul">${row}${row}</ul>`,{id:'ywdt',name:'业务动态'});
 assert.equal(result.length,1);assert.equal(result[0].title,'出版 & 数字融合发展');assert.equal(result[0].url,'https://www.nppa.gov.cn/xxfb/ywdt/202612/t20261228_123.html');assert.equal(result[0].date,'2026-12-28');assert.equal(result[0].category,'数字出版');
});
test('普通列表也能读取；站外链接被跳过',()=>{
 const html=`<ul class="m2nrul"><li><a href="./202612/t1.html">阅读推广活动</a><span>[2026-12-28]</span></li><li><a href="https://example.com/foo">外部新闻</a><span>[2026-12-28]</span></li></ul>`;
 assert.equal(parseList(html,{id:'tt',name:'头条'}).length,1);
});
test('正文限定编辑区，不混入导航或脚本',()=>{
 const p='这是用于正文解析测试的出版新闻内容，讨论课程学习与阅读推广。'.repeat(5);
 const result=parseArticle(`<meta name="ArticleTitle" content="测试标题"><nav>不应出现</nav><div class="trs_editor_view"><p>${p}</p><script>不应出现</script></div>`);
 assert.equal(result.content,p);assert.equal(result.title,'测试标题');assert.throws(()=>parseArticle('<div>只有导航</div>'));
});
test('仅允许指定官方栏目 URL',()=>{
 for(const url of ['http://127.0.0.1/x','https://example.com/xxfb/a','https://www.nppa.gov.cn.evil.test/xxfb/a','https://u:p@www.nppa.gov.cn/xxfb/a','https://www.nppa.gov.cn:444/xxfb/a','https://www.nppa.gov.cn/other'])assert.throws(()=>officialUrl(url));
});
test('课程分类保留无法建立专业联系的新闻',()=>{
 assert.equal(classify('全民阅读推广活动').category,'阅读推广');assert.equal(classify('出版产业发展交流').category,'产业发展');assert.equal(classify('召开国际会议').category,'文化与时政');
});
test('服务端按已存正确答案评分，不接受缺失答案',()=>{
 const quiz=Array.from({length:5},(_,i)=>({question:`题目${i}`,options:['甲甲','乙乙','丙丙','丁丁'],answer:i===4?'B':'A',explanation:'解析',knowledge_point:i===4?'版权保护':'数字出版'}));
 const result=gradeQuiz(quiz,['A','A','A','A','A']);assert.equal(result.score,80);assert.deepEqual(result.weak_points,['版权保护']);assert.equal(result.details[4].answer,'B');assert.throws(()=>gradeQuiz(quiz,['A']));assert.throws(()=>gradeQuiz(quiz,['A','A','A','A','X']));
});
test('不完整或无效 AI 输出不能成为已缓存材料',()=>{
 assert.throws(()=>validateMaterial({},''));
});

test('正文保留官方 PDF 相对链接并过滤不安全链接',()=>{
 const text='出版业发展规划的正文用于检验官方附件链接提取。'.repeat(5);
 const html=`<div class="trs_editor_view"><p>${text}</p><p><a href="./P020260921397882970543.pdf"><span>附件：出版业发展“十五五”规划</span></a></p><p><a href="javascript:alert(1)">危险链接</a><a href="https://outside.example/file.pdf">站外文件</a></p></div>`;
 const result=parseArticle(html,'https://www.nppa.gov.cn/xxfb/tzgs/202609/t20260921_1009173.html');
 assert.equal(result.article_blocks[1][0].href,'https://www.nppa.gov.cn/xxfb/tzgs/202609/P020260921397882970543.pdf');
 assert.equal(result.article_blocks[1][0].text,'附件：出版业发展“十五五”规划');
 assert.ok(result.article_blocks[2].every(s=>!s.href));
 assert.ok(result.content.includes('附件：出版业发展“十五五”规划'));
});

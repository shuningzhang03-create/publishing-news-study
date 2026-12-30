import test from 'node:test';
import assert from 'node:assert/strict';
import { publicAddress,sourceUrl,resolveSource,extractSource } from '../src/sourceReader.js';
test('链接读取只允许公共地址，DNS 混合私网结果也被拒绝',async()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.1.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','::1','::ffff:127.0.0.1','fc00::1','2002:7f00:1::'])assert.equal(publicAddress(ip),false,ip);
 assert.equal(publicAddress('8.8.8.8'),true);
 for(const url of ['file:///etc/passwd','http://localhost/','http://2130706433/','http://[::1]/','https://user:pass@example.com','http://example.com:8080'])assert.throws(()=>sourceUrl(url));
 await assert.rejects(resolveSource('https://example.com',async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]));
 const resolved=await resolveSource('https://example.com',async()=>[{address:'8.8.8.8',family:4}]);assert.equal(resolved.address.address,'8.8.8.8');
});
test('提取公开文章标题和段落，去除脚本导航且不伪造发布日期',()=>{
 const body='出版专业课程将公开新闻与课程知识联系起来，区分事实和学习解读。'.repeat(4);
 const result=extractSource(`<title>测试出版新闻</title><nav>广告导航</nav><article><p>${body}</p><script>恶意脚本</script><p>第二段正文</p></article>`,'https://news.example/article');
 assert.equal(result.title,'测试出版新闻');assert.equal(result.source,'news.example');assert.equal(result.date,'');assert.ok(result.content.includes('第二段正文'));assert.ok(!result.content.includes('恶意脚本'));assert.ok(!result.content.includes('广告导航'));assert.equal(result.content_origin,'来源网页');
 assert.throws(()=>extractSource('<title>需要登录网页</title><main>请登录</main>','https://example.com'));
});

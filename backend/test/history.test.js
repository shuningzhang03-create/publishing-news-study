import test from 'node:test';
import assert from 'node:assert/strict';
import { collectHistory } from '../src/history.js';
import { listPageCount,listPageUrl } from '../src/nppa.js';
test('历史分页按官网页数推进、去重且失败后保留游标重试',async()=>{
 let state,failed=true;const rows=new Map(),seen=[];
 const context={getMeta:()=>state||{channels:{}},setMeta:(_key,value)=>{state=structuredClone(value);},upsertNews:n=>rows.set(n.id,n),batch:1,fetchPage:async url=>{seen.push(url);if(url.includes('/dfgz/')&&failed)throw new Error('模拟连接失败');return `<script>var _pageCount = 2;</script><ul class="m2nrul"><li><a href="./202612/t20261210_1019534.html">以全民阅读涵养城市人文精神</a><span>[2026-12-10]</span></li></ul>`;}};
 await collectHistory(context);assert.equal(state.channels.tt.next,1);assert.equal(state.channels.dfgz,undefined);assert.equal(state.errors.length,1);assert.equal(state.complete,false);
 failed=false;await collectHistory(context);assert.equal(state.channels.tt.next,2);assert.equal(state.channels.dfgz.next,1);assert.ok(seen.includes('https://www.nppa.gov.cn/xxfb/tt/index_1.html'));assert.equal(rows.size,5);
 await collectHistory(context);assert.equal(state.complete,true);assert.equal(rows.size,5);
});
test('分页只使用已接入栏目、有效页码与明确的官方分页数据',()=>{
 assert.equal(listPageCount('var _pageCount = 34;'),34);assert.throws(()=>listPageCount('unknown'));
 assert.throws(()=>listPageUrl({id:'../../'},1));assert.throws(()=>listPageUrl({id:'dfgz'},-1));
});

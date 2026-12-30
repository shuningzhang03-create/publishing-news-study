import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve,dirname } from 'node:path';
const path=resolve(process.env.DATA_DIR||'data','publishing.sqlite');
mkdirSync(dirname(path),{recursive:true});
export const db=new DatabaseSync(path);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS news(id TEXT PRIMARY KEY,title TEXT NOT NULL,date TEXT NOT NULL,url TEXT NOT NULL,channel TEXT NOT NULL,category TEXT NOT NULL,payload TEXT NOT NULL,content TEXT,content_origin TEXT);
CREATE TABLE IF NOT EXISTS materials(news_id TEXT PRIMARY KEY, payload TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,news_id TEXT NOT NULL,learner_id TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);`);
// Migrate existing caches without deleting news, materials or learning reports.
if(!db.prepare('PRAGMA table_info(news)').all().some(c=>c.name==='article_blocks')) db.exec('ALTER TABLE news ADD COLUMN article_blocks TEXT');
export function getMeta(key,fallback=null){const row=db.prepare('SELECT value FROM meta WHERE key=?').get(key);return row?JSON.parse(row.value):fallback;}
export function setMeta(key,value){db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(key,JSON.stringify(value));}
export function upsertNews(n){db.prepare(`INSERT INTO news(id,title,date,url,channel,category,payload) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,date=excluded.date,channel=excluded.channel,category=excluded.category,payload=excluded.payload`).run(n.id,n.title,n.date,n.url,n.channel,n.category,JSON.stringify(n));}
export function getNews(id){const row=db.prepare('SELECT * FROM news WHERE id=?').get(id);return row?{...JSON.parse(row.payload),content:row.content||'',content_origin:row.content_origin||'',article_blocks:row.article_blocks?JSON.parse(row.article_blocks):null}:null;}
export function getMaterial(id){const row=db.prepare('SELECT payload FROM materials WHERE news_id=?').get(id);return row?JSON.parse(row.payload):null;}
export function publicMaterial(m){if(!m)return null;return {...m,quiz:m.quiz.map(({answer,explanation,...q})=>q)};}

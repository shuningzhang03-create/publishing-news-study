import { readFileSync,writeFileSync,chmodSync,existsSync } from 'node:fs';
import { passwordHash } from '../src/auth.js';
import { emitKeypressEvents } from 'node:readline';
async function hidden(prompt){
 process.stdout.write(prompt);emitKeypressEvents(process.stdin);process.stdin.setRawMode(true);process.stdin.resume();
 return new Promise((resolve)=>{let value='';function keypress(text,key){if(key?.ctrl&&key.name==='c'){process.stdin.setRawMode(false);process.exit(1);}if(key?.name==='return'){process.stdin.off('keypress',keypress);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');resolve(value);}else if(key?.name==='backspace'){value=value.slice(0,-1);}else if(text&&!key?.ctrl&&!key?.meta){value+=text;}}process.stdin.on('keypress',keypress);});
}
if(!process.stdin.isTTY)throw new Error('请在本地终端运行此脚本，交互输入密码。');
const password=await hidden('设置网站访问密码（输入不回显）：');
const confirmation=await hidden('再次输入：');
if(password.length<8||password.length>256)throw new Error('密码需 8–256 个字符');
if(password!==confirmation)throw new Error('两次密码不一致，未修改配置');
const file=new URL('../.env',import.meta.url);
let text=existsSync(file)?readFileSync(file,'utf8'):readFileSync(new URL('../.env.example',import.meta.url),'utf8');
text=text.replace(/^AUTH_PASSWORD_HASH=.*\n?/gm,'');text+='\nAUTH_PASSWORD_HASH='+await passwordHash(password)+'\n';
writeFileSync(file,text,{mode:0o600});chmodSync(file,0o600);console.log('访问密码已保存到 backend/.env。请重启网站使其生效。');

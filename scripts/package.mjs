import {readFile,writeFile,readdir} from 'node:fs/promises';
import {deflateRawSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const names=['README.md','AGENTS.md','VALIDATION.md','DYNAMIC_RULES.md','DYNAMIC_COURSES.md','DYNAMIC-STAGE-AUDIT.json','STAGE-VERIFICATION.json','SUPABASE_SETUP.md','THIRD_PARTY_NOTICES.md','package.json','package-lock.json','tsconfig.json','vite.config.mjs','vercel.json','index.html','Jumping-Takashi.html','JUMP-EXACT.html','PLAY.cmd','privacy.html','terms.html','legal.css','favicon.svg','ogp.png','.env.example','.gitignore'];
async function walk(directory){for(const entry of await readdir(path.join(root,directory),{withFileTypes:true})){if(entry.name==='.temp'||entry.name.startsWith('.env'))continue;const name=directory+'/'+entry.name;if(entry.isDirectory())await walk(name);else if(entry.isFile())names.push(name);}}
for(const directory of ['src','tests','scripts','public','dist','supabase'])await walk(directory);
// Small ordinary ZIP archive, written with Node built-ins. No shell or extra
// archive dependency is needed; actual environment files never enter the list.
const table=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes){let n=0xffffffff;for(const byte of bytes)n=(n>>>8)^table[(n^byte)&255];return (n^0xffffffff)>>>0;}
const local=[],central=[];let offset=0;
for(const name of [...new Set(names)].sort()){
 const bytes=await readFile(path.join(root,name)),data=deflateRawSync(bytes),filename=Buffer.from(name),crc=crc32(bytes);
 const header=Buffer.alloc(30);header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(0x800,6);header.writeUInt16LE(8,8);header.writeUInt16LE(0x21,12);header.writeUInt32LE(crc,14);header.writeUInt32LE(data.length,18);header.writeUInt32LE(bytes.length,22);header.writeUInt16LE(filename.length,26);
 const record=Buffer.alloc(46);record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,4);header.copy(record,6,4,30);record.writeUInt32LE(offset,42);
 local.push(header,filename,data);central.push(record,filename);offset+=header.length+filename.length+data.length;
}
const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
const archive=Buffer.concat([...local,directory,end]);
for(const name of ['Jumping-Takashi.zip','JUMP-EXACT.zip'])await writeFile(path.join(root,name),archive);
console.log(`Packaged ${central.length/2} files; environment secrets and Supabase temporary files excluded.`);

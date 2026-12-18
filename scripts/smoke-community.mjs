// Explicit deployment check only. Never imported by the game or its build.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
let local='';try{local=await readFile(new URL('../.env.local',import.meta.url),'utf8');}catch{}
const config=Object.fromEntries(local.split(/\r?\n/).filter(line=>line.startsWith('VITE_SUPABASE_')).map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1).trim().replace(/^['"]|['"]$/g,'')];}));
const url=process.env.VITE_SUPABASE_URL??config.VITE_SUPABASE_URL,key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY??config.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!url||!key||key.startsWith('sb_secret_'))throw Error('Set the public Supabase URL and publishable key in .env.local.');
const origin='https://jumping-takashi.vercel.app',visitor=randomUUID();
const request=body=>fetch(new URL('/functions/v1/course-api',url),{method:'POST',headers:{'content-type':'application/json',apikey:key,origin},body:JSON.stringify({visitor,...body})});
const list=await request({action:'list',query:{search:'',sort:'newest',page:0,limit:2,unplayed:false}});
if(list.status!==200)throw Error('Public list returned HTTP '+list.status);
const result=await list.json();if(!Array.isArray(result.courses)||!Number.isInteger(result.total))throw Error('Unexpected public response.');
const protectedAction=await request({action:'publish'});if(protectedAction.status!==401)throw Error('Unauthenticated publish returned HTTP '+protectedAction.status);
console.log(JSON.stringify({publicList:list.status,unauthenticatedPublish:protectedAction.status,checksPassed:true,dataWritten:false}));

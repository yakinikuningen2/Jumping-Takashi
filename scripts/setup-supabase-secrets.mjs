import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
const target=new URL('../.env.supabase.local',import.meta.url);
try{
 await writeFile(target,`ACTOR_SALT=${randomBytes(32).toString('hex')}\nALLOWED_ORIGINS=https://jumping-takashi.vercel.app,http://localhost:5173,http://127.0.0.1:5173\n`,{flag:'wx',mode:0o600});
 console.log('Created .env.supabase.local (ignored by Git). Upload with the Supabase CLI; never add it to Vite or GitHub.');
}catch(error){if(error.code==='EEXIST')console.log('Kept existing .env.supabase.local.');else throw error;}

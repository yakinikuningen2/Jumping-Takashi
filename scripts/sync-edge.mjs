import {copyFile,mkdir} from 'node:fs/promises';
const target=new URL('../supabase/functions/_shared/',import.meta.url);
await mkdir(target,{recursive:true});
for(const file of ['game.ts','dynamic.ts','course-schema.ts'])await copyFile(new URL('../src/'+file,import.meta.url),new URL(file,target));

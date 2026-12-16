import { build } from 'vite';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {socialMetadata} from './social-meta.mjs';

const projectRoot=fileURLToPath(new URL('../',import.meta.url));
// IIFE output includes Three.js and all game code. Inline CSS and JS eliminate
// file:// module requests, CORS failures, and a runtime dependency on Node/npm.
const result=await build({
  root:projectRoot,configFile:false,publicDir:false,
  build:{write:false,minify:true,cssCodeSplit:false,
    lib:{entry:fileURLToPath(new URL('../src/main.ts',import.meta.url)),name:'JumpingTakashi',formats:['iife'],fileName:'game'},
    rollupOptions:{output:{inlineDynamicImports:true}},
  },
});
const bundles=Array.isArray(result)?result:[result];
if(bundles.some(bundle=>!('output'in bundle)))throw Error('Expected standalone build output.');
const output=bundles.flatMap(bundle=>bundle.output);
const script=output.filter(item=>item.type==='chunk').map(item=>item.code).join('\n');
const css=output.filter(item=>item.type==='asset'&&item.fileName.endsWith('.css')).map(item=>typeof item.source==='string'?item.source:Buffer.from(item.source).toString('utf8')).join('\n').replace(/@import\s+url\([^;]+;/g,'');
if(!script||!css)throw Error('Standalone JS or CSS is missing.');
const license=(await Promise.all(['three','supabase'].map(name=>readFile(new URL(`../public/licenses/${name}-LICENSE.txt`,import.meta.url),'utf8')))).join('\n\n');
const icon=await readFile(new URL('../public/favicon.svg',import.meta.url),'utf8');
const html=`<!doctype html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#e7f4ef"><title>Jumping Takashi</title>
${socialMetadata()}
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(icon)}">
<style>${css.replace(/<\/style/gi,'<\\/style')}</style></head><body>
<div id="app"><p style="padding:40px">Jumping Takashi を起動しています…</p><noscript>JavaScriptを有効にしてください。</noscript></div>
<script>/* Bundled software licenses (Three.js, Supabase):\n${license.replace(/\*\//g,'* /')}\n*/\n${script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
await mkdir(new URL('../dist/',import.meta.url),{recursive:true});
for(const target of ['../ogp.png','../dist/ogp.png'])await copyFile(new URL('../public/ogp.png',import.meta.url),new URL(target,import.meta.url));
// Keep the legal links usable when the standalone HTML is opened directly.
for(const filename of ['privacy.html','terms.html','legal.css','favicon.svg'])await copyFile(new URL(`../public/${filename}`,import.meta.url),new URL(`../${filename}`,import.meta.url));
// Keep existing local-file bookmarks usable with the renamed game.
for(const filename of ['Jumping-Takashi.html','JUMP-EXACT.html']){
  await writeFile(new URL(`../${filename}`,import.meta.url),html);
  await writeFile(new URL(`../dist/${filename}`,import.meta.url),html);
}
console.log(`Standalone HTML ready: Jumping-Takashi.html (${(Buffer.byteLength(html)/1024).toFixed(0)} KiB)`);

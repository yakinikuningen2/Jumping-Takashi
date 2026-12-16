import {describe,it,expect} from 'vitest';
import {readFileSync,existsSync} from 'node:fs';
import {Window} from 'happy-dom';

describe('privacy and terms pages',()=>{
 it.each(['privacy','terms'])('%s has readable static content and working local links',async name=>{
  const source=readFileSync(new URL(`../public/${name}.html`,import.meta.url),'utf8');
  const copy=readFileSync(new URL(`../${name}.html`,import.meta.url),'utf8');expect(copy).toBe(source);
  const window=new Window({url:`file:///C:/Games/${name}.html`});window.document.write(source);
  try{const doc=window.document;expect(doc.querySelector('h1')?.textContent).toBe(name==='privacy'?'プライバシーポリシー':'利用規約');expect(doc.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe('./legal.css');expect(doc.querySelector('nav a')?.getAttribute('href')).toBe('./index.html');expect(doc.querySelector('script')).toBeNull();expect(doc.body.textContent).toContain('Jumping Takashi');expect(doc.querySelector('a[href="https://docs.google.com/forms/d/e/1FAIpQLScdje_hIKYSUIdS4H2OXE95MJBN-4AJRZF2_MDhBhHYu7XjFA/viewform"]')).not.toBeNull();expect(doc.body.textContent).not.toContain('連絡先を確認のうえ設定');}
  finally{await window.happyDOM.close();}
 });
 it('distributes the stylesheet and icon alongside local pages',()=>{for(const file of ['legal.css','favicon.svg']){expect(existsSync(new URL(`../${file}`,import.meta.url))).toBe(true);expect(readFileSync(new URL(`../${file}`,import.meta.url),'utf8')).toBe(readFileSync(new URL(`../public/${file}`,import.meta.url),'utf8'));}});
});

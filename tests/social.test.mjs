import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {Window} from 'happy-dom';
import config from '../vite.config.mjs';
import {replaceSocialMetadata,resolveSiteUrl,socialMetadata,SOCIAL_DESCRIPTION,SOCIAL_TITLE,PUBLIC_SITE_URL} from '../scripts/social-meta.mjs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
describe('static social previews',()=>{
  it('uses an explicit public URL, preserving a subdirectory and removing tracking parameters',()=>{
    expect(resolveSiteUrl({SITE_URL:'https://game.example/jump?utm_source=test#play',VERCEL_PROJECT_PRODUCTION_URL:'other.example'})).toBe('https://game.example/jump/');
    expect(resolveSiteUrl({SITE_URL:'https://game.example/Jumping-Takashi.html'})).toBe('https://game.example/Jumping-Takashi.html');
  });
  it('uses Vercel production domains before preview deployments',()=>{
    expect(resolveSiteUrl({VERCEL_PROJECT_PRODUCTION_URL:'jump.example',VERCEL_URL:'preview.example'})).toBe('https://jump.example/');
    expect(resolveSiteUrl({VERCEL_URL:'preview.example'})).toBe('https://preview.example/');
  });
  it.each(['javascript:alert(1)','file:///private/game','https://user:secret@game.example/','not a URL'])('rejects invalid public URL %s',SITE_URL=>{
    expect(()=>resolveSiteUrl({SITE_URL})).toThrow();
  });
  it('uses the user-provided production domain locally and also supports an unconfigured project',()=>{
    expect(resolveSiteUrl({})).toBe(PUBLIC_SITE_URL);expect(PUBLIC_SITE_URL).toBe('https://jumping-takashi.vercel.app/');
    expect(resolveSiteUrl({},null)).toBeNull();const tags=socialMetadata(null);
    expect(tags).toContain('content="./ogp.png"');expect(tags).not.toContain('og:url');expect(tags).not.toContain('rel="canonical"');
  });
  it('provides complete, crawlable Open Graph and X card metadata without executing scripts',async()=>{
    const window=new Window();
    try{
      window.document.write(`<html><head>${socialMetadata('https://game.example/play/')}</head></html>`);
      const document=window.document,content=key=>document.querySelector(`meta[property="${key}"],meta[name="${key}"]`)?.content;
      expect(content('og:title')).toBe(SOCIAL_TITLE);expect(content('og:site_name')).toBe(SOCIAL_TITLE);
      expect(content('description')).toBe(SOCIAL_DESCRIPTION);expect(content('og:description')).toBe(SOCIAL_DESCRIPTION);
      expect(content('og:type')).toBe('website');expect(content('og:locale')).toBe('ja_JP');
      expect(content('og:url')).toBe('https://game.example/play/');expect(document.querySelector('link[rel="canonical"]').href).toBe('https://game.example/play/');
      expect(content('og:image')).toBe('https://game.example/play/ogp.png');expect(content('og:image:type')).toBe('image/png');
      expect(content('og:image:width')).toBe('1200');expect(content('og:image:height')).toBe('630');expect(content('og:image:alt')).toBeTruthy();
      expect(content('twitter:card')).toBe('summary_large_image');expect(content('twitter:image')).toBe(content('og:image'));expect(content('twitter:title')).toBe(SOCIAL_TITLE);
    }finally{await window.happyDOM.close();}
  });
  it('replaces Vite metadata once and keeps the original launcher working',()=>{
    const plugin=config.plugins.find(plugin=>plugin.name==='jumping-takashi-social-meta');expect(plugin).toBeDefined();
    const rendered=replaceSocialMetadata(source,'https://game.example/');
    expect(rendered.match(/property="og:title"/g)).toHaveLength(1);expect(rendered.match(/name="description"/g)).toHaveLength(1);
    expect(rendered).toContain('content="https://game.example/ogp.png"');expect(rendered).toContain('location.replace');
    expect(()=>replaceSocialMetadata('<html></html>',null)).toThrow('Social metadata block is missing');
  });
  it('delivers the same game metadata in the source and standalone HTML',()=>{
    const standalone=readFileSync(new URL('../Jumping-Takashi.html',import.meta.url),'utf8');
    for(const html of [source,standalone]){
      expect(html).toContain('property="og:title" content="Jumping Takashi"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html.match(/<head>[\s\S]*?<\/head>/)?.[0]).not.toContain('twitter.com/intent');
    }
  });
  it('ships a 1200 by 630 PNG instead of a data URI or SVG social image',()=>{
    const png=readFileSync(new URL('../public/ogp.png',import.meta.url));
    expect([...png.subarray(0,8)]).toEqual([137,80,78,71,13,10,26,10]);expect(png.readUInt32BE(16)).toBe(1200);expect(png.readUInt32BE(20)).toBe(630);
    expect(png.length).toBeLessThan(1_000_000);
  });
});

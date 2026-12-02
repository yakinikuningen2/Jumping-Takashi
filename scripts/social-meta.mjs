export const SOCIAL_TITLE='Jumping Takashi';
export const SOCIAL_DESCRIPTION='ジャンプを先に選んで、ゴールへぴったり着地。ばねやワープを組み合わせて解く3Dジャンプパズル。';
export const SOCIAL_IMAGE_ALT='Jumping Takashi。空中でジャンプする人間キャラクターとゴールの旗。';
export const PUBLIC_SITE_URL='https://jumping-takashi.vercel.app/';

export function resolveSiteUrl(env=process.env,fallback=PUBLIC_SITE_URL){
  const configured=env.SITE_URL?.trim();
  const domain=env.VERCEL_PROJECT_PRODUCTION_URL||env.VERCEL_URL;
  const value=configured||(domain?`https://${domain}`:fallback);
  if(!value)return null;
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('SITE_URL must be a public HTTP(S) URL without credentials.');
  url.search='';url.hash='';
  if(!url.pathname.endsWith('/')&&!url.pathname.split('/').at(-1).includes('.'))url.pathname+='/';
  return url.href;
}

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function socialMetadata(siteUrl=resolveSiteUrl()){
  const image=siteUrl?new URL('ogp.png',siteUrl).href:'./ogp.png';
  const meta=(key,value,name=false)=>`<meta ${name?'name':'property'}="${key}" content="${escape(value)}">`;
  return [
    '<!-- social-meta:start -->',
    meta('description',SOCIAL_DESCRIPTION,true),
    meta('og:type','website'),meta('og:locale','ja_JP'),meta('og:site_name',SOCIAL_TITLE),
    meta('og:title',SOCIAL_TITLE),meta('og:description',SOCIAL_DESCRIPTION),
    ...(siteUrl?[meta('og:url',siteUrl),`<link rel="canonical" href="${escape(siteUrl)}">`]:[]),
    meta('og:image',image),meta('og:image:type','image/png'),
    meta('og:image:width','1200'),meta('og:image:height','630'),meta('og:image:alt',SOCIAL_IMAGE_ALT),
    meta('twitter:card','summary_large_image',true),meta('twitter:title',SOCIAL_TITLE,true),
    meta('twitter:description',SOCIAL_DESCRIPTION,true),meta('twitter:image',image,true),meta('twitter:image:alt',SOCIAL_IMAGE_ALT,true),
    '<!-- social-meta:end -->',
  ].join('\n');
}

export function replaceSocialMetadata(html,siteUrl=resolveSiteUrl()){
  const section=/<!-- social-meta:start -->[\s\S]*?<!-- social-meta:end -->/;
  if(!section.test(html))throw new Error('Social metadata block is missing.');
  return html.replace(section,()=>socialMetadata(siteUrl));
}

import {readFile,writeFile} from 'node:fs/promises';
import {Resvg} from '@resvg/resvg-js';

const icon=await readFile(new URL('../public/favicon.svg',import.meta.url),'utf8');
const illustration=icon.replace(/<svg[^>]*>/,'').replace('</svg>','').replace(/<title>[\s\S]*?<\/title>/,'');
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<title>Jumping Takashi</title>
<defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="#e7f4ef"/><stop offset="1" stop-color="#f5f9e9"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#sky)"/>
<circle cx="1120" cy="20" r="260" fill="#d1e8dc" opacity=".46"/>
<circle cx="1150" cy="620" r="190" fill="#dcecc5" opacity=".45"/>
<path d="M60 545h1080" stroke="#cadfcf" stroke-width="2"/>
<g font-family="Segoe UI,Arial,sans-serif" fill="#214940">
<text x="80" y="128" font-family="Yu Gothic,Meiryo,sans-serif" font-size="25" font-weight="700" letter-spacing="3">3Dジャンプパズル</text>
<text x="74" y="252" font-size="108" font-weight="700" letter-spacing="-4">Jumping</text>
<text x="74" y="366" font-size="108" font-weight="700" letter-spacing="-4">Takashi</text>
<text x="80" y="444" font-family="Yu Gothic,Meiryo,sans-serif" font-size="31" font-weight="600">選んで、跳んで、ぴったり着地。</text>
<text x="80" y="584" font-family="Yu Gothic,Meiryo,sans-serif" font-size="22" fill="#597c6c">ブラウザで遊べる思考パズル</text>
</g>
<rect x="760" y="149" width="352" height="352" rx="88" fill="#bcd3c3" opacity=".55"/>
<g transform="translate(752 132) scale(5.5)">${illustration}</g>
</svg>`;
const renderer=new Resvg(svg,{font:{loadSystemFonts:true,defaultFontFamily:'Yu Gothic',sansSerifFamily:'Yu Gothic'},languages:['ja','en']});
const png=renderer.render().asPng();
await writeFile(new URL('../public/ogp.svg',import.meta.url),svg);
await writeFile(new URL('../public/ogp.png',import.meta.url),png);
console.log(`OGP image ready: 1200 × 630 (${Math.round(png.length/1024)} KiB)`);

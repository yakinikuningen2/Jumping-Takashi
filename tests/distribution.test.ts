import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Window, type HTMLButtonElement, type HTMLElement, type HTMLDialogElement,type HTMLInputElement,type HTMLSelectElement } from 'happy-dom';
import { freshSave, SAVE_KEY } from '../src/save';
import { initialState, jump, solve, type Stage } from '../src/game';
import { STAGES } from '../src/stages';
import {STAGE_ORDER,stageLabel,stageAccessibleName} from '../src/config';
import {DRAFT_KEY} from '../src/course-drafts';

const html=readFileSync(new URL('../Jumping-Takashi.html',import.meta.url),'utf8');
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const windows:Window[]=[];
const clearedBefore=(id:number)=>STAGE_ORDER.slice(0,STAGE_ORDER.indexOf(id));
function selectPage(doc:Window['document'],id:number):void {
 const target=Math.floor(STAGE_ORDER.indexOf(id)/10),text=doc.querySelector('.page-navigation span')!.textContent!;let page=Number(text.split('/')[0])-1;
 while(page<target){doc.querySelector<HTMLButtonElement>('#stage-next')!.click();page++;}
 while(page>target){doc.querySelector<HTMLButtonElement>('#stage-prev')!.click();page--;}
}
function routeUsing(stage:Stage,choice:number):number[] {
  let states=[initialState()];
  for(const turn of stage.turns)states=states.flatMap(state=>turn.map((_,index)=>jump(stage,state,index))).filter(state=>state.status!=='failed');
  const winner=states.find(state=>state.status==='clear'&&state.history.some(step=>step.choice===choice));
  if(!winner)throw Error(`No route uses choice ${choice} in stage ${stage.id}`);
  return winner.history.map(step=>step.choice);
}
function launch(url='file:///C:/Games/Jumping-Takashi.html',cleared:number[]=[],viewport:[number,number]=[1024,768]):Window {
  const window=new Window({url,width:viewport[0],height:viewport[1],settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true,enableCSSFileLoading:false,suppressInsecureJavaScriptEnvironmentWarning:true}});
  windows.push(window);
  Object.defineProperty(window,'structuredClone',{value:structuredClone});
  window.fetch=vi.fn(async()=>{throw Error('Supabase is offline');}) as typeof window.fetch;
  if(cleared.length){const data=freshSave();data.cleared=cleared;window.localStorage.setItem(SAVE_KEY,JSON.stringify(data));}
  window.document.write(html.replace(/<script>[\s\S]*?<\/script>/g,''));
  const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if(!script)throw Error('No standalone script');
  window.eval(script);
  return window;
}
afterEach(async()=>{for(const window of windows.splice(0))await window.happyDOM.close();});
describe('the delivered HTML, without a development server',()=>{
  it.each(STAGES.slice(60).map((stage,index)=>[stage.id,stage,index%2===0?320:1366,index%2===0?568:768] as const))('plays new official stage %i from stage selection',async(id,stage,width,height)=>{
    const window=launch('http://127.0.0.1:5173/',[],[width,height]),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#stages')!.click();selectPage(doc,id);doc.querySelector<HTMLButtonElement>(`[data-stage="${id}"]`)!.click();
    expect(doc.querySelector('.stage-stat b')?.textContent).toBe(String(id-10));expect(doc.querySelector<HTMLElement>('#dynamic-info')!.hidden).toBe(false);
    const plan=solve(stage)!;plan.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3500}).toBe('STAGE CLEAR');
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).cleared).toContain(id);expect(window.fetch).not.toHaveBeenCalled();
    if(id===105){expect(doc.querySelector<HTMLButtonElement>('#next-play-stage')!.disabled).toBe(false);doc.querySelector<HTMLButtonElement>('#next-stage')!.click();expect(doc.querySelector('.stage-stat b')?.textContent).toBe('EX 1');doc.querySelector<HTMLButtonElement>('#previous-stage')!.click();expect(doc.querySelector('.stage-stat b')?.textContent).toBe('95');}
  });
  it('edits a dynamic course locally and plays it with its rule overview',async()=>{
    const window=launch('http://127.0.0.1:5173/'),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#create-course')!.click();doc.querySelector<HTMLButtonElement>('[data-editor-tab="4"]')!.click();
    doc.querySelector<HTMLInputElement>('#dynamic-position')!.value='2';doc.querySelector<HTMLButtonElement>('#dynamic-add')!.click();
    await expect.poll(()=>doc.querySelector('#hub-message')?.textContent).not.toContain('正しくありません');
    doc.querySelector<HTMLButtonElement>('#draft-save')!.click();await expect.poll(()=>window.localStorage.getItem(DRAFT_KEY)).toContain('"schemaVersion":2');
    doc.querySelector<HTMLButtonElement>('#test-course')!.click();await expect.poll(()=>doc.querySelector('.stage-stat b')?.textContent).toBe('テスト');
    expect(doc.querySelector<HTMLElement>('#dynamic-info')!.hidden).toBe(false);doc.querySelector<HTMLButtonElement>('#dynamic-info')!.click();expect(doc.querySelector('#dialog-title')?.textContent).toBe('仕掛けの動き');expect(doc.querySelector('#dialog-content')?.textContent).toContain('着地後に崩壊');doc.querySelector<HTMLButtonElement>('#close-dialog')!.click();
    for(const choice of [1,0,1])doc.querySelector<HTMLButtonElement>('#jump-'+choice)!.click();await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('COURSE CLEAR');expect(window.fetch).not.toHaveBeenCalled();
  });
  it.each([[1366,768],[390,844],[320,568],[844,390]] as [number,number][])('shows legal links on the title at %i × %i',(width,height)=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[],[width,height]),doc=window.document;
    const footer=doc.querySelector<HTMLElement>('#footer')!;
    expect(footer.hidden).toBe(false);
    expect([...footer.querySelectorAll('a')].map(a=>[a.textContent,a.getAttribute('href')])).toEqual([['プライバシーポリシー','./privacy.html'],['利用規約','./terms.html'],['お問い合わせ','https://docs.google.com/forms/d/e/1FAIpQLScdje_hIKYSUIdS4H2OXE95MJBN-4AJRZF2_MDhBhHYu7XjFA/viewform']]);
    expect(window.getComputedStyle(footer.querySelector('nav')!).display).not.toBe('none');
    expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
  });
  it.each([[1366,768],[390,844],[320,568],[844,390]] as [number,number][])('keeps official play and local editing offline at %s × %s',async(width,height)=>{
    const window=launch('http://127.0.0.1:5173/',[],[width,height]),doc=window.document;
    expect([...doc.querySelectorAll('.course-title-actions button')].map(b=>b.textContent)).toEqual(['公式コース','コースをつくる','みんなのコース','マイコース']);
    doc.querySelector<HTMLButtonElement>('#start-over')!.click();doc.querySelector<HTMLButtonElement>('#jump-0')!.click();doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');expect(doc.querySelector('#custom-share')).toBeNull();
    doc.querySelector<HTMLButtonElement>('#home')!.click();const saved=window.localStorage.getItem(SAVE_KEY);doc.querySelector<HTMLButtonElement>('#create-course')!.click();
    expect(doc.querySelector<HTMLElement>('#course-hub')!.hidden).toBe(false);expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
    const name=doc.querySelector<HTMLInputElement>('#course-name')!;name.value='Offline course';name.dispatchEvent(new window.Event('change'));
    doc.querySelector<HTMLButtonElement>('#draft-save')!.click();await expect.poll(()=>window.localStorage.getItem(DRAFT_KEY)).toContain('Offline course');
    doc.querySelector<HTMLButtonElement>('#test-course')!.click();await expect.poll(()=>doc.querySelector('.stage-stat b')?.textContent).toBe('テスト');
    for(const choice of [1,0,1])doc.querySelector<HTMLButtonElement>('#jump-'+choice)!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('COURSE CLEAR');
    doc.querySelector<HTMLButtonElement>('#custom-back')!.click();await expect.poll(()=>doc.querySelector('#editor-body')?.textContent).toContain('クリア済み');
    expect(doc.querySelector<HTMLButtonElement>('#publish-course')!.disabled).toBe(false);expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);expect(window.fetch).not.toHaveBeenCalled();
    doc.querySelector<HTMLButtonElement>('[data-editor-tab="0"]')!.click();const changed=doc.querySelector<HTMLInputElement>('#course-name')!;changed.value='Changed';changed.dispatchEvent(new window.Event('change'));
    doc.querySelector<HTMLButtonElement>('[data-editor-tab="3"]')!.click();expect(doc.querySelector<HTMLButtonElement>('#publish-course')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#hub-mine')!.click();await expect.poll(()=>doc.querySelector('[data-edit-draft]')?.textContent).toBe('編集');
  });
  it('places, moves, removes and undoes editor gimmicks using touch-compatible controls',async()=>{
    const window=launch(),doc=window.document;doc.querySelector<HTMLButtonElement>('#create-course')!.click();doc.querySelector<HTMLButtonElement>('[data-editor-tab="2"]')!.click();
    const tool=doc.querySelector<HTMLSelectElement>('#gimmick-tool')!;tool.value='warp';tool.dispatchEvent(new window.Event('change'));
    for(const n of [2,7]){doc.querySelector<HTMLInputElement>('#gimmick-position')!.value=String(n);doc.querySelector<HTMLButtonElement>('#gimmick-apply')!.click();await new Promise(resolve=>setTimeout(resolve,0));}
    expect(doc.querySelector('.selected-objects')?.textContent).toContain('↔ 2');doc.querySelector<HTMLButtonElement>('#gimmick-delete')!.click();await new Promise(resolve=>setTimeout(resolve,0));expect(doc.querySelector('.selected-objects')?.textContent).not.toContain('ワープ');
    doc.querySelector<HTMLButtonElement>('#editor-undo')!.click();await new Promise(resolve=>setTimeout(resolve,0));expect(doc.querySelector('.selected-objects')?.textContent).toContain('↔ 2');
  });
  it('embeds all executable code and CSS without module or network imports',()=>{
    expect(html).toContain('<style>');expect(html).toContain('<script>');
    // Sharing is available for user courses only; official results stay unchanged.
    expect(html).toContain('custom-share');
    expect(html).not.toMatch(/<script[^>]+(?:src=|type="module")|<link[^>]+rel="(?:stylesheet|modulepreload)"|@import\s|from\s*["']three["']/);
    const icon=html.match(/<link rel="icon"[^>]*href="data:image\/svg\+xml,([^"]+)"/)![1];
    expect(decodeURIComponent(icon)).toBe(readFileSync(new URL('../public/favicon.svg',import.meta.url),'utf8'));
  });
  it.each(['file:///C:/Games/Jumping-Takashi.html','http://127.0.0.1:5501/Jumping-Takashi.html'])('starts with a visible and usable title at %s',url=>{
    const window=launch(url);const doc=window.document;
    expect(doc.title).toContain('Jumping Takashi');
    expect(doc.querySelector('#home')!.textContent).toBe('Jumping Takashi');
    expect(doc.querySelector('#title-screen h1')?.textContent).toBe('Jumping Takashi');
    expect(doc.querySelector('#title-screen p')).toBeNull();
    expect(doc.querySelector('#title-screen .eyebrow')).toBeNull();
    expect(doc.querySelector('#play')?.textContent).toContain('続きから');
    // Happy DOM deliberately has no WebGL: rendering failure must keep the UI playable.
    expect(doc.querySelector('.fallback')?.textContent).toContain('現在地 0');
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector<HTMLElement>('#game-ui')!.hidden).toBe(false);
    expect(doc.querySelector('#jump-0')?.textContent).toContain('+1');
    expect(doc.querySelector('#jump-1')?.textContent).toContain('+3');
  });
  it('waits for all choices then flies immediately without a launch button or confirmation',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('#launch')).toBeNull();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    await new Promise(resolve=>setTimeout(resolve,200));
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector('#jump-1')!.textContent).toContain('+5');
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    expect(doc.querySelector('#launch')).toBeNull();
    expect(doc.querySelector('#flight-status')!.textContent).toContain('ジャンプ中');
    expect(doc.body.textContent).not.toContain('回転ジャンプ');
    expect(doc.querySelector<HTMLButtonElement>('#undo')!.disabled).toBe(true);
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('STAGE CLEAR');
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(true);
    expect(doc.querySelector('#next-stage')!.closest('dialog.result-dialog')).not.toBeNull();
  });
  it('flies the entire plan, locks all editing, counts one attempt, and continues to stage 2',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    expect(doc.querySelector('#launch')).toBeNull();
    expect(doc.querySelector<HTMLButtonElement>('#undo')!.disabled).toBe(true);
    expect(doc.querySelector<HTMLButtonElement>('#retry')!.disabled).toBe(true);
    expect(doc.querySelector<HTMLButtonElement>('#previous-stage')!.disabled).toBe(true);
    expect(doc.querySelector<HTMLButtonElement>('#next-play-stage')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#next-play-stage')!.click();expect(doc.querySelector('.stage-stat b')!.textContent).toBe('01');
    const map=doc.querySelector<HTMLElement>('#stage-map')!;
    expect(window.getComputedStyle(map).display).not.toBe('none');
    expect(map.querySelector('.marker-start')).not.toBeNull();
    expect(map.querySelector('.marker-goal')).not.toBeNull();
    expect([...doc.querySelectorAll<HTMLButtonElement>('.plan-choice')].every(button=>button.disabled)).toBe(true);
    doc.querySelector<HTMLButtonElement>('[data-turn="1"][data-choice="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('[data-turn="0"][data-choice="1"]')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('6');
    expect(doc.querySelectorAll('.route-chip')).toHaveLength(2);
    const saved=JSON.parse(window.localStorage.getItem(SAVE_KEY)!);
    expect(saved.attempts[1]).toBe(1);expect(saved.cleared).toContain(1);
    doc.querySelector<HTMLButtonElement>('#next-stage')!.click();
    expect(doc.querySelector('#hud')?.textContent).toContain('02');
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).attempts[2]).toBeUndefined();
  });
  it('edits any choice and undoes the edit before flight without moving the player',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[1]);const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    // Stage 2 has three turns: edit previous choices while the third is unselected.
    doc.querySelector<HTMLButtonElement>('[data-turn="1"][data-choice="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('[data-turn="0"][data-choice="1"]')!.click();
    expect(doc.querySelector('[data-turn="0"][data-choice="1"]')!.getAttribute('aria-pressed')).toBe('true');
    doc.querySelector<HTMLButtonElement>('#undo')!.click();
    expect(doc.querySelector('[data-turn="0"][data-choice="0"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(doc.querySelector('[data-turn="1"][data-choice="1"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
  });
  it.each([[1366,768],[390,844]] as [number,number][])('offers only retry and stage selection after failure at %i × %i',async(width,height)=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[],[width,height]);const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('FAILED');
    expect(doc.querySelector('.result-reason')!.textContent).toBe('届かなかった');
    expect([...doc.querySelectorAll('#dialog-content button')].map(button=>button.textContent)).toEqual(['やり直す','ステージ選択']);
    expect(doc.querySelector('#result-retry')!.getAttribute('aria-label')).toBe('やり直す');
    expect(doc.querySelector('#result-retry')!.getAttribute('title')).toBe('やり直す');
    expect(doc.querySelector('#result-undo')).toBeNull();expect(doc.querySelector('#close-dialog')).toBeNull();
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).attempts[1]).toBe(1);
    expect(doc.querySelector<HTMLButtonElement>('#jump-1')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    expect(doc.querySelector<HTMLButtonElement>('#undo')!.disabled).toBe(true);
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('STAGE CLEAR');
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).attempts[1]).toBe(2);
  });
  it('stops the automatic sequence immediately on a hazardous landing',async()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:10},(_,i)=>i+1));const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('#hud')!.textContent).toContain('11');
    const blockedPlan=[1,1,0,0] as const;
    const withoutHazard={...STAGES[10],hazards:[]};
    expect(blockedPlan.reduce((state,choice)=>jump(withoutHazard,state,choice),initialState()).status).toBe('clear');
    blockedPlan.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('.result-reason')?.textContent).toBe('トゲに当たった');
    await new Promise(resolve=>setTimeout(resolve,200));
    expect(doc.querySelectorAll('.route-chip')).toHaveLength(1);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('3');
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
    solve(STAGES[10])!.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(STAGES[10].goal));
  });
  it('clears the plan on retry and automatically flies after the final keyboard choice',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#retry')!.click();
    expect(doc.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.body.dispatchEvent(new window.KeyboardEvent('keydown',{key:'r',bubbles:true}));
    expect(doc.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
    for(const key of ['a','d'])doc.body.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true}));
    expect(doc.querySelector<HTMLButtonElement>('#undo')!.disabled).toBe(true);
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('STAGE CLEAR');
  });
  it('keeps a compact result screen that can be closed and reopened without another attempt',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    await expect.poll(()=>doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(true);
    expect(doc.querySelector('#result-title')!.textContent).toBe('STAGE CLEAR');
    expect(doc.querySelector('#share')).toBeNull();
    expect(doc.querySelectorAll('.route-chip')).toHaveLength(2);
    expect(doc.querySelector('.result-symbol')).toBeNull();
    doc.querySelector<HTMLButtonElement>('#close-dialog')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    doc.querySelector<HTMLButtonElement>('#show-result')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).attempts[1]).toBe(1);
    doc.querySelector<HTMLButtonElement>('#next-stage')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    expect(doc.querySelector('#hud')!.textContent).toContain('02');
  });
  it.each([1,11,24,26,30,31,35,36,39,40,45,50,53])('shows every object at its coordinate in the permanent diagram for stage %i',id=>{
    const stage=STAGES[id-1],window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const saved=window.localStorage.getItem(SAVE_KEY);
    const diagram=doc.querySelector<HTMLElement>('#stage-map')!;
    expect(window.getComputedStyle(diagram).display).not.toBe('none');
    expect(doc.querySelector('#stage-layout')).toBeNull();
    expect(doc.querySelector('#layout-next')).toBeNull();
    expect(doc.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    const rows=new Map<number,string>();
    for(const point of diagram.querySelectorAll<HTMLElement>('[data-layout-position]')){
      const position=Number(point.dataset.layoutPosition);expect(rows.has(position)).toBe(false);
      expect(point.querySelector('.map-number')!.textContent).toBe(String(position));
      rows.set(position,[...point.querySelectorAll('.map-marker')].map(marker=>marker.getAttribute('aria-label')).join('、'));
    }
    const positions=[0,stage.goal,...stage.hazards,...Object.keys(stage.springs).map(Number),...Object.keys(stage.warps).map(Number),...Object.values(stage.warps),...(stage.key===null?[]:[stage.key])];
    expect([...rows.keys()]).toEqual([...new Set(positions)].sort((a,b)=>a-b));
    const min=Math.min(...positions),max=Math.max(...positions),svg=diagram.querySelector('.map-axis')!;
    const svgWidth=Number(svg.getAttribute('viewBox')!.split(' ')[2]);
    expect([...svg.querySelectorAll('[data-tick-position]')].map(tick=>Number(tick.getAttribute('data-tick-position')))).toEqual(Array.from({length:max-min+1},(_,i)=>min+i));
    for(const anchor of svg.querySelectorAll('[data-map-position]')){
      const position=Number(anchor.getAttribute('data-map-position'));
      const x=Number(anchor.getAttribute('transform')!.match(/translate\(([^ ]+)/)![1]);
      expect(x).toBeCloseTo(24+(position-min)/(max-min)*(svgWidth-48));
      if(stage.hazards.includes(position))expect(anchor.querySelector('.map-hazard-anchor')).not.toBeNull();
    }
    expect(rows.get(0)).toContain('スタート');expect(rows.get(stage.goal)).toContain('ゴール');
    for(const position of stage.hazards)expect(rows.get(position)).toContain('トゲ');
    for(const [position,effect] of Object.entries(stage.springs))expect(rows.get(Number(position))).toContain(`ばね ${effect.kind==='add'?'+':'×'}${effect.value}`);
    for(const [from,to] of Object.entries(stage.warps)){expect(rows.get(Number(from))).toContain(`ワープ ↔ ${to}マス目`);expect(rows.get(to)).toContain(`ワープ ↔ ${from}マス目`);}
    expect(diagram.textContent).not.toMatch(/ダミー|不要|decoy/i);
    if(stage.key!==null)expect(rows.get(stage.key)).toContain('鍵');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
  });
  it.each([[26,1366,768],[28,390,844],[30,390,844],[35,320,568],[44,320,568],[45,844,390],[50,375,667]])('plays the revised mixed stage %i at %i × %i',async(id,width,height)=>{
    const stage=STAGES[id-1],window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id),[width,height]),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelectorAll('.plan-choice')).toHaveLength(stage.turns.length*2);
    const route=solve(stage)!;
    route.slice(0,-1).forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    doc.querySelector<HTMLButtonElement>(`[data-turn="${route.length-1}"][data-choice="${route.at(-1)}"]`)!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelectorAll('.route-chip')).toHaveLength(stage.turns.length);
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).attempts[id]).toBe(1);
    if(id===28||id===44){
      const state=route.reduce((state,choice)=>jump(stage,state,choice),initialState());
      expect(Object.entries(stage.warps).some(([from,to])=>state.history.some(step=>step.landing===Number(from)&&step.destination===to)&&state.history.some(step=>step.landing===to&&step.destination===Number(from)))).toBe(true);
      state.history.forEach((step,index)=>expect(doc.querySelectorAll('.turn-card .landed')[index].textContent).toContain(`→ ${step.destination}`));
    }
    expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
  });
  it('executes a decoy warp normally, then lets the player retry with a safe plan',async()=>{
    const stage=STAGES.find(stage=>stage.decoyWarps?.length)!,from=stage.decoyWarps![0],to=stage.warps[from],warps={...stage.warps};delete warps[from];
    const without={...stage,warps};let states=[initialState()];
    for(const turn of without.turns)states=states.flatMap(state=>turn.map((_,choice)=>jump(without,state,choice))).filter(state=>state.status!=='failed');
    const witness=states.find(state=>state.status==='clear'&&state.history.some(step=>step.landing===from||step.landing===to))!;
    const path=witness.history.map(step=>step.choice),expected=path.reduce((state,choice)=>jump(stage,state,choice),initialState());
    expect(expected.status).toBe('failed');expect(expected.history.some(step=>(step.landing===from&&step.destination===to)||(step.landing===to&&step.destination===from))).toBe(true);
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(stage.id)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    path.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('FAILED');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(expected.position));
    expect(doc.querySelector('#stage-map')!.textContent).not.toMatch(/ダミー|不要|decoy/i);
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    solve(stage)!.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
  });
  it('marks key-required goals as locked, unlocks after collection and relocks on retry',async()=>{
    const stage=STAGES[30],path=solve(stage)!;
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:30},(_,i)=>i+1)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const goal=doc.querySelector<HTMLElement>('.marker-goal')!;
    expect(goal.dataset.goalLock).toBe('locked');expect(goal.getAttribute('aria-label')).toContain('鍵が必要');
    expect(goal.querySelector('svg')).not.toBeNull();
    const axis=doc.querySelector('.map-axis')!.innerHTML;
    doc.querySelector<HTMLButtonElement>(`[data-turn="0"][data-choice="${path[0]}"]`)!.click();
    expect(goal.dataset.goalLock).toBe('locked');
    path.slice(1).forEach((choice,index)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${index+1}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    expect(goal.dataset.goalLock).toBe('unlocked');expect(goal.getAttribute('aria-label')).toContain('解錠済み');
    expect(doc.querySelector('.map-axis')!.innerHTML).toBe(axis);
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    expect(doc.querySelector<HTMLElement>('.marker-goal')!.dataset.goalLock).toBe('locked');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector('#stage-description')).toBeNull();
  });
  it('preserves planning and shows the same static layout after editing choices',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:49},(_,i)=>i+1)),doc=window.document;
    const saved=window.localStorage.getItem(SAVE_KEY);
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    doc.querySelector<HTMLButtonElement>('[data-stage="50"]')!.click();
    const diagram=doc.querySelector('#stage-map')!,original=diagram.innerHTML;
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    expect(diagram.innerHTML).toBe(original);
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(1);
    expect(doc.querySelector('[data-turn="0"][data-choice="1"]')!.getAttribute('aria-pressed')).toBe('true');
    doc.dispatchEvent(new window.KeyboardEvent('keydown',{key:'a'}));
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(2);
    expect(diagram.innerHTML).toBe(original);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
  });
  it('provides large A/B controls and the full choice list without landing hints',()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelectorAll('.plan-choice')).toHaveLength(4);
    expect(doc.querySelectorAll('.jump-buttons .jump-button')).toHaveLength(2);
    expect(doc.querySelectorAll('#jump-0')).toHaveLength(1);
    expect(doc.querySelector('#landing-preview')).toBeNull();
    const choice=doc.querySelector<HTMLButtonElement>('#jump-0')!;
    choice.focus();choice.dispatchEvent(new window.PointerEvent('pointerenter',{pointerType:'mouse'}));choice.click();
    expect(doc.body.textContent).not.toContain('着地予定');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(html).not.toContain('着地予定');
  });
  it('shows remaining goal distance prominently and updates it from actual movement',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('#goal-distance')!.textContent).toBe('6マス');
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    expect(doc.querySelector('#goal-distance')!.textContent).toBe('6マス');
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    expect(doc.querySelector('#goal-distance')!.textContent).toBe('0マス');
    expect(doc.querySelector('.position-stat b')!.textContent).toBe('6');
  });
  it('restarts the current stage and opens stage selection from the result screen',async()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[1]);const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const savedBeforeReset=window.localStorage.getItem(SAVE_KEY);
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    expect(doc.querySelector('#retry')!.textContent).toBe('リセット');
    expect(doc.querySelector('#retry')!.getAttribute('title')).toBe('リセット');
    expect(doc.querySelector('#retry')!.getAttribute('aria-label')).toBe('リセット');
    doc.querySelector<HTMLButtonElement>('#retry')!.click();
    expect(doc.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(doc.querySelector('#hud')!.textContent).toContain('02');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(savedBeforeReset);
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    await expect.poll(()=>doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(true);
    expect(doc.querySelector('#result-retry')!.textContent).toBe('リセット');
    expect(doc.querySelector('#result-retry')!.getAttribute('aria-label')).toBe('リセット');
    expect(doc.querySelector('#result-stages')!.textContent).toBe('ステージ選択');
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    expect(doc.querySelector('#goal-distance')!.textContent).toBe('6マス');
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    await expect.poll(()=>doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(true);
    doc.querySelector<HTMLButtonElement>('#result-stages')!.click();
    expect(doc.querySelector('#dialog-title')!.textContent).toBe('ステージを選ぶ');
    doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    expect(doc.querySelector('#hud')!.textContent).toContain('02');
  });
  it('navigates between stages during planning without recording attempts or retaining choices',()=>{
    const window=launch(),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector<HTMLButtonElement>('#previous-stage')!.disabled).toBe(true);
    expect(doc.querySelector<HTMLButtonElement>('#next-play-stage')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#next-play-stage')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('02');
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
    doc.querySelector<HTMLButtonElement>('#previous-stage')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('01');
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
  });
  it('navigates across the EX boundary and disables advancing beyond the last stage',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:49},(_,i)=>i+1)),doc=window.document;
    const saved=window.localStorage.getItem(SAVE_KEY);
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('50');
    doc.querySelector<HTMLButtonElement>('#next-play-stage')!.click();expect(doc.querySelector('.stage-stat b')!.textContent).toBe('51');
    doc.querySelector<HTMLButtonElement>('#previous-stage')!.click();expect(doc.querySelector('.stage-stat b')!.textContent).toBe('50');
    doc.querySelector<HTMLButtonElement>('#stages')!.click();selectPage(doc,60);
    doc.querySelector<HTMLButtonElement>('[data-stage="60"]')!.click();
    expect(doc.querySelector<HTMLButtonElement>('#next-play-stage')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#previous-stage')!.click();expect(doc.querySelector('.stage-stat b')!.textContent).toBe('EX 9');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
  });
  it('can start from stage 1 again while keeping cleared stages available',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[1,2]);const doc=window.document;
    expect(doc.querySelector('#play')!.textContent).toContain('続きから');
    expect(doc.querySelector<HTMLButtonElement>('#start-over')!.hidden).toBe(false);
    doc.querySelector<HTMLButtonElement>('#start-over')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('01');
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).cleared).toEqual([1,2]);
  });
  it('lines up equally styled continue, start-over and stage-selection actions on the title',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[1,2]);const doc=window.document;
    const buttons=[...doc.querySelectorAll<HTMLButtonElement>('.title-actions button')];
    expect(buttons.map(button=>button.textContent)).toEqual(['最初から','続きから','ステージ選択']);
    expect(buttons.every(button=>!button.hidden)).toBe(true);
    expect(new Set(buttons.map(button=>window.getComputedStyle(button).minHeight)).size).toBe(1);
    expect(new Set(buttons.map(button=>window.getComputedStyle(button).backgroundColor)).size).toBe(1);
    expect(window.getComputedStyle(doc.querySelector('.title-actions')!).display).toBe('grid');
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('02');
    doc.querySelector<HTMLButtonElement>('#home')!.click();
    doc.querySelector<HTMLButtonElement>('#start-over')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('01');
    doc.querySelector<HTMLButtonElement>('#home')!.click();
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('03');
  });
  it.each([9,10])('delivers the revised stage %i and completes its automatic flight',async id=>{
    const stage=STAGES[id-1],path=solve(stage)!;
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id));const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelectorAll('.turn-card')).toHaveLength(id===9?7:8);
    expect(doc.querySelector('#stage-description')).toBeNull();
    expect(doc.querySelector('#goal-distance')!.textContent).toBe(`${stage.goal}マス`);
    path.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
  });
  it.each([21,23,25,39,44])('applies the spring in stage %i during the automatic flight',async id=>{
    const stage=STAGES[id-1],path=solve(stage)!;
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id));const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    for(const effect of Object.values(stage.springs))expect(doc.querySelector('#stage-map')!.textContent).toContain(`${effect.kind==='add'?'+':'×'}${effect.value}`);
    if(id<=25)expect(stage.goal).toBeGreaterThan(path.reduce<number>((sum,choice,turn)=>sum+stage.turns[turn][choice],0));
    path.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
    let expected=initialState();for(const choice of path)expected=jump(stage,expected,choice);
    expect([...doc.querySelectorAll('.route-chip')].map(chip=>chip.textContent)).toEqual(expected.history.map(step=>step.distance>0?`+${step.distance}`:String(step.distance)));
  });
  it('updates all remaining choice values only after actually collecting a multiplier',async()=>{
    const stage=STAGES[22],path=solve(stage)!;
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:22},(_,i)=>i+1)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const value=()=>doc.querySelector('[data-turn="2"][data-choice="0"] b')!.textContent;
    const raw=stage.turns[2][0];expect(value()).toBe(`+${raw}`);
    doc.querySelector<HTMLButtonElement>(`[data-turn="0"][data-choice="${path[0]}"]`)!.click();
    expect(value()).toBe(`+${raw}`);
    path.slice(1).forEach((choice,index)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${index+1}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>value()).toBe(`+${raw*3}`);
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('[data-turn="3"][data-choice="0"] b')!.textContent).toBe(`+${stage.turns[3][0]*3}`);
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();expect(value()).toBe(`+${raw}`);
  });
  it.each([[51,2],[56,3]])('plays stage %i through the large buttons using choice %i',async(id,extra)=>{
    const stage=STAGES[id-1],path=routeUsing(stage,extra);
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const saved=window.localStorage.getItem(SAVE_KEY);
    path.slice(0,-1).forEach((choice,turn)=>{
      expect(doc.querySelectorAll('.jump-button')).toHaveLength(stage.turns[turn].length);
      doc.querySelector<HTMLButtonElement>(`#jump-${choice}`)!.click();
    });
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
    doc.querySelector<HTMLButtonElement>(`#jump-${path.at(-1)}`)!.click();
    expect([...doc.querySelectorAll<HTMLButtonElement>('.plan-choice')].every(button=>button.disabled)).toBe(true);
    expect(doc.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    doc.querySelector<HTMLButtonElement>('#result-retry')!.click();
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
  });
  it('supports number keys and C/D letters in turns with three or four choices',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(56)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    for(const key of ['1','4'])doc.body.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true}));
    expect(doc.querySelector('[data-turn="1"][data-choice="3"]')!.getAttribute('aria-pressed')).toBe('true');
    doc.body.dispatchEvent(new window.KeyboardEvent('keydown',{key:'r',bubbles:true}));
    for(const key of ['a','d'])doc.body.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true}));
    expect(doc.querySelector('[data-turn="1"][data-choice="3"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(2);expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
  });
  it('shows all 60 stages by number, without chapter headings or navigation',()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    const ids:number[]=[];
    expect(doc.querySelector<HTMLButtonElement>('#stage-prev')!.disabled).toBe(true);
    for(let page=0;page<11;page++){
      ids.push(...[...doc.querySelectorAll<HTMLButtonElement>('[data-stage]')].map(button=>Number(button.dataset.stage)));
      expect(doc.querySelectorAll('[data-stage]').length).toBe(page===10?5:10);
      for(const button of doc.querySelectorAll<HTMLButtonElement>('[data-stage]')){
        const id=Number(button.dataset.stage);
        expect(button.disabled).toBe(false);
        expect(button.querySelector('b')!.textContent).toBe(stageLabel(id));
        expect(button.getAttribute('aria-label')).toContain(stageAccessibleName(id)+' ');
      }
      expect(doc.querySelector('.chapter-heading')).toBeNull();
      expect(doc.querySelector('#dialog-content')!.textContent).not.toContain('章');
      if(page<10)doc.querySelector<HTMLButtonElement>('#stage-next')!.click();
    }
    expect(ids).toEqual(STAGE_ORDER);
    expect(doc.querySelector('.progress-summary')!.textContent).toContain('/ 105 CLEAR');
    expect(doc.querySelector<HTMLButtonElement>('#stage-next')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#stage-prev')!.click();
    expect(doc.querySelector('[data-stage="101"]')).not.toBeNull();
  });
  it('opens uncleared stages immediately and preserves real progress after failure and clear',async()=>{
    const window=launch(),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.disabled).toBe(false);
    const available=doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!;
    expect(available.disabled).toBe(false);available.click();
    expect(doc.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('02');
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('FAILED');
    doc.querySelector<HTMLButtonElement>('#result-stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();doc.querySelector<HTMLButtonElement>('#jump-1')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    doc.querySelector<HTMLButtonElement>('#result-stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.disabled).toBe(false);
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.disabled).toBe(false);
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="3"]')!.disabled).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).cleared).toEqual([1]);
    doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('02');
  });
  it('advances from an old out-of-order clear without requiring earlier stages',async()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[2]),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.disabled).toBe(false);
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="3"]')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('[data-stage="2"]')!.click();
    solve(STAGES[1])!.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    doc.querySelector<HTMLButtonElement>('#next-stage')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('03');
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="1"]')!.disabled).toBe(false);
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="3"]')!.disabled).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).cleared).toEqual([2]);
  });
  it('provides help as short pages with previous and next controls',()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#help')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('最後の選択');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('A / D');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('ワープ');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('着地時');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('全員');
    expect(doc.querySelector<HTMLButtonElement>('#help-next')!.disabled).toBe(true);
  });
  it('preserves existing EX clear records and continues at the first uncleared EX stage',()=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[...Array.from({length:50},(_,i)=>i+1),51,60]),doc=window.document;
    const saved=window.localStorage.getItem(SAVE_KEY);
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    selectPage(doc,51);
    expect(doc.querySelector('[data-stage="51"]')!.classList.contains('completed')).toBe(true);
    selectPage(doc,60);
    expect(doc.querySelector('[data-stage="60"]')!.classList.contains('completed')).toBe(true);
    expect(doc.querySelector('[data-stage="60"] b')!.textContent).toBe('EX 10');
    doc.querySelector<HTMLButtonElement>('#close-dialog')!.click();
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('51');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
  });
  it.each([[50,61,2],[105,51,3],[55,56,4],[60,null,null]])('handles the choice-count boundary after stage %i',async(id,next,count)=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(id)),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    const stage=STAGES[id-1];
    expect(doc.querySelectorAll('.plan-choice')).toHaveLength(stage.turns.length*stage.turns[0].length);
    solve(stage)!.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('.result-stage')!.textContent).toBe(id>50&&id<=60?stageLabel(id):`STAGE ${stageLabel(id)}`);
    expect(JSON.parse(window.localStorage.getItem(SAVE_KEY)!).cleared).toContain(id);
    doc.querySelector<HTMLButtonElement>('#next-stage')!.click();
    if(next!==null){
      expect(doc.querySelector('.stage-stat b')!.textContent).toBe(stageLabel(next));
      expect(doc.querySelectorAll('.jump-button')).toHaveLength(count!);
      for(const card of doc.querySelectorAll('.turn-card'))expect(card.querySelectorAll('.plan-choice')).toHaveLength(count!);
    }else{
      expect(doc.querySelector('#dialog-title')!.textContent).toBe('ステージを選ぶ');
      expect(doc.querySelector<HTMLButtonElement>('#stage-next')!.disabled).toBe(true);
    }
  });
  it.each([[1366,768],[390,844],[375,667],[320,568],[844,390]] as [number,number][])('uses a fixed viewport and wrapping plan at %i × %i',(width,height)=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',clearedBefore(60),[width,height]);const doc=window.document;
    const saved=window.localStorage.getItem(SAVE_KEY);
    expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
    expect(doc.querySelector('#home')!.textContent).toBe('Jumping Takashi');
    expect(window.getComputedStyle(doc.querySelector('#home')!).whiteSpace).toBe('nowrap');
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="60"]')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('[data-stage="60"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('EX 10');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
    const main=doc.querySelector('main')!,cards=doc.querySelector<HTMLElement>('.plan-list')!;
    expect(window.getComputedStyle(main).display).toBe('grid');
    expect(window.getComputedStyle(main).minHeight).toBe('0');
    expect(window.getComputedStyle(cards).display).toBe('grid');
    expect(window.getComputedStyle(cards).overflow).toBe('visible');
    expect(cards.style.getPropertyValue('--turn-count')).toBe('8');
    expect(cards.style.getPropertyValue('--compact-columns')).toBe('4');
    expect(doc.querySelectorAll('.plan-choice')).toHaveLength(STAGES[59].turns.reduce((total,turn)=>total+turn.length,0));
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    expect(doc.querySelectorAll('.jump-button')).toHaveLength(4);
    expect(window.getComputedStyle(doc.querySelector('.jump-buttons')!).display).toBe('grid');
    expect(window.getComputedStyle(doc.querySelector('.multi-choice .card-choices')!).display).toBe('grid');
    expect(window.getComputedStyle(doc.querySelector('#stages span')!).display).not.toBe('none');
    expect(parseFloat(window.getComputedStyle(doc.querySelector('#goal-distance')!).fontSize)).toBeGreaterThanOrEqual(32);
    expect(parseFloat(window.getComputedStyle(doc.querySelector('#goal-distance')!).fontSize)).toBeGreaterThan(parseFloat(window.getComputedStyle(doc.querySelector('.position-stat b')!).fontSize));
    const diagram=doc.querySelector<HTMLElement>('#stage-map')!;
    expect(window.getComputedStyle(diagram).display).not.toBe('none');
    expect(window.getComputedStyle(diagram.querySelector('.map-points')!).position).toBe('absolute');
    expect(diagram.querySelector('.map-axis')).not.toBeNull();
    const featurePositions=new Set([0,STAGES[59].goal,...STAGES[59].hazards,...Object.keys(STAGES[59].springs).map(Number),...Object.keys(STAGES[59].warps).map(Number),...Object.values(STAGES[59].warps),STAGES[59].key!]);
    expect(diagram.querySelectorAll('[data-layout-position]')).toHaveLength(featurePositions.size);
    expect(diagram.querySelector('.marker-start')).not.toBeNull();expect(diagram.querySelector('.marker-goal')).not.toBeNull();
    expect(doc.querySelector('#layout-next')).toBeNull();expect(doc.querySelector('#stage-layout')).toBeNull();
    expect(doc.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    expect([...doc.querySelectorAll<HTMLButtonElement>('[data-stage]')].map(button=>Number(button.dataset.stage))).toEqual([56,57,58,59,60]);
    expect(window.getComputedStyle(doc.querySelector('dialog')!).overflow).toBe('hidden');
    expect(window.getComputedStyle(doc.querySelector('.stage-grid')!).display).toBe('grid');
    expect(doc.querySelector('#dialog-content')!.textContent).not.toContain('章');
    expect(doc.querySelector<HTMLButtonElement>('#stage-next')!.disabled).toBe(true);
    selectPage(doc,41);
    doc.querySelector<HTMLButtonElement>('[data-stage="41"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('41');
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    selectPage(doc,51);
    doc.querySelector<HTMLButtonElement>('[data-stage="51"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('EX 1');
    expect(doc.querySelectorAll('.jump-button')).toHaveLength(3);
    const positions=[['1 / span 2','1'],['3 / span 2','1'],['2 / span 2','2']];
    for(const group of doc.querySelectorAll<HTMLElement>('.three-choice')){
      expect(group.children.length).toBe(3);
      [...group.children].forEach((button,index)=>{
        const style=window.getComputedStyle(button);
        expect(style.gridColumn).toBe(positions[index][0]);expect(style.gridRow).toBe(positions[index][1]);
      });
    }
    expect(doc.querySelectorAll('.card-choices.three-choice')).toHaveLength(STAGES[50].turns.length);
    expect(doc.querySelector('.jump-buttons.three-choice')).toBeNull();
    for(const button of doc.querySelectorAll('.jump-button'))expect(window.getComputedStyle(button).gridRow).toBe('1');
    expect(Number.parseFloat(window.getComputedStyle(doc.querySelector('#jump-2')!).minHeight)).toBeGreaterThanOrEqual(44);
    expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
  });
});
describe('index.html launcher',()=>{
  const script=source.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  it.each([
    ['file:///C:/Games/index.html',false,true,true],
    ['http://127.0.0.1:5501/index.html',false,true,true],
    ['http://127.0.0.1:5173/',true,true,false],
    ['https://example.com/game/',false,false,false],
  ] as const)('handles %s', (href,vite,typescript,shouldRedirect)=>{
    const replace=vi.fn();
    const document={querySelector:(selector:string)=>selector.includes('/@vite/client')?vite:typescript,getElementById:()=>null};
    runInNewContext(script!,{location:{href,protocol:new URL(href).protocol,replace},URL,document,window:{addEventListener:vi.fn()}});
    if(shouldRedirect)expect(replace).toHaveBeenCalledWith(new URL('./Jumping-Takashi.html',href).href);
    else expect(replace).not.toHaveBeenCalled();
  });
  it('keeps a visible recovery link when loading fails',()=>{expect(source).toContain('id="boot-message"');expect(source).toContain('href="./Jumping-Takashi.html"');});
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { Window, type HTMLButtonElement, type HTMLElement, type HTMLDialogElement } from 'happy-dom';
import { freshSave, SAVE_KEY } from '../src/save';
import { initialState, jump, solve } from '../src/game';
import { STAGES } from '../src/stages';

const html=readFileSync(new URL('../Jumping-Takashi.html',import.meta.url),'utf8');
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const windows:Window[]=[];
function launch(url='file:///C:/Games/Jumping-Takashi.html',cleared:number[]=[],viewport:[number,number]=[1024,768]):Window {
  const window=new Window({url,width:viewport[0],height:viewport[1],settings:{enableJavaScriptEvaluation:true,disableJavaScriptFileLoading:true,enableCSSFileLoading:false,suppressInsecureJavaScriptEnvironmentWarning:true}});
  windows.push(window);
  if(cleared.length){const data=freshSave();data.cleared=cleared;window.localStorage.setItem(SAVE_KEY,JSON.stringify(data));}
  window.document.write(html.replace(/<script>[\s\S]*?<\/script>/g,''));
  const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if(!script)throw Error('No standalone script');
  window.eval(script);
  return window;
}
afterEach(async()=>{for(const window of windows.splice(0))await window.happyDOM.close();});
describe('the delivered HTML, without a development server',()=>{
  it('embeds all executable code and CSS without module or network imports',()=>{
    expect(html).toContain('<style>');expect(html).toContain('<script>');
    expect(html).not.toMatch(/<script[^>]+(?:src=|type="module")|<link[^>]+rel="(?:stylesheet|modulepreload)"|@import\s|from\s*["']three["']/);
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
  it('recovers from failure by editing the last executed choice and replaying from the start',async()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toContain('FAILED');
    expect(doc.querySelector('.result-reason')!.textContent).toBe('届かなかった');
    doc.querySelector<HTMLButtonElement>('#result-undo')!.click();
    expect(doc.querySelector<HTMLDialogElement>('#dialog')!.open).toBe(false);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
    expect(doc.querySelector<HTMLButtonElement>('#jump-1')!.disabled).toBe(false);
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
    doc.querySelector<HTMLButtonElement>('#result-undo')!.click();
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelector('[data-turn="1"][data-choice="1"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(doc.querySelector<HTMLElement>('#flight-status')!.hidden).toBe(true);
    doc.querySelector<HTMLButtonElement>('[data-turn="2"][data-choice="1"]')!.click();
    doc.querySelector<HTMLButtonElement>('#jump-0')!.click();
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
  it.each([1,11,24,40])('shows every object at its coordinate in the permanent diagram for stage %i',id=>{
    const stage=STAGES[id-1],window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:id-1},(_,i)=>i+1)),doc=window.document;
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
    for(const [from,to] of Object.entries(stage.warps)){expect(rows.get(Number(from))).toContain(`ワープ入口 → ${to}マス目`);expect(rows.get(to)).toContain(`ワープ出口 ← ${from}マス目`);}
    if(stage.key!==null)expect(rows.get(stage.key)).toContain('鍵');
    expect(window.localStorage.getItem(SAVE_KEY)).toBe(saved);
    expect(doc.querySelector('.fallback b')!.textContent).toBe('0');
    expect(doc.querySelectorAll('.plan-choice[aria-pressed="true"]')).toHaveLength(0);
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
    const window=launch(),doc=window.document;
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    for(let page=0;page<4;page++)doc.querySelector<HTMLButtonElement>('#stage-next')!.click();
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
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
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
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:id-1},(_,i)=>i+1));const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelectorAll('.turn-card')).toHaveLength(id===9?7:8);
    expect(doc.querySelector('#stage-description')).toBeNull();
    expect(doc.querySelector('#goal-distance')!.textContent).toBe(`${stage.goal}マス`);
    path.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent,{timeout:3000}).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
  });
  it.each([21,23])('applies the spring in stage %i during the automatic flight',async id=>{
    const stage=STAGES[id-1],path=solve(stage)!;
    const window=launch('file:///C:/Games/Jumping-Takashi.html',Array.from({length:id-1},(_,i)=>i+1));const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#play')!.click();
    expect(doc.querySelector('#stage-map')!.textContent).toContain(id===21?'+5':'×2');
    expect(stage.goal).toBeGreaterThan(path.reduce<number>((sum,choice,turn)=>sum+stage.turns[turn][choice],0));
    path.forEach((choice,turn)=>doc.querySelector<HTMLButtonElement>(`[data-turn="${turn}"][data-choice="${choice}"]`)!.click());
    await expect.poll(()=>doc.querySelector('#result-title')?.textContent).toBe('STAGE CLEAR');
    expect(doc.querySelector('.fallback b')!.textContent).toBe(String(stage.goal));
  });
  it('shows all 50 stages by number, without chapter headings or navigation',()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    const ids:number[]=[];
    expect(doc.querySelector<HTMLButtonElement>('#stage-prev')!.disabled).toBe(true);
    for(let page=0;page<5;page++){
      ids.push(...[...doc.querySelectorAll<HTMLButtonElement>('[data-stage]')].map(button=>Number(button.dataset.stage)));
      expect(doc.querySelectorAll('[data-stage]').length).toBe(10);
      expect([...doc.querySelectorAll<HTMLButtonElement>('[data-stage]')].every(button=>!button.disabled)).toBe(true);
      expect(doc.querySelector('.chapter-heading')).toBeNull();
      expect(doc.querySelector('#dialog-content')!.textContent).not.toContain('章');
      if(page<4)doc.querySelector<HTMLButtonElement>('#stage-next')!.click();
    }
    expect(ids).toEqual(Array.from({length:50},(_,i)=>i+1));
    expect(doc.querySelector<HTMLButtonElement>('#stage-next')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#stage-prev')!.click();
    expect(doc.querySelector('[data-stage="31"]')).not.toBeNull();
  });
  it('provides help as short pages with previous and next controls',()=>{
    const window=launch();const doc=window.document;
    doc.querySelector<HTMLButtonElement>('#help')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('最後の選択');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('A / D');
    doc.querySelector<HTMLButtonElement>('#help-next')!.click();
    expect(doc.querySelector('.help-page')!.textContent).toContain('ワープ');
    expect(doc.querySelector<HTMLButtonElement>('#help-next')!.disabled).toBe(true);
  });
  it.each([[1366,768],[390,844],[375,667],[320,568],[844,390]] as [number,number][])('uses a fixed viewport and wrapping plan at %i × %i',(width,height)=>{
    const window=launch('file:///C:/Games/Jumping-Takashi.html',[],[width,height]);const doc=window.document;
    expect(window.getComputedStyle(doc.body).overflow).toBe('hidden');
    expect(doc.querySelector('#home')!.textContent).toBe('Jumping Takashi');
    expect(window.getComputedStyle(doc.querySelector('#home')!).whiteSpace).toBe('nowrap');
    doc.querySelector<HTMLButtonElement>('#title-stages')!.click();
    for(let page=0;page<4;page++)doc.querySelector<HTMLButtonElement>('#stage-next')!.click();
    expect(doc.querySelector<HTMLButtonElement>('[data-stage="50"]')!.disabled).toBe(false);
    doc.querySelector<HTMLButtonElement>('[data-stage="50"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('50');
    expect(window.localStorage.getItem(SAVE_KEY)).toBeNull();
    const main=doc.querySelector('main')!,cards=doc.querySelector<HTMLElement>('.plan-list')!;
    expect(window.getComputedStyle(main).display).toBe('grid');
    expect(window.getComputedStyle(main).minHeight).toBe('0');
    expect(window.getComputedStyle(cards).display).toBe('grid');
    expect(window.getComputedStyle(cards).overflow).toBe('visible');
    expect(cards.style.getPropertyValue('--turn-count')).toBe('8');
    expect(cards.style.getPropertyValue('--compact-columns')).toBe('4');
    expect(doc.querySelectorAll('.plan-choice')).toHaveLength(16);
    expect(window.getComputedStyle(doc.querySelector('#stages span')!).display).not.toBe('none');
    expect(parseFloat(window.getComputedStyle(doc.querySelector('#goal-distance')!).fontSize)).toBeGreaterThanOrEqual(32);
    expect(parseFloat(window.getComputedStyle(doc.querySelector('#goal-distance')!).fontSize)).toBeGreaterThan(parseFloat(window.getComputedStyle(doc.querySelector('.position-stat b')!).fontSize));
    const diagram=doc.querySelector<HTMLElement>('#stage-map')!;
    expect(window.getComputedStyle(diagram).display).not.toBe('none');
    expect(window.getComputedStyle(diagram.querySelector('.map-points')!).position).toBe('absolute');
    expect(diagram.querySelector('.map-axis')).not.toBeNull();
    const featurePositions=new Set([0,STAGES[49].goal,...STAGES[49].hazards,...Object.keys(STAGES[49].springs).map(Number),...Object.keys(STAGES[49].warps).map(Number),...Object.values(STAGES[49].warps),STAGES[49].key!]);
    expect(diagram.querySelectorAll('[data-layout-position]')).toHaveLength(featurePositions.size);
    expect(diagram.querySelector('.marker-start')).not.toBeNull();expect(diagram.querySelector('.marker-goal')).not.toBeNull();
    expect(doc.querySelector('#layout-next')).toBeNull();expect(doc.querySelector('#stage-layout')).toBeNull();
    expect(doc.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    doc.querySelector<HTMLButtonElement>('#stages')!.click();
    expect([...doc.querySelectorAll<HTMLButtonElement>('[data-stage]')].map(button=>Number(button.dataset.stage))).toEqual(Array.from({length:10},(_,i)=>41+i));
    expect(window.getComputedStyle(doc.querySelector('dialog')!).overflow).toBe('hidden');
    expect(window.getComputedStyle(doc.querySelector('.stage-grid')!).display).toBe('grid');
    expect(doc.querySelector('#dialog-content')!.textContent).not.toContain('章');
    expect(doc.querySelector<HTMLButtonElement>('#stage-next')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#stage-prev')!.click();
    doc.querySelector<HTMLButtonElement>('[data-stage="31"]')!.click();
    expect(doc.querySelector('.stage-stat b')!.textContent).toBe('31');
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

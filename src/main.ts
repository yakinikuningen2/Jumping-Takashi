import './style.css';
import { GameScene } from './scene';
import { initialState, jump, jumpDistance, type Choice, type GameState,type Stage } from './game';
import { STAGES } from './stages';
import { STAGE_ORDER,isExtraStage as isExtra,stageLabel,stageAccessibleName,adjacentStageId } from './config';
import { projectLayout } from './layout';
import { freshSave, loadSave, persist, recordClear, unlocked, type StorageLike } from './save';
import {CourseHub,type CoursePlay} from './community';
import {escapeHtml} from './course-schema';
import {dynamicGoal} from './dynamic';

const icon=(name:string):string=>{
  if(name==='lock'||name==='unlock')return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0${name==='lock'?'v3':''}M12 14v3"/></svg>`;
  const paths:Record<string,string>={grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .2c0 1.8-2.5 2-2.5 4M12 17h.01"/>',settings:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1m-8.6 8.6-2.1 2.1"/><circle cx="12" cy="12" r="5"/>',undo:'<path d="M8 4 3 9l5 5M3 9h10a7 7 0 0 1 0 14" transform="translate(1 -2) scale(.9)"/>',retry:'<path d="M20 8a8 8 0 1 0 0 9M20 3v6h-6"/>',sound:'<path d="M11 4 6 8H3v8h3l5 4V4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',flag:'<path d="M5 22V3m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',check:'<path d="m5 12 4 4L20 5"/>',focus:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="3"/>'};
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]??paths.flag}</svg>`;
};
const number=(n:number)=>String(n).padStart(2,'0');
const catalog=STAGE_ORDER.map(id=>STAGES[id-1]);
const signed=(n:number)=>n>0?`+${n}`:String(n);
const choiceLabel=(choice:Choice)=>String.fromCharCode(65+choice);
let storage:StorageLike;try {storage=window.localStorage;}catch {storage={getItem:()=>null,setItem:()=>{throw Error('storage unavailable');}};}
let save=loadSave(storage);let stage=STAGES[0];let state:GameState=initialState();let busy=false;let playing=false;let scene:GameScene|null=null;let audio:AudioContext|null=null;
let plan:(Choice|null)[]=[];
let planEdits:{turn:number;before:Choice|null}[]=[];
let customPlay:CoursePlay|null=null;
const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`
  <header class="header"><button class="brand" id="home" aria-label="タイトルへ"><span>Jumping <span class="brand-light">Takashi</span></span></button>
  <nav aria-label="メニュー"><button id="stages">${icon('grid')}<span>ステージ選択</span></button><button id="help" aria-label="遊び方">${icon('help')}<span>遊び方</span></button><button id="settings" aria-label="設定">${icon('settings')}</button></nav></header>
  <main><div id="world" class="world title-world"></div>
  <section id="title-screen" class="title-screen"><h1>Jumping Takashi</h1><div class="title-actions"><button id="start-over" class="primary title-menu-button" title="ステージ1から遊ぶ">最初から</button><button id="play" class="primary title-menu-button">続きから</button><button id="title-stages" class="primary title-menu-button"><span>ステージ<span class="title-stage-label">選択</span></span></button></div><div class="course-title-actions"><button class="secondary" id="official-courses">公式コース</button><button class="secondary" id="create-course">コースをつくる</button><button class="secondary" id="community-courses">みんなのコース</button><button class="secondary" id="my-courses">マイコース</button></div></section>
  <section id="course-hub" hidden></section><section id="game-ui" hidden><div id="hud" class="hud"></div><div class="world-tools"><button id="course-back" class="course-back" hidden>戻る</button><button id="dynamic-info" class="course-back" hidden>動き</button><button class="stage-step" id="previous-stage" aria-label="前のステージ" title="前のステージ">‹</button><button class="stage-step" id="next-play-stage" aria-label="次のステージ" title="次のステージ">›</button><button id="camera" aria-label="視点をリセット" title="視点をリセット">${icon('focus')}</button></div><section id="stage-map" class="stage-map" aria-label="ステージの配置図"></section><section id="controls" class="controls"></section></section>
  </main><footer id="footer"><button id="about">ABOUT THIS GAME</button><nav aria-label="規約とお問い合わせ"><a href="./privacy.html">プライバシーポリシー</a><a href="./terms.html">利用規約</a><a href="https://docs.google.com/forms/d/e/1FAIpQLScdje_hIKYSUIdS4H2OXE95MJBN-4AJRZF2_MDhBhHYu7XjFA/viewform" target="_blank" rel="noopener noreferrer">お問い合わせ</a></nav></footer>
  <dialog id="dialog"><div id="dialog-content"></div></dialog><div id="toast" class="toast" role="status"></div><div id="announcer" class="sr-only" aria-live="polite"></div>`;
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const dialog=$<HTMLDialogElement>('dialog');
function toast(message:string):void {$('toast').textContent=message;$('toast').classList.add('visible');window.setTimeout(()=>$('toast').classList.remove('visible'),3500);}
function store():void {if(!persist(storage,save))toast('保存できませんでした。このブラウザでは今回の進行だけ有効です。');}
function sound(kind:'jump'|'clear'|'fail'):void {
  if(!save.settings.sound)return;
  try {audio??=new AudioContext();void audio.resume();const notes=kind==='clear'?[523,659,784,1047]:kind==='fail'?[220,165]:[330,495];notes.forEach((f,i)=>{const o=audio!.createOscillator(),g=audio!.createGain(),t=audio!.currentTime+i*.09;o.type='sine';o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.055,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+.17);o.connect(g);g.connect(audio!.destination);o.start(t);o.stop(t+.2);});}catch{/* Sound is optional. */}
}
function fallback():void {if(!scene){$('world').innerHTML=`<div class="fallback"><span>3D表示を利用できないため、座標表示でプレイしています。</span><b>${state.position}</b><p>現在地 ${state.position} · ゴール ${stage.dynamic?dynamicGoal(stage.dynamic,state.turn):stage.goal}</p></div>`;}}
try {scene=new GameScene($('world'),save.settings);scene.setStage(stage,state);}catch(error) {scene?.dispose();scene=null;console.warn('3D表示を開始できないため座標表示に切り替えました。',error);fallback();}
const courseHub=new CourseHub({root:$('course-hub'),storage,notice:toast,home:showHome,play:startCourse,show:editor=>{if(busy)return;closeDialog();playing=false;customPlay=null;$('title-screen').hidden=true;$('game-ui').hidden=true;$('footer').hidden=true;$('world').classList.remove('title-world');document.body.classList.remove('in-game');document.body.classList.add('course-mode');document.body.classList.toggle('course-browse',!editor);},preview:(previewStage,range)=>{scene?.setStage(previewStage,initialState(),range);if(!scene)$('world').innerHTML='<div class="fallback"><b>0</b><p>3D表示を利用できないため座標入力で配置できます。</p></div>';},pick:(callback,range)=>scene?.setEditorPick(callback,range)});
function nextStageId():number {for(const id of STAGE_ORDER)if(unlocked(save,id)&&!save.cleared.includes(id))return id;return STAGE_ORDER.at(-1)!;}
function closeDialog():void {dialog.close();}
function openDialog(title:string,content:string,extraClass=''):void {
  $('dialog-content').innerHTML=`<div class="dialog-head"><div><h2 id="dialog-title">${title}</h2></div><button class="icon-button" id="close-dialog" aria-label="閉じる">${icon('close')}</button></div>${content}`;
  dialog.className=extraClass;dialog.setAttribute('aria-labelledby','dialog-title');if(!dialog.open)dialog.showModal();$('close-dialog').onclick=closeDialog;
}
function start(id:number):void {
  if(busy||!unlocked(save,id))return;
  customPlay=null;beginStage(STAGES[id-1]);
}
function startCourse(context:CoursePlay):void {if(busy)return;customPlay=context;beginStage(context.stage);}
function beginStage(next:Stage):void {
  courseHub.close();document.body.classList.remove('course-mode','course-browse');
  closeDialog();stage=next;state=initialState();playing=true;
  plan=stage.turns.map(()=>null);planEdits=[];
  $('title-screen').hidden=true;$('footer').hidden=true;$('game-ui').hidden=false;$('world').classList.remove('title-world');document.body.classList.add('in-game');
  scene?.setStage(stage,state);renderMap();render();
}
function render():void {
  updateGoalLock();
  const remaining=stage.turns.length-state.turn;
  const goal=stage.dynamic?dynamicGoal(stage.dynamic,state.turn):stage.goal;
  $('hud').innerHTML=`<div class="stage-stat ${isExtra(stage.id)?'ex-stage':''}"><span class="stat-label">ステージ</span><b>${customPlay?(customPlay.kind==='test'?'テスト':'投稿'):stageLabel(stage.id)}</b></div><div class="position-stat"><span class="stat-label">現在地</span><b>${state.position}</b></div><div class="goal-stat"><span class="stat-label">ゴールまで</span><b id="goal-distance">${goal-state.position}<small>マス</small></b><span class="goal-coordinate">ゴール座標 ${goal}</span></div><div><span class="stat-label">残り</span><b>${remaining}<small> 回</small></b></div>`;
  $<HTMLButtonElement>('stages').disabled=busy;
  $<HTMLButtonElement>('previous-stage').disabled=busy||!unlocked(save,adjacentStageId(stage.id,-1));
  $<HTMLButtonElement>('next-play-stage').disabled=busy||!unlocked(save,adjacentStageId(stage.id,1));
  $('previous-stage').hidden=!!customPlay;$('next-play-stage').hidden=!!customPlay;
  $('course-back').hidden=!customPlay;$<HTMLButtonElement>('course-back').disabled=busy;
  $('dynamic-info').hidden=!stage.dynamic;$<HTMLButtonElement>('dynamic-info').disabled=busy;
  const planningTurn=plan.findIndex(choice=>choice===null);
  const ready=planningTurn===-1;
  const activeTurn=busy?state.turn:planningTurn;
  const displayedTurn=busy?Math.min(state.turn,stage.turns.length-1):planningTurn>=0?planningTurn:stage.turns.length-1;
  const valuesFor=(turn:number)=>{
    const before=state.history[turn]?.before??state;
    const spring=state.history[turn]||turn===state.turn?before.spring:null;
    const options=state.history[turn]||turn===state.turn?before.dynamic?.nextChoices:null;
    return (options??stage.turns[turn]).map(distance=>jumpDistance(distance,{multiplier:before.multiplier,spring}));
  };
  const pair=valuesFor(displayedTurn);
  const count=plan.filter(choice=>choice!==null).length;
  $('controls').innerHTML=`<div class="plan-heading"><div class="plan-title"><span id="flight-status" ${!ready?'hidden':''} role="status">${!busy&&state.status!=='playing'?'<button id="show-result" class="text-button">結果を見る</button>':'ジャンプ中'}</span><span class="plan-count">${count} / ${stage.turns.length}</span></div><div class="history-actions"><button id="undo" ${busy||(!planEdits.length&&!state.history.length)?'disabled':''}>${icon('undo')}<span>戻す</span></button><button id="retry" title="リセット" aria-label="リセット" ${busy?'disabled':''}>${icon('retry')}<span>リセット</span></button></div></div>
  <div class="control-grid"><div class="plan-list" aria-label="全ターンのジャンプ選択肢">${stage.turns.map((choices,i)=>{
    const h=state.history[i],values=valuesFor(i);return `<div class="turn-card ${choices.length>2?'multi-choice':''} ${i===activeTurn?'current':''} ${h?'done':''}"><span class="turn-number">${number(i+1)}</span><div class="card-choices ${choices.length===3?'three-choice':''}" style="--choice-columns:${choices.length>2?2:1}">${choices.map((_,c)=>`<button type="button" class="plan-choice plan-${choiceLabel(c).toLowerCase()} ${plan[i]===c?'chosen':''}" data-turn="${i}" data-choice="${c}" aria-label="ターン${i+1} ${choiceLabel(c)} ${signed(values[c])}マス" aria-pressed="${plan[i]===c}" ${busy?'disabled':''}><span class="choice-mini-letter">${choiceLabel(c)}</span><b>${signed(values[c])}</b></button>`).join('')}</div>${h?`<span class="landed">${signed(h.distance)} → ${h.destination}</span>`:''}</div>`;
  }).join('')}</div><div class="jump-area"><div class="jump-prompt">${displayedTurn+1}回目</div><div class="jump-buttons ${pair.length>2?'multiple':''}" style="--choice-count:${pair.length}">${pair.map((distance,choice)=>`<button id="jump-${choice}" class="jump-button ${choiceLabel(choice).toLowerCase()} ${Math.abs(distance)>=100?'long-distance':''}" aria-label="${choiceLabel(choice)} ${signed(distance)}マスを選ぶ" ${busy||ready?'disabled':''}><span class="choice-letter">${choiceLabel(choice)}</span><span class="jump-distance">${signed(distance)}<small>マス</small></span><kbd>${pair.length===2?(choice===0?'A':'D'):choice+1}</kbd></button>`).join('')}</div></div></div>`;
  $('controls').querySelector<HTMLElement>('.plan-list')!.style.setProperty('--turn-count',String(stage.turns.length));
  $('controls').querySelector<HTMLElement>('.plan-list')!.style.setProperty('--compact-columns',String(Math.min(4,stage.turns.length)));
  $('undo').onclick=goBack;$('retry').onclick=retry;
  const result=$<HTMLButtonElement>('show-result');if(result)result.onclick=()=>showResult(false);
  pair.forEach((_,choice)=>{$('jump-'+choice).onclick=()=>choose(choice);});
  document.querySelectorAll<HTMLButtonElement>('.plan-choice').forEach(button=>{const turn=Number(button.dataset.turn),choice=Number(button.dataset.choice) as Choice;button.onclick=()=>selectChoice(turn,choice);});
  fallback();
  $('announcer').textContent=busy?`現在地 ${state.position}。残り ${remaining} 回。ジャンプ中。`:`${count} / ${stage.turns.length} 回を選択済み。${ready?'ジャンプ終了。':'全ターンを選び終えると自動で飛び始めます。'}`;
}
function selectChoice(turn:number,choice:Choice):void {
  if(busy||!playing||dialog.open||!stage.turns[turn]||!Number.isInteger(choice)||choice<0||choice>=stage.turns[turn].length)return;
  if(state.history.length){state=initialState();scene?.sync(state);}
  const before=plan[turn];if(before!==choice)planEdits.push({turn,before});
  plan[turn]=choice;
  if(plan.every(selected=>selected!==null))void fly();else render();
}
function choose(choice:Choice):void {const turn=plan.findIndex(selected=>selected===null);if(turn>=0)selectChoice(turn,choice);}
async function fly():Promise<void> {
  if(busy||!playing||dialog.open||plan.some(choice=>choice===null))return;
  const itinerary=plan.slice() as Choice[];
  $('dialog-content').innerHTML='';
  state=initialState();scene?.sync(state);busy=true;
  if(!customPlay){save.attempts[stage.id]=(save.attempts[stage.id]??0)+1;store();}render();
  try {
    let ticket:string|null=null;
    if(customPlay)try{ticket=await customPlay.start();}catch(error){toast(error instanceof Error?error.message:'通信を開始できませんでした。');}
    for(const choice of itinerary){
      if(state.status!=='playing')break;
      const next=jump(stage,state,choice);sound('jump');
      if(scene)await scene.animate(next.history.at(-1)!);else await new Promise(resolve=>setTimeout(resolve,150));
      state=next;scene?.sync(state);render();
    }
    if(customPlay&&state.status!=='playing')try{await customPlay.finish(state,itinerary,ticket);}catch(error){toast(error instanceof Error?error.message:'記録を保存できませんでした。');}
  } finally {busy=false;render();}
  if(state.status!=='playing')showResult();
}
function goBack():void {
  if(busy)return;closeDialog();
  if(state.history.length){
    const turn=Math.max(0,state.turn-1);plan[turn]=null;
    planEdits=plan.flatMap((choice,i)=>choice===null?[]:[{turn:i,before:null}]);
  }else {const edit=planEdits.pop();if(!edit)return;plan[edit.turn]=edit.before;}
  state=initialState();scene?.sync(state);render();
}
function retry():void {if(busy)return;if(customPlay)startCourse(customPlay);else start(stage.id);}
function resultMarkup():string {
  const clear=state.status==='clear';
  const resultGoal=stage.dynamic?dynamicGoal(stage.dynamic,state.turn):stage.goal;
  const canAdvance=unlocked(save,adjacentStageId(stage.id,1));
  const restartLabel=clear?'リセット':'やり直す';
  const close=clear?`<button class="icon-button" id="close-dialog" aria-label="閉じる">${icon('close')}</button>`:'';
  const advance=clear?`<div class="result-dialog-actions"><button class="secondary" id="next-stage">${canAdvance?'次のステージへ':'ステージ一覧へ'}</button></div>`:'';
  return `<section class="result-panel"><header class="result-dialog-heading"><div><span class="result-stage">${isExtra(stage.id)?'':'STAGE '}${stageLabel(stage.id)}</span><h2 id="result-title">${clear?'STAGE CLEAR':'FAILED'}</h2></div>${close}</header>${clear?'':`<p class="result-reason">${state.reason}</p>`}<div class="flight-history" aria-label="今回のジャンプ距離">${state.history.map(h=>`<span class="route-chip">${signed(h.distance)}</span>`).join('<span>·</span>')}</div><p class="result-coordinate">着地 ${state.position} / ゴール ${resultGoal}</p>${advance}<div class="result-navigation"><button class="secondary" id="result-retry" title="${restartLabel}" aria-label="${restartLabel}">${restartLabel}</button><button class="secondary" id="result-stages">ステージ選択</button></div></section>`;
}
function showResult(announce=true):void {
  if(customPlay){showCourseResult();return;}
  const clear=state.status==='clear';
  if(announce){if(clear){recordClear(save,stage.id);store();sound('clear');}else sound('fail');}
  render();
  $('dialog-content').innerHTML=resultMarkup();
  dialog.className='result-dialog';dialog.setAttribute('aria-labelledby','result-title');
  if(!dialog.open)dialog.showModal();
  const close=$('close-dialog');if(close)close.onclick=closeDialog;
  if(clear){$('next-stage').onclick=()=>unlocked(save,adjacentStageId(stage.id,1))?start(adjacentStageId(stage.id,1)):stageMenu();}
  $('result-retry').onclick=retry;$('result-stages').onclick=stageMenu;
}
function showCourseResult():void {
  const context=customPlay;if(!context)return;const clear=state.status==='clear';
  const goal=stage.dynamic?dynamicGoal(stage.dynamic,state.turn):stage.goal;
  sound(clear?'clear':'fail');
  $('dialog-content').innerHTML=`<section class="result-panel"><div class="result-stage">${escapeHtml(context.title)}</div><h2 id="result-title">${clear?'COURSE CLEAR':'FAILED'}</h2>${context.author?`<p>制作者：${escapeHtml(context.author)}</p>`:''}${clear?'':`<p class="result-reason">${state.reason}</p>`}<p class="result-coordinate">着地 ${state.position} / ゴール ${goal}</p><div class="result-navigation"><button class="secondary" id="custom-retry">${clear?'リセット':'やり直す'}</button><button class="secondary" id="custom-back">${context.kind==='test'?'編集に戻る':'一覧に戻る'}</button></div>${clear&&context.kind==='published'?'<div class="result-navigation"><button class="secondary" id="custom-like">いいね</button><button class="secondary" id="custom-share">Xへ共有</button></div>':''}</section>`;
  dialog.className='result-dialog';dialog.setAttribute('aria-labelledby','result-title');if(!dialog.open)dialog.showModal();
  $('custom-retry').onclick=retry;$('custom-back').onclick=()=>{closeDialog();context.back();};
  const like=$('custom-like');if(like)like.onclick=()=>{void context.like?.().catch(error=>toast(error instanceof Error?error.message:'いいねできませんでした。'));};
  const share=$('custom-share');if(share)share.onclick=()=>context.share?.();
}
const STAGES_PER_PAGE=10;
function stageMenu():void {stagePage(Math.floor(STAGE_ORDER.indexOf(playing&&stage.id>0?stage.id:nextStageId())/STAGES_PER_PAGE));}
function stagePage(index:number):void {
  if(busy)return;
  const pages=Math.ceil(STAGES.length/STAGES_PER_PAGE);
  openDialog('ステージを選ぶ',`<div class="progress-summary"><span>${save.cleared.length}<small> / ${STAGES.length} CLEAR</small></span><div class="progress-track"><i style="width:${save.cleared.length/STAGES.length*100}%"></i></div></div><div class="stage-grid">${catalog.slice(index*STAGES_PER_PAGE,(index+1)*STAGES_PER_PAGE).map(s=>{const clear=save.cleared.includes(s.id),isOpen=unlocked(save,s.id);return `<button class="stage-cell ${isExtra(s.id)?'ex-stage':''} ${clear?'completed':''} ${s.id===stage.id&&playing?'selected':''}" data-stage="${s.id}" ${isOpen?'':'disabled'} aria-label="${stageAccessibleName(s.id)} ${s.name} ${clear?'クリア済み':isOpen?'挑戦可能':'未解放'}"><b>${stageLabel(s.id)}</b><span>${clear?'✓':isOpen?'PLAY':icon('lock')}</span></button>`;}).join('')}</div><div class="page-navigation"><button class="secondary" id="stage-prev" ${index===0?'disabled':''}>前へ</button><span>${index+1} / ${pages}</span><button class="secondary" id="stage-next" ${index===pages-1?'disabled':''}>次へ</button></div>`,'stage-dialog');
  document.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach(button=>button.onclick=()=>start(Number(button.dataset.stage)));
  $('stage-prev').onclick=()=>{if(index>0)stagePage(index-1);};$('stage-next').onclick=()=>{if(index<pages-1)stagePage(index+1);};
}
function renderMap():void {
  const host=$('stage-map'),style=getComputedStyle(host);
  const measured=host.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  const map=projectLayout(stage,measured>0?measured:Math.max(200,Math.round(window.innerWidth*.92)-20));
  host.innerHTML=`<div class="map-plot" style="height:${map.height}px"><svg class="map-axis" viewBox="0 0 ${map.width} ${map.height}" preserveAspectRatio="none" aria-hidden="true"><line class="map-baseline" x1="${map.ticks[0].x}" x2="${map.ticks.at(-1)!.x}" y1="${map.axisY}" y2="${map.axisY}"/><line class="map-goal-span" x1="${map.startX}" x2="${map.goalX}" y1="${map.axisY}" y2="${map.axisY}"/>${map.ticks.map(tick=>`<line class="map-tick" data-tick-position="${tick.position}" x1="${tick.x}" x2="${tick.x}" y1="${map.axisY-3}" y2="${map.axisY+(tick.position%5===0?5:3)}"/>${tick.position%5===0?`<text class="map-tick-number" x="${tick.x}" y="${map.axisY+16}">${tick.position}</text>`:''}`).join('')}${map.points.map(point=>`<line class="map-leader" x1="${point.x}" x2="${point.x}" y1="${point.labelTop+18}" y2="${map.axisY-4}"/><g class="map-anchor" data-map-position="${point.position}" transform="translate(${point.x} ${map.axisY})">${point.items.some(item=>item.kind==='hazard')?'<path class="map-hazard-anchor" d="M -4 0 L 0 -8 L 4 0 Z"/>':'<circle r="3"/>'}</g>`).join('')}</svg><ol class="map-points">${map.points.map(point=>`<li class="map-point" data-layout-position="${point.position}" style="left:${point.labelLeft}px;top:${point.labelTop}px;width:${point.labelWidth}px" aria-label="${point.position}マス目：${point.items.map(item=>item.description).join('、')}"><b class="map-number">${point.position}</b><div class="map-objects">${point.items.map(item=>`<span class="map-marker marker-${item.kind}" ${item.requiresKey?'data-goal-lock="locked"':''} title="${item.description}" aria-label="${item.description}">${item.label}</span>`).join('')}</div></li>`).join('')}</ol></div>`;
  updateGoalLock();
}
function updateGoalLock():void {
  const label=state.hasKey?'ゴール（解錠済み）':'ゴール（鍵が必要）';
  document.querySelectorAll<HTMLElement>('[data-goal-lock]').forEach(marker=>{marker.dataset.goalLock=state.hasKey?'unlocked':'locked';marker.title=label;marker.setAttribute('aria-label',label);marker.innerHTML=`${icon(state.hasKey?'unlock':'lock')}ゴール`;});
}
function help():void {helpPage(0);}
function helpPage(page:number):void {
  if(busy)return;
  const pages=[
    `<h3>全部選んだら、そのままジャンプ。</h3><p>各回の選択肢から1つずつ選びます。最後の選択で、自動的にジャンプが始まります。</p><p>全部選ぶまでは、カードや「戻す」で選び直せます。</p><div class="rule-box">全ジャンプを使い、旗の座標にぴったり着地すればクリアです。途中で旗を通ってもクリアにはなりません。</div>`,
    `<h3>操作</h3><p>PCでは1〜4で選択。2択では A / D、3・4択ではA〜Dでも選べます。Zで戻す、Rでリセットできます。</p><p>画面ドラッグで視点、上下ドラッグ・ホイールでズーム。カメラは結果に影響しません。</p><p>失敗したら選択を戻し、スタートから飛び直せます。</p>`,
    `<h3>空の上の仕掛け</h3><div class="gimmick-help"><p><i class="swatch hazard"></i><b>トゲ</b> 着地すると失敗。飛び越えはOK。</p><p><i class="swatch spring-add"></i><b>+のばね</b> 次の1回に表示の数を足します。</p><p><i class="swatch boost"></i><b>×のばね</b> 残りすべての数値を表示の数倍にします。</p><p><i class="swatch warp"></i><b>ワープ</b> どちら側からでも反対側へ移動。転送は1回のみ。</p><p>⚿ <b>鍵</b> 回収してからゴールへ。</p></div><p>倍率は掛け合わせます。+の効果は倍率を掛けた後に足します。</p>`,
    `<h3>ターンで変わる仕掛け</h3><p>1ジャンプで1ターン進み、着地時の足場・障害物・ゴールで判定します。「動き」で周期と位置を確認できます。</p><p>崩れる足場は着地後に崩れます。スイッチによる反転は次の着地から有効です。</p>`,
    `<h3>選択肢と連動キャラクター</h3><p>選択変更マスに着地すると、次の1回だけ基本距離が入れ替わります。計画したA・Bの位置は変わりません。</p><p>連動キャラクターは同じ距離を跳び、それぞれワープや危険判定を受けます。最後に全員が自分のゴールへ着地する必要があります。</p>`,
  ];
  openDialog('遊び方',`<div class="help-page">${pages[page]}</div><div class="page-navigation"><button class="secondary" id="help-prev" ${page===0?'disabled':''}>前へ</button><span>${page+1} / ${pages.length}</span><button class="secondary" id="help-next" ${page===pages.length-1?'disabled':''}>次へ</button></div>`);
  $('help-prev').onclick=()=>{if(page>0)helpPage(page-1);};$('help-next').onclick=()=>{if(page<pages.length-1)helpPage(page+1);};
}
function settings():void {
  if(busy)return;
  openDialog('設定',`<div class="setting-list"><label><b>効果音</b><input id="sound-setting" type="checkbox" role="switch" ${save.settings.sound?'checked':''}></label><label><b>動きを控えめに</b><input id="motion-setting" type="checkbox" role="switch" ${save.settings.reducedMotion?'checked':''}></label><label><b>描画品質</b><select id="quality-setting"><option value="standard" ${save.settings.quality==='standard'?'selected':''}>標準</option><option value="low" ${save.settings.quality==='low'?'selected':''}>軽量</option></select></label></div><button class="text-button" id="reset-save">保存データを初期化</button>`);
  $<HTMLInputElement>('sound-setting').onchange=e=>{save.settings.sound=(e.target as HTMLInputElement).checked;store();};
  $<HTMLInputElement>('motion-setting').onchange=e=>{save.settings.reducedMotion=(e.target as HTMLInputElement).checked;store();scene?.configure(save.settings);};
  $<HTMLSelectElement>('quality-setting').onchange=e=>{save.settings.quality=(e.target as HTMLSelectElement).value as 'standard'|'low';store();scene?.configure(save.settings);};
  $('reset-save').onclick=()=>{openDialog('保存データの初期化',`<p>クリア記録・挑戦回数・設定をすべて初期化します。</p><div class="result-actions"><button id="confirm-reset" class="danger">初期化する</button><button id="cancel-reset" class="secondary">キャンセル</button></div>`);$('confirm-reset').onclick=()=>{save=freshSave();store();closeDialog();showHome();toast('保存データを初期化しました。');};$('cancel-reset').onclick=settings;};
}
function about():void {openDialog('ABOUT Jumping Takashi',`<div class="about-copy"><p>参考：<a href="https://atcoder.jp/contests/abc240/tasks/abc240_c" target="_blank" rel="noopener noreferrer">AtCoder ABC240 C「Jumping Takahashi」</a>。本作は非公式で、AtCoderおよび関係者とは関係ありません。</p><p>問題文・入出力例・ロゴ・画像は使用していません。ステージ、キャラクター、デザイン、コードは独自制作です。</p></div>`);}
function showHome():void {
  if(busy)return;courseHub.close();customPlay=null;closeDialog();playing=false;state=initialState();stage=STAGES[0];scene?.setStage(stage,state);$('title-screen').hidden=false;$('footer').hidden=false;$('game-ui').hidden=true;$('world').classList.add('title-world');document.body.classList.remove('in-game','course-mode','course-browse');fallback();
}
$('play').onclick=()=>start(nextStageId());$('start-over').onclick=()=>start(1);$('title-stages').onclick=stageMenu;$('home').onclick=showHome;$('stages').onclick=stageMenu;$('help').onclick=help;$('settings').onclick=settings;$('about').onclick=about;$('camera').onclick=()=>scene?.resetCamera();
  $('previous-stage').onclick=()=>start(adjacentStageId(stage.id,-1));
  $('next-play-stage').onclick=()=>start(adjacentStageId(stage.id,1));
$('dynamic-info').onclick=()=>dynamicInfo(0);
function dynamicInfo(page:number):void {
  const rules=stage.dynamic;if(!rules||busy)return;
  const rows=[...rules.platforms.map((c,i)=>`足場${i+1}：${c.positions.join(' → ')} ／ ${c.active.map(a=>a?'有効':'消失').join(' → ')}${c.switchId?` ／ スイッチ ${escapeHtml(c.switchId)}`:''}`),...rules.hazards.map((c,i)=>`障害物${i+1}：${c.positions.join(' → ')} ／ ${c.active.map(a=>a?'有効':'無効').join(' → ')}${c.switchId?` ／ スイッチ ${escapeHtml(c.switchId)}`:''}`),...rules.collapsing.map(p=>`${p}：着地後に崩壊`),...Object.entries(rules.switches).map(([p,id])=>`${p}：スイッチ ${escapeHtml(id)}`),...Object.entries(rules.nextChoices).map(([p,values])=>`${p}：次の選択肢 ${values.join(' / ')}`),...(rules.goal.length>1?[`ゴール：${rules.goal.join(' → ')}`]:[]),...rules.companions.map((c,i)=>`キャラクター${i+2}：${c.start} → ゴール ${c.goal}`)];
  const perPage=window.innerWidth<600||window.innerHeight<650?2:4;
  const pages=Math.max(1,Math.ceil(rows.length/perPage));page=Math.max(0,Math.min(page,pages-1));
  openDialog('仕掛けの動き',`<div class="help-page"><p>各列は開始時 → 1回目の着地時 → … の順で、末尾から繰り返します。</p>${rows.slice(page*perPage,page*perPage+perPage).map(row=>`<p>${row}</p>`).join('')}</div><div class="page-navigation"><button class="secondary" id="dynamic-prev" ${page?'':'disabled'}>前へ</button><span>${page+1} / ${pages}</span><button class="secondary" id="dynamic-next" ${page<pages-1?'':'disabled'}>次へ</button></div>`);
  $('dynamic-prev').onclick=()=>dynamicInfo(page-1);$('dynamic-next').onclick=()=>dynamicInfo(page+1);
}
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();}});
document.addEventListener('keydown',e=>{
  if(!playing||busy||dialog.open||e.repeat||e.ctrlKey||e.metaKey||e.altKey||['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement).tagName))return;
  const key=e.key.toLowerCase(),turn=plan.findIndex(choice=>choice===null);
  const count=stage.turns[Math.max(0,turn)].length;
  let choice:number|null=null;
  if(/^[1-9]$/.test(key))choice=Number(key)-1;
  else if(key==='arrowleft')choice=0;else if(key==='arrowright')choice=1;
  else if(count===2){if(key==='a')choice=0;else if(key==='b'||key==='d')choice=1;}
  else if(/^[a-d]$/.test(key))choice=key.charCodeAt(0)-97;
  if(choice!==null){e.preventDefault();choose(choice);}
  else if(key==='z'){e.preventDefault();goBack();}else if(key==='r'){e.preventDefault();retry();}
});
window.addEventListener('pagehide',()=>{scene?.dispose();void audio?.close();});
window.addEventListener('resize',()=>{if(playing)renderMap();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
showHome();

$('official-courses').onclick=stageMenu;$('create-course').onclick=()=>courseHub.openEditor();$('community-courses').onclick=()=>{void courseHub.browse();};$('my-courses').onclick=()=>courseHub.openMine();$('course-back').onclick=()=>{if(!busy)customPlay?.back();};void courseHub.restore();

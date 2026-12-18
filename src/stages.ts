import { initialState, jump, type Choice, type SpringEffect, type Stage } from './game';
import { LEGACY_REGULAR_STAGE_COUNT, STAGE_COUNT } from './config';
import dynamicStages from './dynamic-stages.json';

const chapters = [
  ['FIRST STEPS','はじめの一歩','すべてのジャンプを使って、旗のあるマスへ。'],
  ['THINK AHEAD','先を読む',''],
  ['MIND THE GAP','足もとに注意','赤いトゲには着地できません。飛び越えるのはOK。'],
  ['BACK & FORTH','行ったり来たり','マイナスは後方ジャンプ。ゴールを通り越しても大丈夫。'],
  ['SPRINGS','ばねの力','＋は次の1回、×は残りすべてのジャンプに働きます。'],
  ['SPACE HOP','空間を越えて','紫のワープはどちら側からでも入れます。'],
  ['KEY TO HOME','帰り道の鍵','金色の鍵を集めてから、最後のジャンプでゴールへ。'],
  ['ALL TOGETHER','空のパズル','これまでの仕掛けを組み合わせて、ぴったりのルートを探そう。'],
] as const;
const names=[['小さな出発','ふたつの道','空の散歩','ちょうどいい距離','最初のひらめき'],['遠回りの答え','数をつなぐ','雲の向こう','あと何マス？','先を読む人'],['赤い足もと','ひとつ飛ばし','雲間のトゲ','安全な着地','見えない近道'],['一歩もどって','旗の向こうへ','引き算の旅','折り返し地点','行って、帰って'],['はずむ足場','倍のひらめき','小さく、大きく','連続ジャンプ台','空への助走'],['紫の入り口','空間の近道','ふたつの空','ワープの先で','瞬間旅行'],['鍵のありか','寄り道の理由','鍵を連れて','金色の旅路','帰り道を探して'],['仕掛けの交差点','戻って倍に','鍵と扉','雲の迷路','最後の寄り道','空間の引き算','はずむ帰り道','鍵の向こう側','遠くの近道','計算する空','一歩先の景色','空の設計図','ひらめきの連鎖','星に届くまで','EXACTLY YOU']];

const addSpring=(value:number):SpringEffect=>({kind:'add',value});
const multiplySpring=(value:number):SpringEffect=>({kind:'multiply',value});
const SPRING_SEQUENCES:readonly (readonly SpringEffect[])[]=[
  [addSpring(3)],[addSpring(5)],[multiplySpring(3)],
  [addSpring(2),multiplySpring(2)],[multiplySpring(4),addSpring(7)],
];
// Isolate each first appearance, then carry earlier mechanics forward.
const EARLY_MIXED:Readonly<Record<number,Pick<Stage,'turns'|'goal'|'hazards'|'springs'|'warps'|'key'>>>={
  26:{turns:[[2,5],[1,4],[3,6],[2,4],[1,3]],goal:25,hazards:[],springs:{},warps:{12:18},key:null},
  27:{turns:[[1,4],[2,5],[1,3],[2,6],[1,4],[2,5]],goal:20,hazards:[9],springs:{},warps:{6:15},key:null},
  28:{turns:[[3,5],[2,4],[-4,-6],[1,3],[2,4],[1,3]],goal:14,hazards:[],springs:{16:addSpring(3)},warps:{7:16},key:null},
  29:{turns:[[2,5],[1,3],[2,4],[-1,-3],[2,5],[1,4]],goal:33,hazards:[],springs:{2:multiplySpring(2)},warps:{6:15},key:null},
  30:{turns:[[1,4],[2,5],[3,6],[-2,-4],[1,3],[2,5]],goal:21,hazards:[4],springs:{7:addSpring(2)},warps:{10:19},key:null},
  31:{turns:[[2,5],[1,4],[2,6],[1,3],[2,5],[1,4]],goal:24,hazards:[],springs:{},warps:{},key:2},
  32:{turns:[[1,4],[3,6],[2,5],[-1,-4],[2,3],[1,5]],goal:19,hazards:[],springs:{},warps:{7:14},key:6},
  33:{turns:[[3,6],[1,4],[-2,-5],[2,7],[1,5],[2,4]],goal:9,hazards:[-1],springs:{},warps:{},key:6},
  34:{turns:[[2,4],[1,5],[3,6],[-1,-3],[2,5],[1,4]],goal:20,hazards:[],springs:{6:multiplySpring(2)},warps:{12:20},key:3},
  35:{turns:[[1,5],[2,4],[1,3],[-2,-5],[2,6],[1,4],[2,3]],goal:24,hazards:[11],springs:{7:addSpring(3)},warps:{10:18},key:13},
};
// Keep the end of THINK AHEAD authored: the former modulo-based recipe
// dropped from seven turns in stage 8 to five in stage 9.
const THINK_AHEAD_FINALE:Readonly<Record<number,{turns:Stage['turns'];goal:number}>>={
  9:{turns:[[2,4],[3,7],[1,8],[4,7],[2,8],[3,8],[1,9]],goal:33},
  10:{turns:[[3,7],[8,1],[4,7],[2,11],[9,3],[2,7],[1,9],[6,4]],goal:42},
};
interface MixedRecipe {
  turns:readonly (readonly [number,number])[]; route:readonly Choice[];
  springs:readonly (readonly [number,SpringEffect])[];
  warp?:readonly [number,number]; keyAfter?:number; hazard:number; goal?:number;
}
// Each finale has its own sequence and placement, rather than five numeric reskins.
// Spring/warp indexes refer to the authored route's landing after that turn.
const MIXED:readonly MixedRecipe[]=[
  {"turns":[[2,5],[1,4],[1,-3],[3,6],[2,5],[1,3],[2,5],[-2,-4]],"route":[0,0,1,0,0,0,0,0],"springs":[[3,{"kind":"add","value":3}]],"keyAfter":0,"hazard":16},
  {"turns":[[3,7],[2,-2],[2,5],[-1,-4],[1,3],[1,4],[4,6],[2,4]],"route":[1,1,1,1,1,0,0,0],"springs":[[0,{"kind":"multiply","value":2}]],"warp":[4,-7],"hazard":5,"goal":44},
  {"turns":[[4,8],[2,6],[-3,-5],[2,-4],[1,4],[3,7],[-2,-6],[1,3]],"route":[1,1,0,0,0,0,0,0],"springs":[[4,{"kind":"add","value":7}]],"keyAfter":1,"hazard":20},
  {"turns":[[1,4],[3,5],[2,6],[-1,-3],[2,4],[1,-2],[1,5],[2,3]],"route":[1,0,1,0,0,0,0,0],"springs":[[0,{"kind":"add","value":2}],[3,{"kind":"multiply","value":3}]],"hazard":11},
  {"turns":[[-2,3],[2,6],[1,4],[3,5],[-2,-5],[2,7],[2,5],[1,12]],"route":[0,1,0,1,0,0,0,0],"springs":[[4,{"kind":"multiply","value":2}]],"warp":[2,-12],"keyAfter":3,"hazard":-14},
  {"turns":[[5,9],[-2,-4],[1,4],[2,5],[1,3],[-1,2],[-1,-5],[2,6]],"route":[0,0,0,1,0,0,1,0],"springs":[],"warp":[3,6],"keyAfter":4,"hazard":13,"goal":11},
  {"turns":[[2,5],[1,3],[2,4],[1,5],[3,-1],[-2,-4],[2,3],[1,4]],"route":[0,1,0,0,0,0,1,0],"springs":[[0,{"kind":"multiply","value":3}],[1,{"kind":"add","value":2}]],"keyAfter":3,"hazard":34},
  {"turns":[[3,6],[1,5],[2,7],[-3,-6],[2,4],[-1,-5],[-2,3],[2,6]],"route":[0,1,0,0,0,0,1,0],"springs":[[0,{"kind":"add","value":7}],[4,{"kind":"multiply","value":2}]],"warp":[2,9],"keyAfter":5,"hazard":29},
  {"turns":[[2,4],[3,6],[1,5],[-2,-3],[2,7],[2,-2],[1,4],[-1,-5]],"route":[0,0,0,0,1,1,1,0],"springs":[[2,{"kind":"multiply","value":4}]],"warp":[4,-4],"keyAfter":6,"hazard":-2},
  {"turns":[[-3,5],[2,-4],[3,7],[1,4],[-2,-6],[3,5],[1,2],[2,4]],"route":[1,0,0,0,0,0,1,1],"springs":[[1,{"kind":"add","value":3}],[2,{"kind":"multiply","value":2}]],"warp":[4,5],"keyAfter":6,"hazard":22},
  {"turns":[[-2,3],[1,-2],[2,5],[1,4],[3,6],[2,4],[-1,-4],[2,5]],"route":[0,0,1,0,0,0,1,0],"springs":[[0,{"kind":"multiply","value":2}],[4,{"kind":"add","value":7}]],"keyAfter":3,"hazard":4},
  {"turns":[[3,8],[1,4],[2,6],[-1,-5],[-2,4],[3,5],[1,4],[2,3]],"route":[0,0,1,0,0,0,0,0],"springs":[[2,{"kind":"multiply","value":3}]],"warp":[0,-8],"keyAfter":5,"hazard":-4},
  {"turns":[[4,7],[-2,-5],[1,-3],[1,3],[2,6],[1,4],[-3,-6],[2,5]],"route":[0,0,0,1,1,0,0,1],"springs":[[4,{"kind":"add","value":2}],[5,{"kind":"multiply","value":4}]],"keyAfter":0,"hazard":18},
  {"turns":[[-2,4],[2,-3],[-1,-4],[3,5],[1,4],[2,7],[-2,-3],[1,3]],"route":[0,0,1,0,0,0,1,0],"springs":[[0,{"kind":"add","value":3}],[3,{"kind":"multiply","value":4}]],"warp":[2,-6],"keyAfter":6,"hazard":20},
  {"turns":[[2,6],[-1,4],[3,7],[-2,-5],[2,4],[1,3],[-1,-4],[2,-5]],"route":[0,1,1,0,1,0,0,0],"springs":[[1,{"kind":"multiply","value":3}],[4,{"kind":"add","value":7}]],"warp":[3,8],"keyAfter":6,"hazard":2},
];

function placeRoute(stage:Stage,route:readonly Choice[],placement:Pick<MixedRecipe,'springs'|'warp'|'keyAfter'>){
  const springs:Record<number,SpringEffect>={},warps:Record<number,number>={};
  stage.springs=springs;stage.warps=warps;
  let state=initialState();
  route.forEach((choice,turn)=>{
    let next=jump(stage,state,choice);
    if(placement.warp?.[0]===turn){
      const landing=next.history.at(-1)!.landing;
      warps[landing]=landing+placement.warp[1];next=jump(stage,state,choice);
    }
    const spring=placement.springs.find(([after])=>after===turn)?.[1];
    if(spring){springs[next.position]=spring;next=jump(stage,state,choice);}
    state=next;
  });
  stage.goal=state.position;
  if(placement.keyAfter!==undefined)stage.key=state.history[placement.keyAfter].destination;
  let verified=initialState();for(const choice of route)verified=jump(stage,verified,choice);
  stage.goal=verified.position;
  if(placement.keyAfter!==undefined)stage.key=verified.history[placement.keyAfter].destination;
  let final=initialState();for(const choice of route)final=jump(stage,final,choice);
  return final;
}

function mixedStage(id:number):Stage {
  const recipe=MIXED[id-36];
  const stage:Stage={id,name:names[7][id-36],chapter:chapters[7][0],description:'',turns:recipe.turns,goal:0,hazards:[],springs:{},warps:{},key:null};
  placeRoute(stage,recipe.route,recipe);
  stage.goal=recipe.goal??stage.goal;
  // Each hazard blocks an otherwise complete winning plan, while leaving
  // a safe solution. Tests independently enumerate both kinds of route.
  stage.hazards=[recipe.hazard];
  stage.description=[Object.keys(stage.springs).length?'ばね':'',Object.keys(stage.warps).length?'ワープ':'',stage.key!==null?'鍵':'',stage.hazards.length?'トゲ':''].filter(Boolean).join('・')+'のステージ。';
  return stage;
}

// Deterministic authored recipes. Each builds a distinct route and places its gimmicks
// along that route. The route is discarded; the solver independently validates exports.
function createStage(id:number):Stage {
  if(id>=36)return mixedStage(id);
  const chapter=Math.floor((id-1)/5),variant=(id-1)%5;
  const early=EARLY_MIXED[id];
  if(early)return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:'',...early};
  const finale=THINK_AHEAD_FINALE[id];
  if(finale)return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:chapters[chapter][2],...finale,hazards:[],springs:{},warps:{},key:null};
  if(id===11)return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:chapters[chapter][2],turns:[[1,3],[2,4],[3,5],[1,4]],goal:11,hazards:[3],springs:{},warps:{},key:null};
  const n=chapter===0?[2,3,3,4,4][variant]:chapter===1?5+variant:4+variant%2;
  const turns:[number,number][]=[]; const route:Choice[]=[];
  for(let t=0;t<n;t++) {
    const a=1+(t+variant)%3;const b=a+2+(variant+t)%2;
    turns.push([a,b]);route.push(((t+variant+Math.floor(variant/3))%3===1?1:0));
  }
  const hazards:number[]=[];
  const useBack=chapter===3;
  const useBoost=chapter===4;
  // Introductory boost puzzles require their new mechanic: their goals
  // exceed the maximum total distance obtainable from ordinary jumps.
  if(useBoost) {route.fill(1);route[n-2]=0;}
  if(useBack) turns[n-1]=[-(2+variant%3),-(5+variant%2)];
  const stage:Stage={id,name:names[chapter][variant],chapter:chapters[chapter][0],description:chapters[chapter][2],turns,goal:0,hazards:[],springs:{},warps:{},key:null};
  const placements:(readonly [number,SpringEffect])[]=useBoost?SPRING_SEQUENCES[variant].map((effect,index)=>[index===0?0:2,effect] as const):[];
  const state=placeRoute(stage,route,{springs:placements});
  const visited=state.history.map(step=>step.destination);
  if(chapter===2) {
    // Authored positions block complete alternative solutions, not merely
    // reachable landings. Stage 11 has its own introductory fork above.
    hazards.push([3,2,5,1,4][variant]);
  }
  const decoySprings:number[]=[];
  const springs={...stage.springs};
  if(id===22||id===25){
    const candidate=turns[0][route[0]===0?1:0];
    if(!visited.includes(candidate)&&!hazards.includes(candidate)){
      springs[candidate]=id===22?multiplySpring(3):addSpring(2);
      decoySprings.push(candidate);
    }
  }
  return {...stage,hazards:[...new Set(hazards)],springs,decoySprings};
}
// New stages use one choice count throughout. Every choice participates in
// a complete winning plan; these are independent puzzles, not copies of 1–50.
const EXTENDED:readonly Omit<Stage,'id'|'chapter'|'description'>[]=[
  {name:'三つの道',turns:[[2,5,8],[1,4,7],[3,5,9],[2,6,7],[1,3,8],[-2,-5,-7],[2,4,9]],goal:36,hazards:[],springs:{},warps:{},key:null},
  {name:'三角の迂回路',turns:[[3,6,8],[2,5,9],[-1,-4,-6],[1,4,7],[2,3,8],[1,5,6],[2,6,9]],goal:38,hazards:[11],springs:{},warps:{},key:null},
  {name:'はずみを数えて',turns:[[1,4,7],[2,5,8],[3,6,9],[-2,-4,-7],[1,5,6],[2,4,8],[1,3,7]],goal:14,hazards:[],springs:{9:addSpring(5)},warps:{},key:null},
  {name:'倍からの帰り道',turns:[[2,5,7],[1,4,8],[2,3,6],[-1,-3,-5],[1,4,7],[2,5,9],[-2,-4,-6]],goal:37,hazards:[3],springs:{9:multiplySpring(2)},warps:{},key:null},
  {name:'鍵と三つの空',turns:[[2,4,8],[1,5,7],[2,6,9],[-2,-5,-8],[1,3,6],[2,4,7],[1,5,8]],goal:12,hazards:[],springs:{},warps:{10:-3},key:8},
  {name:'四つの可能性',turns:[[1,3,6,8],[2,5,7,9],[1,4,6,8],[-1,-3,-5,-7],[2,4,7,9],[1,3,5,8],[2,5,6,9]],goal:40,hazards:[16],springs:{10:addSpring(3)},warps:{},key:null},
  {name:'交差する近道',turns:[[2,4,7,9],[-1,-2,-5,-7],[1,3,6,8],[2,5,7,9],[1,4,6,8],[-2,-4,-6,-8],[2,3,7,9]],goal:27,hazards:[1],springs:{},warps:{6:18,23:8},key:null},
  {name:'倍の先の鍵',turns:[[1,4,6,9],[2,3,7,8],[1,5,6,9],[-2,-3,-6,-8],[2,4,7,9],[1,3,5,8],[2,4,6,9]],goal:25,hazards:[],springs:{11:multiplySpring(2)},warps:{},key:5},
  {name:'四方からの帰還',turns:[[2,3,6,9],[1,4,7,8],[-1,-4,-6,-9],[2,5,7,9],[1,3,6,8],[2,4,7,9],[-2,-3,-5,-8]],goal:11,hazards:[],springs:{7:multiplySpring(2)},warps:{12:-4},key:5},
  {name:'空の方程式',turns:[[1,3,6,8],[2,4,7,9],[-1,-3,-5,-8],[1,4,6,9],[2,3,5,8],[1,4,7,9],[-2,-4,-6,-9],[2,5,7,8]],goal:13,hazards:[-2],springs:{10:multiplySpring(2),17:addSpring(5)},warps:{14:3},key:7},
];
// Test-only metadata identifies entrances, never different in-game behavior.
// These real warps spoil otherwise winning plans; safe alternatives remain.
const DECOY_WARPS:Readonly<Record<number,Readonly<Record<number,number>>>>={
  39:{20:28},44:{9:17},47:{11:19},53:{'-1':-9},57:{3:-12},60:{18:29},
};
export const STAGES:readonly Stage[]=[
  ...Array.from({length:LEGACY_REGULAR_STAGE_COUNT},(_,i)=>createStage(i+1)),
  ...EXTENDED.map((stage,index)=>({...stage,id:LEGACY_REGULAR_STAGE_COUNT+1+index,chapter:chapters[7][0],description:''})),
].map(stage=>{
  const decoys=DECOY_WARPS[stage.id];
  return decoys?{...stage,warps:{...stage.warps,...decoys},decoyWarps:Object.keys(decoys).map(Number)}:stage;
}).concat(dynamicStages as unknown as Stage[]);
if(STAGES.length!==STAGE_COUNT)throw new Error('Stage count does not match the catalog.');

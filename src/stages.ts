import { applySpring, initialState, jump, type Choice, type SpringEffect, type Stage } from './game';

const chapters = [
  ['FIRST STEPS','はじめの一歩','すべてのジャンプを使って、旗のあるマスへ。'],
  ['THINK AHEAD','先を読む',''],
  ['MIND THE GAP','足もとに注意','赤いトゲには着地できません。飛び越えるのはOK。'],
  ['BACK & FORTH','行ったり来たり','マイナスは後方ジャンプ。ゴールを通り越しても大丈夫。'],
  ['SPRINGS','ばねの力','ばねに触れると、次の1回だけ距離に+5、または距離が×2。'],
  ['SPACE HOP','空間を越えて','紫のワープに着地すると、線で結ばれた出口へ移動。'],
  ['KEY TO HOME','帰り道の鍵','金色の鍵を集めてから、最後のジャンプでゴールへ。'],
  ['ALL TOGETHER','空のパズル','これまでの仕掛けを組み合わせて、ぴったりのルートを探そう。'],
] as const;
const names=[['小さな出発','ふたつの道','空の散歩','ちょうどいい距離','最初のひらめき'],['遠回りの答え','数をつなぐ','雲の向こう','あと何マス？','先を読む人'],['赤い足もと','ひとつ飛ばし','雲間のトゲ','安全な着地','見えない近道'],['一歩もどって','旗の向こうへ','引き算の旅','折り返し地点','行って、帰って'],['はずむ足場','倍のひらめき','小さく、大きく','連続ジャンプ台','空への助走'],['紫の入り口','空間の近道','ふたつの空','ワープの先で','瞬間旅行'],['鍵のありか','寄り道の理由','鍵を連れて','金色の旅路','帰り道を探して'],['仕掛けの交差点','戻って倍に','鍵と扉','雲の迷路','最後の寄り道','空間の引き算','はずむ帰り道','鍵の向こう側','遠くの近道','計算する空','一歩先の景色','空の設計図','ひらめきの連鎖','星に届くまで','EXACTLY YOU']];

const ADD:SpringEffect={kind:'add',value:5},DOUBLE:SpringEffect={kind:'multiply',value:2};
// Keep the end of THINK AHEAD authored: the former modulo-based recipe
// dropped from seven turns in stage 8 to five in stage 9.
const THINK_AHEAD_FINALE:Readonly<Record<number,{turns:Stage['turns'];goal:number}>>={
  9:{turns:[[2,4],[3,7],[1,8],[4,7],[2,8],[3,8],[1,9]],goal:33},
  10:{turns:[[3,7],[8,1],[4,7],[2,11],[9,3],[2,7],[1,9],[6,4]],goal:42},
};
interface MixedRecipe {
  turns:readonly (readonly [number,number])[]; route:readonly Choice[];
  springs:readonly (readonly [number,SpringEffect])[];
  warp?:readonly [number,number]; keyAfter?:number; hazard:number;
}
// Each finale has its own sequence and placement, rather than five numeric reskins.
// Spring/warp indexes refer to the authored route's landing after that turn.
const MIXED:readonly MixedRecipe[]=[
  {turns:[[2,5],[1,4],[3,6],[2,5],[1,3],[-2,-4]],route:[0,1,0,1,0,0],springs:[[2,ADD]],keyAfter:0,hazard:3},
  {turns:[[3,7],[2,5],[-1,-4],[1,3],[4,6],[2,5]],route:[0,1,0,1,1,0],springs:[[0,DOUBLE]],warp:[3,-7],hazard:7},
  {turns:[[4,8],[2,6],[-3,-5],[1,4],[3,7],[-2,-6],[1,3]],route:[0,1,0,0,1,1,0],springs:[[3,ADD]],keyAfter:1,hazard:16},
  {turns:[[1,4],[3,5],[2,6],[-1,-3],[2,4],[1,5],[2,3]],route:[1,0,1,0,0,1,0],springs:[[0,ADD],[3,DOUBLE]],hazard:25},
  {turns:[[2,6],[1,4],[3,5],[-2,-5],[2,7],[1,11]],route:[0,0,1,0,1,0],springs:[[3,DOUBLE]],warp:[1,-12],keyAfter:2,hazard:-2},
  {turns:[[5,9],[-2,-4],[2,5],[1,3],[-1,-5],[2,6]],route:[0,0,1,0,1,0],springs:[],warp:[2,6],keyAfter:3,hazard:9},
  {turns:[[2,5],[1,3],[2,4],[1,5],[-2,-4],[2,3],[1,4]],route:[0,1,0,0,0,1,0],springs:[[0,DOUBLE],[1,ADD]],keyAfter:3,hazard:5},
  {turns:[[3,6],[2,7],[-3,-6],[2,4],[-1,-5],[2,6]],route:[0,0,1,1,0,0],springs:[[0,ADD],[3,DOUBLE]],warp:[1,9],keyAfter:4,hazard:16},
  {turns:[[2,4],[3,6],[1,5],[-2,-3],[2,7],[1,4],[-1,-5]],route:[1,0,1,0,1,0,0],springs:[[2,DOUBLE]],warp:[4,-4],keyAfter:5,hazard:2},
  {turns:[[1,5],[2,4],[3,7],[1,4],[-2,-6],[3,5],[1,2],[2,4]],route:[1,0,0,1,0,0,1,0],springs:[[1,ADD]],warp:[4,5],keyAfter:6,hazard:23},
  {turns:[[-2,3],[2,5],[1,4],[3,6],[-1,-4],[2,5]],route:[0,1,0,0,1,0],springs:[[0,DOUBLE],[3,ADD]],keyAfter:2,hazard:3},
  {turns:[[3,8],[1,4],[2,6],[-1,-5],[3,5],[1,4],[2,3]],route:[0,1,0,0,1,0,0],springs:[[2,DOUBLE]],warp:[0,-8],keyAfter:4,hazard:-4},
  {turns:[[4,7],[-2,-5],[1,3],[2,6],[1,4],[-3,-6],[2,5]],route:[0,0,1,0,1,0,0],springs:[[3,ADD],[4,DOUBLE]],keyAfter:0,hazard:3},
  {turns:[[1,4],[2,6],[-1,-4],[3,5],[1,4],[2,7],[-2,-3],[1,3]],route:[1,0,0,0,1,0,1,0],springs:[[0,ADD],[4,DOUBLE]],warp:[2,-6],keyAfter:6,hazard:1},
  {turns:[[2,6],[1,4],[3,7],[-2,-5],[2,4],[1,3],[-1,-4],[2,5]],route:[0,1,0,1,0,1,0,0],springs:[[1,DOUBLE],[4,ADD]],warp:[3,8],keyAfter:6,hazard:8},
];

function mixedStage(id:number):Stage {
  const recipe=MIXED[id-36];const springs:Record<number,SpringEffect>={},warps:Record<number,number>={};
  let position=0,effect:SpringEffect|null=null;
  recipe.route.forEach((choice,turn)=>{
    position+=applySpring(recipe.turns[turn][choice],effect);effect=null;
    if(recipe.warp?.[0]===turn){warps[position]=position+recipe.warp[1];position=warps[position];}
    const spring=recipe.springs.find(([after])=>after===turn)?.[1];
    if(spring){springs[position]=spring;effect=spring;}
  });
  const stage:Stage={id,name:names[7][id-36],chapter:chapters[7][0],description:'ばね・ワープ・鍵を組み合わせたステージ。',turns:recipe.turns,goal:position,hazards:[],springs,warps,key:null};
  // Replay the real rules, including revisiting springs, before setting goal/key.
  let state=initialState();for(const choice of recipe.route)state=jump(stage,state,choice);
  stage.goal=state.position;
  if(recipe.keyAfter!==undefined)stage.key=state.history[recipe.keyAfter].destination;
  // Each hazard blocks an otherwise complete winning plan, while leaving
  // a safe solution. Tests independently enumerate both kinds of route.
  stage.hazards=[recipe.hazard];
  stage.description=[Object.keys(springs).length?'ばね':'',Object.keys(warps).length?'ワープ':'',stage.key!==null?'鍵':'',stage.hazards.length?'トゲ':''].filter(Boolean).join('・')+'のステージ。';
  return stage;
}

// Deterministic authored recipes. Each builds a distinct route and places its gimmicks
// along that route. The route is discarded; the solver independently validates exports.
function createStage(id:number):Stage {
  if(id>=36)return mixedStage(id);
  const chapter=Math.floor((id-1)/5),variant=(id-1)%5;
  const finale=THINK_AHEAD_FINALE[id];
  if(finale)return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:chapters[chapter][2],...finale,hazards:[],springs:{},warps:{},key:null};
  if(id===11)return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:chapters[chapter][2],turns:[[1,3],[2,4],[3,5],[1,4]],goal:11,hazards:[3],springs:{},warps:{},key:null};
  const n=chapter===0?[2,3,3,4,4][variant]:chapter===1?5+variant:4+variant%2;
  const turns:[number,number][]=[]; const route:Choice[]=[];
  for(let t=0;t<n;t++) {
    const a=1+(t+variant)%3;const b=a+2+(variant+t)%2;
    turns.push([a,b]);route.push(((t+variant+Math.floor(variant/3))%3===1?1:0));
  }
  const hazards:number[]=[]; const springs:Record<number,SpringEffect>={};const warps:Record<number,number>={};
  let key:number|null=null;let position=0;let spring:SpringEffect|null=null;const visited:number[]=[];
  const useBack=chapter===3;
  const useBoost=chapter===4;
  const useWarp=chapter===5;
  const useKey=chapter===6;
  // Introductory boost/warp puzzles require their new mechanic: their goals
  // exceed the maximum total distance obtainable from ordinary jumps.
  if(chapter===4||chapter===5) {route.fill(1);route[n-2]=0;}
  if(useBack) turns[n-1]=[-(2+variant%3),-(5+variant%2)];
  for(let t=0;t<n;t++) {
    position+=applySpring(turns[t][route[t]],spring);spring=null;
    if(useWarp&&t===1) {warps[position]=position+(chapter===5?6:3)+variant%4;position=warps[position];}
    if(useBoost&&(t===0||(variant>=3&&t===2))) {
      const addFirst=variant<2||variant===3;
      const add=t===0?addFirst:!addFirst;
      spring=add?{kind:'add',value:5}:{kind:'multiply',value:2};springs[position]=spring;
    }
    if(useKey&&t===1) key=position;
    visited.push(position);
  }
  if(chapter===2) {
    // Authored positions block complete alternative solutions, not merely
    // reachable landings. Stage 11 has its own introductory fork above.
    hazards.push([3,2,5,1,4][variant]);
  }
  const decoySprings:number[]=[];
  if(id===22||id===25){
    const candidate=turns[0][route[0]===0?1:0];
    if(!visited.includes(candidate)&&!hazards.includes(candidate)){
      springs[candidate]=id===22?{kind:'multiply',value:2}:{kind:'add',value:5};
      decoySprings.push(candidate);
    }
  }
  return {id,name:names[chapter][variant],chapter:chapters[chapter][0],description:decoySprings.length?'使うばねを考えて、ぴったりゴールへ。':chapters[chapter][2],turns,goal:position,hazards:[...new Set(hazards)],springs,warps,key,decoySprings};
}
export const STAGES:readonly Stage[]=Array.from({length:50},(_,i)=>createStage(i+1));

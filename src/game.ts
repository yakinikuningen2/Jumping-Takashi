import {dynamicInitial,dynamicStep,dynamicGoal,type DynamicRules,type DynamicState} from './dynamic.ts';
export type Choice = number;
export type SpringEffect = Readonly<{kind:'add'|'multiply'; value:number}>;
export interface Stage {
  id: number; name: string; chapter: string; description: string;
  turns: readonly (readonly number[])[]; goal: number;
  hazards: readonly number[]; springs: Readonly<Record<number,SpringEffect>>;
  // Store each bidirectional pair once; both coordinates are entrances.
  warps: Readonly<Record<number, number>>; key: number | null;
  decoySprings?:readonly number[];
  decoyWarps?:readonly number[];
  dynamic?:DynamicRules;
}
export type Status = 'playing' | 'clear' | 'failed';
export interface Snapshot { position: number; turn: number; spring:SpringEffect|null; multiplier:number; hasKey: boolean; status: Status; reason: string; dynamic?:DynamicState }
export interface Step { choice: Choice; distance: number; landing: number; destination: number; before: Snapshot }
export interface GameState extends Snapshot { history: readonly Step[] }
export const initialState = (): GameState => ({position:0,turn:0,spring:null,multiplier:1,hasKey:false,status:'playing',reason:'',history:[]});
export function applySpring(distance:number,spring:SpringEffect|null):number {return spring===null?distance:spring.kind==='add'?distance+spring.value:distance*spring.value;}
export function springLabel(spring:SpringEffect):string {return spring.kind==='add'?`+${spring.value}`:`×${spring.value}`;}
export function jumpDistance(distance:number,state:Pick<Snapshot,'multiplier'|'spring'>):number {return applySpring(distance*state.multiplier,state.spring);}
export function warpDestination(warps:Stage['warps'],position:number):number {
  if(warps[position]!==undefined)return warps[position];
  const reverse=Object.entries(warps).find(([,other])=>other===position);
  return reverse?Number(reverse[0]):position;
}
function stateKey(state:GameState):string {return `${state.position}:${state.multiplier}:${state.spring?.kind??''}:${state.spring?.value??0}:${state.hasKey}:${JSON.stringify(state.dynamic??null)}`;}
export function jump(stage: Stage, state: GameState, choice: Choice): GameState {
  if (state.status !== 'playing' || !stage.turns[state.turn]) return state;
  if(!Number.isInteger(choice)||choice<0||choice>=stage.turns[state.turn].length)return state;
  const base=state.dynamic?.nextChoices?.[choice]??stage.turns[state.turn][choice];
  const distance = jumpDistance(base,state);
  const landing = state.position + distance;
  const destination = warpDestination(stage.warps,landing);
  const { history, ...before } = state;
  const next: GameState = {...state, position:destination,turn:state.turn+1,spring:null,
    history:[...history,{choice,distance,landing,destination,before}]};
  if (stage.hazards.includes(landing) || stage.hazards.includes(destination)) {
    return {...next,status:'failed',reason:'トゲに当たった'};
  }
  if(stage.dynamic){
    const previous=state.dynamic??dynamicInitial(stage.dynamic);
    const dynamic=dynamicStep(stage.dynamic,previous,distance,stage.turns.length,p=>warpDestination(stage.warps,p));
    next.dynamic=dynamic;
    if(dynamic.status==='failed')return {...next,status:'failed',reason:dynamic.reason};
    for(const p of previous.companions){const raw=p+distance,settled=warpDestination(stage.warps,raw);if(stage.hazards.includes(raw)||stage.hazards.includes(settled))return {...next,status:'failed',reason:'トゲに当たった'};}
  }
  next.hasKey = state.hasKey || stage.key === landing || stage.key === destination;
  const effect=stage.springs[destination];
  if(effect?.kind==='multiply')next.multiplier*=effect.value;
  else if(effect?.kind==='add')next.spring=effect;
  if (next.turn === stage.turns.length) {
    const goal=stage.dynamic?dynamicGoal(stage.dynamic,next.turn):stage.goal;
    if (next.position !== goal) {next.status='failed';const short=goal<0?next.position>goal:next.position<goal;next.reason=short?'届かなかった':'とびこえてしまった';}
    else if (stage.key !== null && !next.hasKey) {next.status='failed';next.reason='鍵がなかった';}
    else next.status='clear';
  }
  return next;
}
export function undo(state: GameState): GameState {
  const last=state.history.at(-1);
  return last ? {...last.before,history:state.history.slice(0,-1)} : state;
}
// Breadth-first search over complete logical states. No heuristic assumes positive movement.
export function solve(stage: Stage): Choice[] | null {
  let frontier: {state:GameState; path:Choice[]}[]=[{state:initialState(),path:[]}];
  for(let turn=0;turn<stage.turns.length;turn++) {
    const seen=new Set<string>(); const next:typeof frontier=[];
    for(const {state,path} of frontier) for(const [choice] of stage.turns[turn].entries()) {
      const s=jump(stage,state,choice); const p=[...path,choice];
      if(s.status==='clear') return p;
      const key=stateKey(s);
      if(s.status==='playing'&&!seen.has(key)) {seen.add(key);next.push({state:s,path:p});}
    }
    frontier=next;
  }
  return null;
}
export function stageBounds(stage:Stage): [number,number] {
  const points=[0,stage.goal,...stage.hazards,...Object.keys(stage.springs).map(Number),...Object.keys(stage.warps).map(Number),...Object.values(stage.warps),stage.key??0];
  if(stage.dynamic)points.push(...stage.dynamic.goal,...stage.dynamic.collapsing,...stage.dynamic.platforms.flatMap(p=>p.positions),...stage.dynamic.hazards.flatMap(p=>p.positions),...Object.keys(stage.dynamic.switches).map(Number),...Object.keys(stage.dynamic.nextChoices).map(Number),...stage.dynamic.companions.flatMap(c=>[c.start,c.goal]));
  let low=Math.min(...points),high=Math.max(...points);
  let frontier=[initialState()];
  for(let t=0;t<stage.turns.length;t++) {
    const seen=new Set<string>();const next:GameState[]=[];
    for(const state of frontier)for(const [choice] of stage.turns[t].entries()) {
      const s=jump(stage,state,choice),step=s.history.at(-1)!;
      low=Math.min(low,step.landing,step.destination);high=Math.max(high,step.landing,step.destination);
      if(s.dynamic)for(const p of s.dynamic.companions){low=Math.min(low,p);high=Math.max(high,p);}
      const key=stateKey(s);
      if(s.status==='playing'&&!seen.has(key)){seen.add(key);next.push(s);}
    }
    frontier=next;
  }
  return [low-1,high+1];
}

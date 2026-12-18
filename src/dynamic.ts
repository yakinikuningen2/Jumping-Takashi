/** Turn-indexed dynamic state. Rules and rendering are independent. */
export type Timeline = readonly number[];
export interface ConditionalCell { positions:Timeline; active:readonly boolean[]; switchId?:string }
export interface DynamicRules {
  collapsing:readonly number[];
  platforms:readonly ConditionalCell[];
  hazards:readonly ConditionalCell[];
  switches:Readonly<Record<number,string>>;
  goal:Timeline;
  // The index chosen during planning stays fixed; a landing can replace the
  // entire base-choice row for the next jump.
  nextChoices:Readonly<Record<number,readonly number[]>>;
  companions:readonly {start:number;goal:number}[];
}
export interface DynamicState {
  turn:number;position:number;companions:readonly number[];
  collapsed:readonly number[];switches:readonly string[];
  nextChoices:readonly number[]|null;status:'playing'|'clear'|'failed';reason:string;
}
const at=<T>(values:readonly T[],turn:number):T=>values[turn%values.length];
const active=(cell:ConditionalCell,state:DynamicState):boolean=>at(cell.active,state.turn)!==(cell.switchId!==undefined&&state.switches.includes(cell.switchId));
export const dynamicGoal=(rules:DynamicRules,turn:number):number=>at(rules.goal,turn);
export const cellPosition=(cell:ConditionalCell,turn:number):number=>at(cell.positions,turn);
export const cellActive=active;
export const dynamicInitial=(rules:DynamicRules):DynamicState=>({turn:0,position:0,companions:rules.companions.map(c=>c.start),collapsed:[],switches:[],nextChoices:null,status:'playing',reason:''});
/** A transition advances the clock first, then checks landing conditions,
 * toggles switches, records collapse, chooses the next row and tests the goal. */
export function dynamicStep(rules:DynamicRules,state:DynamicState,distance:number,totalTurns:number,warp:(position:number)=>number=position=>position):DynamicState {
  if(state.status!=='playing'||!Number.isSafeInteger(distance))return state;
  const turn=state.turn+1,landing=state.position+distance,position=warp(landing),companionLandings=state.companions.map(p=>p+distance),companions=companionLandings.map(warp);
  const next:DynamicState={...state,turn,position,companions,nextChoices:null};
  const positions=[...new Set([landing,position,...companionLandings,...companions])];
  const failed=(reason:string):DynamicState=>({...next,status:'failed',reason});
  if(positions.some(p=>state.collapsed.includes(p)))return failed('足場が崩れた');
  if(positions.some(p=>rules.platforms.some(cell=>cell.positions.includes(p))&&!rules.platforms.some(cell=>at(cell.positions,turn)===p&&active(cell,next))))return failed('足場がない');
  if(positions.some(p=>rules.hazards.some(cell=>at(cell.positions,turn)===p&&active(cell,next))))return failed('障害物に当たった');
  const switches=new Set(state.switches);
  for(const p of new Set([position,...companions])){const id=rules.switches[p];if(id){if(switches.has(id))switches.delete(id);else switches.add(id);}}
  const collapsed=[...new Set([...state.collapsed,...[position,...companions].filter(p=>rules.collapsing.includes(p))])].sort((a,b)=>a-b);
  const result:DynamicState={...next,switches:[...switches].sort(),collapsed,nextChoices:rules.nextChoices[position]??null};
  if(turn===totalTurns){const won=position===at(rules.goal,turn)&&companions.every((p,i)=>p===rules.companions[i].goal);return {...result,status:won?'clear':'failed',reason:won?'':'ゴールに届かなかった'};}
  return result;
}
export function dynamicUndo(history:readonly DynamicState[]):DynamicState|null {return history.length>1?history[history.length-2]:null;}
/** Exhaustively explore full dynamic states, including switch and collapse
 * history. The returned indexes are for internal verification, not player UI. */
export function solveDynamic(rules:DynamicRules,turns:readonly (readonly number[])[]):number[]|null {
  if(!rules.goal.length||rules.platforms.some(x=>!x.positions.length||!x.active.length)||rules.hazards.some(x=>!x.positions.length||!x.active.length))return null;
  let frontier=[{state:dynamicInitial(rules),path:[] as number[]}];
  for(const row of turns){
    const seen=new Set<string>(),next:typeof frontier=[];
    for(const {state,path} of frontier){
      const choices=state.nextChoices??row;
      for(let choice=0;choice<choices.length;choice++){
        const after=dynamicStep(rules,state,choices[choice],turns.length),candidate=[...path,choice];
        if(after.status==='clear')return candidate;
        const key=JSON.stringify([after.position,after.companions,after.collapsed,after.switches,after.nextChoices]);
        if(after.status==='playing'&&!seen.has(key)){seen.add(key);next.push({state:after,path:candidate});}
      }
    }
    frontier=next;
  }
  return null;
}

import type {Stage} from '../src/game';

// Separate rule model: no runtime imports from the game engine, its solver,
// warp helper, stage authoring routes or renderer. Enumerate complete plans.
export function independentWinningPlans(stage:Stage):number[][] {
  const portals=new Map<number,number>();
  for(const [a,b] of Object.entries(stage.warps)){portals.set(Number(a),b);portals.set(b,Number(a));}
  const blocked=new Set(stage.hazards),winning:number[][]=[];
  type Moving={collapsed:number[];switches:string[];companions:number[];choices:readonly number[]|null};
  const d=stage.dynamic,at=<T>(a:readonly T[],t:number)=>a[t%a.length];
  function search(position:number,turn:number,factor:number,bonus:number,ownsKey:boolean,path:number[],moving:Moving):void {
    if(turn===stage.turns.length){
      if(position===(d?at(d.goal,turn):stage.goal)&&(stage.key===null||ownsKey)&&(!d||moving.companions.every((p,i)=>p===d.companions[i].goal)))winning.push(path);
      return;
    }
    (moving.choices??stage.turns[turn]).forEach((base,choice)=>{
      const raw=position+factor*base+bonus;
      if(blocked.has(raw))return;
      const settled=portals.get(raw)??raw;
      if(blocked.has(settled))return;
      const companions=moving.companions.map(p=>p+factor*base+bonus),destinations=companions.map(p=>portals.get(p)??p),positions=[raw,settled,...companions,...destinations];
      if(positions.some(p=>blocked.has(p)))return;
      let updated:Moving={collapsed:[...moving.collapsed],switches:[...moving.switches],companions:destinations,choices:null};
      if(d){
        const active=(c:typeof d.hazards[number])=>at(c.active,turn+1)!==(c.switchId!==undefined&&moving.switches.includes(c.switchId));
        if(positions.some(p=>moving.collapsed.includes(p)||d.platforms.some(c=>c.positions.includes(p))&&!d.platforms.some(c=>at(c.positions,turn+1)===p&&active(c))||d.hazards.some(c=>at(c.positions,turn+1)===p&&active(c))))return;
        const toggles=new Set(moving.switches);for(const p of new Set([settled,...destinations])){const id=d.switches[p];if(id){if(toggles.has(id))toggles.delete(id);else toggles.add(id);}}
        updated={companions:destinations,switches:[...toggles],collapsed:[...new Set([...moving.collapsed,...[settled,...destinations].filter(p=>d.collapsing.includes(p))])],choices:d.nextChoices[settled]??null};
      }
      const key=ownsKey||stage.key===raw||stage.key===settled;
      const pad=stage.springs[settled];
      const nextFactor=pad?.kind==='multiply'?factor*pad.value:factor;
      const nextBonus=pad?.kind==='add'?pad.value:0;
      search(settled,turn+1,nextFactor,nextBonus,key,[...path,choice],updated);
    });
  }
  search(0,0,1,0,false,[],{collapsed:[],switches:[],companions:d?.companions.map(c=>c.start)??[],choices:null});
  return winning;
}

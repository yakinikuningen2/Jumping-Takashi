import type {Stage} from '../src/game';

// Separate rule model: no runtime imports from the game engine, its solver,
// warp helper, stage authoring routes or renderer. Enumerate complete plans.
export function independentWinningPlans(stage:Stage):number[][] {
  const portals=new Map<number,number>();
  for(const [a,b] of Object.entries(stage.warps)){portals.set(Number(a),b);portals.set(b,Number(a));}
  const blocked=new Set(stage.hazards),winning:number[][]=[];
  function search(position:number,turn:number,factor:number,bonus:number,ownsKey:boolean,path:number[]):void {
    if(turn===stage.turns.length){
      if(position===stage.goal&&(stage.key===null||ownsKey))winning.push(path);
      return;
    }
    stage.turns[turn].forEach((base,choice)=>{
      const raw=position+factor*base+bonus;
      if(blocked.has(raw))return;
      const settled=portals.get(raw)??raw;
      if(blocked.has(settled))return;
      const key=ownsKey||stage.key===raw||stage.key===settled;
      const pad=stage.springs[settled];
      const nextFactor=pad?.kind==='multiply'?factor*pad.value:factor;
      const nextBonus=pad?.kind==='add'?pad.value:0;
      search(settled,turn+1,nextFactor,nextBonus,key,[...path,choice]);
    });
  }
  search(0,0,1,0,false,[]);
  return winning;
}

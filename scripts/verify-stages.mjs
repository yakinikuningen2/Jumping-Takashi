import {createServer} from 'vite';
import {writeFile} from 'node:fs/promises';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
try{
  const {STAGES}=await server.ssrLoadModule('/src/stages.ts');
  const {STAGE_ORDER,stageLabel}=await server.ssrLoadModule('/src/config.ts');
  const {initialState,jump,solve}=await server.ssrLoadModule('/src/game.ts');
  const {independentWinningPlans}=await server.ssrLoadModule('/tests/independent-solver.ts');
  const results=[];
  for(const id of STAGE_ORDER){const stage=STAGES[id-1];
    const plans=independentWinningPlans(stage),selected=solve(stage);
    if(!plans.length||!selected||!plans.some(plan=>plan.length===selected.length&&plan.every((choice,index)=>choice===selected[index])))throw Error(`Stage ${stage.id}: no consistent complete solution`);
    for(const plan of plans){
      const end=plan.reduce((state,choice)=>jump(stage,state,choice),initialState());
      if(end.status!=='clear'||end.position!==(stage.dynamic?stage.dynamic.goal[end.turn%stage.dynamic.goal.length]:stage.goal)||end.turn!==stage.turns.length||(stage.key!==null&&!end.hasKey))throw Error(`Stage ${stage.id}: independent plan failed in the engine`);
    }
    results.push({id:stage.id,label:stageLabel(stage.id),turns:stage.turns.length,choices:stage.turns[0].length,winningPlans:plans.length,clearable:true});
  }
  const report={verifiedAt:new Date().toISOString(),stages:results.length,passed:results.length,failed:0,method:'Independent exhaustive rules model plus actual-engine replay; solution sequences omitted.',results};
  await writeFile(new URL('../STAGE-VERIFICATION.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  console.log(`Verified ${report.passed}/${report.stages} stages; 0 unsolvable. Report: STAGE-VERIFICATION.json`);
}finally{await server.close();}

import {describe,expect,it} from 'vitest';
import {initialState,jump,solve} from '../src/game';
import {STAGES} from '../src/stages';
import {independentWinningPlans} from './independent-solver';

describe('independent audit of every authored stage',()=>{
  it.each(STAGES.map(stage=>[stage.id,stage] as const))('stage %i clears in both independent rules and the actual engine',(_id,stage)=>{
    const independent=independentWinningPlans(stage);
    expect(independent.length,'an independently verified complete plan must exist').toBeGreaterThan(0);
    const solverPlan=solve(stage);
    expect(solverPlan).not.toBeNull();expect(independent).toContainEqual(solverPlan);
    for(const plan of independent){
      const end=plan.reduce((state,choice)=>jump(stage,state,choice),initialState());
      expect(end.status).toBe('clear');expect(end.position).toBe(stage.dynamic?stage.dynamic.goal[end.turn%stage.dynamic.goal.length]:stage.goal);
      expect(end.turn).toBe(stage.turns.length);expect(end.history).toHaveLength(stage.turns.length);
      if(stage.key!==null)expect(end.hasKey).toBe(true);
    }
    let actual=[initialState()];
    for(const choices of stage.turns)actual=actual.flatMap(state=>choices.map((_,choice)=>jump(stage,state,choice))).filter(state=>state.status!=='failed');
    expect(actual.filter(state=>state.status==='clear')).toHaveLength(independent.length);
  });
  it('detects an unsolvable stage rather than reporting every input as clearable',()=>{
    const impossible={...STAGES[0],goal:999};
    expect(independentWinningPlans(impossible)).toEqual([]);expect(solve(impossible)).toBeNull();
  });
});

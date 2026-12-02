import { describe, expect, it } from 'vitest';
import { projectLayout, stageLayout } from '../src/layout';
import type { Stage } from '../src/game';

const make=(overrides:Partial<Stage>={}):Stage=>({id:1,name:'layout',chapter:'',description:'',turns:[[1,2]],goal:20,hazards:[],springs:{},warps:{},key:null,...overrides});
const descriptions=(stage:Stage)=>stageLayout(stage).map(entry=>({position:entry.position,items:entry.items.map(item=>item.description)}));

describe('authored stage layout',()=>{
  it('sorts signed coordinates numerically and includes every overlapping object and warp endpoint',()=>{
    const stage=make({hazards:[2,-6],springs:{2:{kind:'multiply',value:2},10:{kind:'add',value:5}},warps:{2:-6},key:2});
    expect(descriptions(stage)).toEqual([
      {position:-6,items:['トゲ','ワープ出口 ← 2マス目']},
      {position:0,items:['スタート']},
      {position:2,items:['トゲ','ばね ×2','ワープ入口 → -6マス目','鍵']},
      {position:10,items:['ばね +5']},
      {position:20,items:['ゴール（鍵が必要）']},
    ]);
  });
  it('retains a goal and key at coordinate zero without duplicate rows',()=>{
    expect(descriptions(make({goal:0,key:0}))).toEqual([{position:0,items:['スタート','ゴール（鍵が必要）','鍵']}]);
  });
  it('leaves stage data intact and describes decoy springs with their true effects',()=>{
    const stage=make({springs:{3:{kind:'add',value:5}},decoySprings:[3]});
    const before=structuredClone(stage);
    expect(descriptions(stage).find(entry=>entry.position===3)?.items).toEqual(['ばね +5']);
    expect(stage).toEqual(before);
  });
  it('places hazards at one tenth and one half of the actual start-to-goal distance',()=>{
    const map=projectLayout(make({goal:20,hazards:[2,10]}),320);
    const at=(position:number)=>map.points.find(point=>point.position===position)!.x;
    expect((at(2)-at(0))/(at(20)-at(0))).toBeCloseTo(.1);
    expect((at(10)-at(0))/(at(20)-at(0))).toBeCloseTo(.5);
    expect(at(2)-at(0)).not.toBeCloseTo(at(10)-at(2));
  });
  it('retains negative and beyond-goal coordinates with one equally spaced tick for every integer',()=>{
    const map=projectLayout(make({goal:4,hazards:[-6,12],warps:{'-6':12}}),320);
    expect(map.ticks.map(tick=>tick.position)).toEqual(Array.from({length:19},(_,i)=>i-6));
    const step=map.ticks[1].x-map.ticks[0].x;
    for(let i=1;i<map.ticks.length;i++)expect(map.ticks[i].x-map.ticks[i-1].x).toBeCloseTo(step);
    expect(map.points[0].x).toBeLessThan(map.startX);
    expect(map.points.at(-1)!.x).toBeGreaterThan(map.goalX);
  });
  it.each([260,600])('separates dense labels without shifting object anchors at width %i',width=>{
    const map=projectLayout(make({goal:40,hazards:[1,2,3,4,5,6],key:2,springs:{3:{kind:'add',value:5}}}),width);
    expect(new Set(map.points.map(point=>point.lane)).size).toBeGreaterThan(1);
    for(const point of map.points){
      expect(point.x).toBeCloseTo(map.startX+(map.goalX-map.startX)*point.position/40);
      expect(point.labelLeft).toBeGreaterThanOrEqual(0);expect(point.labelLeft+point.labelWidth).toBeLessThanOrEqual(width);
      expect(point.labelTop).toBeGreaterThanOrEqual(0);
      expect(point.labelTop+18).toBeLessThan(map.axisY);
      const peers=map.points.filter(other=>other.lane===point.lane&&other.position>point.position);
      if(peers.length)expect(point.labelLeft+point.labelWidth+5).toBeLessThanOrEqual(peers[0].labelLeft);
    }
  });
  it('centres a zero-length stage without dividing by zero',()=>{
    const map=projectLayout(make({goal:0,key:0}),320);
    expect(map.startX).toBe(160);expect(map.goalX).toBe(160);
    expect(map.ticks).toEqual([{position:0,x:160}]);expect(map.points).toHaveLength(1);
  });
});

import {describe,it,expect} from 'vitest';
import {STAGE_COUNT,REGULAR_STAGE_COUNT,STAGE_ORDER,stageLabel,stageAccessibleName,adjacentStageId,isExtraStage} from '../src/config';
describe('regular courses followed by the original EX courses',()=>{
 it('orders 95 regular courses then 10 EX courses while preserving legacy IDs',()=>{
  expect(STAGE_COUNT).toBe(105);expect(REGULAR_STAGE_COUNT).toBe(95);expect(STAGE_ORDER).toHaveLength(105);expect(new Set(STAGE_ORDER).size).toBe(105);
  expect(STAGE_ORDER.slice(0,50)).toEqual(Array.from({length:50},(_,i)=>i+1));expect(STAGE_ORDER.slice(50,95)).toEqual(Array.from({length:45},(_,i)=>61+i));expect(STAGE_ORDER.slice(95)).toEqual(Array.from({length:10},(_,i)=>51+i));
 });
 it.each([[1,'01','ステージ 1'],[50,'50','ステージ 50'],[61,'51','ステージ 51'],[105,'95','ステージ 95'],[51,'EX 1','EXステージ 1'],[60,'EX 10','EXステージ 10']])('labels internal ID %i without relabeling existing EX records',(id,label,accessible)=>{expect(stageLabel(id as number)).toBe(label);expect(stageAccessibleName(id as number)).toBe(accessible);});
 it('navigates through both boundaries and disables only actual catalog endpoints',()=>{expect(adjacentStageId(50,1)).toBe(61);expect(adjacentStageId(61,-1)).toBe(50);expect(adjacentStageId(105,1)).toBe(51);expect(adjacentStageId(51,-1)).toBe(105);expect(adjacentStageId(1,-1)).toBe(0);expect(adjacentStageId(60,1)).toBe(0);expect(isExtraStage(105)).toBe(false);});
});

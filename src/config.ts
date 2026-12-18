// Internal IDs 51–60 remain attached to the original EX saves.
export const LEGACY_REGULAR_STAGE_COUNT=50;
export const EX_STAGE_COUNT=10;
export const REGULAR_STAGE_COUNT=95;
export const STAGE_COUNT=REGULAR_STAGE_COUNT+EX_STAGE_COUNT;
export const STAGE_ORDER:readonly number[]=Object.freeze([
  ...Array.from({length:LEGACY_REGULAR_STAGE_COUNT},(_,i)=>i+1),
  ...Array.from({length:REGULAR_STAGE_COUNT-LEGACY_REGULAR_STAGE_COUNT},(_,i)=>61+i),
  ...Array.from({length:EX_STAGE_COUNT},(_,i)=>51+i),
]);
export const isExtraStage=(id:number):boolean=>id>50&&id<=60;
export const stageNumber=(id:number):number=>id>60?id-EX_STAGE_COUNT:isExtraStage(id)?id-50:id;
export const stageLabel=(id:number):string=>isExtraStage(id)?`EX ${stageNumber(id)}`:String(stageNumber(id)).padStart(2,'0');
export const stageAccessibleName=(id:number):string=>`${isExtraStage(id)?'EXステージ':'ステージ'} ${stageNumber(id)}`;
export function adjacentStageId(id:number,direction:-1|1):number {const index=STAGE_ORDER.indexOf(id);return index<0?0:STAGE_ORDER[index+direction]??0;}

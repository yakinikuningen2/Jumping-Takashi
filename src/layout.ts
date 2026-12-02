import { springLabel, type Stage } from './game';

export type MarkerKind='start'|'goal'|'hazard'|'spring'|'warp-in'|'warp-out'|'key';
export interface LayoutMarker { kind:MarkerKind; label:string; description:string; requiresKey?:boolean }
export interface LayoutEntry { position:number; items:readonly LayoutMarker[] }
export interface ProjectedPoint extends LayoutEntry { x:number; labelLeft:number; labelWidth:number; lane:number; labelTop:number }
export interface LayoutProjection {
  width:number; height:number; axisY:number; min:number; max:number;
  points:readonly ProjectedPoint[]; ticks:readonly {position:number;x:number}[];
  startX:number; goalX:number;
}

// Describe only authored objects. Plans and reachable/likely landings never
// enter this view, so inspecting the layout cannot reveal a chosen route.
export function stageLayout(stage:Stage):readonly LayoutEntry[] {
  const entries=new Map<number,Map<string,LayoutMarker>>();
  const add=(position:number,kind:MarkerKind,label:string,description=label,requiresKey=false):void=>{
    const items=entries.get(position)??new Map<string,LayoutMarker>();
    items.set(description,{kind,label,description,...(requiresKey?{requiresKey:true}:{})});entries.set(position,items);
  };
  add(0,'start','スタート');add(stage.goal,'goal','ゴール',stage.key!==null?'ゴール（鍵が必要）':'ゴール',stage.key!==null);
  for(const position of stage.hazards)add(position,'hazard','▲トゲ','トゲ');
  for(const [position,effect] of Object.entries(stage.springs))add(Number(position),'spring',springLabel(effect),`ばね ${springLabel(effect)}`);
  for(const [from,to] of Object.entries(stage.warps)){
    add(Number(from),'warp-in',`入→${to}`,`ワープ入口 → ${to}マス目`);
    add(to,'warp-out',`出←${from}`,`ワープ出口 ← ${from}マス目`);
  }
  if(stage.key!==null)add(stage.key,'key','鍵');
  return [...entries].sort(([a],[b])=>a-b).map(([position,items])=>({position,items:[...items.values()]}));
}

// The axis is an affine projection of integer game coordinates. Only the
// annotation boxes use separate lanes; object anchors are never displaced.
export function projectLayout(stage:Stage,availableWidth:number):LayoutProjection {
  const entries=stageLayout(stage),width=Math.max(120,Number.isFinite(availableWidth)?availableWidth:120);
  const min=entries[0].position,max=entries[entries.length-1].position;
  const x=(position:number)=>max===min?width/2:24+(position-min)/(max-min)*(width-48);
  const laneEnds:number[]=[];
  const points=entries.map(entry=>{
    // Conservative bounds for the 11px labels, including badges and gaps.
    const textWidth=(text:string)=>[...text].reduce((sum,char)=>sum+(char.charCodeAt(0)>127?12:7.5),0);
    const labelWidth=Math.min(width,Math.ceil(textWidth(String(entry.position))+12+entry.items.reduce((sum,item)=>sum+textWidth(item.label)+8+(item.requiresKey?18:0),0)));
    const anchor=x(entry.position),labelLeft=Math.max(0,Math.min(width-labelWidth,anchor-labelWidth/2));
    let lane=laneEnds.findIndex(end=>end+5<=labelLeft);
    if(lane<0)lane=laneEnds.length;
    laneEnds[lane]=labelLeft+labelWidth;
    return {...entry,x:anchor,labelLeft,labelWidth,lane,labelTop:0};
  });
  const axisY=laneEnds.length*20+8;
  for(const point of points)point.labelTop=axisY-26-point.lane*20;
  return {width,height:axisY+19,axisY,min,max,points,
    ticks:Array.from({length:max-min+1},(_,i)=>({position:min+i,x:x(min+i)})),
    startX:x(0),goalX:x(stage.goal)};
}

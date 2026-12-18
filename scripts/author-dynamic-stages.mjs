// Offline authoring search. Five authored briefs introduce each of nine mechanics.
// structures; numbers are selected only after full-plan and ablation checks.
import {createServer} from 'vite';
import {writeFile} from 'node:fs/promises';
const briefs=[
 ['一度きりの帰路','collapse',''],['片道の折り返し','collapse','backward'],['はずむ片道','collapse','spring'],['橋を渡るワープ','collapse','warp'],['鍵のある帰路','collapse','key'],
 ['開く時間','appear',''],['閉じる帰り道','disappear,collapse',''],['時刻を跳び越すばね','appear','spring'],['閉門前の転送','disappear,collapse','warp'],['開門と鍵','appear,collapse','key'],
 ['足場との待ち合わせ','platform',''],['移る足場と扉','platform,appear',''],['動く足場を一度だけ','platform,collapse',''],['橋まで倍に','platform','multiply'],['乗り換える時刻','platform,disappear','warp'],
 ['横切る危険','obstacle',''],['開く先の危険','obstacle,appear',''],['橋と壁のすれ違い','obstacle,platform',''],['危険の裏側','obstacle,collapse',''],['はずむ橋と動く壁','obstacle,platform','spring'],
 ['トゲの休み時間','spike',''],['崩れる周期','spike,collapse',''],['足場とトゲの位相','spike,platform',''],['動く壁と明滅','spike,obstacle',''],['鍵を持って開門','spike,appear','key'],
 ['先に押すスイッチ','switch',''],['切り替える明滅','switch,spike',''],['動く橋の開門','switch,appear,platform',''],['はずむ片道の切り替え','switch,collapse','spring'],['壁の向こうで転送','switch,obstacle','warp'],
 ['旗を追い越して','goal',''],['旗の到着時刻','goal,appear',''],['旗と橋の追跡','goal,platform',''],['切り替えて旗へ','goal,switch,obstacle',''],['片道の旗と鍵','goal,collapse','spring,key'],
 ['着地で変わる計算','choices',''],['帰路の数字','choices,collapse',''],['動く橋の選択','choices,platform',''],['切り替わる数字と明滅','choices,switch,spike',''],['数字の先の旗','choices,goal,obstacle','warp'],
 ['ふたりの着地点','companion',''],['ふたりの開門','companion,appear',''],['ふたりの乗り換え','companion,platform',''],['ふたりの切り替え橋','companion,switch,collapse',''],['ふたりの最終計算','companion,goal,obstacle,choices',''],
];
const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},appType:'custom'});
try{
 const {jump,initialState,stageBounds}=await server.ssrLoadModule('/src/game.ts');
 const {projectLayout}=await server.ssrLoadModule('/src/layout.ts');
 let seed=918273;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const pick=a=>a[rand(a.length)],clone=x=>JSON.parse(JSON.stringify(x));
 function winners(s){let list=[initialState()];for(const row of s.turns)list=list.flatMap(st=>row.map((_,i)=>jump(s,st,i))).filter(st=>st.status!=='failed');return list.filter(st=>st.status==='clear');}
 const signature=ws=>ws.map(w=>w.history.map(h=>h.choice).join('')).sort().join('|');
 const remove=(s,k)=>{const x=clone(s),d=x.dynamic;if(k==='collapse')d.collapsing=[];if(['appear','disappear'].includes(k))d.platforms=d.platforms.filter(h=>h.positions.length>1);if(k==='platform')d.platforms=d.platforms.filter(h=>h.positions.length===1);if(k==='obstacle')d.hazards=d.hazards.filter(h=>h.switchId||h.positions.length===1);if(k==='spike')d.hazards=d.hazards.filter(h=>h.switchId||h.positions.length>1);if(k==='switch')d.switches={};if(k==='goal')d.goal=[d.goal[0]];if(k==='choices')d.nextChoices={};if(k==='companion')d.companions=[];if(['spring','multiply'].includes(k))x.springs={};if(k==='warp')x.warps={};if(k==='key')x.key=null;return x;};
 const output=[],notes=[],patterns=new Set();
 for(let index=0;index<briefs.length;index++){
  const [name,features,legacy]=briefs[index],modes=features.split(','),flags=legacy.split(',').filter(Boolean),slot=index%5,group=Math.floor(index/5),limit=slot===0?4:slot>=3?2:3;let accepted=false;
  for(let trial=0;trial<60000&&!accepted;trial++){
   const n=group===0?[4,5,6,7,8][slot]:[5,6,7,8,8][slot];
   const turns=Array.from({length:n},(_,t)=>{const a=1+rand(5),b=1+rand(6);return a===b?[a,-b]:rand(3)===0?[-a,b]:[a,b];});
   const route=turns.map(()=>rand(2));if(new Set(route).size<2)continue;
   const s={id:61+index,name,chapter:'',description:'',turns,goal:999,hazards:[],springs:{},warps:{},key:null};
   let reference=initialState();for(const c of route)reference=jump(s,reference,c);
   // Warp changes only one traveler's displacement, making synchronization a real constraint.
   if(modes.includes('companion')||flags.includes('warp')){const p=reference.history[1].landing,delta=pick([-5,-3,4,6]);s.warps[p]=p+delta;}
   if(flags.includes('spring')||flags.includes('multiply')){const p=reference.history[rand(3)].destination;s.springs[p]=flags.includes('multiply')?{kind:'multiply',value:pick([2,3,4])}:{kind:'add',value:pick([2,3,5,7])};}
   reference=initialState();for(const c of route)reference=jump(s,reference,c);
   if(!reference.history.length)continue;s.goal=reference.position;if(!s.goal)continue;
   const d=s.dynamic={collapsing:[],platforms:[],hazards:[],switches:{},goal:[s.goal],nextChoices:{},companions:[]};
   if(modes.includes('choices')){const p=reference.history[rand(Math.max(1,n-2))].destination;d.nextChoices[p]=[pick([-4,-2,3,5]),pick([1,2,6,7])];if(d.nextChoices[p][0]===d.nextChoices[p][1])continue;
    // Temporarily allow any final coordinate while constructing the authoring route.
    let pos=0,factor=1,bonus=0,next=null;for(let t=0;t<n;t++){const dist=(next??turns[t])[route[t]]*factor+bonus;let raw=pos+dist;pos=s.warps[raw]??Number(Object.keys(s.warps).find(k=>s.warps[k]===raw)??raw);const pad=s.springs[pos];bonus=pad?.kind==='add'?pad.value:0;if(pad?.kind==='multiply')factor*=pad.value;next=d.nextChoices[pos]??null;}s.goal=pos;d.goal=[pos];if(!pos)continue;
   }
   if(modes.includes('goal')){const initial=s.goal+pick([-5,-3,3,5]); // use a non-divisor period so the final flag differs from the initial flag
    const len=n===8?7:n-1;d.goal=Array.from({length:len},(_,t)=>t===n%len?s.goal:initial+(t%3-1)*2);s.goal=d.goal[0];
   }
   if(modes.includes('companion')){const start=pick([-12,-9,10,13]);let p=start,main=0,next=null,factor=1,bonus=0;for(let t=0;t<n;t++){const dist=(next??turns[t])[route[t]]*factor+bonus;const warp=x=>s.warps[x]??Number(Object.keys(s.warps).find(k=>s.warps[k]===x)??x);p=warp(p+dist);main=warp(main+dist);const pad=s.springs[main];bonus=pad?.kind==='add'?pad.value:0;next=d.nextChoices[main]??null;}d.companions=[{start,goal:p}];}
   let ws=winners(s);if(ws.length<2)continue;
   let bad=false;
   for(const mode of modes.filter(m=>!['choices','goal','companion'].includes(m))){
    const safe=pick(ws),other=pick(ws);if(safe===other){bad=true;break;}const t=rand(n-1)+1,p=other.history[t-1].destination,points=safe.history.map(h=>h.destination);
    if(mode==='collapse'){
     const repeated=other.history.map(h=>h.destination).filter((p,i,a)=>a.indexOf(p)!==i&&points.filter(v=>v===p).length<=1);if(!repeated.length){bad=true;break;}d.collapsing=[pick(repeated)];
    }else if(['appear','disappear'].includes(mode)){
     if(points[t-1]===p){bad=true;break;}const active=Array.from({length:n},()=>mode==='disappear');active[t%n]=false;for(let k=0;k<n;k++)if(points[k]===p)active[(k+1)%n]=true;d.platforms.push({positions:[p],active});
    }else if(mode==='platform'){
     const when=rand(n-1)+1,q=points[when-1],len=pick([2,3,4]);const positions=Array.from({length:len},()=>q+pick([-3,-1,1,3]));positions[when%len]=q;d.platforms.push({positions,active:[true]});
    }else if(mode==='switch'){
     const a=rand(n-2),b=a+1+rand(n-a-1),switchAt=points[a],danger=points[b];if(switchAt===danger){bad=true;break;}d.switches[switchAt]='A';d.hazards.push({positions:[danger],active:[true],switchId:'A'});
    }else{
     if(points[t-1]===p){bad=true;break;}
     if(mode==='spike'){const active=Array.from({length:n},()=>false);active[t%n]=true;d.hazards.push({positions:[p],active});}
     else{const positions=Array.from({length:n},(_,k)=>points[(k+n-1)%n]+pick([-3,-1,1,3]));positions[t%n]=p;d.hazards.push({positions,active:[true]});}
    }
    ws=winners(s);if(!ws.length){bad=true;break;}
   }
   if(!bad&&flags.includes('key')){const reference=pick(ws);const points=reference.history.map(h=>h.destination);const key=points.find(p=>ws.some(w=>w.history.every(h=>h.destination!==p&&h.landing!==p)));if(key===undefined)continue;s.key=key;ws=winners(s);}
   if(d.platforms.some(c=>c.positions.length===1&&new Set(c.active).size<2)||[...d.platforms,...d.hazards].some(c=>c.positions.length>1&&new Set(c.positions).size<2))continue;
   if(bad||!ws.length||ws.length>limit||ws.some(w=>new Set(w.history.map(h=>h.choice)).size<2))continue;
   if(flags.includes('backward')&&ws.some(w=>w.history.every(h=>h.distance>=0)))continue;
   const sig=signature(ws);if([...modes,...flags.filter(f=>f!=='backward')].some(m=>signature(winners(remove(s,m)))===sig))continue;
   const winner=ws[0],profile=JSON.stringify([features,winner.history.map(h=>Math.sign(h.distance)),winner.history.map(h=>Object.hasOwn(d.switches,h.destination)?'S':d.collapsing.includes(h.destination)?'C':Object.hasOwn(d.nextChoices,h.destination)?'N':Object.hasOwn(s.warps,h.landing)||Object.values(s.warps).includes(h.landing)?'W':'-'),d.platforms.map(p=>p.active.join('')),d.hazards.map(p=>p.active.join(''))]);
   if(patterns.has(profile)||projectLayout(s,260).height>127)continue;const [lo,hi]=stageBounds(s);if(hi-lo+1>180)continue;
   patterns.add(profile);output.push(s);notes.push({id:s.id,name,group:group+1,slot:slot+1,mechanics:modes,legacy:flags,turns:n,winningPlans:ws.length,winningPlanLimit:limit,intent:features,authoringTrials:trial+1});accepted=true;console.log(s.id,name,ws.length,'plans');
  }
  if(!accepted)throw Error('No suitable puzzle for '+name);
 }
 await writeFile('src/dynamic-stages.json',JSON.stringify(output,null,2)+'\n');await writeFile('DYNAMIC-STAGE-AUDIT.json',JSON.stringify({count:45,method:'Nine mechanics in five-stage progressions; full-plan enumeration, individual mechanic ablation, bounded win count and structural diversity',stages:notes},null,2)+'\n');
}finally{await server.close();}

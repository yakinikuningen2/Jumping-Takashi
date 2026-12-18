import * as THREE from 'three';
import type { GameState, SpringEffect, Stage, Step } from './game';
import { springLabel, stageBounds } from './game';
import type { Settings } from './save';
import { createHuman } from './human';
import { createGoalLock, setGoalLockState } from './goal-lock';
import {cellActive,cellPosition,dynamicGoal,dynamicInitial,type ConditionalCell} from './dynamic';

const UNIT=1.15;
const C={ink:0x174d47,teal:0x39a692,mint:0xa3d7bc,green:0xc6ed8a,coral:0xec8e76,yellow:0xf3ce62,purple:0xa492d4};
export class GameScene {
  private renderer:THREE.WebGLRenderer;
  private scene=new THREE.Scene();
  private atmosphere=new THREE.Fog(0xe7f4ef,45,110);
  private camera=new THREE.PerspectiveCamera(34,1,0.1,250);
  private stageGroup=new THREE.Group();
  private character=new THREE.Group();
  private spinPivot=new THREE.Group();
  private clouds=new THREE.Group();
  private stage:Stage|null=null;
  private focus=0; private targetFocus=0; private zoom=1;private yaw=0;
  private animation:{start:number;duration:number;step:Step;tweens:{object:THREE.Group;fromX:number;toX:number;fromScale:number;toScale:number}[];resolve:()=>void}|null=null;
  private landingTime=0;private settings:Settings;
  private resizeObserver:ResizeObserver;
  private frame=0;private lastTime=0;private dead=false;
  private editorPick:((position:number)=>void)|null=null;
  private editorRange:readonly [number,number]=[0,16];
  private dynamicVisuals:{group:THREE.Group;cell:ConditionalCell}[]=[];
  private dynamicCompanions:THREE.Group[]=[];
  private dynamicGoalGroup:THREE.Group|null=null;
  constructor(private host:HTMLElement,settings:Settings) {
    this.settings=settings;
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
    this.renderer.setClearColor(0xe7f4ef,0);
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('aria-label','人間のキャラクターとコースの3D表示。操作は下のジャンプボタンから行えます。');
    host.appendChild(this.renderer.domElement);
    this.scene.fog=this.atmosphere;
    this.scene.add(new THREE.HemisphereLight(0xffffff,0x85bca7,2.5));
    const light=new THREE.DirectionalLight(0xfff8e7,3.4);light.position.set(-4,12,8);light.castShadow=true;
    light.shadow.mapSize.set(1024,1024);light.shadow.camera.left=-25;light.shadow.camera.right=25;light.shadow.camera.top=15;light.shadow.camera.bottom=-15;light.shadow.bias=-0.001;this.scene.add(light);
    this.scene.add(this.stageGroup,this.character,this.clouds);this.makeCharacter();this.makeClouds();
    this.configure(settings);
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(host);this.resize();
    let drag:{x:number;y:number;id:number}|null=null;
    host.addEventListener('pointerdown',e=>{if(e.target!==this.renderer.domElement)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};host.setPointerCapture(e.pointerId);});
    host.addEventListener('pointermove',e=>{if(!drag)return;if(this.editorPick){const span=(this.editorRange[1]-this.editorRange[0])*UNIT;this.targetFocus=THREE.MathUtils.clamp(this.targetFocus-(e.clientX-drag.x)*span*this.zoom/Math.max(1,host.clientWidth),this.editorRange[0]*UNIT,this.editorRange[1]*UNIT);}else this.yaw=THREE.MathUtils.clamp(this.yaw+(e.clientX-drag.x)*0.004,-.65,.65);this.zoom=THREE.MathUtils.clamp(this.zoom+(e.clientY-drag.y)*.003,this.editorPick?.06:.65,this.editorPick?2.5:1.7);drag.x=e.clientX;drag.y=e.clientY;});
    const end=()=>{drag=null;};host.addEventListener('pointerup',end);host.addEventListener('pointercancel',end);
    let tap:{x:number;y:number}|null=null;
    host.addEventListener('pointerdown',event=>{if(this.editorPick&&event.target===this.renderer.domElement)tap={x:event.clientX,y:event.clientY};});
    host.addEventListener('pointerup',event=>{
      const start=tap;tap=null;if(!start||!this.editorPick||Math.hypot(event.clientX-start.x,event.clientY-start.y)>8)return;
      const rect=this.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),this.camera);
      const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
      if(hit){const position=Math.round(hit.x/UNIT);if(position>=this.editorRange[0]&&position<=this.editorRange[1])this.editorPick(position);}
    });
    host.addEventListener('wheel',e=>{e.preventDefault();this.zoom=THREE.MathUtils.clamp(this.zoom+e.deltaY*.001,this.editorPick?.06:.65,this.editorPick?2.5:1.7);},{passive:false});
    this.frame=requestAnimationFrame(this.tick);
  }
  configure(settings:Settings):void {this.settings=settings;this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,settings.quality==='low'?1:1.6));this.renderer.shadowMap.enabled=settings.quality!=='low';this.resize();}
  private resize():void {const {width,height}=this.host.getBoundingClientRect();this.renderer.setSize(width,height);this.camera.aspect=width/Math.max(1,height);this.camera.updateProjectionMatrix();}
  private material(color:number):THREE.MeshStandardMaterial {return new THREE.MeshStandardMaterial({color,roughness:.82});}
  private mesh(g:THREE.BufferGeometry,m:THREE.Material,x:number,y:number,z:number,parent:THREE.Group=this.stageGroup):THREE.Mesh {const mesh=new THREE.Mesh(g,m);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
  private makeCharacter():void {
    const human=createHuman();
    // Rotate around the person's centre, keeping the exact path at the feet.
    human.position.y=-.83;this.spinPivot.position.y=.83;
    this.spinPivot.add(human);this.character.add(this.spinPivot);
  }
  private makeSpring(position:number,effect:SpringEffect):void {
    const group=new THREE.Group();group.name=`spring:${position}`;group.position.x=position*UNIT;this.stageGroup.add(group);
    const metal=this.material(0x647d76),accent=this.material(effect.kind==='add'?0x52b49d:0xe6b34e);
    const points:THREE.Vector3[]=[];
    for(let i=0;i<=96;i++){const t=i/96,angle=t*Math.PI*8;points.push(new THREE.Vector3(Math.cos(angle)*.18,-.36+t*.36,Math.sin(angle)*.18));}
    this.mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),96,.025,6,false),metal,0,0,0,group);
    for(const y of [-.39,.035]){const ring=this.mesh(new THREE.TorusGeometry(.22,.035,8,24),accent,0,y,0,group);ring.rotation.x=-Math.PI/2;}
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;const ctx=canvas.getContext('2d')!;
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 44px sans-serif';ctx.lineWidth=9;ctx.strokeStyle='#f8fff1';ctx.strokeText(springLabel(effect),64,34);ctx.fillStyle=effect.kind==='add'?'#287d69':'#a16f16';ctx.fillText(springLabel(effect),64,34);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const label=this.mesh(new THREE.PlaneGeometry(.68,.34),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide}),.28,.6,-.08,group);label.castShadow=false;label.receiveShadow=false;label.name='spring-effect-label';
  }
  private poseHuman(progress:number|null):void {
    const lift=progress===null?0:Math.sin(progress*Math.PI);
    const human=this.character.getObjectByName('human');
    if(!human)return;
    human.getObjectByName('left-arm')!.rotation.z=-.12-lift*1.5;
    human.getObjectByName('right-arm')!.rotation.z=.12+lift*1.5;
    human.getObjectByName('left-leg')!.rotation.x=-lift*.32;
    human.getObjectByName('right-leg')!.rotation.x=lift*.28;
  }
  private makeClouds():void {
    const geom=new THREE.SphereGeometry(1,12,8),mat=this.material(0xfafffa);
    const positions=[[-6,-2,-6],[6,-2.8,-6],[15,-2,-8],[0,-3,6],[24,-3,5],[-12,-2,4]];
    for(const [x,y,z] of positions) {const group=new THREE.Group();group.position.set(x,y,z);for(let i=0;i<4;i++){const p=this.mesh(geom,mat,(i-1.5)*.75,Math.sin(i*2)*.18,0,group);p.scale.set(1.15,.43,.7);p.castShadow=false;}this.clouds.add(group);}
  }
  private release(group:THREE.Group):void {
    const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
    group.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh||o instanceof THREE.Line){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);if('map'in m&&m.map instanceof THREE.Texture)textures.add(m.map);}}});
    geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());group.clear();
  }
  setEditorPick(callback:((position:number)=>void)|null,range?:readonly [number,number]):void {this.editorPick=callback;if(range)this.editorRange=range;this.scene.fog=callback?null:this.atmosphere;this.camera.far=callback?3000:250;this.camera.updateProjectionMatrix();}
  setStage(stage:Stage,state:GameState,extent?:readonly [number,number]):void {
    this.release(this.stageGroup);this.stage=stage;this.yaw=0;this.zoom=1;this.focus=stage.goal*UNIT*.45;this.targetFocus=this.focus;
    this.dynamicVisuals=[];this.dynamicCompanions=[];this.dynamicGoalGroup=null;
    const goalParts:THREE.Object3D[]=[];
    const [min,max]=extent??stageBounds(stage);
    // Solid ground exists at the two endpoints only. Intermediate positions
    // are air stops, with non-solid number and gimmick markers.
    for(const p of new Set([0,stage.goal])) {
      const block=this.mesh(new THREE.BoxGeometry(1,.67,1),this.material(p===0?C.teal:C.green),p*UNIT,-.4,0);block.name='endpoint-ground';
      const top=this.mesh(new THREE.BoxGeometry(.97,.08,.97),this.material(p===0?0xb6e0cc:0xe3f5b9),p*UNIT,-.025,0);top.name='endpoint-top';if(p===stage.goal){goalParts.push(block,top);}
    }
    const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=1024;const ctx=atlas.getContext('2d')!;
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 29px monospace';ctx.fillStyle='#426b5c';
    for(let i=0;i<256;i++)ctx.fillText(String(min+i),(i%16)*64+32,Math.floor(i/16)*64+32);
    const tex=new THREE.CanvasTexture(atlas);tex.colorSpace=THREE.SRGBColorSpace;
    const labelMat=new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false});
    const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(min*UNIT,-.1,0),new THREE.Vector3(max*UNIT,-.1,0)]),new THREE.LineDashedMaterial({color:0x7db49b,dashSize:.06,gapSize:.18,transparent:true,opacity:.55}));guide.computeLineDistances();guide.name='air-coordinate-guide';this.stageGroup.add(guide);
    for(let p=min;p<=max;p++) {
      const endpoint=p===0||p===stage.goal;
      const idx=p-min;if(idx>=0&&idx<256) {const g=new THREE.PlaneGeometry(.55,.55);const uv=g.getAttribute('uv');for(let i=0;i<uv.count;i++)uv.setXY(i,((idx%16)+uv.getX(i))/16,1-(Math.floor(idx/16)+1-uv.getY(i))/16);const label=this.mesh(g,labelMat,p*UNIT,endpoint?.023:-.12,endpoint?.09:.55);label.rotation.x=-Math.PI/2;label.castShadow=false;label.receiveShadow=false;label.name='coordinate-label';}
      if(stage.hazards.includes(p))for(const dz of [-.26,.1])for(const dx of [-.24,.22])this.mesh(new THREE.ConeGeometry(.12,.34,4),this.material(0xd96f55),p*UNIT+dx,.21,dz);
      if(stage.springs[p])this.makeSpring(p,stage.springs[p]);
      if(p in stage.warps||Object.values(stage.warps).includes(p)) {const ring=this.mesh(new THREE.TorusGeometry(.33,.06,8,24),this.material(C.purple),p*UNIT,.13,0);ring.rotation.x=-Math.PI/2;}
    }
    const pole=this.material(C.ink);goalParts.push(this.mesh(new THREE.CylinderGeometry(.025,.025,1.65,8),pole,stage.goal*UNIT+.28,.82,-.25));
    const flagShape=new THREE.Shape();flagShape.moveTo(0,0);flagShape.lineTo(.62,-.15);flagShape.lineTo(0,-.32);flagShape.closePath();
    const flag=new THREE.Mesh(new THREE.ShapeGeometry(flagShape),new THREE.MeshStandardMaterial({color:C.teal,side:THREE.DoubleSide}));flag.position.set(stage.goal*UNIT+.3,1.62,-.25);this.stageGroup.add(flag);goalParts.push(flag);
    if(stage.key!==null) {
      const lock=createGoalLock();lock.position.set(stage.goal*UNIT+.58,.95,.1);this.stageGroup.add(lock);goalParts.push(lock);
      const keyGroup=new THREE.Group();keyGroup.name='key';keyGroup.position.set(stage.key*UNIT,.65,0);this.stageGroup.add(keyGroup);
      const gold=this.material(0xe5ad34);this.mesh(new THREE.TorusGeometry(.12,.04,8,16),gold,0,.13,0,keyGroup);this.mesh(new THREE.BoxGeometry(.055,.28,.055),gold,0,-.08,0,keyGroup);this.mesh(new THREE.BoxGeometry(.12,.045,.055),gold,.04,-.18,0,keyGroup);
    }
    for(const [from,to] of Object.entries(stage.warps)) {
      const points=[];for(let i=0;i<=32;i++){const t=i/32;points.push(new THREE.Vector3((+from+(to-+from)*t)*UNIT,-.7-Math.sin(t*Math.PI)*.7,-.6));}
      this.stageGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:C.purple,dashSize:.18,gapSize:.15,transparent:true,opacity:.7})).computeLineDistances());
    }
    if(stage.dynamic){
      this.dynamicGoalGroup=new THREE.Group();this.stageGroup.add(this.dynamicGoalGroup);for(const part of goalParts)this.dynamicGoalGroup.attach(part);
      const visual=(cell:ConditionalCell,hazard:boolean)=>{const group=new THREE.Group();group.position.x=cellPosition(cell,0)*UNIT;this.stageGroup.add(group);this.mesh(hazard?new THREE.ConeGeometry(.3,.55,4):new THREE.BoxGeometry(.8,.22,.8),this.material(hazard?C.coral:0x9acfb6),0,hazard?.2:-.2,0,group);this.dynamicVisuals.push({group,cell});};
      stage.dynamic.platforms.forEach(cell=>visual(cell,false));stage.dynamic.hazards.forEach(cell=>visual(cell,true));
      for(const position of stage.dynamic.collapsing){const group=new THREE.Group();group.position.x=position*UNIT;group.name=`collapse:${position}`;this.stageGroup.add(group);this.mesh(new THREE.BoxGeometry(.8,.22,.8),this.material(0xd2aa74),0,-.2,0,group);}
      for(const position of Object.keys(stage.dynamic.switches)){const ring=this.mesh(new THREE.TorusGeometry(.3,.08,8,24),this.material(0x568dd0),Number(position)*UNIT,.05,0);ring.rotation.x=-Math.PI/2;}
      for(const [position,values] of Object.entries(stage.dynamic.nextChoices)){
        const group=new THREE.Group();group.name=`choices:${position}`;group.position.x=Number(position)*UNIT;this.stageGroup.add(group);
        this.mesh(new THREE.OctahedronGeometry(.23),this.material(0x568dd0),0,.2,0,group);
        const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;const ctx=canvas.getContext('2d')!;ctx.font='600 27px sans-serif';ctx.fillStyle='#174d47';ctx.textAlign='center';ctx.fillText(values.map((v,i)=>`${String.fromCharCode(65+i)}:${v>0?'+':''}${v}`).join(' '),128,40);
        const map=new THREE.CanvasTexture(canvas);this.mesh(new THREE.PlaneGeometry(1.2,.3),new THREE.MeshBasicMaterial({map,transparent:true,side:THREE.DoubleSide,depthWrite:false}),0,.7,0,group);
      }
      for(const [i,companion] of stage.dynamic.companions.entries()){
        const group=new THREE.Group(),pivot=new THREE.Group(),human=createHuman();human.position.y=-.83;pivot.position.y=.83;pivot.add(human);group.add(pivot);group.position.set(companion.start*UNIT,.04,0);this.stageGroup.add(group);this.dynamicCompanions.push(group);
        const goal=new THREE.Group();goal.name=`companion-goal:${i}`;goal.position.x=companion.goal*UNIT;this.stageGroup.add(goal);const ring=this.mesh(new THREE.TorusGeometry(.38,.05,8,24),this.material(0x568dd0),0,.04,0,goal);ring.rotation.x=-Math.PI/2;this.mesh(new THREE.CylinderGeometry(.02,.02,.9,6),this.material(C.ink),.32,.45,-.2,goal);this.mesh(new THREE.BoxGeometry(.35,.22,.025),this.material(0x568dd0),.49,.82,-.2,goal);
      }
    }
    this.sync(state);
    // A freshly opened stage starts at its actual initial positions. Later
    // turn changes interpolate from the previous visible state in tick().
    if(stage.dynamic)this.stageGroup.traverse(object=>{const x=object.userData.targetX as number|undefined,scale=object.userData.targetScale as number|undefined;if(x!==undefined)object.position.x=x;if(scale!==undefined)object.scale.y=scale;});
    if(extent)this.focus=this.targetFocus=(min+max)*UNIT/2;
  }
  sync(state:GameState):void {this.character.position.set(state.position*UNIT,.04,0);this.character.scale.setScalar(1);this.spinPivot.rotation.set(0,0,0);this.poseHuman(null);const goal=this.stage?.dynamic?dynamicGoal(this.stage.dynamic,state.turn):this.stage?.goal??0;this.targetFocus=(state.position*.57+goal*.43)*UNIT;const key=this.stageGroup.getObjectByName('key');if(key)key.visible=!state.hasKey;const lock=this.stageGroup.getObjectByName('goal-lock');if(lock)setGoalLockState(lock,state.hasKey);
    if(this.stage?.dynamic){const d=state.dynamic??dynamicInitial(this.stage.dynamic);for(const v of this.dynamicVisuals){v.group.userData.targetX=cellPosition(v.cell,d.turn)*UNIT;v.group.userData.targetScale=cellActive(v.cell,d)?1:.001;}for(const p of this.stage.dynamic.collapsing){const group=this.stageGroup.getObjectByName(`collapse:${p}`);if(group){group.userData.targetScale=d.collapsed.includes(p)?.001:1;group.userData.targetY=d.collapsed.includes(p)?-.7:0;}}if(this.dynamicGoalGroup)this.dynamicGoalGroup.userData.targetX=(dynamicGoal(this.stage.dynamic,d.turn)-this.stage.goal)*UNIT;this.dynamicCompanions.forEach((group,i)=>{group.userData.targetX=d.companions[i]*UNIT;});}
  }
  animate(step:Step):Promise<void> {
    const duration=this.settings.reducedMotion?100:620+Math.min(Math.abs(step.distance)*24,320);
    const tweens:NonNullable<GameScene['animation']>['tweens']=[];
    if(this.stage?.dynamic){
      const rules=this.stage.dynamic,before=step.before.dynamic??dynamicInitial(rules),arrival={...before,turn:step.before.turn+1};
      for(const v of this.dynamicVisuals){const toX=cellPosition(v.cell,arrival.turn)*UNIT,toScale=cellActive(v.cell,arrival)?1:.001;tweens.push({object:v.group,fromX:v.group.position.x,toX,fromScale:v.group.scale.y,toScale});v.group.userData.targetX=toX;v.group.userData.targetScale=toScale;}
      if(this.dynamicGoalGroup){const object=this.dynamicGoalGroup,toX=(dynamicGoal(rules,arrival.turn)-this.stage.goal)*UNIT;tweens.push({object,fromX:object.position.x,toX,fromScale:1,toScale:1});object.userData.targetX=toX;}
    }
    return new Promise(resolve=>{this.animation={start:performance.now(),duration,step,tweens,resolve};});
  }
  resetCamera():void {this.yaw=0;this.zoom=1;}
  private tick=(time:number):void=>{
    if(this.dead)return;
    this.frame=requestAnimationFrame(this.tick);
    if(document.hidden)return;
    if(this.settings.quality==='low'&&time-this.lastTime<32)return;
    this.lastTime=time;
    if(this.stage?.dynamic){this.stageGroup.traverse(object=>{if(this.animation&&(this.dynamicCompanions.includes(object as THREE.Group)||this.animation.tweens.some(t=>t.object===object)))return;const targetX=object.userData.targetX as number|undefined,targetY=object.userData.targetY as number|undefined,targetScale=object.userData.targetScale as number|undefined;const lerp=this.settings.reducedMotion?1:.14;if(targetX!==undefined)object.position.x+=(targetX-object.position.x)*lerp;if(targetY!==undefined)object.position.y+=(targetY-object.position.y)*lerp;if(targetScale!==undefined){const scale=object.scale.y+(targetScale-object.scale.y)*lerp;object.scale.y=scale;}});}
    if(this.animation) {
      const a=this.animation,t=Math.min(1,(time-a.start)/a.duration),smooth=t*t*(3-2*t);
      for(const tween of a.tweens){tween.object.position.x=tween.fromX+(tween.toX-tween.fromX)*smooth;tween.object.scale.y=tween.fromScale+(tween.toScale-tween.fromScale)*smooth;}
      const height=this.settings.reducedMotion?.15:1.4+Math.min(Math.abs(a.step.distance)*.12,2);
      this.character.position.x=(a.step.before.position+a.step.distance*smooth)*UNIT;
      this.character.position.y=.04+4*height*t*(1-t);
      const stretch=this.settings.reducedMotion?0:Math.sin(Math.PI*t)*.13;
      this.character.scale.set(1-stretch*.5,1+stretch,1-stretch*.5);
      this.spinPivot.rotation.z=this.settings.reducedMotion?0:-Math.sign(a.step.distance||1)*Math.PI*2*smooth;
      this.poseHuman(this.settings.reducedMotion?null:t);
      if(this.stage?.dynamic){const positions=(a.step.before.dynamic??dynamicInitial(this.stage.dynamic)).companions;this.dynamicCompanions.forEach((group,i)=>{group.position.x=(positions[i]+a.step.distance*smooth)*UNIT;group.position.y=.04+4*height*t*(1-t);group.children[0].rotation.z=this.settings.reducedMotion?0:-Math.sign(a.step.distance||1)*Math.PI*2*smooth;if(t===1){group.position.y=.04;group.children[0].rotation.z=0;}});}
      const goal=this.stage?.dynamic?dynamicGoal(this.stage.dynamic,a.step.before.turn+1):this.stage?.goal??0;
      this.targetFocus=this.character.position.x*.65+goal*UNIT*.35;
      if(t===1){this.character.position.x=a.step.destination*UNIT;this.animation=null;this.landingTime=time;a.resolve();}
    } else if(!this.settings.reducedMotion&&time-this.landingTime<220) {
      const squash=Math.sin((time-this.landingTime)/220*Math.PI)*.17;this.character.scale.set(1+squash*.5,1-squash,1+squash*.5);
    }else {this.character.scale.setScalar(1);this.poseHuman(null);}
    this.focus+=(this.targetFocus-this.focus)*.065;
    const goalX=this.stage?.dynamic&&this.dynamicGoalGroup?this.stage.goal*UNIT+this.dynamicGoalGroup.position.x:(this.stage?.goal??8)*UNIT;
    const span=this.editorPick?(this.editorRange[1]-this.editorRange[0])*UNIT:Math.abs(goalX-this.character.position.x);
    const mobile=this.camera.aspect<.8;
    const fitDistance=span/(Math.max(.6,this.camera.aspect)*.46)+9;
    const distance=Math.max(mobile?17:15,Math.min(this.editorPick?500:75,fitDistance))*this.zoom;
    this.camera.position.set(this.focus+distance*(.32+this.yaw),distance*.64,distance*.86);
    this.camera.lookAt(this.focus,-.15,0);
    const key=this.stageGroup.getObjectByName('key');if(key&&!this.settings.reducedMotion)key.rotation.y=time*.001;
    if(!this.settings.reducedMotion)this.clouds.position.y=Math.sin(time*.00025)*.13;
    this.renderer.render(this.scene,this.camera);
  };
  dispose():void {this.dead=true;cancelAnimationFrame(this.frame);this.resizeObserver.disconnect();this.release(this.stageGroup);this.release(this.character);this.release(this.clouds);this.renderer.dispose();this.renderer.domElement.remove();}
}

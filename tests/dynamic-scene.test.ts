import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Window} from 'happy-dom';
import * as THREE from 'three';
import {GameScene} from '../src/scene';
import {initialState,jump,type Stage} from '../src/game';

// Exercise real Three.js geometry and the actual scene's animation clock.
// Only GPU submission is replaced; this is not a screenshot/WebGL test.
vi.mock('three',async importOriginal=>{
 const actual=await importOriginal<typeof import('three')>();
 return {...actual,WebGLRenderer:class {
  domElement=document.createElement('canvas');shadowMap={type:0,enabled:false};outputColorSpace='';
  setClearColor(){}setPixelRatio(){}setSize(){}render(){}dispose(){}
 }};
});
type Inspect={stageGroup:THREE.Group;dynamicVisuals:{group:THREE.Group}[];dynamicGoalGroup:THREE.Group;dynamicCompanions:THREE.Group[];animation:{start:number;duration:number}|null;tick:(time:number)=>void};
let window:Window,scene:GameScene|undefined;
const stage:Stage={id:61,name:'scene test',chapter:'',description:'',goal:8,turns:[[2,3],[6,5]],hazards:[],springs:{},warps:{},key:null,dynamic:{collapsing:[2],platforms:[{positions:[4,2],active:[false,true]}],hazards:[{positions:[6,7],active:[true]}],switches:{},goal:[8,9],nextChoices:{},companions:[{start:10,goal:18}]}};
beforeEach(()=>{
 window=new Window();vi.stubGlobal('window',window);vi.stubGlobal('document',window.document);
 vi.stubGlobal('ResizeObserver',class {observe(){}disconnect(){}});vi.stubGlobal('requestAnimationFrame',()=>1);vi.stubGlobal('cancelAnimationFrame',()=>{});
 Object.defineProperty(window.HTMLCanvasElement.prototype,'getContext',{value:()=>({fillText(){},strokeText(){},font:'',textAlign:'',textBaseline:'',fillStyle:''})});
});
afterEach(async()=>{scene?.dispose();scene=undefined;vi.unstubAllGlobals();await window.happyDOM.close();});
function open(reducedMotion=false):Inspect {const host=document.createElement('div');host.getBoundingClientRect=()=>({width:1024,height:768,x:0,y:0,top:0,left:0,bottom:768,right:1024,toJSON(){}});scene=new GameScene(host,{reducedMotion,sound:false,quality:'standard'});scene.setStage(stage,initialState());return scene as unknown as Inspect;}
describe('dynamic 3D animation integration',()=>{
 it('moves the platform, obstacle and goal during the jump, reaching the exact arrival layout',async()=>{
  const view=open(),next=jump(stage,initialState(),0),done=scene!.animate(next.history[0]);const {start,duration}=view.animation!;
  expect(view.dynamicVisuals[0].group.position.x).toBeCloseTo(4*1.15);expect(view.dynamicVisuals[0].group.scale.y).toBe(.001);
  view.tick(start+duration/2);expect(view.dynamicVisuals[0].group.position.x).toBeCloseTo(3*1.15);expect(view.dynamicGoalGroup.position.x).toBeCloseTo(.5*1.15);expect(view.dynamicCompanions[0].position.x).toBeCloseTo(11*1.15);
  view.tick(start+duration);await done;expect(view.dynamicVisuals[0].group.position.x).toBeCloseTo(2*1.15);expect(view.dynamicVisuals[0].group.scale.y).toBeCloseTo(1);expect(view.dynamicVisuals[1].group.position.x).toBeCloseTo(7*1.15);expect(view.dynamicGoalGroup.position.x).toBeCloseTo(1.15);
  scene!.sync(next);view.tick(start+duration+100);expect(view.stageGroup.getObjectByName('collapse:2')!.scale.y).toBeLessThan(1);
  scene!.sync(initialState());for(let i=0;i<80;i++)view.tick(start+duration+200+i*16);expect(view.stageGroup.getObjectByName('collapse:2')!.scale.y).toBeCloseTo(1,3);
 });
 it('uses elapsed time rather than frame count and retains the same outcome with reduced motion',async()=>{
  const view=open(true),next=jump(stage,initialState(),0),done=scene!.animate(next.history[0]);const {start,duration}=view.animation!;
  view.tick(start+duration);await done;scene!.sync(next);view.tick(start+duration+1);
  expect(view.dynamicVisuals[0].group.position.x).toBeCloseTo(2*1.15);expect(view.dynamicCompanions[0].children[0].rotation.z).toBe(0);expect(next.position).toBe(2);expect(next.dynamic?.collapsed).toEqual([2]);
 });
});

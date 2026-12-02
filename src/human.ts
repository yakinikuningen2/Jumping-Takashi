import * as THREE from 'three';

/** Original human character built entirely from basic Three.js geometry. */
export function createHuman():THREE.Group {
  const human=new THREE.Group();human.name='human';
  const skin=new THREE.MeshStandardMaterial({color:0xf1bd95,roughness:.9});
  const hair=new THREE.MeshStandardMaterial({color:0x493528,roughness:1});
  const shirt=new THREE.MeshStandardMaterial({color:0x329782,roughness:.85});
  const pants=new THREE.MeshStandardMaterial({color:0x28464d,roughness:.9});
  const cream=new THREE.MeshStandardMaterial({color:0xfff5df,roughness:.85});
  const eyes=new THREE.MeshStandardMaterial({color:0x283836,roughness:.8});
  const add=(name:string,geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number,parent:THREE.Group=human):THREE.Mesh=>{
    const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
  };
  add('shirt',new THREE.CapsuleGeometry(.185,.22,5,16),shirt,0,.83,0).scale.set(1.12,1,.75);
  add('waist',new THREE.BoxGeometry(.35,.13,.24),pants,0,.56,0);
  add('neck',new THREE.CylinderGeometry(.075,.075,.15,12),skin,0,1.13,0);
  add('head',new THREE.SphereGeometry(.225,24,16),skin,0,1.365,0).scale.set(1,1.1,.94);
  for(const side of [-1,1]) {
    add('ear',new THREE.SphereGeometry(.045,12,8),skin,side*.224,1.345,0).scale.set(.6,1,.8);
    add('eye-white',new THREE.SphereGeometry(.034,12,8),cream,side*.075,1.39,.198).scale.set(1,1.13,.5);
    add('eye',new THREE.SphereGeometry(.016,12,8),eyes,side*.073,1.391,.218);
    const brow=add('eyebrow',new THREE.CapsuleGeometry(.01,.045,3,8),hair,side*.076,1.446,.192);brow.rotation.z=Math.PI/2;
    const arm=new THREE.Group();arm.name=side<0?'left-arm':'right-arm';arm.position.set(side*.27,1.02,0);arm.rotation.z=side*.12;human.add(arm);
    add('sleeve',new THREE.CapsuleGeometry(.078,.13,4,12),shirt,0,-.075,0,arm);
    add('forearm',new THREE.CapsuleGeometry(.06,.14,4,12),skin,0,-.265,.015,arm);
    add('hand',new THREE.SphereGeometry(.071,12,8),skin,0,-.39,.025,arm).scale.y=1.1;
    const leg=new THREE.Group();leg.name=side<0?'left-leg':'right-leg';leg.position.set(side*.105,.56,0);human.add(leg);
    add('trouser-leg',new THREE.CapsuleGeometry(.083,.3,4,12),pants,0,-.22,0,leg);
    add('shoe',new THREE.SphereGeometry(.095,16,8),cream,0,-.46,.05,leg).scale.set(1,.68,1.5);
    add('sole',new THREE.BoxGeometry(.18,.035,.27),pants,0,-.51,.05,leg);
  }
  add('nose',new THREE.SphereGeometry(.032,12,8),skin,0,1.335,.225).scale.set(.7,.8,1);
  const smile=add('smile',new THREE.TorusGeometry(.048,.008,6,16,Math.PI),eyes,0,1.293,.207);smile.rotation.z=Math.PI;
  add('hair',new THREE.SphereGeometry(.237,24,12,0,Math.PI*2,0,Math.PI*.52),hair,0,1.414,-.005);
  const fringe=add('fringe',new THREE.BoxGeometry(.17,.075,.065),hair,-.085,1.469,.175);fringe.rotation.z=-.18;
  const collar=add('collar',new THREE.BoxGeometry(.14,.07,.035),cream,0,1.057,.14);collar.rotation.z=.12;
  return human;
}

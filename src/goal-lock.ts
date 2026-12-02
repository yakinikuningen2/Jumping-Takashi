import * as THREE from 'three';

export function createGoalLock():THREE.Group {
  const group=new THREE.Group();group.name='goal-lock';
  const gold=new THREE.MeshStandardMaterial({color:0xe5ad34,roughness:.8});
  const body=new THREE.Mesh(new THREE.BoxGeometry(.38,.29,.11),gold);body.name='lock-body';
  const shackle=new THREE.Mesh(new THREE.TorusGeometry(.13,.03,6,16,Math.PI),gold.clone());shackle.name='lock-shackle';
  const dark=new THREE.MeshStandardMaterial({color:0x53634c});
  const hole=new THREE.Mesh(new THREE.CircleGeometry(.03,10),dark);hole.position.set(0,.03,.057);
  const slot=new THREE.Mesh(new THREE.BoxGeometry(.025,.07,.01),dark);slot.position.set(0,-.015,.057);
  group.add(body,shackle,hole,slot);body.castShadow=true;shackle.castShadow=true;
  setGoalLockState(group,false);return group;
}

export function setGoalLockState(group:THREE.Object3D,unlocked:boolean):void {
  const shackle=group.getObjectByName('lock-shackle')!;
  shackle.position.set(unlocked?-.045:0,unlocked?.23:.15,0);
  shackle.rotation.z=unlocked?-Math.PI/4:0;
  const body=group.getObjectByName('lock-body') as THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>;
  body.material.color.setHex(unlocked?0x77ad76:0xe5ad34);
}

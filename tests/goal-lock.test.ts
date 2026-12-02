import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createGoalLock, setGoalLockState } from '../src/goal-lock';

it('shows a closed goal lock until collection, opens it and closes it again on reset',()=>{
  const lock=createGoalLock();
  const shackle=lock.getObjectByName('lock-shackle')!;
  const body=lock.getObjectByName('lock-body') as THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>;
  expect(shackle.rotation.z).toBe(0);expect(body.material.color.getHex()).toBe(0xe5ad34);
  setGoalLockState(lock,true);
  expect(shackle.rotation.z).toBeCloseTo(-Math.PI/4);expect(shackle.position.y).toBe(.23);
  expect(body.material.color.getHex()).toBe(0x77ad76);
  setGoalLockState(lock,false);
  expect(shackle.rotation.z).toBe(0);expect(shackle.position.x).toBe(0);expect(shackle.position.y).toBe(.15);
  expect(body.material.color.getHex()).toBe(0xe5ad34);
  lock.traverse(object=>{if(object instanceof THREE.Mesh){object.geometry.dispose();for(const material of Array.isArray(object.material)?object.material:[object.material])material.dispose();}});
});

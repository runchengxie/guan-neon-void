// Shared scratch vectors/quaternions/matrices for the enemy + boss update
// loops. These are intentionally module-scoped mutable temporaries so the
// per-frame AI never allocates — every function fully overwrites a scratch
// before reading it. Both enemies.js and enemies/ai.js import the *same*
// instances, so behavior is identical to the original single-file layout.
import * as THREE from 'three';

export const _v: THREE.Vector3 = new THREE.Vector3();
export const _v2: THREE.Vector3 = new THREE.Vector3();
export const _v3: THREE.Vector3 = new THREE.Vector3();
export const _bv: THREE.Vector3 = new THREE.Vector3(); // boss pattern scratch (do not alias TMP.*)
export const _q: THREE.Quaternion = new THREE.Quaternion();
export const _m: THREE.Matrix4 = new THREE.Matrix4();

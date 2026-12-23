import * as THREE from 'three';

// The camera looks at the origin. Fit the hull, excluding engine glows and
// hidden upgrades, once per ship or viewport change. Never rescale mid-spin.
export function frameHangarShip(pivot: THREE.Group, model: THREE.Object3D, camera: THREE.PerspectiveCamera) {
  const hull = model.children.find(child => child instanceof THREE.Mesh);
  if (!hull) return;
  const geometry: THREE.BufferGeometry = hull.geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  geometry.boundingBox!.getCenter(model.position).negate();

  camera.updateMatrixWorld();
  const clip = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const view = new THREE.Frustum().setFromProjectionMatrix(clip);
  const vertices = geometry.getAttribute('position');
  const point = new THREE.Vector3();
  let scale = Infinity;
  for (const { normal, constant } of view.planes) {
    // A vertex sweeps a horizontal circle. Its furthest reach toward a
    // clipping plane equals the horizontal projection plus its fixed height.
    const horizontal = Math.hypot(normal.x, normal.z);
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).add(model.position);
      const reach = horizontal * Math.hypot(point.x, point.z) - normal.y * point.y;
      if (reach > 0) scale = Math.min(scale, constant / reach);
    }
  }
  pivot.scale.setScalar(scale * 0.92);
}

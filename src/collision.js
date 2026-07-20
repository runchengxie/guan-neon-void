
export function segmentSphereHit(
  ox, oy, oz,
  sx, sy, sz,
  cx, cy, cz,
  radius,
) {
  const segSq = sx * sx + sy * sy + sz * sz;
  const wx = cx - ox;
  const wy = cy - oy;
  const wz = cz - oz;
  let t = segSq > 0 ? (wx * sx + wy * sy + wz * sz) / segSq : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = wx - sx * t;
  const dy = wy - sy * t;
  const dz = wz - sz * t;
  return dx * dx + dy * dy + dz * dz < radius * radius ? t : -1;
}

export function raySphereHit(
  ox, oy, oz,
  dx, dy, dz,
  cx, cy, cz,
  radius,
  maxDistance,
) {
  const wx = cx - ox;
  const wy = cy - oy;
  const wz = cz - oz;
  const t = Math.max(0, Math.min(maxDistance, wx * dx + wy * dy + wz * dz));
  const px = wx - dx * t;
  const py = wy - dy * t;
  const pz = wz - dz * t;
  return px * px + py * py + pz * pz < radius * radius ? t : -1;
}

import * as THREE from 'three';

type Point = [number, number, number];
type Section = [number, number, number, number, number];
type Variant = 'interceptor' | 'striker' | 'phantom';

const alloy = 0x93b7d5;
const trim = 0xe1f0ff;
const carbon = 0x384868;
const glass = 0x4351b0;
const amber = 0xff9944;

// Outboard valve centers, shared by the exported hull and flight effects.
const ports: Record<string, Point> = {
  interceptor: [2.86, 0.04, 0.61],
  striker: [3.04, -0.48, -1.43],
  phantom: [2.86, 0.13, 0.31],
};

export function maneuverPort(variant: string): Point {
  return ports[variant] ?? ports.interceptor;
}

// Sweep matching polygon rings. Only selected creases get neon strips,
// leaving triangulation edges and the broad surface panels unlit.
export function buildAirframe(variant: Variant, shading: 'preview' | 'paint' = 'preview') {
  const faces: number[] = [];
  const edges: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color();

  function triangle(a: Point, b: Point, c: Point, color: number, mirror: boolean) {
    faces.push(...a, ...b, ...c);
    if (mirror) faces.push(-a[0], a[1], a[2], -c[0], c[1], c[2], -b[0], b[1], b[2]);
    tint.setHex(color);
    for (let i = 0; i < (mirror ? 6 : 3); i++) colors.push(tint.r, tint.g, tint.b);
  }

  function sweep(rings: Point[][], paint: number[], rails: number[], mirror = false, striped = false) {
    function outline(a: Point, b: Point) {
      edges.push(...a, ...b);
      if (mirror) edges.push(-a[0], a[1], a[2], -b[0], b[1], b[2]);
    }

    const last = rings.at(-1)!;
    const n = last.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (let k = 1; k < rings.length; k++) {
        const a = rings[k - 1], b = rings[k];
        let color = paint[i];
        if (striped && i < 4 && k === 3) color = carbon;
        if (striped && i < 4 && k === 4) color = amber;
        triangle(a[i], a[j], b[j], color, mirror);
        triangle(a[i], b[j], b[i], color, mirror);
        if (rails.includes(i)) outline(a[i], b[i]);
      }
      if (rails.length) outline(last[i], last[j]);
    }
    for (let i = 1; i < n - 1; i++) {
      triangle(rings[0][0], rings[0][i + 1], rings[0][i], carbon, mirror);
      triangle(last[0], last[i], last[i + 1], carbon, mirror);
    }
  }

  // z, center x, center y, half-width, half-height
  function body(stations: Section[], color = alloy, mirror = false, rails = [0, 1, 3]) {
    sweep(stations.map(([z, x, y, w, h]) =>
      [[1, 0], [0.55, 1], [-0.55, 1], [-1, 0], [-0.56, -1], [0.56, -1]]
        .map(([a, b]): Point => [x + a * w, y + b * h, z])),
    [color, color === glass ? 0x739cff : color, color, carbon, carbon, carbon], rails, mirror);
  }

  // x, height, leading and trailing edge z, airfoil thickness
  function wing(stations: Section[], fin = false) {
    const bands: Section[] = [...stations];
    const detailed = stations.length > 2;
    if (detailed) {
      const a = stations[1], b = stations[2];
      const section = (t: number) => a.map((v, i) => v + (b[i] - v) * t) as Section;
      bands.splice(2, 0, section(0.53), section(0.68), section(0.73));
    }
    const rings = bands.map(([x, y, front, back, thickness]): Point[] => {
      const ridge = (t: number, h: number): Point => [
        fin ? x - thickness * h : x,
        fin ? y : y + thickness * h,
        front + (back - front) * t,
      ];
      return [ridge(0, 0), ridge(0.13, 0.77), ridge(0.38, 1), ridge(0.81, 0.44), ridge(1, 0), ridge(0.35, -1)];
    });
    const paint = [trim, alloy, variant === 'phantom' ? 0x52618a : 0x7899b2, carbon, carbon, carbon];
    sweep(rings, paint, [0, 4], true, detailed);
  }

  assemble(variant, body, wing);
  const [x, y, z] = maneuverPort(variant);
  body([[z - 0.09, x, y, 0.1, 0.1], [z + 0.08, x, y, 0.17, 0.2],
    [z + 0.48, x, y, 0.14, 0.19], [z + 0.81, x, y, 0.09, 0.1]], carbon, true, []);
  body([[z + 0.12, x, y, 0.18, 0.22], [z + 0.21, x, y, 0.18, 0.22]], amber, true, []);

  // Dorsal fairing and canopy share a lower profile on the stealth jet.
  const h = variant === 'phantom' ? 0.2 : 0.4;
  body([[-0.6, 0, h + 0.13, 0.4, 0.28], [0.11, 0, h + 0.09, 0.42, 0.19], [1.91, 0, h - 0.05, 0.16, 0.08]], trim);
  body([[-2.45, 0, h - 0.17, 0.08, 0.06], [-1.02, 0, h + 0.13, 0.37, 0.34], [-0.49, 0, h + 0.14, 0.36, 0.31], [0.62, 0, h, 0.17, 0.08]], glass);

  const fill = new THREE.BufferGeometry();
  fill.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
  fill.computeVertexNormals();
  // Flight and export use the original paint. Only the static preview bakes light.
  if (shading === 'preview') {
    const normal = fill.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) {
      const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i);
      const light = 0.32 + Math.max(0, y * 0.72 - z * 0.52 + x * 0.39) + Math.max(0, -x * 0.33 + z * 0.16);
      for (let c = 0; c < 3; c++) colors[i * 3 + c] *= light;
    }
  }
  fill.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const edge = new THREE.BufferGeometry();
  edge.setAttribute('position', new THREE.Float32BufferAttribute(edges, 3));
  return { fill, edge };
}

function assemble(
  variant: Variant,
  body: (stations: Section[], color?: number, mirror?: boolean, rails?: number[]) => void,
  wing: (stations: Section[], fin?: boolean) => void,
) {
  // Fold the last ring back into each bell. The glow sprite sits just
  // beyond the lip, at the same hardpoint as the original flight model.
  function nozzle(x: number, y: number, z: number, r: number) {
    const ring = (depth: number, scale: number): Section => [z - r * depth, x, y, r * scale, r * scale];
    body([ring(1.45, 1.13), ring(0.65, 0.93), ring(0.26, 1), ring(0.05, 0.86), ring(0.05, 0.69), ring(0.3, 0.56)], alloy, x > 0, []);
    body([ring(0.31, 0.56), ring(0.15, 0.51), ring(0.1, 0.34)], amber, x > 0, [0, 3]);
    body([ring(1, 1.04), ring(0.76, 1.09), ring(0.63, 0.98)], carbon, x > 0, []);
  }

  if (variant === 'interceptor') {
    // Twin boom roots separate into canted rudders above the engines.
    body([[-4.2, 0, -0.12, 0.04, 0.04], [-2, 0, 0, 0.4, 0.26], [-0.7, 0, 0.04, 0.63, 0.48], [1, 0, 0, 0.72, 0.45], [2.22, 0, 0, 0.28, 0.21]]);
    body([[-1.14, 0.72, -0.03, 0.31, 0.23], [0.2, 0.68, -0.07, 0.49, 0.37], [1.8, 0.58, -0.1, 0.54, 0.53], [2.27, 0.58, -0.1, 0.45, 0.46]], alloy, true);
    body([[-1.19, 0.75, -0.02, 0.33, 0.24], [-0.97, 0.75, -0.02, 0.36, 0.26]], trim, true);
    nozzle(0.58, -0.1, 2.75, 0.42);
    wing([[0.31, 0, -1.4, 1.91, 0.24], [1.25, 0.02, -0.64, 1.5, 0.18], [2.86, 0.04, 0.61, 1.83, 0.1], [3.45, 0.39, 1.14, 1.97, 0.06]]);
    wing([[0.27, 0.05, -2.1, -1.01, 0.09], [1.43, 0.2, -1.17, -0.96, 0.04]]);
    wing([[0.58, 0.13, -0.34, 2.24, 0.16], [1.22, 1.09, 0.86, 2.52, 0.1], [2.03, 1.79, 1.92, 2.46, 0.045]], true);
    body([[0.21, 0.54, 0.29, 0.23, 0.11], [1.67, 0.61, 0.46, 0.19, 0.12], [2.52, 0.56, 0.37, 0.09, 0.05]], trim, true, []);
    body([[-0.31, 1.9, -0.12, 0.075, 0.075], [0.87, 1.9, -0.04, 0.16, 0.17], [1.95, 1.9, 0, 0.08, 0.09]], carbon, true);
    body([[0.1, 3.42, 0.38, 0.05, 0.05], [1.32, 3.42, 0.38, 0.12, 0.14], [2.29, 3.42, 0.38, 0.08, 0.08]], trim, true);
  } else if (variant === 'striker') {
    // Shoulder plates cover separate, overhung gun pods. The cropped
    // wings turn down to carry a second pair of armored hardpoints.
    body([[-3.75, 0, -0.1, 0.29, 0.1], [-1.41, 0, 0, 0.86, 0.52], [1.68, 0, 0, 1.12, 0.64], [2.3, 0, 0, 0.91, 0.41]]);
    body([[-2.68, 1.5, -0.07, 0.37, 0.31], [-1.14, 1.5, 0, 0.71, 0.61], [1.4, 1.5, 0, 0.82, 0.75], [1.71, 1.5, 0, 0.7, 0.7]], alloy, true);
    body([[-3.79, 1.5, -0.3, 0.12, 0.12], [-1.4, 1.5, -0.3, 0.21, 0.21]], carbon, true);
    body([[1.36, 0.45, -0.15, 0.43, 0.48], [2.58, 0.45, -0.15, 0.43, 0.42]], carbon, true);
    body([[-1.88, 1.5, 0.32, 0.32, 0.1], [-0.52, 1.53, 0.65, 0.66, 0.47], [1.17, 1.53, 0.78, 0.75, 0.49], [1.66, 1.5, 0.53, 0.52, 0.25]], trim, true);
    for (let i = 0; i < 3; i++) {
      const z = i * 0.37;
      body([[z, 1.53, 1.07, 0.29, 0.14], [z + 0.21, 1.53, 1.18, 0.32, 0.16]], carbon, true, []);
    }
    wing([[0.4, 0, -1.9, 2, 0.3], [2.25, 0.27, -1, 1.83, 0.36], [2.85, 0.11, -0.54, 1.53, 0.25], [3.52, -0.73, 0.15, 1.13, 0.14]]);
    body([[-1.43, 3.04, -0.54, 0.19, 0.15], [0.56, 3.04, -0.48, 0.38, 0.41], [1.63, 3.04, -0.49, 0.32, 0.26]], alloy, true);
    for (const x of [2.91, 3.17]) {
      body([[1.53, x, -0.48, 0.1, 0.11], [1.89, x, -0.48, 0.08, 0.09]], trim, true, []);
    }
    body([[1.11, 1.53, 0.95, 0.48, 0.21], [1.68, 1.54, 0.84, 0.42, 0.18], [1.85, 1.55, 0.73, 0.34, 0.09]], carbon, true, [1]);
    wing([[1.08, 0.71, -0.21, 1.68, 0.14], [0.95, 1.57, 0.46, 1.75, 0.1]], true);
    nozzle(1.5, 0, 2.35, 0.66);
    nozzle(0.45, -0.15, 3, 0.39);
  } else {
    // Low central keel. The split tip returns inboard over the swept
    // trailing edge, leaving an open slot on each side from behind.
    body([[-4, 0, 0, 0.03, 0.02], [-1.24, 0, 0.02, 0.5, 0.3], [0.83, 0, 0, 1.16, 0.42], [2.33, 0, -0.05, 0.53, 0.47]], carbon);
    body([[-1.24, 0.92, -0.1, 0.11, 0.08], [0.6, 0.99, -0.04, 0.39, 0.24], [2.02, 1.05, -0.08, 0.26, 0.26]], carbon, true);
    nozzle(0, -0.05, 2.8, 0.45);
    nozzle(1.05, -0.08, 2.3, 0.23);
    wing([[0.08, 0, -3.44, 2.14, 0.27], [1.05, 0, -1.3, 1.88, 0.29], [2.86, 0.13, 0.31, 2.55, 0.14], [3.86, 0.43, 0.93, 1.76, 0.055]]);
    wing([[2.65, 0.14, 1.21, 2.16, 0.16], [3.64, 0.67, 0.85, 2.12, 0.14], [3.11, 1.4, 0.18, 2.08, 0.14], [1.64, 1.76, -0.64, 0.43, 0.1]], true);
    wing([[1.46, 1.76, -1.19, 0.61, 0.06], [2.96, 1.43, 0.1, 1.9, 0.14], [3.48, 1.02, 1.13, 2.18, 0.06]]);
    wing([[1.59, 0, 0.58, 1.32, 0.14], [2.58, -0.47, 1.23, 2.46, 0.09], [3.41, -0.65, 1.12, 1.47, 0.03]]);
  }
}

import * as THREE from 'three';

type Point = [number, number, number];
type Section = [number, number, number, number, number];
type Variant = 'interceptor' | 'striker' | 'phantom';

const alloy = 0x93b7d5;
const trim = 0xe1f0ff;
const carbon = 0x384868;
const glass = 0x4351b0;
const amber = 0xff9944;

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
      outline(last[i], last[j]);
    }
    for (let i = 1; i < n - 1; i++) {
      triangle(rings[0][0], rings[0][i + 1], rings[0][i], carbon, mirror);
      triangle(last[0], last[i], last[i + 1], carbon, mirror);
    }
  }

  // z, center x, center y, half-width, half-height
  function body(stations: Section[], color = alloy, mirror = false) {
    sweep(stations.map(([z, x, y, w, h]) =>
      [[1, 0], [0.55, 1], [-0.55, 1], [-1, 0], [-0.56, -1], [0.56, -1]]
        .map(([a, b]): Point => [x + a * w, y + b * h, z])),
    [color, color === glass ? 0x739cff : color, color, carbon, carbon, carbon], [0, 1, 2, 3], mirror);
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
    sweep(rings, paint, detailed ? [0, 3, 4] : [0, 4], true, detailed);
  }

  if (variant === 'interceptor') {
    // Needle nose, twin nacelles, intake lips, swept wings, canards and fins.
    body([[-4.2, 0, -0.12, 0.04, 0.04], [-2, 0, 0, 0.4, 0.26], [-0.7, 0, 0.04, 0.63, 0.48], [1, 0, 0, 0.72, 0.45], [2.22, 0, 0, 0.47, 0.31]]);
    body([[-1.14, 0.72, -0.03, 0.31, 0.23], [0.2, 0.68, -0.07, 0.49, 0.37], [2.1, 0.58, -0.1, 0.43, 0.43], [2.7, 0.58, -0.1, 0.31, 0.31]], 0x637fa1, true);
    body([[-1.19, 0.75, -0.02, 0.33, 0.24], [-0.97, 0.75, -0.02, 0.36, 0.26]], trim, true);
    wing([[0.31, 0, -1.4, 1.91, 0.24], [1.25, 0.02, -0.64, 1.5, 0.18], [2.56, 0.02, 0.58, 1.63, 0.1], [3.42, 0.28, 1.56, 1.92, 0.04]]);
    wing([[0.27, 0.05, -2.1, -1.01, 0.09], [1.43, 0.2, -1.17, -0.96, 0.04]]);
    wing([[0.53, 0.18, 0.3, 2.39, 0.09], [0.92, 1.32, 1.8, 2.23, 0.04]], true);
  } else if (variant === 'striker') {
    // Armored side pods carry the forward guns and outboard engines.
    body([[-3.75, 0, -0.1, 0.29, 0.1], [-1.41, 0, 0, 0.86, 0.52], [1.68, 0, 0, 1.12, 0.64], [2.3, 0, 0, 0.91, 0.41]]);
    body([[-2.68, 1.5, -0.07, 0.37, 0.31], [-1.14, 1.5, 0, 0.66, 0.51], [1.4, 1.5, 0, 0.72, 0.63], [2.31, 1.5, 0, 0.5, 0.5]], trim, true);
    body([[-3.79, 1.5, -0.3, 0.12, 0.12], [-1.4, 1.5, -0.3, 0.21, 0.21]], carbon, true);
    body([[1.36, 0.45, -0.15, 0.43, 0.48], [2.96, 0.45, -0.15, 0.36, 0.36]], carbon, true);
    body([[-1.88, 1.5, 0.32, 0.32, 0.1], [-1.2, 1.5, 0.43, 0.43, 0.17], [0.44, 1.5, 0.5, 0.37, 0.14]], carbon, true);
    wing([[0.4, 0, -1.9, 2, 0.3], [2.25, 0, -1, 1.83, 0.29], [3.71, -0.34, 0.36, 1.85, 0.13], [4.38, -0.05, 0.53, 1.54, 0.08]]);
    wing([[1.46, 0.26, 0.02, 2.02, 0.12], [1.25, 1.47, 0.87, 1.88, 0.07]], true);
  } else {
    // A shallow blended delta with widely splayed rudders.
    body([[-4, 0, 0, 0.03, 0.02], [-1.24, 0, 0.02, 0.5, 0.3], [0.83, 0, 0, 1.16, 0.42], [2.68, 0, -0.05, 0.48, 0.38]], carbon);
    body([[-0.5, 0.92, -0.1, 0.29, 0.17], [2.25, 1.05, -0.08, 0.22, 0.21]], carbon, true);
    body([[-1.03, 0.74, 0.15, 0.21, 0.17], [0.4, 0.94, 0.17, 0.22, 0.16]], alloy, true);
    wing([[0.08, 0, -3.44, 2.52, 0.27], [1.05, 0, -1.3, 1.88, 0.29], [1.89, 0.1, -0.32, 1.43, 0.19], [3.61, 0.45, 1.2, 2.39, 0.04]]);
    wing([[0.7, 0.18, -0.2, 1.95, 0.07], [1.89, 0.86, 1.32, 2.27, 0.02]], true);
  }

  // Dorsal fairing and canopy share a lower profile on the stealth jet.
  const h = variant === 'phantom' ? 0.2 : 0.4;
  body([[-0.6, 0, h + 0.13, 0.4, 0.28], [0.11, 0, h + 0.09, 0.42, 0.19], [1.91, 0, h - 0.05, 0.16, 0.08]], trim);
  body([[-2.45, 0, h - 0.17, 0.08, 0.06], [-1.02, 0, h + 0.13, 0.37, 0.34], [-0.49, 0, h + 0.14, 0.36, 0.31], [0.62, 0, h, 0.17, 0.08]], glass);

  const fill = new THREE.BufferGeometry();
  fill.setAttribute('position', new THREE.Float32BufferAttribute(faces, 3));
  fill.computeVertexNormals();
  // Store panel colors and key light for preview. Flight uses a uniform tint.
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

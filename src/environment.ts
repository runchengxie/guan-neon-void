import * as THREE from 'three';
import { clampEffectIntensity } from './settings.js';
import type { RuntimeContext } from './types/runtime.js';
import { makeGlowTexture, neon, rand, randInt, TMP } from './utils.js';

export const ARENA_R = 1200;

const _v = new THREE.Vector3(); // scratch for black-hole screen projection
const _camDir = new THREE.Vector3(); // scratch for sun-glare facing test
const _toSun = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _saturnDir = new THREE.Vector3(); // scratch for the sun-facing Saturn light

// Five-wave visual chapters reuse the same collision space and geometry. Only
// ambient accents and landmark weight change, so the campaign reads as a
// journey without multiplying map assets or gameplay QA surfaces.
const VISUAL_CHAPTERS = [
  { dust: 0x77bbee, boundary: 0x1a5f8a, grid: 0x0e4a66, rocks: [0x3a6fd8, 0x3ba8a0, 0x6a55c8] },
  { dust: 0xffc080, boundary: 0xb45a3a, grid: 0x8a5238, rocks: [0xc06b40, 0x9b7a45, 0x8e4d78] },
  { dust: 0xff9ed8, boundary: 0x8b397d, grid: 0x63345f, rocks: [0xa83d91, 0x6855c8, 0x3f8a9d] },
  { dust: 0xb8f5ff, boundary: 0x4b9fb8, grid: 0x37758e, rocks: [0x70d5ef, 0x8bbaf2, 0x9b83db] },
  { dust: 0xd9a4ff, boundary: 0x8348aa, grid: 0x5e3b7a, rocks: [0xb36de0, 0x5c75d8, 0xd061a9] },
  { dust: 0xffaa62, boundary: 0xa24c2a, grid: 0x713823, rocks: [0xe36b36, 0xb34d38, 0x8d4c72] },
] as const;

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  draw(g, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeGasGiantTexture(): THREE.CanvasTexture {
  // Saturn palette: pale gold / cream bands, no Jupiter-blue, faint storm only.
  return canvasTexture(768, (g, size) => {
    const sky = g.createLinearGradient(0, 0, 0, size);
    sky.addColorStop(0, '#c6a468');
    sky.addColorStop(0.25, '#e7d2a2');
    sky.addColorStop(0.5, '#f3e6c4');
    sky.addColorStop(0.72, '#d6b47c');
    sky.addColorStop(1, '#b6915a');
    g.fillStyle = sky;
    g.fillRect(0, 0, size, size);

    for (let y = 12; y < size; y += 12) {
      const warm = Math.sin(y * 0.06) > 0;
      g.strokeStyle = warm ? 'rgba(255, 244, 214, 0.22)' : 'rgba(150, 112, 62, 0.18)';
      g.lineWidth = 5 + (y % 29) * 0.16;
      g.beginPath();
      for (let x = 0; x <= size; x += 10) {
        const yy = y + Math.sin(x * 0.022 + y * 0.08) * 5 + Math.sin(x * 0.061) * 2;
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }

    // Saturn has no Great Red Spot — keep only a faint warm swirl.
    const storm = g.createRadialGradient(size * 0.68, size * 0.6, 2, size * 0.68, size * 0.6, size * 0.07);
    storm.addColorStop(0, 'rgba(255, 236, 202, 0.36)');
    storm.addColorStop(1, 'rgba(255, 236, 202, 0)');
    g.fillStyle = storm;
    g.beginPath();
    g.arc(size * 0.68, size * 0.6, size * 0.07, 0, Math.PI * 2);
    g.fill();

    // Ring shadow: a soft horizontal band where the rings cross the disc. This
    // is the single most recognizable Saturn detail, cheaply baked into the
    // body map so both the basic and lit materials pick it up.
    const shadow = g.createLinearGradient(0, size * 0.42, 0, size * 0.6);
    shadow.addColorStop(0, 'rgba(30, 22, 12, 0)');
    shadow.addColorStop(0.5, 'rgba(22, 16, 9, 0.5)');
    shadow.addColorStop(1, 'rgba(30, 22, 12, 0)');
    g.fillStyle = shadow;
    g.fillRect(0, size * 0.42, size, size * 0.18);

    // Polar hexagon: a faint lighter six-sided patch at the north pole, a nod
    // to Saturn's jet-stream hexagon without drawing attention away from play.
    const hex = g.createRadialGradient(size * 0.5, size * 0.06, 2, size * 0.5, size * 0.06, size * 0.1);
    hex.addColorStop(0, 'rgba(255, 244, 220, 0.28)');
    hex.addColorStop(1, 'rgba(255, 244, 220, 0)');
    g.fillStyle = hex;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = size * 0.5 + Math.cos(a) * size * 0.09;
      const py = size * 0.06 + Math.sin(a) * size * 0.09;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  });
}

function makePlanetRingTexture(): THREE.CanvasTexture {
  // Saturn ring system: warm A/B bands with a clear Cassini division gap.
  return canvasTexture(512, (g, size) => {
    const r = size / 2;
    const ring = g.createRadialGradient(r, r, r * 0.35, r, r, r);
    ring.addColorStop(0, 'rgba(0,0,0,0)');
    ring.addColorStop(0.46, 'rgba(0,0,0,0)');
    ring.addColorStop(0.5, 'rgba(222, 192, 142, 0.5)');
    ring.addColorStop(0.55, 'rgba(246, 226, 182, 0.82)'); // bright A ring
    ring.addColorStop(0.585, 'rgba(40, 33, 22, 0)');      // Cassini division
    ring.addColorStop(0.6, 'rgba(214, 182, 132, 0.5)');   // B ring inner
    ring.addColorStop(0.68, 'rgba(236, 212, 168, 0.66)'); // B ring
    ring.addColorStop(0.74, 'rgba(184, 152, 106, 0.4)');  // C ring (crepe)
    ring.addColorStop(0.8, 'rgba(226, 202, 157, 0.3)');
    ring.addColorStop(0.9, 'rgba(162, 132, 92, 0.12)');
    ring.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = ring;
    g.fillRect(0, 0, size, size);
  });
}

function makeAccretionTexture(): THREE.CanvasTexture {
  return canvasTexture(768, (g, size) => {
    const r = size / 2;
    // The ring geometry maps its inner edge to this fraction of the texture.
    const innerUv = DISK_INNER / DISK_OUTER;
    // Thin, blazing inner rim + hot body. The inner edge is where the disk is
    // brightest (the movie look); the outer disk fades into the void instead of
    // glowing evenly.
    const heat = g.createRadialGradient(r, r, 0, r, r, r);
    heat.addColorStop(0, 'rgba(0,0,0,0)');
    heat.addColorStop(Math.max(0, innerUv - 0.05), 'rgba(0,0,0,0)');
    heat.addColorStop(innerUv, 'rgba(255,252,238,0.98)');
    heat.addColorStop(innerUv + 0.035, 'rgba(255,208,120,0.92)');
    heat.addColorStop(innerUv + 0.15, 'rgba(255,120,46,0.7)');
    heat.addColorStop(0.55, 'rgba(226,82,42,0.34)');
    heat.addColorStop(0.74, 'rgba(150,46,42,0.14)');
    heat.addColorStop(0.92, 'rgba(120,40,42,0.06)');
    heat.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = heat;
    g.fillRect(0, 0, size, size);

    // Doppler beaming: one side of the disk moves toward the viewer and burns
    // brighter and warmer while the receding side dims. A soft wedge breaks the
    // radial symmetry so the disk reads one-sided instead of symmetric.
    const beam = g.createLinearGradient(r * 0.1, 0, r * 1.9, 0);
    beam.addColorStop(0, 'rgba(255,246,220,0.5)');
    beam.addColorStop(0.28, 'rgba(255,222,170,0.34)');
    beam.addColorStop(0.5, 'rgba(255,140,60,0.14)');
    beam.addColorStop(0.74, 'rgba(90,60,96,0.16)');
    beam.addColorStop(1, 'rgba(36,40,72,0.3)');
    g.fillStyle = beam;
    g.fillRect(0, 0, size, size);

    // Plasma filaments, densest near the inner rim, with per-streak brightness
    // that follows the same doppler asymmetry.
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 170; i++) {
      const t = (i % 85) / 85;
      const rr = r * (innerUv + 0.03 + t * (0.97 - innerUv));
      const start = (i * 2.399 + Math.sin(i * 1.7) * 0.6) % (Math.PI * 2);
      const arc = 0.12 + (i % 11) * 0.03;
      const side = Math.cos(start) > 0 ? 1 : 0.42;
      const bright = 0.5 + ((i * 37) % 19) / 26;
      g.strokeStyle = i % 5 === 0
        ? `rgba(255,248,226,${(0.55 * side * bright).toFixed(3)})`
        : `rgba(255,118,50,${(0.3 * side * bright).toFixed(3)})`;
      g.lineWidth = 0.6 + (i % 7) * 0.5;
      g.beginPath();
      g.arc(r, r, rr, start, start + arc);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  });
}

// Keep the horizon well outside the playable arena, but large enough to read as
// a destination rather than a small decorative planet. The near edge of the
// accretion disk still stays beyond ARENA_R.
const BLACK_HOLE_RADIUS = 300;

// Interstellar-style thin accretion disk, in units of the horizon radius. A
// sharp blazing inner rim feeding a compact filamented body reads as
// Gargantua's disk; the old full-radius glow read as a flat donut.
const DISK_INNER = 1.05;
const DISK_OUTER = 2.8;
const DISK_ECHO_INNER = 1.08;
const DISK_ECHO_OUTER = 2.35;

// Hardware gate for the cinematic / ultra black-hole extras: desktop pointer,
// a real (non-software) GPU and a large enough viewport. Which extras actually
// appear still depends on the quality tier.
function supportsCinematicBlackHole(ctx: RuntimeContext): boolean {
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  let softwareRenderer = false;
  try {
    const gl = ctx.renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = String(
      gl.getParameter(debugInfo?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) || '',
    );
    softwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererName);
  } catch {
    softwareRenderer = true;
  }
  return (
    !coarsePointer
    && !softwareRenderer
    && window.innerWidth >= 900
    && window.innerHeight >= 560
  );
}

function makeAccretionDisk(texture: THREE.Texture, echo = false): THREE.Mesh {
  const geometry = new THREE.RingGeometry(
    BLACK_HOLE_RADIUS * (echo ? DISK_ECHO_INNER : DISK_INNER),
    BLACK_HOLE_RADIUS * (echo ? DISK_ECHO_OUTER : DISK_OUTER),
    echo ? 80 : 112,
  );
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    color: echo ? 0xff6438 : 0xffd0a0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: echo ? 0.42 : 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const disk = new THREE.Mesh(geometry, material);
  if (echo) disk.rotation.set(Math.PI / 2 + 0.035, 0.08, 0);
  else disk.rotation.x = Math.PI / 2;
  return disk;
}

function makePlasmaOrbit(): THREE.Points {
  const plasmaCount = 220;
  const positions = new Float32Array(plasmaCount * 3);
  for (let i = 0; i < plasmaCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = rand(BLACK_HOLE_RADIUS * 1.32, BLACK_HOLE_RADIUS * 3.45);
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = rand(-BLACK_HOLE_RADIUS * 0.06, BLACK_HOLE_RADIUS * 0.06);
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      map: makeGlowTexture(),
      color: 0xffa15f,
      size: 9,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
}

// Stylized polar jets: a tapering tube lit by a procedural plasma shader
// (axial falloff, animated fbm filaments, gentle spiral) instead of a flat
// cone. Additive blending over the dark backdrop gives a soft volumetric core
// for free — the silhouette shows one shell, the centre shows front+back.
const JET_HEIGHT = BLACK_HOLE_RADIUS * 4.2;
const jetVertexShader = `
  uniform float uHeight;
  varying float vAxial;
  varying float vAngle;
  void main() {
    vAxial = clamp(position.y / uHeight, 0.0, 1.0);
    vAngle = atan(position.z, position.x);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const jetFragmentShader = `
  uniform float uTime;
  uniform float uIntensity;
  uniform float uHeight;
  varying float vAxial;
  varying float vAngle;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { s += a * noise(p); p *= 2.0; a *= 0.5; }
    return s;
  }
  void main() {
    // Bright at the disk, fading toward the tip; a short launch ramp just
    // above the horizon so the beam emerges smoothly instead of popping.
    float axial = pow(1.0 - vAxial, 1.4);
    float launch = smoothstep(0.0, 0.08, vAxial);
    float twist = vAngle + vAxial * 6.2831 * 0.9 - uTime * 0.6;
    float n = fbm(vec2(twist * 1.5, vAxial * 5.0 - uTime * 0.8));
    float filaments = 0.45 + 0.75 * n;
    float streak = 0.6 + 0.4 * sin(vAngle * 14.0 + vAxial * 10.0 + uTime * 1.5);
    float alpha = clamp(axial * launch * filaments * streak * uIntensity, 0.0, 1.0);
    vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(0.85, 0.92, 1.0), vAxial);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;
function createJetMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1 },
      uHeight: { value: JET_HEIGHT },
    },
    vertexShader: jetVertexShader,
    fragmentShader: jetFragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
}
function makeJetBeam(material: THREE.ShaderMaterial): THREE.Mesh {
  // Geometry spans y in [0, JET_HEIGHT] so the wide base sits at the horizon
  // and the beam tapers to a point far along the spin axis.
  const geo = new THREE.CylinderGeometry(
    BLACK_HOLE_RADIUS * 0.05, BLACK_HOLE_RADIUS * 0.22, JET_HEIGHT, 20, 28, true,
  );
  geo.translate(0, JET_HEIGHT / 2, 0);
  return new THREE.Mesh(geo, material);
}

function makeCinematicBlackHole(): {
  group: THREE.Group;
  jetMaterial: THREE.ShaderMaterial;
  jetUpper: THREE.Mesh;
  jetLower: THREE.Mesh;
} {
  const group = new THREE.Group();
  const additive = {
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  } as const;
  const hotCrescent = new THREE.Mesh(
    new THREE.TorusGeometry(BLACK_HOLE_RADIUS * 1.08, 9, 10, 128, Math.PI * 0.76),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8, opacity: 1, ...additive }),
  );
  hotCrescent.rotation.z = -0.34;
  const coolCrescent = new THREE.Mesh(
    new THREE.TorusGeometry(BLACK_HOLE_RADIUS * 1.14, 6, 8, 112, Math.PI * 0.62),
    new THREE.MeshBasicMaterial({ color: 0x72bfff, opacity: 0.48, ...additive }),
  );
  coolCrescent.rotation.z = Math.PI * 0.92;
  const lensHalo = new THREE.Mesh(
    new THREE.TorusGeometry(BLACK_HOLE_RADIUS * 1.48, 3.5, 6, 144),
    new THREE.MeshBasicMaterial({ color: 0xffb17a, opacity: 0.3, ...additive }),
  );

  // Two counter-polar beams sharing one shader material (orientation is just
  // a mesh flip; the shader reads local y, so both behave identically).
  const jetMaterial = createJetMaterial();
  const upperJet = makeJetBeam(jetMaterial);
  const lowerJet = makeJetBeam(jetMaterial);
  lowerJet.rotation.x = Math.PI; // mirror downward along the spin axis
  group.add(hotCrescent, coolCrescent, lensHalo, upperJet, lowerJet, makePlasmaOrbit());
  return { group, jetMaterial, jetUpper: upperJet, jetLower: lowerJet };
}

// Ultra-only black hole spectacle: a doppler hot spot slowly orbiting inside
// the disk plane and a faint gravity-well glow around the shadow. Both are
// cheap additive meshes that only exist on the ultra tier.
function makeUltraBlackHoleExtras(): THREE.Group {
  const group = new THREE.Group();
  const additive = {
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  } as const;

  // Doppler hot spot: a bright warm arc that orbits inside the disk plane
  // (rotation.x = PI/2, like the accretion disk) and reads as the blazing
  // plasma region approaching the viewer.
  const hotSpotMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8, opacity: 0.85, ...additive });
  const hotSpot = new THREE.Mesh(
    new THREE.TorusGeometry(BLACK_HOLE_RADIUS * 1.6, 7, 6, 96, Math.PI * 0.5),
    hotSpotMat,
  );
  hotSpot.rotation.x = Math.PI / 2;

  // Gravity-well glow: a wide soft halo that makes the lensed shadow read as a
  // deep well instead of a flat black disc.
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: 0xffa050,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(BLACK_HOLE_RADIUS * 5.2);

  group.add(hotSpot, glow);
  group.userData.hotSpot = hotSpot;
  group.userData.hotSpotMat = hotSpotMat;
  group.userData.glowMat = glowMat;
  return group;
}

interface Shard {
  line: THREE.LineSegments;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  bobPhase: number;
}

interface Asteroid {
  group: THREE.Group;
  scale: number;
  radius: number;
  hp: number;
  rotAxis: THREE.Vector3;
  rotSpeed: number;
  vel: THREE.Vector3;
  active: boolean;
  respawnT: number;
  hitCd: number;
}

interface GeoVariant {
  fill: THREE.BufferGeometry;
  edge: THREE.EdgesGeometry;
}

// Starfield dome, drifting dust (speed cue), nebula billboards, destructible
// wireframe asteroids and the arena boundary sphere.
export class Environment {
  ctx: RuntimeContext;
  stars!: THREE.Points;
  planet!: THREE.Group;
  planetGrid!: THREE.LineSegments;
  planetBody!: THREE.Mesh;
  planetBroadRing!: THREE.Mesh;
  planetBodyBasic!: THREE.MeshBasicMaterial;
  planetBodyLit!: THREE.MeshStandardMaterial;
  planetRingBasic!: THREE.MeshBasicMaterial;
  planetRingLit!: THREE.MeshStandardMaterial;
  saturnLight!: THREE.DirectionalLight;
  saturnLightingOn = false;
  blackHoleJetOn = false;
  blackHoleJetIntensity = 1;
  sun!: THREE.Group;
  sunGlareHalo!: THREE.Sprite;
  sunGlareStreak!: THREE.Sprite;
  sunWorldPos = new THREE.Vector3();
  dust!: THREE.Points;
  dustN!: number;
  dustBox!: number;
  shards!: Shard[];
  boundary!: THREE.LineSegments;
  asteroids!: Asteroid[];
  astFillMat!: THREE.MeshBasicMaterial;
  astLineMats!: THREE.LineBasicMaterial[];
  blackHole!: THREE.Group;
  chapterLandmarks: THREE.Group[] = [];
  activeLandmark: THREE.Group | null = null;
  landmarkAnchorChapter = -1;
  visualChapter = -1;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    const scene = ctx.scene;
    this.buildStarfield(scene);
    this.buildPlanet(scene);
    this.buildSun(scene);
    this.buildDust(scene);
    this.buildNebulas(scene);
    this.buildShards(scene);
    this.buildChapterLandmarks(scene);
    this.buildBoundary(scene);
    this.buildAsteroids(scene);
    this.buildBlackHole(scene);
    this.applyVisualChapter(0);
  }

  /* ---- chapter landmarks (visual only; shared collision arena stays intact) ----
   * Five or fewer wire objects are visible at once, so the six environments
   * read as distinct places without six collision maps or six texture packs. */
  buildChapterLandmarks(scene: THREE.Scene, requestedChapter = 0) {
    if (this.chapterLandmarks[requestedChapter]) return;
    const labels = [
      '潮甲礁门', '迁徙雁道', '星丝水母庭', '银鳍流环', '镜盾浮标场', '鲸骨熔炉带',
    ];
    const colors = [0xff6078, 0xffb35c, 0xff72d8, 0x7ceeff, 0xd69aff, 0xff8a42];

    const addWire = (
      group: THREE.Group,
      geometry: THREE.BufferGeometry,
      material: THREE.LineBasicMaterial,
      position: [number, number, number],
      rotation: [number, number, number] = [0, 0, 0],
      scale: [number, number, number] = [1, 1, 1],
    ) => {
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 18), material);
      wire.position.set(...position);
      wire.rotation.set(...rotation);
      wire.scale.set(...scale);
      group.add(wire);
    };
    const addPath = (
      group: THREE.Group,
      points: THREE.Vector3[],
      material: THREE.LineBasicMaterial,
    ) => {
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
    };

    const chapter = requestedChapter;
    {
      const group = new THREE.Group();
      const material = new THREE.LineBasicMaterial({
        color: colors[chapter],
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      group.name = `chapter-landmark-${chapter}`;
      group.userData.label = labels[chapter];
      group.userData.material = material;

      if (chapter === 0) {
        // Horseshoe-crab reef gates: broad armoured arches and a tail beacon.
        for (let i = -1; i <= 1; i++) {
          const points: THREE.Vector3[] = [];
          for (let step = 0; step <= 24; step++) {
            const angle = -Math.PI * 0.7 + (step / 24) * Math.PI * 1.4;
            points.push(new THREE.Vector3(
              i * 155 + Math.cos(angle) * 68,
              30 + Math.sin(angle) * 46,
              -260 - Math.abs(i) * 55 + Math.sin(angle * 2) * 10,
            ));
          }
          addPath(group, points, material);
        }
        addPath(group, [
          new THREE.Vector3(0, -35, -300),
          new THREE.Vector3(0, -35, -455),
          new THREE.Vector3(-8, -29, -438),
          new THREE.Vector3(0, -35, -455),
          new THREE.Vector3(8, -29, -438),
        ], material);
      } else if (chapter === 1) {
        // Goose migration lane: a sequence of giant luminous chevrons.
        for (let i = 0; i < 5; i++) {
          const z = -190 - i * 92;
          addWire(group, new THREE.ConeGeometry(54 + i * 5, 16, 3), material, [0, 28 + i * 9, z], [Math.PI / 2, 0, Math.PI]);
        }
      } else if (chapter === 2) {
        // Jellyfish garden: translucent-looking domes with long filament pylons.
        for (let i = -2; i <= 2; i++) {
          const x = i * 115;
          addWire(group, new THREE.SphereGeometry(34 + (i & 1) * 10, 10, 6), material, [x, 55 - Math.abs(i) * 10, -310 - Math.abs(i) * 35], [0, 0, 0], [1.2, 0.62, 1]);
          addWire(group, new THREE.CylinderGeometry(2, 6, 130, 5), material, [x, -35, -310 - Math.abs(i) * 35]);
        }
      } else if (chapter === 3) {
        // Tuna current tunnel: speed rings lead through a cold current.
        for (let i = 0; i < 5; i++) {
          addWire(group, new THREE.TorusGeometry(50 + i * 8, 3, 5, 28), material, [0, 10, -175 - i * 105], [0, 0, i * 0.16]);
        }
      } else if (chapter === 4) {
        // Sunfish mirror field: thin broad shields at alternating angles.
        for (let i = -2; i <= 2; i++) {
          addWire(group, new THREE.CylinderGeometry(46, 46, 3, 12), material, [i * 125, i % 2 ? 40 : -15, -310 - Math.abs(i) * 45], [Math.PI / 2, i * 0.28, 0]);
        }
      } else {
        // Whale graveyard / forge: rib rings around a distant hot core.
        for (let i = -2; i <= 2; i++) {
          addWire(group, new THREE.TorusGeometry(72 - Math.abs(i) * 8, 4, 5, 26, Math.PI * 1.25), material, [i * 85, 15, -335 - Math.abs(i) * 30], [0, 0, -0.64]);
        }
        addWire(group, new THREE.IcosahedronGeometry(35, 1), material, [0, 0, -470], [0.4, 0.2, 0], [1, 0.7, 1.4]);
      }
      group.visible = false;
      this.chapterLandmarks[chapter] = group;
      scene.add(group);
    }
  }

  /* ---- far starfield (40% concentrated in a tilted galaxy band) ---- */
  buildStarfield(scene: THREE.Scene) {
    const N = 3400;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const palette = [
      new THREE.Color(0xffffff), new THREE.Color(0xaaddff),
      new THREE.Color(0xffc8e8), new THREE.Color(0x88aaff),
      new THREE.Color(0x7fffd4),
    ];
    const bandNormal = new THREE.Vector3(0.35, 1, 0.2).normalize();
    const tmp = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const r = rand(3400, 4300);
      const inBand = i < N * 0.4;
      tmp.randomDirection();
      if (inBand) {
        // squash toward the band plane for a milky-way streak
        const d = tmp.dot(bandNormal);
        tmp.addScaledVector(bandNormal, -d * rand(0.82, 0.96)).normalize();
      }
      pos[i * 3] = tmp.x * r;
      pos[i * 3 + 1] = tmp.y * r;
      pos[i * 3 + 2] = tmp.z * r;
      const c = palette[randInt(0, palette.length - 1)].clone()
        .multiplyScalar(inBand ? rand(0.25, 0.75) : rand(0.35, 1.05));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 5.2, sizeAttenuation: false, vertexColors: true, map: makeGlowTexture(),
      fog: false, transparent: true, opacity: 0.82, depthWrite: false,
      alphaTest: 0.015, blending: THREE.AdditiveBlending,
    }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);
  }

  /* ---- holographic gas giant + rings ---- */
  buildPlanet(scene: THREE.Scene) {
    const planet = new THREE.Group();
    const R = 760;
    // lat/long neon graticule
    const verts: number[] = [];
    const ringPt = (rr: number, a: number, y: number): [number, number, number] => [Math.cos(a) * rr, y, Math.sin(a) * rr];
    for (let lat = 1; lat < 10; lat++) {
      const phi = (lat / 10) * Math.PI;
      const y = Math.cos(phi) * R;
      const rr = Math.sin(phi) * R;
      const SEG = 56;
      for (let s = 0; s < SEG; s++) {
        const a0 = (s / SEG) * Math.PI * 2, a1 = ((s + 1) / SEG) * Math.PI * 2;
        verts.push(...ringPt(rr, a0, y), ...ringPt(rr, a1, y));
      }
    }
    for (let lon = 0; lon < 12; lon++) {
      const a = (lon / 12) * Math.PI * 2;
      const SEG = 40;
      for (let s = 0; s < SEG; s++) {
        const p0 = (s / SEG) * Math.PI, p1 = ((s + 1) / SEG) * Math.PI;
        verts.push(
          Math.sin(p0) * Math.cos(a) * R, Math.cos(p0) * R, Math.sin(p0) * Math.sin(a) * R,
          Math.sin(p1) * Math.cos(a) * R, Math.cos(p1) * R, Math.sin(p1) * Math.sin(a) * R,
        );
      }
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    const grid = new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({
      color: 0x6b5836, transparent: true, opacity: 0.32, fog: false,
    }));
    // dark occluder sphere so the far side of the graticule is hidden
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(R * 0.995, 32, 20),
      new THREE.MeshBasicMaterial({ map: makeGasGiantTexture(), color: 0xfff1dc, fog: false }),
    );
    // atmosphere glow — kept faint and warm so Saturn recedes behind combat
    const atmo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: neon(0xb89254, 0.28),
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    }));
    atmo.scale.setScalar(R * 2.6);
    // planetary rings
    const ringGroup = new THREE.Group();
    const broadRings = new THREE.Mesh(
      new THREE.RingGeometry(R * 1.18, R * 1.96, 160),
      new THREE.MeshBasicMaterial({
        map: makePlanetRingTexture(),
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    broadRings.rotation.x = Math.PI / 2;
    ringGroup.add(broadRings);
    for (const [rr, hex, op] of [[R * 1.45, 0xe8c98a, 0.35], [R * 1.62, 0xd8a85a, 0.28], [R * 1.78, 0xe8c98a, 0.18], [R * 2.0, 0xf4e0b8, 0.3]] as Array<[number, number, number]>) {
      const rverts: number[] = [];
      const SEG = 96;
      for (let s = 0; s < SEG; s++) {
        const a0 = (s / SEG) * Math.PI * 2, a1 = ((s + 1) / SEG) * Math.PI * 2;
        rverts.push(Math.cos(a0) * rr, 0, Math.sin(a0) * rr, Math.cos(a1) * rr, 0, Math.sin(a1) * rr);
      }
      const rgeo = new THREE.BufferGeometry();
      rgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rverts), 3));
      ringGroup.add(new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({
        color: hex, transparent: true, opacity: op, fog: false,
      })));
    }
    ringGroup.rotation.set(0.466, 0, 0.13); // ~26.7° Saturn axial tilt
    planet.add(body, grid, atmo, ringGroup);
    // Cache body + main ring so the lighting toggle can swap materials without
    // rebuilding geometry. Lit variants use a sun-facing DirectionalLight.
    this.planetBody = body;
    this.planetBroadRing = broadRings;
    this.planetBodyBasic = body.material as THREE.MeshBasicMaterial;
    this.planetBodyLit = new THREE.MeshStandardMaterial({
      map: this.planetBodyBasic.map,
      color: 0xfff1dc,
      roughness: 0.92,
      metalness: 0,
      fog: false,
    });
    const ringBasic = broadRings.material as THREE.MeshBasicMaterial;
    this.planetRingBasic = ringBasic;
    this.planetRingLit = new THREE.MeshStandardMaterial({
      map: ringBasic.map,
      color: 0xffffff,
      transparent: true,
      opacity: ringBasic.opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      roughness: 0.8,
      metalness: 0,
      fog: false,
    });
    this.saturnLight = new THREE.DirectionalLight(0xfff0d8, 1.15);
    this.saturnLight.target = planet;
    planet.position.set(-2300, 750, -3100);
    planet.rotation.z = 0.2;
    scene.add(planet);
    this.planet = planet;
    this.planetGrid = grid;
  }

  /* ---- distant sun with halo ---- */
  buildSun(scene: THREE.Scene) {
    const sun = new THREE.Group();
    const core = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: neon(0xfff2d0, 2.6),
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    }));
    core.scale.setScalar(520);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: neon(0xff9a50, 0.5),
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    }));
    halo.scale.setScalar(1600);
    // Camera-facing lens-glare: a soft halo + an anamorphic streak that only
    // intensify when the player looks at the sun. Gated to the dark/霓虹 theme
    // (see update); kept additive + low-opacity so it never hides enemies/bullets.
    const glareHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: neon(0xfff0d8, 1.4),
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      transparent: true, opacity: 0,
    }));
    const glareStreak = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(), color: neon(0xffe6c0, 1.0),
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
      transparent: true, opacity: 0,
    }));
    glareStreak.scale.set(4200, 240, 1);
    sun.add(core, halo, glareHalo, glareStreak);
    sun.position.set(2900, 1100, 2100);
    scene.add(sun);
    this.sun = sun;
    this.sunGlareHalo = glareHalo;
    this.sunGlareStreak = glareStreak;
    this.sunWorldPos.set(2900, 1100, 2100);
  }

  /* ---- near dust (parallax / speed feel) ---- */
  buildDust(scene: THREE.Scene) {
    const N = 900;
    this.dustN = N;
    this.dustBox = 460;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) pos[i] = rand(-this.dustBox / 2, this.dustBox / 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 1.35, sizeAttenuation: true, color: 0x77bbee,
      fog: false, transparent: true, opacity: 0.5, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);
  }

  /* ---- nebula billboards ---- */
  buildNebulas(scene: THREE.Scene) {
    const colors = [
      ['#5a1a86', '#2a0a50'], ['#0e5a72', '#083048'], ['#7a1660', '#3a0a30'],
    ];
    for (let i = 0; i < 10; i++) {
      const [c1, c2] = colors[i % 3];
      const tex = this.makeNebulaTexture(c1, c2);
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: rand(0.2, 0.34),
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      });
      const spr = new THREE.Sprite(mat);
      const r = rand(2600, 3400);
      const u = rand(-0.75, 0.75);
      const ph = Math.random() * Math.PI * 2;
      const rxy = Math.sqrt(1 - u * u);
      spr.position.set(rxy * Math.cos(ph) * r, u * r, rxy * Math.sin(ph) * r);
      spr.scale.setScalar(rand(2400, 3800));
      scene.add(spr);
    }
  }

  /* ---- floating neon shards (ambient decoration) ---- */
  buildShards(scene: THREE.Scene) {
    this.shards = [];
    const shardGeos = [
      new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1, 0)),
      new THREE.EdgesGeometry(new THREE.TetrahedronGeometry(1.2)),
    ];
    const shardMats = [
      new THREE.LineBasicMaterial({ color: neon(0x00e8ff, 1.2), toneMapped: false, transparent: true, opacity: 0.8 }),
      new THREE.LineBasicMaterial({ color: neon(0xff40d0, 1.2), toneMapped: false, transparent: true, opacity: 0.8 }),
      new THREE.LineBasicMaterial({ color: neon(0x9040ff, 1.2), toneMapped: false, transparent: true, opacity: 0.8 }),
    ];
    for (let i = 0; i < 16; i++) {
      const line = new THREE.LineSegments(shardGeos[i % 2], shardMats[i % 3]);
      line.position.randomDirection().multiplyScalar(rand(200, ARENA_R * 0.9));
      line.scale.setScalar(rand(2, 6));
      scene.add(line);
      this.shards.push({
        line,
        rotAxis: new THREE.Vector3().randomDirection(),
        rotSpeed: rand(0.2, 0.9),
        bobPhase: rand(0, Math.PI * 2),
      });
    }
  }

  /* ---- arena boundary ---- */
  buildBoundary(scene: THREE.Scene) {
    const geo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(ARENA_R, 2));
    this.boundary = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: 0x1a5f8a, transparent: true, opacity: 0.1, fog: false,
    }));
    scene.add(this.boundary);
  }

  /* ---- asteroids ---- */
  buildAsteroids(scene: THREE.Scene) {
    this.asteroids = [];
    this.astFillMat = new THREE.MeshBasicMaterial({
      color: 0x04060c, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 1,
    });
    this.astLineMats = [
      new THREE.LineBasicMaterial({ color: 0x3a6fd8 }),
      new THREE.LineBasicMaterial({ color: 0x3ba8a0 }),
      new THREE.LineBasicMaterial({ color: 0x6a55c8 }),
    ];
    const geoVariants: GeoVariant[] = [];
    for (let v = 0; v < 4; v++) {
      const g = new THREE.IcosahedronGeometry(1, v % 2);
      const p = g.attributes.position;
      // displace radially for irregular rock silhouettes (weld by direction key
      // so shared corners move together)
      const seen: Record<string, number> = {};
      for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!(key in seen)) seen[key] = rand(0.72, 1.34);
        const k = seen[key];
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      geoVariants.push({ fill: g, edge: new THREE.EdgesGeometry(g, 1) });
    }
    for (let i = 0; i < 26; i++) {
      const v = geoVariants[i % 4];
      const group = new THREE.Group();
      group.add(new THREE.Mesh(v.fill, this.astFillMat), new THREE.LineSegments(v.edge, this.astLineMats[i % 3]));
      const a: Asteroid = {
        group,
        scale: 1, radius: 1, hp: 1,
        rotAxis: new THREE.Vector3().randomDirection(),
        rotSpeed: rand(0.05, 0.5),
        vel: new THREE.Vector3().randomDirection().multiplyScalar(rand(0.5, 2.5)),
        active: false,
        respawnT: 0,
        hitCd: 0,
      };
      scene.add(group);
      this.asteroids.push(a);
      this.spawnAsteroid(a, true);
    }
  }

  makeNebulaTexture(c1: string, c2: string): THREE.Texture {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 5; i++) {
      const x = rand(s * 0.25, s * 0.75), y = rand(s * 0.25, s * 0.75), r = rand(s * 0.2, s * 0.45);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, i % 2 ? c1 : c2);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55;
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  spawnAsteroid(a: Asteroid, initial = false) {
    const p = this.ctx.player ? this.ctx.player.pos : TMP.v1.set(0, 0, 0);
    let ok = false;
    for (let tries = 0; tries < 12 && !ok; tries++) {
      TMP.v2.randomDirection().multiplyScalar(rand(150, ARENA_R * 0.85));
      if (TMP.v2.distanceTo(p) > 220) ok = true;
    }
    a.group.position.copy(TMP.v2);
    a.scale = rand(5, 21);
    a.group.scale.setScalar(a.scale);
    a.radius = a.scale * 1.15;
    a.hp = a.scale * 2.4;
    a.active = true;
    a.group.visible = true;
    if (initial) a.respawnT = 0;
  }

  damageAsteroid(a: Asteroid, dmg: number, hitPos: THREE.Vector3 | THREE.Vector3) {
    if (!a.active) return;
    a.hp -= dmg;
    this.ctx.fx.sparks(hitPos || a.group.position, 0x88aaff, 4);
    if (a.hp <= 0) {
      a.active = false;
      a.group.visible = false;
      a.respawnT = rand(7, 14);
      this.ctx.fx.explode(a.group.position, 0x6688dd, Math.min(1.6, a.scale / 10));
      this.ctx.audio.explosion(a.scale > 13 ? 0.6 : 0.1);
      this.ctx.game.addScore(25);
      if (Math.random() < 0.16) this.ctx.enemies.spawnPowerup(a.group.position);
    }
  }

  /* ---- background black hole.
   * The mesh supplies a convincing silhouette even on low quality; high
   * quality layers the depth-aware screen-space lensing pass on top. ---- */
  buildBlackHole(scene: THREE.Scene) {
    const hole = new THREE.Group();
    // A closer, slightly more central composition lets the disk become one of
    // the arena's landmarks while keeping its entire luminous edge behind play.
    hole.position.set(1850, 420, -2450);
    hole.rotation.set(0.32, 0.19, -0.035);

    // event horizon: pure black, occludes the starfield behind it. The solid
    // black sphere is what reads as "the hole" — keep it opaque and depth-writing
    // so the lensing mask treats it as the boundary, not a backdrop.
    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(BLACK_HOLE_RADIUS, 48, 28),
      new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }),
    );

    // Hot, filamented disk. The texture contains hundreds of short orbiting
    // light streaks so it reads as turbulent plasma instead of a flat ring.
    const accretionTexture = makeAccretionTexture();
    const disk = makeAccretionDisk(accretionTexture);
    // A second, slightly misaligned layer gives the disk depth and asymmetric
    // hot/cold sides without an extra full-screen pass.
    const diskEcho = makeAccretionDisk(accretionTexture, true);
    // Photon ring and lensed caps: the caps mimic light from the far side of
    // the disk wrapping over and under the event horizon.
    // The ring is a crisp bright line hugging the shadow (Gargantua's
    // signature), backed by a soft halo instead of one wide glow.
    const photonMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e2, side: THREE.DoubleSide,
      transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const photon = new THREE.Mesh(
      new THREE.RingGeometry(BLACK_HOLE_RADIUS * 1.02, BLACK_HOLE_RADIUS * 1.07, 128),
      photonMat,
    );
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffc07a, side: THREE.DoubleSide,
      transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const photonHalo = new THREE.Mesh(
      new THREE.RingGeometry(BLACK_HOLE_RADIUS * 1.07, BLACK_HOLE_RADIUS * 1.34, 96),
      haloMat,
    );
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xffc47a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const upperArc = new THREE.Mesh(
      new THREE.TorusGeometry(BLACK_HOLE_RADIUS * 1.28, 9, 7, 72, Math.PI * 0.96),
      arcMat,
    );
    upperArc.position.y = BLACK_HOLE_RADIUS * 0.56;
    upperArc.rotation.z = Math.PI * 0.04;
    const lowerArc = upperArc.clone();
    lowerArc.position.y = -BLACK_HOLE_RADIUS * 0.56;
    lowerArc.rotation.z = Math.PI * 1.04;

    hole.add(
      horizon,
      disk,
      diskEcho,
      photon,
      photonHalo,
      upperArc,
      lowerArc,
    );

    // 大视口增加多普勒亮弧、远侧回声和喷流。软件渲染与手机跳过这些
    // 透明叠层，继续使用上面的主吸积盘、光子环和上下引力弧。
    // 高画质桌面拿到整套电影级叠层；极高画质在其上再叠加旋转热斑与引力辉光。
    let cinematicGroup: THREE.Group | null = null;
    let jetMaterial: THREE.ShaderMaterial | null = null;
    let jetUpper: THREE.Mesh | null = null;
    let jetLower: THREE.Mesh | null = null;
    let ultraGroup: THREE.Group | null = null;
    if (supportsCinematicBlackHole(this.ctx)) {
      if (this.ctx.settings.quality !== 'low') {
        const cinematic = makeCinematicBlackHole();
        cinematicGroup = cinematic.group;
        jetMaterial = cinematic.jetMaterial;
        jetUpper = cinematic.jetUpper;
        jetLower = cinematic.jetLower;
        hole.add(cinematicGroup);
      }
      if (this.ctx.settings.quality === 'ultra') {
        ultraGroup = makeUltraBlackHoleExtras();
        hole.add(ultraGroup);
      }
    }

    hole.userData.spin = 0.06;
    hole.userData.horizonRadius = BLACK_HOLE_RADIUS;
    hole.userData.disk = disk;
    hole.userData.diskEcho = diskEcho;
    hole.userData.photonMat = photonMat;
    hole.userData.haloMat = haloMat;
    hole.userData.arcMat = arcMat;
    hole.userData.cinematicGroup = cinematicGroup;
    hole.userData.jetMaterial = jetMaterial;
    hole.userData.jetUpper = jetUpper;
    hole.userData.jetLower = jetLower;
    hole.userData.ultraGroup = ultraGroup;
    this.blackHole = hole;
    scene.add(hole);
  }

  applyVisualChapter(wave: number) {
    const chapter = Math.floor(Math.max(0, wave - 1) / 5) % VISUAL_CHAPTERS.length;
    if (chapter === this.visualChapter) return;
    this.visualChapter = chapter;
    this.buildChapterLandmarks(this.ctx.scene, chapter);
    const palette = VISUAL_CHAPTERS[chapter];
    (this.dust.material as THREE.PointsMaterial).color.setHex(palette.dust);
    (this.boundary.material as THREE.LineBasicMaterial).color.setHex(palette.boundary);
    (this.planetGrid.material as THREE.LineBasicMaterial).color.setHex(palette.grid);
    this.astLineMats.forEach((material, index) => {
      material.color.setHex(palette.rocks[index % palette.rocks.length]);
    });
    this.chapterLandmarks.forEach((landmark, index) => {
      landmark.visible = index === chapter;
    });
    this.activeLandmark = this.chapterLandmarks[chapter] ?? null;
    this.landmarkAnchorChapter = -1;

    // Later chapters pull the black hole forward visually while the planet
    // recedes. Geometry positions and collision rules remain unchanged.
    this.blackHole.scale.setScalar(1 + chapter * 0.035);
    this.planet.scale.setScalar(1 - chapter * 0.025);
    this.blackHole.userData.visualChapter = chapter;
  }

  updateDust(pp: THREE.Vector3) {
    const dp = this.dust.geometry.attributes.position;
    const arr = dp.array as Float32Array;
    const B = this.dustBox, H = B / 2;
    for (let i = 0; i < this.dustN; i++) {
      const x = arr[i * 3] - pp.x, y = arr[i * 3 + 1] - pp.y, z = arr[i * 3 + 2] - pp.z;
      if (x > H) arr[i * 3] -= B; else if (x < -H) arr[i * 3] += B;
      if (y > H) arr[i * 3 + 1] -= B; else if (y < -H) arr[i * 3 + 1] += B;
      if (z > H) arr[i * 3 + 2] -= B; else if (z < -H) arr[i * 3 + 2] += B;
    }
    dp.needsUpdate = true;
  }

  updateAsteroids(player: RuntimeContext['player'], pp: THREE.Vector3, dt: number) {
    for (const a of this.asteroids) {
      if (!a.active) {
        a.respawnT -= dt;
        if (a.respawnT <= 0) this.spawnAsteroid(a);
        continue;
      }
      a.hitCd -= dt;
      a.group.position.addScaledVector(a.vel, dt);
      a.group.rotateOnAxis(a.rotAxis, a.rotSpeed * dt);
      if (a.group.position.length() > ARENA_R) {
        a.vel.reflect(TMP.v1.copy(a.group.position).normalize());
      }
      // player collision
      if (!player.dead && a.hitCd <= 0) {
        const d = a.group.position.distanceTo(pp);
        if (d < a.radius + 2.6) {
          a.hitCd = 0.8;
          TMP.v1.copy(pp).sub(a.group.position).normalize();
          player.vel.addScaledVector(TMP.v1, 46);
          player.takeDamage(10, 'collision', a.group.position);
          this.damageAsteroid(a, 26, pp);
        }
      }
    }
  }

  updateBoundary(player: RuntimeContext['player'], pp: THREE.Vector3, dt: number, time: number) {
    const distFromCenter = pp.length();
    const near = distFromCenter > ARENA_R * 0.86;
    (this.boundary.material as THREE.LineBasicMaterial).opacity = near ? 0.12 + 0.28 * (0.5 + 0.5 * Math.sin(time * 6)) : 0.1;
    this.ctx.hud.setWarning(distFromCenter > ARENA_R * 0.92 && !player.dead);
    if (distFromCenter > ARENA_R) {
      TMP.v1.copy(pp).normalize();
      player.vel.addScaledVector(TMP.v1, -70 * dt * (distFromCenter - ARENA_R));
      if (distFromCenter > ARENA_R * 1.15) {
        pp.setLength(ARENA_R * 1.15);
      }
    }
  }

  updateBlackHole(dt: number, time: number) {
    const disk = this.blackHole.userData.disk as THREE.Mesh;
    const diskEcho = this.blackHole.userData.diskEcho as THREE.Mesh;
    disk.rotation.z += dt * (this.blackHole.userData.spin as number);
    diskEcho.rotation.z -= dt * (this.blackHole.userData.spin as number) * 0.55;
    const cinematicGroup = this.blackHole.userData.cinematicGroup as THREE.Group | null;
    if (cinematicGroup) {
      cinematicGroup.visible = this.ctx.settings.quality !== 'low';
      if (cinematicGroup.visible) {
        cinematicGroup.rotation.y += dt * 0.012;
        // Stylized jets are gated by the independent blackHoleJet effect; the
        // shared shader animates plasma over time and scales by intensity.
        const jetOn = this.blackHoleJetOn;
        const jetMaterial = this.blackHole.userData.jetMaterial as THREE.ShaderMaterial | null;
        const jetUpper = this.blackHole.userData.jetUpper as THREE.Mesh | null;
        const jetLower = this.blackHole.userData.jetLower as THREE.Mesh | null;
        if (jetMaterial) {
          jetMaterial.uniforms.uTime.value = time;
          jetMaterial.uniforms.uIntensity.value = this.blackHoleJetIntensity;
        }
        if (jetUpper) jetUpper.visible = jetOn;
        if (jetLower) jetLower.visible = jetOn;
      }
    }
    // Ultra-only spectacle: a doppler hot spot orbits inside the disk plane and
    // the gravity-well glow breathes. Scalar-only, no allocation.
    const ultraGroup = this.blackHole.userData.ultraGroup as THREE.Group | null;
    if (ultraGroup) {
      ultraGroup.visible = this.ctx.settings.quality === 'ultra';
      if (ultraGroup.visible) {
        const hotSpot = ultraGroup.userData.hotSpot as THREE.Mesh;
        hotSpot.rotation.z += dt * 0.15;
        const hotSpotMat = ultraGroup.userData.hotSpotMat as THREE.MeshBasicMaterial;
        hotSpotMat.opacity = 0.72 + 0.14 * (0.5 + 0.5 * Math.sin(time * 2.4));
        const glowMat = ultraGroup.userData.glowMat as THREE.SpriteMaterial;
        glowMat.opacity = 0.13 + 0.05 * (0.5 + 0.5 * Math.sin(time * 0.7));
      }
    }
    // Live plasma shimmer: the photon ring, halo and lensed arcs breathe subtly
    // so the disk never reads as a static decal. Scalar-only, no allocation.
    const photonMat = this.blackHole.userData.photonMat as THREE.MeshBasicMaterial;
    photonMat.opacity = 0.9 + 0.07 * (0.5 + 0.5 * Math.sin(time * 1.6));
    const haloMat = this.blackHole.userData.haloMat as THREE.MeshBasicMaterial;
    haloMat.opacity = 0.18 + 0.07 * (0.5 + 0.5 * Math.sin(time * 1.1 + 0.8));
    const arcMat = this.blackHole.userData.arcMat as THREE.MeshBasicMaterial;
    arcMat.opacity = 0.82 + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.2 + 1.3));
    // project the hole to screen UV and feed the lensing pass (no-op unless high quality)
    _v.copy(this.blackHole.position).project(this.ctx.camera);
    const u = _v.x * 0.5 + 0.5;
    const v = _v.y * 0.5 + 0.5;
    // NDC depth [-1,1] -> depth-texture space [0,1] for the foreground mask.
    const holeDepth = _v.z * 0.5 + 0.5;
    // Apparent screen radius of the event horizon from the
    // camera, converted to UV, so the warp hugs the hole, not the whole screen.
    const cam = this.ctx.camera;
    const dist = cam.position.distanceTo(this.blackHole.position);
    const horizonR = this.blackHole.userData.horizonRadius as number;
    const screenRadius = (horizonR / Math.max(dist, 1)) / Math.tan((cam.fov * Math.PI) / 360) * 0.5;
    this.ctx.pipeline.setLensTarget(u, v, holeDepth, screenRadius);
  }

  updateShards(dt: number, time: number) {
    for (const s of this.shards) {
      s.line.rotateOnAxis(s.rotAxis, s.rotSpeed * dt);
      s.line.position.y += Math.sin(time * 0.5 + s.bobPhase) * dt * 1.5;
    }
  }

  update(dt: number, time: number) {
    const player = this.ctx.player;
    const pp = player.pos;
    this.applyVisualChapter(this.ctx.enemies?.wave ?? 0);
    if (this.activeLandmark) {
      if (this.landmarkAnchorChapter !== this.visualChapter) {
        this.activeLandmark.position.copy(pp);
        this.landmarkAnchorChapter = this.visualChapter;
      }
      this.activeLandmark.rotation.y += dt * 0.004;
      const material = this.activeLandmark.userData.material as THREE.LineBasicMaterial | undefined;
      if (material) material.opacity = 0.27 + 0.09 * Math.sin(time * 0.45);
    }
    this.updateDust(pp);
    this.updateAsteroids(player, pp, dt);
    this.updateBoundary(player, pp, dt, time);

    this.stars.rotation.y += dt * 0.0035;
    this.planet.rotation.y += dt * 0.011;
    (this.planetGrid.material as THREE.LineBasicMaterial).opacity = 0.24 + 0.1 * Math.sin(time * 0.7);
    this.updateSunGlare();
    this.setSaturnLighting(this.ctx.settings.effects.saturnLighting);
    this.updateBlackHole(dt, time);
    this.updateShards(dt, time);
  }

  // Soft lens-glare that grows as the camera points at the sun, and only in the
  // dark 霓虹 theme (the light 纯白 theme uses the ink pass instead). Additive
  // and low-opacity, so enemies and bullets stay readable. Gated on the
  // independent sunGlare effect so players can dial it down or off.
  private updateSunGlare() {
    const fx = this.ctx.settings.effects;
    const glareOn = this.ctx.settings.theme === 'dark' && fx.sunGlare && this.sunGlareHalo;
    if (!glareOn) {
      if (this.sunGlareHalo) this.sunGlareHalo.visible = false;
      if (this.sunGlareStreak) this.sunGlareStreak.visible = false;
      return;
    }
    const intensity = fx.sunGlareIntensity;
    this.ctx.camera.getWorldDirection(_camDir);
    _toSun.copy(this.sunWorldPos).sub(this.ctx.camera.getWorldPosition(_camPos)).normalize();
    const facing = _camDir.dot(_toSun);
    const t = THREE.MathUtils.clamp((facing - 0.35) / 0.45, 0, 1);
    const e = t * t * (3 - 2 * t); // smoothstep
    const haloMat = this.sunGlareHalo.material as THREE.SpriteMaterial;
    const streakMat = this.sunGlareStreak.material as THREE.SpriteMaterial;
    // 强度收敛过曝：暗色主题下原 glare 偏亮，低强度更贴近“低画质太阳”的观感。
    haloMat.opacity = e * 0.6 * intensity;
    streakMat.opacity = e * 0.45 * intensity;
    this.sunGlareHalo.scale.setScalar((1800 + e * 1600) * (0.6 + 0.4 * intensity));
    const on = e > 0.001 && intensity > 0.001;
    this.sunGlareHalo.visible = on;
    this.sunGlareStreak.visible = on;
  }

  // Toggle Saturn's lit look: swap the body + broad ring between the always-on
  // MeshBasicMaterial (unlit, matches the neon theme) and a MeshStandardMaterial
  // lit by a sun-facing DirectionalLight. No geometry is rebuilt — only the
  // cached material references are swapped. Driven live from settings.effects.
  setSaturnLighting(on: boolean) {
    if (on === this.saturnLightingOn) return;
    this.saturnLightingOn = on;
    const body = this.planetBody;
    const ring = this.planetBroadRing;
    if (!body || !ring || !this.saturnLight) return;
    if (on) {
      body.material = this.planetBodyLit;
      ring.material = this.planetRingLit;
      // Aim the key light from the sun's side so the camera-facing disc and the
      // rings catch a warm terminator instead of flattening to a plain texture.
      _saturnDir.copy(this.sunWorldPos).sub(this.planet.position).normalize();
      this.saturnLight.position.copy(this.planet.position).addScaledVector(_saturnDir, 1000);
      this.ctx.scene.add(this.saturnLight);
    } else {
      body.material = this.planetBodyBasic;
      ring.material = this.planetRingBasic;
      this.ctx.scene.remove(this.saturnLight);
    }
  }

  // Independent black-hole jet gate + strength. The shader beams are parented
  // to the cinematic group (desktop / non-low only); this just records intent
  // and intensity — updateBlackHole applies visibility + uIntensity each frame.
  setBlackHoleJet(on: boolean, intensity = this.blackHoleJetIntensity) {
    this.blackHoleJetOn = on;
    this.blackHoleJetIntensity = clampEffectIntensity(intensity);
  }

  reset() {
    for (const a of this.asteroids) this.spawnAsteroid(a, true);
  }
}

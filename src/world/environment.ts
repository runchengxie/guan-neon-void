import * as THREE from 'three';
import bands from '../art/bands.webp';
import basalt from '../art/basalt.webp';
import dustLane from '../art/dust-lane.webp';
import plating from '../art/gantry.webp';
import { clampEffectIntensity } from '../core/settings.js';
import { makeGlowTexture, neon, rand, randInt, TMP } from '../core/utils.js';
import { isSoftwareRenderer } from '../rendering/renderer-info.js';
import type { RuntimeContext } from '../types/runtime.js';
import { buildPort, orbitalDetail } from '../ui/departure.js';
import { createChapterScenery, createScenerySurface } from './chapter-scenery.js';
import { createPlanetSurface } from './planet.js';
import { createSectorField } from './sector-field.js';

const ARENA_R = 1200;

const _v = new THREE.Vector3(); // scratch for black-hole screen projection
const _camDir = new THREE.Vector3(); // scratch for sun-glare facing test
const _toSun = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _saturnDir = new THREE.Vector3(); // scratch for the sun-facing Saturn light

// Fixed sky positions keep each arena recognizable as the pilot turns.
const SKY_POSITIONS = [
  { planet: [-2300, 750, -3100], hole: [1430, 680, -2630] },
  { planet: [-740, 1190, -3110], hole: [2190, -770, -2230] },
  { planet: [2280, -650, -3110], hole: [-1140, 1040, -2780] },
  { planet: [-2340, -920, -2870], hole: [1100, 1380, -2660] },
  { planet: [1530, 1330, -3180], hole: [-1590, -720, -2630] },
  { planet: [-2580, -1130, -2820], hole: [710, 1090, -2670] },
] as const;

const VISUAL_CHAPTERS = [
  { dust: 0x77bbee, boundary: 0x1a5f8a, rocks: [0x3a6fd8, 0x3ba8a0, 0x6a55c8] },
  { dust: 0xffc080, boundary: 0xb45a3a, rocks: [0xc06b40, 0x9b7a45, 0x8e4d78] },
  { dust: 0xff9ed8, boundary: 0x8b397d, rocks: [0xa83d91, 0x6855c8, 0x3f8a9d] },
  { dust: 0xb8f5ff, boundary: 0x4b9fb8, rocks: [0x70d5ef, 0x8bbaf2, 0x9b83db] },
  { dust: 0xd9a4ff, boundary: 0x8348aa, rocks: [0xb36de0, 0x5c75d8, 0xd061a9] },
  { dust: 0xffaa62, boundary: 0xa24c2a, rocks: [0xe36b36, 0xb34d38, 0x8d4c72] },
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
    heat.addColorStop(innerUv + 0.025, 'rgba(255,242,206,0.98)');
    heat.addColorStop(0.46, 'rgba(255,188,95,0.88)');
    heat.addColorStop(0.5, 'rgba(247,103,42,0.42)');
    heat.addColorStop(0.53, 'rgba(255,178,87,0.8)');
    heat.addColorStop(0.62, 'rgba(242,98,37,0.52)');
    heat.addColorStop(0.74, 'rgba(198,63,27,0.28)');
    heat.addColorStop(0.92, 'rgba(156,40,32,0.06)');
    heat.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = heat;
    g.fillRect(0, 0, size, size);

    // The texture rotates with the gas. The Doppler gradient stays on the mesh.
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 360; i++) {
      const t = (i % 180) / 180;
      const rr = r * (innerUv + 0.012 + t * (0.98 - innerUv));
      const start = (i * 2.399 + Math.sin(i * 1.7) * 0.6) % (Math.PI * 2);
      const arc = 0.1 + (i % 11) * 0.048;
      const fade = 1 - t * t;
      const bright = 0.5 + ((i * 37) % 19) / 26;
      g.strokeStyle = i % 5 === 0
        ? `rgba(255,248,226,${(0.55 * fade * bright).toFixed(3)})`
        : `rgba(255,118,50,${(0.3 * fade * bright).toFixed(3)})`;
      g.lineWidth = 0.6 + (i % 7) * 0.28;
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
  return (
    !coarsePointer
    && !isSoftwareRenderer(ctx.renderer)
    && window.innerWidth >= 900
    && window.innerHeight >= 560
  );
}

function tintAccretion(geometry: THREE.RingGeometry, brightness = 1) {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const approach = 0.5 - 0.5 * x / Math.hypot(x, position.getY(i));
    colors[i * 3] = brightness * (0.57 + approach);
    colors[i * 3 + 1] = brightness * (0.21 + 1.14 * approach);
    colors[i * 3 + 2] = brightness * (0.07 + 1.33 * approach * approach);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

// Reuse the disk's radial UVs for both images of its far side. Compress the
// outer edge vertically so the arcs taper into the disk near its equator.
function makeLensedArc(material: THREE.MeshBasicMaterial, upper: boolean) {
  const geometry = new THREE.RingGeometry(DISK_INNER, DISK_OUTER, 96, 1, upper ? 0 : Math.PI, Math.PI);
  tintAccretion(geometry, upper ? 1 : 0.52);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const radius = Math.hypot(x, y);
    const t = (radius - DISK_INNER) / (DISK_OUTER - DISK_INNER);
    const height = 1.08 + t * (upper ? 1.15 : 0.55);
    position.setXYZ(i, x * BLACK_HOLE_RADIUS, y / radius * height * BLACK_HOLE_RADIUS, 0);
  }
  return new THREE.Mesh(geometry, material);
}

function makeAccretionDisk(texture: THREE.Texture, echo = false): THREE.Mesh {
  const geometry = new THREE.RingGeometry(
    BLACK_HOLE_RADIUS * (echo ? DISK_ECHO_INNER : DISK_INNER),
    BLACK_HOLE_RADIUS * (echo ? DISK_ECHO_OUTER : DISK_OUTER),
    echo ? 80 : 112,
  );
  tintAccretion(geometry);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    color: echo ? 0xff6438 : 0xffffff,
    forceSinglePass: true,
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

// Starfield dome, drifting dust (speed cue), a distant dust lane, destructible
// asteroids and the arena boundary sphere.
export class Environment {
  ctx: RuntimeContext;
  stars!: THREE.Points;
  planet!: THREE.Group;
  private nebula!: THREE.Mesh;
  planetSurface!: ReturnType<typeof createPlanetSurface>;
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
  boundary!: THREE.LineSegments;
  asteroids!: Asteroid[];
  astSurfaces!: THREE.MeshBasicMaterial[];
  blackHole!: THREE.Group;
  private scenery: THREE.Group[] = [];
  private stone: THREE.Texture;
  private plates: THREE.Texture;
  visualChapter = -1;
  private port: ReturnType<typeof buildPort>;
  private readonly field: ReturnType<typeof createSectorField>;
  private readonly software: boolean;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.software = isSoftwareRenderer(ctx.renderer);
    const scene = ctx.scene;
    this.buildStarfield(scene);
    this.buildPlanet(scene);
    this.buildSun(scene);
    this.buildDust(scene);
    this.buildNebulas(scene);
    this.buildBoundary(scene);
    this.stone = new THREE.TextureLoader().load(basalt);
    this.stone.wrapS = this.stone.wrapT = THREE.MirroredRepeatWrapping;
    this.buildAsteroids(scene);
    this.buildBlackHole(scene);
    this.plates = new THREE.TextureLoader().load(plating);
    this.plates.colorSpace = THREE.SRGBColorSpace;
    this.plates.wrapS = this.plates.wrapT = THREE.RepeatWrapping;
    this.plates.anisotropy = 2;
    this.port = buildPort(scene, this.plates);
    this.field = createSectorField(scene);
    this.applyVisualChapter(0);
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
      const r = rand(6900, 7100);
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
    const points = this.stars.material as THREE.PointsMaterial;
    points.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `
        float magnitude = max(color.r, max(color.g, color.b));
        gl_PointSize *= .36 + 1.05 * magnitude * magnitude;
        #include <fog_vertex>
      `);
    };
    this.stars.renderOrder = -1;
    this.stars.frustumCulled = false;
    scene.add(this.stars);
  }

  /* ---- gas giant + rings ---- */
  buildPlanet(scene: THREE.Scene) {
    const planet = new THREE.Group();
    const R = 760;
    const map = new THREE.TextureLoader().load(bands);
    map.colorSpace = THREE.SRGBColorSpace;
    this.planetSurface = createPlanetSurface(R * 0.995, map);
    planet.add(this.planetSurface.body, this.planetSurface.rings);
    planet.position.fromArray(SKY_POSITIONS[0].planet);
    scene.add(planet);
    this.planet = planet;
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
      size: 1.6, sizeAttenuation: true, color: 0x77bbee, map: makeGlowTexture(32),
      fog: false, transparent: true, opacity: 0.5, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);
  }

  // One distant shell keeps the dust lane behind planets, rings and ships.
  buildNebulas(scene: THREE.Scene) {
    const map = new THREE.TextureLoader().load(dustLane);
    map.colorSpace = THREE.SRGBColorSpace;
    this.nebula = new THREE.Mesh(
      new THREE.SphereGeometry(7350, 48, 28),
      new THREE.MeshBasicMaterial({
        map, fog: false, side: THREE.BackSide, depthWrite: false,
        transparent: true, blending: THREE.AdditiveBlending,
      }),
    );
    this.nebula.renderOrder = -2;
    scene.add(this.nebula);
  }

  /* ---- arena boundary ---- */
  buildBoundary(scene: THREE.Scene) {
    const geo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(ARENA_R, 2));
    this.boundary = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: 0x1a5f8a, transparent: true, opacity: 0.1, fog: false,
    }));
    this.boundary.visible = false;
    scene.add(this.boundary);
  }

  /* ---- asteroids ---- */
  buildAsteroids(scene: THREE.Scene) {
    this.asteroids = [];
    this.astSurfaces = VISUAL_CHAPTERS[0].rocks.map(() => createScenerySurface(true, this.stone));
    const geoVariants: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 4; v++) {
      const g = new THREE.IcosahedronGeometry(1, 1 + v % 2);
      const p = g.attributes.position;
      const albedo = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
      // displace radially for irregular rock silhouettes (weld by direction key
      // so shared corners move together)
      const seen: Record<string, number> = {};
      for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!(key in seen)) seen[key] = rand(0.91, 1.15);
        const k = seen[key];
        albedo.setXYZ(i, k * k, k * k, k * k);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      g.setAttribute('color', albedo);
      g.computeVertexNormals();
      const normals = g.getAttribute('normal');
      const n = new THREE.Vector3();
      const radial = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        n.fromBufferAttribute(normals, i).lerp(radial.fromBufferAttribute(p, i), 0.28).normalize();
        normals.setXYZ(i, n.x, n.y, n.z);
      }
      geoVariants.push(g);
    }
    for (let i = 0; i < 26; i++) {
      const v = geoVariants[i % 4];
      const group = new THREE.Group();
      group.add(new THREE.Mesh(v, this.astSurfaces[i % 3]));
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

  damageAsteroid(a: Asteroid, dmg: number, hitPos: THREE.Vector3) {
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
   * quality retains the mesh. Ultra adds lensing on hardware WebGL. ---- */
  buildBlackHole(scene: THREE.Scene) {
    const hole = new THREE.Group();
    // A closer, slightly more central composition lets the disk become one of
    // the arena's landmarks while keeping its entire luminous edge behind play.
    hole.position.fromArray(SKY_POSITIONS[0].hole);
    this.orientBlackHole(hole);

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
    accretionTexture.center.set(0.5, 0.5);
    const disk = makeAccretionDisk(accretionTexture);
    // A second, slightly misaligned layer gives the disk depth and asymmetric
    // hot/cold sides without an extra full-screen pass.
    const diskEcho = makeAccretionDisk(accretionTexture, true);
    // Photon ring and lensed caps: the caps mimic light from the far side of
    // the disk wrapping over and under the event horizon.
    const photonMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e2,
      transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const photon = new THREE.Mesh(
      new THREE.RingGeometry(BLACK_HOLE_RADIUS * 1.018, BLACK_HOLE_RADIUS * 1.048, 128),
      photonMat,
    );
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffad55, map: accretionTexture,
      transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    const haloGeometry = new THREE.RingGeometry(BLACK_HOLE_RADIUS * 1.048, BLACK_HOLE_RADIUS * 1.34, 96);
    // Remap the compressed halo to sample the complete radial glow.
    const haloUv = haloGeometry.getAttribute('uv');
    for (let i = 0; i < haloUv.count / 2; i++) {
      const angle = i * Math.PI * 2 / 96;
      const uvRadius = 0.5 * DISK_INNER / DISK_OUTER;
      haloUv.setXY(i, 0.5 + Math.cos(angle) * uvRadius, 0.5 + Math.sin(angle) * uvRadius);
    }
    const photonHalo = new THREE.Mesh(haloGeometry, haloMat);
    const arcMat = new THREE.MeshBasicMaterial({
      map: accretionTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    const upperArc = makeLensedArc(arcMat, true);
    const lowerArc = makeLensedArc(arcMat, false);

    hole.add(
      horizon,
      disk,
      diskEcho,
      photon,
      photonHalo,
      upperArc,
      lowerArc,
    );

    hole.userData.spin = 0.06;
    hole.userData.horizonRadius = BLACK_HOLE_RADIUS;
    hole.userData.accretionTexture = accretionTexture;
    hole.userData.photonMat = photonMat;
    hole.userData.haloMat = haloMat;
    hole.userData.arcMat = arcMat;
    this.blackHole = hole;
    this.syncBlackHoleQuality();
    scene.add(hole);
  }

  // Build optional meshes on first use. Reuse them on later quality switches.
  syncBlackHoleQuality() {
    const data = this.blackHole.userData;
    const quality = this.ctx.settings.quality;
    const cinematic = this.supportsJets();
    const ultra = cinematic && quality === 'ultra';
    if (cinematic && !data.cinematicGroup) {
      const { group, jetMaterial, jetUpper, jetLower } = makeCinematicBlackHole();
      Object.assign(data, { cinematicGroup: group, jetMaterial, jetUpper, jetLower });
      this.blackHole.add(group);
    }
    if (ultra && !data.ultraGroup) {
      data.ultraGroup = makeUltraBlackHoleExtras();
      this.blackHole.add(data.ultraGroup);
    }
    if (data.cinematicGroup) data.cinematicGroup.visible = cinematic;
    if (data.ultraGroup) data.ultraGroup.visible = ultra;
  }

  applyVisualChapter(wave: number) {
    const chapter = Math.floor(Math.max(0, wave - 1) / 5) % VISUAL_CHAPTERS.length;
    if (chapter === this.visualChapter) return;
    this.visualChapter = chapter;
    if (!this.scenery[chapter]) {
      this.scenery[chapter] = createChapterScenery(chapter, this.stone, this.plates);
      this.ctx.scene.add(this.scenery[chapter]);
    }
    this.scenery.forEach((group, i) => { group.visible = i === chapter; });
    const sky = SKY_POSITIONS[chapter];
    this.planet.position.fromArray(sky.planet);
    this.blackHole.position.fromArray(sky.hole);
    this.setPlanetChapter(chapter);
    const palette = VISUAL_CHAPTERS[chapter];
    (this.dust.material as THREE.PointsMaterial).color.setHex(palette.dust);
    (this.boundary.material as THREE.LineBasicMaterial).color.setHex(palette.boundary);
    this.nebula.rotation.set(0.12, Math.PI / 2 + chapter * 0.36, -0.38 + chapter * 0.21, 'YXZ');
    this.astSurfaces.forEach((material, index) => {
      material.color.setHex(palette.rocks[index]).multiplyScalar(0.16).addScalar(0.22);
    });
    // Later chapters pull the black hole forward visually while the planet
    // recedes. The flight envelope itself stays fixed.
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
    this.boundary.visible = near;
    if (near) (this.boundary.material as THREE.LineBasicMaterial).opacity = 0.12 + 0.28 * (0.5 + 0.5 * Math.sin(time * 6));
    this.ctx.hud.setWarning(distFromCenter > ARENA_R * 0.92 && !player.dead);
    if (distFromCenter > ARENA_R) {
      TMP.v1.copy(pp).normalize();
      player.vel.addScaledVector(TMP.v1, -70 * dt * (distFromCenter - ARENA_R));
      if (distFromCenter > ARENA_R * 1.15) {
        pp.setLength(ARENA_R * 1.15);
      }
    }
  }

  private orientBlackHole(hole: THREE.Group) {
    // Align the optical axis with the observer as the ship moves off centre.
    hole.lookAt(this.ctx.camera.position);
    hole.rotateZ(-0.12);
    hole.rotateX(0.16);
  }

  updateBlackHole(dt: number, time: number) {
    this.orientBlackHole(this.blackHole);
    const plasma = this.blackHole.userData.accretionTexture as THREE.Texture;
    plasma.rotation += dt * (this.blackHole.userData.spin as number);
    const cinematicGroup = this.blackHole.userData.cinematicGroup as THREE.Group | null;
    if (cinematicGroup?.visible) {
      cinematicGroup.rotation.y += dt * 0.012;
      const jetMaterial = this.blackHole.userData.jetMaterial as THREE.ShaderMaterial;
      jetMaterial.uniforms.uTime.value = time;
      jetMaterial.uniforms.uIntensity.value = this.blackHoleJetIntensity;
      this.blackHole.userData.jetUpper.visible = this.blackHoleJetOn;
      this.blackHole.userData.jetLower.visible = this.blackHoleJetOn;
    }
    // Ultra-only spectacle: a doppler hot spot orbits inside the disk plane and
    // the gravity-well glow breathes. Scalar-only, no allocation.
    const ultraGroup = this.blackHole.userData.ultraGroup as THREE.Group | null;
    if (ultraGroup?.visible) {
      const hotSpot = ultraGroup.userData.hotSpot as THREE.Mesh;
      hotSpot.rotation.z += dt * 0.15;
      const hotSpotMat = ultraGroup.userData.hotSpotMat as THREE.MeshBasicMaterial;
      hotSpotMat.opacity = 0.72 + 0.14 * (0.5 + 0.5 * Math.sin(time * 2.4));
      const glowMat = ultraGroup.userData.glowMat as THREE.SpriteMaterial;
      glowMat.opacity = 0.13 + 0.05 * (0.5 + 0.5 * Math.sin(time * 0.7));
    }
    // Live plasma shimmer: the photon ring, halo and lensed arcs breathe subtly
    // so the disk never reads as a static decal. Scalar-only, no allocation.
    const photonMat = this.blackHole.userData.photonMat as THREE.MeshBasicMaterial;
    photonMat.opacity = 0.9 + 0.07 * (0.5 + 0.5 * Math.sin(time * 1.6));
    const haloMat = this.blackHole.userData.haloMat as THREE.MeshBasicMaterial;
    haloMat.opacity = 0.18 + 0.07 * (0.5 + 0.5 * Math.sin(time * 1.1 + 0.8));
    const arcMat = this.blackHole.userData.arcMat as THREE.MeshBasicMaterial;
    arcMat.opacity = 0.82 + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.2 + 1.3));
  }

  // Three updates the view matrix just before calling scene.onBeforeRender.
  projectBlackHole() {
    const cam = this.ctx.camera;
    _v.copy(this.blackHole.position).applyMatrix4(cam.matrixWorldInverse);
    const viewDepth = -_v.z;
    _v.applyMatrix4(cam.projectionMatrix);
    const u = _v.x * 0.5 + 0.5;
    const v = _v.y * 0.5 + 0.5;
    // NDC depth [-1,1] -> depth-texture space [0,1] for the foreground mask.
    const holeDepth = _v.z * 0.5 + 0.5;
    // Apparent screen radius of the event horizon from the
    // camera, converted to UV, so the warp hugs the hole, not the whole screen.
    const horizonR = (this.blackHole.userData.horizonRadius as number) * this.blackHole.scale.x;
    const screenRadius = horizonR * cam.projectionMatrix.elements[5] * 0.5 / Math.max(viewDepth, 1);
    this.ctx.pipeline.setLensTarget(u, v, holeDepth, screenRadius);
  }


  update(dt: number, time: number) {
    const player = this.ctx.player;
    const pp = player.pos;
    // The wave counter still points to the previous boss during a chapter jump.
    const enemies = this.ctx.enemies;
    const next = enemies?.state === 'intermission' && enemies.wave < VISUAL_CHAPTERS.length * 5;
    this.applyVisualChapter((enemies?.wave ?? 0) + (next ? 1 : 0));
    this.updateDust(pp);
    this.updateAsteroids(player, pp, dt);
    this.updateBoundary(player, pp, dt, time);
    this.field.update(this.ctx, dt);

    this.stars.rotation.y += dt * 0.0035;
    this.planetSurface.body.rotation.y += dt * 0.011;
    this.syncBackdrop(dt);
    this.setSaturnLighting(this.ctx.settings.effects.saturnLighting);
    this.updateBlackHole(dt, time);
  }

  get supportOrigin() {
    return this.port.supportOrigin;
  }

  supportsJets() {
    return this.ctx.settings.quality !== 'low' && supportsCinematicBlackHole(this.ctx);
  }

  // Settings stay interactive while flight and collision updates are paused.
  syncBackdrop(dt = 0) {
    // Avoid an extra full-screen blend and launch geometry on CPU WebGL.
    this.nebula.visible = orbitalDetail(this.ctx.settings, this.software);
    this.port.update(this.ctx, dt, this.nebula.visible);
    this.updateSunGlare();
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

  setPlanetChapter(index: number) {
    const sun = this.saturnLightingOn ? _saturnDir.subVectors(this.sunWorldPos, this.planet.position) : null;
    this.planetSurface.setChapter(index, this.planet, sun);
  }

  setSaturnLighting(on: boolean) {
    if (on === this.saturnLightingOn) return;
    this.saturnLightingOn = on;
    this.planetSurface.setLight(on ? _saturnDir.subVectors(this.sunWorldPos, this.planet.position) : null);
  }

  // Independent black-hole jet gate + strength. The shader beams are parented
  // to the cinematic group (desktop / non-low only); this just records intent
  // and intensity — updateBlackHole applies visibility + uIntensity each frame.
  setBlackHoleJet(on: boolean, intensity = this.blackHoleJetIntensity) {
    this.blackHoleJetOn = on;
    this.blackHoleJetIntensity = clampEffectIntensity(intensity);
  }

  reset(startWave = 1) {
    // The first frame can be delayed while shaders compile. A pilot choosing
    // a later chapter must never see the previous sector during that wait.
    this.applyVisualChapter(startWave);
    this.port.reset();
    this.field.reset();
    for (const a of this.asteroids) this.spawnAsteroid(a, true);
  }
}

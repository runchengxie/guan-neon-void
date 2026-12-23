import * as THREE from 'three';
import { clamp, makeGlowTexture, makeRingTexture, rand, TMP } from '../core/utils.js';
import type { RuntimeContext } from '../types/runtime.js';
import { SupportFire, type SupportKind } from './support-fire.js';

const MAX_PARTICLES = 6000;

interface EmitOptions {
  pos: THREE.Vector3;
  vel?: THREE.Vector3 | null;
  spread?: number;
  count?: number;
  color?: number[];
  life?: number;
  lifeJitter?: number;
  size?: number;
  sizeJitter?: number;
  drag?: number;
}

interface SpriteOptions {
  pos: THREE.Vector3;
  hex: number;
  s0: number;
  s1: number;
  life: number;
  ring: boolean;
  opacity?: number;
}

interface SpriteSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  ring: boolean;
  life: number;
  maxLife: number;
  s0: number;
  s1: number;
  active: boolean;
  baseOpacity: number;
}

// One CPU-simulated Points cloud for every spark/explosion/trail particle in the
// game (single draw call), plus a small pool of additive sprites for flashes and
// shockwave rings.
export class Effects {
  private battery?: SupportFire;
  ctx: RuntimeContext;
  n: number;
  pos: Float32Array;
  col: Float32Array;
  size: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  drag: Float32Array;
  baseCol: Float32Array;
  points: THREE.Points;
  glowTex: THREE.Texture;
  ringTex: THREE.Texture;
  sprites: SpriteSlot[];
  novaMesh: THREE.LineSegments;
  novaT: number;
  novaPos!: THREE.Vector3;
  trauma: number;
  shakeEuler: THREE.Euler;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    const scene = ctx.scene;

    /* ---- particle cloud ---- */
    this.n = 0;
    this.pos = new Float32Array(MAX_PARTICLES * 3);
    this.col = new Float32Array(MAX_PARTICLES * 4);
    this.size = new Float32Array(MAX_PARTICLES);
    this.vel = new Float32Array(MAX_PARTICLES * 3);
    this.life = new Float32Array(MAX_PARTICLES);
    this.maxLife = new Float32Array(MAX_PARTICLES);
    this.drag = new Float32Array(MAX_PARTICLES);
    this.baseCol = new Float32Array(MAX_PARTICLES * 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));

    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: makeGlowTexture(64) } },
      vertexShader: /* glsl */`
        attribute float aSize;
        attribute vec4 aColor;
        varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (240.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uTex;
        varying vec4 vColor;
        void main() {
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(vColor.rgb, vColor.a) * t;
        }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);

    /* ---- sprite pool (flashes + rings) ---- */
    this.glowTex = makeGlowTexture();
    this.ringTex = makeRingTexture();
    this.sprites = [];
    for (let i = 0; i < 20; i++) {
      const mat2 = new THREE.SpriteMaterial({
        map: i < 10 ? this.glowTex : this.ringTex,
        color: 0xffffff,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        transparent: true,
      });
      const s = new THREE.Sprite(mat2);
      s.visible = false;
      scene.add(s);
      this.sprites.push({ sprite: s, mat: mat2, ring: i >= 10, life: 0, maxLife: 1, s0: 1, s1: 2, active: false, baseOpacity: 1 });
    }

    /* ---- nova shockwave ---- */
    const novaGeo = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1));
    this.novaMesh = new THREE.LineSegments(novaGeo, new THREE.LineBasicMaterial({
      color: new THREE.Color(0x00f6ff).multiplyScalar(2.4),
      toneMapped: false,
      transparent: true,
      opacity: 1,
    }));
    this.novaMesh.visible = false;
    scene.add(this.novaMesh);
    this.novaT = -1;

    /* ---- screen shake ---- */
    this.trauma = 0;
    this.shakeEuler = new THREE.Euler();
  }

  /* ---------- particles ---------- */
  emit({ pos, vel = null, spread = 10, count = 10, color = [1, 1, 1], life = 0.7, lifeJitter = 0.5, size = 3, sizeJitter = 0.5, drag = 1.5 }: EmitOptions) {
    for (let k = 0; k < count; k++) {
      if (this.n >= MAX_PARTICLES) {
        this.ctx.metrics?.recordPoolMiss('particles');
        return;
      }
      const i = this.n++;
      this.pos[i * 3] = pos.x;
      this.pos[i * 3 + 1] = pos.y;
      this.pos[i * 3 + 2] = pos.z;
      // random direction on sphere
      const u = Math.random() * 2 - 1;
      const ph = Math.random() * Math.PI * 2;
      const rxy = Math.sqrt(1 - u * u);
      const sp = spread * rand(0.2, 1);
      this.vel[i * 3] = rxy * Math.cos(ph) * sp + (vel ? vel.x : 0);
      this.vel[i * 3 + 1] = rxy * Math.sin(ph) * sp + (vel ? vel.y : 0);
      this.vel[i * 3 + 2] = u * sp + (vel ? vel.z : 0);
      const lf = life * rand(1 - lifeJitter, 1 + lifeJitter * 0.6);
      this.life[i] = lf;
      this.maxLife[i] = lf;
      this.drag[i] = drag;
      const cj = rand(0.7, 1.3);
      this.baseCol[i * 3] = color[0] * cj;
      this.baseCol[i * 3 + 1] = color[1] * cj;
      this.baseCol[i * 3 + 2] = color[2] * cj;
      this.size[i] = size * rand(1 - sizeJitter, 1 + sizeJitter);
    }
  }

  /* composite effects */
  explode(pos: THREE.Vector3, hex: number, power = 1) {
    const c = TMP.c1.setHex(hex);
    this.emit({ pos, spread: 26 * power, count: Math.floor(26 * power), color: [c.r * 2.5, c.g * 2.5, c.b * 2.5], life: 0.7, size: 3.4 * power, drag: 2.2 });
    this.emit({ pos, spread: 12 * power, count: Math.floor(10 * power), color: [3, 3, 3], life: 0.35, size: 2.6 * power, drag: 2 });
    this.flash(pos, hex, 9 * power);
    this.ring(pos, hex, 3 * power, 26 * power);
    const d = pos.distanceTo(this.ctx.player.pos);
    this.shake(clamp(0.45 * power * (1 - d / 300), 0, 0.5));
  }

  sparks(pos: THREE.Vector3, hex: number, count = 6) {
    const c = TMP.c1.setHex(hex);
    this.emit({ pos, spread: 16, count, color: [c.r * 2.6, c.g * 2.6, c.b * 2.6], life: 0.3, size: 2, drag: 3 });
  }

  trail(pos: THREE.Vector3, vel: THREE.Vector3, hex: number, size = 1.6, life = 0.4) {
    const c = TMP.c1.setHex(hex);
    this.emit({ pos, vel, spread: 1.5, count: 1, color: [c.r * 1.8, c.g * 1.8, c.b * 1.8], life, size, drag: 1.2 });
  }

  flash(pos: THREE.Vector3, hex: number, scale: number) {
    this.spawnSprite({ pos, hex, s0: scale * 0.4, s1: scale, life: 0.18, ring: false, opacity: 0.95 });
  }

  ring(pos: THREE.Vector3, hex: number, s0: number, s1: number, life = 0.45) {
    this.spawnSprite({ pos, hex, s0, s1, life, ring: true, opacity: 0.85 });
  }

  spawnSprite({ pos, hex, s0, s1, life, ring, opacity = 1 }: SpriteOptions) {
    let slot: SpriteSlot | null = null;
    for (const s of this.sprites) {
      if (!s.active && s.ring === ring) { slot = s; break; }
    }
    if (!slot) return;
    slot.active = true;
    slot.sprite.visible = true;
    slot.sprite.position.copy(pos);
    slot.mat.color.setHex(hex).multiplyScalar(1.8);
    slot.life = life;
    slot.maxLife = life;
    slot.s0 = s0;
    slot.s1 = s1;
    slot.baseOpacity = opacity;
  }

  nova(pos: THREE.Vector3) {
    this.novaT = 0;
    this.novaPos = pos.clone();
    this.novaMesh.visible = true;
    this.novaMesh.position.copy(pos);
    this.flash(pos, 0x00f6ff, 60);
    this.ring(pos, 0x00f6ff, 6, 130, 0.8);
    this.emit({ pos, spread: 150, count: 160, color: [0.4, 3, 3.6], life: 0.9, size: 3.2, drag: 1.4 });
    this.shake(0.55);
  }

  supportFire(kind: SupportKind, target: THREE.Vector3) {
    this.battery ??= new SupportFire(this.ctx.scene);
    this.battery.fire(kind, this.ctx.env.supportOrigin, target, this);
  }

  shake(amount: number) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  update(dt: number, time: number) {
    this.battery?.update(dt);
    /* particles */
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove with last
        n--;
        if (i !== n) {
          this.pos[i * 3] = this.pos[n * 3]; this.pos[i * 3 + 1] = this.pos[n * 3 + 1]; this.pos[i * 3 + 2] = this.pos[n * 3 + 2];
          this.vel[i * 3] = this.vel[n * 3]; this.vel[i * 3 + 1] = this.vel[n * 3 + 1]; this.vel[i * 3 + 2] = this.vel[n * 3 + 2];
          this.life[i] = this.life[n]; this.maxLife[i] = this.maxLife[n]; this.drag[i] = this.drag[n];
          this.size[i] = this.size[n];
          this.baseCol[i * 3] = this.baseCol[n * 3]; this.baseCol[i * 3 + 1] = this.baseCol[n * 3 + 1]; this.baseCol[i * 3 + 2] = this.baseCol[n * 3 + 2];
        }
        i--;
        continue;
      }
      const dragF = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= dragF; this.vel[i * 3 + 1] *= dragF; this.vel[i * 3 + 2] *= dragF;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const a = this.life[i] / this.maxLife[i];
      const aa = a * a;
      this.col[i * 4] = this.baseCol[i * 3];
      this.col[i * 4 + 1] = this.baseCol[i * 3 + 1];
      this.col[i * 4 + 2] = this.baseCol[i * 3 + 2];
      this.col[i * 4 + 3] = aa;
    }
    this.n = n;
    const geo = this.points.geometry;
    geo.setDrawRange(0, n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;

    /* sprites */
    for (const s of this.sprites) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const sc = s.s0 + (s.s1 - s.s0) * (1 - (1 - t) * (1 - t));
      s.sprite.scale.setScalar(sc);
      s.mat.opacity = s.baseOpacity * (1 - t) * (1 - t);
    }

    /* nova */
    if (this.novaT >= 0) {
      this.novaT += dt;
      const T_END = 0.85;
      if (this.novaT >= T_END) {
        this.novaT = -1;
        this.novaMesh.visible = false;
      } else {
        const t = this.novaT / T_END;
        const e = 1 - (1 - t) * (1 - t) * (1 - t);
        this.novaMesh.scale.setScalar(4 + e * 240);
        (this.novaMesh.material as THREE.LineBasicMaterial).opacity = 1 - t;
      }
    }

    /* shake */
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const a = this.trauma * this.trauma * 0.05;
    this.shakeEuler.set(
      Math.sin(time * 61) * a,
      Math.sin(time * 53 + 1.3) * a,
      Math.sin(time * 47 + 2.6) * a * 0.7,
    );
  }

  reset() {
    this.battery?.reset();
    this.n = 0;
    this.points.geometry.setDrawRange(0, 0);
    for (const s of this.sprites) { s.active = false; s.sprite.visible = false; }
    this.novaT = -1;
    this.novaMesh.visible = false;
    this.trauma = 0;
  }
}

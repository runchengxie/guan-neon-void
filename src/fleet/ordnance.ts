import * as THREE from 'three';
import type { Shot } from './contract.js';

const durations = { laser: 0.16, bullet: 0.19, missile: 0.48, rail: 0.3, main: 0.42, emp: 0.8, blast: 0.35 };
const max = 1024;

// A single additive batch draws the contrails, muzzle flashes, energy fields,
// impacts and range markers. Quad coordinates are in simulation units.
export class Ordnance {
  private readonly params = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly batch: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('params', this.params);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec2 params;
        varying vec2 q, fx;
        varying vec3 tint;
        void main(){
          q=uv*2.-1.;
          fx=params;
          tint=instanceColor;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 q,fx;
        varying vec3 tint;
        void main(){
          float r=length(q);
          float alpha=1.;
          float core=0.;
          if(fx.x<.5){
            alpha=pow(max(1.-r,0.),3.);
            core=exp(-r*16.);
          } else if(fx.x<1.5){
            float dist=abs(q.y);
            alpha=exp(-5.*dist)*(1.-smoothstep(.93,1.,abs(q.x)));
            core=alpha*exp(-dist*18.);
          } else if(fx.x<4.5){
            float delta=abs(r-.9);
            float w=max(.01,fwidth(r));
            alpha=(1.-smoothstep(.0,w,delta))*.83+.19*exp(-delta*25.);
            if(fx.x>1.5 && fx.x<2.5) alpha+=.14*pow(min(1.,r/.9),5.)*step(r,.9);
            if(fx.x>2.5) {
              float a=atan(q.y,q.x);
              float num=fx.x>3.5 ? 4. : 72.;
              alpha*=smoothstep(-.15,.03,cos(num*a));
            }
          } else if(fx.x<5.5){
            float a=atan(q.y,q.x);
            float sparks=pow(max(0.,cos(19.*a+2.*sin(9.*a))),18.);
            alpha=pow(max(0.,1.-r),2.)*(1.+4.*sparks);
            core=exp(-7.*r);
          }
          gl_FragColor=vec4((tint*alpha+core*.65)*fx.y,1.);
        }`,
    });
    this.batch = new THREE.InstancedMesh(geometry, material, max);
    this.batch.setColorAt(0, this.color);
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.batch.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.params.setUsage(THREE.DynamicDrawUsage);
    this.batch.frustumCulled = false;
    scene.add(this.batch);
  }

  begin() {
    this.batch.count = 0;
  }

  level = 0;

  draw(x: number, y: number, w: number, h: number, angle: number, hex: number, mode: number, opacity: number, rise = 0) {
    if (this.batch.count >= max || opacity <= 0 || w <= 0 || h <= 0) return;
    const i = this.batch.count++;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    this.matrix.set(w * c, h * s, 0, x, -w * s, h * c, 0, -y, rise, 0, 1, this.level, 0, 0, 0, 1);
    this.batch.setMatrixAt(i, this.matrix);
    this.batch.setColorAt(i, this.color.setHex(hex, THREE.LinearSRGBColorSpace));
    this.params.setXY(i, mode, opacity);
  }

  glow(x: number, y: number, d: number, color: number, intensity: number) {
    this.draw(x, y, d, d, 0, color, 0, intensity);
  }

  pulse(x: number, y: number, d: number, color: number, intensity: number) {
    this.draw(x, y, d, d, 0, color, 2, intensity);
  }

  shot(shot: Shot) {
    const { kind, x, y, tx, ty, enemy } = shot;
    const rise = shot.tz - shot.z;
    this.level = shot.tz;
    const fade = Math.min(1, shot.life / durations[kind]);
    const t = 1 - fade;
    if (kind === 'emp') {
      this.pulse(x, y, 240 * t, 0x54f6ff, 1);
      this.pulse(x, y, 190 * t, 0x699fff, fade);
    } else if (kind === 'blast') {
      this.draw(tx, ty, 9 + 28 * t, 9 + 28 * t, tx, 0xff7a23, 5, 2 * fade);
      this.pulse(tx, ty, 4 + 19 * t, 0xffb046, fade);
      this.glow(tx, ty, 15, 0xff6831, fade * fade);
    } else if (kind === 'bullet' || kind === 'missile') {
      const missile = kind === 'missile';
      const dx = tx - x,
        dy = ty - y;
      const u = Math.min(1, t * 1.3);
      const px = x + dx * u,
        py = y + dy * u;
      const tint = enemy ? 0xff3931 : missile ? 0xffb538 : 0x59dbff;
      this.level = shot.z + rise * u / 2;
      this.draw(
        x + dx * u * 0.5,
        y + dy * u * 0.5,
        Math.hypot(dx, dy) * u,
        missile ? 2.6 : 1.5,
        Math.atan2(dy, dx),
        tint,
        1,
        fade * 0.54, rise * u,
      );
      this.level = shot.z + rise * u;
      this.glow(px, py, missile ? 6 : 4, tint, Math.min(1, fade * 6) * 1.5);
    } else {
      const main = kind === 'main';
      const tint = main ? 0x7afcff : enemy ? 0xff3459 : 0x25dbff;
      this.level = shot.z + rise / 2;
      this.draw(
        (x + tx) / 2,
        (y + ty) / 2,
        Math.hypot(tx - x, ty - y),
        main ? 10 : kind === 'rail' ? 4 : 2,
        Math.atan2(ty - y, tx - x),
        tint,
        1,
        fade * 1.65, rise,
      );
      this.level = shot.tz;
      this.glow(tx, ty, main ? 27 : 7, tint, fade * 1.7);

      if (main) this.pulse(tx, ty, 29 * Math.sqrt(t), tint, fade);
      this.level = shot.z;
      this.glow(x, y, main ? 17 : 6, tint, fade);
    }
  }

  end() {
    this.batch.instanceMatrix.needsUpdate = true;
    this.batch.instanceColor!.needsUpdate = true;
    this.params.needsUpdate = true;
  }

  dispose() {
    this.batch.dispose();
    this.batch.geometry.dispose();
    this.batch.material.dispose();
  }
}

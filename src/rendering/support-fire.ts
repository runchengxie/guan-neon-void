import * as THREE from 'three';
import type { Effects } from './effects.js';

const rounds = {
  raid: { color: 0xff684b, duration: 0.4, width: 0.004 },
  intercept: { color: 0x56ffc2, duration: 0.13, width: 0.0024 },
  gun: { color: 0xffb861, duration: 0.15, width: 0.0026 },
  barrage: { color: 0xff9338, duration: 0.24, width: 0.004 },
  laser: { color: 0x51deff, duration: 0.19, width: 0.006 },
  missile: { color: 0xffdb8d, duration: 0.16, width: 0.003 },
};
export type SupportKind = keyof typeof rounds;
const capacity = 32;

function stream() {
  return new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    .setUsage(THREE.DynamicDrawUsage);
}

// Camera-facing ribbons. Scale the cross section with depth so a 2 km beam
// stays thin at the impact point. Fade out before crossing the cockpit.
function batteryMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute vec4 muzzle, impact, tint;
      varying vec2 along;
      varying vec4 light;
      varying float depth;
      void main() {
        vec3 a = (viewMatrix * vec4(muzzle.xyz,1.)).xyz;
        vec3 b = (viewMatrix * vec4(impact.xyz,1.)).xyz;
        vec2 axis = a.xy*b.z - b.xy*a.z;
        vec2 side = vec2(-axis.y,axis.x) / max(length(axis),.001);
        vec3 p = mix(a,b,position.x);
        p.xy += side * position.y * clamp(-p.z,140.,1800.) * muzzle.w;
        gl_Position = projectionMatrix * vec4(p,1.);
        along = vec2(position.x,position.y);
        depth = -p.z;
        light = tint;
      }`,
    fragmentShader: `
      varying vec2 along;
      varying vec4 light;
      varying float depth;
      void main(){
        float core = max(0.,1.-abs(along.y));
        float falloff = core*core*(.6+.4*along.x);
        gl_FragColor = vec4(light.rgb + .44*pow(core,8.),falloff * light.a * smoothstep(12.,70.,depth));
        #include <colorspace_fragment>
      }`,
  });
}

export class SupportFire {
  private readonly muzzle = stream();
  private readonly impact = stream();
  private readonly tint = stream();
  private readonly slots = Array.from({ length: capacity }, () => ({
    a: new THREE.Vector3(), b: new THREE.Vector3(), life: 0, kind: 'gun' as SupportKind,
  }));
  private readonly color = new THREE.Color();
  private readonly start = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0,-1,0, 1,-1,0, 1,1,0, 0,1,0], 3));
    geo.setIndex([0,1,2, 0,2,3]);
    geo.setAttribute('muzzle', this.muzzle);
    geo.setAttribute('impact', this.impact);
    geo.setAttribute('tint', this.tint);
    this.mesh = new THREE.Mesh(geo, batteryMaterial());
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.reset();
  }

  private trace(kind: SupportKind, origin: THREE.Vector3, target: THREE.Vector3) {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % capacity;
    slot.kind = kind;
    slot.life = rounds[kind].duration;
    slot.a.copy(origin);
    slot.b.copy(target);
    return slot.b;
  }

  fire(kind: SupportKind, origin: THREE.Vector3, target: THREE.Vector3, fx: Pick<Effects,'flash'|'sparks'>) {
    if (kind === 'raid') {
      this.trace(kind, target, origin);
      fx.flash(origin, rounds.raid.color, 85);
      return;
    }
    const end = this.trace(kind, origin, target);
    const color = rounds[kind].color;
    if (kind === 'missile') {
      // The projectile pool owns the actual guided flight beyond the launch rail.
      end.lerpVectors(origin,target,0.055);
    } else {
      fx.sparks(target,color,kind === 'intercept' ? 9 : 4);
    }
    if (kind === 'barrage') {
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        const edge = this.trace(kind, origin, target);
        edge.x += 64 * Math.cos(angle);
        edge.z += 64 * Math.sin(angle);
        fx.sparks(edge, color, 2);
      }
    }
    fx.flash(origin,color,52);
  }

  update(dt: number) {
    let n = 0;
    for (const slot of this.slots) {
      if (slot.life <= 0) continue;
      const { duration, color, width } = rounds[slot.kind];
      const fade = slot.life / duration;
      const beam = slot.kind === 'laser' || slot.kind === 'intercept';
      const travel = beam ? 1 : Math.min(1,(1-fade)*2 + .27);
      this.start.lerpVectors(slot.a,slot.b,beam ? 0 : Math.max(0,travel-.38));
      this.end.lerpVectors(slot.a,slot.b,travel);
      this.muzzle.setXYZW(n,this.start.x,this.start.y,this.start.z,width);
      this.impact.setXYZW(n,this.end.x,this.end.y,this.end.z,1);
      this.color.setHex(color);
      this.tint.setXYZW(n,this.color.r,this.color.g,this.color.b,fade*.83);
      n++;
      slot.life -= dt;
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n) this.muzzle.needsUpdate = this.impact.needsUpdate = this.tint.needsUpdate = true;
  }

  reset() {
    for (const slot of this.slots) slot.life = 0;
    this.mesh.geometry.instanceCount = 0;
    this.mesh.visible = false;
    this.cursor = 0;
  }
}

// The scene stays linear until the last draw. Apply lensing, the renderer's
// tone mapping and optional paper conversion in one trip to the canvas.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { qualityProfile } from '../core/settings.js';
import type { Settings } from '../types/settings.js';
import { attachViewportResize, viewSize } from '../ui/viewport.js';
import { isSoftwareRenderer } from './renderer-info.js';

const MAX_POST_PIXELS = 2560 * 1600;
const MIN_POST_PIXELS = 1600 * 900;
const MAX_SOFTWARE_INK_PIXELS = 1280 * 720;
const MIN_SOFTWARE_INK_PIXELS = 960 * 540;

const DisplayShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null },
    tBloom: { value: null as THREE.Texture | null },
    useBloom: { value: false },
    center: { value: new THREE.Vector2(0.5, 0.5) },
    holeDepth: { value: 0 },
    radius: { value: 0 },
    aspect: { value: 1 },
    useInk: { value: false },
    // The ink mix runs after the scene has been converted to display sRGB.
    paper: { value: new THREE.Color(0xf3f1ea).convertLinearToSRGB() },
    ink: { value: new THREE.Color(0x121519).convertLinearToSRGB() },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform sampler2D tBloom;
    uniform bool useBloom;
    uniform vec2 center;
    uniform float holeDepth;
    uniform float radius;
    uniform float aspect;
    uniform bool useInk;
    uniform vec3 paper;
    uniform vec3 ink;
    varying vec2 vUv;

    void main() {
      vec2 pos = vUv;
      float rim = 0.0;
      if (radius > 0.0) {
        vec2 scale = vec2(aspect, 1.0);
        vec2 d = (vUv - center) * scale;
        float dist = length(d);
        // Only stars behind the hole bend. Leave foreground ships untouched.
        if (dist < radius && texture2D(tDepth, vUv).x >= holeDepth) {
          float fall = 1.0 - smoothstep(0.0, radius, dist);
          vec2 dir = d / max(dist, 1e-5);
          vec2 tang = vec2(-dir.y, dir.x);
          // Stronger radial bending near the shadow. Reject foreground samples
          // at the source too, so a fighter crossing the ring has no ghost.
          vec2 sampleUv = vUv - (dir + tang * .18) * fall * min(.085, radius * .48) / scale;
          if (texture2D(tDepth, sampleUv).x >= holeDepth) pos = sampleUv;
          float arc = abs(dist / radius - .64);
          rim = (1. - smoothstep(.01, .12, arc)) * (1. - .55 * dir.x);
        }
      }
      gl_FragColor = texture2D(tDiffuse, pos);
      gl_FragColor.rgb += rim * vec3(1.0, 0.82, 0.55) * 0.055;
      if (useBloom) {
        vec3 glow = textureLod(tBloom, pos, 0.8).rgb * 0.46
                  + textureLod(tBloom, pos, 2.0).rgb * 0.32
                  + textureLod(tBloom, pos, 3.8).rgb * 0.22;
        gl_FragColor.rgb += glow * 0.75;
      }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      if (useInk) {
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        gl_FragColor.rgb = mix(ink, paper, smoothstep(0.32, 0.72, 1.0 - lum));
      }
    }
  `,
};

// Average four bilinear taps to cover a 4x4 footprint. The GPU builds the
// smaller mip levels, so nearby and broad glow share one reduced texture.
class SceneBloom extends ShaderPass {
  readonly renderTargetBright = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });

  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        texel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: DisplayShader.vertexShader,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 texel;
        varying vec2 vUv;

        vec3 bright(vec2 uv) {
          vec3 c = texture2D(tDiffuse, uv).rgb;
          return min(c, vec3(3.0)) * smoothstep(0.55, 1.25, max(c.r, max(c.g, c.b)));
        }

        void main() {
          vec2 off = vec2(texel.x, -texel.y);
          vec3 sum = bright(vUv + texel) + bright(vUv - texel) + bright(vUv + off) + bright(vUv - off);
          gl_FragColor = vec4(sum * 0.25, 1.0);
        }
      `,
    });
    this.needsSwap = false;
    this.material.depthTest = false;
    this.material.depthWrite = false;
  }

  override setSize(width: number, height: number) {
    this.renderTargetBright.setSize(
      this.enabled ? Math.max(1, Math.floor(width / 4)) : 1,
      this.enabled ? Math.max(1, Math.floor(height / 4)) : 1,
    );
    this.uniforms.texel.value.set(1 / width, 1 / height);
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    super.render(renderer, this.renderTargetBright, read, 0, false);
  }

  override dispose() {
    this.renderTargetBright.dispose();
    super.dispose();
  }
}

interface RenderPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  settings: Settings;
}

function createComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  bloom: SceneBloom, display: ShaderPass, hdr: boolean) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const composer = new EffectComposer(renderer, target);
  // Use physical pixels here so odd viewports round exactly like the canvas.
  composer.setPixelRatio(1);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  // Bloom reads the scene without swapping targets. Send the result straight
  // to the canvas, leaving the second full-size target unbound.
  display.needsSwap = false;
  display.material.depthTest = false;
  display.material.depthWrite = false;
  composer.addPass(display);
  return composer;
}

// The budget is measured in physical pixels. Compute each step from the
// capped starting resolution so even a very large viewport responds at once.
function renderScale(settings: Settings, area: number, scale: number, software: boolean) {
  // Software ink shades every scene pixel on the CPU, even before combat starts.
  const softwareInk = software && settings.theme === 'light';
  const cap = softwareInk ? 1 : qualityProfile(settings.quality).pixelRatioCap;
  const maxPixels = softwareInk ? MAX_SOFTWARE_INK_PIXELS : MAX_POST_PIXELS;
  const minPixels = softwareInk ? MIN_SOFTWARE_INK_PIXELS : MIN_POST_PIXELS;
  const bounded = settings.quality === 'ultra' || settings.theme === 'light';
  const maxRatio = bounded ? Math.min(cap, Math.sqrt(maxPixels / area)) : cap;
  const floor = bounded ? Math.min(1, Math.sqrt(minPixels / area)) : 1;
  const ratio = Math.max(floor, maxRatio * scale);
  return { ratio, atFloor: ratio <= floor, scale: ratio / maxRatio };
}

export function createRenderPipeline({ renderer, scene, camera, settings }: RenderPipelineOptions) {
  const software = isSoftwareRenderer(renderer);
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const bloom = new SceneBloom();
  const display = new ShaderPass(DisplayShader);
  const uniforms = display.uniforms;
  let composer: EffectComposer | null = null;
  let contextLost = false;
  let adaptiveScale = 1;
  let atFloor = false;
  let lensEnabled = false;
  let width = 0;
  let height = 0;

  function applyPixelRatio() {
    const { w, h } = viewSize();
    if (w <= 0 || h <= 0) return;
    const budget = renderScale(settings, w * h, adaptiveScale, software);
    const ratio = budget.ratio;
    atFloor = budget.atFloor;
    adaptiveScale = budget.scale;
    if (width !== w || height !== h || renderer.getPixelRatio() !== ratio) {
      // setPixelRatio alone would first allocate at the old viewport size.
      renderer.setDrawingBufferSize(w, h, ratio);
    }
    if (width !== w || height !== h) {
      width = w;
      height = h;
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      uniforms.aspect.value = camera.aspect;
    }
    composer?.setSize(Math.max(1, Math.floor(w * ratio)), Math.max(1, Math.floor(h * ratio)));
  }

  function stepDownPixelRatio() {
    if (atFloor) return;
    adaptiveScale *= 0.75;
    applyPixelRatio();
  }

  function init() {
    setWorldTheme(settings.theme);
  }

  // Coordinates and depth are in [0,1]. Radius is a fraction of viewport height.
  function setLensTarget(x: number, y: number, depth: number, screenRadius: number) {
    if (!lensEnabled) return;
    const radius = Math.min(0.45, screenRadius * 1.7 + 0.02);
    const dx = Math.max(0, Math.abs(x - 0.5) - 0.5) * camera.aspect;
    const dy = Math.max(0, Math.abs(y - 0.5) - 0.5);
    if (!(depth > 0 && depth < 1 && dx * dx + dy * dy < radius * radius)) {
      uniforms.radius.value = 0;
      return;
    }
    (uniforms.center.value as THREE.Vector2).set(x, y);
    uniforms.holeDepth.value = depth;
    uniforms.radius.value = radius;
  }

  function setBloom(enabled: boolean) {
    const active = enabled && hdr && lensEnabled && !uniforms.useInk.value;
    bloom.enabled = active;
    uniforms.useBloom.value = active;
    uniforms.tBloom.value = active ? bloom.renderTargetBright.texture : null;
    if (!active) bloom.uniforms.tDiffuse.value = null;
    if (composer) bloom.setSize(composer.readBuffer.width, composer.readBuffer.height);
  }

  function setWorldTheme(theme: Settings['theme']) {
    settings.theme = theme;
    if (contextLost) return;
    const ink = theme === 'light';
    if (ink !== uniforms.useInk.value) adaptiveScale = 1;
    uniforms.useInk.value = ink;
    lensEnabled = !software && settings.quality === 'ultra';
    if (!lensEnabled) uniforms.radius.value = 0;
    setBloom(settings.effects.bloom);
    if (ink || lensEnabled) {
      composer ??= createComposer(renderer, scene, camera, bloom, display, hdr);
    } else {
      composer?.dispose();
      composer = null;
      uniforms.tDiffuse.value = null;
      uniforms.tDepth.value = null;
    }
    applyPixelRatio();
  }

  function setQuality(quality: Settings['quality']) {
    settings.quality = quality;
    adaptiveScale = 1;
    setWorldTheme(settings.theme);
  }

  function attachResizeHandlers(onResize?: () => void) {
    attachViewportResize(() => {
      applyPixelRatio();
      onResize?.();
    });
  }

  function attachContextHandlers() {
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      contextLost = true;
      // Detach old targets while their original GL context is still lost.
      // Deleting them after restoration sends stale handles to a new context.
      composer?.dispose();
      composer = null;
      bloom.dispose();
      display.dispose();
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      setWorldTheme(settings.theme);
    });
  }

  function render() {
    if (contextLost) return;
    if (composer) {
      uniforms.tDepth.value = composer.readBuffer.depthTexture;
      composer.render();
    } else renderer.render(scene, camera);
  }

  return {
    init, setQuality, setWorldTheme, handleResize: applyPixelRatio, attachResizeHandlers, attachContextHandlers, render,
    setLensTarget, setBloom, stepDownPixelRatio,
    get composer() { return composer; },
  };
}

export interface RenderPipeline {
  init(): void;
  setQuality(quality: Settings['quality']): void;
  setWorldTheme(theme: Settings['theme']): void;
  handleResize(): void;
  attachResizeHandlers(onResize?: () => void): void;
  attachContextHandlers(): void;
  render(): void;
  setLensTarget(x: number, y: number, depth: number, screenRadius: number): void;
  setBloom(enabled: boolean): void;
  stepDownPixelRatio(): void;
  readonly composer: EffectComposer | null;
}

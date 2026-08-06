// Render pipeline: owns the post-processing EffectComposer (bloom + tone-map),
// the low-quality fallback that renders straight to the canvas, quality
// switching, resize, and WebGL context-loss recovery. Extracted from main.js
// so the entry file stays focused on game wiring.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';

import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { qualityProfile } from './settings.js';
import type { Settings } from './types/settings.js';
import { attachViewportResize, viewSize } from './viewport.js';

// E-ink ("墨水屏") world shader. The 3D scene is still rendered neon-on-dark;
// this pass converts luminance to ink-on-paper AFTER tone-mapping so a near-white
// scene + glowing bloom (which previously washed to solid white) is never needed.
// Dark background -> paper white; bright neon edges -> black ink. Runs only on
// the light theme and only while the composer exists.
const InkShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    paper: { value: new THREE.Color(0xf3f1ea) }, // warm paper white
    ink: { value: new THREE.Color(0x121519) },   // near-black ink
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec3 paper;
    uniform vec3 ink;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      // p high (dark scene) -> paper; p low (bright neon) -> ink.
      float p = smoothstep(0.32, 0.72, 1.0 - lum);
      gl_FragColor = vec4(mix(ink, paper, p), c.a);
    }
  `,
};

// Gravitational-lensing approximation. Real lensing bends background light that
// passes *behind* the hole; foreground objects in front of it stay put. We fake
// this in screen space with a depth-aware warp: a depth texture tells us whether
// each pixel is farther than the black hole, and only those pixels (the
// background starfield / nebula behind the hole) get bent into an Einstein ring.
// Foreground ships, asteroids and bullets have a nearer depth and pass through
// untouched. Runs ONLY on the high-quality profile to protect weak GPUs.
const LensShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.DepthTexture | null }, // scene depth (0 near .. 1 far)
    center: { value: new THREE.Vector2(0.5, 0.5) }, // black hole pos in UV space
    holeDepth: { value: 0.5 },  // black hole depth in [0,1] (set each frame)
    radius: { value: 0.22 },    // influence radius (UV units)
    strength: { value: 0.06 },  // max angular warp toward the ring
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform vec2 center;
    uniform float holeDepth;
    uniform float radius;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - center;
      float dist = length(d);
      // Outside the influence radius: untouched, return scene as-is.
      if (dist > radius) { gl_FragColor = texture2D(tDiffuse, vUv); return; }

      float pixDepth = texture2D(tDepth, vUv).x;
      // Depth test: only pixels BEHIND the hole (farther) are lensed. Foreground
      // objects (ships/asteroids closer than the hole) keep their true shape.
      float behind = step(holeDepth, pixDepth);
      if (behind < 0.5) { gl_FragColor = texture2D(tDiffuse, vUv); return; }

      // Smooth falloff: strongest near the photon ring, fading to the rim.
      float fall = 1.0 - smoothstep(0.0, radius, dist);
      // Tangential (Einstein-ring) displacement: swirl the lookup around the
      // center instead of pulling straight in, so background stars smear into
      // arcs hugging the horizon rather than a plain pinch.
      vec2 dir = normalize(d + 1e-5);
      vec2 tang = vec2(-dir.y, dir.x);
      vec2 warped = vUv - (dir * 0.6 + tang * 0.8) * fall * strength;
      vec4 c = texture2D(tDiffuse, warped);

      // Warm photon-ring glow at the inner edge (Interstellar-style rim).
      float rim = smoothstep(radius * 0.55, radius * 0.8, dist)
                * (1.0 - smoothstep(radius * 0.8, radius * 0.98, dist));
      c.rgb += rim * vec3(1.0, 0.82, 0.55) * 0.5;
      gl_FragColor = c;
    }
  `,
};

export interface RenderPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  settings: Settings;
}

interface ComposerPasses {
  renderPass: RenderPass;
  bloom: UnrealBloomPass;
  lensPass: ShaderPass;
  outputPass: OutputPass;
  inkPass: ShaderPass;
}

// Owns the EffectComposer: the composer itself, its MSAA sample count and the
// shared depth texture the lensing pass reads. `buildComposer(samples <= 0)`
// drops the composer entirely (one fewer full-screen pass on weak GPUs) — the
// render loop then draws straight to the canvas.
function createComposer(renderer: THREE.WebGLRenderer, passes: ComposerPasses) {
  let composer: EffectComposer | null = null;
  let composerSamples = -1;
  // Held separately so the lensing pass can read scene depth regardless of the
  // composer's ping-pong color buffers (depth only exists on the RenderPass RT).
  let depthTexture: THREE.DepthTexture | null = null;

  function buildComposer(samples: number) {
    composer?.dispose();
    depthTexture?.dispose();
    depthTexture = null;
    if (samples <= 0) {
      composer = null;
      composerSamples = 0;
      return;
    }
    const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples,
    });
    // Attach a depth texture so the lensing pass can tell foreground from
    // background. The composer clones this RT for its ping-pong buffers, and
    // the clone shares the same DepthTexture reference.
    depthTexture = new THREE.DepthTexture(window.innerWidth, window.innerHeight);
    depthTexture.type = THREE.UnsignedIntType;
    rt.depthTexture = depthTexture;
    composer = new EffectComposer(renderer, rt);
    composer.addPass(passes.renderPass);
    composer.addPass(passes.bloom);
    composer.addPass(passes.lensPass);
    composer.addPass(passes.outputPass);
    // Ink pass is last so it operates on the final tone-mapped LDR image.
    composer.addPass(passes.inkPass);
    composerSamples = samples;
  }

  return {
    buildComposer,
    get composer() { return composer; },
    get composerSamples() { return composerSamples; },
    get depthTexture() { return depthTexture; },
  };
}

export function createRenderPipeline({ renderer, scene, camera, settings }: RenderPipelineOptions) {
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 1.25, 0.6, 0.5);
  const outputPass = new OutputPass();
  const inkPass = new ShaderPass(InkShader);
  inkPass.enabled = false;
  const lensPass = new ShaderPass(LensShader);
  lensPass.enabled = false; // off unless high quality + black hole visible
  const { buildComposer, composer, composerSamples, depthTexture } = createComposer(renderer, {
    renderPass, bloom, lensPass, outputPass, inkPass,
  });
  let contextLost = false;
  // Runtime resolution knob: 1 = the full quality-tier pixel-ratio cap. When the
  // metrics advisor detects sustained stutter it steps this down (×0.75 each),
  // trading a bit of sharpness for frames. It never drops below 1 (native res).
  let adaptiveScale = 1;
  const ADAPTIVE_FLOOR = 0.5;
  let lastPixelRatio = -1;

  // Apply the quality-tier pixel-ratio cap, scaled by the adaptive knob when a
  // sustained stutter has stepped it down. Idempotent per target ratio so the
  // per-frame/quality paths don't thrash the GL drawing buffer.
  function applyPixelRatio() {
    const profile = qualityProfile(settings.quality);
    const ratio = Math.max(1, Math.min(window.devicePixelRatio, profile.pixelRatioCap * adaptiveScale));
    if (ratio === lastPixelRatio) return;
    lastPixelRatio = ratio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  }

  // One adaptive step down (×0.75, floor 0.5 of the tier cap). Called by the
  // metrics advisor once it has confirmed sustained poor performance, so the
  // game sheds resolution before the frame budget collapses.
  function stepDownPixelRatio() {
    if (adaptiveScale <= ADAPTIVE_FLOOR) return;
    adaptiveScale = Math.max(ADAPTIVE_FLOOR, adaptiveScale * 0.75);
    lastPixelRatio = -1; // force re-apply of the new (lower) ratio
    applyPixelRatio();
  }

  function init() {
    applyPixelRatio();
    buildComposer(qualityProfile(settings.quality).msaaSamples);
    // Gravitational lensing on high and ultra quality (weak GPUs skip it).
    lensPass.enabled = settings.quality !== 'low';
    // Bloom follows the independent effect toggle (off under the light theme,
    // where the ink pass owns the look; no-op on low quality with no composer).
    setBloom(settings.theme === 'light' ? false : settings.effects.bloom);
  }

  // Called each frame by the environment with the black hole's projected UV
  // position (0..1), its depth in [0,1] (so the shader can mask foreground), and
  // its screen radius in UV units (so the warp hugs the hole instead of carving
  // a second dark patch in the background). The pass stays disabled on non-high
  // quality, so this is a cheap no-op then.
  function setLensTarget(x: number, y: number, depth: number, screenRadius: number) {
    if (!lensPass.enabled) return;
    (lensPass.uniforms.center.value as THREE.Vector2).set(x, y);
    lensPass.uniforms.holeDepth.value = depth;
    // Keep the warp radius close to the horizon on screen, with a small margin
    // for the photon-ring glow, so the lens never reads as a separate object.
    lensPass.uniforms.radius.value = Math.min(0.45, screenRadius * 1.7 + 0.02);
    lensPass.uniforms.tDepth.value = depthTexture;
  }

  // Apply the light ("纯白") vs dark ("霓虹") world treatment. Light forces the
  // composer (so the ink pass exists) even on low quality; dark restores the
  // quality-driven bloom path and drops the composer on low quality.
  function setBloom(enabled: boolean) {
    // Bloom lives inside the composer, so it needs the composer to exist (a
    // quality tier with MSAA). It is also always off under the light theme
    // (the ink pass owns the final look), so low quality + bloom is a no-op —
    // the quality tier gates the underlying capability.
    if (enabled && settings.theme === 'dark') {
      if (!composer) {
        const samples = qualityProfile(settings.quality).msaaSamples;
        if (samples > 0) buildComposer(samples);
      }
      if (composer) bloom.enabled = true;
    } else {
      bloom.enabled = false;
    }
  }

  function setWorldTheme(theme: Settings['theme']) {
    const light = theme === 'light';
    if (light) {
      if (!composer) buildComposer(Math.max(2, qualityProfile(settings.quality).msaaSamples || 2));
      inkPass.enabled = true;
      if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    } else {
      const profile = qualityProfile(settings.quality);
      inkPass.enabled = false;
      if (profile.msaaSamples <= 0) buildComposer(0);
      else if (composerSamples !== profile.msaaSamples) buildComposer(profile.msaaSamples);
      if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    }
    // Re-apply the bloom toggle against the new theme (off under light).
    setBloom(settings.effects.bloom);
  }

  function setQuality(quality: Settings['quality']) {
    settings.quality = quality;
    // A manual quality change resets the adaptive knob so the tier's full cap
    // is restored; the advisor will re-step it down if the new tier still lags.
    adaptiveScale = 1;
    lastPixelRatio = -1;
    applyPixelRatio();
    // Composer/bloom/ink ownership now lives in setWorldTheme so the light theme
    // (which forces the composer) stays consistent across quality changes.
    setWorldTheme(settings.theme);
  }

  function handleResize() {
    const { w, h } = viewSize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
  }

  // Debounced window + visualViewport resize wiring lives in viewport.ts so
  // this factory stays under the per-function line gate.
  function attachResizeHandlers() {
    attachViewportResize(handleResize);
  }

  // WebGL context loss: when the GPU context drops (driver reset, OOM, or a
  // backgrounded tab on some GPUs) the canvas goes blank. We skip rendering
  // until it's restored; three.js auto-restores scene resources, but the
  // composer's render targets are bound to the lost context, so rebuild them.
  function attachContextHandlers() {
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // signal the browser we intend to restore
      contextLost = true;
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      const profile = qualityProfile(settings.quality);
      buildComposer(profile.msaaSamples);
      if (composer) composer.setSize(window.innerWidth, window.innerHeight);
      contextLost = false;
    });
  }

  function render() {
    if (contextLost) return; // GPU context dropped — pause rendering
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  return {
    init, setQuality, setWorldTheme, handleResize, attachResizeHandlers, attachContextHandlers, render,
    setLensTarget, setBloom, stepDownPixelRatio,
    get composer() { return composer; },
  };
}

// Public shape of the render pipeline (used by RuntimeContext so the
// environment can push the black-hole projection each frame).
export interface RenderPipeline {
  init(): void;
  setQuality(quality: Settings['quality']): void;
  setWorldTheme(theme: Settings['theme']): void;
  handleResize(): void;
  attachResizeHandlers(): void;
  attachContextHandlers(): void;
  render(): void;
  setLensTarget(x: number, y: number, depth: number, screenRadius: number): void;
  setBloom(enabled: boolean): void;
  stepDownPixelRatio(): void;
  readonly composer: EffectComposer | null;
}

// Render pipeline: owns the post-processing EffectComposer (bloom + tone-map),
// the low-quality fallback that renders straight to the canvas, quality
// switching, resize, and WebGL context-loss recovery. Extracted from main.js
// so the entry file stays focused on game wiring.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
// Re-exported so RuntimeContext.composer can use the real composer type
// instead of `unknown`.
export type { EffectComposer };
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { qualityProfile } from './settings.js';
import type { Settings } from './types/settings.js';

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

export interface RenderPipelineOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  settings: Settings;
}

export function createRenderPipeline({ renderer, scene, camera, settings }: RenderPipelineOptions) {
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 1.25, 0.6, 0.5);
  const outputPass = new OutputPass();
  // null on low quality / non-light theme: the loop then renders straight to the canvas.
  let composer: EffectComposer | null = null;
  let composerSamples = -1;
  let contextLost = false;
  const inkPass = new ShaderPass(InkShader);
  inkPass.enabled = false;

  function buildComposer(samples: number) {
    composer?.dispose();
    // Low quality (samples <= 0) skips the EffectComposer altogether — one
    // fewer full-screen pass on weak GPUs.
    if (samples <= 0) {
      composer = null;
      composerSamples = 0;
      return;
    }
    const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
      type: THREE.HalfFloatType,
      samples,
    });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(renderPass);
    composer.addPass(bloom);
    composer.addPass(outputPass);
    // Ink pass is last so it operates on the final tone-mapped LDR image.
    composer.addPass(inkPass);
    composerSamples = samples;
  }

  function init() {
    const profile = qualityProfile(settings.quality);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatioCap));
    bloom.enabled = profile.bloomEnabled;
    buildComposer(profile.msaaSamples);
  }

  // Apply the light ("纯白") vs dark ("霓虹") world treatment. Light forces the
  // composer (so the ink pass exists) even on low quality; dark restores the
  // quality-driven bloom path and drops the composer on low quality.
  function setWorldTheme(theme: Settings['theme']) {
    const light = theme === 'light';
    if (light) {
      if (!composer) buildComposer(Math.max(2, qualityProfile(settings.quality).msaaSamples || 2));
      bloom.enabled = false;
      inkPass.enabled = true;
      if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    } else {
      const profile = qualityProfile(settings.quality);
      bloom.enabled = profile.bloomEnabled;
      inkPass.enabled = false;
      if (profile.msaaSamples <= 0) buildComposer(0);
      else if (composerSamples !== profile.msaaSamples) buildComposer(profile.msaaSamples);
      if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  function setQuality(quality: Settings['quality']) {
    const profile = qualityProfile(quality);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    // Composer/bloom/ink ownership now lives in setWorldTheme so the light theme
    // (which forces the composer) stays consistent across quality changes.
    setWorldTheme(settings.theme);
  }

  function handleResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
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

  return { init, setQuality, setWorldTheme, handleResize, attachContextHandlers, render, get composer() { return composer; } };
}

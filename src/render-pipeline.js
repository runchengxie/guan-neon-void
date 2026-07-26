// Render pipeline: owns the post-processing EffectComposer (bloom + tone-map),
// the low-quality fallback that renders straight to the canvas, quality
// switching, resize, and WebGL context-loss recovery. Extracted from main.js
// so the entry file stays focused on game wiring.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { qualityProfile } from './settings.js';

export function createRenderPipeline({ renderer, scene, camera, settings }) {
  const renderPass = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 1.25, 0.6, 0.5);
  const outputPass = new OutputPass();
  // null on low quality: the loop then renders straight to the canvas.
  let composer = null;
  let composerSamples = -1;
  let contextLost = false;

  function buildComposer(samples) {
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
    composerSamples = samples;
  }

  function init() {
    const profile = qualityProfile(settings.quality);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatioCap));
    bloom.enabled = profile.bloomEnabled;
    buildComposer(profile.msaaSamples);
  }

  function setQuality(quality) {
    const profile = qualityProfile(quality);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatioCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    bloom.enabled = profile.bloomEnabled;
    if (composerSamples !== profile.msaaSamples) buildComposer(profile.msaaSamples);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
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

  return { init, setQuality, handleResize, attachContextHandlers, render, get composer() { return composer; } };
}

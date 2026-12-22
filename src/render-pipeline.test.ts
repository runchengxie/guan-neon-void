import { PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createRenderPipeline } from './render-pipeline.js';
import { defaultSettings } from './settings.js';

afterEach(() => vi.unstubAllGlobals());

function makePipeline(rendererName = 'hardware') {
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600, visualViewport: { width: 800, height: 480 } });
  let ratio = 1;
  const renderer = {
    getContext: () => ({ getExtension: () => null, getParameter: () => rendererName }),
    getPixelRatio: () => ratio,
    setPixelRatio: (value: number) => { ratio = value; },
    setSize: vi.fn(),
    render: vi.fn(),
    domElement: new EventTarget(),
  };
  const pipeline = createRenderPipeline({
    renderer: renderer as unknown as WebGLRenderer,
    settings: defaultSettings(), scene: new Scene(), camera: new PerspectiveCamera(),
  });
  pipeline.init();
  return { pipeline, renderer };
}

it('keeps the active composer in sync with the viewport and adaptive resolution', () => {
  const { pipeline, renderer } = makePipeline();
  expect(pipeline.composer).toBeNull();
  pipeline.setBloom(true);
  expect(pipeline.composer).toBeNull();
  pipeline.setWorldTheme('light');
  const first = pipeline.composer;
  expect(first?.readBuffer.width).toBe(1200);
  pipeline.setBloom(true);
  pipeline.stepDownPixelRatio();
  expect(pipeline.composer).toBe(first);
  expect(renderer.getPixelRatio()).toBe(1.125);
  expect(first?.readBuffer.width).toBe(900);
  expect(first?.writeBuffer.height).toBe(540);
  pipeline.setWorldTheme('dark');
  pipeline.setQuality('ultra');
  expect(pipeline.composer?.readBuffer.width).toBe(1600);
  pipeline.setQuality('low');
  expect(pipeline.composer).toBeNull();
  pipeline.render();
  expect(renderer.render).toHaveBeenCalledOnce();
});

it('retains ink on low quality after WebGL restoration and drops it on dark', () => {
  const { pipeline, renderer } = makePipeline();
  pipeline.setQuality('low');
  pipeline.setWorldTheme('light');
  const first = pipeline.composer;
  expect(first).toBeTruthy();
  pipeline.attachContextHandlers();
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  pipeline.render();
  expect(renderer.render).not.toHaveBeenCalled();
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  expect(pipeline.composer).not.toBe(first);
  expect(pipeline.composer?.readBuffer.width).toBe(800);
  pipeline.setWorldTheme('dark');
  expect(pipeline.composer).toBeNull();
});

it('keeps ultra resolution without cinematic passes on software renderers', () => {
  const { pipeline, renderer } = makePipeline('ANGLE (SwiftShader)');
  pipeline.setQuality('ultra');
  expect(renderer.getPixelRatio()).toBe(2);
  expect(pipeline.composer).toBeNull();
  pipeline.setWorldTheme('light');
  expect(pipeline.composer).toBeTruthy();
});

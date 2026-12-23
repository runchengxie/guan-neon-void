import { PerspectiveCamera, Scene, UnsignedByteType, type WebGLRenderer } from 'three';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultSettings } from '../core/settings.js';
import { createRenderPipeline } from './render-pipeline.js';

afterEach(() => vi.unstubAllGlobals());

function makePipeline(rendererName = 'hardware', hdr = true) {
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600, visualViewport: { width: 800, height: 480 } });
  let ratio = 1;
  const renderer = {
    extensions: { has: (name: string) => hdr && name === 'EXT_color_buffer_float' },
    getContext: () => ({ getExtension: () => null, getParameter: () => rendererName }),
    getPixelRatio: () => ratio,
    setDrawingBufferSize: vi.fn((_w: number, _h: number, value: number) => { ratio = value; }),
    render: vi.fn(),
    domElement: Object.assign(new EventTarget(), { style: { width: '', height: '' } }),
  };
  const pipeline = createRenderPipeline({
    renderer: renderer as unknown as WebGLRenderer,
    settings: defaultSettings('high'), scene: new Scene(), camera: new PerspectiveCamera(),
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
  const dispose = vi.spyOn(first!, 'dispose');
  pipeline.attachContextHandlers();
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  expect(dispose).toHaveBeenCalledOnce();
  expect(pipeline.composer).toBeNull();
  pipeline.render();
  expect(renderer.render).not.toHaveBeenCalled();
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  expect(dispose).toHaveBeenCalledOnce();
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

it('bounds software ultra and never resizes a large screen using the next small screen ratio', () => {
  const { pipeline, renderer } = makePipeline('ANGLE (SwiftShader)');
  vi.stubGlobal('window', { innerWidth: 3840, innerHeight: 2160 });
  pipeline.setQuality('ultra');
  expect(renderer.getPixelRatio()).toBeLessThan(1);
  expect(pipeline.composer).toBeNull();
  vi.stubGlobal('window', { innerWidth: 960, innerHeight: 600 });
  pipeline.handleResize();
  expect(renderer.setDrawingBufferSize).toHaveBeenLastCalledWith(960, 600, 2);
  expect(renderer.domElement.style).toMatchObject({ width: '960px', height: '600px' });
});

it('preserves ink and lensing without requiring an HDR color attachment', () => {
  const { pipeline } = makePipeline('hardware', false);
  pipeline.setQuality('ultra');
  expect(pipeline.composer!.readBuffer.texture.type).toBe(UnsignedByteType);
  const display = pipeline.composer!.passes.at(-1) as ShaderPass;
  expect(display.uniforms.useBloom.value).toBe(false);
  pipeline.setLensTarget(0.5, 0.5, 0.9, 0.12);
  expect(display.uniforms.radius.value).toBeGreaterThan(0);
  pipeline.setLensTarget(0.5, 0.5, 1.1, 0.12);
  expect(display.uniforms.radius.value).toBe(0);
  pipeline.setWorldTheme('light');
  expect(display.uniforms.useInk.value).toBe(true);
});

it('can lower ink resolution after leaving a small window already at its floor', () => {
  const { pipeline, renderer } = makePipeline();
  pipeline.setQuality('low');
  pipeline.setWorldTheme('light');
  for (let i = 0; i < 8; i++) pipeline.stepDownPixelRatio();
  vi.stubGlobal('window', { innerWidth: 3840, innerHeight: 2160 });
  pipeline.handleResize();
  const before = renderer.getPixelRatio();
  pipeline.stepDownPixelRatio();
  expect(renderer.getPixelRatio()).toBeLessThan(before);
});

it('does not multisample full-size post targets or swap an extra full-screen buffer', () => {
  const { pipeline } = makePipeline();
  pipeline.setQuality('ultra');
  for (const theme of ['dark', 'light'] as const) {
    pipeline.setWorldTheme(theme);
    const composer = pipeline.composer!;
    expect(composer.readBuffer.samples).toBe(0);
    expect(composer.writeBuffer.samples).toBe(0);
    expect(composer.readBuffer.depthTexture).toBeTruthy();
    expect(composer.passes.filter(pass => pass.enabled && pass.needsSwap)).toHaveLength(0);
    const bloom = composer.passes[1];
    const display = composer.passes.at(-1) as ShaderPass;
    expect(bloom.enabled).toBe(theme === 'dark');
    if (bloom.enabled) {
      const glow = display.uniforms.tBloom.value;
      expect(glow.image.width).toBe(composer.readBuffer.width / 4);
      expect(glow.image.height).toBe(composer.readBuffer.height / 4);
      expect(glow.generateMipmaps).toBe(true);
    }
    pipeline.setBloom(false);
    expect(bloom.enabled).toBe(false);
    expect(display.uniforms.tBloom.value).toBeNull();
    pipeline.setBloom(true);
    expect(bloom.enabled).toBe(theme === 'dark');
  }
});

it('caps post-processing on a large monitor and steps down from the actual budget', () => {
  const { pipeline, renderer } = makePipeline();
  pipeline.setQuality('ultra');
  vi.stubGlobal('window', { innerWidth: 2560, innerHeight: 1440 });
  pipeline.handleResize();
  const buffer = pipeline.composer!.readBuffer;
  const pixels = () => buffer.width * buffer.height;
  expect(pixels()).toBeLessThanOrEqual(2560 * 1600);
  const initial = pixels();
  pipeline.stepDownPixelRatio();
  expect(pixels()).toBeLessThan(initial);
  for (let i = 0; i < 8; i++) pipeline.stepDownPixelRatio();
  expect(pixels()).toBeGreaterThanOrEqual(1280 * 720);
  const floor = renderer.getPixelRatio();
  pipeline.stepDownPixelRatio();
  expect(renderer.getPixelRatio()).toBe(floor);
  pipeline.setQuality('high');
  expect(pipeline.composer).toBeNull();
  pipeline.setWorldTheme('light');
  const ink = pipeline.composer!.readBuffer;
  expect(ink.width * ink.height).toBeLessThanOrEqual(2560 * 1600);
  pipeline.setWorldTheme('dark');
  expect(renderer.getPixelRatio()).toBe(1.5);
});

it.each(['low', 'high', 'ultra'] as const)('does not supersample software ink at %s quality', quality => {
  const { pipeline, renderer } = makePipeline('ANGLE (SwiftShader)');
  pipeline.setWorldTheme('light');
  pipeline.setQuality(quality);
  expect(renderer.getPixelRatio()).toBe(1);
  expect(pipeline.composer?.readBuffer.width).toBe(800);
  expect(pipeline.composer?.readBuffer.height).toBe(480);
  pipeline.stepDownPixelRatio();
  expect(renderer.getPixelRatio()).toBe(1);
});

it('bounds software ink across resize, recovery and theme changes', () => {
  const { pipeline, renderer } = makePipeline('llvmpipe');
  pipeline.attachContextHandlers();
  pipeline.setWorldTheme('light');
  vi.stubGlobal('window', { innerWidth: 1920, innerHeight: 1080 });
  pipeline.handleResize();
  expect(pipeline.composer?.readBuffer).toMatchObject({ width: 1280, height: 720 });
  pipeline.stepDownPixelRatio();
  pipeline.stepDownPixelRatio();
  expect(pipeline.composer?.readBuffer).toMatchObject({ width: 960, height: 540 });
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'));
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  expect(pipeline.composer?.readBuffer).toMatchObject({ width: 960, height: 540 });
  pipeline.setWorldTheme('dark');
  expect(pipeline.composer).toBeNull();
  expect(renderer.getPixelRatio()).toBe(1.5);
  pipeline.setWorldTheme('light');
  expect(pipeline.composer?.readBuffer).toMatchObject({ width: 1280, height: 720 });
});

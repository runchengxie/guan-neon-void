// Offline correctness probe for the integration step in Effects.update.
// No spawning, expiry, drawing or timing. Run with Node, outside the game.
import { chromium } from '@playwright/test';

async function compare() {
  const skip = reason => ({ status: 'skip', reason });
  if (!navigator.gpu) return skip('WebGPU unavailable');
  const adapter = await navigator.gpu.requestAdapter({ featureLevel: 'compatibility' });
  if (!adapter) return skip('No WebGPU adapter');
  const { vendor, architecture, description, isFallbackAdapter } = adapter.info;
  const count = 6000, steps = 60, tolerance = 0.0005;
  const particles = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const k = i * 8;
    particles.set([i % 43, i % 29, i % 19, i % 17 / 4, i % 61 - 30, 15 - i % 31, i % 11 - 5], k);
  }
  let device;
  try {
    device = await adapter.requestDevice();
  } catch (e) {
    return skip(e.message);
  }
  const size = particles.byteLength;
  try {
    const input = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const output = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(input, 0, particles);
    const module = device.createShaderModule({ code: `
      struct Particle { pos: vec3f, drag: f32, vel: vec3f }
      @group(0) @binding(0) var<storage, read_write> particles: array<Particle>;
      @compute @workgroup_size(64)
      fn main(@builtin(global_invocation_id) id: vec3u) {
        if (id.x >= arrayLength(&particles)) { return; }
        var p = particles[id.x];
        const dt = 1.0 / 60.0;
        for (var n = 0; n < ${steps}; n++) {
          p.vel *= max(0.0, 1.0 - p.drag * dt);
          p.pos += p.vel * dt;
        }
        particles[id.x] = p;
      }` });
    const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: input } }],
    }));
    pass.dispatchWorkgroups(Math.ceil(count / 64));
    pass.end();
    encoder.copyBufferToBuffer(input, 0, output, 0, size);
    device.queue.submit([encoder.finish()]);
    await output.mapAsync(GPUMapMode.READ);
    const actual = new Float32Array(output.getMappedRange());
    let maxError = 0;
    for (let i = 0; i < particles.length; i += 8) {
      const drag = Math.max(0, 1 - particles[i + 3] / 60);
      for (let j = i; j < i + 3; j++) {
        for (let n = 0; n < steps; n++) {
          particles[j + 4] *= drag;
          particles[j] += particles[j + 4] / 60;
        }
        maxError = Math.max(maxError, Math.abs(particles[j] - actual[j]));
      }
    }
    output.unmap();
    if (!(maxError <= tolerance)) throw new Error(`Position error ${maxError} exceeds ${tolerance}`);
    return { status: 'pass', vendor, architecture, description, isFallbackAdapter, count, steps, maxError, tolerance };
  } finally {
    device.destroy();
  }
}

// The Windows headless shell can lack a loadable dxil.dll for DXC.
const browser = await chromium.launch({
  headless: true,
  args: process.platform === 'win32' ? ['--enable-gpu', '--disable-dawn-features=use_dxc'] : ['--enable-gpu'],
});
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
  // Chromium exposes WebGPU only in secure contexts. Serve an empty origin in memory.
  const url = 'https://localhost/particles';
  await page.route('**/*', route => route.request().url() === url
    ? route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    : route.abort());
  await page.goto(url);
  console.log(JSON.stringify(await page.evaluate(compare)));
} finally {
  await browser.close();
}

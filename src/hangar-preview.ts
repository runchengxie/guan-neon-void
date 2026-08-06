// 机库 3D 机型预览：一个独立的轻量渲染器，实时展示当前选中的战机。
//
// 设计取舍：
// - 复用 ships.ts 的 createPlayerShip（纯 THREE，不依赖 RuntimeContext），自带 userData.dispose()，
//   换机型时直接 dispose 旧模型，几何体走 playerCache 共享、故意不释放。
// - 与游戏主渲染器是两个 WebGL 上下文，属正常；预览仅在 screen 可见时跑 rAF（start/stop），
//   隐藏即停，省 GPU。
// - start() 用一层 rAF 包裹首帧 resize，确保 screen 由 hidden→可见后布局已就绪再读 clientWidth，
//   避免拿到 0 尺寸导致首帧渲染空白。

import * as THREE from 'three';
import { createPlayerShip } from './ships.js';
import type { ShipModel } from './types/entities.js';

export interface HangarPreview {
  showShip(variantId: string, skinHex: number): void;
  start(): void;
  stop(): void;
  handleResize(): void;
  dispose(): void;
}

export function createHangarPreview(canvas: HTMLCanvasElement): HangarPreview {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.7, 6);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0x4060ff, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff2fd6, 0.5);
  rim.position.set(-4, -1, -3);
  scene.add(rim);

  let current: ShipModel | null = null;
  let raf = 0;
  let running = false;
  let spin = 0;

  function resize(): void {
    const w = canvas.clientWidth || canvas.width;
    const h = canvas.clientHeight || canvas.height;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function showShip(variantId: string, skinHex: number): void {
    if (current) {
      scene.remove(current);
      current.userData.dispose?.();
    }
    const model = createPlayerShip(variantId, skinHex);
    // 居中 + 归一化尺寸，让不同机型都恰好填满预览框。
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(center);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    model.scale.setScalar(3.2 / maxDim);
    scene.add(model);
    current = model;
    spin = 0;
  }

  function frame(): void {
    if (!running) return;
    spin += 0.008;
    if (current) current.rotation.y = spin;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function start(): void {
    if (running) return;
    running = true;
    // 先等一帧让 layout 生效，再 resize，避免 clientWidth 仍为 0。
    raf = requestAnimationFrame(() => {
      resize();
      frame();
    });
  }

  function stop(): void {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function handleResize(): void {
    resize();
    if (running) renderer.render(scene, camera);
  }

  function dispose(): void {
    stop();
    if (current) {
      scene.remove(current);
      current.userData.dispose?.();
      current = null;
    }
    renderer.dispose();
  }

  return { showShip, start, stop, handleResize, dispose };
}

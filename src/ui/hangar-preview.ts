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
import { createPlayerShip, setShipPreview } from '../models/ships.js';
import type { ShipModel } from '../types/entities.js';
import { frameHangarShip } from './hangar-framing.js';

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
  camera.position.set(4, 3.5, -5);
  camera.lookAt(0, 0, 0);

  const pivot = new THREE.Group();
  scene.add(pivot);

  let current: ShipModel | null = null;
  let raf = 0;
  let running = false;

  function resize(): void {
    // Only CSS pixels belong here. The backing buffer already includes DPR.
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (current) frameHangarShip(pivot, current, camera);
  }

  function showShip(variantId: string, skinHex: number): void {
    if (current) {
      pivot.remove(current);
      current.userData.dispose?.();
    }
    const model = createPlayerShip(variantId, skinHex);
    setShipPreview(model, true);
    pivot.rotation.y = 0;
    pivot.add(model);
    current = model;
    if (running) frameHangarShip(pivot, model, camera);
  }

  function frame(): void {
    if (!running) return;
    pivot.rotation.y += 0.008;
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
    if (!running) return;
    resize();
    renderer.render(scene, camera);
  }

  function dispose(): void {
    stop();
    if (current) {
      pivot.remove(current);
      current.userData.dispose?.();
      current = null;
    }
    renderer.dispose();
  }

  return { showShip, start, stop, handleResize, dispose };
}

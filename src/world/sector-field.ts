import { Color, InstancedMesh, MeshBasicMaterial, Object3D, OctahedronGeometry } from 'three';
import { lines, t } from '../i18n.js';
import type { RuntimeContext } from '../types/runtime.js';
import { CURRENTS, collectCurrent, REACH, SectorCurrent } from './sector-current.js';

export function createSectorField(scene: RuntimeContext['scene']) {
  const current = new SectorCurrent();
  const shard = new Object3D();
  const color = new Color();
  const field = new InstancedMesh(new OctahedronGeometry(), new MeshBasicMaterial({
    transparent: true, opacity: 0.84, depthWrite: false, fog: false,
  }), 36);
  field.visible = false;
  scene.add(field);
  let announced = -1;

  // One reusable draw call. Keep the center open for targets and the reticle.
  function form(sector: number, hex: number) {
    for (let i = 0; i < field.count; i++) {
      const angle = i * Math.PI * 2 / field.count;
      const phase = angle * (sector + 2);
      const radius = REACH - 2 + Math.sin(phase) * 2;
      shard.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, Math.cos(phase) * 5);
      shard.rotation.set(0, 0, angle);
      shard.scale.set(0.85, i % 3 ? 1.6 : 2.5, 1.2);
      shard.updateMatrix();
      field.setMatrixAt(i, shard.matrix);
      field.setColorAt(i, color.setHex(i % 3 ? hex : 0xffffff));
    }
    field.instanceMatrix.needsUpdate = true;
    field.instanceColor!.needsUpdate = true;
    field.computeBoundingSphere();
  }

  return {
    reset() {
      current.reset();
      field.visible = false;
      announced = -1;
    },
    update(ctx: RuntimeContext, dt: number) {
      const event = current.update(ctx, dt);
      field.visible = current.active;
      const sector = current.sector;
      const hex = CURRENTS[sector][2];
      if (event === 'appeared') {
        form(sector, hex);
        field.position.copy(current.center);
        if (announced !== sector) {
          ctx.hud.toast(t('crew.current.hint', { effect: lines('crew.current.effects')[sector] }), hex);
          announced = sector;
        }
      } else if (event === 'claimed') {
        const effect = collectCurrent(ctx.player, sector);
        ctx.fx.ring(ctx.player.pos, hex, 3, 26);
        ctx.hud.toast(lines('crew.current.effects')[effect], hex);
      }
      if (field.visible) {
        field.material.color.setHex(ctx.settings.theme === 'light' ? 0x436099 : 0xffffff);
        field.quaternion.copy(ctx.player.ship.quaternion);
        field.rotateZ(ctx.time * 0.7);
      }
    },
  };
}

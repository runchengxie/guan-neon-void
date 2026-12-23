import * as THREE from 'three';

const REPAIR_GREEN = 0x87ffd0;

function buildPlusGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const radius = 4.2 + (i % 2) * 0.65;
    const x = Math.cos(angle) * radius;
    const y = ((i % 3) - 1) * 0.55;
    const z = Math.sin(angle) * radius;
    const arm = 0.32;
    positions.push(
      x - arm, y, z, x + arm, y, z,
      x, y - arm, z, x, y + arm, z,
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

export class CompanionRepairAura {
  group: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  pluses: THREE.LineSegments;
  ringMats: THREE.MeshBasicMaterial[];
  plusMat: THREE.LineBasicMaterial;
  pulseT = 0;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    const ringGeometry = new THREE.TorusGeometry(3.8, 0.075, 6, 36);
    this.ringMats = [0, 1].map(() => new THREE.MeshBasicMaterial({
      color: new THREE.Color(REPAIR_GREEN).multiplyScalar(1.8),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    this.ringA = new THREE.Mesh(ringGeometry, this.ringMats[0]);
    this.ringA.rotation.x = Math.PI / 2;
    this.ringB = new THREE.Mesh(ringGeometry, this.ringMats[1]);
    this.ringB.rotation.y = Math.PI / 2;
    this.plusMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(REPAIR_GREEN).multiplyScalar(2),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.pluses = new THREE.LineSegments(buildPlusGeometry(), this.plusMat);
    this.group.add(this.ringA, this.ringB, this.pluses);
    this.group.visible = false;
    scene.add(this.group);
  }

  pulse(): void {
    this.pulseT = 1.1;
  }

  update(dt: number, time: number, pos: THREE.Vector3, active: boolean): void {
    this.pulseT = Math.max(0, this.pulseT - dt);
    if (!active && this.pulseT <= 0) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.copy(pos);
    this.group.rotation.y = time * 0.72;
    this.ringA.rotation.z = time * 0.55;
    this.ringB.rotation.x = time * -0.48;
    const pulse = this.pulseT > 0 ? this.pulseT / 1.1 : 0;
    const breathe = 0.76 + Math.sin(time * 4.2) * 0.08;
    this.group.scale.setScalar(1 + pulse * 0.22);
    this.ringMats[0].opacity = 0.13 * breathe + pulse * 0.42;
    this.ringMats[1].opacity = 0.09 * breathe + pulse * 0.28;
    this.plusMat.opacity = 0.22 + pulse * 0.62;
  }

  hide(): void {
    this.pulseT = 0;
    this.group.visible = false;
  }
}

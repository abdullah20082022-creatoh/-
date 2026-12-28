import * as THREE from 'three';
import { WorldCollisionData, getTerrainHeight } from './terrain';
import { PlayerState, VehicleState } from './types';

export interface PedestrianSystem {
  group: THREE.Group;
  scatterAt: (x: number, z: number, radius: number) => void;
  update: (dt: number, vehicle: VehicleState, player: PlayerState, inVehicle: boolean) => void;
  dispose: () => void;
}

type Path = { points: Array<{ x: number; z: number }>; loop: boolean };

const JAMAL_SIDEWALK_A: Path = {
  points: [
    { x: -112, z: 8.5 }, { x: -72, z: 8.5 }, { x: -20, z: 8.5 },
    { x: 20, z: 8.5 }, { x: 72, z: 8.5 }, { x: 112, z: 8.5 },
  ],
  loop: false,
};
const JAMAL_SIDEWALK_B: Path = {
  points: [
    { x: 112, z: -8.5 }, { x: 72, z: -8.5 }, { x: 20, z: -8.5 },
    { x: -20, z: -8.5 }, { x: -72, z: -8.5 }, { x: -112, z: -8.5 },
  ],
  loop: false,
};
const QAHIRA_SIDEWALK: Path = {
  points: [
    { x: 8, z: -96 }, { x: 8, z: -56 }, { x: 8, z: 0 }, { x: 8, z: 56 },
    { x: -8, z: 56 }, { x: -8, z: 0 }, { x: -8, z: -56 }, { x: -8, z: -96 },
  ],
  loop: true,
};
const ROUNDABOUT_RING: Path = {
  points: (() => {
    const pts: Array<{ x: number; z: number }> = [];
    const N = 20;
    const R = 23;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * R, z: Math.sin(a) * R });
    }
    return pts;
  })(),
  loop: true,
};

interface Ped {
  path: Path;
  dist: number;
  length: number;
  speed: number;
  dir: 1 | -1;
  x: number;
  z: number;
  yaw: number;
  walkPhase: number;
  pushX: number;
  pushZ: number;
}

function pathLen(p: Path): number {
  let l = 0;
  for (let i = 0; i < p.points.length - 1; i++) {
    l += Math.hypot(p.points[i + 1].x - p.points[i].x, p.points[i + 1].z - p.points[i].z);
  }
  if (p.loop) {
    const a = p.points[p.points.length - 1];
    const b = p.points[0];
    l += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return l;
}

function sample(p: Path, dist: number): { x: number; z: number; tx: number; tz: number } {
  const total = p.points.length;
  let remaining = dist;
  const segCount = p.loop ? total : total - 1;
  for (let i = 0; i < segCount; i++) {
    const a = p.points[i];
    const b = p.points[(i + 1) % total];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.0001) continue;
    if (remaining <= l) {
      const t = remaining / l;
      return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / l, tz: dz / l };
    }
    remaining -= l;
  }
  return { x: p.points[0].x, z: p.points[0].z, tx: 1, tz: 0 };
}

export function buildPedestrianSystem(
  colliders: WorldCollisionData,
  isSoftwareGl: boolean
): PedestrianSystem {
  const group = new THREE.Group();
  group.name = 'TaizPedestrians';

  // 45% density target: full budget = 60, we show 27 on high-end, 12 on software GL.
  const MAX_PEDS = isSoftwareGl ? 12 : 27;

  const paths: Path[] = [JAMAL_SIDEWALK_A, JAMAL_SIDEWALK_B, QAHIRA_SIDEWALK, ROUNDABOUT_RING];

  const bodyGeo = new THREE.CapsuleGeometry(0.18, 0.55, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.13, 8, 6);
  const legGeo = new THREE.CapsuleGeometry(0.08, 0.35, 3, 6);

  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.02 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#c9a082', roughness: 0.85, metalness: 0.02 });
  const legMat = new THREE.MeshStandardMaterial({ color: '#2e3037', roughness: 0.92, metalness: 0.02 });

  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_PEDS);
  const headInst = new THREE.InstancedMesh(headGeo, headMat, MAX_PEDS);
  const legInst = new THREE.InstancedMesh(legGeo, legMat, MAX_PEDS);
  bodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  headInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  legInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodyInst.castShadow = !isSoftwareGl;
  headInst.castShadow = !isSoftwareGl;
  legInst.castShadow = !isSoftwareGl;

  const palette = [
    new THREE.Color('#b24a3a'), new THREE.Color('#2f4c6b'), new THREE.Color('#4a5f3c'),
    new THREE.Color('#c2913f'), new THREE.Color('#3f3f46'), new THREE.Color('#7c4a2c'),
    new THREE.Color('#e5e0d4'), new THREE.Color('#3d5a68'), new THREE.Color('#6e2a2f'),
  ];
  for (let i = 0; i < MAX_PEDS; i++) {
    bodyInst.setColorAt(i, palette[i % palette.length]);
  }
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;

  group.add(bodyInst, headInst, legInst);

  const dummy = new THREE.Object3D();

  const peds: Ped[] = [];
  const totalLen = paths.reduce((s, p) => s + pathLen(p), 0);
  for (let i = 0; i < MAX_PEDS; i++) {
    const p = paths[i % paths.length];
    const L = pathLen(p);
    const dist = ((i / MAX_PEDS) * totalLen) % L;
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const speed = 1.15 + Math.random() * 0.55;
    const s = sample(p, dist);
    peds.push({
      path: p, dist, length: L, speed, dir,
      x: s.x, z: s.z, yaw: Math.atan2(s.tx, s.tz),
      walkPhase: Math.random() * 6,
      pushX: 0, pushZ: 0,
    });
  }

  const scatterAt = (cx: number, cz: number, radius: number): void => {
    for (const ped of peds) {
      const dx = ped.x - cx;
      const dz = ped.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < radius && d > 0.001) {
        const push = (radius - d) / radius;
        ped.pushX += (dx / d) * push * 3.5;
        ped.pushZ += (dz / d) * push * 3.5;
      }
    }
  };

  const update = (dt: number, vehicle: VehicleState, _player: PlayerState, _inVehicle: boolean): void => {
    const carSpeed = vehicle.speedMs;
    for (let i = 0; i < peds.length; i++) {
      const ped = peds[i];

      ped.dist += ped.speed * ped.dir * dt;
      if (ped.dist < 0) {
        if (ped.path.loop) ped.dist += ped.length;
        else { ped.dist = 0; ped.dir = 1; }
      } else if (ped.dist > ped.length) {
        if (ped.path.loop) ped.dist -= ped.length;
        else { ped.dist = ped.length; ped.dir = -1; }
      }
      const s = sample(ped.path, ped.dist);
      ped.x = s.x;
      ped.z = s.z;
      const ty = Math.atan2(s.tx * ped.dir, s.tz * ped.dir);
      let dy = ty - ped.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      ped.yaw += dy * (1 - Math.exp(-8 * dt));

      if (carSpeed > 2.5) {
        const dx = ped.x - vehicle.x;
        const dz = ped.z - vehicle.z;
        const dist2 = dx * dx + dz * dz;
        const danger = 5.5 + carSpeed * 0.25;
        if (dist2 < danger * danger && dist2 > 0.01) {
          const d = Math.sqrt(dist2);
          const strength = (danger - d) / danger;
          ped.pushX += (dx / d) * strength * 4.5 * dt;
          ped.pushZ += (dz / d) * strength * 4.5 * dt;
        }
      }

      ped.x += ped.pushX * dt;
      ped.z += ped.pushZ * dt;
      ped.pushX *= Math.max(0, 1 - 4 * dt);
      ped.pushZ *= Math.max(0, 1 - 4 * dt);

      for (let k = 0; k < colliders.circles.length; k++) {
        const c = colliders.circles[k];
        const dx = ped.x - c.x;
        const dz = ped.z - c.z;
        const minD = c.radius + 0.35;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.8;
          ped.x += (dx / d) * push;
          ped.z += (dz / d) * push;
        }
      }

      ped.walkPhase += ped.speed * dt * 6.5;

      const y = getTerrainHeight(ped.x, ped.z);
      const bob = Math.sin(ped.walkPhase * 2) * 0.02;

      dummy.position.set(ped.x, y + 0.72 + bob, ped.z);
      dummy.rotation.set(0, ped.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ped.x, y + 1.2 + bob, ped.z);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      const stride = Math.sin(ped.walkPhase) * 0.14;
      dummy.position.set(ped.x + Math.cos(ped.yaw) * stride, y + 0.3, ped.z - Math.sin(ped.yaw) * stride);
      dummy.rotation.set(0, ped.yaw, Math.sin(ped.walkPhase) * 0.35);
      dummy.updateMatrix();
      legInst.setMatrixAt(i, dummy.matrix);
    }

    bodyInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    legInst.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    bodyGeo.dispose();
    headGeo.dispose();
    legGeo.dispose();
    bodyMat.dispose();
    headMat.dispose();
    legMat.dispose();
  };

  return { group, scatterAt, update, dispose };
}

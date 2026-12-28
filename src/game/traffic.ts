import * as THREE from 'three';
import { WorldCollisionData, getTerrainHeight } from './terrain';
import { ProceduralTextures } from './textures';
import { LightingMode, VehicleSpec } from './types';
import { TOYOTA_SPECS } from './vehicles/specs';
import type { BuiltVehicle } from './vehicles/procedural';
import { buildToyotaVehicle } from './vehicles/procedural';

interface RoadLoop {
  points: Array<{ x: number; z: number }>;
  speedMs: number;
  loop: boolean;
}

const JAMAL_LOOP: RoadLoop = {
  points: [
    { x: -110, z: 0 }, { x: -72, z: 0 }, { x: -10, z: 0 }, { x: 10, z: 0 },
    { x: 72, z: 0 }, { x: 108, z: 0 }, { x: 108, z: 58 }, { x: 72, z: 58 },
    { x: 0, z: 58 }, { x: -72, z: 58 }, { x: -108, z: 58 }, { x: -108, z: 0 },
  ],
  speedMs: 9.5,
  loop: true,
};

const QAHIRA_LOOP: RoadLoop = {
  points: [
    { x: 0, z: -98 }, { x: 0, z: -56 }, { x: 0, z: 0 }, { x: 0, z: 58 },
    { x: 72, z: 58 }, { x: 72, z: 0 }, { x: 72, z: -56 }, { x: 0, z: -56 },
  ],
  speedMs: 8.5,
  loop: true,
};

const ROUNDABOUT_LOOP: RoadLoop = {
  points: (() => {
    const pts: Array<{ x: number; z: number }> = [];
    const N = 24;
    const R = 15;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * R, z: Math.sin(a) * R });
    }
    return pts;
  })(),
  speedMs: 7.0,
  loop: true,
};

const PARKED_SPOTS: Array<{ x: number; z: number; yaw: number; specId: string }> = [
  { x: -46, z: -10.2, yaw: Math.PI / 2, specId: 'hilux-2025' },
  { x: 46, z: -10.2, yaw: Math.PI / 2, specId: 'camry-2014' },
  { x: -34, z: 10.2, yaw: -Math.PI / 2, specId: 'highlander-2022' },
  { x: 34, z: 10.2, yaw: -Math.PI / 2, specId: 'prado-2020' },
  { x: -68, z: 62, yaw: Math.PI, specId: 'lc-gxr-2016' },
  { x: 68, z: 62, yaw: 0, specId: 'prado-2026' },
  { x: 108, z: 20, yaw: 0, specId: 'camry-2026' },
  { x: -108, z: -20, yaw: Math.PI, specId: 'prius-2010' },
];

const MOVING_CONFIG: Array<{ loop: RoadLoop; specId: string; startDist: number }> = [
  { loop: JAMAL_LOOP, specId: 'hilux-2026', startDist: 0 },
  { loop: JAMAL_LOOP, specId: 'camry-2007', startDist: 140 },
  { loop: ROUNDABOUT_LOOP, specId: 'highlander-2006', startDist: 0 },
  { loop: QAHIRA_LOOP, specId: 'prado-2016', startDist: 60 },
];

export interface TrafficVehicle {
  mesh: BuiltVehicle;
  loop?: RoadLoop;
  loopDistance: number;
  loopLength: number;
  speed: number;
  parked: boolean;
  x: number;
  z: number;
  yaw: number;
  wheelSpin: number;
}

export interface TrafficSystem {
  group: THREE.Group;
  vehicles: TrafficVehicle[];
  update: (dt: number, elapsed: number, lightingMode: LightingMode) => void;
  dispose: () => void;
}

function polylineLength(pts: Array<{ x: number; z: number }>, loop: boolean): number {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  }
  if (loop) {
    const a = pts[pts.length - 1];
    const b = pts[0];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return len;
}

function sampleLoop(pts: Array<{ x: number; z: number }>, distance: number, loop: boolean) {
  const total = pts.length;
  let remaining = distance;
  const segCount = loop ? total : total - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % total];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.0001) continue;
    if (remaining <= segLen) {
      const t = remaining / segLen;
      return { x: a.x + dx * t, z: a.z + dz * t, tx: dx / segLen, tz: dz / segLen };
    }
    remaining -= segLen;
  }
  const a = pts[pts.length - 1];
  const b = pts[0];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: a.x, z: a.z, tx: dx / len, tz: dz / len };
}

function specById(id: string): VehicleSpec {
  return TOYOTA_SPECS.find((s) => s.id === id) ?? TOYOTA_SPECS[0];
}

export function buildTrafficSystem(
  textures: ProceduralTextures,
  colliders: WorldCollisionData
): TrafficSystem {
  const group = new THREE.Group();
  group.name = 'TaizTraffic';
  const vehicles: TrafficVehicle[] = [];

  const addVehicle = (
    loop: RoadLoop | null,
    spec: VehicleSpec,
    startOffset = 0,
    parkedYaw = 0,
    px = 0,
    pz = 0
  ) => {
    const mesh = buildToyotaVehicle(textures, spec);
    const tv: TrafficVehicle = {
      mesh,
      loop: loop ?? undefined,
      loopDistance: startOffset,
      loopLength: loop ? polylineLength(loop.points, loop.loop) : 0,
      speed: loop ? loop.speedMs : 0,
      parked: loop === null,
      x: 0,
      z: 0,
      yaw: parkedYaw,
      wheelSpin: 0,
    };

    if (loop) {
      const s = sampleLoop(loop.points, startOffset, loop.loop);
      tv.x = s.x;
      tv.z = s.z;
      tv.yaw = Math.atan2(s.tx, s.tz);
    } else {
      tv.x = px;
      tv.z = pz;
      tv.yaw = parkedYaw;
    }

    const y = getTerrainHeight(tv.x, tv.z);
    mesh.root.position.set(tv.x, y, tv.z);
    mesh.root.rotation.set(0, tv.yaw, 0);

    const radius = spec.chassisWidth * 0.5 + 0.45;
    const collider = { x: tv.x, z: tv.z, radius };
    colliders.circles.push(collider);
    (tv as TrafficVehicle & { _collider?: typeof collider })._collider = collider;

    vehicles.push(tv);
    group.add(mesh.root);
  };

  for (const m of MOVING_CONFIG) {
    addVehicle(m.loop, specById(m.specId), m.startDist);
  }
  for (const p of PARKED_SPOTS) {
    addVehicle(null, specById(p.specId), 0, p.yaw, p.x, p.z);
  }

  const update = (dt: number, _elapsed: number, lightingMode: LightingMode): void => {
    const headlights = lightingMode === 'sunset';
    for (const tv of vehicles) {
      if (tv.loop && !tv.parked) {
        tv.loopDistance += tv.speed * dt;
        if (tv.loopDistance >= tv.loopLength) tv.loopDistance -= tv.loopLength;
        const s = sampleLoop(tv.loop.points, tv.loopDistance, tv.loop.loop);
        tv.x = s.x;
        tv.z = s.z;
        const targetYaw = Math.atan2(s.tx, s.tz);
        let dy = targetYaw - tv.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        tv.yaw += dy * (1 - Math.exp(-10 * dt));
        tv.wheelSpin += (tv.speed / tv.mesh.spec.wheelRadius) * dt;

        const y = getTerrainHeight(tv.x, tv.z);
        const yNext = getTerrainHeight(tv.x + s.tx * 1.5, tv.z + s.tz * 1.5);
        const ySide = getTerrainHeight(tv.x - s.tz * 1.0, tv.z + s.tx * 1.0);
        const pitch = -Math.atan2(yNext - y, 1.5) * 0.5;
        const roll = Math.atan2(ySide - y, 1.0) * 0.35;
        tv.mesh.root.position.set(tv.x, y, tv.z);
        tv.mesh.root.rotation.set(pitch, tv.yaw, roll);
        for (let i = 0; i < 4; i++) {
          tv.mesh.wheelMeshes[i].rotation.x = tv.wheelSpin;
        }
        tv.mesh.setLights(headlights, false, false);
      } else {
        tv.mesh.setLights(headlights, false, false);
      }
      const c = (tv as TrafficVehicle & { _collider?: { x: number; z: number; radius: number } })._collider;
      if (c) {
        c.x = tv.x;
        c.z = tv.z;
      }
    }
  };

  return {
    group,
    vehicles,
    update,
    dispose: () => {
      for (const tv of vehicles) tv.mesh.dispose();
    },
  };
}

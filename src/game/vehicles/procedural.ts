import * as THREE from 'three';
import { ProceduralTextures } from '../textures';
import { VehicleSpec } from '../types';

/**
 * Exact BuiltVehicle contract expected by TaizGameEngine, traffic, and any
 * future caller. Kept here (not in shas.ts) to keep this module self-contained;
 * shas.ts re-exports it so the old import path still works everywhere.
 */
export interface BuiltVehicle {
  spec: VehicleSpec;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelGroups: THREE.Group[];
  wheelMeshes: THREE.Group[];
  steeringWheel: THREE.Group;
  headlightSpots: THREE.SpotLight[];
  headlightLensMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  hoodCameraLocal: THREE.Vector3;
  cockpitCameraLocal: THREE.Vector3;
  rearWheelLocals: [THREE.Vector3, THREE.Vector3];
  setLights: (headlightsOn: boolean, braking: boolean, handbrake: boolean) => void;
  dispose: () => void;
}

/**
 * Generic, class-aware procedural Toyota builder.
 * Per-class geometry differences:
 *  - pickup:  long flat bed, cargo rails, roll bar, high stance
 *  - suv:     enclosed cargo, roof rails, side steps, tall greenhouse
 *  - sedan:   three-box silhouette, low ride height, short overhangs
 *  - hybrid:  sleek fastback roofline, aerodynamic front, narrower track
 */
export function buildToyotaVehicle(
  textures: ProceduralTextures,
  spec: VehicleSpec
): BuiltVehicle {
  const disposables: Array<{ dispose: () => void }> = [];
  const cls = spec.vehicleClass ?? 'suv';

  const root = new THREE.Group();
  root.name = `${spec.id}_Root`;
  const bodyGroup = new THREE.Group();
  bodyGroup.name = `${spec.id}_Body`;
  root.add(bodyGroup);

  const L = spec.chassisLength;
  const W = spec.chassisWidth;
  const wheelR = spec.wheelRadius;
  const halfTrack = spec.trackWidth / 2;
  const halfBase = spec.wheelBase / 2;

  const accent = spec.accentColor ?? 0x2a2d33;
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.color,
    roughness: 0.24,
    metalness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
  });
  const paintAccentMat = new THREE.MeshPhysicalMaterial({
    color: accent,
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 0.7,
    clearcoatRoughness: 0.24,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({ color: '#171a1f', roughness: 0.66, metalness: 0.16 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#dfe5ec', roughness: 0.14, metalness: 0.95 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1c2b38',
    roughness: 0.07,
    metalness: 0.1,
    transparent: true,
    opacity: 0.34,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const tireMat = new THREE.MeshStandardMaterial({ map: textures.tireTread, roughness: 0.92, metalness: 0.03 });
  const sidewallMat = new THREE.MeshStandardMaterial({ color: '#14161a', roughness: 0.88, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.24, metalness: 0.92 });
  const caliperMat = new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.35, metalness: 0.5 });
  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc', emissive: '#fff3cf', emissiveIntensity: 0.28, roughness: 0.1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#5e0f0f', emissive: '#ff1e1e', emissiveIntensity: 0.22, roughness: 0.2,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: '#c26a12', emissive: '#f59e0b', emissiveIntensity: 0.2, roughness: 0.24,
  });
  const interiorMat = new THREE.MeshStandardMaterial({ color: '#231f1b', roughness: 0.86, metalness: 0.04 });
  const seatFabricMat = new THREE.MeshStandardMaterial({ color: '#4a4136', roughness: 0.94 });
  const dashMat = new THREE.MeshStandardMaterial({
    map: textures.dashboard, emissiveMap: textures.dashboard,
    emissive: '#6a827a', emissiveIntensity: 0.3, roughness: 0.65,
  });
  const plateMat = new THREE.MeshStandardMaterial({ map: textures.taizPlate, roughness: 0.42, metalness: 0.1 });
  const bedLinerMat = new THREE.MeshStandardMaterial({ color: '#1d2025', roughness: 0.94, metalness: 0.04 });

  disposables.push(
    paintMat, paintAccentMat, blackTrimMat, chromeMat, glassMat,
    tireMat, sidewallMat, rimMat, caliperMat, headlightLensMat, brakeLightMat,
    indicatorMat, interiorMat, seatFabricMat, dashMat, plateMat, bedLinerMat
  );

  const addBox = (
    parent: THREE.Object3D, w: number, h: number, l: number,
    x: number, y: number, z: number, mat: THREE.Material, castShadow = true
  ) => {
    const g = new THREE.BoxGeometry(w, h, l);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    disposables.push(g);
    return m;
  };

  const base = spec.rideHeight + 0.34;
  const floorY = base;

  // ---- Underbody frame + axles ----
  addBox(bodyGroup, W * 0.5, 0.22, L * 0.9, 0, floorY - 0.14, 0, blackTrimMat);
  const axleGeo = new THREE.CylinderGeometry(0.08, 0.08, spec.trackWidth + 0.06, 10);
  axleGeo.rotateZ(Math.PI / 2);
  const fAxle = new THREE.Mesh(axleGeo, blackTrimMat);
  fAxle.position.set(0, wheelR, halfBase);
  root.add(fAxle);
  const rAxle = new THREE.Mesh(axleGeo, blackTrimMat);
  rAxle.position.set(0, wheelR, -halfBase);
  root.add(rAxle);
  disposables.push(axleGeo);
  const diffGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const fDiff = new THREE.Mesh(diffGeo, blackTrimMat);
  fDiff.position.set(0.15, wheelR, halfBase);
  root.add(fDiff);
  const rDiff = new THREE.Mesh(diffGeo, blackTrimMat);
  rDiff.position.set(0, wheelR, -halfBase);
  root.add(rDiff);
  disposables.push(diffGeo);

  // ---- Bumpers ----
  const bumperLen = W * 1.04;
  const bumperDepth = cls === 'pickup' ? 0.26 : 0.2;
  const bumperY = floorY + 0.04;
  addBox(bodyGroup, bumperLen, 0.24, bumperDepth, 0, bumperY, L / 2 + 0.04, cls === 'pickup' ? blackTrimMat : paintAccentMat);
  addBox(bodyGroup, bumperLen, 0.22, bumperDepth, 0, bumperY, -L / 2 - 0.02, cls === 'pickup' ? blackTrimMat : paintAccentMat);

  // ---- Front grille + lights ----
  const grilleMat = cls === 'sedan' || cls === 'hybrid' ? blackTrimMat : chromeMat;
  addBox(bodyGroup, W * 0.56, 0.24, 0.08, 0, floorY + 0.34, L / 2 - 0.02, grilleMat);
  addBox(bodyGroup, W * 0.62, 0.05, 0.1, 0, floorY + 0.48, L / 2, chromeMat);
  addBox(bodyGroup, W * 0.62, 0.05, 0.1, 0, floorY + 0.2, L / 2, chromeMat);
  addBox(bodyGroup, W * 0.3, 0.18, 0.08, -W * 0.34, floorY + 0.32, L / 2 - 0.02, headlightLensMat, false);
  addBox(bodyGroup, W * 0.3, 0.18, 0.08, W * 0.34, floorY + 0.32, L / 2 - 0.02, headlightLensMat, false);
  addBox(bodyGroup, 0.12, 0.1, 0.08, -W * 0.42, floorY + 0.16, L / 2, indicatorMat, false);
  addBox(bodyGroup, 0.12, 0.1, 0.08, W * 0.42, floorY + 0.16, L / 2, indicatorMat, false);

  // ---- Tail lights ----
  addBox(bodyGroup, 0.28, 0.16, 0.08, -W * 0.34, floorY + 0.34, -L / 2 + 0.02, brakeLightMat, false);
  addBox(bodyGroup, 0.28, 0.16, 0.08, W * 0.34, floorY + 0.34, -L / 2 + 0.02, brakeLightMat, false);

  // ---- Plates + exhaust ----
  const plateGeo = new THREE.PlaneGeometry(0.5, 0.18);
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, floorY + 0.02, L / 2 + 0.16);
  bodyGroup.add(frontPlate);
  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, floorY + 0.24, -L / 2 - 0.06);
  rearPlate.rotation.y = Math.PI;
  bodyGroup.add(rearPlate);
  disposables.push(plateGeo);

  const exhGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.55, 8);
  exhGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhGeo, chromeMat);
  exhaust.position.set(W * 0.28, floorY - 0.12, -L / 2 - 0.02);
  bodyGroup.add(exhaust);
  disposables.push(exhGeo);

  // ---- Mirrors + door handles ----
  [-1, 1].forEach((s) => {
    addBox(bodyGroup, 0.12, 0.06, 0.08, s * (halfTrack + 0.06), floorY + 0.92, L * 0.15, blackTrimMat);
    addBox(bodyGroup, 0.14, 0.18, 0.1, s * (halfTrack + 0.16), floorY + 0.94, L * 0.15, chromeMat);
    addBox(bodyGroup, 0.05, 0.05, 0.16, s * (W / 2 - 0.03), floorY + 0.62, -L * 0.05, chromeMat, false);
    addBox(bodyGroup, 0.05, 0.05, 0.16, s * (W / 2 - 0.03), floorY + 0.62, L * 0.05, chromeMat, false);
  });

  // ==================== CAB + CARGO (per class) ====================
  let roofFrontZ = 0;
  let roofRearZ = 0;

  if (cls === 'pickup') {
    const hoodLen = L * 0.28;
    addBox(bodyGroup, W * 0.98, 0.62, hoodLen, 0, floorY + 0.36, L / 2 - hoodLen / 2 - 0.05, paintMat);
    addBox(bodyGroup, W * 0.75, 0.1, hoodLen * 0.85, 0, floorY + 0.72, L / 2 - hoodLen / 2 - 0.05, paintMat);
    const cabLen = L * 0.28;
    const cabCenterZ = L / 2 - hoodLen - cabLen / 2 - 0.05;
    addBox(bodyGroup, W * 0.98, 0.62, cabLen, 0, floorY + 0.36, cabCenterZ, paintMat);
    addBox(bodyGroup, W * 0.96, 0.1, cabLen, 0, floorY + 1.44, cabCenterZ, paintMat);
    roofFrontZ = cabCenterZ + cabLen / 2;
    roofRearZ = cabCenterZ - cabLen / 2;
    addBox(bodyGroup, 0.1, 0.72, 0.1, -W * 0.44, floorY + 1.08, roofFrontZ, paintMat);
    addBox(bodyGroup, 0.1, 0.72, 0.1, W * 0.44, floorY + 1.08, roofFrontZ, paintMat);
    addBox(bodyGroup, 0.1, 0.72, 0.1, -W * 0.44, floorY + 1.08, roofRearZ, paintMat);
    addBox(bodyGroup, 0.1, 0.72, 0.1, W * 0.44, floorY + 1.08, roofRearZ, paintMat);
    const wsGeo = new THREE.PlaneGeometry(W * 0.82, 0.66);
    const ws = new THREE.Mesh(wsGeo, glassMat);
    ws.position.set(0, floorY + 1.08, roofFrontZ + 0.02);
    ws.rotation.x = -0.22;
    ws.rotation.y = Math.PI;
    ws.renderOrder = 2;
    bodyGroup.add(ws);
    disposables.push(wsGeo);
    const swGeo = new THREE.PlaneGeometry(cabLen * 0.72, 0.5);
    [-1, 1].forEach((s) => {
      const sw = new THREE.Mesh(swGeo, glassMat);
      sw.position.set(s * (W * 0.49), floorY + 1.05, cabCenterZ);
      sw.rotation.y = s < 0 ? -Math.PI / 2 : Math.PI / 2;
      sw.renderOrder = 2;
      bodyGroup.add(sw);
    });
    disposables.push(swGeo);

    const bedLen = L - hoodLen - cabLen - 0.1;
    const bedCenterZ = -L / 2 + bedLen / 2 + 0.05;
    addBox(bodyGroup, W * 0.94, 0.12, bedLen, 0, floorY + 0.08, bedCenterZ, bedLinerMat);
    addBox(bodyGroup, 0.12, 0.55, bedLen, -W * 0.44, floorY + 0.42, bedCenterZ, paintMat);
    addBox(bodyGroup, 0.12, 0.55, bedLen, W * 0.44, floorY + 0.42, bedCenterZ, paintMat);
    addBox(bodyGroup, W * 0.94, 0.55, 0.1, 0, floorY + 0.42, bedCenterZ - bedLen / 2, paintMat);

    if (spec.id === 'shas-2026') {
      const rbGeo = new THREE.CylinderGeometry(0.04, 0.04, W * 0.86, 8);
      rbGeo.rotateZ(Math.PI / 2);
      const rb = new THREE.Mesh(rbGeo, blackTrimMat);
      rb.position.set(0, floorY + 1.25, roofRearZ - 0.05);
      bodyGroup.add(rb);
      const rpGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8);
      [-W * 0.42, W * 0.42].forEach((px) => {
        const p = new THREE.Mesh(rpGeo, blackTrimMat);
        p.position.set(px, floorY + 0.9, roofRearZ - 0.05);
        bodyGroup.add(p);
      });
      disposables.push(rbGeo, rpGeo);
    }
  } else if (cls === 'suv') {
    const hoodLen = L * 0.24;
    addBox(bodyGroup, W * 0.98, 0.66, hoodLen, 0, floorY + 0.38, L / 2 - hoodLen / 2 - 0.05, paintMat);
    addBox(bodyGroup, W * 0.78, 0.1, hoodLen * 0.9, 0, floorY + 0.76, L / 2 - hoodLen / 2 - 0.05, paintMat);
    const mainLen = L - hoodLen - 0.1;
    const mainCenterZ = -hoodLen / 2 - 0.05;
    addBox(bodyGroup, W * 0.98, 0.7, mainLen, 0, floorY + 0.42, mainCenterZ, paintMat);
    addBox(bodyGroup, W * 0.96, 1.32, mainLen, 0, floorY + 1.3, mainCenterZ, paintMat);
    const roofY = floorY + 1.98;
    addBox(bodyGroup, W * 0.9, 0.08, mainLen * 0.94, 0, roofY, mainCenterZ, paintMat);
    roofFrontZ = mainCenterZ + mainLen * 0.48;
    roofRearZ = mainCenterZ - mainLen * 0.48;
    [-1, 1].forEach((s) => {
      addBox(bodyGroup, 0.06, 0.06, mainLen * 0.9, s * (W * 0.38), roofY + 0.08, mainCenterZ, blackTrimMat);
    });
    [-1, 1].forEach((s) => {
      addBox(bodyGroup, 0.09, 0.72, 0.09, s * (W * 0.46), floorY + 1.12, roofFrontZ, paintMat);
      addBox(bodyGroup, 0.09, 0.72, 0.09, s * (W * 0.46), floorY + 1.12, roofRearZ, paintMat);
    });
    const wsGeo = new THREE.PlaneGeometry(W * 0.82, 0.68);
    const ws = new THREE.Mesh(wsGeo, glassMat);
    ws.position.set(0, floorY + 1.15, roofFrontZ + 0.02);
    ws.rotation.x = -0.26;
    ws.rotation.y = Math.PI;
    ws.renderOrder = 2;
    bodyGroup.add(ws);
    const rw = new THREE.Mesh(wsGeo, glassMat);
    rw.position.set(0, floorY + 1.15, roofRearZ - 0.02);
    rw.renderOrder = 2;
    bodyGroup.add(rw);
    const swGeo = new THREE.PlaneGeometry(mainLen * 0.72, 0.52);
    [-1, 1].forEach((s) => {
      const sw = new THREE.Mesh(swGeo, glassMat);
      sw.position.set(s * (W * 0.49), floorY + 1.15, mainCenterZ);
      sw.rotation.y = s < 0 ? -Math.PI / 2 : Math.PI / 2;
      sw.renderOrder = 2;
      bodyGroup.add(sw);
    });
    disposables.push(wsGeo, swGeo);
    [-1, 1].forEach((s) => {
      addBox(bodyGroup, 0.2, 0.06, L * 0.45, s * (W * 0.5 + 0.02), floorY - 0.04, 0, blackTrimMat);
    });
  } else if (cls === 'sedan') {
    const hoodLen = L * 0.3;
    const trunkLen = L * 0.26;
    const cabinLen = L - hoodLen - trunkLen - 0.05;
    addBox(bodyGroup, W * 0.98, 0.56, hoodLen, 0, floorY + 0.32, L / 2 - hoodLen / 2 - 0.02, paintMat);
    addBox(bodyGroup, W * 0.72, 0.08, hoodLen * 0.9, 0, floorY + 0.64, L / 2 - hoodLen / 2 - 0.02, paintMat);
    const cabinCenterZ = L / 2 - hoodLen - cabinLen / 2 - 0.02;
    addBox(bodyGroup, W * 0.98, 0.6, cabinLen, 0, floorY + 0.34, cabinCenterZ, paintMat);
    addBox(bodyGroup, W * 0.86, 0.08, cabinLen * 0.72, 0, floorY + 1.18, cabinCenterZ, paintMat);
    roofFrontZ = cabinCenterZ + cabinLen * 0.36;
    roofRearZ = cabinCenterZ - cabinLen * 0.36;
    [-1, 1].forEach((s) => {
      const a = addBox(bodyGroup, 0.08, 0.6, 0.08, s * (W * 0.44), floorY + 0.9, roofFrontZ, paintMat);
      a.rotation.x = -0.5;
      const c = addBox(bodyGroup, 0.08, 0.6, 0.08, s * (W * 0.44), floorY + 0.9, roofRearZ, paintMat);
      c.rotation.x = 0.5;
    });
    const wsGeo = new THREE.PlaneGeometry(W * 0.82, 0.6);
    const ws = new THREE.Mesh(wsGeo, glassMat);
    ws.position.set(0, floorY + 0.94, roofFrontZ + 0.02);
    ws.rotation.x = -0.55;
    ws.rotation.y = Math.PI;
    ws.renderOrder = 2;
    bodyGroup.add(ws);
    const rw = new THREE.Mesh(wsGeo, glassMat);
    rw.position.set(0, floorY + 0.94, roofRearZ - 0.02);
    rw.rotation.x = 0.55;
    rw.renderOrder = 2;
    bodyGroup.add(rw);
    const swGeo = new THREE.PlaneGeometry(cabinLen * 0.6, 0.44);
    [-1, 1].forEach((s) => {
      const sw = new THREE.Mesh(swGeo, glassMat);
      sw.position.set(s * (W * 0.49), floorY + 0.9, cabinCenterZ);
      sw.rotation.y = s < 0 ? -Math.PI / 2 : Math.PI / 2;
      sw.renderOrder = 2;
      bodyGroup.add(sw);
    });
    disposables.push(wsGeo, swGeo);
    addBox(bodyGroup, W * 0.98, 0.52, trunkLen, 0, floorY + 0.3, -L / 2 + trunkLen / 2 + 0.02, paintMat);
    addBox(bodyGroup, W * 0.94, 0.06, trunkLen * 0.96, 0, floorY + 0.58, -L / 2 + trunkLen / 2 + 0.02, paintMat);
  } else {
    // hybrid fastback
    const noseLen = L * 0.3;
    addBox(bodyGroup, W * 0.96, 0.46, noseLen, 0, floorY + 0.28, L / 2 - noseLen / 2 - 0.02, paintMat);
    const mainLen = L - noseLen - 0.02;
    const mainCenterZ = -noseLen / 2 - 0.02;
    addBox(bodyGroup, W * 0.96, 0.5, mainLen, 0, floorY + 0.3, mainCenterZ, paintMat);
    addBox(bodyGroup, W * 0.82, 0.62, mainLen * 0.9, 0, floorY + 0.86, mainCenterZ, paintMat);
    roofFrontZ = mainCenterZ + mainLen * 0.42;
    roofRearZ = mainCenterZ - mainLen * 0.48;
    const wsGeo = new THREE.PlaneGeometry(W * 0.78, 0.68);
    const ws = new THREE.Mesh(wsGeo, glassMat);
    ws.position.set(0, floorY + 0.82, roofFrontZ);
    ws.rotation.x = -0.62;
    ws.rotation.y = Math.PI;
    ws.renderOrder = 2;
    bodyGroup.add(ws);
    const rb = new THREE.Mesh(wsGeo, glassMat);
    rb.position.set(0, floorY + 0.82, roofRearZ);
    rb.rotation.x = 0.62;
    rb.renderOrder = 2;
    bodyGroup.add(rb);
    const swGeo = new THREE.PlaneGeometry(mainLen * 0.62, 0.42);
    [-1, 1].forEach((s) => {
      const sw = new THREE.Mesh(swGeo, glassMat);
      sw.position.set(s * (W * 0.48), floorY + 0.8, mainCenterZ);
      sw.rotation.y = s < 0 ? -Math.PI / 2 : Math.PI / 2;
      sw.renderOrder = 2;
      bodyGroup.add(sw);
    });
    disposables.push(wsGeo, swGeo);
  }

  // Fenders over wheels
  const fenderW = 0.14;
  const fenderThick = cls === 'sedan' || cls === 'hybrid' ? 0.1 : 0.14;
  [
    [-halfTrack - fenderW * 0.15, halfBase],
    [halfTrack + fenderW * 0.15, halfBase],
    [-halfTrack - fenderW * 0.15, -halfBase],
    [halfTrack + fenderW * 0.15, -halfBase],
  ].forEach(([fx, fz]) => {
    addBox(bodyGroup, fenderW, fenderThick, wheelR * 2.2, fx, floorY + fenderThick * 0.35, fz, blackTrimMat);
  });

  // ---- Interior + steering wheel ----
  addBox(bodyGroup, W * 0.86, 0.34, 0.4, 0, floorY + 0.62, roofFrontZ - 0.12, interiorMat);
  const dashGeo = new THREE.PlaneGeometry(W * 0.76, 0.26);
  const dashPanel = new THREE.Mesh(dashGeo, dashMat);
  dashPanel.position.set(0, floorY + 0.68, roofFrontZ - 0.32);
  dashPanel.rotation.y = Math.PI;
  bodyGroup.add(dashPanel);
  disposables.push(dashGeo);
  addBox(bodyGroup, 0.52, 0.16, 0.5, -0.4, floorY + 0.34, 0, seatFabricMat);
  addBox(bodyGroup, 0.52, 0.56, 0.12, -0.4, floorY + 0.62, -0.2, seatFabricMat);
  addBox(bodyGroup, 0.52, 0.16, 0.5, 0.4, floorY + 0.34, 0, seatFabricMat);
  addBox(bodyGroup, 0.52, 0.56, 0.12, 0.4, floorY + 0.62, -0.2, seatFabricMat);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.4, floorY + 0.68, roofFrontZ - 0.36);
  steeringWheel.rotation.x = 0.4;
  const swRingGeo = new THREE.TorusGeometry(0.17, 0.022, 10, 20);
  const swRing = new THREE.Mesh(swRingGeo, blackTrimMat);
  steeringWheel.add(swRing);
  const swHubGeo = new THREE.BoxGeometry(0.13, 0.08, 0.05);
  steeringWheel.add(new THREE.Mesh(swHubGeo, blackTrimMat));
  const swSpokeGeo = new THREE.BoxGeometry(0.3, 0.03, 0.03);
  steeringWheel.add(new THREE.Mesh(swSpokeGeo, chromeMat));
  bodyGroup.add(steeringWheel);
  disposables.push(swRingGeo, swHubGeo, swSpokeGeo);

  // ---- Wheels + calipers ----
  const wheelCoords: Array<[number, number]> = [
    [halfTrack, halfBase],
    [-halfTrack, halfBase],
    [halfTrack, -halfBase],
    [-halfTrack, -halfBase],
  ];
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.32, 20, 1, false);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelR * 0.62, wheelR * 0.62, 0.34, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.2, wheelR * 0.2, 0.38, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.35, wheelR * 0.14, wheelR * 1.1);
  const caliperGeo = new THREE.BoxGeometry(0.1, wheelR * 0.55, wheelR * 0.35);
  disposables.push(tireGeo, rimGeo, hubGeo, spokeGeo, caliperGeo);

  const wheelGroups: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  for (const [wx, wz] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wheelR, wz);
    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, [tireMat, sidewallMat, sidewallMat]);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);
    spinGroup.add(new THREE.Mesh(rimGeo, rimMat));
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeGeo, blackTrimMat);
      sp.rotation.x = (s * Math.PI) / 5;
      spinGroup.add(sp);
    }
    spinGroup.add(new THREE.Mesh(hubGeo, chromeMat));
    pivot.add(spinGroup);
    root.add(pivot);
    wheelGroups.push(pivot);
    wheelMeshes.push(spinGroup);
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx * 0.02, wheelR * 0.15, wz * 0.02);
    pivot.add(caliper);
  }

  // ---- Headlight SpotLights ----
  const headlightSpots: THREE.SpotLight[] = [];
  [-W * 0.34, W * 0.34].forEach((hx) => {
    const spot = new THREE.SpotLight('#fff3cf', 0, 52, Math.PI * 0.22, 0.55, 1.4);
    spot.position.set(hx, floorY + 0.32, L / 2 + 0.06);
    spot.target.position.set(hx * 0.5, floorY - 0.5, L / 2 + 20);
    bodyGroup.add(spot);
    bodyGroup.add(spot.target);
    headlightSpots.push(spot);
  });

  // ---- Contact shadow ----
  const shadowGeo = new THREE.PlaneGeometry(W * 1.7, L * 1.22);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow, transparent: true, depthWrite: false, opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.06;
  root.add(contactShadow);
  disposables.push(shadowGeo, shadowMat);

  const setLights = (headlightsOn: boolean, braking: boolean, handbrake: boolean) => {
    headlightLensMat.emissiveIntensity = headlightsOn ? 2.4 : 0.25;
    for (const s of headlightSpots) s.intensity = headlightsOn ? 105 : 0;
    const brakeActive = braking || handbrake;
    brakeLightMat.emissiveIntensity = brakeActive ? 3.0 : headlightsOn ? 0.95 : 0.16;
    indicatorMat.emissiveIntensity = brakeActive ? 0.9 : 0.2;
  };

  const hoodCameraLocal = new THREE.Vector3(0, floorY + 0.92, L * 0.28);
  const cockpitCameraLocal = new THREE.Vector3(0.4, floorY + 1.08, roofFrontZ - 0.5);
  const rearZ = -halfBase;
  const rearWheelLocals: [THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(halfTrack, 0.18, rearZ),
    new THREE.Vector3(-halfTrack, 0.18, rearZ),
  ];

  return {
    spec,
    root,
    bodyGroup,
    wheelGroups,
    wheelMeshes,
    steeringWheel,
    headlightSpots,
    headlightLensMat,
    brakeLightMat,
    contactShadow,
    hoodCameraLocal,
    cockpitCameraLocal,
    rearWheelLocals,
    setLights,
    dispose: () => { disposables.forEach((d) => d.dispose()); },
  };
}

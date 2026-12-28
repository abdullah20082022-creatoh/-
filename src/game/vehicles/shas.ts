import * as THREE from 'three';
import { ProceduralTextures } from '../textures';
import { VehicleSpec } from '../types';

export const SHAS_2026_SPEC: VehicleSpec = {
  id: 'shas-2026',
  name: '2026 Land Cruiser Shas',
  arabicName: 'شاص ٢٠٢٦',
  year: 2026,
  color: 0xd4be92, // Classic Yemeni / Gulf desert beige Shas
  maxSpeedKmh: 162,
  maxReverseKmh: 38,
  engineForce: 19.5,
  brakeForce: 28.0,
  handbrakeForce: 32.0,
  mass: 2180,
  wheelBase: 3.18,
  trackWidth: 1.72,
  wheelRadius: 0.48,
  rideHeight: 0.46,
  suspensionRest: 0.42,
  suspensionStiffness: 42,
  suspensionDamping: 7.2,
  steerAngleMax: 0.52,
  chassisWidth: 1.94,
  chassisLength: 5.22,
  chassisHeight: 1.96,
  driverDoorOffset: { x: -1.68, z: 0.42 },
};

export interface BuiltVehicle {
  spec: VehicleSpec;
  root: THREE.Group;
  bodyGroup: THREE.Group; // pitches/rolls/bounces independently on suspension
  wheelGroups: THREE.Group[]; // [FL, FR, RL, RR] vertical suspension travel + steering
  wheelMeshes: THREE.Group[]; // spinning hub/tire assemblies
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

export function buildShasVehicle(
  textures: ProceduralTextures,
  spec: VehicleSpec = SHAS_2026_SPEC
): BuiltVehicle {
  const disposables: Array<{ dispose: () => void }> = [];

  const root = new THREE.Group();
  root.name = 'Shas2026_Root';

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Shas2026_Body';
  root.add(bodyGroup);

  // Materials
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.color,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
  });
  const blackTrimMat = new THREE.MeshStandardMaterial({
    color: '#1b1d21',
    roughness: 0.68,
    metalness: 0.15,
  });
  const bullBarMat = new THREE.MeshStandardMaterial({
    color: '#14161a',
    roughness: 0.48,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d8dee6',
    roughness: 0.16,
    metalness: 0.94,
  });
  const bedLinerMat = new THREE.MeshStandardMaterial({
    color: '#222529',
    roughness: 0.92,
    metalness: 0.05,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#1d2d3a',
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.36,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTread,
    roughness: 0.92,
    metalness: 0.04,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: '#181a1e',
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#b8bec6',
    roughness: 0.28,
    metalness: 0.88,
  });
  const coilMat = new THREE.MeshStandardMaterial({
    color: '#d97706', // off-road heavy-duty amber coil springs
    roughness: 0.35,
    metalness: 0.5,
  });
  const headlightLensMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fff4cf',
    emissiveIntensity: 0.3,
    roughness: 0.1,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: '#6e1111',
    emissive: '#ff1e1e',
    emissiveIntensity: 0.22,
    roughness: 0.22,
  });
  const indicatorMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    emissive: '#f59e0b',
    emissiveIntensity: 0.2,
    roughness: 0.25,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#25211c',
    roughness: 0.85,
    metalness: 0.04,
  });
  const seatFabricMat = new THREE.MeshStandardMaterial({
    color: '#4f463a',
    roughness: 0.92,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    map: textures.dashboard,
    emissiveMap: textures.dashboard,
    emissive: '#6a827a',
    emissiveIntensity: 0.32,
    roughness: 0.65,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    map: textures.taizPlate,
    roughness: 0.4,
    metalness: 0.1,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#7c4524', // iconic heritage Land Cruiser side decal stripe tone
    roughness: 0.45,
  });

  disposables.push(
    paintMat,
    blackTrimMat,
    bullBarMat,
    chromeMat,
    bedLinerMat,
    glassMat,
    tireMat,
    sidewallMat,
    rimMat,
    coilMat,
    headlightLensMat,
    brakeLightMat,
    indicatorMat,
    interiorMat,
    seatFabricMat,
    dashMat,
    plateMat,
    stripeMat
  );

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true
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

  // NOTE: Vehicle faces +Z forward! (Front hood at +Z, cargo bed at -Z)
  const base = 0.82; // Chassis bottom clearance above ground (tall iconic Shas stance)

  // --- UNDERBODY LADDER FRAME & AXLES ---
  addBox(bodyGroup, 0.96, 0.24, 4.78, 0, base - 0.08, 0, blackTrimMat);
  // Front & rear solid axle tubes (visual signature of real Shas)
  const axleGeo = new THREE.CylinderGeometry(0.085, 0.085, spec.trackWidth + 0.08, 10);
  axleGeo.rotateZ(Math.PI / 2);
  const fAxle = new THREE.Mesh(axleGeo, blackTrimMat);
  fAxle.position.set(0, spec.wheelRadius, 1.58);
  root.add(fAxle);
  const rAxle = new THREE.Mesh(axleGeo, blackTrimMat);
  rAxle.position.set(0, spec.wheelRadius, -1.6);
  root.add(rAxle);
  disposables.push(axleGeo);

  // Differential pumpkins
  const diffGeo = new THREE.SphereGeometry(0.18, 10, 10);
  const fDiff = new THREE.Mesh(diffGeo, blackTrimMat);
  fDiff.position.set(0.16, spec.wheelRadius, 1.58);
  root.add(fDiff);
  const rDiff = new THREE.Mesh(diffGeo, blackTrimMat);
  rDiff.position.set(0, spec.wheelRadius, -1.6);
  root.add(rDiff);
  disposables.push(diffGeo);

  // Heavy-duty suspension coil springs (visible above axles)
  const springGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.34, 8);
  [
    [-0.62, 1.58],
    [0.62, 1.58],
    [-0.62, -1.6],
    [0.62, -1.6],
  ].forEach(([sx, sz]) => {
    const sp = new THREE.Mesh(springGeo, coilMat);
    sp.position.set(sx, spec.wheelRadius + 0.26, sz);
    bodyGroup.add(sp);
  });
  disposables.push(springGeo);

  // --- LOWER BODY (Front hood bay + Cab floor + Rear Cargo Bed walls) ---
  // Engine bay & sculpted front hood (+Z = +0.72 to +2.42)
  addBox(bodyGroup, 1.88, 0.64, 1.62, 0, base + 0.34, 1.58, paintMat);
  // 2026 Shas raised boxy hood bulge
  addBox(bodyGroup, 1.46, 0.14, 1.38, 0, base + 0.7, 1.54, paintMat);
  // Hood side fender shoulders
  addBox(bodyGroup, 0.2, 0.06, 1.52, -0.84, base + 0.67, 1.58, paintMat);
  addBox(bodyGroup, 0.2, 0.06, 1.52, 0.84, base + 0.67, 1.58, paintMat);

  // Heritage side stripes (subtle classic Toyota 70-series Shas accent)
  addBox(bodyGroup, 0.025, 0.11, 4.7, -0.955, base + 0.44, -0.05, stripeMat, false);
  addBox(bodyGroup, 0.025, 0.11, 4.7, 0.955, base + 0.44, -0.05, stripeMat, false);

  // Rear Cargo Bed (long classic single-cab pickup bed: z = -2.52 to -0.32)
  addBox(bodyGroup, 1.88, 0.16, 2.24, 0, base + 0.08, -1.42, bedLinerMat);
  // Left & Right bed outer walls
  addBox(bodyGroup, 0.14, 0.66, 2.24, -0.88, base + 0.44, -1.42, paintMat);
  addBox(bodyGroup, 0.14, 0.66, 2.24, 0.88, base + 0.44, -1.42, paintMat);
  // Bed front bulkhead behind cab
  addBox(bodyGroup, 1.86, 0.66, 0.12, 0, base + 0.44, -0.34, paintMat);
  // Rear tailgate (with subtle embossed trim)
  addBox(bodyGroup, 1.86, 0.66, 0.12, 0, base + 0.44, -2.5, paintMat);
  // Bed rail black caps
  addBox(bodyGroup, 0.16, 0.05, 2.26, -0.88, base + 0.78, -1.42, blackTrimMat);
  addBox(bodyGroup, 0.16, 0.05, 2.26, 0.88, base + 0.78, -1.42, blackTrimMat);

  // Iconic steel headache rack / roll bar in cargo bed
  const barGeo = new THREE.CylinderGeometry(0.042, 0.042, 1.68, 8);
  const rollTop = new THREE.Mesh(barGeo, bullBarMat);
  rollTop.rotation.z = Math.PI / 2;
  rollTop.position.set(0, base + 1.38, -0.46);
  rollTop.castShadow = true;
  bodyGroup.add(rollTop);
  const postGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.74, 8);
  [-0.78, 0.78].forEach((px) => {
    const post = new THREE.Mesh(postGeo, bullBarMat);
    post.position.set(px, base + 1.05, -0.46);
    post.castShadow = true;
    bodyGroup.add(post);

    const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.05, 8), bullBarMat);
    stay.position.set(px, base + 1.06, -0.92);
    stay.rotation.x = 0.72;
    bodyGroup.add(stay);
    disposables.push(stay.geometry);
  });
  disposables.push(barGeo, postGeo);

  // Spare tire tucked inside cargo bed near bulkhead (classic Shas overland detail)
  const bedSpareGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.24, 16);
  bedSpareGeo.rotateZ(Math.PI / 2);
  const bedSpare = new THREE.Mesh(bedSpareGeo, sidewallMat);
  bedSpare.position.set(0.68, base + 0.56, -0.82);
  bedSpare.rotation.y = 0.12;
  bedSpare.castShadow = true;
  bodyGroup.add(bedSpare);
  disposables.push(bedSpareGeo);

  // Cargo bed wooden crate & blue/red fuel jerrycan for Yemeni roadtrip authenticity
  const crateMat = new THREE.MeshStandardMaterial({ color: '#8f673f', roughness: 0.9 });
  addBox(bodyGroup, 0.62, 0.42, 0.58, -0.44, base + 0.36, -0.92, crateMat);
  const jerryMat = new THREE.MeshStandardMaterial({ color: '#b42318', roughness: 0.42, metalness: 0.3 });
  addBox(bodyGroup, 0.22, 0.44, 0.34, -0.62, base + 0.38, -1.62, jerryMat);
  disposables.push(crateMat, jerryMat);

  // --- SINGLE CABIN (z = -0.28 to +0.84) ---
  // Lower cab doors/tub (hollow inside for cockpit view!)
  addBox(bodyGroup, 1.9, 0.14, 1.24, 0, base + 0.08, 0.28, interiorMat);
  addBox(bodyGroup, 0.12, 0.66, 1.24, -0.89, base + 0.44, 0.28, paintMat); // Left door
  addBox(bodyGroup, 0.12, 0.66, 1.24, 0.89, base + 0.44, 0.28, paintMat); // Right door
  // Cab rear lower panel
  addBox(bodyGroup, 1.88, 0.66, 0.12, 0, base + 0.44, -0.28, paintMat);

  // Cabin Pillars (A-pillars slightly raked, sturdy B-pillars)
  const aPillarL = addBox(bodyGroup, 0.11, 0.72, 0.12, -0.84, base + 1.08, 0.82, paintMat);
  aPillarL.rotation.x = -0.24;
  const aPillarR = addBox(bodyGroup, 0.11, 0.72, 0.12, 0.84, base + 1.08, 0.82, paintMat);
  aPillarR.rotation.x = -0.24;
  addBox(bodyGroup, 0.14, 0.7, 0.14, -0.84, base + 1.08, -0.26, paintMat);
  addBox(bodyGroup, 0.14, 0.7, 0.14, 0.84, base + 1.08, -0.26, paintMat);

  // Cabin roof
  addBox(bodyGroup, 1.82, 0.12, 1.22, 0, base + 1.44, 0.24, paintMat);
  // Roof gutter trim & black roof rack
  addBox(bodyGroup, 1.56, 0.06, 0.08, 0, base + 1.55, 0.56, blackTrimMat);
  addBox(bodyGroup, 1.56, 0.06, 0.08, 0, base + 1.55, -0.06, blackTrimMat);
  addBox(bodyGroup, 0.08, 0.08, 0.86, -0.76, base + 1.53, 0.25, blackTrimMat);
  addBox(bodyGroup, 0.08, 0.08, 0.86, 0.76, base + 1.53, 0.25, blackTrimMat);
  // Roof LED light bar accent
  const lightBarLensMat = new THREE.MeshStandardMaterial({
    color: '#e5e7eb',
    emissive: '#fff4d4',
    emissiveIntensity: 0.25,
    roughness: 0.15,
  });
  addBox(bodyGroup, 1.18, 0.09, 0.09, 0, base + 1.55, 0.68, blackTrimMat);
  addBox(bodyGroup, 1.08, 0.055, 0.02, 0, base + 1.55, 0.73, lightBarLensMat, false);
  disposables.push(lightBarLensMat);

  // Windshield & Side/Rear glass (depthWrite: false so interior stays razor sharp!)
  const wsGeo = new THREE.PlaneGeometry(1.58, 0.68);
  const ws = new THREE.Mesh(wsGeo, glassMat);
  ws.position.set(0, base + 1.08, 0.84);
  ws.rotation.x = -0.24;
  ws.rotation.y = Math.PI; // face forward +Z
  ws.renderOrder = 2;
  bodyGroup.add(ws);
  const wsBack = new THREE.Mesh(wsGeo, glassMat);
  wsBack.position.set(0, base + 1.08, 0.835);
  wsBack.rotation.x = -0.24;
  wsBack.renderOrder = 2;
  bodyGroup.add(wsBack);

  const rearWinGeo = new THREE.PlaneGeometry(1.54, 0.56);
  const rearWin = new THREE.Mesh(rearWinGeo, glassMat);
  rearWin.position.set(0, base + 1.09, -0.34);
  rearWin.rotation.y = Math.PI;
  rearWin.renderOrder = 2;
  bodyGroup.add(rearWin);

  const sideWinGeo = new THREE.PlaneGeometry(0.92, 0.56);
  const sideWinL = new THREE.Mesh(sideWinGeo, glassMat);
  sideWinL.position.set(-0.91, base + 1.08, 0.25);
  sideWinL.rotation.y = -Math.PI / 2;
  sideWinL.renderOrder = 2;
  bodyGroup.add(sideWinL);
  const sideWinR = new THREE.Mesh(sideWinGeo, glassMat);
  sideWinR.position.set(0.91, base + 1.08, 0.25);
  sideWinR.rotation.y = Math.PI / 2;
  sideWinR.renderOrder = 2;
  bodyGroup.add(sideWinR);
  disposables.push(wsGeo, rearWinGeo, sideWinGeo);

  // Side mirrors & door handles
  [-1, 1].forEach((s) => {
    addBox(bodyGroup, 0.14, 0.06, 0.08, s * 1.02, base + 0.88, 0.62, blackTrimMat);
    addBox(bodyGroup, 0.14, 0.22, 0.1, s * 1.12, base + 0.92, 0.62, chromeMat);
    addBox(bodyGroup, 0.05, 0.06, 0.18, s * 0.96, base + 0.62, -0.02, chromeMat, false);
  });

  // Iconic raised black Snorkel on passenger (-X) A-pillar (classic Taiz off-road Shas feature!)
  addBox(bodyGroup, 0.12, 0.12, 0.78, -0.98, base + 0.64, 1.24, blackTrimMat);
  const snkVert = addBox(bodyGroup, 0.11, 0.94, 0.12, -0.97, base + 1.08, 0.85, blackTrimMat);
  snkVert.rotation.x = -0.24;
  addBox(bodyGroup, 0.15, 0.16, 0.18, -0.97, base + 1.54, 0.76, blackTrimMat);

  // Heavy-duty wheel arch fender flares
  [
    [-0.95, 1.58],
    [0.95, 1.58],
    [-0.95, -1.6],
    [0.95, -1.6],
  ].forEach(([fx, fz]) => {
    addBox(bodyGroup, 0.16, 0.14, 1.08, fx, base + 0.3, fz, blackTrimMat);
  });

  // Side step running boards
  addBox(bodyGroup, 0.22, 0.07, 1.38, -0.98, base - 0.06, 0.28, blackTrimMat);
  addBox(bodyGroup, 0.22, 0.07, 1.38, 0.98, base - 0.06, 0.28, blackTrimMat);

  // --- INTERIOR COCKPIT (Detailed for Interior/Cockpit View) ---
  addBox(bodyGroup, 1.58, 0.38, 0.42, 0, base + 0.62, 0.68, interiorMat);
  // Textured instrument cluster panel facing driver (inside cab toward -Z)
  const dashGeo = new THREE.PlaneGeometry(1.48, 0.28);
  const dashPanel = new THREE.Mesh(dashGeo, dashMat);
  dashPanel.position.set(0, base + 0.68, 0.465);
  dashPanel.rotation.y = Math.PI;
  bodyGroup.add(dashPanel);
  disposables.push(dashGeo);

  // Seats (Left-hand drive for Yemen!)
  addBox(bodyGroup, 0.56, 0.16, 0.52, -0.42, base + 0.32, 0.04, seatFabricMat);
  addBox(bodyGroup, 0.56, 0.62, 0.14, -0.42, base + 0.62, -0.18, seatFabricMat);
  addBox(bodyGroup, 0.56, 0.16, 0.52, 0.42, base + 0.32, 0.04, seatFabricMat);
  addBox(bodyGroup, 0.56, 0.62, 0.14, 0.42, base + 0.62, -0.18, seatFabricMat);
  // Gear shifter
  addBox(bodyGroup, 0.06, 0.34, 0.06, 0.02, base + 0.42, 0.24, blackTrimMat);

  // Turning Steering Wheel Group (LHD at x = +0.42, driver left side when facing +Z)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.42, base + 0.69, 0.34);
  steeringWheel.rotation.x = 0.42;
  const swRingGeo = new THREE.TorusGeometry(0.18, 0.024, 10, 20);
  const swRing = new THREE.Mesh(swRingGeo, blackTrimMat);
  steeringWheel.add(swRing);
  const swHubGeo = new THREE.BoxGeometry(0.14, 0.09, 0.05);
  const swHub = new THREE.Mesh(swHubGeo, blackTrimMat);
  steeringWheel.add(swHub);
  const swSpokeGeo = new THREE.BoxGeometry(0.32, 0.036, 0.03);
  const swSpoke = new THREE.Mesh(swSpokeGeo, chromeMat);
  steeringWheel.add(swSpoke);
  // Amber 12-o'clock centering stripe (cool overland touch)
  const swMarkGeo = new THREE.BoxGeometry(0.035, 0.06, 0.06);
  const swMark = new THREE.Mesh(swMarkGeo, indicatorMat);
  swMark.position.y = 0.18;
  steeringWheel.add(swMark);
  bodyGroup.add(steeringWheel);
  disposables.push(swRingGeo, swHubGeo, swSpokeGeo, swMarkGeo);

  // --- FRONT FACE: 2026 SHAS HERITAGE GRILLE, HEADLIGHTS & STEEL BULL BAR ---
  // Chrome/dark slatted grille
  addBox(bodyGroup, 1.18, 0.4, 0.12, 0, base + 0.38, 2.38, blackTrimMat);
  addBox(bodyGroup, 1.24, 0.05, 0.14, 0, base + 0.56, 2.39, chromeMat);
  addBox(bodyGroup, 1.24, 0.05, 0.14, 0, base + 0.2, 2.39, chromeMat);
  addBox(bodyGroup, 1.14, 0.06, 0.14, 0, base + 0.38, 2.4, chromeMat);

  // 2026 Rectangular LED Headlights (left & right)
  addBox(bodyGroup, 0.34, 0.22, 0.1, -0.74, base + 0.4, 2.39, headlightLensMat, false);
  addBox(bodyGroup, 0.34, 0.22, 0.1, 0.74, base + 0.4, 2.39, headlightLensMat, false);
  // Amber corner turn indicators
  addBox(bodyGroup, 0.14, 0.12, 0.1, -0.84, base + 0.22, 2.39, indicatorMat, false);
  addBox(bodyGroup, 0.14, 0.12, 0.1, 0.84, base + 0.22, 2.39, indicatorMat, false);

  // Heavy steel front bumper + bull bar + red recovery hooks
  addBox(bodyGroup, 2.02, 0.26, 0.28, 0, base + 0.04, 2.48, bullBarMat);
  const bbBarGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.2, 8);
  const bbTop = new THREE.Mesh(bbBarGeo, bullBarMat);
  bbTop.rotation.z = Math.PI / 2;
  bbTop.position.set(0, base + 0.44, 2.58);
  bodyGroup.add(bbTop);
  [-0.56, 0.56].forEach((bx) => {
    const bp = addBox(bodyGroup, 0.07, 0.44, 0.08, bx, base + 0.25, 2.58, bullBarMat);
    bp.rotation.x = 0.08;
  });
  const hookMat = new THREE.MeshStandardMaterial({ color: '#c81e1e', roughness: 0.4, metalness: 0.5 });
  addBox(bodyGroup, 0.08, 0.1, 0.14, -0.45, base - 0.02, 2.64, hookMat, false);
  addBox(bodyGroup, 0.08, 0.1, 0.14, 0.45, base - 0.02, 2.64, hookMat, false);
  disposables.push(bbBarGeo, hookMat);

  // Front Taiz license plate
  const plateGeo = new THREE.PlaneGeometry(0.56, 0.2);
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, base + 0.04, 2.63);
  bodyGroup.add(frontPlate);

  // --- REAR FACE: BUMPER, TAIL/BRAKE LIGHTS, PLATE & EXHAUST ---
  addBox(bodyGroup, 1.98, 0.2, 0.22, 0, base + 0.06, -2.58, bullBarMat);
  addBox(bodyGroup, 0.34, 0.2, 0.08, -0.72, base + 0.38, -2.54, brakeLightMat, false);
  addBox(bodyGroup, 0.34, 0.2, 0.08, 0.72, base + 0.38, -2.54, brakeLightMat, false);
  addBox(bodyGroup, 0.14, 0.12, 0.08, -0.72, base + 0.24, -2.54, indicatorMat, false);
  addBox(bodyGroup, 0.14, 0.12, 0.08, 0.72, base + 0.24, -2.54, indicatorMat, false);

  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, base + 0.42, -2.57);
  rearPlate.rotation.y = Math.PI;
  bodyGroup.add(rearPlate);
  disposables.push(plateGeo);

  // Chrome exhaust pipe
  const exhGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.65, 8);
  exhGeo.rotateX(Math.PI / 2);
  const exhaust = new THREE.Mesh(exhGeo, chromeMat);
  exhaust.position.set(0.58, base - 0.14, -2.42);
  bodyGroup.add(exhaust);
  disposables.push(exhGeo);

  // Twin Working Headlight SpotLights (active when toggled ON / Sunset)
  const headlightSpots: THREE.SpotLight[] = [];
  [-0.72, 0.72].forEach((hx) => {
    const spot = new THREE.SpotLight('#fff3cf', 0, 56, Math.PI * 0.22, 0.55, 1.4);
    spot.position.set(hx, base + 0.4, 2.48);
    spot.target.position.set(hx * 0.5, base - 0.6, 22);
    bodyGroup.add(spot);
    bodyGroup.add(spot.target);
    headlightSpots.push(spot);
  });

  // --- 4 INDEPENDENT WHEEL ASSEMBLIES (FL=+X, FR=-X, RL=+X, RR=-X) ---
  const wheelCoords: Array<[number, number, boolean]> = [
    [spec.trackWidth / 2, 1.58, true], // FL
    [-spec.trackWidth / 2, 1.58, true], // FR
    [spec.trackWidth / 2, -1.6, false], // RL
    [-spec.trackWidth / 2, -1.6, false], // RR
  ];
  const wheelGroups: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];

  const tireGeo = new THREE.CylinderGeometry(spec.wheelRadius, spec.wheelRadius, 0.34, 20, 1, false);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.4, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.37, 0.065, 0.48);
  disposables.push(tireGeo, rimGeo, hubGeo, spokeGeo);

  for (const [wx, wz] of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, spec.wheelRadius, wz);
    const spinGroup = new THREE.Group();

    const tire = new THREE.Mesh(tireGeo, [tireMat, sidewallMat, sidewallMat]);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    spinGroup.add(rim);

    // 3 crossed alloy spokes for crisp 6-spoke Land Cruiser look
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, blackTrimMat);
      sp.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(sp);
    }
    const hub = new THREE.Mesh(hubGeo, chromeMat);
    spinGroup.add(hub);

    pivot.add(spinGroup);
    root.add(pivot);
    wheelGroups.push(pivot);
    wheelMeshes.push(spinGroup);
  }

  // --- GROUND CONTACT SHADOW PLANE ---
  const shadowGeo = new THREE.PlaneGeometry(3.2, 6.4);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.06;
  root.add(contactShadow);
  disposables.push(shadowGeo, shadowMat);

  const setLights = (headlightsOn: boolean, braking: boolean, handbrake: boolean) => {
    headlightLensMat.emissiveIntensity = headlightsOn ? 2.6 : 0.25;
    lightBarLensMat.emissiveIntensity = headlightsOn ? 2.2 : 0.2;
    const spotPower = headlightsOn ? 115 : 0;
    for (const s of headlightSpots) {
      s.intensity = spotPower;
    }

    const brakeActive = braking || handbrake;
    brakeLightMat.emissiveIntensity = brakeActive ? 3.2 : headlightsOn ? 0.95 : 0.16;
  };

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
    hoodCameraLocal: new THREE.Vector3(0, base + 0.98, 1.05),
    cockpitCameraLocal: new THREE.Vector3(0.42, base + 1.08, 0.08),
    rearWheelLocals: [
      new THREE.Vector3(spec.trackWidth / 2, 0.18, -1.6),
      new THREE.Vector3(-spec.trackWidth / 2, 0.18, -1.6),
    ],
    setLights,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

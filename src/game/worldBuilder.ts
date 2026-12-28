import * as THREE from 'three';
import {
  CASTLE_CENTER,
  CASTLE_ELEVATION,
  ROUNDABOUT_CENTER,
  ROUNDABOUT_INNER_R,
  ROUNDABOUT_OUTER_R,
  SABIR_ELEVATION,
  SABIR_SUMMIT,
  WORLD_SIZE,
  WorldCollisionData,
  castleRoadSamples,
  createEmptyColliders,
  getTerrainHeight,
  offroadTrailSamples,
  sabirPavedRoadSamples,
} from './terrain';
import { ProceduralTextures } from './textures';
import { RoadPolylinePoint } from './types';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface BuiltWorld {
  group: THREE.Group;
  colliders: WorldCollisionData;
  updateLighting: (sunsetBlend: number) => void;
  updateAnimations: (elapsed: number) => void;
  dispose: () => void;
}

function buildRoadRibbonGeometry(
  samples: RoadPolylinePoint[],
  yOffset: number,
  uvTileLength: number
): THREE.BufferGeometry {
  const count = samples.length;
  const positions = new Float32Array(count * 2 * 3);
  const uvs = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  let accumLen = 0;
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const cur = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(count - 1, i + 1)];

    if (i > 0) {
      accumLen += Math.hypot(cur.x - prev.x, cur.z - prev.z);
    }

    tangent.set(next.x - prev.x, 0, next.z - prev.z).normalize();
    side.set(-tangent.z, 0, tangent.x);

    const hw = cur.width * 0.5;
    const lx = cur.x + side.x * hw;
    const lz = cur.z + side.z * hw;
    const rx = cur.x - side.x * hw;
    const rz = cur.z - side.z * hw;

    // Sample terrain slightly at edges so ribbon hugs cleanly without clipping
    const ly = getTerrainHeight(lx, lz) + yOffset;
    const ry = getTerrainHeight(rx, rz) + yOffset;
    const cy = Math.max(ly, ry, getTerrainHeight(cur.x, cur.z) + yOffset);

    const vi = i * 2;
    positions[vi * 3] = lx;
    positions[vi * 3 + 1] = Math.max(ly, cy - 0.08);
    positions[vi * 3 + 2] = lz;

    positions[(vi + 1) * 3] = rx;
    positions[(vi + 1) * 3 + 1] = Math.max(ry, cy - 0.08);
    positions[(vi + 1) * 3 + 2] = rz;

    const vCoord = accumLen / uvTileLength;
    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = vCoord;
    uvs[(vi + 1) * 2] = 1;
    uvs[(vi + 1) * 2 + 1] = vCoord;

    if (i < count - 1) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTaizWorld(textures: ProceduralTextures): BuiltWorld {
  const group = new THREE.Group();
  group.name = 'TaizWorld';
  const colliders = createEmptyColliders();
  const rand = seededRand(2026);
  const disposables: Array<{ dispose: () => void }> = [];
  const streetLampBulbMaterials: THREE.MeshStandardMaterial[] = [];
  const streetPointLights: THREE.PointLight[] = [];
  const shopWindowMaterials: THREE.MeshStandardMaterial[] = [];

  // ---------------------------------------------------------------------------
  // 1. TERRAIN MESH (with vertex color biomes: Taiz soil, rock, Sabir terraces, off-road dirt)
  // ---------------------------------------------------------------------------
  const segs = 168;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cBasin = new THREE.Color('#b69772'); // warm dry Taiz valley earth
  const cTerrace = new THREE.Color('#777c4e'); // olive green Sabir mountain terraces
  const cRock = new THREE.Color('#6f6356'); // highland basalt/sandstone rock
  const cPeak = new THREE.Color('#8f7e6c'); // weathered high ridge
  const cTrail = new THREE.Color('#9f6742'); // reddish dusty Yemeni off-road trail
  const cCityPad = new THREE.Color('#a89b87');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = getTerrainHeight(x, z);
    posAttr.setY(i, h);

    // Estimate local slope via fast neighbors
    const hx = getTerrainHeight(x + 2, z);
    const hz = getTerrainHeight(x, z + 2);
    const slope = Math.hypot(hx - h, hz - h) * 0.5;

    if (Math.abs(x) < 115 && z > -78 && z < 68) {
      tmpColor.copy(cCityPad);
    } else if (h < 14) {
      tmpColor.copy(cBasin).lerp(cTerrace, THREE.MathUtils.clamp((h - 4) / 14, 0, 0.35));
    } else if (h < 40) {
      // Sabir famous green agricultural terraces on gentle slopes
      const grassMix = Math.max(0, 1 - slope * 1.45) * 0.68;
      tmpColor.copy(cBasin).lerp(cTerrace, grassMix);
      if (slope > 0.45) {
        tmpColor.lerp(cRock, THREE.MathUtils.clamp((slope - 0.45) * 1.3, 0, 0.85));
      }
    } else {
      tmpColor.copy(cRock).lerp(cPeak, THREE.MathUtils.clamp((h - 44) / 28, 0, 0.65));
      const grassSpot = Math.max(0, 1 - slope * 1.7) * 0.32;
      tmpColor.lerp(cTerrace, grassSpot);
    }

    // Check distance to off-road trail to paint dusty red earth directly on terrain
    let nearTrail = false;
    for (let k = 0; k < offroadTrailSamples.length; k += 2) {
      const s = offroadTrailSamples[k];
      if (Math.abs(x - s.x) < 9 && Math.abs(z - s.z) < 9) {
        if (Math.hypot(x - s.x, z - s.z) < 5.2) {
          nearTrail = true;
          break;
        }
      }
    }
    if (nearTrail) {
      tmpColor.lerp(cTrail, 0.82);
    }

    // Subtle organic variation
    const n = (Math.sin(x * 0.13) * Math.cos(z * 0.11)) * 0.04;
    colors[i * 3] = THREE.MathUtils.clamp(tmpColor.r + n, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(tmpColor.g + n * 0.8, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(tmpColor.b + n * 0.6, 0, 1);
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: textures.terrainDetail,
    roughness: 0.94,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // ---------------------------------------------------------------------------
  // 2. CITY ROADS, INTERSECTIONS, SIDEWALKS & JAMAL ROUNDABOUT
  // ---------------------------------------------------------------------------
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadSolidMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltMountain,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plainAsphaltMat = new THREE.MeshStandardMaterial({
    color: '#34373c',
    roughness: 0.88,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.9,
    metalness: 0.02,
  });
  const curbStoneMat = new THREE.MeshStandardMaterial({
    color: '#d4cab6',
    roughness: 0.84,
    metalness: 0.02,
  });
  disposables.push(roadMat, roadSolidMat, plainAsphaltMat, sidewalkMat, curbStoneMat);

  const addFlatRoad = (
    x: number,
    z: number,
    width: number,
    length: number,
    rotY: number,
    y = 0.09
  ) => {
    const tex = textures.asphalt.clone();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1, Math.max(1, length / 18));
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.86,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(tex, mat, geo);
  };

  // Jamal Street (East-West main boulevard)
  addFlatRoad(-72, 0, 14, 108, Math.PI / 2, 0.09);
  addFlatRoad(72, 0, 14, 108, Math.PI / 2, 0.09);
  // Al-Qahira Avenue (North-South)
  addFlatRoad(0, -58, 13, 82, 0, 0.09);
  addFlatRoad(0, 41, 13, 44, 0, 0.09);
  // West Market Street
  addFlatRoad(-72, 0, 11, 128, 0, 0.085);
  // East Sabir Connector
  addFlatRoad(72, 0, 11, 130, 0, 0.085);
  // North Terrace Street
  addFlatRoad(0, -56, 11, 168, Math.PI / 2, 0.082);
  // South Ring Road
  addFlatRoad(0, 58, 11.5, 172, Math.PI / 2, 0.082);

  // Intersection patches so asphalt seams look crisp
  const patchPositions: [number, number, number][] = [
    [-72, 0, 14.5],
    [72, 0, 14.5],
    [-72, 58, 13],
    [72, 58, 13],
    [-72, -56, 13],
    [72, -56, 13],
    [0, -56, 14],
    [0, 58, 14],
  ];
  for (const [px, pz, s] of patchPositions) {
    const pg = new THREE.PlaneGeometry(s, s);
    pg.rotateX(-Math.PI / 2);
    const pm = new THREE.Mesh(pg, plainAsphaltMat);
    pm.position.set(px, 0.098, pz);
    pm.receiveShadow = true;
    group.add(pm);
    disposables.push(pg);
  }

  // Roundabout outer asphalt ring
  const rRingGeo = new THREE.RingGeometry(ROUNDABOUT_INNER_R - 0.5, ROUNDABOUT_OUTER_R + 0.5, 48);
  rRingGeo.rotateX(-Math.PI / 2);
  const rRing = new THREE.Mesh(rRingGeo, plainAsphaltMat);
  rRing.position.set(ROUNDABOUT_CENTER.x, 0.1, ROUNDABOUT_CENTER.z);
  rRing.receiveShadow = true;
  group.add(rRing);
  disposables.push(rRingGeo);

  // Dashed lane ring paint inside roundabout
  const laneGeo = new THREE.RingGeometry(14.5, 14.85, 48);
  laneGeo.rotateX(-Math.PI / 2);
  const laneMat = new THREE.MeshBasicMaterial({
    color: '#e6b850',
    transparent: true,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const laneRing = new THREE.Mesh(laneGeo, laneMat);
  laneRing.position.set(ROUNDABOUT_CENTER.x, 0.11, ROUNDABOUT_CENTER.z);
  group.add(laneRing);
  disposables.push(laneGeo, laneMat);

  // Roundabout center raised island + Taiz Heritage Arch Monument
  const islandGroup = new THREE.Group();
  islandGroup.position.set(ROUNDABOUT_CENTER.x, 0, ROUNDABOUT_CENTER.z);

  const curbGeo = new THREE.CylinderGeometry(ROUNDABOUT_INNER_R, ROUNDABOUT_INNER_R + 0.35, 0.42, 36);
  const curbMesh = new THREE.Mesh(curbGeo, curbStoneMat);
  curbMesh.position.y = 0.21;
  curbMesh.receiveShadow = true;
  curbMesh.castShadow = true;
  islandGroup.add(curbMesh);

  const turfGeo = new THREE.CylinderGeometry(ROUNDABOUT_INNER_R - 0.7, ROUNDABOUT_INNER_R - 0.7, 0.46, 36);
  const turfMat = new THREE.MeshStandardMaterial({ color: '#4d6b3c', roughness: 0.92 });
  const turfMesh = new THREE.Mesh(turfGeo, turfMat);
  turfMesh.position.y = 0.23;
  turfMesh.receiveShadow = true;
  islandGroup.add(turfMesh);

  // Central ornamental fountain/arch pedestal
  const pedGeo = new THREE.CylinderGeometry(2.6, 3.3, 1.4, 8);
  const pedMat = new THREE.MeshStandardMaterial({
    map: textures.castleStone,
    roughness: 0.86,
  });
  const ped = new THREE.Mesh(pedGeo, pedMat);
  ped.position.y = 1.0;
  ped.castShadow = true;
  ped.receiveShadow = true;
  islandGroup.add(ped);

  // Monument Yemeni twin arch obelisk
  const monMat = new THREE.MeshStandardMaterial({ color: '#ede4d3', roughness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#d4a648',
    metalness: 0.78,
    roughness: 0.28,
  });
  for (let a = 0; a < 4; a++) {
    const legGeo = new THREE.BoxGeometry(0.55, 5.2, 0.55);
    const leg = new THREE.Mesh(legGeo, monMat);
    const ang = (a * Math.PI) / 2 + Math.PI / 4;
    leg.position.set(Math.cos(ang) * 1.45, 4.1, Math.sin(ang) * 1.45);
    leg.rotation.y = -ang;
    leg.rotation.z = 0.12;
    leg.castShadow = true;
    islandGroup.add(leg);
    disposables.push(legGeo);
  }
  const crownRingGeo = new THREE.TorusGeometry(1.15, 0.22, 10, 24);
  const crownRing = new THREE.Mesh(crownRingGeo, monMat);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.position.y = 6.7;
  crownRing.castShadow = true;
  islandGroup.add(crownRing);

  const finialGeo = new THREE.OctahedronGeometry(0.75, 0);
  const finial = new THREE.Mesh(finialGeo, goldMat);
  finial.position.y = 8.1;
  finial.castShadow = true;
  islandGroup.add(finial);

  // Red/white/black decorative ring around plinth base
  const bandGeo = new THREE.CylinderGeometry(3.4, 3.45, 0.25, 16);
  const bandMat = new THREE.MeshStandardMaterial({ map: textures.yemenFlag, roughness: 0.7 });
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = 0.52;
  islandGroup.add(band);

  group.add(islandGroup);
  colliders.circles.push({ x: ROUNDABOUT_CENTER.x, z: ROUNDABOUT_CENTER.z, radius: ROUNDABOUT_INNER_R + 0.1 });
  disposables.push(curbGeo, turfGeo, turfMat, pedGeo, pedMat, monMat, goldMat, crownRingGeo, finialGeo, bandGeo, bandMat);

  // Sidewalk plazas under city blocks
  const addSidewalkBlock = (cx: number, cz: number, w: number, d: number) => {
    const geo = new THREE.BoxGeometry(w, 0.28, d);
    const mesh = new THREE.Mesh(geo, sidewalkMat);
    mesh.position.set(cx, 0.14, cz);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  };
  addSidewalkBlock(-38, -32, 54, 38);
  addSidewalkBlock(38, -32, 54, 38);
  addSidewalkBlock(-38, 32, 54, 38);
  addSidewalkBlock(38, 32, 54, 38);
  addSidewalkBlock(-98, -28, 36, 40);
  addSidewalkBlock(98, -28, 36, 40);
  addSidewalkBlock(-98, 28, 36, 40);
  addSidewalkBlock(98, 28, 36, 40);

  // ---------------------------------------------------------------------------
  // 3. WINDING MOUNTAIN ROADS (Jabal Sabir Paved + Al-Qahira Castle Ramp)
  // ---------------------------------------------------------------------------
  const sabirRoadGeo = buildRoadRibbonGeometry(sabirPavedRoadSamples, 0.14, 18);
  const sabirRoadMesh = new THREE.Mesh(sabirRoadGeo, roadSolidMat);
  sabirRoadMesh.receiveShadow = true;
  group.add(sabirRoadMesh);

  const castleRoadGeo = buildRoadRibbonGeometry(castleRoadSamples, 0.14, 16);
  const castleRoadMesh = new THREE.Mesh(castleRoadGeo, roadSolidMat);
  castleRoadMesh.receiveShadow = true;
  group.add(castleRoadMesh);
  disposables.push(sabirRoadGeo, castleRoadGeo);

  // Subtle dusty trail ribbon overlay (blends seamlessly with mountain earth)
  const trailRibbonGeo = buildRoadRibbonGeometry(offroadTrailSamples, 0.08, 12);
  const trailMat = new THREE.MeshStandardMaterial({
    color: '#9e623d',
    roughness: 0.98,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const trailMesh = new THREE.Mesh(trailRibbonGeo, trailMat);
  trailMesh.receiveShadow = true;
  group.add(trailMesh);
  disposables.push(trailRibbonGeo, trailMat);

  // Stone safety bollards along Jabal Sabir winding road edges (InstancedMesh)
  const bollardPositions: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let i = 6; i < sabirPavedRoadSamples.length - 4; i += 6) {
    const prev = sabirPavedRoadSamples[i - 1];
    const cur = sabirPavedRoadSamples[i];
    const next = sabirPavedRoadSamples[i + 1];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const sx = -tz / len;
    const sz = tx / len;

    // Place on the downhill side for visual safety cues
    const sideSign =
      getTerrainHeight(cur.x + sx * 6.5, cur.z + sz * 6.5) <
      getTerrainHeight(cur.x - sx * 6.5, cur.z - sz * 6.5)
        ? 1
        : -1;
    const bx = cur.x + sx * sideSign * (cur.width * 0.5 + 0.35);
    const bz = cur.z + sz * sideSign * (cur.width * 0.5 + 0.35);
    const by = getTerrainHeight(bx, bz);

    dummy.position.set(bx, by + 0.48, bz);
    dummy.rotation.set(0, Math.atan2(tx, tz), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bollardPositions.push(dummy.matrix.clone());
  }
  const bollardGeo = new THREE.CylinderGeometry(0.18, 0.23, 0.96, 8);
  const bollardMat = new THREE.MeshStandardMaterial({ color: '#e5dfd2', roughness: 0.78 });
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardPositions.length);
  bollardPositions.forEach((m, idx) => bollards.setMatrixAt(idx, m));
  bollards.instanceMatrix.needsUpdate = true;
  bollards.computeBoundingSphere();
  bollards.castShadow = true;
  bollards.receiveShadow = true;
  group.add(bollards);
  disposables.push(bollardGeo, bollardMat);

  // ---------------------------------------------------------------------------
  // 4. YEMENI MULTI-STORY BUILDINGS & SHOPS (Jamal Street Vibe)
  // ---------------------------------------------------------------------------
  const facades = [
    textures.yemeniFacadeOchre,
    textures.yemeniFacadeCream,
    textures.yemeniFacadeTerracotta,
    textures.yemeniFacadeWhite,
  ];
  const awningColors = ['#8c2d23', '#1f4f3c', '#243b5e', '#b37b2d', '#6e3226', '#2a5a68'];
  const rooftopTankMat = new THREE.MeshStandardMaterial({
    color: '#20262e',
    roughness: 0.45,
    metalness: 0.25,
  });
  const trimWhiteMat = new THREE.MeshStandardMaterial({
    color: '#f2eadb',
    roughness: 0.78,
    metalness: 0.02,
  });
  disposables.push(rooftopTankMat, trimWhiteMat);

  const createYemeniBuilding = (
    x: number,
    z: number,
    w: number,
    d: number,
    stories: number,
    faceDir: 'n' | 's' | 'e' | 'w',
    facadeIdx: number,
    signIdx: number
  ) => {
    const bGroup = new THREE.Group();
    const baseY = 0.28;
    const h = stories * 3.8 + 1.2;
    bGroup.position.set(x, baseY, z);

    // Main multi-story Yemeni masonry tower
    const facadeTex = facades[facadeIdx % facades.length];
    const bodyMat = new THREE.MeshStandardMaterial({
      map: facadeTex,
      roughness: 0.85,
      metalness: 0.02,
    });
    const bodyGeo = new THREE.BoxGeometry(w, h, d);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);
    disposables.push(bodyGeo, bodyMat);

    // Ground floor stone arcade / plinth band
    const baseGeo = new THREE.BoxGeometry(w + 0.35, 3.6, d + 0.35);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#6e5842',
      roughness: 0.9,
      metalness: 0.02,
    });
    const plinth = new THREE.Mesh(baseGeo, baseMat);
    plinth.position.y = 1.8;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    bGroup.add(plinth);
    disposables.push(baseGeo, baseMat);

    // Whitewashed Yemeni rooftop parapet frieze
    const parGeo = new THREE.BoxGeometry(w + 0.5, 0.95, d + 0.5);
    const par = new THREE.Mesh(parGeo, trimWhiteMat);
    par.position.y = h + 0.45;
    par.castShadow = true;
    bGroup.add(par);
    disposables.push(parGeo);

    // Rooftop stairwell kiosk + water tank accent
    const stairGeo = new THREE.BoxGeometry(w * 0.32, 2.2, d * 0.34);
    const stair = new THREE.Mesh(stairGeo, trimWhiteMat);
    stair.position.set((rand() - 0.5) * w * 0.35, h + 1.1, (rand() - 0.5) * d * 0.3);
    stair.castShadow = true;
    bGroup.add(stair);
    disposables.push(stairGeo);

    const tankGeo = new THREE.CylinderGeometry(0.65, 0.65, 1.4, 12);
    const tank = new THREE.Mesh(tankGeo, rooftopTankMat);
    tank.position.set(-w * 0.25, h + 1.4, d * 0.22);
    bGroup.add(tank);
    disposables.push(tankGeo);

    // Ground-floor shopfront: sign, awning, warm interior window
    const rotY =
      faceDir === 's' ? 0 : faceDir === 'n' ? Math.PI : faceDir === 'e' ? Math.PI / 2 : -Math.PI / 2;
    const faceOffset = (faceDir === 'n' || faceDir === 's' ? d : w) / 2 + 0.22;
    const spanW = faceDir === 'n' || faceDir === 's' ? w : d;

    const shopFront = new THREE.Group();
    shopFront.rotation.y = rotY;

    // Sign board
    const signW = Math.min(spanW * 0.72, 6.2);
    const signGeo = new THREE.BoxGeometry(signW, 1.25, 0.16);
    const signMat = new THREE.MeshStandardMaterial({
      map: textures.shopSignTextures[signIdx % textures.shopSignTextures.length],
      roughness: 0.45,
      metalness: 0.1,
    });
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(0, 3.65, faceOffset);
    shopFront.add(sign);
    disposables.push(signGeo, signMat);

    // Sloped canvas awning
    const awningGeo = new THREE.BoxGeometry(signW + 0.4, 0.12, 1.65);
    const awningMat = new THREE.MeshStandardMaterial({
      color: awningColors[signIdx % awningColors.length],
      roughness: 0.85,
    });
    const awning = new THREE.Mesh(awningGeo, awningMat);
    awning.position.set(0, 2.8, faceOffset + 0.65);
    awning.rotation.x = 0.28;
    awning.castShadow = true;
    shopFront.add(awning);
    disposables.push(awningGeo, awningMat);

    // Warm shop display window (glows brightly at sunset!)
    const winGeo = new THREE.PlaneGeometry(signW * 0.86, 2.15);
    const winMat = new THREE.MeshStandardMaterial({
      color: '#2b241c',
      emissive: '#f5b04a',
      emissiveIntensity: 0.14,
      roughness: 0.25,
      metalness: 0.4,
    });
    const winMesh = new THREE.Mesh(winGeo, winMat);
    winMesh.position.set(0, 1.45, faceOffset + 0.02);
    shopFront.add(winMesh);
    shopWindowMaterials.push(winMat);
    disposables.push(winGeo, winMat);

    bGroup.add(shopFront);
    group.add(bGroup);

    colliders.aabbs.push({
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
      maxY: h + 4,
    });
  };

  // Curated Jamal Street city block layouts (facing streets cleanly with driving room)
  const buildingSpecs: Array<[number, number, number, number, number, 'n' | 's' | 'e' | 'w', number, number]> = [
    // NW block (-38, -32)
    [-26, -24, 14, 13, 4, 's', 0, 0],
    [-44, -24, 16, 13, 3, 's', 1, 1],
    [-58, -24, 11, 13, 5, 's', 2, 2],
    [-28, -42, 16, 12, 3, 'n', 3, 3],
    [-48, -42, 18, 12, 4, 'n', 0, 4],

    // NE block (38, -32)
    [26, -24, 14, 13, 5, 's', 1, 2],
    [44, -24, 16, 13, 3, 's', 2, 0],
    [58, -24, 11, 13, 4, 's', 3, 5],
    [28, -42, 16, 12, 4, 'n', 0, 1],
    [48, -42, 18, 12, 3, 'n', 1, 3],

    // SW block (-38, 32)
    [-28, 24, 14, 13, 3, 'n', 2, 4],
    [-46, 24, 16, 13, 4, 'n', 0, 5],
    [-59, 24, 10, 13, 3, 'n', 3, 0],
    [-28, 42, 15, 12, 4, 's', 1, 2],
    [-48, 42, 18, 12, 3, 's', 2, 1],

    // SE block (38, 32)
    [28, 24, 14, 13, 4, 'n', 3, 3],
    [46, 24, 16, 13, 5, 'n', 1, 1],
    [59, 24, 10, 13, 3, 'n', 0, 4],
    [28, 42, 15, 12, 3, 's', 2, 5],
    [48, 42, 18, 12, 4, 's', 0, 0],

    // Outer West blocks
    [-94, -24, 16, 14, 4, 's', 1, 4],
    [-108, -24, 11, 14, 3, 's', 0, 2],
    [-96, 24, 16, 14, 3, 'n', 2, 1],
    [-96, 40, 18, 12, 4, 's', 3, 5],

    // Outer East blocks
    [94, -24, 16, 14, 4, 's', 2, 0],
    [108, -24, 11, 14, 5, 's', 1, 3],
    [96, 24, 16, 14, 3, 'n', 0, 2],
    [96, 40, 18, 12, 4, 's', 1, 4],
  ];

  buildingSpecs.forEach((b) => createYemeniBuilding(...b));

  // ---------------------------------------------------------------------------
  // 5. AL-QAHIRA CASTLE (Iconic Cairo Castle Landmark perched on the bluff)
  // ---------------------------------------------------------------------------
  const castleGroup = new THREE.Group();
  castleGroup.name = 'AlQahiraCastle';
  castleGroup.position.set(CASTLE_CENTER.x, CASTLE_ELEVATION, CASTLE_CENTER.z);

  const cStoneMat = new THREE.MeshStandardMaterial({
    map: textures.castleStone,
    roughness: 0.9,
    metalness: 0.02,
  });
  const cDarkStoneMat = new THREE.MeshStandardMaterial({
    color: '#6b5742',
    roughness: 0.95,
    metalness: 0.02,
  });
  const cWhiteMat = new THREE.MeshStandardMaterial({
    color: '#f0e7d6',
    roughness: 0.72,
    metalness: 0.02,
  });
  disposables.push(cStoneMat, cDarkStoneMat, cWhiteMat);

  // Solid stone plinth foundation plunging deep into rocky ridge so zero gaps appear
  const foundGeo = new THREE.CylinderGeometry(18.5, 25, 16, 12);
  const found = new THREE.Mesh(foundGeo, cDarkStoneMat);
  found.position.y = -7.8;
  found.castShadow = true;
  found.receiveShadow = true;
  castleGroup.add(found);
  disposables.push(foundGeo);

  // Outer curtain walls (north overlooking city, east, west, south gate)
  const addWall = (wx: number, wz: number, ww: number, wh: number, wd: number, rotY = 0) => {
    const wg = new THREE.BoxGeometry(ww, wh, wd);
    const wm = new THREE.Mesh(wg, cStoneMat);
    wm.position.set(wx, wh / 2 - 1, wz);
    wm.rotation.y = rotY;
    wm.castShadow = true;
    wm.receiveShadow = true;
    castleGroup.add(wm);
    disposables.push(wg);

    // Merlon crenelations along top of wall
    const count = Math.floor(ww / 2.6);
    const merGeo = new THREE.BoxGeometry(1.1, 1.35, wd + 0.2);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(merGeo, cStoneMat);
      const offset = -ww / 2 + 1.3 + i * 2.6;
      m.position.set(
        wx + Math.cos(rotY) * offset,
        wh - 0.35,
        wz - Math.sin(rotY) * offset
      );
      m.rotation.y = rotY;
      m.castShadow = true;
      castleGroup.add(m);
    }
    disposables.push(merGeo);
  };

  addWall(0, -14.5, 26, 7.2, 2.2, 0); // North facing Taiz city
  addWall(-14, 0, 26, 6.8, 2.2, Math.PI / 2); // West
  addWall(14, 0, 26, 6.8, 2.2, Math.PI / 2); // East
  addWall(-7.5, 13.5, 11, 6.5, 2.2, 0); // South left of gate
  addWall(7.5, 13.5, 11, 6.5, 2.2, 0); // South right of gate

  // Grand arched gateway header (south)
  const gateTopGeo = new THREE.BoxGeometry(5.6, 3.0, 2.6);
  const gateTop = new THREE.Mesh(gateTopGeo, cStoneMat);
  gateTop.position.set(0, 4.6, 13.5);
  gateTop.castShadow = true;
  castleGroup.add(gateTop);
  disposables.push(gateTopGeo);

  // 4 Iconic Round Watchtowers with crenelations
  const towerPositions: [number, number, number, number][] = [
    [-13.5, -14, 3.6, 12.2],
    [13.5, -14, 3.9, 13.5],
    [-13.5, 13.2, 3.2, 10.2],
    [13.5, 13.2, 3.2, 10.2],
  ];
  for (const [tx, tz, tr, th] of towerPositions) {
    const tGeo = new THREE.CylinderGeometry(tr * 0.9, tr * 1.12, th, 16);
    const tower = new THREE.Mesh(tGeo, cStoneMat);
    tower.position.set(tx, th / 2 - 1.5, tz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    castleGroup.add(tower);

    const rimGeo = new THREE.CylinderGeometry(tr * 1.0, tr * 0.96, 1.4, 16);
    const rim = new THREE.Mesh(rimGeo, cWhiteMat);
    rim.position.set(tx, th - 1.4, tz);
    rim.castShadow = true;
    castleGroup.add(rim);

    const capGeo = new THREE.CylinderGeometry(tr * 0.72, tr * 0.72, 1.8, 12);
    const cap = new THREE.Mesh(capGeo, cStoneMat);
    cap.position.set(tx, th - 0.1, tz);
    castleGroup.add(cap);

    disposables.push(tGeo, rimGeo, capGeo);
  }

  // Central Citadel Keep & iconic Whitewashed Upper Palace (visible from miles away!)
  const keepGeo = new THREE.BoxGeometry(13.5, 12.5, 11.5);
  const keep = new THREE.Mesh(keepGeo, cStoneMat);
  keep.position.set(0, 5.2, -3.5);
  keep.castShadow = true;
  keep.receiveShadow = true;
  castleGroup.add(keep);

  const upperGeo = new THREE.BoxGeometry(9.6, 5.8, 8.2);
  const upper = new THREE.Mesh(upperGeo, cWhiteMat);
  upper.position.set(0, 14.0, -3.5);
  upper.castShadow = true;
  castleGroup.add(upper);

  const domeGeo = new THREE.SphereGeometry(3.1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const dome = new THREE.Mesh(domeGeo, cWhiteMat);
  dome.position.set(0, 16.8, -3.5);
  dome.castShadow = true;
  castleGroup.add(dome);
  disposables.push(keepGeo, upperGeo, domeGeo);

  // Flagpole & Animated Yemeni Flag
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 11, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#d8dce0', metalness: 0.7, roughness: 0.3 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(0, 23.0, -3.5);
  castleGroup.add(pole);

  const flagGeo = new THREE.PlaneGeometry(5.6, 3.2, 12, 4);
  flagGeo.translate(2.8, 0, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    map: textures.yemenFlag,
    side: THREE.DoubleSide,
    roughness: 0.75,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(0, 26.8, -3.5);
  castleGroup.add(flagMesh);
  const flagBasePos = (flagGeo.attributes.position as THREE.BufferAttribute).array.slice();
  disposables.push(poleGeo, poleMat, flagGeo, flagMat);

  group.add(castleGroup);
  // Register main keep collider (so you can drive right up into the castle courtyard gate!)
  colliders.aabbs.push({
    minX: CASTLE_CENTER.x - 8,
    maxX: CASTLE_CENTER.x + 8,
    minZ: CASTLE_CENTER.z - 10,
    maxZ: CASTLE_CENTER.z + 2.5,
    maxY: CASTLE_ELEVATION + 20,
  });

  // ---------------------------------------------------------------------------
  // 6. JABAL SABIR SUMMIT OVERLOOK (Viewing Terrace & Landmark Mast)
  // ---------------------------------------------------------------------------
  const summitGroup = new THREE.Group();
  summitGroup.position.set(SABIR_SUMMIT.x, SABIR_ELEVATION, SABIR_SUMMIT.z);

  const deckGeo = new THREE.CylinderGeometry(11, 13, 1.4, 16);
  const deck = new THREE.Mesh(deckGeo, cStoneMat);
  deck.position.y = -0.55;
  deck.receiveShadow = true;
  summitGroup.add(deck);

  // Overlook telecom/observation mast
  const mastGeo = new THREE.CylinderGeometry(0.18, 0.85, 22, 4);
  const mastMat = new THREE.MeshStandardMaterial({
    color: '#c94534',
    roughness: 0.55,
    metalness: 0.45,
  });
  const mast = new THREE.Mesh(mastGeo, mastMat);
  mast.position.set(-14, 10.5, 10);
  mast.castShadow = true;
  summitGroup.add(mast);

  // Beacon tip bulb
  const beaconGeo = new THREE.SphereGeometry(0.45, 10, 10);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ff4d4d',
    emissive: '#ff2222',
    emissiveIntensity: 1.5,
  });
  const beacon = new THREE.Mesh(beaconGeo, beaconMat);
  beacon.position.set(-14, 21.8, 10);
  summitGroup.add(beacon);

  // Mountain tea stall canopy (مقهى صبر)
  const stallPoleGeo = new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6);
  const stallRoofGeo = new THREE.BoxGeometry(5.5, 0.25, 3.8);
  const stallRoofMat = new THREE.MeshStandardMaterial({ color: '#a84c2f', roughness: 0.85 });
  const stallRoof = new THREE.Mesh(stallRoofGeo, stallRoofMat);
  stallRoof.position.set(6, 3.2, 5.5);
  stallRoof.castShadow = true;
  summitGroup.add(stallRoof);
  [
    [3.5, 4.0],
    [8.5, 4.0],
    [3.5, 7.0],
    [8.5, 7.0],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(stallPoleGeo, cDarkStoneMat);
    p.position.set(px, 1.6, pz);
    summitGroup.add(p);
  });

  group.add(summitGroup);
  disposables.push(deckGeo, mastGeo, mastMat, beaconGeo, beaconMat, stallPoleGeo, stallRoofGeo, stallRoofMat);

  // ---------------------------------------------------------------------------
  // 7. STREET LIGHTS along Jamal Street & Roundabout
  // ---------------------------------------------------------------------------
  const poleIronMat = new THREE.MeshStandardMaterial({
    color: '#232830',
    metalness: 0.72,
    roughness: 0.36,
  });
  const lampStemGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.4, 8);
  const lampArmGeo = new THREE.BoxGeometry(2.1, 0.14, 0.18);
  const lampHeadGeo = new THREE.BoxGeometry(0.9, 0.18, 0.42);
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: '#fff4d6',
    emissive: '#ffbf5e',
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  streetLampBulbMaterials.push(lampBulbMat);
  disposables.push(poleIronMat, lampStemGeo, lampArmGeo, lampHeadGeo, lampBulbMat);

  const addStreetLight = (x: number, z: number, armYaw: number, addLight = false) => {
    const g = new THREE.Group();
    const by = getTerrainHeight(x, z);
    g.position.set(x, by, z);
    g.rotation.y = armYaw;

    const stem = new THREE.Mesh(lampStemGeo, poleIronMat);
    stem.position.y = 3.7;
    stem.castShadow = true;
    g.add(stem);

    const arm = new THREE.Mesh(lampArmGeo, poleIronMat);
    arm.position.set(0.95, 7.3, 0);
    g.add(arm);

    const head = new THREE.Mesh(lampHeadGeo, poleIronMat);
    head.position.set(1.9, 7.22, 0);
    g.add(head);

    const bulbGeo = new THREE.PlaneGeometry(0.76, 0.28);
    bulbGeo.rotateX(Math.PI / 2);
    const bulb = new THREE.Mesh(bulbGeo, lampBulbMat);
    bulb.position.set(1.9, 7.11, 0);
    g.add(bulb);
    disposables.push(bulbGeo);

    if (addLight) {
      const pl = new THREE.PointLight('#ffbd61', 0, 34, 1.5);
      pl.position.set(1.9, 6.7, 0);
      g.add(pl);
      streetPointLights.push(pl);
    }

    group.add(g);
    colliders.circles.push({ x, z, radius: 0.35 });
  };

  // Jamal Street lights
  for (let x = -96; x <= 96; x += 28) {
    if (Math.abs(x) < 24) continue;
    addStreetLight(x, -8.8, -Math.PI / 2, Math.abs(x) === 40);
    addStreetLight(x, 8.8, Math.PI / 2, false);
  }
  // Al-Qahira Ave lights
  for (let z = -46; z <= 46; z += 30) {
    if (Math.abs(z) < 23) continue;
    addStreetLight(-8.2, z, 0, z === -46);
    addStreetLight(8.2, z, Math.PI, false);
  }
  // Roundabout accent lights (4 around perimeter)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addStreetLight(
      Math.cos(a) * (ROUNDABOUT_OUTER_R + 1.8),
      Math.sin(a) * (ROUNDABOUT_OUTER_R + 1.8),
      -a + Math.PI,
      i % 2 === 0
    );
  }

  // ---------------------------------------------------------------------------
  // 8. INSTANCED DATE PALMS, MOUNTAIN SHRUBS & RUGGED BOULDERS
  // ---------------------------------------------------------------------------
  const palmSpots: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  // Palms framing the roundabout island
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    palmSpots.push({ x: Math.cos(a) * 5.6, z: Math.sin(a) * 5.6, scale: 0.95 + rand() * 0.2, rot: rand() * 6 });
  }
  // Palms along Jamal Street outer medians & city outskirts
  for (let x = -112; x <= 112; x += 24) {
    if (Math.abs(x) < 26) continue;
    if (Math.abs(Math.abs(x) - 72) < 9) continue;
    palmSpots.push({ x, z: -64, scale: 0.88 + rand() * 0.3, rot: rand() * 6.28 });
    palmSpots.push({ x, z: 66, scale: 0.88 + rand() * 0.3, rot: rand() * 6.28 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 6.2, 7);
  trunkGeo.translate(0, 3.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4e33', roughness: 0.92 });
  const frondGeo = new THREE.ConeGeometry(2.8, 1.5, 7);
  frondGeo.scale(1, 0.65, 1);
  frondGeo.translate(0, 6.4, 0);
  const frondMat = new THREE.MeshStandardMaterial({ color: '#456936', roughness: 0.82 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length);
  palmSpots.forEach((p, i) => {
    const y = Math.hypot(p.x, p.z) < 7 ? 0.42 : getTerrainHeight(p.x, p.z);
    dummy.position.set(p.x, y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.scale, p.scale, p.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    frondInst.setMatrixAt(i, dummy.matrix);
    frondInst.setColorAt(
      i,
      new THREE.Color().setHSL(0.27 + (rand() - 0.5) * 0.04, 0.38, 0.28 + rand() * 0.08)
    );
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  frondInst.computeBoundingSphere();
  trunkInst.castShadow = true;
  frondInst.castShadow = true;
  group.add(trunkInst, frondInst);
  disposables.push(trunkGeo, trunkMat, frondGeo, frondMat);

  // Mountain acacia/shrubs scattered on Jabal Sabir terraces
  const shrubCount = 180;
  const shrubGeo = new THREE.DodecahedronGeometry(1.15, 0);
  shrubGeo.scale(1.1, 0.72, 1.1);
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#4a6034', roughness: 0.94 });
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  let placedShrubs = 0;
  for (let attempts = 0; attempts < 800 && placedShrubs < shrubCount; attempts++) {
    const sx = (rand() - 0.5) * 420;
    const sz = 78 + rand() * 210;
    const sy = getTerrainHeight(sx, sz);
    if (sy < 3.5 || sy > 58) continue;

    // Keep clear of castle plateau & roads
    if (Math.hypot(sx - CASTLE_CENTER.x, sz - CASTLE_CENTER.z) < 25) continue;
    let onRoad = false;
    for (let k = 0; k < sabirPavedRoadSamples.length; k += 3) {
      if (Math.hypot(sx - sabirPavedRoadSamples[k].x, sz - sabirPavedRoadSamples[k].z) < 7.5) {
        onRoad = true;
        break;
      }
    }
    if (!onRoad) {
      for (let k = 0; k < offroadTrailSamples.length; k += 3) {
        if (Math.hypot(sx - offroadTrailSamples[k].x, sz - offroadTrailSamples[k].z) < 5.8) {
          onRoad = true;
          break;
        }
      }
    }
    if (onRoad) continue;

    const sc = 0.75 + rand() * 1.15;
    dummy.position.set(sx, sy + sc * 0.45, sz);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * 6.28, (rand() - 0.5) * 0.25);
    dummy.scale.set(sc, sc * (0.75 + rand() * 0.4), sc);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(placedShrubs, dummy.matrix);
    shrubInst.setColorAt(
      placedShrubs,
      new THREE.Color().setHSL(0.24 + (rand() - 0.5) * 0.06, 0.34, 0.27 + rand() * 0.12)
    );
    placedShrubs++;
  }
  shrubInst.count = placedShrubs;
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  shrubInst.castShadow = true;
  shrubInst.receiveShadow = true;
  group.add(shrubInst);
  disposables.push(shrubGeo, shrubMat);

  // Rugged rocky boulders along Jabal Sabir off-road slopes & Castle bluff
  const rockCount = 140;
  const rockGeo = new THREE.DodecahedronGeometry(1.3, 1);
  const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    const n = 0.8 + 0.3 * Math.sin(vx * 2.1 + vy * 1.7 + vz * 2.5);
    rockPos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ color: '#786a5c', roughness: 0.96, metalness: 0.02 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);

  let placedRocks = 0;
  for (let attempts = 0; attempts < 700 && placedRocks < rockCount; attempts++) {
    const rx = (rand() - 0.5) * 440;
    const rz = 72 + rand() * 230;
    const ry = getTerrainHeight(rx, rz);
    if (ry < 2.5) continue;
    if (Math.hypot(rx - CASTLE_CENTER.x, rz - CASTLE_CENTER.z) < 22) continue;

    let tooCloseToRoad = false;
    for (let k = 0; k < sabirPavedRoadSamples.length; k += 2) {
      if (Math.hypot(rx - sabirPavedRoadSamples[k].x, rz - sabirPavedRoadSamples[k].z) < 7.8) {
        tooCloseToRoad = true;
        break;
      }
    }
    if (!tooCloseToRoad) {
      for (let k = 0; k < castleRoadSamples.length; k += 2) {
        if (Math.hypot(rx - castleRoadSamples[k].x, rz - castleRoadSamples[k].z) < 6.8) {
          tooCloseToRoad = true;
          break;
        }
      }
    }
    if (!tooCloseToRoad) {
      for (let k = 0; k < offroadTrailSamples.length; k += 2) {
        if (Math.hypot(rx - offroadTrailSamples[k].x, rz - offroadTrailSamples[k].z) < 6.2) {
          tooCloseToRoad = true;
          break;
        }
      }
    }
    if (tooCloseToRoad) continue;

    const sc = 0.7 + rand() * 1.9;
    dummy.position.set(rx, ry + sc * 0.2, rz);
    dummy.rotation.set(rand() * 3.14, rand() * 6.28, rand() * 3.14);
    dummy.scale.set(sc * (0.9 + rand() * 0.4), sc * 0.85, sc * (0.9 + rand() * 0.4));
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);
    rockInst.setColorAt(
      placedRocks,
      new THREE.Color().setHSL(0.08 + (rand() - 0.5) * 0.03, 0.14, 0.42 + rand() * 0.14)
    );
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  group.add(rockInst);
  disposables.push(rockGeo, rockMat);

  // ---------------------------------------------------------------------------
  // 9. DYNAMIC UPDATE HOOKS
  // ---------------------------------------------------------------------------
  const updateLighting = (sunsetBlend: number) => {
    const bulbIntensity = THREE.MathUtils.lerp(0.15, 3.2, sunsetBlend);
    for (const m of streetLampBulbMaterials) {
      m.emissiveIntensity = bulbIntensity;
    }
    const shopGlow = THREE.MathUtils.lerp(0.12, 1.45, sunsetBlend);
    for (const m of shopWindowMaterials) {
      m.emissiveIntensity = shopGlow;
    }
    const plIntensity = THREE.MathUtils.lerp(0, 42, sunsetBlend);
    for (const pl of streetPointLights) {
      pl.intensity = plIntensity;
    }
  };

  const updateAnimations = (elapsed: number) => {
    // Gentle breeze waving the Yemeni flag atop Al-Qahira Castle
    const pos = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const bx = flagBasePos[i * 3];
      const by = flagBasePos[i * 3 + 1];
      const distFactor = bx / 5.6;
      const wave = Math.sin(bx * 1.45 - elapsed * 4.5) * 0.36 * distFactor;
      pos.setZ(i, wave);
      pos.setY(i, by + Math.sin(bx * 0.9 - elapsed * 2.8) * 0.08 * distFactor);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  };

  return {
    group,
    colliders,
    updateLighting,
    updateAnimations,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

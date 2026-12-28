import * as THREE from 'three';
import { AABBCollider, CircleCollider, LandmarkInfo, RoadPolylinePoint, SurfaceType } from './types';

export const WORLD_SIZE = 760;
export const WORLD_HALF = WORLD_SIZE / 2;

export const LANDMARKS: LandmarkInfo[] = [
  { id: 'jamal', name: 'Jamal Street', x: 0, z: -28, spawnYaw: 0 },
  { id: 'castle', name: 'Al-Qahira Castle', x: -58, z: 126, spawnYaw: Math.PI * 0.85 },
  { id: 'sabir', name: 'Jabal Sabir Summit', x: 52, z: 214, spawnYaw: Math.PI },
  { id: 'trail', name: 'Sabir Off-Road Trail', x: 2, z: 138, spawnYaw: -0.4 },
];

export const ROUNDABOUT_CENTER = { x: 0, z: 0 };
export const ROUNDABOUT_OUTER_R = 21;
export const ROUNDABOUT_INNER_R = 8.5;

export const CASTLE_CENTER = { x: -64, z: 132 };
export const CASTLE_ELEVATION = 27;
export const CASTLE_PLATEAU_R = 22;

export const SABIR_SUMMIT = { x: 56, z: 218 };
export const SABIR_ELEVATION = 60;

// Sampled spline roads carved cleanly into terrain
export let sabirPavedRoadSamples: RoadPolylinePoint[] = [];
export let castleRoadSamples: RoadPolylinePoint[] = [];
export let offroadTrailSamples: RoadPolylinePoint[] = [];

// Pre-computed spatial grids / lists for fast road height blending
function buildSplineSamples(
  points: [number, number, number][],
  width: number,
  paved: boolean,
  divisions: number
): RoadPolylinePoint[] {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'catmullrom',
    0.45
  );
  const pts = curve.getPoints(divisions);
  return pts.map((p) => ({ x: p.x, y: p.y, z: p.z, width, paved }));
}

function initRoadSplines() {
  // Winding paved mountain switchback road up Jabal Sabir starting at East South Ring Road (72, 0, 58)
  sabirPavedRoadSamples = buildSplineSamples(
    [
      [72, 0.0, 58],
      [74, 0.3, 76],
      [88, 2.5, 94],
      [118, 7.8, 108],
      [134, 14.5, 130],
      [114, 21.5, 152],
      [72, 27.5, 148],
      [42, 32.5, 156],
      [44, 38.5, 178],
      [78, 45.0, 188],
      [104, 51.5, 200],
      [90, 57.5, 218],
      [58, 60.0, 222],
      [42, 60.0, 210],
    ],
    9.2,
    true,
    180
  );

  // Winding stone/paved hill ramp up to Al-Qahira Castle gate starting from South Ring Road (-72, 0, 58)
  castleRoadSamples = buildSplineSamples(
    [
      [-72, 0.0, 58],
      [-80, 0.5, 76],
      [-104, 5.2, 92],
      [-114, 12.0, 114],
      [-102, 19.2, 138],
      [-80, 24.8, 152],
      [-62, 27.0, 148],
      [-60, 27.0, 136],
    ],
    7.8,
    true,
    110
  );

  // Rugged red-earth off-road rocky trail connecting South Ring (0,0,58) up between Castle & Sabir to Sabir ridge!
  offroadTrailSamples = buildSplineSamples(
    [
      [0, 0.0, 58],
      [0, 0.8, 78],
      [-12, 4.5, 98],
      [-26, 10.5, 116],
      [-18, 17.5, 136],
      [4, 22.8, 142],
      [18, 28.5, 154],
      [14, 36.0, 176],
      [24, 44.5, 194],
      [42, 53.0, 204],
      [56, 60.0, 216],
    ],
    7.2,
    false,
    120
  );
}

initRoadSplines();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hash2(x: number, z: number): number {
  return Math.sin(x * 0.043 + z * 0.031) * Math.cos(x * 0.029 - z * 0.052);
}

function fbm(x: number, z: number): number {
  let v = 0;
  v += Math.sin(x * 0.021 + z * 0.017) * 0.5;
  v += Math.cos(x * 0.049 - z * 0.041) * 0.25;
  v += Math.sin(x * 0.097 + z * 0.083) * 0.125;
  v += hash2(x, z) * 0.125;
  return v;
}

function baseMountainHeight(x: number, z: number): number {
  // Flat city basin around Jamal Street (-115..115, -80..68)
  const dxCity = Math.max(0, Math.abs(x) - 108);
  const dzNorth = Math.max(0, -z - 72);
  const dzSouth = Math.max(0, z - 66);

  let h = 0;

  // Jabal Sabir towering south-east mountain mass
  const dsx = (x - 62) / 145;
  const dsz = (z - 228) / 118;
  const dSabir = dsx * dsx + dsz * dsz;
  if (dSabir < 2.4) {
    const sabirPeak = Math.exp(-dSabir * 1.15) * 76;
    const ridgeNoise = fbm(x * 0.9, z * 0.9) * 8.5;
    h = Math.max(h, sabirPeak + ridgeNoise * Math.max(0, 1 - dSabir * 0.45));
  }

  // Secondary western foothill ridge extending past Al-Qahira
  const dwx = (x + 125) / 120;
  const dwz = (z - 210) / 110;
  const dWest = dwx * dwx + dwz * dwz;
  if (dWest < 2.2) {
    h = Math.max(h, Math.exp(-dWest * 1.35) * 48 + fbm(x * 1.1, z * 1.1) * 5.5);
  }

  // Al-Qahira Castle dramatic isolated craggy bluff
  const dcx = (x - CASTLE_CENTER.x) / 36;
  const dcz = (z - CASTLE_CENTER.z) / 30;
  const dCastle = Math.sqrt(dcx * dcx + dcz * dcz);
  if (dCastle < 1.85) {
    const castleShape = 1 - smoothstep(0.62, 1.48, dCastle);
    const crag = fbm(x * 2.1, z * 2.1) * 2.8 * (1 - castleShape) * smoothstep(0.45, 0.9, dCastle);
    const ch = castleShape * CASTLE_ELEVATION + crag;
    h = Math.max(h, ch);
  }

  // Sabir summit lookout plateau flattening
  const dSum = Math.hypot(x - SABIR_SUMMIT.x, z - SABIR_SUMMIT.z);
  if (dSum < 34) {
    const t = 1 - smoothstep(14, 34, dSum);
    h = THREE.MathUtils.lerp(h, SABIR_ELEVATION, t);
  }

  // Natural perimeter ring mountains beyond playable zone so horizon is enclosed organically
  const rDist = Math.hypot(x, z);
  if (rDist > 165) {
    const outer = smoothstep(165, 315, rDist);
    const northLower = z < -60 ? 0.55 : 1.0; // lower hills to north for open vista
    const rim = (outer * 46 + fbm(x * 0.65, z * 0.65) * 14 * outer) * northLower;
    h = Math.max(h, rim);
  }

  // Subtle rolling outskirts outside flat city center
  const outCity = Math.max(dxCity, dzNorth, dzSouth);
  if (outCity > 0) {
    const blend = smoothstep(0, 32, outCity);
    h += Math.max(0, fbm(x * 1.4, z * 1.4) * 1.8) * blend;
  }

  // Strictly flatten the city center basin
  const inCityX = smoothstep(126, 98, Math.abs(x));
  const inCityZ = smoothstep(80, 62, z) * smoothstep(-92, -68, z);
  const cityMask = inCityX * inCityZ;
  h *= 1 - cityMask;

  return Math.max(0, h);
}

interface ClosestRoadResult {
  dist: number;
  height: number;
  halfWidth: number;
  paved: boolean;
}

function findClosestSample(
  samples: RoadPolylinePoint[],
  x: number,
  z: number,
  maxSearchDist: number
): ClosestRoadResult | null {
  let bestD2 = maxSearchDist * maxSearchDist;
  let bestIdx = -1;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return null;

  // Refine by projecting onto adjacent segments for super smooth roadbeds
  let bestY = samples[bestIdx].y;
  let bestDist = Math.sqrt(bestD2);
  const checkSeg = (a: RoadPolylinePoint, b: RoadPolylinePoint) => {
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const len2 = vx * vx + vz * vz;
    if (len2 < 0.0001) return;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / len2));
    const px = a.x + vx * t;
    const pz = a.z + vz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestY = a.y + (b.y - a.y) * t;
    }
  };
  if (bestIdx > 0) checkSeg(samples[bestIdx - 1], samples[bestIdx]);
  if (bestIdx < samples.length - 1) checkSeg(samples[bestIdx], samples[bestIdx + 1]);

  return {
    dist: bestDist,
    height: bestY,
    halfWidth: samples[bestIdx].width * 0.5,
    paved: samples[bestIdx].paved,
  };
}

export function getTerrainHeight(x: number, z: number): number {
  let h = baseMountainHeight(x, z);

  // Carve smooth flat roadbeds for Sabir paved switchback, Castle ramp, and Off-road trail
  const candidates = [
    { samples: sabirPavedRoadSamples, pad: 11.5, search: 18 },
    { samples: castleRoadSamples, pad: 9.5, search: 16 },
    { samples: offroadTrailSamples, pad: 7.5, search: 13 },
  ];

  // Pick strongest influence so overlapping switchbacks keep roadbed clean
  let bestWeight = 0;
  let bestY = h;
  for (const c of candidates) {
    const res = findClosestSample(c.samples, x, z, c.search);
    if (res) {
      const shoulderOuter = res.halfWidth + c.pad;
      if (res.dist < shoulderOuter) {
        const w = 1 - smoothstep(res.halfWidth + 0.8, shoulderOuter, res.dist);
        if (w > bestWeight) {
          bestWeight = w;
          bestY = res.height;
        }
      }
    }
  }
  if (bestWeight > 0) {
    h = THREE.MathUtils.lerp(h, bestY, bestWeight);
  }

  // Ensure exact castle plateau flatness at top
  const dCastleTop = Math.hypot(x - CASTLE_CENTER.x, z - CASTLE_CENTER.z);
  if (dCastleTop < CASTLE_PLATEAU_R) {
    const w = 1 - smoothstep(CASTLE_PLATEAU_R - 7, CASTLE_PLATEAU_R, dCastleTop);
    h = THREE.MathUtils.lerp(h, CASTLE_ELEVATION, w);
  }

  return h;
}

export function isOnCityAsphalt(x: number, z: number): boolean {
  // Roundabout ring
  const dr = Math.hypot(x - ROUNDABOUT_CENTER.x, z - ROUNDABOUT_CENTER.z);
  if (dr >= ROUNDABOUT_INNER_R - 0.5 && dr <= ROUNDABOUT_OUTER_R + 0.5) return true;

  // Jamal Street main E-W boulevard
  if (Math.abs(z) <= 7.2 && Math.abs(x) <= 125) return true;
  // Al-Qahira Ave N-S
  if (Math.abs(x) <= 6.8 && z >= -98 && z <= 64) return true;
  // West Market St & East Sabir Connector
  if (Math.abs(x + 72) <= 5.8 && z >= -62 && z <= 65) return true;
  if (Math.abs(x - 72) <= 5.8 && z >= -62 && z <= 68) return true;
  // North Terrace & South Ring
  if (Math.abs(z + 56) <= 5.8 && Math.abs(x) <= 84) return true;
  if (Math.abs(z - 58) <= 6.0 && x >= -88 && x <= 90) return true;

  return false;
}

export function getSurfaceType(x: number, z: number): SurfaceType {
  if (isOnCityAsphalt(x, z)) return 'asphalt';

  const sabirHit = findClosestSample(sabirPavedRoadSamples, x, z, 7);
  if (sabirHit && sabirHit.dist <= sabirHit.halfWidth + 0.5) return 'asphalt';

  const castleHit = findClosestSample(castleRoadSamples, x, z, 6.5);
  if (castleHit && castleHit.dist <= castleHit.halfWidth + 0.5) return 'asphalt';

  const trailHit = findClosestSample(offroadTrailSamples, x, z, 6);
  if (trailHit && trailHit.dist <= trailHit.halfWidth + 1.2) return 'dirt';

  const h = getTerrainHeight(x, z);
  if (h > 42) return 'rock';
  if (h > 18) return 'dirt';
  if (Math.hypot(x, z) > 130) return 'sand';
  return 'dirt';
}

export function getAreaName(x: number, z: number): string {
  const dCastle = Math.hypot(x - CASTLE_CENTER.x, z - CASTLE_CENTER.z);
  if (dCastle < 38 && getTerrainHeight(x, z) > 12) return 'Al-Qahira Castle';

  const dSabir = Math.hypot(x - SABIR_SUMMIT.x, z - SABIR_SUMMIT.z);
  if (dSabir < 48 && getTerrainHeight(x, z) > 42) return 'Jabal Sabir Summit';

  if (z > 82) {
    const trail = findClosestSample(offroadTrailSamples, x, z, 11);
    if (trail && trail.dist < 9) return 'Sabir Off-Road Trail';
    const paved = findClosestSample(sabirPavedRoadSamples, x, z, 14);
    if (paved && paved.dist < 11) return 'Jabal Sabir Road';
    if (x < -30) return 'Al-Qahira Foothills';
    return 'Jabal Sabir Slopes';
  }

  const dRoundabout = Math.hypot(x, z);
  if (dRoundabout < 28) return 'Jamal Roundabout';
  if (Math.abs(z) < 20 && Math.abs(x) < 118) return 'Jamal Street';
  if (Math.abs(x) < 20 && z < 0) return 'Al-Qahira Avenue';
  if (z > 40) return 'South Ring Road';
  return 'Taiz City Center';
}

const _nOut = new THREE.Vector3();
export function getTerrainNormal(x: number, z: number, out = _nOut): THREE.Vector3 {
  const eps = 1.0;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  out.set(hL - hR, 2 * eps, hD - hU).normalize();
  return out;
}

export interface WorldCollisionData {
  aabbs: AABBCollider[];
  circles: CircleCollider[];
}

export function createEmptyColliders(): WorldCollisionData {
  return { aabbs: [], circles: [] };
}

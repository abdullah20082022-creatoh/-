import * as THREE from 'three';
import { WorldCollisionData, getSurfaceType, getTerrainHeight, getTerrainNormal } from './terrain';
import { InputState, PlayerState, VehicleSpec, VehicleState } from './types';

const GRAVITY = 20.5;
const WORLD_BOUND = 278;

const _terrainNorm = new THREE.Vector3();

function resolveCollisionsCircle(
  x: number,
  z: number,
  y: number,
  radius: number,
  colliders: WorldCollisionData
): { x: number; z: number; hit: boolean; nx: number; nz: number } {
  let outX = x;
  let outZ = z;
  let hit = false;
  let lastNx = 0;
  let lastNz = 0;

  // AABB buildings
  for (let i = 0; i < colliders.aabbs.length; i++) {
    const box = colliders.aabbs[i];
    if (box.maxY !== undefined && y > box.maxY) continue;
    const closestX = Math.max(box.minX, Math.min(outX, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(outZ, box.maxZ));
    const dx = outX - closestX;
    const dz = outZ - closestZ;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      hit = true;
      const d = Math.sqrt(d2);
      if (d > 0.0001) {
        const push = radius - d;
        const nx = dx / d;
        const nz = dz / d;
        outX += nx * push;
        outZ += nz * push;
        lastNx = nx;
        lastNz = nz;
      } else {
        // Inside AABB fallback: push out along nearest edge
        const dLeft = Math.abs(outX - box.minX);
        const dRight = Math.abs(box.maxX - outX);
        const dTop = Math.abs(outZ - box.minZ);
        const dBot = Math.abs(box.maxZ - outZ);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) {
          outX = box.minX - radius;
          lastNx = -1;
          lastNz = 0;
        } else if (m === dRight) {
          outX = box.maxX + radius;
          lastNx = 1;
          lastNz = 0;
        } else if (m === dTop) {
          outZ = box.minZ - radius;
          lastNx = 0;
          lastNz = -1;
        } else {
          outZ = box.maxZ + radius;
          lastNx = 0;
          lastNz = 1;
        }
      }
    }
  }

  // Cylindrical colliders (roundabout island, street light poles)
  for (let i = 0; i < colliders.circles.length; i++) {
    const c = colliders.circles[i];
    if (c.maxY !== undefined && y > c.maxY) continue;
    const dx = outX - c.x;
    const dz = outZ - c.z;
    const minDist = radius + c.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < minDist * minDist) {
      hit = true;
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d;
      const nz = dz / d;
      const push = minDist - d;
      outX += nx * push;
      outZ += nz * push;
      lastNx = nx;
      lastNz = nz;
    }
  }

  // Natural perimeter boundary inside outer mountain rim
  const distFromCenter = Math.hypot(outX, outZ);
  if (distFromCenter > WORLD_BOUND) {
    const scale = WORLD_BOUND / distFromCenter;
    lastNx = -outX / distFromCenter;
    lastNz = -outZ / distFromCenter;
    outX *= scale;
    outZ *= scale;
    hit = true;
  }

  return { x: outX, z: outZ, hit, nx: lastNx, nz: lastNz };
}

export function createInitialVehicleState(spec: VehicleSpec, x: number, z: number, yaw: number): VehicleState {
  const y = getTerrainHeight(x, z);
  return {
    id: spec.id,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    pitch: 0,
    roll: 0,
    speedMs: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 850,
    throttle: 0,
    braking: false,
    handbrake: false,
    headlightsOn: false,
    grounded: true,
    surface: getSurfaceType(x, z),
    suspensionOffsets: [0, 0, 0, 0],
    suspensionVels: [0, 0, 0, 0],
    pitchVel: 0,
    rollVel: 0,
    pitchOffset: 0,
    rollOffset: 0,
  };
}

export function createInitialPlayerState(vehicle: VehicleState): PlayerState {
  const sinY = Math.sin(vehicle.yaw);
  const cosY = Math.cos(vehicle.yaw);
  const px = vehicle.x + cosY * 2.1;
  const pz = vehicle.z - sinY * 2.1;
  return {
    x: px,
    y: getTerrainHeight(px, pz),
    z: pz,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: vehicle.yaw,
    speed: 0,
    grounded: true,
    sprinting: false,
    walkCycle: 0,
    nearVehicle: true,
  };
}

export function stepVehiclePhysics(
  state: VehicleState,
  spec: VehicleSpec,
  input: InputState,
  isDriven: boolean,
  colliders: WorldCollisionData,
  dt: number
): void {
  const stepDt = Math.min(dt, 0.05);

  // Basis vectors (forward = +Z at yaw 0; left = +X; right = -X)
  const sinY = Math.sin(state.yaw);
  const cosY = Math.cos(state.yaw);
  const fwdX = sinY;
  const fwdZ = cosY;
  const rightX = -cosY;
  const rightZ = sinY;

  let forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
  let lateralSpeed = state.vx * rightX + state.vz * rightZ;

  const surface = getSurfaceType(state.x, state.z);
  state.surface = surface;

  // Steering input (left = +1 => increases yaw counter-clockwise when seen from above)
  let rawSteer = 0;
  if (isDriven) {
    if (input.steerAnalog !== null) {
      rawSteer = -input.steerAnalog; // analog -1 left -> +1 steer
    } else {
      rawSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    }
  }
  const speedSteerFactor = 1 / (1 + Math.abs(forwardSpeed) * 0.055);
  const targetSteer = rawSteer * spec.steerAngleMax * (0.38 + 0.62 * speedSteerFactor);
  state.steerAngle = THREE.MathUtils.damp(state.steerAngle, targetSteer, rawSteer !== 0 ? 9 : 11, stepDt);

  // Throttle & Brake input
  let throttleInput = 0;
  let brakeInput = 0;
  if (isDriven) {
    if (input.throttleAnalog !== null) throttleInput = input.throttleAnalog;
    else if (input.forward) throttleInput = 1;

    if (input.brakeAnalog !== null) brakeInput = input.brakeAnalog;
    else if (input.backward) brakeInput = 1;
  }

  state.handbrake = isDriven ? input.handbrake : true;

  // Determine acceleration vs braking vs reverse smoothly
  let driveAccel = 0;
  let isBraking = false;
  if (throttleInput > 0.05) {
    if (forwardSpeed < -1.0) {
      driveAccel = spec.brakeForce * throttleInput;
      isBraking = true;
    } else {
      // Shas strong low-end torque for climbing Jabal Sabir effortlessly!
      const speedRatio = Math.max(0, forwardSpeed) / (spec.maxSpeedKmh / 3.6);
      const torqueCurve = 1.25 - 0.55 * speedRatio * speedRatio;
      const offroadFactor = surface === 'asphalt' ? 1.0 : surface === 'dirt' ? 0.94 : 0.88;
      driveAccel = spec.engineForce * throttleInput * torqueCurve * offroadFactor;
    }
  } else if (brakeInput > 0.05) {
    if (forwardSpeed > 0.8) {
      driveAccel = -spec.brakeForce * brakeInput;
      isBraking = true;
    } else {
      const revRatio = Math.max(0, -forwardSpeed) / (spec.maxReverseKmh / 3.6);
      driveAccel = -spec.engineForce * 0.65 * brakeInput * (1 - revRatio * 0.7);
    }
  }
  state.braking = isBraking;
  state.throttle = throttleInput > 0 ? throttleInput : brakeInput > 0 && !isBraking ? brakeInput * 0.6 : 0;

  // Apply gentle gravity slope force along heading (feels weighty on Jabal Sabir climbs!)
  getTerrainNormal(state.x, state.z, _terrainNorm);
  const slopeAlongFwd = _terrainNorm.x * fwdX + _terrainNorm.z * fwdZ;
  const slopeAccel = slopeAlongFwd * GRAVITY * 0.55; // realistic 4WD-assisted climbing feel

  // Longitudinal update
  const prevFwdSpeed = forwardSpeed;
  if (state.grounded) {
    forwardSpeed += (driveAccel + slopeAccel) * stepDt;

    // Handbrake deceleration
    if (state.handbrake) {
      const hbDecel = spec.handbrakeForce * (isDriven ? 0.58 : 0.85) * stepDt;
      if (Math.abs(forwardSpeed) <= hbDecel) forwardSpeed = 0;
      else forwardSpeed -= Math.sign(forwardSpeed) * hbDecel;
    }

    // Rolling resistance + aerodynamic drag
    const rollDrag = surface === 'asphalt' ? 1.05 : surface === 'dirt' ? 1.65 : 2.15;
    if (throttleInput < 0.05 && brakeInput < 0.05 && !state.handbrake) {
      const decel = rollDrag * stepDt;
      if (Math.abs(forwardSpeed) <= decel) forwardSpeed = 0;
      else forwardSpeed -= Math.sign(forwardSpeed) * decel;
    }
    forwardSpeed *= 1 - Math.min(0.45, 0.011 * Math.abs(forwardSpeed) * stepDt);

    // Clamp max speeds
    const maxFwdMs = spec.maxSpeedKmh / 3.6;
    const maxRevMs = spec.maxReverseKmh / 3.6;
    forwardSpeed = THREE.MathUtils.clamp(forwardSpeed, -maxRevMs, maxFwdMs);

    // Steering yaw kinematics with rear drift on handbrake or dirt
    if (Math.abs(forwardSpeed) > 0.25) {
      const dir = forwardSpeed >= 0 ? 1 : -1;
      const turnRate = (Math.tan(state.steerAngle) / spec.wheelBase) * Math.abs(forwardSpeed);
      const driftBoost = state.handbrake ? 1.55 : surface === 'asphalt' ? 1.08 : 1.18;
      state.yaw += turnRate * driftBoost * dir * stepDt;
    }

    // Lateral tire grip (looser on off-road dirt & during handbrake drifts!)
    const baseGrip =
      surface === 'asphalt'
        ? state.handbrake
          ? 2.1
          : 7.8
        : surface === 'dirt'
        ? state.handbrake
          ? 1.7
          : 4.5
        : 3.9;
    lateralSpeed = THREE.MathUtils.damp(lateralSpeed, 0, baseGrip, stepDt);
  }

  // Recombine world velocity from updated heading
  const newSin = Math.sin(state.yaw);
  const newCos = Math.cos(state.yaw);
  state.vx = newSin * forwardSpeed - newCos * lateralSpeed;
  state.vz = newCos * forwardSpeed + newSin * lateralSpeed;

  // Integrate horizontal position & resolve collisions
  const nextX = state.x + state.vx * stepDt;
  const nextZ = state.z + state.vz * stepDt;
  const col = resolveCollisionsCircle(nextX, nextZ, state.y, 1.38, colliders);
  state.x = col.x;
  state.z = col.z;
  if (col.hit) {
    const vn = state.vx * col.nx + state.vz * col.nz;
    if (vn < 0) {
      state.vx -= col.nx * vn * 1.18;
      state.vz -= col.nz * vn * 1.18;
      state.vx *= 0.72;
      state.vz *= 0.72;
    }
  }

  // Vertical terrain & suspension ground tracking
  const groundY = getTerrainHeight(state.x, state.z);
  const prevY = state.y;
  if (state.y <= groundY + 0.18 && state.vy <= 1.2) {
    state.y = THREE.MathUtils.damp(state.y, groundY, 22, stepDt);
    state.vy = (state.y - prevY) / Math.max(stepDt, 0.001);
    state.grounded = true;
  } else {
    state.vy -= GRAVITY * stepDt;
    state.y += state.vy * stepDt;
    if (state.y <= groundY) {
      const impactVy = -state.vy;
      state.y = groundY;
      state.vy = 0;
      state.grounded = true;
      // Add landing suspension squash!
      for (let i = 0; i < 4; i++) {
        state.suspensionVels[i] -= Math.min(3.5, impactVy * 0.45);
      }
    } else {
      state.grounded = false;
    }
  }

  // Align chassis pitch/roll smoothly with terrain slope under 4 wheel corners
  const hw = spec.trackWidth * 0.5;
  const hwb = spec.wheelBase * 0.5;
  const wheelLocals: Array<[number, number]> = [
    [hw, hwb], // FL (+X is left when facing +Z)
    [-hw, hwb], // FR
    [hw, -hwb], // RL
    [-hw, -hwb], // RR
  ];
  const cornerH: number[] = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const [lx, lz] = wheelLocals[i];
    const wx = state.x + newCos * lx + newSin * lz;
    const wz = state.z - newSin * lx + newCos * lz;
    cornerH[i] = getTerrainHeight(wx, wz);

    // Individual spring-damper bump on rough off-road surfaces
    const bump =
      surface === 'asphalt'
        ? 0
        : Math.sin(state.x * 1.9 + state.z * 2.1 + i * 1.7) * 0.045 * Math.min(1, Math.abs(forwardSpeed) / 7);
    const targetSusp = THREE.MathUtils.clamp((cornerH[i] - state.y) * 0.55 + bump, -0.18, 0.2);
    const springF = (targetSusp - state.suspensionOffsets[i]) * spec.suspensionStiffness;
    const dampF = -state.suspensionVels[i] * spec.suspensionDamping;
    state.suspensionVels[i] += (springF + dampF) * stepDt;
    state.suspensionOffsets[i] = THREE.MathUtils.clamp(
      state.suspensionOffsets[i] + state.suspensionVels[i] * stepDt,
      -0.2,
      0.22
    );
  }

  const frontAvg = (cornerH[0] + cornerH[1]) * 0.5;
  const rearAvg = (cornerH[2] + cornerH[3]) * 0.5;
  const leftAvg = (cornerH[0] + cornerH[2]) * 0.5;
  const rightAvg = (cornerH[1] + cornerH[3]) * 0.5;

  const targetPitch = -Math.atan2(frontAvg - rearAvg, spec.wheelBase);
  const targetRoll = Math.atan2(leftAvg - rightAvg, spec.trackWidth);
  state.pitch = THREE.MathUtils.damp(state.pitch, targetPitch, 9.5, stepDt);
  state.roll = THREE.MathUtils.damp(state.roll, targetRoll, 9.5, stepDt);

  // Dynamic weight-transfer body pitch (squat under accel, dive under brake) & body roll (corner lean)
  const longAccel = (forwardSpeed - prevFwdSpeed) / Math.max(stepDt, 0.001);
  const targetPitchOff = THREE.MathUtils.clamp(-longAccel * 0.0042, -0.065, 0.07);
  const latAccel = (forwardSpeed * forwardSpeed * Math.tan(state.steerAngle)) / spec.wheelBase;
  const targetRollOff = THREE.MathUtils.clamp(-latAccel * 0.0068, -0.085, 0.085);

  const pForce = (targetPitchOff - state.pitchOffset) * 28 - state.pitchVel * 6.5;
  state.pitchVel += pForce * stepDt;
  state.pitchOffset = THREE.MathUtils.clamp(state.pitchOffset + state.pitchVel * stepDt, -0.09, 0.09);

  const rForce = (targetRollOff - state.rollOffset) * 26 - state.rollVel * 6.0;
  state.rollVel += rForce * stepDt;
  state.rollOffset = THREE.MathUtils.clamp(state.rollOffset + state.rollVel * stepDt, -0.1, 0.1);

  // Speed, Wheel Spin, Automatic 6-Speed Gearbox & Engine RPM
  state.forwardSpeed = forwardSpeed;
  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = state.speedMs * 3.6;
  state.wheelSpin += (forwardSpeed / spec.wheelRadius) * stepDt;

  if (Math.abs(forwardSpeed) < 0.35 && state.throttle < 0.05) {
    state.gear = 0;
    state.rpm = THREE.MathUtils.damp(state.rpm, 850, 7, stepDt);
  } else if (forwardSpeed < -0.35) {
    state.gear = -1;
    const targetRpm = 1150 + Math.min(1, Math.abs(forwardSpeed) / 10) * 3400;
    state.rpm = THREE.MathUtils.damp(state.rpm, targetRpm, 9, stepDt);
  } else {
    const thresholds = [22, 44, 70, 98, 130, 175];
    let g = 1;
    for (let i = 0; i < thresholds.length; i++) {
      if (state.speedKmh > thresholds[i]) g = Math.min(6, i + 2);
    }
    state.gear = g;
    const prevT = g === 1 ? 0 : thresholds[g - 2];
    const currT = thresholds[g - 1];
    const gearRatio = THREE.MathUtils.clamp((state.speedKmh - prevT) / Math.max(12, currT - prevT), 0, 1);
    const targetRpm = 1150 + gearRatio * 3950 + state.throttle * 780;
    state.rpm = THREE.MathUtils.damp(state.rpm, targetRpm, 10, stepDt);
  }
}

export function stepPlayerPhysics(
  player: PlayerState,
  vehicle: VehicleState,
  input: InputState,
  camYaw: number,
  colliders: WorldCollisionData,
  dt: number
): void {
  const stepDt = Math.min(dt, 0.05);

  const forwardInput =
    input.throttleAnalog !== null
      ? input.throttleAnalog
      : (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const sideInput =
    input.steerAnalog !== null
      ? input.steerAnalog
      : (input.right ? 1 : 0) - (input.left ? 1 : 0);

  // Camera-relative movement direction
  const camFwdX = Math.sin(camYaw);
  const camFwdZ = Math.cos(camYaw);
  const camRightX = -Math.cos(camYaw);
  const camRightZ = Math.sin(camYaw);

  let moveX = camFwdX * forwardInput + camRightX * sideInput;
  let moveZ = camFwdZ * forwardInput + camRightZ * sideInput;
  const moveLen = Math.hypot(moveX, moveZ);

  player.sprinting = input.sprint && moveLen > 0.1;
  const maxSpeed = player.sprinting ? 8.8 : 4.9;

  if (moveLen > 0.05) {
    moveX /= moveLen;
    moveZ /= moveLen;
    const mag = Math.min(1, moveLen);
    player.vx = THREE.MathUtils.damp(player.vx, moveX * maxSpeed * mag, 12, stepDt);
    player.vz = THREE.MathUtils.damp(player.vz, moveZ * maxSpeed * mag, 12, stepDt);

    const targetYaw = Math.atan2(moveX, moveZ);
    // Shortest angle wrap for smooth turning
    let diff = targetYaw - player.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.yaw += diff * (1 - Math.exp(-12 * stepDt));
  } else {
    player.vx = THREE.MathUtils.damp(player.vx, 0, 14, stepDt);
    player.vz = THREE.MathUtils.damp(player.vz, 0, 14, stepDt);
  }

  let nextX = player.x + player.vx * stepDt;
  let nextZ = player.z + player.vz * stepDt;

  // Keep player outside the solid vehicle bounding circle
  const dvx = nextX - vehicle.x;
  const dvz = nextZ - vehicle.z;
  const vDist = Math.hypot(dvx, dvz);
  const minVDist = 1.65;
  if (vDist < minVDist && Math.abs(player.y - vehicle.y) < 2.2) {
    const push = (minVDist - vDist) / (vDist || 1);
    nextX += dvx * push;
    nextZ += dvz * push;
  }

  const col = resolveCollisionsCircle(nextX, nextZ, player.y, 0.48, colliders);
  player.x = col.x;
  player.z = col.z;

  // Jump & Gravity
  const groundY = getTerrainHeight(player.x, player.z);
  if (player.grounded && input.jump) {
    player.vy = 7.4;
    player.grounded = false;
  }
  if (!player.grounded) {
    player.vy -= GRAVITY * 0.9 * stepDt;
    player.y += player.vy * stepDt;
    if (player.y <= groundY) {
      player.y = groundY;
      player.vy = 0;
      player.grounded = true;
    }
  } else {
    player.y = groundY;
    player.vy = 0;
  }

  player.speed = Math.hypot(player.vx, player.vz);
  if (player.grounded && player.speed > 0.35) {
    player.walkCycle += player.speed * stepDt * 2.15;
  } else if (player.grounded) {
    player.walkCycle *= 0.85;
  }

  player.nearVehicle = Math.hypot(player.x - vehicle.x, player.z - vehicle.z) < 4.6;
}
